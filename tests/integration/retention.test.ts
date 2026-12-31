// 보관 기간이 지난 원문 지우기(정본 5.1 · AC-N4 의 원문 삭제). 기준일의 바로 앞과 뒤, 두 번 돌리기, 설정이 이상한 때, 남는 것, 글이 지워진 수업을 여는
// 화면을 실제 DB 에서 본다. 기록은 바로 넣고 화면은 실제 읽기 함수로 연다. 아이의 이름과 말은 지어낸 값이다.
import { randomUUID } from "node:crypto";
import { asc, eq, sql } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  talkClosingAttemptId,
  talkStartAttemptId,
} from "@/core/conversation/attempt";
import { talkMoveOf } from "@/core/conversation/move";
import { TalkLessonSchema } from "@/core/seed/schema/lesson";
import {
  attempts,
  sessions,
  talkKoHelps,
  talkSummaries,
  talkTurns,
  tutorLessons,
  tutorTurns,
} from "@/db/schema/learning";
import { aiCalls, settings } from "@/db/schema/operations";
import type { Clock } from "@/server/clock";
import { loadTalkLessonView, talkClosingStatus } from "@/server/conversation";
import { closeIdleTalks } from "@/server/conversation/closing";
import type { Db } from "@/server/db";
import { readLessonList } from "@/server/lesson-list";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import {
  readReadingItem,
  readRecent,
  readRecordItem,
} from "@/server/parent/recent";
import { readTalkList, readTalkRecord } from "@/server/parent/talk-log";
import { eraseOldTexts, type RetentionOutcome } from "@/server/retention";
import { startLessonSession } from "@/server/session";
import { loadResultView } from "@/server/session/result";
import { retryPendingFeedback } from "@/server/writing/composition";
import {
  addAttempt,
  addChild,
  addSession,
  COMPOSITION_LEVEL,
  emptyHousehold,
  lessonOf,
  newDevice,
  setupChildrenDb,
} from "./children-fixture";
import {
  harnessOf,
  NOW,
  resetHousehold,
  type TalkDb,
  type TalkHarness,
} from "./talk-fixture";
import { benchOf, insertLesson, openSession } from "./tutor-fixture";

vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
// 접근 쿠키의 기한을 시험의 시각으로 본다
vi.mock("@/server/clock", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/clock")>()),
  now: () => new Date("2026-10-22T19:00:00+09:00"),
}));

const KEY = "data.text_retention_months";
/** 열두 달 앞(NOW 는 2026-10-22 19:00, 서울). 이 시각의 기록은 아직 남긴다. */
const CUTOFF = new Date("2025-10-22T19:00:00+09:00");
const before = (ms: number) => new Date(CUTOFF.getTime() - ms);
const MINUTE = 60_000;
/** 기간을 갓 넘긴 기록 · 한 시간 앞에 시작한 수업. */
const OLD = before(1);
const STARTED = before(60 * MINUTE);
const clock: Clock = { now: () => NOW, shiftDays: 0 };
/** 아이의 글과 선생님의 말에 심는 낱말(지운 뒤 DB 어디에도 없어야 한다). */
const MARK = "zebra-secret";

let setup: TalkDb;
let db: Db;
let h: TalkHarness;
let profileId: string;
let ctx: ParentContext;

const run = () => eraseOldTexts({ db, clock });
const none = {
  ok: true,
  attempts: 0,
  talks: 0,
  readings: 0,
  failures: 0,
  isCut: false,
} satisfies RetentionOutcome;

async function setMonths(value: unknown): Promise<void> {
  await db.delete(settings).where(eq(settings.key, KEY));
  await db
    .insert(settings)
    .values({ key: KEY, scope: "household", value, version: 1 });
}
/** 학습 기록 일곱 표의 모든 행. */
async function dump() {
  return {
    sessions: await db.select().from(sessions).orderBy(asc(sessions.id)),
    attempts: await db.select().from(attempts).orderBy(asc(attempts.id)),
    turns: await db.select().from(talkTurns).orderBy(asc(talkTurns.id)),
    helps: await db.select().from(talkKoHelps).orderBy(asc(talkKoHelps.id)),
    summaries: await db.select().from(talkSummaries),
    lessons: await db
      .select()
      .from(tutorLessons)
      .orderBy(asc(tutorLessons.sessionId)),
    tutorTurns: await db.select().from(tutorTurns).orderBy(asc(tutorTurns.id)),
  };
}
const of = async <K extends keyof Awaited<ReturnType<typeof dump>>>(
  table: K,
  sessionId: string,
) =>
  ((await dump())[table] as unknown as { sessionId: string }[]).filter(
    (row) => row.sessionId === sessionId,
  ) as unknown as Awaited<ReturnType<typeof dump>>[K];
const sessionOf = async (id: string) =>
  (await dump()).sessions.find((row) => row.id === id);

beforeAll(async () => {
  setup = await setupChildrenDb();
  db = setup.db;
  await db
    .insert(settings)
    .values({
      key: "parent.recent_items",
      scope: "household",
      value: 50,
      version: 1,
    })
    .onConflictDoNothing();
});
afterAll(() => setup?.testDb.drop());
beforeEach(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  await newDevice();
  h = harnessOf(db);
  profileId = await resetHousehold(db);
  const read = await readParentContext({ db, now: NOW });
  if (!read) throw new Error("문맥 없음");
  ctx = read;
  await setMonths(12);
});

// ── 지울 기록 ──

const DONE = {
  status: "completed",
  startedAt: STARTED,
  completedAt: OLD,
  learningDay: "2025-10-22",
} as const;
type SessionOver = NonNullable<Parameters<typeof addSession>[3]>;
const final = (kind: string, rest: object) => ({
  v: 1,
  kind,
  step: "final",
  ...rest,
});

/** 끝낸 회화. 글이 드는 칸을 모두 채운다. last 는 마지막 아이 말의 시각이다. */
async function talk({
  last = OLD,
  closing = { state: "ready" } as { state: string; claimedAt?: string } | null,
  ...session
}: SessionOver & {
  last?: Date;
  closing?: { state: string; claimedAt?: string } | null;
} = {}): Promise<string> {
  const id = await addSession(db, profileId, "talk", {
    ...DONE,
    talkSegment: "wrap_up",
    englishSentences: 1,
    ...session,
  });
  const { card } = TalkLessonSchema.parse((await lessonOf(db, "talk")).content);
  expect(card).toBeDefined();
  await db.insert(attempts).values([
    {
      sessionId: id,
      clientAttemptId: talkStartAttemptId(id),
      activityNo: 1,
      input: { v: 1, kind: "talk-start", metBefore: [], teacherKey: "mina" },
      attemptedAt: STARTED,
      status: "done",
    },
    {
      sessionId: id,
      clientAttemptId: randomUUID(),
      activityNo: 2,
      input: {
        v: 1,
        kind: "talk-wrapup",
        step: "final",
        target: MARK,
        index: 0,
        heard: [MARK],
        failures: 0,
      },
      attemptedAt: OLD,
      score: 1,
      wordCount: 2,
      status: "done",
    },
    ...(closing
      ? [
          {
            sessionId: id,
            clientAttemptId: talkClosingAttemptId(id),
            activityNo: 0,
            input: null,
            // 홈 진입 정리는 끝맺음을 나중 시각으로 적는다
            attemptedAt: NOW,
            aiFeedback:
              closing.state === "pending"
                ? { failures: 0, ...closing }
                : {
                    state: "ready",
                    value: {
                      farewell: MARK,
                      farewellKo: "안녕",
                      goodLines: [MARK],
                      nextTime: [],
                    },
                  },
            status:
              closing.state === "pending"
                ? ("awaiting_feedback" as const)
                : ("done" as const),
          },
        ]
      : []),
  ]);
  await db.insert(talkTurns).values([
    {
      sessionId: id,
      turnNo: 1,
      segment: "talk",
      speaker: "tori",
      text: `${MARK}?`,
      toriKo: MARK,
      recast: MARK,
      explanation: MARK,
      toriRewrite: MARK,
      move: talkMoveOf({ kind: "ai" }),
      newWords: ["apple"],
      recordedAt: STARTED,
    },
    {
      sessionId: id,
      turnNo: 1,
      segment: "talk",
      speaker: "child",
      clientAttemptId: randomUUID(),
      text: MARK,
      inputMode: "speech",
      hintKind: "english",
      stuckPhrase: MARK,
      selfUsedWords: [MARK],
      saidWords: ["apple"],
      sentUserMessage: MARK,
      wordCount: 3,
      recordedAt: last,
    },
  ]);
  await db.insert(talkKoHelps).values({
    sessionId: id,
    turnNo: 1,
    seq: 1,
    clientAttemptId: randomUUID(),
    question: MARK,
    sayKo: MARK,
    teachEn: MARK,
    teachKo: MARK,
    shownEn: [MARK],
    kind: "expression",
    replays: 2,
    askedAt: STARTED,
  });
  await db.insert(talkSummaries).values({
    profileId,
    sessionId: id,
    learningDay: "2025-10-22",
    summary: MARK,
    recordedAt: NOW,
  });
  return id;
}

/** AI 읽기 수업. last 는 마지막 차례의 시각이다. */
async function reading({
  last = OLD,
  row = {},
  session = {},
  turn = {},
}: {
  last?: Date;
  row?: Partial<typeof tutorLessons.$inferInsert>;
  session?: Partial<typeof sessions.$inferInsert>;
  turn?: Partial<typeof tutorTurns.$inferInsert>;
} = {}): Promise<string> {
  const id = await openSession(db, {
    profileId,
    lessonId: await insertLesson(db),
    at: STARTED,
  });
  await db.insert(tutorTurns).values({
    sessionId: id,
    profileId,
    turnNo: 1,
    clientAttemptId: randomUUID(),
    segment: "check",
    inputKind: "answer",
    deskKind: "choose",
    materialId: "c1",
    input: { kind: "answer", text: MARK },
    output: { say: [{ type: "talk", ko: MARK }] },
    checkKind: "info",
    result: "unaided",
    helped: false,
    createdAt: last,
    ...turn,
  });
  await db
    .update(tutorLessons)
    .set({
      phase: "closed",
      state: null,
      peeks: [{ word: MARK }],
      recap: { recap: { items: [], say: MARK } },
      closedAt: OLD,
      updatedAt: OLD,
      ...row,
    })
    .where(eq(tutorLessons.sessionId, id));
  await db
    .update(sessions)
    .set({ ...DONE, ...session })
    .where(eq(sessions.id, id));
  return id;
}

const FEEDBACK = {
  state: "ready",
  value: {
    praise: MARK,
    corrections: [],
    modelAnswer: MARK,
    rubric: { task: 3, grammar: 3, vocabulary: 3 },
  },
};
const draft = () =>
  addSession(db, profileId, "writing", {
    ...DONE,
    level: COMPOSITION_LEVEL,
    writingPart: "draft",
  });

// ── 시험 ──

describe("읽기 · 쓰기 · 말하기의 시도", () => {
  it("기준 시각의 바로 앞은 글과 첨삭을 비우고, 기준 시각과 그 뒤는 그대로 둔다", async () => {
    const id = await draft();
    const add = (attemptedAt: Date) =>
      addAttempt(db, id, 2, final("draft", { text: MARK }), {
        attemptedAt,
        aiFeedback: FEEDBACK,
        score: 0.75,
        wordCount: 5,
        wordResults: [{ word: "apple", ok: true }],
      });
    const [old, same, newer] = [
      await add(OLD),
      await add(CUTOFF),
      await add(NOW),
    ];
    const was = await dump();
    expect(await run()).toEqual({ ...none, attempts: 1 });
    const now = await dump();
    expect(now.sessions).toEqual(was.sessions);
    const row = (rows: typeof was, client: string) =>
      rows.attempts.find((r) => r.clientAttemptId === client);
    expect(row(now, old)).toEqual({
      ...row(was, old),
      input: null,
      aiFeedback: null,
    });
    for (const kept of [same, newer])
      expect(row(now, kept)).toEqual(row(was, kept));
    const [empty] = await db
      .select({
        isEmpty: sql<boolean>`${attempts.input} is null and ${attempts.aiFeedback} is null`,
      })
      .from(attempts)
      .where(eq(attempts.clientAttemptId, old));
    expect(empty?.isEmpty).toBe(true);
  });

  it("아이의 답이 없는 시도(미리보기의 낱말 · 넘겨 본 활동)는 남고, 모르는 꼴은 비운다", async () => {
    const id = await addSession(db, profileId, "reading", DONE);
    const kept = [
      final("preview", { shownWords: ["apple"] }),
      { shownWords: ["apple"] },
      final("reading-passage", { tappedWords: ["apple"] }),
    ];
    const gone = [
      final("reading-question", { tries: [2] }),
      { kind: "text", text: MARK },
      { said: MARK },
      MARK,
    ];
    const at = { attemptedAt: OLD };
    const ids = [];
    for (const input of [...kept, ...gone])
      ids.push(await addAttempt(db, id, 1, input, at));
    // 남길 시도에 첨삭이 붙어 있으면 첨삭만 비운다
    const noted = await addAttempt(db, id, 1, kept[0], {
      ...at,
      aiFeedback: FEEDBACK,
    });
    expect(await run()).toEqual({ ...none, attempts: gone.length + 1 });
    const rows = (await dump()).attempts;
    expect(
      ids.map((c) => rows.find((r) => r.clientAttemptId === c)?.input),
    ).toEqual([...kept, ...gone.map(() => null)]);
    expect(rows.find((r) => r.clientAttemptId === noted)).toMatchObject({
      input: kept[0],
      aiFeedback: null,
    });
  });

  it("첨삭을 기다리던 글은 기다림을 끝내고, 밀린 첨삭이 AI 를 부르지 않는다", async () => {
    const id = await draft();
    const client = await addAttempt(db, id, 2, final("draft", { text: MARK }), {
      attemptedAt: OLD,
      aiFeedback: { state: "pending", failures: 0, refusals: 0 },
      status: "awaiting_feedback",
    });
    await run();
    const row = (await dump()).attempts.find(
      (r) => r.clientAttemptId === client,
    );
    expect(row).toMatchObject({ status: "feedback_failed", input: null });
    expect(await retryPendingFeedback({ profileId }, { db })).toBe(0);
  });

  it("한 묶음보다 많아도 모두 비운다", async () => {
    const id = await addSession(db, profileId, "reading", DONE);
    const many = 1001;
    await db.insert(attempts).values(
      Array.from({ length: many }, () => ({
        sessionId: id,
        clientAttemptId: randomUUID(),
        activityNo: 1,
        input: final("reading-question", { tries: [1] }),
        attemptedAt: OLD,
        status: "done" as const,
      })),
    );
    expect(await run()).toEqual({ ...none, attempts: many });
    expect((await of("attempts", id)).every((r) => r.input === null)).toBe(
      true,
    );
  });
});

describe("회화", () => {
  it("모든 기록이 기간을 넘긴 대화의 글을 비우고, 수 · 단원 단어 · 입력 방식 · 힌트 종류는 남긴다", async () => {
    const id = await talk();
    const was = await dump();
    expect(await run()).toEqual({ ...none, talks: 1 });
    const now = await dump();
    expect(JSON.stringify(now)).not.toContain(MARK);
    expect(now.sessions).toEqual(was.sessions);
    expect(now.summaries).toEqual([]);
    const child = (rows: typeof was) =>
      rows.turns.find((r) => r.speaker === "child");
    expect(child(now)).toEqual({
      ...child(was),
      text: null,
      selfUsedWords: null,
      sentUserMessage: null,
      stuckPhrase: "",
    });
    expect((await of("helps", id))[0]).toMatchObject({
      question: "",
      kind: "expression",
      replays: 2,
    });
    expect(
      now.attempts.map((r) => [r.score, r.wordCount, r.attemptedAt]),
    ).toEqual(was.attempts.map((r) => [r.score, r.wordCount, r.attemptedAt]));
  });

  it("마지막 말이 기준 시각이거나 그 뒤면 대화 전체를 그대로 둔다", async () => {
    await talk({ last: CUTOFF });
    const was = await dump();
    expect(await run()).toEqual(none);
    expect(await dump()).toEqual(was);
  });

  it("열린 채 남은 대화는 닫고 비운다. 홈 진입 정리가 그 뒤에 끝맺음을 부르지 않는다", async () => {
    const going = await talk({
      status: "in_progress",
      talkSegment: "talk",
      completedAt: null,
      learningDay: null,
      closing: null,
    });
    const more = await talk({ talkSegment: "talk", closing: null });
    expect(await run()).toEqual({ ...none, talks: 2 });
    expect(await sessionOf(going)).toMatchObject({
      status: "aborted",
      learningDay: "2026-10-22",
    });
    expect(await sessionOf(more)).toMatchObject({
      status: "completed",
      talkSegment: "wrap_up",
      completedAt: OLD,
    });
    expect(JSON.stringify(await dump())).not.toContain(MARK);
    expect(await closeIdleTalks({ profileId, at: NOW }, h.deps())).toBe(0);
    expect(await db.select().from(aiCalls)).toEqual([]);
  });

  it("끝맺음을 부르는 중인 대화는 다음 날로 미룬다", async () => {
    const claimed = (at: Date) => ({
      state: "pending",
      claimedAt: at.toISOString(),
    });
    await talk({ closing: claimed(new Date(NOW.getTime() - MINUTE)) });
    const was = await dump();
    expect(await run()).toEqual(none);
    expect(await dump()).toEqual(was);
    const tomorrow = new Date(NOW.getTime() + 24 * 60 * MINUTE);
    expect(
      await eraseOldTexts({ db, clock: { now: () => tomorrow, shiftDays: 0 } }),
    ).toEqual({ ...none, talks: 1 });
    expect(JSON.stringify(await dump())).not.toContain(MARK);
  });
});

describe("AI 읽기 수업", () => {
  it("닫힌 수업의 답 · 선생님의 말 · 편 뜻 · 끝 종이를 비우고 결과 칸은 남긴다", async () => {
    const id = await reading();
    const was = await dump();
    expect(await run()).toEqual({ ...none, readings: 1 });
    const now = await dump();
    expect(JSON.stringify(now)).not.toContain(MARK);
    expect(now.sessions).toEqual(was.sessions);
    expect(now.lessons).toEqual([
      { ...was.lessons[0], state: null, peeks: [], recap: null },
    ]);
    expect(await of("tutorTurns", id)).toEqual([
      { ...was.tutorTurns[0], input: null, output: null },
    ]);
  });

  it("마지막 차례가 기준 시각이거나, 열린 수업을 기간 안에 썼으면 그대로 둔다", async () => {
    await reading({ last: CUTOFF, row: { closedAt: NOW } });
    await reading({
      row: { phase: "child", closedAt: null, recap: null, updatedAt: CUTOFF },
      session: { status: "completed" },
    });
    const was = await dump();
    expect(await run()).toEqual(none);
    expect(await dump()).toEqual(was);
  });

  it("나중에 저절로 닫히며 적힌 차례는 기간을 늘리지 않는다", async () => {
    await reading({
      last: NOW,
      row: { closedAt: NOW, updatedAt: NOW },
      turn: { noReply: "stale" },
    });
    expect(await run()).toEqual({ ...none, readings: 1 });
    expect(JSON.stringify(await dump())).not.toContain(MARK);
  });

  it("열린 채 남은 수업은 닫고 비운다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await reading({
      row: {
        phase: "child",
        closedAt: null,
        recap: null,
        state: { held: null, turn: 1, say: [MARK], trail: [], offers: [] },
      },
      session: { status: "in_progress", completedAt: null, learningDay: null },
    });
    expect(await run()).toEqual({ ...none, readings: 1 });
    expect(await sessionOf(id)).toMatchObject({ status: "aborted" });
    expect((await of("lessons", id))[0]).toMatchObject({
      phase: "closed",
      state: null,
      recap: null,
      closedAt: NOW,
    });
    expect(JSON.stringify(await dump())).not.toContain(MARK);
  });
});

/** 세 갈래의 지난 기록과 남길 기록 하나. */
async function everything() {
  const read = await addSession(db, profileId, "reading", {
    ...DONE,
    score: 1,
  });
  await addAttempt(db, read, 1, final("preview", { shownWords: ["apple"] }), {
    attemptedAt: OLD,
  });
  const question = await addAttempt(
    db,
    read,
    2,
    final("reading-question", { tries: [1] }),
    { attemptedAt: OLD, score: 1 },
  );
  const written = await draft();
  const text = await addAttempt(
    db,
    written,
    2,
    final("draft", { text: MARK }),
    { attemptedAt: OLD, aiFeedback: FEEDBACK, score: 0.75 },
  );
  const recent = await addSession(db, profileId, "reading", {
    status: "completed",
    completedAt: NOW,
    learningDay: "2026-10-22",
  });
  await addAttempt(db, recent, 2, final("reading-question", { tries: [2] }));
  return {
    read,
    written,
    talked: await talk(),
    tutored: await reading(),
    question,
    text,
  };
}

describe("지우지 않는 때와 되풀이", () => {
  it("두 번 돌려도 처음과 같고 둘째에는 지운 것이 없다", async () => {
    await everything();
    expect(await run()).toEqual({
      ...none,
      attempts: 2,
      talks: 1,
      readings: 1,
    });
    const once = await dump();
    expect(await run()).toEqual(none);
    expect(await dump()).toEqual(once);
  });

  it("설정이 없거나 이상하면 아무것도 지우지 않는다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await everything();
    const was = await dump();
    const refused = { ok: false, why: "setting" };
    await db.delete(settings).where(eq(settings.key, KEY));
    expect(await run()).toEqual(refused);
    for (const bad of [0, -12, 1, 5, 12.5, "12", true, [12], { months: 12 }]) {
      await setMonths(bad);
      expect(await run(), JSON.stringify(bad)).toEqual(refused);
    }
    expect(await dump()).toEqual(was);
    expect(error).toHaveBeenCalled();
  });

  it("시계를 당긴 배포에서는 아무것도 지우지 않는다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await everything();
    const was = await dump();
    expect(
      await eraseOldTexts({ db, clock: { now: () => NOW, shiftDays: 400 } }),
    ).toEqual({ ok: false, why: "clock_shifted" });
    expect(await dump()).toEqual(was);
  });

  it("시간이 다 되면 새 묶음을 시작하지 않고, 다음에 이어서 한다", async () => {
    await everything();
    let asked = 0;
    // 처음 물은 뒤로는 한도를 넘긴 시각이다
    const slow: Clock = {
      now: () => new Date(NOW.getTime() + (asked++ === 0 ? 0 : 300_000)),
      shiftDays: 0,
    };
    expect(await eraseOldTexts({ db, clock: slow })).toEqual({
      ...none,
      isCut: true,
    });
    expect(await run()).toMatchObject({ talks: 1, readings: 1, isCut: false });
  });

  it("로그에는 수만 있다", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const ids = await everything();
    await run();
    const said = info.mock.calls.flat().join("\n");
    expect(said).toContain("시도 2 · 회화 1 · AI 읽기 수업 1");
    for (const word of [MARK, profileId, ...Object.values(ids)])
      expect(said).not.toContain(word);
  });
});

describe("글이 지워진 수업의 화면", () => {
  it("부모 화면의 목록과 전체 보기가 '삭제된 기록'으로 열린다", async () => {
    const { read, written, talked, tutored, question, text } =
      await everything();
    await run();
    const rows = await readRecent(ctx);
    for (const id of [read, written, talked, tutored])
      expect(
        rows.find((r) => r.activity.sessionId === id),
        id,
      ).toMatchObject({ erased: true, firstLine: null });
    const items = await db
      .select({ id: attempts.id, client: attempts.clientAttemptId })
      .from(attempts);
    for (const client of [question, text]) {
      const item = await readRecordItem(
        ctx,
        items.find((r) => r.client === client)?.id ?? "",
      );
      expect(item).toMatchObject({ erased: true, feedback: [] });
    }
    expect(await readTalkRecord(ctx, talked)).toMatchObject({
      erased: true,
      entries: [],
      summary: null,
    });
    expect(await readTalkList(ctx)).toEqual({ recent: [], earlier: [] });
    expect(await readReadingItem(ctx, tutored)).toMatchObject({ erased: true });
  });

  it("아이 화면의 결과 · 목록 · 회화 · 끝 종이가 오류 없이 답하고, 그 쓰기 수업을 다시 시작할 수 있다", async () => {
    await emptyHousehold(db);
    profileId = await addChild(db, {
      displayName: "하늘",
      englishName: "Sky",
      startLevels: {
        reading: 1,
        writing: COMPOSITION_LEVEL,
        speaking: 1,
        talk: 1,
      },
    });
    const { read, written, talked, tutored } = await everything();
    await run();
    const at = { db, now: () => NOW };
    // 미리보기의 낱말은 남아 있어 오늘 만난 단어가 그대로다
    expect(await loadResultView({ sessionId: read }, at)).toMatchObject({
      metWords: [expect.objectContaining({ word: "apple" })],
    });
    expect(await loadResultView({ sessionId: written }, at)).toBeDefined();
    for (const area of ["reading", "writing", "speaking", "talk"] as const)
      expect(await readLessonList({ db, area, now: NOW })).toBeDefined();
    expect(
      await loadTalkLessonView({ sessionId: talked }, h.deps()),
    ).toBeUndefined();
    expect(
      (await talkClosingStatus({ sessionId: talked }, h.deps())).state,
    ).toBe("none");
    // 끝 종이가 없는 수업은 '이어서 할 수 없어요'로 답한다
    const opened = await benchOf(db).open(tutored);
    expect(opened.status).toBeLessThan(500);
    expect(await opened.json()).toMatchObject({ code: "version" });
    const started = await startLessonSession(
      {
        lessonId: (await lessonOf(db, "writing", COMPOSITION_LEVEL)).id,
        confirmAbort: true,
      },
      at,
    );
    expect(started).toMatchObject({ ok: true });
    if (started.ok)
      expect(await sessionOf(started.sessionId)).toMatchObject({
        writingPart: "draft",
        status: "in_progress",
      });
  });
});
