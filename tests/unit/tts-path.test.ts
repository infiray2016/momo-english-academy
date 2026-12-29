// 문장마다의 길 판정(읽어 주기 AI 음성 plan 묶음 나 · AC-28i 의 순수 몫, spec 설계 5 · 설계 2 '타임아웃' · 13절 C229 (2) · (3) · C255 ㄴ3 ·
// C265 — 보내기 전 이름 확인은 걷었다). 바뀌는 조건 다섯 · 처음부터 합성하지 않는 글 · 한 문장 요청 두 번까지 · 이어진 대신 음성 · '쉬는 중' · iOS 수업 단위 · 잠김.
// 시간 값은 spec 설계 10 의 잠정 기본값을 시험 값으로 쓴다.
import { describe, expect, it } from "vitest";
import type { TtsFallbackUnit } from "@/core/tts/mode";
import {
  countsInFallbackStreak,
  TTS_LESSON_START,
  TTS_TEXT_MAX_CHARS,
  type TtsFallbackWhy,
  type TtsLessonState,
  type TtsLineFetch,
  ttsKeepStep,
  ttsKeepWaitOf,
  ttsLessonAfterLine,
  ttsLessonOnResting,
  ttsLessonRequests,
  ttsLinePlan,
  ttsMayPrefetch,
  ttsTextOutOfRange,
  ttsWaitStep,
} from "@/core/tts/path";

/** tts.fetch_timeout_ms 잠정값. */
const FETCH_TIMEOUT_MS = 2500;
/** tts.fallback_streak_max 잠정값. */
const STREAK_MAX = 3;
const TURN_AT = 10_000;
const DEADLINE = TURN_AT + FETCH_TIMEOUT_MS;
const SENTENCE = "What do you like to eat?";
const sentence = { unit: "sentence" as const, streakMax: STREAK_MAX };
const lesson = { unit: "lesson" as const, streakMax: STREAK_MAX };

const line = (over: Partial<TtsLineFetch> = {}): TtsLineFetch => ({
  status: "none",
  prefetched: false,
  turnRequested: false,
  turnTries: 0,
  ...over,
});
const at = (now: number) => ({ now, deadline: DEADLINE });

describe("읽기 전 길", () => {
  const plan = (over: Partial<Parameters<typeof ttsLinePlan>[0]> = {}) =>
    ttsLinePlan({
      lesson: TTS_LESSON_START,
      text: SENTENCE,
      awake: true,
      keep: false,
      ...over,
    });

  it("보통 문장은 AI 음성 길(준비 기다림)이다", () => {
    expect(plan()).toEqual({ path: "ai" });
  });

  it("글 길이 상한을 넘거나 빈 글은 곧바로 기기 음성(까닭 글 길이)이다", () => {
    const long = "a".repeat(TTS_TEXT_MAX_CHARS + 1);
    expect(ttsTextOutOfRange("a".repeat(TTS_TEXT_MAX_CHARS))).toBe(false);
    expect(plan({ text: long })).toEqual({ path: "device", why: "length" });
    expect(plan({ text: "" })).toEqual({ path: "device", why: "length" });
  });

  it("글 길이 상한은 Google 요청 하나 5,000바이트 안에 든다(UTF-8 로 한 단위 3바이트까지)", () => {
    expect(TTS_TEXT_MAX_CHARS * 3).toBeLessThan(5000);
  });

  it("AC-28s 아이가 말한 이름이 든 글도 AI 음성 길이고 미리 받기에 보낸다(13절 C265 — 길 판정에 이름 확인이 없다)", () => {
    expect(plan({ text: "Is Jimin your friend?" })).toEqual({ path: "ai" });
    expect(
      ttsMayPrefetch({
        lesson: TTS_LESSON_START,
        text: "Is Jimin your friend?",
      }),
    ).toBe(true);
  });

  it("소리 출력이 깨어 있지 않으면 시작 상한을 기다리지 않고 곧바로 기기 음성(까닭 잠김)이다", () => {
    expect(plan({ awake: false })).toEqual({ path: "device", why: "locked" });
  });

  it.each(["resting", "streak", "ios_lesson"] as const)(
    "그 쪽이 %s 로 멈췄으면 소리 요청 없이 기기 음성이다",
    (stopped) => {
      const state: TtsLessonState = { streak: 0, stopped };
      expect(plan({ lesson: state })).toEqual({ path: "device", why: stopped });
      expect(ttsLessonRequests(state)).toBe(false);
      expect(ttsMayPrefetch({ lesson: state, text: SENTENCE })).toBe(false);
    },
  );

  it("미리 받기는 글 길이에 걸린 줄을 보내지 않는다(잠김은 판정 인자에 없다)", () => {
    const base = { lesson: TTS_LESSON_START, text: SENTENCE };
    expect(ttsMayPrefetch(base)).toBe(true);
    expect(ttsMayPrefetch({ ...base, text: "" })).toBe(false);
  });
});

describe("준비 기다림", () => {
  it("요청한 적 없는 줄은 차례가 온 때 요청한다", () => {
    expect(ttsWaitStep(line(), at(TURN_AT))).toEqual({ kind: "request" });
  });

  it("가져오는 중이면 상한까지 기다리고, 상한에 닿으면 대신 음성(타임아웃)이다", () => {
    const fetching = line({ status: "fetching", prefetched: true });
    expect(ttsWaitStep(fetching, at(DEADLINE - 1))).toEqual({ kind: "wait" });
    expect(ttsWaitStep(fetching, at(DEADLINE))).toEqual({
      kind: "fallback",
      why: "timeout",
    });
  });

  it("1초 넘게 걸렸어도 상한 안에 준비되면 AI 음성으로 재생한다", () => {
    const ready = line({ status: "ready", turnRequested: true });
    expect(ttsWaitStep(ready, at(TURN_AT + 1500))).toEqual({ kind: "play" });
  });

  it("미리 받기가 실패로 끝나 있으면 그것만으로 바꾸지 않고 차례 뒤 한 번 다시 요청한다", () => {
    const failedPrefetch = line({
      status: "failed",
      prefetched: true,
      failure: "error",
    });
    expect(ttsWaitStep(failedPrefetch, at(TURN_AT))).toEqual({
      kind: "request",
    });
  });

  it("차례 뒤 요청이 실패하면 다시 보내지 않고 대신 음성(오류)이다", () => {
    const failedTurn = line({
      status: "failed",
      prefetched: true,
      turnRequested: true,
      failure: "error",
    });
    expect(ttsWaitStep(failedTurn, at(TURN_AT + 100))).toEqual({
      kind: "fallback",
      why: "error",
    });
  });

  it("'쉬는 중' 답이면 미리 받기의 답이라도 다시 요청하지 않고 대신 음성이다", () => {
    const resting = line({
      status: "failed",
      prefetched: true,
      failure: "resting",
    });
    expect(ttsWaitStep(resting, at(TURN_AT))).toEqual({
      kind: "fallback",
      why: "resting",
    });
  });

  it("한 문장의 요청은 미리 받기 한 번과 차례 뒤 한 번, 통틀어 두 번까지다", () => {
    // 미리 받기(요청 하나) → 실패 → 차례 뒤 기다림 걸음들 → 실패: 걸음이 내는 요청은 하나뿐이고 셋째는 나가지 않는다.
    const prefetchFailed = line({
      status: "failed",
      prefetched: true,
      failure: "error",
    });
    const turnFetching = {
      ...prefetchFailed,
      status: "fetching" as const,
      turnRequested: true,
    };
    const turnFailed = { ...turnFetching, status: "failed" as const };
    const steps = [
      ttsWaitStep(prefetchFailed, at(TURN_AT)),
      ttsWaitStep(turnFetching, at(TURN_AT + 100)),
      ttsWaitStep(turnFailed, at(TURN_AT + 200)),
      ttsWaitStep(turnFailed, at(TURN_AT + 300)),
    ];
    const requests = 1 + steps.filter((step) => step.kind === "request").length;
    expect(requests).toBe(2);
    expect(steps.at(-1)).toEqual({ kind: "fallback", why: "error" });
  });

  it("다시 요청해도 기다림 상한은 차례가 온 때부터 그대로다", () => {
    const retried = line({
      status: "fetching",
      prefetched: true,
      turnRequested: true,
    });
    expect(ttsWaitStep(retried, at(DEADLINE))).toEqual({
      kind: "fallback",
      why: "timeout",
    });
  });
});

describe("문장 뒤 수업 상태", () => {
  const afterLine = (
    state: TtsLessonState,
    why: TtsFallbackWhy,
    rules: { unit: TtsFallbackUnit; streakMax: number } = sentence,
  ) => ttsLessonAfterLine(state, { path: "device", why }, rules);

  it("iOS 밖은 그 문장만 대신 음성이고 다음 문장은 다시 요청한다", () => {
    const next = afterLine(TTS_LESSON_START, "timeout");
    expect(next).toEqual({ streak: 1, stopped: null });
    expect(ttsLessonRequests(next)).toBe(true);
  });

  it.each(["timeout", "error", "decode", "start"] as const)(
    "바뀌는 조건 %s 가 이어서 tts.fallback_streak_max 번이면 그 쪽에서 요청을 멈춘다",
    (why) => {
      let state = TTS_LESSON_START;
      for (let i = 1; i < STREAK_MAX; i += 1) {
        state = afterLine(state, why);
        expect(state.stopped).toBeNull();
      }
      state = afterLine(state, why);
      expect(state).toEqual({ streak: STREAK_MAX, stopped: "streak" });
      expect(ttsLessonRequests(state)).toBe(false);
    },
  );

  it("AI 음성으로 읽은 문장이 사이에 있으면 이어진 셈이 처음으로 돌아간다", () => {
    let state = afterLine(afterLine(TTS_LESSON_START, "timeout"), "error");
    state = ttsLessonAfterLine(state, { path: "ai" }, sentence);
    expect(state).toEqual(TTS_LESSON_START);
  });

  it.each(["length", "locked"] as const)(
    "까닭 %s 는 이어진 셈에 넣지도 빼지도 않는다",
    (why) => {
      expect(countsInFallbackStreak(why)).toBe(false);
      const two = afterLine(afterLine(TTS_LESSON_START, "timeout"), "timeout");
      const kept = afterLine(two, why);
      expect(kept).toEqual(two);
      expect(afterLine(kept, "timeout").stopped).toBe("streak");
    },
  );

  it("잠김이 이어져도 그 수업에서 AI 음성이 멈추지 않는다(C255 ㄴ3)", () => {
    let state = TTS_LESSON_START;
    for (let i = 0; i < STREAK_MAX * 2; i += 1)
      state = afterLine(state, "locked");
    expect(state).toEqual(TTS_LESSON_START);
  });

  it("'쉬는 중' 답을 받으면 그 쪽이 끝날 때까지 요청하지 않는다", () => {
    expect(afterLine(TTS_LESSON_START, "resting").stopped).toBe("resting");
    expect(ttsLessonOnResting(TTS_LESSON_START)).toEqual({
      streak: 0,
      stopped: "resting",
    });
    const streak: TtsLessonState = { streak: STREAK_MAX, stopped: "streak" };
    expect(ttsLessonOnResting(streak)).toBe(streak);
  });

  it("iOS 수업 단위면 어떤 까닭이든 기기 음성으로 읽은 문장부터 그 수업 끝까지 기기 음성이다", () => {
    for (const why of ["timeout", "length", "locked"] as const) {
      const state = afterLine(TTS_LESSON_START, why, lesson);
      expect(state.stopped).toBe("ios_lesson");
      expect(
        ttsLinePlan({
          lesson: state,
          text: SENTENCE,
          awake: true,
          keep: false,
        }),
      ).toEqual({ path: "device", why: "ios_lesson" });
    }
    expect(
      ttsLessonAfterLine(TTS_LESSON_START, { path: "ai" }, lesson),
    ).toEqual(TTS_LESSON_START);
  });

  it("멈춘 뒤에는 AI 음성 결과가 와도 그 수업 동안 멈춤이 남는다(다음 수업은 처음 상태로 연다)", () => {
    const stopped: TtsLessonState = { streak: 0, stopped: "resting" };
    expect(ttsLessonAfterLine(stopped, { path: "ai" }, sentence)).toBe(stopped);
    expect(TTS_LESSON_START).toEqual({ streak: 0, stopped: null });
  });
});

describe("끝까지 AI 음성(tts.keep_ai 참 — 13절 C363)", () => {
  /** tts.keep_wait_ms · tts.keep_retry_waits_ms 잠정값. */
  const KEEP_WAIT_MS = 8000;
  const RETRY_WAITS_MS = [200, 800];
  const KEEP_DEADLINE = TURN_AT + KEEP_WAIT_MS;
  const keep = { unit: "keep" as const, streakMax: STREAK_MAX };
  const step = (over: Partial<TtsLineFetch>, now = TURN_AT) =>
    ttsKeepStep(line(over), {
      now,
      deadline: KEEP_DEADLINE,
      retryWaitsMs: RETRY_WAITS_MS,
    });
  const failed = (turnTries: number, failedAt: number) => ({
    status: "failed" as const,
    failure: "error" as const,
    turnTries,
    failedAt,
  });

  it("AC-31k 읽기 전 길: 글 길이 · 잠김은 소리 없음이고, 멈춘 수업(쉬는 중)만 기기 음성이다", () => {
    const plan = (over: Partial<Parameters<typeof ttsLinePlan>[0]> = {}) =>
      ttsLinePlan({
        lesson: TTS_LESSON_START,
        text: SENTENCE,
        awake: true,
        keep: true,
        ...over,
      });
    expect(plan()).toEqual({ path: "ai" });
    expect(plan({ awake: false })).toEqual({ path: "none", why: "locked" });
    expect(plan({ text: "a".repeat(TTS_TEXT_MAX_CHARS + 1) })).toEqual({
      path: "none",
      why: "length",
    });
    expect(
      plan({ lesson: { streak: 0, stopped: "resting" }, awake: false }),
    ).toEqual({ path: "device", why: "resting" });
  });

  it("AC-31l 한 문장의 요청은 차례가 온 뒤 셋까지이고 사이 쉼은 tts.keep_retry_waits_ms 다", () => {
    expect(step({})).toEqual({ kind: "request" });
    // 미리 받기가 실패로 끝나 있어도 차례의 첫 요청은 곧바로 나간다
    expect(step({ ...failed(0, TURN_AT - 1), prefetched: true })).toEqual({
      kind: "request",
    });
    const first = TURN_AT + 100;
    expect(step(failed(1, first), first)).toEqual({
      kind: "retry",
      at: first + 200,
    });
    expect(step(failed(1, first), first + 199).kind).toBe("retry");
    expect(step(failed(1, first), first + 200)).toEqual({ kind: "request" });
    const second = first + 300;
    expect(step(failed(2, second), second)).toEqual({
      kind: "retry",
      at: second + 800,
    });
    expect(step(failed(2, second), second + 800)).toEqual({ kind: "request" });
    expect(step(failed(3, second + 900), second + 900)).toEqual({
      kind: "none",
      why: "error",
    });
  });

  it("AC-31l 가져오는 중이면 상한까지 기다리고 상한이면 소리 없음(timeout), 상한에 준비돼 있으면 재생이다", () => {
    expect(step({ status: "fetching", turnTries: 1 })).toEqual({
      kind: "wait",
    });
    expect(step({ status: "fetching", turnTries: 1 }, KEEP_DEADLINE)).toEqual({
      kind: "none",
      why: "timeout",
    });
    expect(step(failed(1, KEEP_DEADLINE), KEEP_DEADLINE)).toEqual({
      kind: "none",
      why: "timeout",
    });
    expect(step({ status: "ready" }, KEEP_DEADLINE)).toEqual({ kind: "play" });
  });

  it("'쉬는 중' 답이면 다시 청하지 않고 기기 음성이다", () => {
    expect(
      step({ status: "failed", failure: "resting", turnTries: 1 }),
    ).toEqual({ kind: "fallback", why: "resting" });
  });

  it("AC-31l 앞 문장이 실패했으면 상한은 tts.fetch_timeout_ms 이고, 소리가 나면 tts.keep_wait_ms 로 되돌아온다", () => {
    const settings = {
      fetchTimeoutMs: FETCH_TIMEOUT_MS,
      keepWaitMs: KEEP_WAIT_MS,
    };
    expect(ttsKeepWaitOf(TTS_LESSON_START, settings)).toBe(KEEP_WAIT_MS);
    const after = ttsLessonAfterLine(
      TTS_LESSON_START,
      { path: "none", why: "timeout" },
      keep,
    );
    expect(ttsKeepWaitOf(after, settings)).toBe(FETCH_TIMEOUT_MS);
    const heard = ttsLessonAfterLine(after, { path: "ai" }, keep);
    expect(ttsKeepWaitOf(heard, settings)).toBe(KEEP_WAIT_MS);
  });

  it("AC-31p 실패가 몇 번 이어져도 수업을 멈추지 않고, '쉬는 중'만 멈춘다", () => {
    let state: TtsLessonState = TTS_LESSON_START;
    for (let i = 0; i < STREAK_MAX * 2; i += 1)
      state = ttsLessonAfterLine(state, { path: "none", why: "error" }, keep);
    expect(state).toEqual({ streak: STREAK_MAX * 2, stopped: null });
    expect(ttsLessonRequests(state)).toBe(true);
    for (const why of ["length", "locked"] as const)
      expect(ttsLessonAfterLine(state, { path: "none", why }, keep)).toBe(
        state,
      );
    expect(
      ttsLessonAfterLine(state, { path: "device", why: "resting" }, keep)
        .stopped,
    ).toBe("resting");
  });
});
