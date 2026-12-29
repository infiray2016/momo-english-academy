// 시제품으로 한 수업의 상태를 읽어, 같은 입력과 같은 응답을 엔진에 차례로 넣는다.
import { createHash } from "node:crypto";
import type { LiveParent, LiveRecap } from "@/core/tutor/reading/contract";
import { engine } from "@/core/tutor/reading/engine";
import {
  type PeekNote,
  type ReceivedAct,
  Refused,
  type TutorNow,
  type TutorRequest,
  type TutorSource,
  type TutorState,
} from "@/core/tutor/reading/shape";
import { rulesWith } from "./seed-lesson";

type PastRound = {
  outcome: string;
  /** 나간 호출의 번호. 마지막 것의 응답이 그 부름의 결과다. */
  calls: number[];
};
type PastStep = {
  turn: number;
  input: ReceivedAct;
  noReply: string | null;
  call: number | null;
  rounds: PastRound[];
};
export type PastState = TutorState & {
  chain: {
    lesson: string;
    lessonId: string;
    parent: LiveParent;
    opening: { ko: string }[];
    steps: PastStep[];
    peeks: PeekNote[];
  };
};
type Asked = { call: number; request: TutorRequest };

export function replayPast(
  source: TutorSource,
  { chain }: PastState,
  textOf: (call: number) => string,
): { state: TutorState; recap: LiveRecap; requests: Asked[] } {
  const { lessonId, parent, steps, peeks } = chain;
  const requests: Asked[] = [];
  let now: TutorNow = engine.open(source, {
    lessonId,
    rules: rulesWith(parent),
  });
  for (const [i, step] of steps.entries()) {
    const { turn, input, noReply, rounds } = step;
    const next = engine.act(source, now.state, input, {
      receivedAt: 0,
      fillName: (text) => text,
    });
    now = next;
    let { request } = next;
    for (const [r, { outcome, calls }] of rounds.entries()) {
      const hold = { lessonId, turn, round: r + 1 };
      if (r > 0) {
        const again = engine.retry(source, now.state, { ...hold, round: r }, 0);
        now = again;
        request = again.request;
      }
      for (const call of calls) requests.push({ call, request });
      const last = calls.at(-1) ?? 0;
      if (outcome === "answered" || outcome === "invalid")
        now = engine.answered(source, now.state, textOf(last), 0);
      else if (outcome === "failed" || outcome === "restarted")
        now = engine.stall(source, now.state, outcome, 0);
      else if (outcome === "cancelled")
        now = engine.cancel(source, now.state, hold, 0);
      else if (i < steps.length - 1)
        throw new Error(`되풀이할 줄 모르는 결과: ${outcome}`);
    }
    if (noReply !== null && i < steps.length - 1)
      now = engine.skip(source, now.state, {
        lessonId,
        turn,
        round: rounds.length,
      });
  }
  const { recap } = engine.close(source, { state: now.state, peeks }, "ended");
  if (!recap.recap) throw new Error("끝 종이가 없다");
  return { state: now.state, recap: recap.recap, requests };
}

/** 시제품의 상태에만 있는 칸(호출의 번호와 값 · 화면이 잰 때 · 기록의 이름표)과, 두 쪽에서 이름이 다른 칸을 뺀 것. */
export function sameStateOf(state: TutorState): unknown {
  const own = structuredClone(state) as unknown as {
    phase: unknown;
    waits?: unknown;
    pages?: unknown;
    made?: unknown;
    chain: {
      opening: unknown;
      steps: (Record<string, unknown> & { rounds: PastRound[] })[];
    };
  };
  const { phase: _phase, waits: _w, pages: _p, made: _m, chain, ...rest } = own;
  return {
    ...rest,
    opening: chain.opening,
    steps: chain.steps.map(
      ({
        call: _call,
        responseFile: _file,
        inputKo: _ko,
        isAdded: _added,
        rounds,
        ...step
      }) => ({ ...step, rounds: rounds.map((r) => r.outcome) }),
    ),
  };
}

/** 칸의 차례를 맞춘 글. */
const sortedOf = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortedOf);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, own]) => [key, sortedOf(own)]),
  );
};
export const hashOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex");
/** 자료의 지문. 칸의 차례는 견주지 않는다. */
export const printOf = (value: unknown): string =>
  hashOf(JSON.stringify(sortedOf(JSON.parse(JSON.stringify(value)))));

/** 기준 버전의 코드로 한 가짜 수업 하나. 조작을 차례로 적고, 나간 요청 · 마지막 상태 · 끝 종이는 지문으로 둔다. */
export type PastLesson = {
  lesson: string;
  lessonId: string;
  parent: LiveParent;
  /** 끝난 차례의 수. */
  turns: number;
  ops: {
    kind:
      | "act"
      | "retry"
      | "skip"
      | "cancel"
      | "failed"
      | "answered"
      | "peek"
      | "end";
    /** 그때의 시각(가짜). */
    at: number;
    body?: Record<string, unknown>;
    /** 선생님의 응답. */
    text?: string;
    /** 받지 않은 까닭. */
    refused?: string;
    /** 나간 요청(안내문과 대화)의 지문 앞부분. */
    request?: string;
  }[];
  state: string;
  recap: string;
};
const REQUEST_PRINT = 16;
/** 조작을 하나씩 넣고, 하나가 끝날 때마다 멈춘다. requests 는 나간 요청, refused 는 받지 않은 까닭을 조작의 차례대로 적은 것이다. */
export function* stepOps(
  source: TutorSource,
  { lessonId, parent, ops }: PastLesson,
) {
  let now: TutorNow = engine.open(source, {
    lessonId,
    rules: rulesWith(parent),
  });
  let peeks: PeekNote[] = [];
  let closed: ReturnType<typeof engine.close> | null = null;
  const requests: (string | undefined)[] = [];
  const refused: (string | undefined)[] = [];
  const asked = (next: TutorNow & { request: TutorRequest }): TutorNow => {
    const { system, messages } = next.request;
    requests[requests.length - 1] = hashOf(
      JSON.stringify([system, messages]),
    ).slice(0, REQUEST_PRINT);
    return next;
  };
  for (const { kind, at, body = {}, text = "" } of ops) {
    requests.push(undefined);
    refused.push(undefined);
    const hold = body as { lessonId: string; turn: number; round: number };
    try {
      if (kind === "act")
        now = asked(
          engine.act(source, now.state, body as unknown as ReceivedAct, {
            receivedAt: at,
            fillName: (own) => own,
          }),
        );
      else if (kind === "retry")
        now = asked(engine.retry(source, now.state, hold, at));
      else if (kind === "skip") now = engine.skip(source, now.state, hold);
      else if (kind === "cancel")
        now = engine.cancel(source, now.state, hold, at);
      else if (kind === "failed")
        now = engine.stall(source, now.state, "failed", at);
      else if (kind === "answered")
        now = engine.answered(source, now.state, text, at);
      else if (kind === "peek")
        peeks =
          engine.addPeeks(
            peeks,
            (body as { peeks: Parameters<typeof engine.addPeeks>[1] }).peeks,
            { turnNo: now.turnNo, phase: now.phase, receivedAt: at },
          ) ?? peeks;
      else closed = engine.close(source, { state: now.state, peeks }, "ended");
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      refused[refused.length - 1] = error.whyKo;
    }
    yield { now, at };
  }
  if (!closed?.recap.recap) throw new Error("끝 종이가 없다");
  return { state: now.state, recap: closed.recap.recap, requests, refused };
}
/** 조작을 끝까지 넣는다. each 는 조작이 끝날 때마다 부른다. */
export function replayOps(
  source: TutorSource,
  past: PastLesson,
  each: (now: TutorNow, at: number) => void = () => {},
) {
  const run = stepOps(source, past);
  let next = run.next();
  while (!next.done) {
    each(next.value.now, next.value.at);
    next = run.next();
  }
  return next.value;
}
