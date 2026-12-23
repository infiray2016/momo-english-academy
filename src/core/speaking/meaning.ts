// 말하기 질문 답의 의미 검사(델타 spec 2026-10-29 가르치고 배우는 수업 설계 8 '의미 검사', C182 (1)).
// 문자열 일치율만으로 뜻이 맞다고 보지 않으려고, 방향 · 핵심 정보 · 부정 · 틀린 정보 넷을 먼저 본다.
// 정규화는 6.2 일치율과 같은 것(normalizeForMatch: 소문자 · 축약 펼침 · 문장 부호 빼기 · 동음이의어 묶음)을 쓰고,
// 어휘 목록의 기본형과 forms 는 같은 낱말로 본다. 핵심 낱말은 품사에 function · pronoun 이 없는 낱말(어휘 목록에 없는 이름도 핵심)이다.
// 검증기(시드의 바른 답 · 허용 답)와 판정(아이 답, 묶음 다)이 같이 쓴다. DB · 브라우저 없는 순수 함수다.
// 머뭇거리는 소리는 검사 전에 빼고, 덧붙인 꾸밈말은 질문 · 바른 답 · 이야기와 어긋날 때만 틀린 정보로 본다(아래 '덧붙인 꾸밈말').
// 이 규칙은 3단계 단원 1~4 의 Do 질문 꼴에 맞춘 것이고, 다른 질문 꼴은 그 묶음 표본에서 정한다(설계 3).
import { normalizeForMatch } from "@/core/speech/match-rate";

/** 판정 결과(plan 이름 표 judge.meaning). */
export type MeaningVerdict =
  | "ok"
  | "direction"
  | "key"
  | "negated"
  | "wrong_info";

/** 낱말 품사 표 한 줄(어휘 목록 vocab 행과 같은 꼴의 일부, plan 정한 것 7 — 세션 자료가 싣는 표와 검증기가 읽는 vocab 이 같다). */
export type MeaningWord = {
  word: string;
  pos: readonly string[];
  forms: readonly string[];
};

export type MeaningInput = {
  /** 질문 글(Do … ?). */
  question: string;
  /** 바른 답(시드 modelAnswer). */
  modelAnswer: string;
  /** 견줄 답(아이 답이나 시드 허용 답). */
  answer: string;
  /** 질문 직전에 들려준 이야기(시드 storyEn). 덧붙인 꾸밈말이 이야기와 어긋나는지 본다. */
  storyEn?: string | undefined;
  /** 낱말 품사 표. */
  words: readonly MeaningWord[];
  /** 동음이의어 묶음(6.2 일치율과 같은 묶음). */
  homophones: readonly (readonly string[])[];
};

/** 질문 글 · 바른 답에서 뽑은 정보(검증기의 '아니요 질문에는 틀린 정보 낱말이 있다' 검사가 쓴다). */
export type MeaningFrame = {
  /** 바른 답의 방향(yes · no, 없으면 undefined). */
  direction: "yes" | "no" | undefined;
  /** 바른 답의 핵심 낱말(they 뒤, 기본형). */
  answerCore: string[];
  /** 바로잡은 정보: 바른 답 핵심 낱말 가운데 질문에 없는 것. */
  corrected: string[];
  /** 틀린 정보: 질문 핵심 낱말 가운데 바른 답에 없는 것. */
  wrong: string[];
};

const YES = "yes";
const NO = "no";
const NOT = "not";
const DO_WORDS = ["do", "does", "did"];
/** 뒤에 이름씨가 이어지는 소유 낱말. 예 · 아니요가 아닌 질문에서는 not 의 범위를 닫지 않는다(is not my teacher). */
const POSSESSIVES = ["my", "your", "his", "her", "its", "our", "their"];
/** 하는 일을 부정하는 낱말. 예 · 아니요 질문은 NOT 만 본다(지금 판정 그대로). */
const NEGATORS = [NOT, "never"];
/** 바른 답에서 누가 자리를 넘기는 낱말(설계 8 'they 뒤'). */
const ANSWER_SUBJECT = "they";
/** 예 질문에서 무엇 자리를 받는 대명사(설계 8 'it · them 으로 받아도 된다'). */
const OBJECT_PRONOUNS = ["it", "them"];
/** not 의 범위를 닫는 낱말(설계 8 '다음 and · but · 대명사 앞까지'). */
const SCOPE_CLOSERS = ["and", "but"];
const FUNCTION = "function";
const PRONOUN = "pronoun";
const VERB = "verb";
const NOUN = "noun";
const ADJECTIVE = "adjective";
const ADVERB = "adverb";

/** 뜻을 나르지 않는 머뭇거리는 소리(음성 인식이 적는 꼴). 어휘 목록의 낱말과 겹치지 않는다(oh 는 기능어 행). */
export const HESITATIONS: readonly string[] = [
  "um",
  "umm",
  "ummm",
  "uhm",
  "uh",
  "uhh",
  "er",
  "erm",
  "hm",
  "hmm",
  "hmmm",
  "mm",
  "mmm",
  "ah",
  "eh",
  "oh",
  "ok",
];
/** 답 첫머리에서만 머뭇거림인 낱말(다른 자리에서는 '잘'이라는 부사로 가르친다). */
export const LEADING_HESITATION = "well";

/** 사실을 바꾸지 않는 부사(정도 · 더함). 이야기의 꾸밈말을 바꾼 것으로 세지 않는다. */
const NEUTRAL_ADVERBS = [
  "very",
  "really",
  "too",
  "also",
  "just",
  "only",
  "even",
  "quite",
  "again",
];
/** 하지 않았다는 뜻을 나르는 부사(꾸밈말로 받지 않는다). */
const DENYING_ADVERBS = ["almost", "nowhere"];
/** 때를 나타내는 낱말. 이야기에 없는 때는 어긋나지 않는 '지금'만 받는다. */
const NOW_WORDS = ["now", "nowadays"];
const TODAY = "today";
const TIME_WORDS = [
  ...NOW_WORDS,
  TODAY,
  "yesterday",
  "tomorrow",
  "tonight",
  "soon",
  "later",
  "ago",
];
const BE_WORDS = ["am", "is", "are", "was", "were", "be"];
/** 질문 첫머리에 오면 예 · 아니요 질문인 낱말. */
const YES_NO_OPENERS = [
  ...DO_WORDS,
  ...BE_WORDS,
  "can",
  "could",
  "will",
  "would",
  "should",
  "have",
  "has",
];
const PAST_WORDS = ["was", "were", "did"];
/** 앞 문장의 누가 · 무엇을 받아 잇는 대명사(이야기의 이 문장은 앞 문장과 한 토막이다). */
const LINKING_PRONOUNS = ["he", "she", "they", "it"];
/** 낱말 배열 안의 문장 경계. */
const SENTENCE_BREAK = ".";

type Lexicon = {
  lemma(token: string): string;
  pos(token: string): readonly string[];
  /** 그 낱말 행이 따로 있으면 그 행의 품사(worried 는 worry 의 활용형이면서 형용사 행이다), 없으면 기본형의 품사. */
  ownPos(token: string): readonly string[];
};

function lexiconOf(words: readonly MeaningWord[]): Lexicon {
  const lemmas = new Map<string, string>();
  const posOf = new Map<string, readonly string[]>();
  for (const w of words) {
    const base = w.word.toLowerCase();
    posOf.set(base, w.pos);
    for (const surface of [w.word, ...w.forms]) {
      const key = surface.toLowerCase();
      if (!lemmas.has(key)) lemmas.set(key, base);
    }
  }
  const lemma = (token: string) => lemmas.get(token) ?? token;
  const pos = (token: string) => posOf.get(lemma(token)) ?? [];
  return { lemma, pos, ownPos: (token) => posOf.get(token) ?? pos(token) };
}

function isCore(token: string, lex: Lexicon): boolean {
  const pos = lex.pos(token);
  return !pos.includes(FUNCTION) && !pos.includes(PRONOUN);
}

function directionOf(tokens: readonly string[]): "yes" | "no" | undefined {
  const first = tokens.find((t) => t === YES || t === NO);
  return first === YES ? "yes" : first === NO ? "no" : undefined;
}

/** 바른 답에서 they 뒤(없으면 첫 yes · no 뒤, 그것도 없으면 처음부터)의 핵심 낱말(기본형). */
function answerCoreOf(tokens: readonly string[], lex: Lexicon): string[] {
  let from = tokens.indexOf(ANSWER_SUBJECT);
  if (from < 0) from = tokens.findIndex((t) => t === YES || t === NO);
  return unique(
    tokens
      .slice(from + 1)
      .filter((t) => isCore(t, lex))
      .map(lex.lemma),
  );
}

/** 질문에서 do 뒤 첫 동사(하는 일)부터의 핵심 낱말(기본형). 누가 자리(이름)는 빠진다. */
function questionCoreOf(tokens: readonly string[], lex: Lexicon): string[] {
  const doAt = tokens.findIndex((t) => DO_WORDS.includes(t));
  const after = tokens.slice(doAt + 1);
  const verbAt = after.findIndex(
    (t) => lex.pos(t).includes(VERB) && !DO_WORDS.includes(lex.lemma(t)),
  );
  return unique(
    after
      .slice(Math.max(verbAt, 0))
      .filter((t) => isCore(t, lex))
      .map(lex.lemma),
  );
}

function unique(list: readonly string[]): string[] {
  return [...new Set(list)];
}

/**
 * 부정하는 낱말마다 그 범위 안 낱말 자리(뒤에서 다음 and · but · 대명사 앞까지). open 은 예 · 아니요가 아닌 질문의 범위로, never 도 보고
 * 소유 낱말에서 닫지 않으며 쉰 자리(breaks) 앞에서 닫는다.
 */
function negatedScopes(
  tokens: readonly string[],
  lex: Lexicon,
  open?: { breaks: ReadonlySet<number> },
): number[][] {
  const scopes: number[][] = [];
  const negators = open ? NEGATORS : [NOT];
  const closes = (t: string) =>
    SCOPE_CLOSERS.includes(t) ||
    (lex.pos(t).includes(PRONOUN) && !(open && POSSESSIVES.includes(t)));
  tokens.forEach((t, i) => {
    if (!negators.includes(t)) return;
    const scope: number[] = [];
    for (let j = i + 1; j < tokens.length; j++) {
      const next = tokens[j] ?? "";
      if (closes(next)) break;
      // 부정하는 낱말 바로 뒤에서 쉰 것(does not, um, read)은 끊긴 것이 아니다
      if (open?.breaks.has(j) && scope.length > 0) break;
      scope.push(j);
    }
    scopes.push(scope);
  });
  return scopes;
}

/** 답을 쉼표 · 마침표에서 나눈 자리(머뭇거리는 소리를 뺀 낱말 배열에서 다음 토막의 첫 자리). */
function clauseBreaksOf(
  answer: string,
  homophones: MeaningInput["homophones"],
): Set<number> {
  const breaks = new Set<number>();
  let before: string[] = [];
  for (const part of answer.split(/[,.!?;]+(?:\s+|$)/)) {
    before = [...before, ...normalizeForMatch(part, homophones)];
    breaks.add(withoutHesitations(before).length);
  }
  return breaks;
}

/** 예 · 아니요 질문인가: 바른 답에 yes · no 가 있거나 질문이 do · be · can 등으로 시작한다. */
function isYesNoQuestion(
  question: readonly string[],
  frame: MeaningFrame,
): boolean {
  return (
    frame.direction !== undefined || YES_NO_OPENERS.includes(question[0] ?? "")
  );
}

/**
 * 예 · 아니요가 아닌 질문(Who · What …)에서 답의 부정이 바른 답의 부정과 어긋나는가. 바른 답이 한 일로 말한 핵심 낱말은 답에서도 한
 * 일로, 부정한 핵심 낱말은 답에서도 부정으로 나와야 한다. 틀린 정보를 부정하고 맞는 정보를 말한 답(He does not drive a car. He drives
 * a bus.)은 맞는 정보가 한 일로 나오므로 어긋나지 않는다. 맞는 정보만 부정한 토막이 따로 있으면 어긋난다.
 * 'A 가 아니라 B'(does not eat an apple but a banana)는 하는 일 말이 부정 안에만 있어도, 그 토막에 틀린 정보가 있고 but 으로 이어지면 받는다.
 */
function negationMismatch(
  model: readonly string[],
  tokens: readonly string[],
  scopes: readonly (readonly number[])[],
  lex: Lexicon,
): boolean {
  const split = (
    list: readonly string[],
    listScopes: readonly (readonly number[])[],
  ) => {
    const inside = new Set(listScopes.flat());
    const core = list.flatMap((t, i) =>
      isCore(t, lex) ? [{ word: lex.lemma(t), negated: inside.has(i) }] : [],
    );
    return {
      affirmed: new Set(core.filter((c) => !c.negated).map((c) => c.word)),
      negated: new Set(core.filter((c) => c.negated).map((c) => c.word)),
    };
  };
  const want = split(model, negatedScopes(model, lex, { breaks: new Set() }));
  const said = split(tokens, scopes);
  const contrasted = new Set(
    scopes.flatMap((scope) => {
      const core = scope
        .map((i) => tokens[i] ?? "")
        .filter((t) => isCore(t, lex))
        .map(lex.lemma);
      const joined = tokens[(scope.at(-1) ?? tokens.length) + 1] === "but";
      const foreign = core.some(
        (w) => !want.affirmed.has(w) && !want.negated.has(w),
      );
      return joined && foreign
        ? core.filter((w) => lex.pos(w).includes(VERB))
        : [];
    }),
  );
  if (
    [...want.affirmed].some((w) => !said.affirmed.has(w) && !contrasted.has(w))
  )
    return true;
  if ([...want.negated].some((w) => !said.negated.has(w))) return true;
  if (
    [...want.negated].some((w) => !want.affirmed.has(w) && said.affirmed.has(w))
  )
    return true;
  return scopes.some((scope) => {
    const core = scope
      .map((i) => tokens[i] ?? "")
      .filter((t) => isCore(t, lex))
      .map(lex.lemma);
    return (
      core.length > 0 &&
      core.every((w) => want.affirmed.has(w) && !want.negated.has(w))
    );
  });
}

/** 질문 · 바른 답에서 방향 · 핵심 낱말 · 바로잡은 정보 · 틀린 정보를 뽑는다. */
export function meaningFrame(
  input: Omit<MeaningInput, "answer">,
): MeaningFrame {
  const lex = lexiconOf(input.words);
  const model = normalizeForMatch(input.modelAnswer, input.homophones);
  const question = normalizeForMatch(input.question, input.homophones);
  const answerCore = answerCoreOf(model, lex);
  const questionCore = questionCoreOf(question, lex);
  return {
    direction: directionOf(model),
    answerCore,
    corrected: answerCore.filter((w) => !questionCore.includes(w)),
    wrong: questionCore.filter((w) => !answerCore.includes(w)),
  };
}

// ── 덧붙인 꾸밈말 ──
// 답에만 있는 형용사 · 부사는 다음일 때 틀린 정보다: 이야기의 다른 사람 · 물건 몫을 옮겨 옴, 같은 말에 붙은 이야기의 꾸밈말을 빼고 다른
// 것으로 바꿈, 이야기와 다른 때, 하지 않았다는 뜻. 어휘 목록에 없는 낱말은 품사를 몰라 꾸밈말로 보지 않는다(지금처럼 틀린 정보).

/** 꾸밈말 행인가: 첫 품사가 형용사 · 부사이고 동사 · 수 · 기능어 · 대명사로는 쓰이지 않는다(orange · clean · first 는 아니다). */
function isModifierPos(pos: readonly string[]): boolean {
  return (
    (pos[0] === ADJECTIVE || pos[0] === ADVERB) &&
    pos.every((p) => p === ADJECTIVE || p === ADVERB || p === NOUN)
  );
}

/** 꾸밈말 하나와 그것이 붙은 말. head 가 undefined 면 하는 일(문장)에 붙은 것이다. */
type Modifier = { index: number; word: string; head: string | undefined };

function modifiersOf(tokens: readonly string[], lex: Lexicon): Modifier[] {
  const at = (i: number) => tokens[i] ?? SENTENCE_BREAK;
  const isModifier = (i: number) =>
    isModifierPos(lex.ownPos(at(i))) &&
    !TIME_WORDS.includes(lex.lemma(at(i))) &&
    !TIME_WORDS.includes(at(i));
  /** 이름씨로 쓰일 수 있는 낱말(어휘 목록에 없는 낱말은 이름으로 본다). */
  const isNoun = (i: number) =>
    at(i) !== SENTENCE_BREAK &&
    (lex.pos(at(i)).length === 0 || lex.pos(at(i)).includes(NOUN));
  /** 바로 뒤에서 꾸밈을 받는 이름씨(사이의 다른 꾸밈말과 and 는 건너뛴다). 이어진 이름씨는 끝 것(school bus → bus). */
  const nounAfter = (i: number, overAnd: boolean): string | undefined => {
    let j = i + 1;
    while (isModifier(j) || (overAnd && at(j) === "and" && isModifier(j + 1)))
      j++;
    if (!isNoun(j)) return undefined;
    const compound = (k: number) =>
      lex.pos(at(k)).includes(NOUN) &&
      !lex.pos(at(k)).includes(VERB) &&
      !isModifier(k);
    while (compound(j + 1)) j++;
    return lex.lemma(at(j));
  };
  const sentenceStart = (i: number) =>
    tokens.lastIndexOf(SENTENCE_BREAK, i) + 1;
  /** be 뒤에 놓인 꾸밈말의 임자(The driver is tall · It is big). be 뒤가 아니면 undefined. */
  const subjectBefore = (i: number): string | undefined => {
    let k = i - 1;
    while (isModifier(k) || at(k) === "and" || at(k) === NOT) k--;
    if (!BE_WORDS.includes(at(k))) return undefined;
    k--;
    if (isNoun(k)) return lex.lemma(at(k));
    const nouns = tokens
      .slice(0, k)
      .filter((_, n) => isNoun(n) && !isModifier(n));
    // it 은 가까운 앞 이름씨, he · she · they 는 첫 이름씨(누가)를 받는다
    const noun = at(k) === "it" ? nouns.at(-1) : nouns[0];
    return noun === undefined ? undefined : lex.lemma(noun);
  };
  const out: Modifier[] = [];
  tokens.forEach((t, index) => {
    if (!isModifier(index)) return;
    const pos = lex.ownPos(t);
    const word = lex.lemma(t);
    if (!pos.includes(ADJECTIVE)) {
      out.push({ index, word, head: undefined });
      return;
    }
    const orNoun = pos.includes(NOUN);
    const head = nounAfter(index, !orNoun) ?? subjectBefore(index);
    // red 처럼 이름씨이기도 한 말은 꾸미는 자리에서만 꾸밈말이다(makes a red 는 물건)
    if (head === undefined && orNoun) return;
    const before =
      head === undefined &&
      !pos.includes(ADVERB) &&
      index > sentenceStart(index) &&
      isNoun(index - 1)
        ? lex.lemma(at(index - 1))
        : undefined;
    out.push({ index, word, head: head ?? before });
  });
  return out;
}

/** 이야기를 토막(앞 문장을 대명사로 잇는 문장은 앞 토막에 붙인다)으로 나눈 문장 낱말들. */
function storyBlocksOf(
  storyEn: string,
  homophones: MeaningInput["homophones"],
): string[][][] {
  const blocks: string[][][] = [];
  for (const sentence of storyEn.split(/[.!?]+(?:\s+|$)/)) {
    const tokens = normalizeForMatch(sentence, homophones);
    if (tokens.length === 0) continue;
    const last = blocks.at(-1);
    if (last && LINKING_PRONOUNS.includes(tokens[0] ?? "")) last.push(tokens);
    else blocks.push([tokens]);
  }
  return blocks;
}

/** 지난 일을 말하는 글인가(was · were · did 나 -s · -ing 가 아닌 동사 활용형). */
function isPast(tokens: readonly string[], lex: Lexicon): boolean {
  return tokens.some(
    (t) =>
      PAST_WORDS.includes(t) ||
      (lex.pos(t).includes(VERB) &&
        lex.lemma(t) !== t &&
        !/(?:s|ing)$/.test(t)),
  );
}

/** 답의 낱말 자리 가운데 질문 · 바른 답 · 이야기와 어긋나지 않는 꾸밈말 · 때 자리. */
function harmlessIndexes(
  input: MeaningInput,
  tokens: readonly string[],
  lex: Lexicon,
): Set<number> {
  const model = normalizeForMatch(input.modelAnswer, input.homophones);
  const question = normalizeForMatch(input.question, input.homophones);
  const blocks = storyBlocksOf(input.storyEn ?? "", input.homophones);
  const core = unique(model.filter((t) => isCore(t, lex)).map(lex.lemma));
  const overlap = (sentence: readonly string[]) => {
    const lemmas = sentence.map(lex.lemma);
    return core.filter((w) => lemmas.includes(w)).length;
  };
  const best = Math.max(0, ...blocks.flat().map(overlap));
  // 답이 나온 문장(바른 답의 핵심 낱말이 가장 많은 문장)과, 그 문장이 든 토막
  const factSentences = blocks.flat().filter((s) => overlap(s) === best);
  const factBlocks = blocks.filter((b) => b.some((s) => overlap(s) === best));
  const join = (block: readonly (readonly string[])[]) =>
    block.flatMap((s) => [...s, SENTENCE_BREAK]);
  const told = (texts: readonly (readonly string[])[]) =>
    texts
      .flatMap((t) => modifiersOf(t, lex))
      .filter((m) => !NEUTRAL_ADVERBS.includes(m.word));
  const facts = told([question, model, ...factSentences]);
  const sameBlock = told(factBlocks.map(join));
  const story = told(blocks.map(join));
  const own = modifiersOf(tokens, lex);
  const wordsOn = (list: readonly Modifier[], head: string | undefined) =>
    list.filter((m) => m.head === head).map((m) => m.word);

  const out = new Set<number>();
  for (const { index, word, head } of own) {
    if (DENYING_ADVERBS.includes(word)) continue;
    if (NEUTRAL_ADVERBS.includes(word)) {
      out.add(index);
      continue;
    }
    const onFact = wordsOn(facts, head);
    if ([...onFact, ...wordsOn(sameBlock, head)].includes(word)) {
      out.add(index);
      continue;
    }
    // 이야기의 다른 사람 · 물건에 붙은 꾸밈말을 옮겨 왔다
    if (story.some((m) => m.word === word)) continue;
    // 이야기의 꾸밈말을 빼고 다른 것으로 바꿨다
    const described =
      onFact.length > 0 || head === undefined ? onFact : wordsOn(story, head);
    const mine = wordsOn(own, head);
    if (described.every((w) => mine.includes(w))) out.add(index);
  }

  const timesIn = (list: readonly (readonly string[])[]) =>
    list.flat().filter((t) => TIME_WORDS.includes(t));
  const factTimes = timesIn([question, model, ...factBlocks.flat()]);
  const storyTimes = timesIn(blocks.flat());
  // 지난 일 꼴은 동음이의어로 바뀌기 전 글에서 본다(ate → eight)
  const past = [input.question, input.modelAnswer].some((text) =>
    isPast(normalizeForMatch(text, []), lex),
  );
  tokens.forEach((t, index) => {
    // too 는 동음이의어 묶음에서 two 로 바뀐다. 답 끝의 too 는 '~도'다
    if (index === tokens.length - 1 && /\btoo[.!?\s]*$/i.test(input.answer))
      out.add(index);
    if (!TIME_WORDS.includes(t)) return;
    const free =
      factTimes.length === 0 &&
      !storyTimes.includes(t) &&
      (t === TODAY || (NOW_WORDS.includes(t) && !past));
    if (factTimes.includes(t) || free) out.add(index);
  });
  return out;
}

/** 답의 낱말에서 머뭇거리는 소리를 뺀다. */
function withoutHesitations(tokens: readonly string[]): string[] {
  const kept = tokens.filter((t) => !HESITATIONS.includes(t));
  return kept[0] === LEADING_HESITATION ? kept.slice(1) : kept;
}

/**
 * 답 하나의 의미 검사(설계 8). 머뭇거리는 소리를 뺀 답에서 넷을 차례로 보고 처음 어긋난 것을 낸다. 그 소리뿐인 답은 key 다.
 * (가) direction: 처음 나오는 yes · no 가 바른 답의 방향과 같다(없어도 된다).
 * (나) key: 바른 답의 핵심 낱말이 모두 있다. 예 질문은 do 로 받거나 무엇을 it · them 으로 받아도 된다.
 * (다) negated: not 의 범위에 바로잡은 정보가 없고, 예 질문에는 not 이 없다. 예 · 아니요가 아닌 질문은 부정(not · never)이 바른 답과
 *     어긋나지 않는다(negationMismatch).
 * (라) wrong_info: 틀린 정보 낱말은 not 의 범위 안에서만 나온다.
 */
export function checkMeaning(input: MeaningInput): MeaningVerdict {
  const lex = lexiconOf(input.words);
  const frame = meaningFrame(input);
  const spoken = normalizeForMatch(input.answer, input.homophones);
  const tokens = withoutHesitations(spoken);
  if (tokens.length === 0 && spoken.length > 0) return "key";
  const lemmas = tokens.map(lex.lemma);
  const direction = directionOf(tokens);
  if (
    direction !== undefined &&
    frame.direction !== undefined &&
    direction !== frame.direction
  )
    return "direction";
  const has = (w: string) => lemmas.includes(w);
  const allCore = frame.answerCore.every(has);
  if (!allCore) {
    const yesQuestion = frame.direction === "yes";
    const verbs = frame.answerCore.filter((w) => lex.pos(w).includes(VERB));
    const byDo = lemmas.some((w) => DO_WORDS.includes(w));
    const byPronoun =
      verbs.every(has) && tokens.some((t) => OBJECT_PRONOUNS.includes(t));
    if (!(yesQuestion && (byDo || byPronoun))) return "key";
  }
  const model = normalizeForMatch(input.modelAnswer, input.homophones);
  const question = normalizeForMatch(input.question, input.homophones);
  const yesNo = isYesNoQuestion(question, frame);
  const scopes = yesNo
    ? negatedScopes(tokens, lex)
    : negatedScopes(tokens, lex, {
        breaks: clauseBreaksOf(input.answer, input.homophones),
      });
  const negated = new Set(scopes.flat());
  if (frame.direction === "yes" && tokens.includes(NOT)) return "negated";
  if (
    yesNo
      ? lemmas.some((w, i) => negated.has(i) && frame.corrected.includes(w))
      : negationMismatch(model, tokens, scopes, lex)
  )
    return "negated";
  if (lemmas.some((w, i) => !negated.has(i) && frame.wrong.includes(w)))
    return "wrong_info";
  // (마) 덧붙인 정보: 답의 핵심 낱말 가운데 질문 · 바른 답 어디에도 없는 낱말이 not 범위 밖에 있으면 틀린 정보다
  // (이름은 질문에 있으므로 통과, C187 · C182 (1) 범위 안 보완). 어긋나지 않는 꾸밈말은 틀린 정보가 아니다.
  const seen = new Set([...question, ...model].map(lex.lemma));
  const extra = tokens.flatMap((t, i) =>
    !negated.has(i) && isCore(t, lex) && !seen.has(lex.lemma(t)) ? [i] : [],
  );
  if (extra.length === 0) return "ok";
  const harmless = harmlessIndexes(input, tokens, lex);
  return extra.every((i) => harmless.has(i)) ? "ok" : "wrong_info";
}

/** 표에서 찾을 낱말: 동음이의어로 바꾼 꼴과 적힌 꼴(ate 는 eight 로 바뀌지만 eat 행도 있어야 지난 일임을 안다). */
export function lookupTokensOf(
  text: string,
  homophones: readonly (readonly string[])[],
): string[] {
  return [
    ...normalizeForMatch(text, homophones),
    ...normalizeForMatch(text, []),
  ];
}

/**
 * 판정에 실을 낱말 품사 표(plan 정한 것 7): 수업 글(질문 · 바른 답 · 허용 답 · 이야기 …)에 나온 낱말의 어휘 목록 행과,
 * 어휘 목록의 function · pronoun 행 전부, 아이가 덧붙일 수 있는 꾸밈말 · 때 행 전부. 아이 답의 대명사 · 기능어(she · we · not · and …)가 표에 없어 not 범위가 닫히지 않는 일이
 * 없게 한다. 그래서 이 표의 판정은 전체 어휘 목록의 판정과 같다(아이 답의 낯선 내용 낱말은 두 쪽 모두 핵심 낱말이다).
 */
export function meaningWordsFor(
  lessonTexts: readonly string[],
  vocab: readonly MeaningWord[],
  homophones: readonly (readonly string[])[] = [],
): MeaningWord[] {
  const tokens = new Set(
    lessonTexts.flatMap((text) => lookupTokensOf(text, homophones)),
  );
  return vocab.filter(
    (w) =>
      w.pos.includes(FUNCTION) ||
      w.pos.includes(PRONOUN) ||
      isModifierPos(w.pos) ||
      TIME_WORDS.includes(w.word.toLowerCase()) ||
      [w.word, ...w.forms].some((f) => tokens.has(f.toLowerCase())),
  );
}
