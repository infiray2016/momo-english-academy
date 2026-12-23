// 단어 상자로 쓰는 문장 틀(쓰기 4단계)의 앱 판정(13절 C273). DB · 시계 없는 순수 함수다.
// 맞고 틀림 · 고칠 곳 · 고친 말 · 보기는 시드의 칸별 맞는 말(answers)로 앱이 정한다. AI 는 칭찬 한 줄과 까닭 한 문장만 맡고, 앱의 판정과 어긋나거나
// 부르지 못했으면 칭찬은 정해진 글(모두 맞으면 SAFE_LINE_KO, 고칠 곳이 남으면 FIX_LEFT_LINE_KO), 까닭은 그 문장의 시드 '왜'를 쓴다.
import { SAFE_LINE_KO } from "@/core/ai/calls/common";
import type { WritingCheckOutput } from "@/core/ai/calls/writing";
import { WRITING_CHECK_DISTRACTORS } from "@/core/seed/structure";
import {
  applyFix,
  assembleSentence,
  type BoxedFrame,
  fillsOf,
  fixWithWhy,
  frameParts,
  isBoxedRight,
} from "@/core/writing/guided";

type Fix = WritingCheckOutput["fixes"][number];
type AppFix = Omit<Fix, "sentenceIndex" | "reason"> & {
  /** 틀린 칸에 아이가 넣은 말 · 그 칸의 바른 말(AI 글이 판정과 맞는지 보는 데 쓴다). */
  wrongWords: string[];
  rightWords: string[];
  /** 배우는 칸(맞는 말이 가장 적은 칸)이 틀렸는가. */
  learned: boolean;
};

/** 고칠 곳이 남았을 때의 정해진 칭찬(13절 C273 — '다음으로 가 볼까요?'는 고치기 전 화면에 맞지 않는다). */
export const FIX_LEFT_LINE_KO = "끝까지 잘 썼어요!";

/** 틀린 칸의 번호(차례대로). */
const wrongBlanksOf = (frame: BoxedFrame, fills: readonly string[]) =>
  fills.flatMap((w, i) => (frame.answers[i]?.includes(w) ? [] : [i]));

/**
 * 고칠 칸(at)에 바른 말을 넣은 칸 값. 아이가 고른 말 → 모범 문장의 말 → 시드 차례로 살피고, 상자의 말을 두 번 쓰지 않는다. 남은 칸의 말과 겹쳐 넣을
 * 말이 없으면 undefined.
 */
function rightFills(
  frame: BoxedFrame,
  fills: readonly string[],
  at: readonly number[],
): string[] | undefined {
  const model = fillsOf(frame.frame, frame.wordBox, frame.model ?? "") ?? [];
  const mine = at.map((i) => fills[i] ?? "");
  const place = (
    left: readonly number[],
    used: readonly string[],
  ): Map<number, string> | undefined => {
    const [blank, ...rest] = left;
    if (blank === undefined) return new Map();
    const answers = frame.answers[blank] ?? [];
    for (const word of [...mine, model[blank] ?? "", ...answers]) {
      if (!answers.includes(word) || used.includes(word)) continue;
      const found = place(rest, [...used, word]);
      if (found) return found.set(blank, word);
    }
    return undefined;
  };
  const placed = place(
    at,
    fills.filter((_, i) => !at.includes(i)),
  );
  return placed && fills.map((w, i) => placed.get(i) ?? w);
}

/** 틀린 문장 하나의 고칠 곳(틀 · 상자로 만들 수 없는 문장이면 undefined). 고친 문장이 바른 것만 돌려준다. */
function appFixOf(frame: BoxedFrame, sentence: string): AppFix | undefined {
  const fills = fillsOf(frame.frame, frame.wordBox, sentence);
  if (!fills) return undefined;
  const all = fills.map((_, i) => i);
  let wrong = wrongBlanksOf(frame, fills);
  let right = rightFills(frame, fills, wrong);
  if (!right) {
    // 맞는 칸이 다른 칸에 꼭 있어야 할 말을 쓰고 있으면 모든 칸을 다시 놓는다
    wrong = all;
    right = rightFills(frame, fills, all);
  }
  if (!right || wrong.length === 0) return undefined;
  const parts = frameParts(frame.frame);
  /** 첫 칸 from 부터 마지막 칸 to 까지의 글(사이의 틀 글 포함). */
  const span = (values: readonly string[], from: number, to: number) =>
    values
      .slice(from, to + 1)
      .map((w, i) => (i === 0 ? w : `${parts[from + i]}${w}`))
      .join("");
  const from = wrong[0] ?? 0;
  const last = wrong.at(-1) ?? from;
  // 칠할 자리는 앞에서부터 낱말로 찾으므로, 같은 말이 앞에 또 있으면 고칠 곳을 앞 칸 · 온 문장까지 넓힌다
  const ranges = [
    (values: readonly string[]) => span(values, from, last),
    (values: readonly string[]) => span(values, 0, last),
    (values: readonly string[]) => assembleSentence(frame.frame, values),
  ];
  const cut = ranges.find((text) =>
    isBoxedRight(frame, applyFix(sentence, text(fills), text(right))),
  );
  if (!cut) return undefined;

  // 보기: 바른 말 · 아이가 넣은 말 · 배우는 칸에 헷갈리는 말(어느 칸의 답도 아닌 상자의 말)을 넣은 것
  const sizes = frame.answers.map((a) => a.length);
  const learnedBlank = wrong.reduce((a, b) =>
    (sizes[b] ?? 0) < (sizes[a] ?? 0) ? b : a,
  );
  const known = new Set(frame.answers.flat());
  const confusing = frame.wordBox
    .filter((w) => !known.has(w) && !right.includes(w))
    .map((w) => right.map((r, i) => (i === learnedBlank ? w : r)));
  const original = cut(fills);
  const corrected = cut(right);
  return {
    original,
    corrected,
    distractors: [original, ...confusing.map(cut)]
      .filter((d, i, list) => d !== corrected && list.indexOf(d) === i)
      .slice(0, WRITING_CHECK_DISTRACTORS.max),
    wrongWords: wrong.map((i) => fills[i] ?? ""),
    rightWords: wrong.map((i) => right[i] ?? ""),
    learned: sizes[learnedBlank] === Math.min(...sizes),
  };
}

/** 앱이 정한 것(AI 를 부르기 전): 문장마다 맞고 틀림, 보일 고칠 곳 하나(배우는 칸이 틀린 문장 먼저), 틀린 칸에 든 말 모두. */
export function boxedVerdictOf(
  frames: readonly BoxedFrame[],
  sentences: readonly string[],
): {
  correct: boolean[];
  fix: (AppFix & { sentenceIndex: number }) | undefined;
  wrongWords: string[];
} {
  const correct = frames.map((f, i) => isBoxedRight(f, sentences[i] ?? ""));
  const found = frames.flatMap((f, i) => {
    const fix = correct[i] ? undefined : appFixOf(f, sentences[i] ?? "");
    return fix ? [{ ...fix, sentenceIndex: i }] : [];
  });
  return {
    correct,
    fix: found.find((f) => f.learned) ?? found[0],
    wrongWords: found.flatMap((f) => f.wrongWords),
  };
}

const LETTER = "[A-Za-z'’]";
/** 한국어 글 안에 그 영어 말이 낱말로 나오는가('is' 는 'This' 안에 없다). */
const names = (text: string, word: string) =>
  new RegExp(
    `(?<!${LETTER})${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!${LETTER})`,
    "i",
  ).test(text);
/** '모두 맞았어요' 꼴(틀린 문장이 있을 때의 칭찬으로 쓰지 않는다). */
const ALL_RIGHT =
  /(모두|전부|다|마다)\s*(잘\s*)?(맞|바르|정확|완벽|알맞|올바|딱\s*맞)/;

/**
 * 확인 결과: 판정과 고칠 곳은 앱의 것, 칭찬과 까닭은 AI 가 앱의 판정을 그대로 받아 적었을 때만 AI 의 것이다. 틀린 말을 칭찬하거나 틀린 문장이 있는데
 * 모두 맞았다고 하면 칭찬을, 바른 말 없이 틀린 말만 들면 까닭을 쓰지 않는다. ai 가 없으면(실패 · 하루 상한) 정해진 글과 시드 '왜'다.
 */
export function boxedCheckOf(
  frames: readonly (BoxedFrame & { whyKo?: string | undefined })[],
  sentences: readonly string[],
  ai?: WritingCheckOutput,
): { correct: boolean[]; praise: string; fixes: Fix[] } {
  const { correct, fix, wrongWords } = boxedVerdictOf(frames, sentences);
  const aiFix = ai?.fixes[0];
  const agrees =
    ai !== undefined &&
    correct.every((ok, i) => ai.sentences[i]?.correct === ok) &&
    (fix
      ? !aiFix ||
        (aiFix.sentenceIndex === fix.sentenceIndex &&
          aiFix.corrected.trim().toLowerCase() === fix.corrected.toLowerCase())
      : !aiFix);
  const praise =
    agrees &&
    !wrongWords.some((w) => names(ai.praise, w)) &&
    (correct.every(Boolean) || !ALL_RIGHT.test(ai.praise))
      ? ai.praise
      : correct.every(Boolean)
        ? SAFE_LINE_KO
        : FIX_LEFT_LINE_KO;
  if (!fix) return { correct, praise, fixes: [] };
  const { wrongWords: wrong, rightWords, learned: _, ...shown } = fix;
  const said = agrees ? (aiFix?.reason ?? "") : "";
  const reason =
    wrong.some((w) => names(said, w)) && !rightWords.some((w) => names(said, w))
      ? ""
      : said;
  const kept = fixWithWhy(
    { ...shown, reason },
    frames.map((f) => f.whyKo),
  );
  return { correct, praise, fixes: kept ? [kept] : [] };
}
