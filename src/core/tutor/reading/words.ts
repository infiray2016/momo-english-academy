// 활동의 갈래 이름, 새 낱말을 만난 횟수, 도움이 이어진 줄의 셈.

import type { Lexicon } from "@/core/seed/text";
import type { Desk } from "./answer";
import { DEMAND_KO, type Demand, type Help } from "./demand-schema";
import type { Stage } from "./stage-schema";

// ── 갈래 ──

export type Category = "comprehension" | "word" | "grammar" | "other";

const CATEGORY_KO: Readonly<Record<Category, string>> = {
  comprehension: "글 이해 확인",
  word: "낱말",
  grammar: "문법 살펴보기",
  other: "그 밖",
};

// ── 새 낱말 ──

const ENGLISH_WORD = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

const englishIn = (texts: readonly (string | null | undefined)[]) =>
  texts.flatMap((text) => text?.match(ENGLISH_WORD) ?? []);

/** 학습자에게 보이는 영어 낱말(글은 빼고). 정답 문장에 이미 든 보기와 카드는 두 번 세지 않는다. */
function activityWordsOf(stage: Stage): string[] {
  const { taskKo, find, choose, build, compare, speak, note } = stage;
  const withSpares = (sentence: string, pieces: readonly string[]) => {
    const used = new Set(englishIn([sentence]).map((w) => w.toLowerCase()));
    const spares = englishIn(pieces).filter((w) => !used.has(w.toLowerCase()));
    return [sentence, ...spares];
  };
  return englishIn([
    taskKo,
    find?.questionKo,
    ...(choose
      ? [
          choose.stemKo,
          ...withSpares(
            choose.stemEn?.replace(/_{3,}/g, choose.answer) ?? choose.answer,
            choose.options,
          ),
        ]
      : []),
    ...(build ? withSpares(build.answerEn, build.tiles) : []),
    compare?.leftEn,
    compare?.rightEn,
    compare?.askKo,
    speak?.modelEn,
    speak?.questionEn,
    ...(note?.linesKo ?? []),
    ...(note?.examples.map((e) => e.en) ?? []),
  ]);
}

export type WordCount = { word: string; story: number; activity: number };

/** 새 낱말마다 글과 활동에 나온 횟수(활용형 포함). 선생님의 말과 낱말 뜻 목록은 세지 않는다. */
export function countNewWords(
  placed: readonly Desk[],
  newWords: readonly string[],
  lexicon: Lexicon,
): WordCount[] {
  const inStory = placed.flatMap(({ stage }) =>
    englishIn(stage.story?.sentences.map((s) => s.en) ?? []),
  );
  const inActivity = placed.flatMap(({ stage }) => activityWordsOf(stage));
  const count = (words: readonly string[], word: string) =>
    words.filter((w) =>
      (lexicon.forms.get(w.toLowerCase()) ?? []).includes(word),
    ).length;
  return newWords.map((word) => ({
    word,
    story: count(inStory, word),
    activity: count(inActivity, word),
  }));
}

// ── 학습자의 답 ──

export type Outcome =
  | "unaided"
  | "aided"
  | "wrong"
  | "dontKnow"
  /** 답했지만 앱이 맞고 틀림을 정하지 않는 활동이다. */
  | "unmarked"
  /** 답이 아니다(읽음 · 물음 · 말). */
  | "none";

export const OUTCOME_KO: Readonly<Record<Outcome, string>> = {
  unaided: "도움 없이 맞힘",
  aided: "도움 뒤 맞힘",
  wrong: "틀림",
  dontKnow: "모름",
  unmarked: "앱이 판정하지 않는 활동",
  none: "답이 아님",
};

export type Totals = Record<"unaided" | "aided" | "wrong" | "dontKnow", number>;

// ── 도움 ──

/** 이어진 같은 도움의 길이들(없음은 0). 출력을 쓸 수 없던 차례는 건너뛴다. */
export function helpRunsOf(
  helps: readonly (Help | null)[],
): { help: Help; length: number }[] {
  const out: { help: Help; length: number }[] = [];
  let last: Help | null = null;
  let length = 0;
  for (const help of helps) {
    if (help === null) continue;
    length = help === "none" ? 0 : help === last ? length + 1 : 1;
    last = help;
    out.push({ help, length });
  }
  return out;
}

// ── 사실 묶음 ──

export type Deferred = { done: number; needed: number };

export const demandText = (demands: readonly (Demand | null)[]) =>
  demands.map((d) => (d === null ? "적히지 않음" : DEMAND_KO[d])).join(" → ");

export const categoryText = (counts: Readonly<Record<Category, number>>) =>
  (Object.keys(CATEGORY_KO) as Category[])
    .map((c) => `${CATEGORY_KO[c]} ${counts[c]}`)
    .join(", ");

// ── 사람이 읽는 기록 ──

export const sum = (all: readonly number[]) => all.reduce((n, x) => n + x, 0);
