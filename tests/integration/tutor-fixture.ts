// AI 읽기 수업의 서버 시험이 함께 쓰는 바탕. shape.ts 를 따르는 작은 엔진(규칙은 상태와 차례만)과 수업 하나가 든 시험 DB, 새 수업을 여는 도우미다.
// 진짜 엔진의 가르치는 규칙은 엔진의 시험이 본다. 여기에서는 상태를 저장하고 잠그고 버리는 일만 본다.
import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type {
  LiveAct,
  LiveFixed,
  LiveNoReply,
  LivePeeks,
  LiveView,
  SlimView,
  TutorLine,
  TutorMoveBody,
  TutorTurnBody,
} from "@/core/tutor/reading/contract";
import {
  type PeekNote,
  Refused,
  type TutorEngine,
  type TutorNow,
  type TutorState,
  type TutorTurn,
} from "@/core/tutor/reading/shape";
import { lessons } from "@/db/schema/content";
import { sessions, tutorLessons, tutorTurns } from "@/db/schema/learning";
import { aiCalls } from "@/db/schema/operations";
import { createAnthropicClient } from "@/server/ai/client";
import type { Db } from "@/server/db";
import { currentSeedRevision } from "@/server/seed/read";
import { readTutorChild } from "@/server/tutor/child";
import {
  answerMove,
  answerOpen,
  answerPeek,
  answerTurn,
} from "@/server/tutor/http";
import type { TutorDeps } from "@/server/tutor/lesson";
import {
  insertTutorLesson,
  prepareTutorLesson,
} from "@/server/tutor/lesson-row";
import type { TutorKit } from "@/server/tutor/source";
import { acceptTurn } from "@/server/tutor/turn";
import {
  createFakeAnthropic,
  type FakeRule,
  type FakeUsage,
  messageBody,
} from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import story from "../fixtures/tutor/baseline/six-story.json";
import { NOW, resetHousehold } from "./talk-fixture";

export { NOW } from "./talk-fixture";

/** 가짜 엔진의 상태. */
type S = {
  lessonId: string;
  deskNo: number;
  turn: number;
  round: number;
  phase: TutorNow["phase"];
  why: "cancelled" | "failed" | "invalid" | "restarted" | null;
  held: LiveAct | null;
  startedAt: number;
  say: string[];
  offers: string[];
  trail: { turn: number; noReply: LiveNoReply | null }[];
  isDone: boolean;
};
const sOf = (state: TutorState) => structuredClone(state) as unknown as S;
const nowOf = (s: S): TutorNow => ({
  state: s as unknown as TutorState,
  phase: s.phase,
  turnNo: s.turn,
  roundNo: s.held ? s.round : 0,
});
const turnOf = (
  s: S,
  held: LiveAct,
  output: TutorTurn["output"],
  noReply: LiveNoReply | null,
): TutorTurn => {
  const {
    lessonId: _l,
    deskId: _d,
    turn,
    clickedAt: _c,
    ...input
  } = held as LiveAct & Record<string, unknown>;
  return {
    turnNo: turn,
    segment: s.isDone ? "ask" : "teach",
    inputKind: held.kind,
    deskKind: "story",
    materialId: "m1",
    sentenceId: null,
    batchNo: null,
    input: input as unknown as TutorTurn["input"],
    output,
    noReply,
    checkKind: null,
    result: null,
    helped: null,
  };
};
/** 보관한 입력을 응답 없는 차례로 닫는다. */
const lose = (s: S, noReply: LiveNoReply): TutorTurn => {
  const turn = turnOf(s, s.held as LiveAct, null, noReply);
  s.trail.push({ turn: turn.turnNo, noReply });
  s.turn = turn.turnNo;
  s.held = null;
  s.why = null;
  return turn;
};
const AnswerSchema = z.object({ say: z.array(z.string()), done: z.boolean() });
const requestOf = (s: S) => ({
  system: "읽기 선생님",
  messages: [{ role: "user" as const, content: JSON.stringify(s.held) }],
  schema: AnswerSchema,
});
const checkHold = (s: S, hold: { turn: number; round: number }) => {
  if (hold.turn !== s.held?.turn || hold.round !== s.round)
    throw new Refused("behind", "지난 부름에 대한 요청이라 받지 않았다");
};
const talkOf = (ko: string) => ({ type: "talk" as const, ko });
const viewOf = (s: S, at: { now: number; slowAfterMs: number }): LiveView =>
  ({
    lessonId: s.lessonId,
    phase: s.phase,
    turn: s.turn,
    say: s.say.map(talkOf),
    offers: s.offers,
    desk: { id: `d${s.deskNo}` },
    trail: s.trail,
    pending: s.held
      ? {
          turn: s.held.turn,
          round: s.round,
          why: s.why,
          elapsedMs: at.now - s.startedAt,
          slowAfterMs: at.slowAfterMs,
        }
      : null,
    recap: null,
  }) as unknown as LiveView;

const TurnBodySchema = z.looseObject({
  attemptId: z.string(),
  kind: z.enum(["act", "retry"]),
});
const MoveBodySchema = z.looseObject({
  kind: z.enum(["cancel", "skip", "end"]),
});
const read = <T>(schema: z.ZodType, body: unknown): T => {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Refused("bad", "약속한 꼴이 아니다");
  return parsed.data as T;
};

export const fakeEngine: TutorEngine = {
  version: "fake-1",
  readTurn: (body) => read(TurnBodySchema, body) as never,
  readMove: (body) => read<TutorMoveBody>(MoveBodySchema, body),
  readPeeks: (body) => read(z.looseObject({ peeks: z.array(z.any()) }), body),
  sourceOf: ({ content, area, prompts }) => {
    const pack = content as { titleKo?: unknown };
    if (typeof pack.titleKo !== "string") throw new Error("꼴이 어긋남");
    return {
      pack: content as never,
      promptKey: JSON.stringify([
        pack.titleKo,
        area.cefr,
        area.unitWords.length,
        prompts,
      ]),
    };
  },
  open: (_source, { lessonId }) =>
    nowOf({
      lessonId,
      deskNo: 0,
      turn: 0,
      round: 0,
      phase: "child",
      why: null,
      held: null,
      startedAt: 0,
      say: ["{NAME}, 어서 와요."],
      offers: ["{NAME} 이야기 더 해 주세요"],
      trail: [],
      isDone: false,
    }),
  act(_source, state, act, { receivedAt, fillName }) {
    const s = sOf(state);
    if (act.deskId !== `d${s.deskNo}`)
      throw new Refused("behind", "지난 책상에 대한 입력이라 받지 않았다");
    if (act.turn !== s.turn + 1)
      throw new Refused("behind", "지난 차례의 입력이라 받지 않았다");
    let held = act;
    if (act.kind === "talk" && act.isOffer) {
      const own = s.offers.find((offer) => fillName(offer) === act.text);
      if (own === undefined)
        throw new Refused("bad", "선생님이 지금 내어 준 말에 없는 글이다");
      held = { ...act, text: own };
    }
    Object.assign(s, {
      held,
      round: 1,
      phase: "teacher",
      startedAt: receivedAt,
      offers: [],
    });
    return { ...nowOf(s), request: requestOf(s) };
  },
  retry(_source, state, hold, receivedAt) {
    const s = sOf(state);
    checkHold(s, hold);
    Object.assign(s, {
      round: s.round + 1,
      phase: "teacher",
      why: null,
      startedAt: receivedAt,
    });
    return { ...nowOf(s), request: requestOf(s) };
  },
  linesOf: (_source, text) =>
    [
      ...(text.split('"say":[')[1]?.split("]")[0] ?? "").matchAll(
        /"([^"]*)"(?=[,\]]|$)/g,
      ),
    ].map(([, ko]) => talkOf(ko)),
  answered(_source, state, text) {
    const s = sOf(state);
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {}
    const answer = AnswerSchema.safeParse(json);
    if (!answer.success) {
      Object.assign(s, { phase: "stalled", why: "invalid" });
      return { type: "invalid", issues: ["say"], ...nowOf(s) };
    }
    const held = s.held as LiveAct;
    const isBaseDone = answer.data.done && !s.isDone;
    const turn = turnOf(s, held, { say: answer.data.say }, null);
    s.trail.push({ turn: held.turn, noReply: null });
    Object.assign(s, {
      turn: held.turn,
      held: null,
      phase: "child",
      say: answer.data.say,
      deskNo: s.deskNo + 1,
      isDone: s.isDone || answer.data.done,
    });
    return { type: "answered", turn, isBaseDone, ...nowOf(s) };
  },
  stall(_source, state, why) {
    const s = sOf(state);
    Object.assign(s, { phase: "stalled", why });
    return nowOf(s);
  },
  cancel(_source, state, hold) {
    const s = sOf(state);
    checkHold(s, hold);
    Object.assign(s, { phase: "stalled", why: "cancelled" });
    return nowOf(s);
  },
  skip(_source, state, hold) {
    const s = sOf(state);
    checkHold(s, hold);
    const turn = lose(s, s.why ?? "failed");
    s.phase = "child";
    return { ...nowOf(s), turn };
  },
  close(_source, { state, peeks }, why) {
    const s = sOf(state);
    const turn = s.held ? lose(s, s.why ?? why) : null;
    s.phase = "closed";
    const view = viewOf(s, { now: 0, slowAfterMs: 0 });
    return {
      turn,
      recap: {
        ...view,
        recap: { goalKo: "{NAME}의 목표", items: s.trail, peeks: peeks.length },
      } as unknown as SlimView,
    };
  },
  leftoverOf(state) {
    const s = sOf(state);
    return s.held ? turnOf(s, s.held, null, "version") : null;
  },
  addPeeks(notes, peeks, { turnNo, receivedAt }) {
    const fresh = peeks.filter(
      (p) => !notes.some((n) => n.sentenceId === p.sentenceId),
    );
    return fresh.length === 0
      ? null
      : [
          ...notes,
          ...fresh.map(
            (p): PeekNote => ({
              ...p,
              afterTurn: p.afterTurn ?? turnNo,
              at: receivedAt,
            }),
          ),
        ];
  },
  view: (_source, state, at) => ({
    ...viewOf(sOf(state), at),
    resumed: at.isResumed,
    voice: at.voice,
  }),
  fixedOf: () => ({ lesson: {}, stories: {} }) as unknown as LiveFixed,
};
export const fakeKit: TutorKit = { engine: fakeEngine, prompts: { a: "가" } };
/** 판이 오른 엔진. */
export const nextKit: TutorKit = {
  ...fakeKit,
  engine: { ...fakeEngine, version: "fake-2" },
};

export const LESSON_LEVEL = 1;
/** 수업 한 칸. 시험용 시드의 읽기 1단계에 놓는다. */
export async function insertLesson(db: Db, lessonNo = 1): Promise<string> {
  const [row] = await db
    .insert(lessons)
    .values({
      area: "reading",
      level: LESSON_LEVEL,
      unit: 1,
      kind: "tutor",
      lessonNo,
      listTitle: `읽기 ${lessonNo}`,
      content: story,
      newWords: [],
      unitWords: [],
      generation: {},
      revision: await currentSeedRevision({ db }),
      correction: 0,
    })
    .onConflictDoNothing()
    .returning({ id: lessons.id });
  if (row) return row.id;
  const [had] = await db
    .select({ id: lessons.id })
    .from(lessons)
    .where(and(eq(lessons.kind, "tutor"), eq(lessons.lessonNo, lessonNo)));
  return had.id;
}

export type Opened = {
  sessionId: string;
  profileId: string;
  lessonId: string;
};
/** 집을 비우고 새 수업을 하나 연다. */
export async function openLesson(
  db: Db,
  { kit = fakeKit, at = NOW }: { kit?: TutorKit; at?: Date } = {},
): Promise<Opened> {
  const profileId = await resetHousehold(db);
  const lessonId = await insertLesson(db);
  return {
    profileId,
    lessonId,
    sessionId: await openSession(db, { profileId, lessonId, kit, at }),
  };
}
export async function openSession(
  db: Db,
  {
    profileId,
    lessonId,
    kit = fakeKit,
    at = NOW,
  }: { profileId: string; lessonId: string; kit?: TutorKit; at?: Date },
): Promise<string> {
  const [lesson] = await db
    .select()
    .from(lessons)
    .where(eq(lessons.id, lessonId));
  const start = await prepareTutorLesson(db, { profileId, lesson }, kit);
  return db.transaction(async (tx) => {
    const [session] = await tx
      .insert(sessions)
      .values({
        profileId,
        area: "reading",
        level: lesson.level,
        unit: lesson.unit,
        lessonId,
        kind: "tutor",
        status: "in_progress",
        startedAt: at,
        seedRevision: lesson.revision,
        seedCorrection: lesson.correction,
      })
      .returning({ id: sessions.id });
    await insertTutorLesson(
      tx,
      { sessionId: session.id, profileId, start, at },
      kit,
    );
    return session.id;
  });
}

export const actOf = (
  sessionId: string,
  over: Partial<Record<string, unknown>> = {},
): LiveAct =>
  ({
    kind: "talk",
    text: "왜 울었어요?",
    lessonId: sessionId,
    deskId: "d0",
    turn: 1,
    clickedAt: 0,
    ...over,
  }) as unknown as LiveAct;
export const turnBody = (
  sessionId: string,
  over: Partial<Record<string, unknown>> = {},
  attemptId: string = randomUUID(),
): TutorTurnBody => ({
  attemptId,
  kind: "act",
  act: actOf(sessionId, over),
});

export async function rowOf(db: Db, sessionId: string) {
  const [row] = await db
    .select()
    .from(tutorLessons)
    .where(eq(tutorLessons.sessionId, sessionId));
  return row;
}
export async function sessionOf(db: Db, sessionId: string) {
  const [row] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId));
  return row;
}
export const turnsOf = (db: Db, sessionId: string) =>
  db
    .select()
    .from(tutorTurns)
    .where(eq(tutorTurns.sessionId, sessionId))
    .orderBy(asc(tutorTurns.turnNo));
/** 상태를 바로 적는다(시험이 '부르는 중' 같은 때를 만든다). */
export async function putNow(
  db: Db,
  sessionId: string,
  { state, phase, turnNo, roundNo }: TutorNow,
  more: Partial<typeof tutorLessons.$inferInsert> = {},
) {
  await db
    .update(tutorLessons)
    .set({ state, phase, turnNo, roundNo, ...more })
    .where(eq(tutorLessons.sessionId, sessionId));
}

export const callsOf = (db: Db, sessionId: string) =>
  db
    .select()
    .from(aiCalls)
    .where(eq(aiCalls.sessionId, sessionId))
    .orderBy(asc(aiCalls.calledAt));

// ── 끝점 부르기 ──

export async function linesOf(response: Response): Promise<TutorLine[]> {
  const text = await response.text();
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as TutorLine);
}

type Pace = {
  times?: number;
  usage?: FakeUsage;
  speed?: "fast" | "standard";
  chunks?: number;
  delayMs?: number;
  firstDelayMs?: number;
};
/** 이 JSON 을 흘려보내는 응답 규칙. 적지 않으면 한 번 쓰고 버린다. */
export function replyRule(
  json: unknown,
  { times = 1, usage, speed = "fast", ...pace }: Pace = {},
): FakeRule {
  const body = messageBody({
    model: TEST_SETTINGS["ai.model.reading_tutor"].value,
    json,
    ...(usage ? { usage } : {}),
  });
  return {
    reply: {
      kind: "stream",
      body: { ...body, usage: { ...(body.usage as object), speed } },
      ...pace,
    },
    times,
  };
}
/** 가짜 엔진이 읽는 응답. */
export const answerRule = (
  say: string[],
  { done = false, ...pace }: Pace & { done?: boolean } = {},
): FakeRule => replyRule({ say, done }, pace);

const HOST = "momo.test";
/** 몇 번째 거래를 실패시킬지 정한 DB. fail 은 시작하지 못한 것이고, drop 은 저장까지 되었는데 그 답을 받기 전에 끊긴 것이다. */
function failing(
  db: Db,
  { fail, drop }: { fail: readonly number[]; drop: readonly number[] },
): Db {
  let count = 0;
  return new Proxy(db, {
    get(target, key, self) {
      if (key !== "transaction") return Reflect.get(target, key, self);
      return async (...args: Parameters<Db["transaction"]>) => {
        count += 1;
        const at = count;
        if (fail.includes(at)) throw new Error("연결이 끊겼다");
        const result = await target.transaction(...args);
        if (drop.includes(at)) throw new Error("저장된 뒤 연결이 끊겼다");
        return result;
      };
    },
  });
}

export type TutorBench = ReturnType<typeof benchOf>;
/** 서버 인스턴스 하나. 끝점과 같은 함수를 요청 객체로 부른다. */
export function benchOf(
  db: Db,
  {
    kit = fakeKit,
    failTransactions = [],
    dropTransactions = [],
    slimOf = (view) => view as unknown as SlimView,
  }: {
    kit?: TutorKit;
    failTransactions?: readonly number[];
    dropTransactions?: readonly number[];
    slimOf?: TutorDeps["slimOf"];
  } = {},
) {
  const fake = createFakeAnthropic();
  const client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: async (...args) => {
      await bench.onSend?.();
      return fake.fetch(...args);
    },
  });
  const clock = { at: NOW };
  const waits: number[] = [];
  const deps: TutorDeps = {
    db: failing(db, { fail: failTransactions, drop: dropTransactions }),
    now: () => clock.at,
    kit,
    slimOf,
    client: () => client,
    wait: async (ms) => {
      waits.push(ms);
      await bench.onWait?.();
    },
  };
  const request = (
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ) =>
    new Request(`https://${HOST}/api/tutor/${path}`, {
      headers: { host: HOST, ...headers },
      ...(body === undefined
        ? {}
        : {
            method: "POST",
            body: typeof body === "string" ? body : JSON.stringify(body),
          }),
    });
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    request("", body, { origin: `https://${HOST}`, ...headers });
  const bench = {
    fake,
    clock,
    waits,
    deps,
    onWait: undefined as (() => Promise<void>) | undefined,
    /** Claude 에 보낼 때마다, 응답이 오기 전에 하는 일(오래 걸림 · 그사이의 취소). */
    onSend: undefined as (() => unknown) | undefined,
    /** 시계를 돌린다. */
    pass(ms: number) {
      clock.at = new Date(clock.at.getTime() + ms);
    },
    turn: (id: string, body: TutorTurnBody, headers = {}) =>
      answerTurn(post(body, headers), id, deps),
    async turnLines(id: string, body: TutorTurnBody) {
      const { response, done } = await answerTurn(post(body), id, deps);
      const lines = await linesOf(response);
      await done;
      return lines;
    },
    move: (id: string, body: TutorMoveBody) => answerMove(post(body), id, deps),
    peek: (id: string, body: LivePeeks) => answerPeek(post(body), id, deps),
    open: (id: string, query = "", headers = {}) =>
      answerOpen(request(query, undefined, headers), id, deps),
    pulse: (id: string) =>
      answerOpen(request("?pulse=1", undefined, {}), id, deps),
    /** 첫째 거래까지만 간다(부르던 서버가 그 뒤에 죽은 것). */
    async acceptOnly(sessionId: string, body: TutorTurnBody) {
      const child = await readTutorChild(db);
      if (!child) throw new Error("아이 없음");
      return acceptTurn(deps, { child, sessionId }, kit.engine.readTurn(body));
    },
    /** 같은 아이가 같은 수업을 다시 연다. */
    async openNext(sessionId: string) {
      const { profileId, lessonId } = await rowOf(db, sessionId);
      return openSession(db, { profileId, lessonId, kit });
    },
  };
  return bench;
}
