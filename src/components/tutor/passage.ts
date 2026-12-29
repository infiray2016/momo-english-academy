// 긴 글을 책처럼 문단으로 이어 보이는 데 쓰는 셈(13절 C345). 모두 순수 함수다. 그리는 것은 story.tsx 다.

import type { LiveDesk, LiveView } from "@/core/tutor/reading/contract";
import type { Draft, Paper } from "./parts/paper";
import { piecesOf } from "./parts/text";
import type { Gloss, Sentence, Story } from "./parts/types";

/** 문단이 시작되는 문장의 id 를 함께 든 글. starts 가 없으면 한 줄에 한 문장으로 그린다. */
export type PassageStory = Story & {
  starts?: string[];
  /** 문장의 id 로 찾는 선생님의 설명. 글을 이어서 읽어 줄 때 뜻에 이어 말한다(read-first.ts). */
  teach?: Readonly<Record<string, readonly string[]>>;
};
/** 문단으로 이은 글에서 낱말의 뜻을 편 문장의 id. 같은 낱말이 여러 문장에 있어 함께 적어 둔다. */
export type PassageDraft = Draft & { wordAt?: string };
/** 글에 다른 꼴로 적힌 낱말(hurry 의 hurried). 꾸러미가 주지 않으면 없다. */
type GlossWithForms = Gloss & { forms?: readonly string[] };

export const isPassage = (story: Story | null | undefined): boolean =>
  Boolean((story as PassageStory | null | undefined)?.starts);

type Seen = Pick<LiveView, "trail" | "desk"> & Pick<LiveView, "lesson">;
/**
 * 이 책상의 글이 문단으로 보일 글이면 그 글의 이름(m1 · n1 · n2)과 문단이 시작되는 문장들. 아니면 undefined.
 * 문제의 책상도 이야기 종이와 같은 글을 든다. 그 글의 이야기 종이(m1 · n1 · n2)가 놓인 적이 있으면 제목으로 찾고, 없으면 문장의 id 로 찾는다.
 */
function textOn(
  { lesson, trail, desk }: Seen,
  { id, story }: Pick<LiveDesk, "id" | "story">,
): [string, string[]] | undefined {
  // 선생님이 만든 새 문장 하나는 글이 아니다
  if (!lesson || !story || story.sentences.length < 2) return undefined;
  const titleOf = (key: string) =>
    [...trail.map((s) => s.desk), desk].find((d) => d?.id === key)?.story
      ?.title;
  const ids = new Set(story.sentences.map((s) => s.id));
  const found = Object.entries(lesson.paragraphStarts).filter(
    ([key, starts]) =>
      starts.length > 0 &&
      starts.every((s) => ids.has(s)) &&
      (titleOf(key) ?? story.title) === story.title,
  );
  const [first] = found;
  return (
    found.find(([key]) => titleOf(key) !== undefined) ??
    found.find(([key]) => id.startsWith(key)) ??
    first
  );
}
export const startsOf = (
  view: Seen,
  desk: Pick<LiveDesk, "id" | "story">,
): string[] | undefined => textOn(view, desk)?.[1];
/** 문단으로 보일 글에 더하는 것: 문단이 시작되는 문장들과 문장마다의 설명. */
export function passageOf(
  view: Seen,
  desk: Pick<LiveDesk, "id" | "story">,
): Pick<PassageStory, "starts" | "teach"> {
  const own = textOn(view, desk);
  if (!own) return {};
  const [key, starts] = own;
  const teach = view.lesson?.teachKo?.[key];
  return { starts, ...(teach && { teach }) };
}

/** 글을 문단으로 가른다. 빠지는 문장이 없게, 맨 앞 문장은 언제나 첫 문단에 든다. */
export function paragraphsOf({
  sentences,
  starts = [],
}: PassageStory): Sentence[][] {
  const out: Sentence[][] = [];
  for (const s of sentences) {
    const last = out.at(-1);
    if (!last || starts.includes(s.id)) out.push([s]);
    else last.push(s);
  }
  return out;
}

/** 다른 꼴로 적힌 낱말도 글에서 찾게 펴 놓은 목록. of 는 뜻을 펼 때 쓰는 본디 꼴이다. */
export const withForms = (
  glossary: readonly GlossWithForms[],
): (Gloss & { of: string })[] =>
  glossary.flatMap(({ en, ko, forms = [] }) =>
    [en, ...forms].map((form) => ({ en: form, ko, of: en })),
  );

/** 누르면 뜻이 나오는 낱말이 이보다 많으면(글의 낱말 가운데 몫) 점선을 긋지 않는다. 글 전체에 점선이 깔려 읽기 어렵고, 가려 주는 것도 없다. */
const DENSE_FROM = 0.3;
export function isDense({ sentences, glossary }: Story): boolean {
  const forms = withForms(glossary);
  const pieces = sentences.flatMap(({ en }) => piecesOf(en, forms));
  return pieces.filter((p) => p.gloss).length > pieces.length * DENSE_FROM;
}

/** 이 낱말이 든 문장들. */
const linesWith = ({ sentences, glossary }: Story, word: string) =>
  sentences.filter(({ en }) =>
    piecesOf(en, withForms(glossary)).some(
      ({ gloss }) => (gloss as { of?: string } | null)?.of === word,
    ),
  );

export type Slip =
  | {
      kind: "word";
      word: string;
      /** 펴 놓은 낱말들. 방금 누른 것이 맨 앞이다. */
      words: { en: string; ko: string | null }[];
      line: Sentence | null;
    }
  | { kind: "line"; ko: string; line: Sentence };
/** 글 아래의 띠에 펴 놓을 것: 누른 낱말들의 뜻이나 문장 하나의 뜻. line 은 방금 누른 것이 든 문장이다. */
export function slipOn({ story, draft }: Pick<Paper, "story" | "draft">) {
  if (!story) return null;
  const { words, opened, wordAt } = draft as PassageDraft;
  const lineOf = (id: string | undefined) =>
    story.sentences.find((s) => s.id === id) ?? null;
  const word = words.at(-1);
  if (word !== undefined) {
    // 맨 앞의 낱말을 접으면 wordAt 은 접은 낱말의 자리다. 남은 낱말이 그 문장에 없으면 처음 나온 문장으로 본다
    const lines = linesWith(story, word);
    return {
      kind: "word",
      word,
      words: words.toReversed().map((en) => ({
        en,
        ko: story.glossary.find((g) => g.en === en)?.ko ?? null,
      })),
      line:
        lines.find((s) => s.id === wordAt) ??
        lines[0] ??
        lineOf(wordAt) ??
        null,
    } satisfies Slip;
  }
  const line = lineOf(opened.at(-1));
  return line && ({ kind: "line", ko: line.ko, line } satisfies Slip);
}

/** 글자의 크기(px). 문단이 다 보이는 가장 큰 크기를 고르고, 어느 크기로도 다 보이지 않으면 base 로 두고 민다. */
export const SIZES = {
  wide: { max: 28, min: 20, base: 21 },
  phone: { max: 21, min: 20, base: 21 },
} as const;
export function sizeFor(
  fits: (px: number) => boolean,
  { max, min, base }: { max: number; min: number; base: number },
): number {
  for (let px = max; px >= min; px -= 1) if (fits(px)) return px;
  return base;
}

type Pickable = Pick<Paper, "stage" | "draft" | "verdict">;
const canPickOn = ({ stage, verdict }: Pickable) =>
  stage.kind === "find" && verdict !== "right";
/**
 * 글에서 누른 것이 하는 일. 거의 모든 낱말이 단추라, 문장을 고르는 종이에서는 낱말 위를 눌러도 문장이 골라지고 풀려야 한다. 그 종이에서 낱말의 뜻은 길게 눌러 본다.
 * - pick: 그 문장을 고른다(문장 찾기) · drop: 고른 문장을 푼다 · word: 낱말의 뜻을 편다 · line: 문장을 듣는다(이야기 종이에서는 뜻도 편다)
 */
export function tapOf(
  paper: Pickable,
  {
    lineId,
    isOnWord,
    isLocked,
  }: { lineId: string; isOnWord: boolean; isLocked: boolean },
): "pick" | "drop" | "word" | "line" {
  const canPick = !isLocked && canPickOn(paper);
  if (!canPick) return isOnWord ? "word" : "line";
  return paper.draft.picked === lineId ? "drop" : "pick";
}
/** 고른 문장을 풀 수 있는 문장 찾기인가. */
export const canDropOn = (paper: Pickable & Pick<Paper, "story">) =>
  isPassage(paper.story) && canPickOn(paper) && paper.draft.picked !== null;
/** 문장 찾기의 단추 줄에 적는 할 일. 고를 것이 없는 종이이면 null. */
export const pickGuideOf = (paper: Pickable & Pick<Paper, "story">) =>
  !isPassage(paper.story) || !canPickOn(paper)
    ? null
    : paper.draft.picked === null || paper.verdict === "wrong"
      ? "문장을 눌러서 골라요."
      : "낱말을 길게 누르면 뜻이 나와요.";

// ── 취소한 것은 없던 일로(13절 C351) ──

/** 지금 뜻이 펴져 있는 낱말. 목록에 없는 낱말은 띠가 펴져도 뜻이 없어 들지 않는다. */
export const openWordsOn = ({
  story,
  draft,
}: Pick<Paper, "story" | "draft">): string[] =>
  draft.words.filter((w) => story?.glossary.some((g) => g.en === w));

/** 아이가 무엇을 펴 두었거나 고른 채인가. */
export const hasMine = ({ draft }: Pick<Paper, "draft">): boolean =>
  draft.opened.length + draft.words.length > 0 || draft.picked !== null;
/**
 * 선생님이 짚은 이 문장을 칠하는가. 이야기 종이와 문장 찾기에서는 아이가 이 차례에 눌러 편 것이 있는 동안 아이의 것만 칠하고,
 * 이 차례에 눌러 본 문장(touched)은 접은 뒤에도 다시 칠하지 않는다. 남은 칠이 취소되지 않은 것으로 보이기 때문이다.
 * 앞 차례에서 남은 것(틀린 문장, 물어본 낱말)은 까닭이 되지 않는다. 그때 선생님이 어디를 다시 볼지 짚어 준다.
 */
export const isPointOn = (
  paper: Pick<Paper, "stage" | "story" | "draft">,
  sentenceId: string,
  touched: readonly string[],
): boolean =>
  !isPassage(paper.story) ||
  !["story", "find"].includes(paper.stage.kind) ||
  (!(touched.length > 0 && hasMine(paper)) && !touched.includes(sentenceId));
/** 이 누름으로 아이의 것이 된 문장: 뜻을 편 문장, 고른 문장, 새로 편 낱말이 든 문장. */
export function touchedBy(
  { words: was }: Pick<Draft, "words">,
  { opened = [], picked, words = [], wordAt }: Partial<PassageDraft>,
): string[] {
  const isNew = words.some((w) => !was.includes(w));
  return [...opened, picked, isNew ? wordAt : null].filter(
    (id) => id !== null && id !== undefined,
  );
}

/** 한글이 없고 영어가 있는 글인가. */
export const isEnglish = (text: string) =>
  /[a-z]/i.test(text) && !/[가-힣]/.test(text);
/** 영어 물음과, 그 뒤에 붙는 우리말 할 일. */
export type Ask = { en: string; ko: string | null };
