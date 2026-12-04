// 문장마다의 길 판정(spec 설계 5 '대신 음성' · 설계 2 '타임아웃' · 설계 6 '보내기 전 이름 확인', 13절 C229 (2) · (3) · C237 · C255 ㄴ3).
// 준비 기다림 감싸개(lib/tts/gate.ts)와 문서 단위 객체가 이 함수들로 '이 문장을 AI 음성으로 읽나 · 소리를 기다리나 · 다시 요청하나 ·
// 대신 음성으로 가나'를 정한다. 시계 · 요청 · 소리를 읽지 않고 부르는 쪽이 넘긴 값만 본다. 순수 함수.
//
// 규칙의 요지:
// - 바뀌는 자리는 문장과 문장 사이다. 바뀌기로 한 문장은 처음부터 끝까지 기기 음성이고, 이미 소리가 난 문장은 다시 읽지 않는다.
// - 기다림은 읽을 차례가 온 때부터 tts.fetch_timeout_ms 다(요청을 보낸 때가 아니다). 다시 요청해도 상한은 늘지 않는다.
// - 한 문장의 요청은 통틀어 두 번까지(미리 받기 한 번과 차례가 온 뒤 한 번). 차례가 온 뒤에 보낸 요청이 실패하면 다시 보내지 않는다.
// - 이어진 대신 음성이 tts.fallback_streak_max 번이면 그 쪽(수업)이 끝날 때까지 요청하지 않는다. 이름 확인 · 글 길이 · 잠김으로 기기
//   음성이 된 문장은 실패가 아니라 그 셈에 넣지도 빼지도 않는다(C237 · C255 ㄴ3).
// - '쉬는 중' 응답을 받으면 그 쪽이 끝날 때까지 요청하지 않는다(상태가 도중에 풀려도 그 수업은 기기 음성으로 끝낸다).
// - iOS 판정이고 단위가 lesson 이면 어떤 까닭이든 기기 음성으로 읽은 문장부터 그 수업 끝까지 기기 음성이다(C229 (3)).
import type { TtsFallbackUnit } from "./mode";

/**
 * 끝점이 받는 글 길이 상한(글자 수, UTF-16 단위). 기술 상수다(spec 설계 2 · AC-N35, plan 어긋남 ㄴ2): Google 요청 하나의 글 상한
 * 5,000바이트보다 낮아야 하고, UTF-16 한 단위는 UTF-8 로 3바이트를 넘지 않으므로 1,000자는 3,000바이트 안이다. 회화 문장 하나보다
 * 훨씬 커서 넘는 일은 드물다. 넘는 글은 합성하지 않고 기기 음성으로 읽는다(바뀌는 조건이 아니라 합성하지 않는 글).
 */
export const TTS_TEXT_MAX_CHARS = 1000;

/** 글이 끝점의 글 길이 상한을 넘는가(빈 글도 합성하지 않는다). */
export function ttsTextOutOfRange(text: string): boolean {
  return text.length === 0 || text.length > TTS_TEXT_MAX_CHARS;
}

/**
 * 대신 음성의 까닭(읽기 사건 기록의 칸 — 글은 남기지 않는다).
 * 바뀌는 조건 다섯: timeout(차례 뒤 준비 기다림 넘김) · error(차례 뒤 요청이 오류 · 한도로 끝남) · resting(끝점이 '쉬는 중') · decode(받은
 * 소리를 풀지 못함) · start(재생 시작 실패 — tts.start_timeout_ms).
 * 처음부터 합성하지 않는 글: length(글 길이 상한 · 빈 글) · name(이름 확인에 걸림) · locked(소리 출력이 깨어 있지 않음, C255 ㄴ3).
 * 그 쪽이 멈춘 뒤의 문장: streak(이어진 대신 음성) · ios_lesson(iOS 수업 단위). '쉬는 중'으로 멈춘 뒤도 resting 이다.
 */
export type TtsFallbackWhy =
  | "timeout"
  | "error"
  | "resting"
  | "decode"
  | "start"
  | "length"
  | "name"
  | "locked"
  | "streak"
  | "ios_lesson";

/** 그 쪽(수업)에서 AI 음성을 멈춘 까닭. */
export type TtsLessonStop = "resting" | "streak" | "ios_lesson";

/** 수업 상태(회화 틀이 수업을 열 때 비운다, plan 정한 것 3). */
export type TtsLessonState = Readonly<{
  /** 이어서 대신 음성으로 읽은 문장 수(셈에 드는 까닭만). */
  streak: number;
  /** 멈췄으면 그 까닭, 아니면 null. */
  stopped: TtsLessonStop | null;
}>;

/** 수업을 열 때의 상태. */
export const TTS_LESSON_START: TtsLessonState = { streak: 0, stopped: null };

/** 이어진 대신 음성의 셈에 드는 까닭인가(바뀌는 조건 다섯만). 이름 확인 · 글 길이 · 잠김은 실패가 아니다. */
export function countsInFallbackStreak(why: TtsFallbackWhy): boolean {
  return (
    why === "timeout" ||
    why === "error" ||
    why === "resting" ||
    why === "decode" ||
    why === "start"
  );
}

/** 문장을 읽기 전에 정하는 길: ai 면 준비 기다림으로, device 면 소리를 기다리지 않고 곧바로 기기 음성으로 읽는다. */
export type TtsLinePlan =
  | { path: "ai" }
  | { path: "device"; why: TtsFallbackWhy };

/**
 * 읽을 차례가 온 문장의 길(요청 · 기다림 전). 차례: 그 쪽이 멈췄으면 멈춘 까닭 → 글 길이 상한 → 이름 확인에 걸림 → 소리 출력이 깨어 있지
 * 않음(C255 ㄴ3: 시작 상한을 기다리지 않고 곧바로) → AI 음성. nameHit 은 그때 만든 글에만 부른 이름 확인의 결과다(고정 글은 false).
 * text 는 정규화한 읽을 글이다(normalizeTtsText).
 */
export function ttsLinePlan({
  lesson,
  text,
  nameHit,
  awake,
}: {
  lesson: TtsLessonState;
  text: string;
  nameHit: boolean;
  awake: boolean;
}): TtsLinePlan {
  if (lesson.stopped !== null) return { path: "device", why: lesson.stopped };
  if (ttsTextOutOfRange(text)) return { path: "device", why: "length" };
  if (nameHit) return { path: "device", why: "name" };
  if (!awake) return { path: "device", why: "locked" };
  return { path: "ai" };
}

/** 미리 받기에 그 줄을 보내도 되는가(그 쪽이 멈추지 않았고, 합성할 글이고, 이름 확인에 걸리지 않음). 잠김은 막지 않는다(다음 누름이 깨운다). */
export function ttsMayPrefetch({
  lesson,
  text,
  nameHit,
}: {
  lesson: TtsLessonState;
  text: string;
  nameHit: boolean;
}): boolean {
  return lesson.stopped === null && !ttsTextOutOfRange(text) && !nameHit;
}

/** 한 줄의 소리 준비 상태(문서 단위 객체의 줄 상태와 그 줄에 보낸 요청). */
export type TtsLineFetch = Readonly<{
  status: "none" | "fetching" | "ready" | "failed";
  /** 미리 받기 요청을 보낸 적이 있는가. */
  prefetched: boolean;
  /** 읽을 차례가 온 뒤에 요청을 보낸 적이 있는가(한 문장에 한 번까지). */
  turnRequested: boolean;
  /** 실패로 끝났을 때 끝점의 답: resting('쉬는 중') · error(연결 · 서버 · 한도 · 그 밖). */
  failure?: "resting" | "error" | undefined;
}>;

/** 준비 기다림의 다음 일. */
export type TtsWaitStep =
  | { kind: "play" }
  | { kind: "request" }
  | { kind: "wait" }
  | { kind: "fallback"; why: TtsFallbackWhy };

/**
 * 준비 기다림의 한 걸음(감시 첫 단, spec 설계 3 '발화 감시' (1) · 설계 5 '한 문장에 대한 요청 수'). 차례가 온 때 · 줄 상태가 바뀐 때 ·
 * 기다림 상한(deadline = 차례가 온 때 + tts.fetch_timeout_ms)에 부른다.
 * - 준비됨 → 재생. '쉬는 중' 답 → 대신 음성(다시 요청하지 않는다).
 * - 상한에 닿음 → 대신 음성(timeout).
 * - 요청한 적 없음 → 차례 뒤 요청. 미리 받기가 실패로 끝나 있음 → 차례 뒤 요청 한 번(미리 받기의 실패만으로는 바꾸지 않는다).
 * - 차례 뒤 요청이 실패 → 대신 음성(error, 늦은 소리보다 대신 음성이 낫다).
 * - 가져오는 중 → 기다림.
 */
export function ttsWaitStep(
  line: TtsLineFetch,
  { now, deadline }: { now: number; deadline: number },
): TtsWaitStep {
  if (line.status === "ready") return { kind: "play" };
  if (line.status === "failed" && line.failure === "resting")
    return { kind: "fallback", why: "resting" };
  if (now >= deadline) return { kind: "fallback", why: "timeout" };
  if (line.status === "fetching") return { kind: "wait" };
  if (line.turnRequested) {
    return line.status === "failed"
      ? { kind: "fallback", why: "error" }
      : { kind: "wait" };
  }
  return { kind: "request" };
}

/** 한 문장을 읽은 결과(소리가 난 길): AI 음성으로 시작했거나, 기기 음성으로 읽었거나(그 까닭). */
export type TtsLineResult =
  | { path: "ai" }
  | { path: "device"; why: TtsFallbackWhy };

/**
 * 문장 하나를 읽은 뒤 수업 상태(spec 설계 5). AI 음성으로 시작하면 이어진 셈이 처음으로 돌아간다. 기기 음성이면:
 * 이미 멈췄으면 그대로 → '쉬는 중'이면 멈춤(resting) → 단위가 lesson(iOS)이면 멈춤(ios_lesson) → 셈에 드는 까닭이면 하나 늘리고
 * tts.fallback_streak_max 에 닿으면 멈춤(streak) → 셈에 들지 않는 까닭(이름 확인 · 글 길이 · 잠김)이면 셈을 그대로 둔다.
 */
export function ttsLessonAfterLine(
  lesson: TtsLessonState,
  result: TtsLineResult,
  { unit, streakMax }: { unit: TtsFallbackUnit; streakMax: number },
): TtsLessonState {
  if (lesson.stopped !== null) return lesson;
  if (result.path === "ai") return { streak: 0, stopped: null };
  if (result.why === "resting") return { ...lesson, stopped: "resting" };
  if (unit === "lesson") return { ...lesson, stopped: "ios_lesson" };
  if (!countsInFallbackStreak(result.why)) return lesson;
  const streak = lesson.streak + 1;
  return { streak, stopped: streak >= streakMax ? "streak" : null };
}

/** 그 쪽에서 '쉬는 중' 답을 받은 때(미리 받기의 답 포함): 그 쪽이 끝날 때까지 요청하지 않는다. */
export function ttsLessonOnResting(lesson: TtsLessonState): TtsLessonState {
  return lesson.stopped !== null ? lesson : { ...lesson, stopped: "resting" };
}

/** 그 쪽에서 소리 요청을 보내도 되는가(멈추지 않았음). */
export function ttsLessonRequests(lesson: TtsLessonState): boolean {
  return lesson.stopped === null;
}
