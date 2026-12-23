// 쓰기 4~5 문장 틀 · 고칠 곳(3.3 쓰기 4~5 행 · 6.2 쓰기 확인, plan-p11b 파일별 값 3 · 7). DB · 시계 없는 순수 함수다.
// 화면은 빈칸을 채운 온 문장을 만들어 서버 액션으로 내고, 서버 · 화면은 같은 함수로 고칠 곳(원문) 자리를 찾는다.
// 빈칸 꼴은 시드 규칙(밑줄 셋 이상, P4a BLANK)을 그대로 쓴다.
import { BLANK } from "@/core/seed/structure";
import type { SpeechVerdict } from "@/core/speaking/judge";
import { splitLeadingPunctuation } from "@/core/text/punctuation";

const BLANKS = new RegExp(BLANK.source, "g");
/**
 * 5단계 빈칸 입력 한 칸의 글자 수 상한(기술 값 — 설계 숫자 아님). 모든 빈칸을 채워도 쓰기 확인 시도 꼴 상한(INPUT_JSON_MAX) 안에
 * 들게 해, 긴 글이 '저장할 수 없어요'로 막히지 않게 한다(검토 review-p11-5-code 범위 밖 관찰, 단위 시험이 맞댐).
 */
export const BLANK_TEXT_MAX = 60;

/** 문장 틀을 빈칸으로 가른 글 조각(빈칸 수 + 1). */
export function frameParts(frame: string): string[] {
  return frame.split(BLANKS);
}

/**
 * 그리기용 토막(빈칸 수 + 1): 빈칸 뒤 토막 앞의 문장부호는 그 빈칸의 꼬리(blankTail)로 옮긴다 — 빈칸 상자와 부호를 한 덩이로 그려
 * 줄이 부호로 시작하지 않게(전체 디자인 리뷰 M-7). 온 글(assembleSentence)은 frameParts 그대로다.
 */
export function frameSegments(
  frame: string,
): { text: string; blankTail: string }[] {
  const parts = frameParts(frame);
  return parts.map((part, j) => {
    const next = parts[j + 1];
    return {
      text: j === 0 ? part : splitLeadingPunctuation(part).rest,
      blankTail: next === undefined ? "" : splitLeadingPunctuation(next).punct,
    };
  });
}

/** 문장 틀의 빈칸 수. */
export function frameBlanks(frame: string): number {
  return frameParts(frame).length - 1;
}

/** 빈칸을 차례로 채운 온 문장(낱말은 앞뒤 빈칸을 다듬음, 덜 채운 빈칸은 빈 글). */
export function assembleSentence(
  frame: string,
  values: readonly string[],
): string {
  const parts = frameParts(frame);
  return parts
    .map((part, i) =>
      i < parts.length - 1 ? `${part}${(values[i] ?? "").trim()}` : part,
    )
    .join("");
}

/** 문장 틀 하나(시드 혼자 문장 · 짝의 칸 가운데 판정에 쓰는 것). */
export type GuidedFrame = {
  frame: string;
  wordBox?: readonly string[] | undefined;
  /** 칸마다 맞는 말(단어 상자가 있는 틀 — 13절 C273). */
  answers?: readonly (readonly string[])[] | undefined;
  model?: string;
};
/** 앱이 맞고 틀림을 정하는 틀: 단어 상자와 칸별 맞는 말이 있다. */
export type BoxedFrame = GuidedFrame & {
  wordBox: readonly string[];
  answers: readonly (readonly string[])[];
};

/** 앱이 판정하는 틀인가(없으면 AI 가 판정한다 — 자판으로 쓰는 5단계). */
export function isBoxed<T extends GuidedFrame>(
  frame: T,
): frame is T & BoxedFrame {
  return frame.wordBox !== undefined && frame.answers !== undefined;
}

/**
 * 그 문장이 틀에서 나왔을 때 빈칸마다 든 말(틀과 맞지 않으면 undefined). 단어 상자가 있으면 상자의 말을 있는 수만큼만 쓰고, 없으면(5단계 자판)
 * 빈칸마다 글이 하나 이상 들어가면 된다.
 */
export function fillsOf(
  frame: string,
  wordBox: readonly string[] | undefined,
  sentence: string,
): string[] | undefined {
  const parts = frameParts(frame);
  const read = (
    at: number,
    blank: number,
    left: readonly string[],
  ): string[] | undefined => {
    const part = parts[blank] ?? "";
    if (!sentence.startsWith(part, at)) return undefined;
    const next = at + part.length;
    if (blank === parts.length - 1)
      return next === sentence.length ? [] : undefined;
    if (wordBox === undefined) {
      for (let end = next + 1; end <= sentence.length; end += 1) {
        const word = sentence.slice(next, end);
        const rest =
          word.trim() === "" ? undefined : read(end, blank + 1, left);
        if (rest) return [word, ...rest];
      }
      return undefined;
    }
    for (const [i, word] of left.entries()) {
      const rest = sentence.startsWith(word, next)
        ? read(
            next + word.length,
            blank + 1,
            left.filter((_, j) => j !== i),
          )
        : undefined;
      if (rest) return [word, ...rest];
    }
    return undefined;
  };
  return read(0, 0, wordBox ?? []);
}

/** 그 문장이 틀(과 단어 상자)에서 나올 수 있는가. 시드 검증기의 모범 문장과 쓰기 확인의 고친 문장이 쓴다. */
export function frameFits(
  frame: string,
  wordBox: readonly string[] | undefined,
  sentence: string,
): boolean {
  return fillsOf(frame, wordBox, sentence) !== undefined;
}

/** 앱이 판정하는 틀의 문장이 맞는가: 빈칸마다 든 말이 모두 그 칸의 맞는 말이다. */
export function isBoxedRight(frame: BoxedFrame, sentence: string): boolean {
  const fills = fillsOf(frame.frame, frame.wordBox, sentence);
  return fills?.every((word, i) => frame.answers[i]?.includes(word)) === true;
}

/** 낱말을 이루는 글자(글자 · 숫자 · 아포스트로피) — 고칠 곳이 낱말 속에 걸리지 않게 보는 경계. */
const WORD_CHAR = /[\p{L}\p{N}'’]/u;

/**
 * 아이 문장 안의 고칠 곳 자리(대소문자 무시, 낱말 단위). 낱말 속 글자는 자리가 아니다(My family am … 의 am 은 family 안이 아니라 그 뒤 낱말).
 * 없으면 -1 — 색칠할 수 없는 고칠 곳은 보이지 않는다.
 */
export function fixSpotOf(sentence: string, original: string): number {
  if (original === "") return -1;
  const text = sentence.toLowerCase();
  const target = original.toLowerCase();
  const inWord = (a: string, b: string) =>
    WORD_CHAR.test(a) && WORD_CHAR.test(b);
  for (
    let at = text.indexOf(target);
    at >= 0;
    at = text.indexOf(target, at + 1)
  ) {
    const end = at + target.length;
    if (
      !inWord(text.charAt(at - 1), target.charAt(0)) &&
      !inWord(target.charAt(target.length - 1), text.charAt(end))
    )
      return at;
  }
  return -1;
}

/** 고칠 곳을 바른 말로 바꾼 문장(자리가 없으면 그대로). */
export function applyFix(
  sentence: string,
  original: string,
  correct: string,
): string {
  const at = fixSpotOf(sentence, original);
  if (at < 0) return sentence;
  return `${sentence.slice(0, at)}${correct}${sentence.slice(at + original.length)}`;
}

/**
 * '내 문장 듣고 따라 말하기'에 들려줄 문장: 확인에서 맞은 문장과 고친 문장만(아이가 틀린 영어를 듣고 따라 하지 않게). submitted 는 확인에 낸
 * 그대로, now 는 고친 뒤 문장이다. 앱이 판정하는 틀(frames)은 now 를 다시 확인해 바른 문장만 남기고(한 칸만 고친 문장은 뺌), 그 밖에는 확인의
 * 판정을 따르며 판정이 없으면(AI 쉼 · 확인 실패) now 그대로다. 기기와 서버가 함께 쓴다.
 */
export function spokenSentencesOf(
  submitted: readonly string[],
  now: readonly string[],
  correct: readonly boolean[] | undefined,
  frames: readonly GuidedFrame[],
): string[] {
  return now.filter((text, i) => {
    const frame = frames[i];
    if (frame && isBoxed(frame)) return isBoxedRight(frame, text);
    return !correct || correct[i] || text !== submitted[i];
  });
}

/**
 * 확인을 받은 뒤 이어질 것: 들려줄 문장(spokenSentencesOf)과, 들려줄 문장이 없어 빈 끝 시도로 함께 끝낼 '내 문장 듣고 따라 말하기' 활동 번호
 * (빈 화면을 거치지 않게). 세션 틀이 쓴다.
 */
export function afterGuidedCheck(input: {
  activities: readonly { kind: string }[];
  submitted: readonly string[];
  now: readonly string[];
  correct: readonly boolean[] | undefined;
  frames: readonly GuidedFrame[];
}): { spoken: string[]; silent: number[] } {
  const spoken = spokenSentencesOf(
    input.submitted,
    input.now,
    input.correct,
    input.frames,
  );
  return {
    spoken,
    silent: input.activities.flatMap((a, i) =>
      a.kind === "writing-own-repeat" && spoken.length === 0 ? [i + 1] : [],
    ),
  };
}

/**
 * AI 가 판정하는 쓰기 확인(5단계)의 고칠 곳 가운데 화면에 낼 것만 남긴다: 고친 문장이 그 틀에서 나올 수 있을 때만 받는다(틀의 글까지 바꾼 답은
 * 버림). 문장의 맞고 틀림은 AI 의 판정 그대로 둔다(13절 C273 — 5단계부터는 AI 가 판정). fill 은 고칠 곳 글의 이름 자리 채움.
 */
export function settleFixes<
  S extends { index: number; correct: boolean },
  F extends { sentenceIndex: number; original: string; corrected: string },
>(
  checked: { sentences: readonly S[]; fixes: readonly F[] },
  submitted: readonly string[],
  frames: readonly GuidedFrame[],
  fill: (text: string) => string = (text) => text,
): { sentences: S[]; fixes: F[] } {
  const fixes = checked.fixes.filter((fix) => {
    const sentence = submitted[fix.sentenceIndex];
    const frame = frames[fix.sentenceIndex];
    if (sentence === undefined || !frame) return false;
    const fixed = applyFix(sentence, fill(fix.original), fill(fix.corrected));
    return fixed !== sentence && frameFits(frame.frame, frame.wordBox, fixed);
  });
  return {
    fixes,
    sentences: [...checked.sentences],
  };
}

/** 짝에 낼 문장 번호: 확인에서 틀린 문장을 차례대로 상한(lesson.spares_per_session.writing — 부르는 쪽이 읽음)까지. 기기와 서버가 함께 쓴다. */
export function guidedSpareItemsOf(
  correct: readonly boolean[],
  cap: number,
): number[] {
  return correct.flatMap((ok, i) => (ok ? [] : [i])).slice(0, Math.max(0, cap));
}

/**
 * 고칠 곳의 이유(정본 02-2 '4~12단계' 표 4~5 쓰기 행): 쓰기 확인의 한 문장 이유, 비었거나 검사에 걸려 빈 글이면 그 문장의 시드 '왜'. 둘 다 없으면
 * undefined — 까닭 없는 고칠 곳은 보이지 않는다.
 */
export function fixWithWhy<T extends { sentenceIndex: number; reason: string }>(
  fix: T,
  whys: readonly (string | undefined)[],
): T | undefined {
  const reason = fix.reason.trim() || whys[fix.sentenceIndex];
  return reason ? { ...fix, reason } : undefined;
}

/**
 * 쓰기 '내 문장 듣고 따라 말하기'에서 인식 판정이 이 활동을 멈추는가(plan-p11b 값 7 · 7절 '마이크를 쓸 수 없음' 행). 마이크를 쓸 수 없음은
 * 기기 상태도 남긴다(홈의 말하기 · 회화 카드가 그 기기를 알게 — 검토 review-p11-5-code M-1). 멈춤 · 말소리 없음은 이 활동만 건너뛴다.
 * 쓰기 세션은 막지 않고 막힌 안내 · 기기 알림도 내지 않는다. 그 밖 판정은 따라 말하기 조각이 그대로 다룬다(undefined).
 */
export function ownRepeatStopOf(
  verdict: SpeechVerdict,
): { markDevice: boolean } | undefined {
  switch (verdict) {
    case "mic-unavailable":
      return { markDevice: true };
    case "mic-stalled":
    case "speech-silent":
      return { markDevice: false };
    default:
      return undefined;
  }
}
