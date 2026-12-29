// 엔진 시험의 도우미: 가짜 선생님과 묶은 수업 하나를 메모리에 두고, 화면이 하는 요청을 대신한다. 끝점 · DB · 네트워크는 없다.
// 기록을 읽는 이름(root · readIn)은 시제품의 시험을 그대로 옮기려고 남긴 것이다. root 는 폴더가 아니라 이 파일 안의 저장소다.
import { expect } from "vitest";
import type {
  LiveAct,
  LiveEnd,
  LiveHold,
  LiveParent,
  LivePeeks,
  LivePracticeFrom,
  LiveView,
} from "@/core/tutor/reading/contract";
import { engine } from "@/core/tutor/reading/engine";
import type { WireLive } from "@/core/tutor/reading/live-schema";
import {
  type PeekNote,
  Refused,
  type TutorNow,
  type TutorRequest,
  type TutorTurn,
} from "@/core/tutor/reading/shape";
import type { LiveSource } from "@/core/tutor/reading/source";
import { readState } from "@/core/tutor/reading/state";
import { fullOf } from "@/core/tutor/reading/wire";
import { baseSource } from "./base-pack";
import {
  fakeTextOf,
  INVALID,
  type LiveFakePlan,
  liveWireOf,
  teachOn,
} from "./fake-teacher";
import { rulesWith } from "./seed-lesson";

/** 저장해 둔 수업 하나. 서버를 다시 켜면 여기에서 잇는다. */
type Kept = {
  source: LiveSource;
  now: TutorNow;
  peeks: PeekNote[];
  /** 닫힌 수업의 화면. */
  closed: LiveView | null;
  turns: TutorTurn[];
};
type Root = Map<string, Kept>;
export type Body = { system: string; messages: { content: string }[] };
type FakeCall = {
  /** 이 수업의 몇 번째 차례인가. */
  step: number;
  body: Body;
};
/** 응답의 꼴 · 글 그대로 · 실패("fail"). 없으면 대본대로 답한다. */
export type Reply = WireLive | string | Response | undefined;
export type Answer = (call: FakeCall) => Reply | Promise<Reply>;
/** 요청의 답. status 200 이 아니면 받지 않은 것이다. */
type Res = { status: number; json: () => Promise<unknown> };

let made = 0;
const isAlive = new Set<{ isOpen: boolean }>();
export const closeAll = () => {
  for (const s of isAlive) s.isOpen = false;
  isAlive.clear();
};
const VOICE = { isOff: false } as unknown as NonNullable<LiveView["voice"]>;

export async function serve(
  {
    source = baseSource,
    lessons = [source],
    root = new Map(),
    slowAfterMs = 12_000,
  }: {
    source?: LiveSource;
    lessons?: readonly LiveSource[];
    root?: Root;
    slowAfterMs?: number;
  } = {},
  { answer }: { answer?: Answer } = {},
) {
  const alive = { isOpen: true };
  isAlive.add(alive);
  const calls: FakeCall[] = [];
  let plan: LiveFakePlan = "normal";
  let at: string | null = null;
  let isResumed = false;
  const kept = () => {
    const own = at === null ? undefined : root.get(at);
    if (!own) throw new Error("열린 수업이 없다");
    return own;
  };
  // 도는 호출이 있던 채로 꺼졌으면 응답 없이 끝난 것으로 적고 잇는다
  const last = [...root].at(-1);
  if (last && !last[1].closed) {
    const [id, own] = last;
    at = id;
    isResumed = true;
    if (own.now.phase === "teacher")
      own.now = engine.stall(
        own.source,
        own.now.state,
        "restarted",
        Date.now(),
      );
  }

  const viewNow = (): LiveView => {
    const { source: own, now, closed } = kept();
    return (
      closed ??
      engine.view(own, now.state, {
        now: Date.now(),
        slowAfterMs,
        isResumed,
        voice: VOICE,
      })
    );
  };
  /** 선생님을 부른다. 그 사이에 차례가 바뀌었으면 온 응답을 버린다. */
  function ask(own: Kept, request: TutorRequest): void {
    const mine = own.now;
    const next = plan;
    plan = "normal";
    setImmediate(async () => {
      const isMine = () => alive.isOpen && own.now === mine;
      if (!isMine()) return;
      const messages = request.messages.map((m) => ({ ...m }));
      const step = messages.filter((m) => m.role === "user").length;
      const body = { system: request.system, messages };
      calls.push({ step, body });
      const given = await answer?.({ step, body });
      if (!isMine() || next === "hang") return;
      const { source: src } = own;
      if (next === "failAll" || given instanceof Response) {
        own.now = engine.stall(src, mine.state, "failed", Date.now());
        return;
      }
      const wire =
        next === "teach"
          ? liveWireOf(teachOn(readState(mine.state).table.desk))
          : given;
      const text =
        next === "invalid"
          ? INVALID
          : typeof wire === "string"
            ? wire
            : wire
              ? JSON.stringify(wire)
              : fakeTextOf(src.lesson, messages);
      const done = engine.answered(src, mine.state, text, Date.now());
      own.now = done;
      if (done.type === "answered") own.turns.push(done.turn);
    });
  }
  function start(parent?: LiveParent, lesson?: string): void {
    const own = lesson
      ? lessons.find((l) => l.lesson.id === lesson)
      : lessons[0];
    if (!own) throw new Refused("bad", "없는 수업이다");
    at = `lesson-${++made}`;
    isResumed = false;
    const rules = rulesWith(parent ?? {});
    root.set(at, {
      source: own,
      now: engine.open(own, { lessonId: at, rules }),
      peeks: [],
      closed: null,
      turns: [],
    });
  }
  const holdNow = (body: unknown): LiveHold => ({
    round: viewNow().pending?.round ?? 0,
    ...(body as Omit<LiveHold, "round">),
  });
  const run: Record<string, (body: unknown) => void> = {
    "/api/start": (body) => {
      const { parent, lesson } = body as {
        parent?: LiveParent;
        lesson?: string;
      };
      start(parent, lesson);
    },
    "/api/act": (body) => {
      const own = kept();
      const turn = engine.readTurn({
        kind: "act",
        attemptId: "시험",
        act: body,
      });
      if (turn.kind !== "act") return;
      const next = engine.act(own.source, own.now.state, turn.act, {
        receivedAt: Date.now(),
        fillName: (text) => text,
      });
      own.now = next;
      ask(own, next.request);
    },
    "/api/retry": (body) => {
      const own = kept();
      const next = engine.retry(
        own.source,
        own.now.state,
        holdNow(body),
        Date.now(),
      );
      own.now = next;
      ask(own, next.request);
    },
    "/api/cancel": (body) => {
      const own = kept();
      const { source: src, now } = own;
      own.now = engine.cancel(src, now.state, holdNow(body), Date.now());
    },
    "/api/skip": (body) => {
      const own = kept();
      const next = engine.skip(own.source, own.now.state, holdNow(body));
      own.now = next;
      own.turns.push(next.turn);
    },
    "/api/end": (body) => {
      const own = kept();
      if ((body as LiveEnd).lessonId !== at)
        throw new Refused("behind", "지금 열려 있는 수업의 화면이 아니다");
      const { source: src, now, peeks } = own;
      const { turn, recap } = engine.close(
        src,
        { state: now.state, peeks },
        "ended",
      );
      if (turn) own.turns.push(turn);
      own.closed = fullOf(recap, engine.fixedOf(src));
      own.now = { ...now, phase: "closed" };
    },
    "/api/peek": (body) => {
      const { lessonId, peeks } = engine.readPeeks(body) as LivePeeks;
      if (lessonId !== at) return;
      const own = kept();
      const { turnNo, phase } = own.now;
      const more = { turnNo, phase, receivedAt: Date.now() };
      own.peeks = engine.addPeeks(own.peeks, peeks, more) ?? own.peeks;
    },
  };
  const post = async (path: string, body?: unknown): Promise<Res> => {
    try {
      const go = run[path];
      if (!go) throw new Error(`없는 길: ${path}`);
      go(body);
      if (path === "/api/peek") return { status: 204, json: async () => null };
      const now = viewNow();
      return { status: 200, json: async () => structuredClone(now) };
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      const { code, whyKo } = error;
      const status = code === "bad" ? 400 : 409;
      return { status, json: async () => ({ errorKo: whyKo }) };
    }
  };
  const view = async (res: Res | Promise<Res>) =>
    (await (await res).json()) as LiveView;
  const state = async () => structuredClone(viewNow());
  /** 화면의 값이 wanted 를 만족할 때까지 기다린다. */
  const until = async (wanted: (now: LiveView) => boolean) => {
    for (;;) {
      const now = await state();
      if (wanted(now)) return now;
      await new Promise((r) => setTimeout(r, 1));
    }
  };
  /** 선생님의 차례가 끝날 때까지 기다린다. */
  const settled = () => until((now) => now.phase !== "teacher");
  return {
    root,
    calls,
    post,
    view,
    state,
    until,
    settled,
    start: (_interestKo: string | null = null, parent?: LiveParent) =>
      view(post("/api/start", parent ? { parent } : {})),
    end: (now: LiveView) => view(post("/api/end", { lessonId: now.lessonId })),
    /** cancel · retry · skip. 받지 않으면 던진다. */
    hold: async (kind: "cancel" | "retry" | "skip", now: LiveView) => {
      const res = await post(`/api/${kind}`, holdOf(now));
      if (res.status !== 200) throw new Error(`${kind} ${res.status}`);
      return view(res);
    },
    /** 다음 부름 하나의 응답을 걸어 둔다. */
    plan: (_now: LiveView, next: LiveFakePlan) => {
      plan = next;
    },
    close: async () => {
      alive.isOpen = false;
    },
  };
}
export type Served = Awaited<ReturnType<typeof serve>>;
export const holdOf = (view: LiveView) => ({
  lessonId: view.lessonId,
  turn: view.pending?.turn ?? view.turn + 1,
});

/** 아이의 차례이고, 선생님이 마치자고 하지 않았는가. 대본을 따라가는 시험은 이때까지만 입력을 낸다. */
export const isGoing = ({ phase, closeOffer }: LiveView) =>
  phase === "child" && !closeOffer;

/** 지금 책상에 맞는 입력 하나. answer 를 주면 그 답을 낸다. */
export function fitting(view: LiveView, answer?: string): LiveAct {
  const { desk } = view;
  if (!desk) throw new Error("책상이 없다");
  const { stage } = desk;
  if (desk.isViewOnly) return passing(view);
  if (stage.kind === "write")
    return { kind: "write", text: "형은 버스를 타요", seconds: 1, ...at(view) };
  const text =
    answer ??
    stage.find?.answerId ??
    stage.choose?.answer ??
    stage.build?.answerEn ??
    stage.compare?.answerWord ??
    "";
  return { kind: "answer", answer: text, text, seconds: 1, ...at(view) };
}
/** 답 없이 차례를 넘기는 입력. */
export const passing = (view: LiveView, words: string[] = []): LiveAct => ({
  kind: "seen",
  words,
  seconds: 1,
  ...at(view),
});
/** '문제 더 풀래요'를 누르고 고른 입력. */
export const practising = (
  view: LiveView,
  from: LivePracticeFrom,
): LiveAct => ({ kind: "practice", from, ...at(view) });
export const at = (view: LiveView) => ({
  lessonId: view.lessonId ?? "",
  deskId: view.desk?.id ?? "",
  turn: view.turn + 1,
  clickedAt: 0,
});
export async function step(s: Served, act: LiveAct) {
  const res = await s.post("/api/act", act);
  expect(res.status).toBe(200);
  const now = await s.view(res);
  return { now, after: await s.settled() };
}
/** 저장해 둔 것 하나를 글로: chains/lesson.json(걸음과 편 뜻) · state.json · recap.json. */
export function readIn(s: Served, view: LiveView, name: string): string {
  const own = s.root.get(view.lessonId ?? "");
  if (!own) throw new Error("없는 수업");
  const { now, peeks, closed } = own;
  if (name === "state.json") return JSON.stringify(now.state);
  if (name === "recap.json") return JSON.stringify(closed?.recap ?? null);
  if (name === "chains/lesson.json")
    return JSON.stringify({ ...readState(now.state).chain, peeks });
  throw new Error(`두지 않는 기록: ${name}`);
}
/** 끝난 차례들의 기록(tutor_turns 의 행). */
export const turnsIn = (s: Served, view: LiveView): readonly TutorTurn[] =>
  s.root.get(view.lessonId ?? "")?.turns ?? [];
