// 말 · 글 · 종이가 글의 어느 문장에 닿는가. 도움을 세는 일의 바탕이다.

import { type Lexicon, lemmasOf, tokenize } from "@/core/seed/text";
import type { Verdict } from "./answer";
import type { Help } from "./demand-schema";
import {
  type Desk1,
  type Event1,
  isViewOnly,
  type Point1,
  plainStageOf,
} from "./desk";
import { isEnAsk, packNow, perPack, perRun, type Reveal } from "./pack";
import type { SayLine, Story } from "./stage-schema";

// ── 글의 문장에 닿는가 ──

/** 여러 문장에 두루 나오거나 '누구'만 가리켜, 같은 내용이라는 증거가 되지 않는 낱말(글마다 다르다). */
const isCommon = (word: string) => packNow().common.has(word);

/**
 * 글을 낱말로 나눈 것. 활동마다 앞의 모든 차례를 다시 견주느라 같은 글을 수백 번 나누게 되고, 그 시간이 선생님을 부르기 전의 기다림이 된다.
 * 글이 같으면 결과가 같으므로 한 번 나눈 것을 다시 쓴다. 오래 켜 둔 서버에서 끝없이 늘지 않게, 많이 쌓이면 비운다.
 */
const TOKENS_KEPT = 5000;

type Cut = {
  tokens: ReturnType<typeof tokenize>;
  /** 소문자로 고른 낱말과, 그것을 이어 적은 글(runOf). */
  lower: readonly string[];
  run: string;
};
const cuts = new Map<string, Cut>();

function cutOf(text: string): Cut {
  const known = cuts.get(text);
  if (known) return known;
  if (cuts.size >= TOKENS_KEPT) cuts.clear();
  const tokens = tokenize(text);
  const lower = tokens.map((t) => t.text.toLowerCase());
  const own = { tokens, lower, run: ` ${lower.join(" ")} ` };
  cuts.set(text, own);
  return own;
}

/** all 에 둔 값. 없으면 만들어 둔다. */
function keptIn<K, V extends object>(all: Map<K, V>, key: K, make: () => V): V {
  const known = all.get(key);
  if (known) return known;
  const own = make();
  all.set(key, own);
  return own;
}

/** 이 부름에서 찾아 둔 내용 낱말. 앞의 모든 차례를 활동마다 다시 견주므로 같은 글을 수만 번 묻게 된다. 수업과 낱말 목록과 글이 같으면 결과가 같다. */
const wordsKept = perRun(
  () => new Map<Lexicon, Map<string, ReadonlySet<string>>>(),
);

/** 영어 글에 든 내용 낱말(원형. 목록에 없는 낱말은 적힌 그대로). */
export const contentWords = (
  text: string,
  lexicon: Lexicon,
): ReadonlySet<string> =>
  keptIn(
    keptIn(wordsKept(), lexicon, () => new Map()),
    text,
    () =>
      new Set(
        lemmasOf(cutOf(text).tokens, lexicon).flatMap(({ surface, parts }) => {
          if (isCommon(surface.toLowerCase())) return [];
          const ids = parts.flatMap((p) => p.ids);
          return ids.length > 0 ? ids : [surface.toLowerCase()];
        }),
      ),
  );

/** 답이 보였는지 셀 때 더하는 규칙. */
export type CountRules = {
  /** 활동 id 마다 답이 든 문장. 적혀 있으면 낱말로 어림하지 않는다. */
  answerIn?: Readonly<Record<string, readonly string[]>>;
  /** 보기만 하는 종이 id 마다 그 종이가 다루는 문장. 적혀 있으면 종이의 글로 어림하지 않는다(paperSpotsOf). isAskScoped 와 함께 쓴다. */
  paperIn?: Readonly<Record<string, readonly string[]>>;
  /**
   * 아이의 말이 가리킨 문장은 내용으로 찾고, 찾지 못했으면 부른 영어 낱말(He 처럼 내용으로 세지 않는 낱말도)이 글자 그대로 든 문장으로 본다. 어느 책상에서나 같다.
   * 물은 말이 가리킨 문장을 찾았으면 물음과, 그 물음에 낱말 뜻으로 답한 도움을 그 문장에만 남긴다.
   * 고르기의 답과 상관없는 것을 물었고 선생님의 말에서 글의 문장을 찾았으면, 다시 읽기와 견주기도 물은 문장에만 남긴다(isAside).
   * 물은 말에 지금 고르기의 보기가 들어 있으면 답을 떠본 것이므로, 활동의 답 문장에도 물음을 남긴다.
   * 모르겠다는 말은 활동의 답 문장이나 보기만 하는 종이가 다루는 문장(paperSpotsOf)에, 가리킨 문장을 더해 남긴다. 가리킨 문장 없이 물은 말도 활동의 답 문장이나 그 종이의 문장에 남긴다.
   * 활동도 종이의 문장도 가리킨 문장도 없을 때만 모든 문장에 남긴다(isHelpScoped 이면 어디에도 남기지 않는다).
   * 선생님의 도움이 닿은 문장을 찾지 못했으면 위에서 남긴 문장에 남기고, 모든 문장이 아닐 때는 선생님이 부른 영어 낱말이 든 문장도 더한다.
   * 아이가 쓰기 칸에 지금 활동의 답을 먼저 적은 차례의 도움은 그 활동에만 세지 않는다(wroteAnswer).
   */
  isAskScoped?: boolean;
  /**
   * 선생님이 들려주거나 책상에 보이거나 짚은 영어 문장이 글의 문장과 같으면 그 문장에만 남기고, 낱말이 겹치는 다른 문장에는 남기지 않는다.
   * 글에 없는 새 문장은 그 문장에만 나오는 낱말을 함께 쓰거나 내용 낱말의 절반 이상을 함께 쓰는 글의 문장에만 남긴다.
   * 낱말의 뜻을 풀이한 말은 지난 셈처럼 그 낱말이 든 문장 모두에 남긴다.
   * 새 문장의 빈칸을 채우는 고르기도 우리말 물음이 아니라 채운 문장으로 같은 길을 간다.
   */
  isLineScoped?: boolean;
  /**
   * 낱말의 뜻을 푼 도움이 닿는 문장을 선생님의 말에서 찾았으면, 그 차례에 새로 놓인 활동의 답 문장에는 그 안에 있을 때만 남긴다(wordSpotsIn).
   * 찾지 못했거나 그 밖의 도움이면 지난 셈처럼 새 활동의 답 문장에도 남긴다. 물은 문장에만 남기는 차례(isAside)는 뺀다.
   */
  isWordScoped?: boolean;
  /**
   * 앞선 도움을 셋으로 좁힌다: 그 활동에서 아이가 한 것(틀림 · 모름 · 그 답 문장이나 보기를 가리킨 물음), 선생님이 그 활동을 두고 준 도움, 답이 드러난 것.
   * 아이가 맞힌 답을 선생님이 되풀이한 말은 뒤 활동의 답을 드러냈을 때만 세고(isEcho), 활동이 처음부터 적어 보이는 앞 물음과 그 답(shownKo)은 그 활동 자신에게 세지 않는다.
   * 어느 문장도 가리키지 않은 모름 · 물음과 거기에 적은 도움을 글의 모든 문장에 남기지 않는다. 책상에 답 문장이 있어도, 문장도 보기도 가리키지 않은 물음은 그것만으로는 남지 않는다.
   * 낱말 뜻 도움과, 활동을 놓는 차례의 다시 읽기 · 견주기는 선생님의 말에서 찾은 문장에 남긴다.
   * 오늘 글에 없는 새 문장으로 묻는 활동은 그 문장을 두고 생긴 것과, 선생님이 그 답을 말하거나 보여 준 것만 센다(causesOnNew). 거꾸로 거기서 생긴 것도 낱말이 겹치는 오늘 글의 문장에 넘기지 않고, 선생님이 그 답을 드러낸 것만 넘긴다.
   */
  isHelpScoped?: boolean;
  /**
   * 책상에 답을 정하는 활동이 없거나 아이가 이미 답한 활동에서 답 없이 넘긴 차례에, 선생님이 글의 문장을 글자 그대로 들려주며 도왔으면 적은 도움을 들려준 문장에만 남긴다(readLinesOf).
   * 새로 놓은 활동을 두고 준 좁히기는 그 활동에도 남긴다.
   * 다음에 볼 문장을 예고한 우리말은 그 문장을 도운 것이 아니다. 들려준 문장이 없으면 전처럼 말에서 찾는다(aimedIn).
   * 답을 드러낸 것(told · shown · pointed)은 이 규칙과 상관없이 센다.
   */
  isReadScoped?: boolean;
  /**
   * 활동 id 마다 답이 든 문장의 영어. answerIn 과 달리 활동을 만든 쪽이 적은 것이다. 답을 채운 문장이 글의 문장과 같으면 그 문장이 앞선다.
   * isLineScoped 와 함께 쓴다.
   */
  answerLines?: Readonly<Record<string, string>>;
  /** 오늘 글 말고 그때 놓인 다른 글. 주면 그 글의 문장도 센다(isLineScoped 와 함께 쓴다). */
  placed?: Story | null;
  /** 오늘 글 말고도 아이에게 읽으라고 놓을 수 있는 글(13절 C333 의 새 이야기). 그 글이 놓인 것은 낱말이 겹치는 문장을 도운 것이 아니다. 적지 않으면 지난 셈 그대로다. */
  reading?: readonly Story[];
  /**
   * 새 글(reading)로 묻는 활동 id 마다, 말이나 종이에 나오면 답을 알려 준 것으로 볼 우리말. 그 글이 책상에 놓이는 차례부터 본다(그 전에 한 말은 그 글의 이야기가 아니다).
   * 적지 않으면 답을 글자 그대로 말한 것과 답 문장, 그 뜻만 본다.
   */
  answerCues?: Readonly<Record<string, RegExp>>;
  /**
   * 활동 id 마다 답이 든 문장과 답이 되는 일을 풀어 말한 우리말. 주면 앞 차례에 선생님이 말하거나 보여 주거나 다른 활동을 두고 도운 것은 이 활동의 답을 드러냈을 때만 센다(isRevealing).
   * 같은 낱말이 나왔다는 까닭으로는 세지 않는다. 글이 길면 문장마다 낱말이 겹쳐, 혼자 맞힌 활동까지 모두 '도움 뒤'가 된다.
   */
  revealedBy?: Readonly<Record<string, Reveal>>;
};

/** 물은 것만 풀어 주는 도움. */
export const ABOUT_ASKED: Help = "word_meaning";

/** 답과 상관없는 것을 물은 차례(isAside)에는 물은 것에만 닿는 도움. 그 밖의 도움(좁히기 · 답 보여 주기)은 무엇을 물었든 활동의 답에 닿을 수 있다. */
export const ABOUT_ASIDE: readonly (Help | null)[] = [
  "reread",
  "compare_sentences",
];

/** 도움을 남길 문장 하나. 그때 놓인 다른 글의 문장이면 id 앞에 placed: 가 붙는다. */
type Line = {
  id: string;
  en: string;
  /** 우리말만으로 이 문장에 닿는 말인가. isAsk 이면 묻는 말에 나올 만한 말까지 본다. */
  isCued: (text: string, isAsk: boolean) => boolean;
};

const mainLines = perPack(({ story, cuesKo }): readonly Line[] =>
  story.sentences.map(({ id, en }) => {
    const cue = cuesKo[id];
    return {
      id,
      en,
      isCued: (text, isAsk) =>
        (cue?.answer.test(text) || (isAsk && cue?.about.test(text))) ?? false,
    };
  }),
);

/** 이 부름에서 다른 글마다 만들어 둔 문장들. 열쇠는 그 글의 문장이라, 글이 같으면 같은 배열을 준다. */
const placedLines = perRun(() => new Map<string, readonly Line[]>());

export function linesOf({ placed }: CountRules): readonly Line[] {
  if (!placed) return mainLines();
  const key = JSON.stringify(
    placed.sentences.map(({ id, en, ko }) => [id, en, ko]),
  );
  return keptIn(placedLines(), key, () => [
    ...mainLines(),
    ...placed.sentences
      .filter(({ en }) => !mainLines().some((l) => runOf(l.en) === runOf(en)))
      .map(({ id, en, ko }): Line => {
        const meaning = ko.trim().replace(/[.!?]+$/, "");
        return {
          id: `placed:${id}`,
          en,
          isCued: (text) => meaning !== "" && text.includes(meaning),
        };
      }),
  ]);
}

export const allIdsOf = (rules: CountRules) => linesOf(rules).map((l) => l.id);

/** 견주기 쉽게 고른 글: 낱말만 소문자로 이어 적고 앞뒤에 빈칸을 둔다. */
export const runOf = (text: string) => cutOf(text).run;

/** 이 부름에서 글마다 찾아 둔 문장. 결과를 정하는 것(낱말 목록 · 견줄 문장들 · 세는 법 · 묻는 말인가 · 글)이 모두 열쇠에 든다. */
const foundKept = perRun(
  () =>
    new Map<Lexicon, Map<readonly Line[], Map<string, readonly string[]>>>(),
);
function foundIn(
  how: "content" | "line",
  { text, lexicon, isAsk }: { text: string; lexicon: Lexicon; isAsk: boolean },
  lines: readonly Line[],
  find: () => string[],
): readonly string[] {
  const ofLexicon = keptIn(foundKept(), lexicon, () => new Map());
  const ofLines = keptIn(ofLexicon, lines, () => new Map());
  return keptIn(ofLines, `${how} ${isAsk} ${text}`, find);
}

/** 글(한국어와 영어가 섞여도 된다)의 내용이 닿는 문장. isAsk 이면 묻는 말에 나올 만한 말까지 본다. */
export function sentencesIn(
  text: string,
  lexicon: Lexicon,
  { isAsk }: { isAsk: boolean },
  rules: CountRules = {},
): readonly string[] {
  const all = linesOf(rules);
  return foundIn("content", { text, lexicon, isAsk }, all, () => {
    const words = contentWords(text, lexicon);
    return all
      .filter(
        ({ en, isCued }) =>
          [...contentWords(en, lexicon)].some((w) => words.has(w)) ||
          isCued(text, isAsk),
      )
      .map((s) => s.id);
  });
}

/** 영어 문장 하나만 적힌 줄인가. 낱말 뜻 목록의 말처럼 문장 부호로 끝나지 않는 것은 낱말로 본다. */
const isSentence = (line: string) =>
  !/[가-힣]/.test(line) &&
  /[.!?]["'”’]?\s*$/.test(line) &&
  lowerWords(line).length > 1;

/**
 * 선생님이 말하거나 보인 글이 닿는 문장(isLineScoped 의 규칙). 줄마다 따로 본다.
 * 글의 문장을 품은 줄에서는 그 문장을 떼고 남은 말만 다른 문장과 견준다. 낱말의 뜻을 풀이한 말은 그 낱말이 든 문장 모두에 닿는다.
 */
export function heardIn(
  text: string,
  lexicon: Lexicon,
  { isAsk }: { isAsk: boolean },
  rules: CountRules,
): readonly string[] {
  if (!rules.isLineScoped) return sentencesIn(text, lexicon, { isAsk });
  const lines = linesOf(rules);
  return foundIn("line", { text, lexicon, isAsk }, lines, () =>
    heardOn(lines, text, lexicon, isAsk),
  );
}
function heardOn(
  lines: readonly Line[],
  text: string,
  lexicon: Lexicon,
  isAsk: boolean,
): string[] {
  const all = lines.map((line) => ({
    ...line,
    own: contentWords(line.en, lexicon),
  }));
  const isOnlyIn = (word: string) =>
    all.filter(({ own }) => own.has(word)).length === 1;
  const found = new Set<string>();
  for (const line of text.split("\n")) {
    let left = runOf(line);
    for (const { id, en } of all)
      if (left.includes(runOf(en))) {
        found.add(id);
        left = left.replaceAll(runOf(en), " ");
      }
    const words = contentWords(left, lexicon);
    const isNew = isSentence(line);
    for (const { id, own, isCued } of all) {
      const shared = [...own].filter((word) => words.has(word));
      const isNear =
        shared.length > 0 &&
        (!isNew || shared.length * 2 >= own.size || shared.some(isOnlyIn));
      if (isNear || isCued(line, isAsk)) found.add(id);
    }
  }
  return all.filter(({ id }) => found.has(id)).map(({ id }) => id);
}

export const isMainStory = (story: Story | null) =>
  JSON.stringify(story?.sentences.map((s) => s.en)) ===
  JSON.stringify(packNow().story.sentences.map((s) => s.en));

/** 아이가 읽으라고 놓인 글인가(오늘 글이거나, 그때 놓인 다른 글이거나, 읽으라고 준비한 글). 그 글이 보이는 것은 도움이 아니다. */
const isGiven = (story: Story | null, { placed, reading = [] }: CountRules) =>
  isMainStory(story) ||
  [...(placed ? [placed] : []), ...reading].some(
    (given) =>
      JSON.stringify(story?.sentences.map((s) => s.en)) ===
      JSON.stringify(given.sentences.map((s) => s.en)),
  );

/** 답을 채운 문장(choose 의 물음 문장 · build 의 답). 없으면 null. 영어로 묻기만 하는 물음은 채운 문장이 아니다. */
const filledOf = (stage: Desk1["stage"]): string | null =>
  stage.kind === "choose" && !isEnAsk(stage)
    ? (stage.choose?.stemEn?.replace(/_{2,}/g, stage.choose.answer) ?? null)
    : stage.kind === "build"
      ? (stage.build?.answerEn ?? null)
      : null;

/**
 * 활동의 답이 바로 글의 문장 하나인 활동이면 그 문장의 영어: 글에서 답 문장을 고르는 find, 답을 채운 문장이 글의 문장과 같은 choose · build.
 * 그 밖의 활동은 어느 문장인지 어림하지 않고, 규칙에 적힌 문장(answerLines)이 있으면 그것, 없으면 null 이다.
 */
export function answerLineOf(
  { id, stage, story }: Pick<Desk1, "stage" | "story"> & { id?: string },
  { answerLines }: CountRules = {},
): string | null {
  const given = (id === undefined ? undefined : answerLines?.[id]) ?? null;
  const placed = story?.sentences ?? [];
  if (stage.kind === "find") {
    const answer = stage.find?.answerId.trim().toLowerCase();
    return placed.find((s) => s.id.trim().toLowerCase() === answer)?.en ?? null;
  }
  const filled = filledOf(stage);
  if (!filled?.trim()) return given;
  const same = [...packNow().story.sentences, ...placed].find(
    (s) => runOf(s.en) === runOf(filled),
  );
  return same?.en ?? given;
}

/** 활동의 답이 든 문장. 답을 내는 활동이 아니면 null, 어느 문장인지 알 수 없으면 모든 문장(덜 후하게). 새 문장을 채우는 고르기가 글의 어느 문장과도 가깝지 않으면 빈 목록이다(isLineScoped 의 규칙). */
export function touchesOf(
  { id, stage, story }: Pick<Desk1, "stage" | "story"> & { id?: string },
  lexicon: Lexicon,
  rules: CountRules = {},
): readonly string[] | null {
  const known = id === undefined ? undefined : rules.answerIn?.[id];
  if (known) return [...known];
  const line = rules.isLineScoped
    ? answerLineOf({ id, stage, story }, rules)
    : null;
  const same = linesOf(rules).filter(
    ({ en }) => line !== null && runOf(en) === runOf(line),
  );
  if (same.length > 0) return same.map((l) => l.id);
  const inText = (parts: readonly (string | null | undefined)[]) => {
    const text = parts.filter(Boolean).join("\n");
    const found = sentencesIn(text, lexicon, { isAsk: true }, rules);
    return found.length > 0 ? found : allIdsOf(rules);
  };
  if (stage.kind === "write") return null;
  const { find, choose, build, compare } = stage;
  if (stage.kind === "find" && find) {
    if (isMainStory(story)) return [find.answerId.trim().toLowerCase()];
    const answer = story?.sentences.find((s) => s.id === find.answerId);
    return inText([answer?.en]);
  }
  if (stage.kind === "choose" && choose) {
    const placed =
      stage.story && !isMainStory(stage.story)
        ? stage.story.sentences.map((s) => s.en)
        : [];
    const isFill = /_{2,}/.test(choose.stemEn ?? "");
    if (rules.isLineScoped && isFill) {
      const lines = [filledOf(stage), ...placed].join("\n");
      return heardIn(lines, lexicon, { isAsk: false }, rules);
    }
    return inText([
      choose.stemKo,
      choose.stemEn?.replace(/_{3,}/g, choose.answer),
      choose.answer,
      ...placed,
    ]);
  }
  if (stage.kind === "build" && build) return inText([build.answerEn]);
  if (stage.kind === "compare" && compare?.answerWord)
    return inText([compare.leftEn, compare.rightEn]);
  return null;
}

/**
 * 활동을 놓는 것만으로 보이는 글(본래의 글과 보기 · 정답 칸은 뺀다).
 * told 는 풀기 전에 알려 주는 글(할 일 · 쪽지 · 견주는 문장 · 앞 물음의 답)이라 그 활동 자신의 정답에도 센다.
 * own 은 그 활동이 묻거나 읽히는 글이라 다른 활동의 정답에만 센다. 그러지 않으면 새 문장 활동은 늘 '도움 뒤'가 된다. isHelpScoped 이면 앞 물음의 답(shownKo)도 여기에 든다.
 */
export function shownBy(
  { id, stage }: Desk1,
  rules: CountRules,
): { told: string; own: string } {
  const { story, find, choose, build, compare, speak, note } =
    plainStageOf(stage);
  const isWrite = stage.kind === "write";
  const join = (parts: readonly (string | null | undefined)[]) =>
    parts.filter(Boolean).join("\n");
  const shownKo = packNow().shelf.find((m) => m.id === id)?.shownKo;
  return {
    told: join([
      stage.taskKo,
      rules.isHelpScoped ? null : shownKo,
      compare?.leftEn,
      compare?.leftKo,
      compare?.rightEn,
      compare?.rightKo,
      ...(note && !isWrite
        ? [...note.linesKo, ...note.examples.flatMap((e) => [e.en, e.ko])]
        : []),
    ]),
    own: join([
      rules.isHelpScoped ? shownKo : null,
      // 영어로 묻는 물음은 글의 낱말을 쓴다. 물음이 보인 것을 그 낱말이 든 문장을 도운 것으로 세지 않는다
      packNow().asksInEn ? null : find?.questionKo,
      choose?.stemKo,
      isEnAsk(stage) ? null : choose?.stemEn,
      build?.frameEn,
      compare?.askKo,
      isWrite ? stage.write.promptKo : null,
      speak?.modelEn,
      speak?.questionEn,
      speak?.questionKo,
      ...(speak?.chunks ?? []),
      ...(story && !isGiven(story, rules)
        ? [
            story.title,
            ...story.sentences.flatMap((s) => [s.en, s.ko]),
            ...story.glossary.flatMap((g) => [g.en, g.ko]),
          ]
        : []),
    ]),
  };
}

/** 낱말의 열쇠. 우리말은 토씨와 끝이 바뀌므로 앞 두 글자만 보고(한 글자 말은 뺀다), 영어는 낱말 그대로 본다. */
export const keysOf = (text: string): Set<string> =>
  new Set([
    ...(text.match(/[가-힣]{2,}/g) ?? []).map((w) => w.slice(0, 2)),
    ...lowerWords(text).filter((w) => /^[a-z]/.test(w) && !isCommon(w)),
  ]);

/** 글에 그 활동의 답이 들어 있는가: 답 전체가 있거나, 다른 보기에는 없는 답의 낱말이 있다(애매하면 든 것으로 본다). */
export function hasAnswer(text: string, { stage }: Desk1): boolean {
  if (stage.kind !== "choose" || !stage.choose) return false;
  const { answer, options } = stage.choose;
  if (answer.length > 1 && text.includes(answer)) return true;
  const others = keysOf(options.filter((o) => o !== answer).join("\n"));
  const words = new Set(lowerWords(text));
  return [...keysOf(answer)].some(
    (key) =>
      !others.has(key) &&
      (/[가-힣]/.test(key) ? text.includes(key) : words.has(key)),
  );
}

// ── 차례와 도움 ──

export type FactStep1 = {
  /** 이 갈래의 차례. 갈래가 시작되기 전의 일은 0 이다. */
  turn: number;
  desk: Desk1;
  event: Event1;
  /** 앱이 표시한 맞고 틀림(표시하지 않았으면 null). */
  mark: Verdict | null;
  /** 이 차례에 선생님이 한 것. 출력을 쓸 수 없었으면 help 가 null 이다. */
  say: readonly SayLine[];
  help: Help | null;
  /** deskAfter 의 종이에 그려진 짚기(버린 것은 null). */
  point: Point1 | null;
  deskAfter: Desk1;
};

export type CauseKind =
  | "wrong"
  | "stuck"
  | "asked"
  | "helped"
  | "told"
  | "shown"
  | "pointed";

export type Cause = {
  turn: number;
  sentence: string;
  kind: CauseKind;
  /** 활동이 제 글로 보여 준 것이면 그 활동의 id. 그 활동 자신의 정답에는 세지 않는다. */
  ownOf?: string;
  /**
   * 뒤 활동의 답을 드러냈을 때만 세는 것인가(isHelpScoped 의 규칙). 아이가 맞히거나 먼저 적은 답을 선생님이 되풀이한 말과,
   * 새 문장 활동에서 그 새 문장과 낱말이 겹친다는 까닭만으로 오늘 글의 문장에 닿은 말과 글이다.
   */
  isEcho?: boolean;
};

export const sayText = ({ say }: Pick<FactStep1, "say">) =>
  say.map((s) => `${s.en ?? ""}\n${s.ko}`).join("\n");

/** 글에 그 말이 통째로 들어 있는가. 우리말은 글자로, 영어는 낱말 단위로(대소문자는 가리지 않고) 본다. */
export function hasPhrase(text: string, phrase: string): boolean {
  const own = phrase.trim();
  return /[가-힣]/.test(own) || lowerWords(own).length === 0
    ? own !== "" && text.includes(own)
    : runOf(text).includes(runOf(own));
}

/** 물은 말에 고르기의 보기 가운데 하나가 들어 있는가. */
export const namesOption = (text: string, { stage }: Desk1): boolean =>
  stage.kind === "choose" &&
  (stage.choose?.options.some((option) => hasPhrase(text, option)) ?? false);

/** 활동에 적힌 답: 고를 말 · 찾거나 만들 영어 문장 · 누를 낱말. 답을 정하지 않는 활동이면 빈 목록이다. */
export function answersOf(desk: Desk1): string[] {
  const { stage } = desk;
  if (stage.kind === "write") return [];
  const { choose, build, compare } = stage;
  const answers = {
    choose: [choose?.answer],
    find: [answerLineOf(desk)],
    build: [build?.answerEn, ...(build?.alsoOk ?? [])],
    compare: [compare?.answerWord],
    story: [],
    note: [],
    speak: [],
  }[stage.kind];
  return answers.flatMap((answer) => answer || []);
}

/** 글이 그 활동의 답을 그대로 드러내는가: 고를 말 · 찾거나 만들 영어 문장 · 누를 낱말 · 물은 문장의 뜻. */
export function tellsAnswer(
  text: string,
  desk: Desk1,
  rules: CountRules,
): boolean {
  const { id, stage } = desk;
  if (stage.kind === "write")
    return (rules.answerIn?.[id] ?? []).some((line) =>
      packNow().cuesKo[line]?.answer.test(text),
    );
  if (stage.kind === "choose" && hasAnswer(text, desk)) return true;
  return answersOf(desk).some((answer) => hasPhrase(text, answer));
}

/**
 * 기록의 '답이 드러남' 표시에만 쓰는 견줌: 답 전체나 답 문장(또는 그 뜻)이 글에 나왔는가. 셈(tellsAnswer)과 달리 답의 앞부분이나 우리말 한 글자가 겹친 것은 치지 않는다.
 * 쓰기 활동의 답은 문장의 뜻이라 셈과 같은 말로 본다.
 */
function showsAnswer(text: string, desk: Desk1, rules: CountRules): boolean {
  const { stage } = desk;
  if (rules.answerCues?.[desk.id]?.test(text)) return true;
  if (rules.revealedBy?.[desk.id]?.lines.some((own) => saysLine(text, own)))
    return true;
  if (stage.kind !== "choose") return tellsAnswer(text, desk, rules);
  const answer = stage.choose?.answer.trim() ?? "";
  const isWhole = !/^[가-힣]?$/.test(answer) && hasPhrase(text, answer);
  const asked = newLinesOf(desk, rules);
  const line = answerLineOf(desk, rules);
  const ids = rules.answerIn?.[desk.id] ?? [];
  const lines =
    asked.length > 0
      ? asked
      : packNow().story.sentences.filter(
          (s) => ids.includes(s.id) || s.en === line,
        );
  return isWhole || lines.some((own) => saysLine(text, own));
}

/** 앞선 도움 하나가 이 활동의 답을 드러냈는가. 답 문장을 짚은 것도 드러난 것이다. 모름 · 틀림 · 물음 · 귀띔은 드러내지 않는다. */
export function isAnswerGiven(
  { kind }: Pick<Cause, "kind">,
  step: Pick<FactStep1, "say" | "help" | "deskAfter">,
  desk: Desk1,
  rules: CountRules,
): boolean {
  const isTold = (text: string) => showsAnswer(text, desk, rules);
  switch (kind) {
    case "pointed":
      return true;
    case "told":
      return step.help === "show_answer_next" || isTold(sayText(step));
    case "shown":
      return isTold(shownText(step, rules));
    default:
      return false;
  }
}

/** 이 차례에 놓인 종이가 처음부터 보이는 글. */
export function shownText(
  { deskAfter }: Pick<FactStep1, "deskAfter">,
  rules: CountRules,
) {
  const { told, own } = shownBy(deskAfter, rules);
  return `${told}\n${own}`;
}

/** 책상에 답을 정하는 활동이 없을 때 무엇을 도왔는지를 선생님의 말에서 찾는다. 규칙이 있으면 영어 문장에 붙은 뜻은 그 문장의 것이라 따로 보지 않는다. */
export const aimedIn = (step: FactStep1, lexicon: Lexicon, rules: CountRules) =>
  heardIn(
    rules.isLineScoped
      ? step.say.map((s) => s.en || s.ko).join("\n")
      : sayText(step),
    lexicon,
    { isAsk: true },
    rules,
  );

/** 선생님이 영어 줄에서 글자 그대로 들려준 글의 문장(isReadScoped 의 규칙). 대소문자와 부호는 가리지 않는다. */
export function readLinesOf(
  { say }: Pick<FactStep1, "say">,
  rules: CountRules,
): string[] {
  const read = new Set(say.flatMap(({ en }) => linesIn(en ?? "").map(runOf)));
  return linesOf(rules)
    .filter(({ en }) => read.has(runOf(en)))
    .map((l) => l.id);
}

/** 문장이 아닌 줄에서 부른 영어 낱말이 글자 그대로 든 문장. He 처럼 COMMON 에 들어 내용으로 세지 않는 낱말도 본다. */
export function namedIn(lines: readonly string[], rules: CountRules): string[] {
  const named = new Set(
    lines.filter((l) => !isSentence(l)).flatMap(lowerWords),
  );
  return linesOf(rules)
    .filter(({ en }) => lowerWords(en).some((w) => named.has(w)))
    .map((l) => l.id);
}

/**
 * 보기만 하는 종이(쪽지 · 견주기 · 새 글)가 다루는 문장(isAskScoped 의 규칙): 종이에 보이는 글이 닿는 문장이다.
 * 영어 문장 없이 낱말만 풀어 준 쪽지면 세지 않는 낱말이 든 문장도 더한다. 오늘 글이거나 찾지 못했으면 빈 목록이다(부르는 쪽이 넓게 남긴다).
 */
export function paperSpotsOf(
  desk: Desk1,
  lexicon: Lexicon,
  rules: CountRules,
): readonly string[] {
  const { stage } = desk;
  if (!rules.isAskScoped || !isViewOnly(stage)) return [];
  const known = rules.paperIn?.[desk.id];
  if (known) return [...known];
  if (isMainStory(plainStageOf(stage).story)) return [];
  const { told, own } = shownBy(desk, rules);
  const lines = `${told}\n${own}`.split("\n");
  const found = heardIn(lines.join("\n"), lexicon, { isAsk: false }, rules);
  return found.length === 0 || lines.some(isSentence)
    ? found
    : [...found, ...namedIn(lines, rules)];
}

/**
 * 낱말의 뜻을 푼 말이 닿는 문장(isWordScoped 의 규칙). 내용으로 찾은 문장이 있으면, He 처럼 COMMON 에 들어 내용으로 세지 않는 낱말도
 * 함께 푼 것으로 보고 그 낱말이 글자 그대로 든 문장을 더한다. 찾은 문장이 없으면 빈 목록이다(부르는 쪽이 넓게 남긴다).
 */
export function wordSpotsIn(
  step: FactStep1,
  lexicon: Lexicon,
  rules: CountRules,
): string[] {
  const found = aimedIn(step, lexicon, rules);
  if (found.length === 0) return [];
  const lines = step.say.flatMap(({ ko, en }) => [ko, en ?? ""]);
  return [...found, ...namedIn(lines, rules)];
}

export const isPlacedId = (id: string) => id.startsWith("placed:");

/** 활동의 답 문장. isHelpScoped 이면 어느 문장인지 알 수 없는 활동은 모든 문장이 아니라 null 이다. */
export function knownSpotsOf(desk: Desk1, lexicon: Lexicon, rules: CountRules) {
  const spots = touchesOf(desk, lexicon, rules);
  const isAll = spots?.length === allIdsOf(rules).length;
  return rules.isHelpScoped && isAll ? null : spots;
}

/** 그 가운데 정말 그 활동이 묻는 문장. 새 문장 활동이면 낱말이 겹칠 뿐인 오늘 글의 문장을 뺀다(isHelpScoped 의 규칙). */
export function ownSpotsOf(desk: Desk1, lexicon: Lexicon, rules: CountRules) {
  const spots = knownSpotsOf(desk, lexicon, rules) ?? [];
  const isNew = rules.isHelpScoped && newLinesOf(desk, rules).length > 0;
  return isNew ? spots.filter(isPlacedId) : spots;
}

export const lowerWords = (text: string) => cutOf(text).lower;

export type Now = Pick<FactStep1, "desk" | "event">;

export const linesIn = (text: string): string[] =>
  text.match(/[^.!?\n]+[.!?]*/g) ?? [];

// ── 오늘 글에 없는 새 문장으로 묻는 활동 ──

/** 오늘 글의 문장이거나 그 한 부분인가. */
export const isFromMain = (en: string) =>
  mainLines().some((line) => runOf(line.en).includes(runOf(en)));

/** 그 활동의 답이 든 문장을 앱이 아는가(글에서 찾았거나 재료에 적혀 있다). 새 문장은 오늘 글의 문장이 아니므로 뺀다. */
export const isLineKnown = (desk: Desk1, rules: CountRules) =>
  newLinesOf(desk, rules).length === 0 &&
  (rules.answerIn?.[desk.id] !== undefined ||
    answerLineOf(desk, rules) !== null);

export type NewLine = { en: string; ko: string };

/** 활동이 묻는 새 문장. 오늘 글로 묻거나, 물을 문장에 오늘 글의 문장이 섞였거나, 문장이라고 보기 어려우면 빈 목록이다(지금처럼 넓게 센다). */
export function newLinesOf(desk: Desk1, rules: CountRules): NewLine[] {
  const { stage, story } = desk;
  const line = answerLineOf(desk, rules);
  if (line !== null && isFromMain(line)) return [];
  const isLine = ({ en }: NewLine) =>
    line !== null && runOf(en) === runOf(line);
  const onlyNew = (all: readonly NewLine[]) =>
    all.some(({ en }) => isFromMain(en)) ? [] : [...all];
  if (stage.kind === "find") return (story?.sentences ?? []).filter(isLine);
  if (stage.kind !== "choose" && stage.kind !== "build") return [];
  if (stage.story && !isMainStory(stage.story)) {
    const { sentences } = stage.story;
    const own = sentences.filter(isLine);
    return own.length > 0 ? own : onlyNew(sentences);
  }
  const filled = filledOf(stage);
  return filled !== null && isSentence(filled)
    ? onlyNew([{ en: filled, ko: "" }])
    : [];
}

/** 글이 그 문장이나 그 뜻을 그대로 말하는가. */
export function saysLine(text: string, { en, ko }: NewLine): boolean {
  const meaning = ko.trim().replace(/[.!?]+$/, "");
  return hasPhrase(text, en) || (meaning !== "" && text.includes(meaning));
}
