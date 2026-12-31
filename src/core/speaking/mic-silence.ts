// 말하기 · 쓰기 듣기의 '못 들은 듣기' 규칙(13절 C292 (1) · (2) · (5), 분석 task-ana-mic-report 4절 다 · 5절). DB · 브라우저 없는 순수 함수다.
// 못 들은 듣기는 마이크가 열렸는데 소리가 들어오지 않은 듣기다: 띠 감지가 가른 '마이크 안 잡힘'(deaf)과, 단추로 끝냈지만 audiostart 뒤
// speech.deaf_button_min_ms 넘게 열려 있었고 말소리 알림 · 결과가 없는 듣기(회화의 core/tts/ios-voice 와 같은 뜻). 기기 문제라 아이의 인식 실패(speakingCounters)에 넣지 않는다.
import { type ListenOutcome, NO_SPEECH_CODE } from "@/core/speech/listen";
import type { ResultPhrase } from "./judge";

/** 단추로 끝낸 긴 무음(띠 감지에 걸리지 않은 것)이 몇 번 이어지면 버림 층을 켜는가(C292 보완 4). 한 번은 아이가 말하지 않은 쪽일 가능성이 크다. */
const QUIETS_TO_ARM = 2;

/** 듣기 하나에서 화면이 본 것(시각은 performance.now() 기준 ms). */
export type HeardFacts = {
  outcome: ListenOutcome;
  /** 진짜 듣기의 audiostart. 오지 않았으면 없다. */
  audioAt?: number | undefined;
  /** 열린 듣기를 아이가 단추로 끝낸 때. 누르지 않았으면 없다. */
  pressedAt?: number | undefined;
  /** 말소리 알림(soundstart · speechstart)이나 인식 글이 있었는가. */
  sound: boolean;
};

/** silent 못 들은 듣기 · heard 소리가 들어온 듣기 · other 가를 수 없는 듣기(짧은 누름 · 끊김 · 저절로 끝난 조용함 — 지금 규칙대로). */
export type SilenceKind = "silent" | "heard" | "other";

/** 듣기 하나를 가른다. */
export function silenceKindOf(
  facts: HeardFacts,
  at: { buttonMinMs: number },
): SilenceKind {
  const { outcome, audioAt, pressedAt, sound } = facts;
  // 띠 감지에 걸렸어도 아이가 짧게 누른 듣기는 세지 않는다(회화의 iosHeardOf 와 같게 — C292 보완 2 (4))
  if (outcome.kind === "deaf" && pressedAt === undefined) return "silent";
  if (sound || (outcome.kind === "result" && outcome.text.trim() !== ""))
    return "heard";
  // 끊김 · 멈춤과 말소리 없음 밖의 오류(네트워크 · 마이크를 쓸 수 없음 · audio-capture …)는 까닭이 따로 있다
  const quiet =
    outcome.kind === "no-result" ||
    outcome.kind === "result" ||
    outcome.kind === "deaf" ||
    (outcome.kind === "error" && outcome.code === NO_SPEECH_CODE);
  if (!quiet || pressedAt === undefined) return "other";
  // 인식이 답하지 않아 audiostart 도 없으면 듣기를 연 때부터 잰다(회화의 iosHeardOf 와 같게 — C378)
  const openMs =
    audioAt === undefined
      ? outcome.kind === "no-result"
        ? outcome.unanswered
        : undefined
      : pressedAt - audioAt;
  return openMs !== undefined && openMs > at.buttonMinMs ? "silent" : "other";
}

/**
 * 세지 않은 듣기를 화면에 넘길 결과. 띠 감지에 걸린 짧은 누름은 화면이 갈래를 모르는 deaf 라 지금의 말소리 없음으로 바꾼다 — 감지가 없던 때와 같은
 * 안내('다시 한 번 말해 볼까요')가 나온다. 그 밖은 그대로다.
 */
export function uncountedOutcomeOf(outcome: ListenOutcome): ListenOutcome {
  return outcome.kind === "deaf"
    ? { kind: "error", code: NO_SPEECH_CODE, group: "retry", partialText: "" }
    : outcome;
}

/**
 * 못 들은 듣기가 이어진 수(세션 하나에 이어진다 — 활동이 바뀌어도 마이크는 같은 마이크다): silent 면 하나 늘고, heard 면 0, other 면 그대로.
 * over 는 speech.deaf_skip_after 번 이어졌는가.
 */
export function silenceStreakOf(
  streak: number,
  kind: SilenceKind,
  skipAfter: number,
): { streak: number; over: boolean } {
  if (kind === "heard") return { streak: 0, over: false };
  if (kind === "other") return { streak, over: false };
  const next = streak + 1;
  return { streak: next, over: next >= skipAfter };
}

/**
 * 버림 층을 켜는 셈(speech.discard_session after_silence, C292 보완 4). 안내 · 건너뜀의 셈(silenceStreakOf)과 따로 센다. arm 은 이 듣기에서 켜는가다:
 * 띠 감지에 걸린 무음(deaf)이면 한 번으로, 단추로 끝낸 긴 무음이면 QUIETS_TO_ARM 번 이어질 때다. heard 면 0, other 면 그대로 둔다.
 */
export function layerSilenceOf(
  quiet: number,
  kind: SilenceKind,
  outcome: ListenOutcome,
): { quiet: number; arm: boolean } {
  if (kind === "heard") return { quiet: 0, arm: false };
  if (kind === "other") return { quiet, arm: false };
  const next = quiet + 1;
  return { quiet: next, arm: outcome.kind === "deaf" || next >= QUIETS_TO_ARM };
}

/**
 * 따라 말하기의 큰 단추 줄(C292 (5)): speak '말하기'만 · again '다음'과 '한 번 더 말하기' · none 저절로 넘김('잘 말했어요'). 결과 말만 보고 정한다 —
 * 들린 글이 있으면(결과 말이 있으면) 그 뒤 인식이 실패해 안내가 떠 있어도 '다음'을 남긴다.
 */
export function repeatActionOf(
  phrase: ResultPhrase | undefined,
): "speak" | "again" | "none" {
  if (phrase === undefined) return "speak";
  return phrase === "good" ? "none" : "again";
}
