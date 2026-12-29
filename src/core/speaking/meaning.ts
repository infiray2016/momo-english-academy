// 말하기 질문 답의 의미 검사(델타 spec 2026-10-29 가르치고 배우는 수업 설계 8 '의미 검사', C182 (1)).
// 문자열 일치율만으로 뜻이 맞다고 보지 않으려고, 방향 · 핵심 정보 · 부정 · 틀린 정보 넷을 먼저 본다.
// 정규화는 6.2 일치율과 같은 것(normalizeForMatch: 소문자 · 축약 펼침 · 문장 부호 빼기)을 쓴다. 수업 글은 적힌 철자 그대로 보고, 답은
// 동음이의어 묶음으로 수업 글의 철자에 되돌려(heardTokensOf) 견준다. 묶음의 첫 낱말로 바꾼 뒤에 품사를 보면 to 가 two(수)로 세어진다.
// 어휘 목록의 기본형과 forms 는 같은 낱말로 본다. 핵심 낱말은 품사에 function · pronoun 이 없는 낱말(어휘 목록에 없는 이름도 핵심)이다.
// 검증기(시드의 바른 답 · 허용 답)와 판정(아이 답, 묶음 다)이 같이 쓴다. DB · 브라우저 없는 순수 함수다.
// 머뭇거리는 소리는 검사 전에 빼고, 덧붙인 꾸밈말은 질문 · 바른 답 · 이야기와 어긋날 때만 틀린 정보로 본다(아래 '덧붙인 꾸밈말').
// 1~3단계는 처음 규칙(3단계 단원 1~4 의 Do 질문 꼴에 맞춘 것 — checkMeaningLow)으로만 판정하고, 위의 되돌리기 · 머뭇거림 · 꾸밈말 규칙은
// 4단계부터 걸린다(13절 C285: 1~3단계의 판정 결과를 바꾸지 않는다). 부르는 쪽이 meaningRulesOf(단계)로 골라 rules 로 넘긴다.
import { BANDS, bandOf } from "@/core/level-band";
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

/** 쓰는 규칙 묶음: low = 1~3단계의 처음 규칙, full = 그 위 단계의 규칙. */
export type MeaningRules = "low" | "full";

/** 그 단계의 규칙 묶음. */
export const meaningRulesOf = (level: number): MeaningRules =>
  bandOf(level) === BANDS[0] ? "low" : "full";

export type MeaningInput = {
  /** 규칙 묶음(meaningRulesOf). */
  rules: MeaningRules;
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
const NUMBER = "number";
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
/** 묶음의 첫 낱말이 there 라 예 · 아니요 질문에서 not 의 범위를 닫지 않던 소유 낱말(지금 판정 그대로). */
const THEIR = "their";
/** 둘 가운데 고르는 질문의 낱말(milk or juice). */
const OR = "or";
/** 이름씨 앞에 서는 낱말. 바로 뒤 낱말은 하는 일 말이 아니다(the dance teacher). */
const DETERMINERS = ["a", "an", "the", "this", "that", ...POSSESSIVES];
/** 자리 · 방향을 나타내는 기능어. to · for 를 이것으로 바꾼 답(runs from the bank)은 빠뜨린 답이 아니다. */
const PREPOSITIONS = [
  "about",
  "above",
  "across",
  "after",
  "against",
  "along",
  "among",
  "around",
  "at",
  "before",
  "behind",
  "below",
  "beneath",
  "beside",
  "between",
  "beyond",
  "by",
  "down",
  "during",
  "except",
  "for",
  "from",
  "in",
  "inside",
  "into",
  "near",
  "next",
  "of",
  "off",
  "on",
  "out",
  "outside",
  "over",
  "since",
  "through",
  "till",
  "to",
  "toward",
  "under",
  "until",
  "up",
  "upon",
  "with",
  "within",
  "without",
];
/** 음성 인식이 서로 자주 헷갈려 적는 자리 말. 이 셋끼리 바꾼 답은 받는다(잠정, 자리 말을 배우는 단원을 만들 때 다시 본다). */
const CONFUSED_PREPOSITIONS = ["at", "on", "in"];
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

/** 적힌 철자 그대로의 낱말(동음이의어로 바꾸지 않는다). */
function spelled(text: string): string[] {
  return normalizeForMatch(text, []);
}

/**
 * 답의 낱말을 수업 글의 철자로 되돌린 것. 음성 인식은 소리가 같은 다른 낱말을 적을 수 있다(write → right). 낱말마다 차례로 본다.
 * (1) yes · no 와, 질문 · 바른 답에 같은 낱말(활용형 포함)이 있는 것은 적힌 그대로. (2) 질문 · 바른 답에 같은 묶음의 낱말이 있으면 그
 * 낱말. 다만 뒤에 여럿 꼴 이름씨가 이어지는 수는 센 말이라 to · for 로 보지 않는다(the two gardens). (3) 같은 묶음의 이름씨가 하나 ·
 * 여럿만 다르게 있으면 그 이름씨(flour → flower, 바른 답은 flowers). (4) 이야기의 꾸밈말은 적힌 그대로. (5) 나머지는 묶음의 첫 낱말이다
 * (수업 글에 없는 to 는 two 일 수 있어 덧붙인 정보로 남는다).
 */
function heardTokensOf(
  input: MeaningInput,
  answer: string,
  lex: Lexicon,
): string[] {
  const { homophones } = input;
  const raw = spelled(answer);
  const heads = normalizeForMatch(answer, homophones);
  const texts = [input.modelAnswer, input.question];
  const told = texts.flatMap(spelled);
  const toldHeads = texts.flatMap((t) => normalizeForMatch(t, homophones));
  const toldLemmas = new Set(told.map(lex.lemma));
  const storyLemmas = new Set(spelled(input.storyEn ?? "").map(lex.lemma));
  const saidLemmas = new Set(raw.map(lex.lemma));
  const isPlural = (t: string) =>
    lex.pos(t).includes(NOUN) && lex.lemma(t) !== t;
  const countsNext = (i: number) => {
    if (!lex.pos(raw[i] ?? "").includes(NUMBER)) return false;
    let j = i + 1;
    while (isModifierPos(lex.ownPos(raw[j] ?? ""))) j++;
    const next = raw[j] ?? "";
    return isPlural(next) && !told.includes(next);
  };
  return raw.map((t, i) => {
    const head = heads[i] ?? t;
    if (t === YES || t === NO || toldLemmas.has(lex.lemma(t))) return t;
    const same = told[toldHeads.indexOf(head)];
    if (same !== undefined)
      return !isCore(same, lex) && countsNext(i) ? head : same;
    const group = homophones.find((g) => g.some((w) => w.toLowerCase() === t));
    const noun = group
      ?.map((w) => w.toLowerCase())
      .find((w) => {
        const lemma = lex.lemma(w);
        return (
          lex.pos(w).includes(NOUN) &&
          toldLemmas.has(lemma) &&
          !saidLemmas.has(lemma)
        );
      });
    if (noun !== undefined) return noun;
    if (isModifierPos(lex.ownPos(t)) && storyLemmas.has(lex.lemma(t))) return t;
    return head;
  });
}

/**
 * 소리가 같은 두 말이 바른 답에 함께 있을 때(two bags to the bank) 하나로만 적힌 답(to bags to the bank)에서 남는 하나를 빠진 말로 되돌린다.
 * 바른 답에 있는데 답에 없는 핵심 낱말마다(자리 말은 빠뜨려도 되므로 보지 않는다), 바른 답보다 많이 나온 같은 묶음의 낱말 가운데 앞뒤 핵심
 * 낱말(꾸밈말은 건너뛴다)이 바른 답과 같은 것을 바꾼다. 앞뒤가 다르면 되풀이한 말(bags to to the bank)이라 그대로 둔다. 예 · 아니요 질문의
 * yes · no 는 방향이라 건드리지 않는다.
 */
function restoreTwins(
  input: MeaningInput,
  tokens: readonly string[],
  lex: Lexicon,
): string[] {
  const model = spelled(input.modelAnswer);
  const yesNo = isYesNoQuestion(spelled(input.question), directionOf(model));
  const count = (list: readonly string[], w: string) =>
    list.filter((t) => lex.lemma(t) === lex.lemma(w)).length;
  const isAnchor = (t: string) =>
    isCore(t, lex) && !isModifierPos(lex.ownPos(t));
  const around = (list: readonly string[], i: number) => {
    const before = list.slice(0, i).findLast(isAnchor);
    const after = list.slice(i + 1).find(isAnchor);
    return [before, after].map((t) => t && lex.lemma(t)).join(" ");
  };
  const out = [...tokens];
  model.forEach((want, at) => {
    if (!isCore(want, lex) || count(out, want) > 0) return;
    const group = input.homophones
      .find((g) => g.some((w) => w.toLowerCase() === want))
      ?.map((w) => w.toLowerCase());
    if (!group) return;
    const i = out.findIndex(
      (t, j) =>
        group.includes(t) &&
        !(yesNo && [want, t].some((w) => w === YES || w === NO)) &&
        count(out, t) > count(model, t) &&
        around(out, j) === around(model, at),
    );
    if (i >= 0) out[i] = want;
  });
  return out;
}

/** 자리 말 하나와 그 자리의 말(뒤의 첫 핵심 낱말이나 대명사, 꾸밈말은 건너뛴다). 없으면 object 가 undefined. */
type Placed = {
  index: number;
  preposition: string;
  /** 바로 앞에 이어진 자리 말까지(up at seven 의 up · at). */
  run: readonly string[];
  object: string | undefined;
};

/** 글의 자리 말들. 바로 뒤에 자리 말이 또 오면 뒤엣것이 그 자리를 말한다(down in the chair · next to the desk). */
function placedOf(tokens: readonly string[], lex: Lexicon): Placed[] {
  return tokens.flatMap((preposition, index) => {
    if (
      !PREPOSITIONS.includes(preposition) ||
      PREPOSITIONS.includes(tokens[index + 1] ?? "")
    )
      return [];
    const object = tokens
      .slice(index + 1)
      .find((t) =>
        lex.pos(t).includes(PRONOUN)
          ? !POSSESSIVES.includes(t)
          : isCore(t, lex) && !isModifierPos(lex.ownPos(t)),
      );
    let from = index;
    while (PREPOSITIONS.includes(tokens[from - 1] ?? "")) from--;
    const run = tokens.slice(from, index + 1);
    return [{ index, preposition, run, object: object && lex.lemma(object) }];
  });
}

/**
 * 바른 답의 자리 말을 뜻이 다른 자리 말로 바꿨는가. 그냥 빠뜨린 답은 뜻이 맞다. raw 는 적힌 철자, tokens 는 수업 글의 철자로 되돌린 답이다.
 * (1) 같은 말 앞의 자리 말이 다르다(on the desk → under the desk). at · on · in 끼리와, 이어진 자리 말의 하나만 말한 것(gets up at seven →
 * gets up seven)은 받는다. 같은 말 앞에서 바른 자리 말도 말했으면(under the desk no on the desk) 고쳐 말한 것이다. at · on · in 끼리는 그 말
 * 앞에서 마지막으로 말한 자리 말일 때만 받는다(in the desk no under the desk 는 다시). 부정 안의 자리 말(not
 * under the desk)은 보지 않는다. (2) 묶음의 첫 낱말이 내용 낱말인 자리 말(to → two, for → four)을 빠뜨린 답에, 질문 · 바른 답에 없는 자리
 * 말이 있다(goes out the garden).
 */
function swapsPreposition(
  input: MeaningInput,
  raw: readonly string[],
  tokens: readonly string[],
  negated: ReadonlySet<number>,
  lex: Lexicon,
): boolean {
  const model = spelled(input.modelAnswer);
  const told = new Set([...model, ...spelled(input.question)]);
  // 수업 글의 낱말로 되돌린 자리는 그 낱말로, 나머지는 적힌 철자로 본다(by 가 묶음의 첫 낱말 buy 로 바뀌지 않게)
  const said = tokens.map((t, i) => (told.has(t) ? t : (raw[i] ?? t)));
  const wanted = placedOf(model, lex);
  const placed = placedOf(said, lex).filter(({ index }) => !negated.has(index));
  const fits = (want: Placed, mine: Placed) =>
    want.run.includes(mine.preposition) || mine.run.includes(want.preposition);
  const confused = (want: Placed, mine: Placed) =>
    [want.preposition, mine.preposition].every((p) =>
      CONFUSED_PREPOSITIONS.includes(p),
    );
  const swapped = placed.some(({ object }) => {
    if (object === undefined) return false;
    const right = wanted.filter((w) => w.object === object);
    const mine = placed.filter((m) => m.object === object);
    // at · on · in 끼리는 같은 말 앞에서 마지막으로 말한 자리 말일 때만 받는다(in the desk no under the desk 는 틀리게 고쳐 말한 답이다)
    const fitsAny = mine.some((m, i) =>
      right.some(
        (w) => fits(w, m) || (i === mine.length - 1 && confused(w, m)),
      ),
    );
    return right.length > 0 && !fitsAny;
  });
  if (swapped) return true;
  const heads = normalizeForMatch(input.modelAnswer, input.homophones);
  const dropped = model.some(
    (t, i) =>
      PREPOSITIONS.includes(t) &&
      isCore(heads[i] ?? t, lex) &&
      !tokens.includes(t),
  );
  return dropped && said.some((t) => PREPOSITIONS.includes(t) && !told.has(t));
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
    (lex.pos(t).includes(PRONOUN) &&
      t !== THEIR &&
      !(open && POSSESSIVES.includes(t)));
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
  direction: MeaningFrame["direction"],
): boolean {
  return direction !== undefined || YES_NO_OPENERS.includes(question[0] ?? "");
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
  if (input.rules === "low") return meaningFrameLow(input);
  const lex = lexiconOf(input.words);
  const model = spelled(input.modelAnswer);
  const question = spelled(input.question);
  const direction = directionOf(model);
  const answerCore = answerCoreOf(model, lex);
  const questionCore = questionCoreOf(question, lex);
  // 예 · 아니요도 고르기(milk or juice)도 아닌 질문이 말한 것은 사실이라 틀린 정보가 아니다(What is the singer doing? 의 singer)
  const mayBeFalse =
    isYesNoQuestion(question, direction) || question.includes(OR);
  return {
    direction,
    answerCore,
    corrected: answerCore.filter((w) => !questionCore.includes(w)),
    wrong: mayBeFalse
      ? questionCore.filter((w) => !answerCore.includes(w))
      : [],
  };
}

/**
 * 예 · 아니요가 아닌 질문이 이름 부른 누가 가운데 바른 답이 대명사로 받은 낱말. be · do 뒤부터 하는 일 말이나 자리 말 앞까지다. 질문에
 * 하는 일 말이 따로 없을 때만(What is the singer doing? · Where is my bag?) 있다. 있으면(What is the singer flying?) 누가는 질문의 핵심
 * 낱말이 아니다(questionCoreOf).
 */
function askedSubjectOf(
  question: readonly string[],
  answerCore: readonly string[],
  lex: Lexicon,
): string[] {
  const questionCore = questionCoreOf(question, lex);
  const opener = question.findIndex(
    (t) => DO_WORDS.includes(t) || BE_WORDS.includes(t),
  );
  if (opener < 0) return [];
  const after = question.slice(opener + 1);
  const end = after.findIndex(
    (t, i) =>
      PREPOSITIONS.includes(t) ||
      (lex.pos(t).includes(VERB) && !DETERMINERS.includes(after[i - 1] ?? "")),
  );
  return unique(
    after
      .slice(0, end < 0 ? undefined : end)
      .filter((t) => isCore(t, lex))
      .map(lex.lemma),
  ).filter((w) => questionCore.includes(w) && !answerCore.includes(w));
}

/**
 * 질문의 누가를 답의 누가 자리가 아닌 곳에서 말했는가: 그 토막에서 바른 답의 핵심 낱말이 먼저 나온다(The desk is on the bag, 바른 답은 It
 * is on the desk).
 */
function misplacesSubject(
  lemmas: readonly string[],
  subject: readonly string[],
  answerCore: readonly string[],
  breaks: ReadonlySet<number>,
): boolean {
  let answered = false;
  return lemmas.some((w, i) => {
    if (breaks.has(i)) answered = false;
    if (answerCore.includes(w)) answered = true;
    return answered && subject.includes(w);
  });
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
function storyBlocksOf(storyEn: string): string[][][] {
  const blocks: string[][][] = [];
  for (const sentence of storyEn.split(/[.!?]+(?:\s+|$)/)) {
    const tokens = spelled(sentence);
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
  const model = spelled(input.modelAnswer);
  const question = spelled(input.question);
  const blocks = storyBlocksOf(input.storyEn ?? "");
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
  const past = [question, model].some((text) => isPast(text, lex));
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

/** 답의 낱말 가운데 머뭇거리는 소리가 아닌 것의 자리. */
function meantIndexes(tokens: readonly string[]): number[] {
  const kept = tokens.flatMap((t, i) => (HESITATIONS.includes(t) ? [] : [i]));
  return tokens[kept[0] ?? 0] === LEADING_HESITATION ? kept.slice(1) : kept;
}

/** 답의 낱말에서 머뭇거리는 소리를 뺀다. */
function withoutHesitations(tokens: readonly string[]): string[] {
  return meantIndexes(tokens).map((i) => tokens[i] ?? "");
}

/**
 * 답 하나의 의미 검사(설계 8). 머뭇거리는 소리를 뺀 답에서 넷을 차례로 보고 처음 어긋난 것을 낸다. 그 소리뿐인 답은 key 다.
 * (가) direction: 처음 나오는 yes · no 가 바른 답의 방향과 같다(없어도 된다).
 * (나) key: 바른 답의 핵심 낱말이 모두 있다. 예 질문은 do 로 받거나 무엇을 it · them 으로 받아도 된다. 자리 말은 빠뜨려도 되지만
 *     뜻이 다른 자리 말로 바꾸면 안 된다(swapsPreposition).
 * (다) negated: not 의 범위에 바로잡은 정보가 없고, 예 질문에는 not 이 없다. 예 · 아니요가 아닌 질문은 부정(not · never)이 바른 답과
 *     어긋나지 않는다(negationMismatch).
 * (라) wrong_info: 틀린 정보 낱말은 not 의 범위 안에서만 나온다. 예 · 아니요가 아닌 질문의 누가는 누가 자리에서만 나온다(misplacesSubject).
 * 1~3단계(rules low)는 이 네 가지를 처음 규칙으로 본다(checkMeaningLow).
 */
export function checkMeaning(input: MeaningInput): MeaningVerdict {
  if (input.rules === "low") return checkMeaningLow(input);
  const lex = lexiconOf(input.words);
  const frame = meaningFrame(input);
  const spoken = heardTokensOf(input, input.answer, lex);
  const meant = meantIndexes(spoken);
  const tokens = restoreTwins(
    input,
    meant.map((i) => spoken[i] ?? ""),
    lex,
  );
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
  const model = spelled(input.modelAnswer);
  const question = spelled(input.question);
  const yesNo = isYesNoQuestion(question, frame.direction);
  const breaks = clauseBreaksOf(input.answer, input.homophones);
  const scopes = yesNo
    ? negatedScopes(tokens, lex)
    : negatedScopes(tokens, lex, { breaks });
  const negated = new Set(scopes.flat());
  const written = spelled(input.answer);
  const raw = meant.map((i) => written[i] ?? "");
  if (swapsPreposition(input, raw, tokens, negated, lex)) return "key";
  if (frame.direction === "yes" && tokens.includes(NOT)) return "negated";
  if (
    yesNo
      ? lemmas.some((w, i) => negated.has(i) && frame.corrected.includes(w))
      : negationMismatch(model, tokens, scopes, lex)
  )
    return "negated";
  if (lemmas.some((w, i) => !negated.has(i) && frame.wrong.includes(w)))
    return "wrong_info";
  if (
    !yesNo &&
    misplacesSubject(
      lemmas,
      askedSubjectOf(question, frame.answerCore, lex),
      frame.answerCore,
      breaks,
    )
  )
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

// ── 1~3단계의 처음 규칙(커밋 133985f) ──
// 질문 · 바른 답 · 답을 모두 동음이의어 묶음의 첫 낱말로 바꿔 견주고, 덧붙인 내용 낱말은 모두 틀린 정보로 본다. 이야기는 보지 않는다.
// 결과는 tests/unit/speaking-meaning-low.test.ts 가 고정한다. 위 단계의 규칙을 고쳐도 이 절은 고치지 않는다(13절 C285).
// 낱말표(lexiconOf) · 방향 · 핵심 낱말을 고르는 함수와 상수는 위 단계와 함께 쓰는 함수이며, 이 함수들을 고칠 때는 같음 견주기를 다시 돌린다.

/** not 의 범위 안 낱말 자리(not 뒤에서 다음 and · but · 대명사 앞까지). */
function negatedIndexesLow(
  tokens: readonly string[],
  lex: Lexicon,
): Set<number> {
  const out = new Set<number>();
  tokens.forEach((t, i) => {
    if (t !== NOT) return;
    for (let j = i + 1; j < tokens.length; j++) {
      const next = tokens[j] ?? "";
      if (SCOPE_CLOSERS.includes(next) || lex.pos(next).includes(PRONOUN))
        break;
      out.add(j);
    }
  });
  return out;
}

function meaningFrameLow(input: Omit<MeaningInput, "answer">): MeaningFrame {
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

function checkMeaningLow(input: MeaningInput): MeaningVerdict {
  const lex = lexiconOf(input.words);
  const frame = meaningFrameLow(input);
  const tokens = normalizeForMatch(input.answer, input.homophones);
  const lemmas = tokens.map(lex.lemma);
  const direction = directionOf(tokens);
  if (
    direction !== undefined &&
    frame.direction !== undefined &&
    direction !== frame.direction
  )
    return "direction";
  const has = (w: string) => lemmas.includes(w);
  if (!frame.answerCore.every(has)) {
    const yesQuestion = frame.direction === "yes";
    const verbs = frame.answerCore.filter((w) => lex.pos(w).includes(VERB));
    const byDo = lemmas.some((w) => DO_WORDS.includes(w));
    const byPronoun =
      verbs.every(has) && tokens.some((t) => OBJECT_PRONOUNS.includes(t));
    if (!(yesQuestion && (byDo || byPronoun))) return "key";
  }
  const negated = negatedIndexesLow(tokens, lex);
  if (frame.direction === "yes" && tokens.includes(NOT)) return "negated";
  if (lemmas.some((w, i) => negated.has(i) && frame.corrected.includes(w)))
    return "negated";
  if (lemmas.some((w, i) => !negated.has(i) && frame.wrong.includes(w)))
    return "wrong_info";
  // 덧붙인 정보(이름은 질문에 있으므로 통과, C187 · C182 (1) 범위 안 보완)
  const seen = new Set(
    [
      ...normalizeForMatch(input.question, input.homophones),
      ...normalizeForMatch(input.modelAnswer, input.homophones),
    ].map(lex.lemma),
  );
  const extra = lemmas.some(
    (w, i) => !negated.has(i) && isCore(tokens[i] ?? w, lex) && !seen.has(w),
  );
  return extra ? "wrong_info" : "ok";
}

/** 표에서 찾을 낱말: 동음이의어로 바꾼 꼴(답에서 되돌리지 못한 낱말의 꼴)과 적힌 꼴(판정이 보는 꼴). */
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
