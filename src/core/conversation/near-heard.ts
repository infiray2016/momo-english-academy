// 회화 이야기 방식의 소리 가까운 되받음 판단(intent 2026-12-14-회화-선생님-말-수준과-잘못-들린-말 spec 판 1 설계 '알림 조건' 1 ~ 6 · FR-4, 13절 C261).
// 아이 말이 짧고, 바로 앞 선생님 말에 없는 새 낱말이 그 선생님 말의 한 낱말과 소리가 가까우면(12-06 수업: 선생님 'Funny, not scary?' 뒤 'Bunny'),
// 그 낱말과 선생님 낱말 · 선생님 낱말로 바꾼 들린 글을 돌려준다. 알림 판단(chat-turn-plan chatTurnInputOf)이 지금 판단 뒤에 이 결과로 인식기 알림
// 줄의 둘째 꼴을 붙인다. 묻기를 시키지 않는 정보이고 호출 · 지연을 늘리지 않는다(대화 기록에 이미 있는 글만 씀). 순수 모듈이다(DB · 시각 · SDK 없음).
import {
  homophoneHeadOf,
  isChildFillerWord,
} from "@/core/conversation/child-kind";
import { normalizeSpoken } from "@/core/conversation/spoken";

// ── 소리 비교 규칙의 기술 값(spec 설계 '규칙 수치의 성격' · 컨트롤러 판정 미결 3 — 설정값이 아니라 코드 상수) ──

/** 후보 낱말(아이 말의 새 낱말)의 가장 짧은 글자 수. */
const HEARD_WORD_MIN = 3;
/** 짝 낱말(바로 앞 선생님 말의 낱말)의 가장 짧은 글자 수. */
const TARGET_WORD_MIN = 2;
/** 규칙 (가): 앞 자음을 뗀 나머지가 이 글자 수 이상이면 앞 자음 꼴과 상관없이 본다. */
const RHYME_LONG = 3;
/** 규칙 (가): 나머지가 이 글자 수이면 두 낱말의 앞 자음이 ONSET_SINGLE 글자씩일 때만 본다(red · bed 는 서고 tree · see 는 서지 않음, 고침 1 F5). */
const RHYME_SHORT = 2;
/** 규칙 (가)의 짧은 나머지에서 앞 자음 글자 수. */
const ONSET_SINGLE = 1;
/** 규칙 (나): 편집 거리로 견줄 두 낱말의 가장 짧은 글자 수. */
const EDIT_WORD_MIN = 3;
/** 규칙 (나): 소리 가까움으로 보는 편집 거리. */
const EDIT_DISTANCE = 1;
/** 규칙 (다): 짧은 쪽으로 시작하는 긴 쪽에 남는 글자 수의 상한(남는 글자에 모음 글자 · y 가 없어야 한다 — 고침 1 F3 · 고침 2 H3). */
const VOICED_TAIL_MAX = 2;
/** 같은 낱말 견주기에서 뗀 뒤 남는 줄기의 가장 짧은 글자 수(goes → go). */
const STEM_MIN = 2;

/** 같은 낱말로 보는 끝(소문자 · 끝 s · es · ed · ing 를 뗀 꼴, spec 설계 '알림 조건' 2). */
const ENDINGS = ["ing", "es", "ed", "s"] as const;

/**
 * 기능어(spec 설계 2 · 3 '기능어 · 맞장구 말이 아니고') 가운데 isChildFillerWord 표에 없는 흔한 낱말: be 동사 · 조동사의 다른 꼴 · 대명사 · 이음말.
 * 'Yes I did' 의 did 가 선생님 말의 kid 와, 'It was …' 의 was 가 다른 낱말과 소리로 짝지어 알림이 서지 않게 한다. 영어 낱말 목록이라 코드 상수다.
 */
const NEAR_FUNCTION_WORDS: ReadonlySet<string> = new Set([
  "was",
  "were",
  "been",
  "did",
  "has",
  "had",
  "have",
  "will",
  "not",
  "but",
  "how",
  "who",
  "why",
  "when",
  "its",
  "his",
  "her",
  "him",
  "them",
  "from",
  "into",
  "just",
  "very",
  "than",
  "then",
]);

/**
 * 선생님의 반응 말(코드 검토 rev-a I-1 · 고침 1 F1): 후보 낱말도 짝 낱말도 아니다. 12-06 선생님 20차례 가운데 6차례에 들고('Yay, we're the same!'),
 * 아이의 맞는 답과 운이 맞기 쉽다('Play' · 'Stay' → yay, 'Rice' → nice). isChildFillerWord 표(oh · wow · okay …)에 없는 것을 더한다. 영어 낱말 목록이라
 * 코드 상수다.
 */
const REACTION_WORDS: ReadonlySet<string> = new Set([
  "yay",
  "hooray",
  "ooh",
  "oh",
  "ah",
  "aha",
  "haha",
  "hmm",
  "aww",
  "wow",
  "whoa",
  "yum",
  "oops",
  "nice",
  "cool",
  "great",
  "good",
  "okay",
  "ok",
]);

/** 짝 낱말에서만 빼는 낱말(고침 1 F6): like 는 선생님 물음에 늘 들어('Do you like cake?') 짝이 둘이 되어 알림이 서지 않게 만든다. */
const NOT_TARGET_WORDS: ReadonlySet<string> = new Set(["like"]);

/** 물음말(고침 1 F2): 이 낱말로 여는 선생님 물음 문장의 낱말은 짝 낱말이 아니다(그 문장에 or 가 있으면 고르기 물음이라 짝이다). */
const QUESTION_WORDS: ReadonlySet<string> = new Set([
  "what",
  "where",
  "who",
  "whose",
  "when",
  "why",
  "how",
  "which",
]);

/** 고르기 물음의 표지(고침 1 F2). */
const CHOICE_WORD = "or";

/**
 * 물음말로 여는지 볼 때 반응 말과 함께 건너뛰는 이음말(고침 2 H2 · 재검토 rev-a-2 I-3): 'So what did you make?' · 'Tell me, what did you make?'.
 * 한 낱말 이음말과 두 낱말 이음말(tell me)이다. 영어 낱말 목록이라 코드 상수다.
 */
const LINK_WORDS: ReadonlySet<string> = new Set([
  "so",
  "and",
  "then",
  "well",
  "now",
  "but",
]);
const LINK_PHRASES: readonly (readonly string[])[] = [["tell", "me"]];

/** 이름 자리(선생님 말 · 앞 차례 글에 남은 가림 표시 — 낱말로 세지 않음). */
const NAME_SLOT = /\{NAME\}/g;

const VOWELS = new Set(["a", "e", "i", "o", "u"]);
/** 규칙 (다)의 남는 글자에서 모음으로 세는 글자(고침 2 H3 · 재검토 M-4 — y 도 센다: go · 'Cozy', big · 'Piggy' 는 서지 않음). */
const TAIL_VOWELS = new Set([...VOWELS, "y"]);

/** 첫 글자의 유성 · 무성 짝을 한쪽으로 접는 표(b · p, d · t, g · k · c, v · f, z · s — spec 설계 4 (다)). */
const VOICING_FOLD: Readonly<Record<string, string>> = {
  b: "p",
  d: "t",
  g: "k",
  c: "k",
  v: "f",
  z: "s",
};

/** 글의 영어 낱말(normalizeSpoken, 글자만 — 이름 자리는 뺀다). */
function wordsOf(text: string): string[] {
  return normalizeSpoken(text.replace(NAME_SLOT, " "))
    .split(" ")
    .filter((w) => /^[a-z]+$/.test(w));
}

const isFunctionWord = (word: string) =>
  isChildFillerWord(word) ||
  NEAR_FUNCTION_WORDS.has(word) ||
  REACTION_WORDS.has(word);

/** 물음 문장의 여는 낱말: 앞의 반응 말 · 이음말(고침 2 H2)을 건너뛴 첫 낱말. 없으면 undefined. */
function openerOf(words: readonly string[]): string | undefined {
  let i = 0;
  while (i < words.length) {
    const word = words[i] as string;
    if (REACTION_WORDS.has(word) || LINK_WORDS.has(word)) {
      i += 1;
      continue;
    }
    const phrase = LINK_PHRASES.find((p) =>
      p.every((w, k) => words[i + k] === w),
    );
    if (phrase === undefined) return word;
    i += phrase.length;
  }
  return undefined;
}

/** 선생님 말의 물음 문장 하나: 낱말 · 물음말로 열고 or 가 없는지(물음말 물음). */
type Question = { words: string[]; open: boolean };

/**
 * 선생님 말의 물음 문장들(차례대로, 고침 1 F2 · 고침 2 H1): 선생님 말을 문장(. ! ? 로 끝남, 끝 문장은 부호가 없어도 됨)으로 나누어, 물음표로 끝나거나
 * 부호 없이 끝나는 문장 가운데 영어 낱말이 있는 것. 앞의 반응 말 · 이음말을 건너뛴 첫 낱말이 물음말(what · where · who · whose · when · why ·
 * how · which)이고 or 가 없으면 물음말 물음이다.
 */
function questionsOf(say: string): Question[] {
  const out: Question[] = [];
  for (const match of say
    .replace(NAME_SLOT, " ")
    .matchAll(/[^.!?]+([.!?]*)/g)) {
    const end = match[1] ?? "";
    if (end !== "" && !end.includes("?")) continue;
    const words = wordsOf(match[0]);
    if (words.length === 0) continue;
    const opener = openerOf(words);
    out.push({
      words,
      open:
        opener !== undefined &&
        QUESTION_WORDS.has(opener) &&
        !words.includes(CHOICE_WORD),
    });
  }
  return out;
}

/**
 * 짝 낱말에서 뺄 선생님 낱말(고침 1 F2): 물음말 물음 문장의 낱말 모두. 'What did you make?' 뒤 맞는 답 'Cake' 가 make 와 운이 맞아 서지 않게 한다
 * (물음의 답은 물음 낱말이 아니다).
 */
function questionWordsOf(questions: readonly Question[]): Set<string> {
  return new Set(questions.filter((q) => q.open).flatMap((q) => q.words));
}

/**
 * 같은 낱말 견주기의 꼴들: 낱말 그대로와 끝을 뗀 줄기(줄기가 STEM_MIN 이상일 때), 각각 동음이의어 대표로. es 의 한 꼴인 ies 는 y 로 되돌린 줄기도
 * 더한다(bunnies → bunny). 꼴이 넓을수록 알림이 덜 서는 쪽이다.
 */
function formsOf(word: string, headOf: (w: string) => string): Set<string> {
  const out = new Set([headOf(word)]);
  for (const ending of ENDINGS)
    if (word.endsWith(ending) && word.length - ending.length >= STEM_MIN)
      out.add(headOf(word.slice(0, -ending.length)));
  if (word.endsWith("ies") && word.length - "ies".length >= STEM_MIN)
    out.add(headOf(`${word.slice(0, -"ies".length)}y`));
  return out;
}

const overlaps = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  [...a].some((form) => b.has(form));

/** 앞 자음 글자(첫 모음 글자 앞, y 는 첫 글자가 아니면 모음) · 나머지. */
function splitOnset(word: string): { onset: string; rest: string } {
  let i = 0;
  while (
    i < word.length &&
    !VOWELS.has(word.charAt(i)) &&
    !(i > 0 && word.charAt(i) === "y")
  )
    i += 1;
  return { onset: word.slice(0, i), rest: word.slice(i) };
}

/** 편집 거리(글자 넣기 · 빼기 · 바꾸기). */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1)
      row.push(
        Math.min(
          (prev[j] as number) + 1,
          (row[j - 1] as number) + 1,
          (prev[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    prev = row;
  }
  return prev[b.length] as number;
}

const foldFirst = (word: string) =>
  (VOICING_FOLD[word.charAt(0)] ?? word.charAt(0)) + word.slice(1);

/**
 * 소리 가까움(spec 설계 4, 셋 가운데 하나): (가) 앞 자음 글자를 뗀 나머지가 같고 뗀 앞 자음은 다르며, 나머지가 세 글자 이상이거나 두 글자이고 두
 * 낱말의 앞 자음이 한 글자씩이다(funny · bunny, drink · pink, red · bed — tree · see 는 아님, 고침 1 F5). (나) 둘 다 세 글자 이상이고 편집 거리
 * 1(dog · dot). (다) 첫 글자가 유성 · 무성 짝으로 갈렸고, 그 짝을 접은 뒤 한쪽이 다른 쪽으로 시작하며 남는 글자가 둘 이하이고 모음 글자(a · e · i ·
 * o · u · y, y 는 고침 2 H3)가 없다(go · Kong 의 ng — go · cool 의 ol · go · Cozy 의 zy 는 아님, 고침 1 F3). (다)는 첫 글자가 실제로 짝으로 갈린 때만 본다 — 같은 첫 글자로 늘어난 낱말(fun · funny)은
 * 소리 바뀜이 아니다.
 */
export function soundsNear(heard: string, target: string): boolean {
  if (heard === target) return false;
  const h = splitOnset(heard);
  const t = splitOnset(target);
  if (
    h.rest === t.rest &&
    h.onset !== t.onset &&
    (h.rest.length >= RHYME_LONG ||
      (h.rest.length === RHYME_SHORT &&
        h.onset.length === ONSET_SINGLE &&
        t.onset.length === ONSET_SINGLE))
  )
    return true;
  if (
    heard.length >= EDIT_WORD_MIN &&
    target.length >= EDIT_WORD_MIN &&
    editDistance(heard, target) === EDIT_DISTANCE
  )
    return true;
  if (heard.charAt(0) === target.charAt(0)) return false;
  const fh = foldFirst(heard);
  const ft = foldFirst(target);
  if (fh.charAt(0) !== ft.charAt(0)) return false;
  const [short, long] = fh.length <= ft.length ? [fh, ft] : [ft, fh];
  const tail = long.slice(short.length);
  return (
    long.startsWith(short) &&
    tail.length <= VOICED_TAIL_MAX &&
    ![...tail].some((c) => TAIL_VOWELS.has(c))
  );
}

/**
 * 되받음 알림이 선 낱말 짝(13절 C261 보완 4 · 고침 3 K1): 들린 낱말 h · 선생님 낱말 t(둘 다 소문자 정규화 꼴). 한 수업에서 선 짝은 그 수업 동안
 * 기억한다(따로 저장하지 않고 수업의 행에서 다시 셈 — chat-turn-plan chatNearSourceOf).
 */
export type NearPair = { heard: string; target: string };

/** 되받음 판단의 입력(spec 설계 '되받음 판단': 들린 글 · 바로 앞 선생님 차례의 say · 이 수업의 앞 차례 글 · 낱말 상한 · 동음이의어 묶음 · 기억하는 짝). */
export type NearHeardInput = {
  /** 들린 글(가림 전 — 다른 후보 글의 가림은 호출 규격의 mask 가 한다). */
  heard: string;
  /** 바로 앞 선생님 차례의 say(문장 문을 지나 실제로 나간 글). */
  prevTeacherSay: string;
  /** 이 수업의 앞 차례 글(아이 · 선생님). */
  earlierTexts: readonly string[];
  /** talk.chat_near_heard_max_words — 들린 글의 영어 낱말 상한. 0 이면 끈다. */
  maxWords: number;
  /** 동음이의어 묶음(seed homophones — 같은 낱말 견주기). */
  homophones?: readonly (readonly string[])[];
  /** 이 수업에서 앞서 알림이 선 낱말 짝(고침 3 K1 · K2 — 기억 길). 없거나 비면 기억 길을 보지 않는다. */
  suspects?: readonly NearPair[];
};

/**
 * 되받음 판단의 결과: 들린 글의 낱말(글 그대로 — 선 짝의 들린 낱말 h) · 짝 선생님 낱말(소문자 — 선 짝의 선생님 낱말 t) · 그 낱말을 선생님 낱말로
 * 바꾼 들린 글. 짝은 nearPairOf 로 소문자 꼴로 꺼낸다(고침 3 K1).
 */
export type NearHeard = { word: string; target: string; alt: string };

/** 낱말 글의 정규화 꼴(소문자 · 따옴표 뺌 — surfaceOf 가 견주는 꼴). */
const plainOf = (text: string) => text.toLowerCase().replace(/['’]/g, "");

/** 선 결과의 낱말 짝(고침 3 K1): 들린 낱말 h 의 정규화 꼴 · 선생님 낱말 t. */
export function nearPairOf(hit: NearHeard): NearPair {
  return { heard: plainOf(hit.word), target: hit.target };
}

/** 들린 글에서 정규화 꼴이 word 인 첫 낱말의 자리(글자 · 따옴표만으로 이룬 낱말). 없으면 null. */
function surfaceOf(
  heard: string,
  word: string,
): { index: number; text: string } | null {
  for (const match of heard.matchAll(/[A-Za-z'’]+/g)) {
    const text = match[0];
    if (plainOf(text) === word) return { index: match.index, text };
  }
  return null;
}

/**
 * 선 결과(spec 설계 '알림 조건' 5 끝 문장): 들린 글에서 정규화 꼴이 word 인 첫 낱말을 짝 낱말로 바꾼 글. 첫 글자 대소문자는 후보 낱말을 따르되, 글
 * 첫머리가 아닌 자리의 대문자(인식기가 이름처럼 적은 'I Kong')는 따르지 않는다. 그 낱말을 찾지 못하면 null.
 */
function hitOf(heard: string, word: string, target: string): NearHeard | null {
  const at = surfaceOf(heard, word);
  if (at === null) return null;
  const leading = !/[A-Za-z]/.test(heard.slice(0, at.index));
  const upper = /^[A-Z]/.test(at.text);
  const shown =
    leading && upper
      ? target.charAt(0).toUpperCase() + target.slice(1)
      : target;
  return {
    word: at.text,
    target,
    alt: `${heard.slice(0, at.index)}${shown}${heard.slice(at.index + at.text.length)}`,
  };
}

/**
 * 기억 길(13절 C261 보완 4 (3) · 고침 3 K2): 들린 글에 앞서 선 짝의 들린 낱말 h 가 같은 낱말로 있고 그 짝의 선생님 낱말 t 는 없으면 그 짝이
 * 걸린다. 걸린 짝이 하나일 때만 선다(같은 낱말의 다른 꼴끼리인 짝은 하나로 봄). 새 낱말 조건 · 짝 낱말이 바로 앞 선생님 말에 있어야 한다는
 * 조건 · 물음말 물음 조건은 보지 않는다. 다른 후보 글은 들린 글에서 h 와 같은 낱말인 첫 낱말을 t 로 바꾼 글이다(hitOf). 서지 않으면 null.
 */
function recallOf(
  heard: string,
  words: readonly string[],
  suspects: readonly NearPair[],
  headOf: (w: string) => string,
): NearHeard | null {
  if (suspects.length === 0) return null;
  const heardForms = new Set(words.flatMap((w) => [...formsOf(w, headOf)]));
  const caught: {
    word: string;
    heardForms: Set<string>;
    target: string;
    targetForms: Set<string>;
  }[] = [];
  for (const pair of suspects) {
    const pairHeard = formsOf(pair.heard, headOf);
    const pairTarget = formsOf(pair.target, headOf);
    if (!overlaps(pairHeard, heardForms) || overlaps(pairTarget, heardForms))
      continue;
    if (
      caught.some(
        (c) =>
          overlaps(c.heardForms, pairHeard) &&
          overlaps(c.targetForms, pairTarget),
      )
    )
      continue;
    const word = words.find((w) => overlaps(formsOf(w, headOf), pairHeard));
    if (word === undefined) continue;
    caught.push({
      word,
      heardForms: pairHeard,
      target: pair.target,
      targetForms: pairTarget,
    });
  }
  const only = caught.length === 1 ? caught[0] : undefined;
  return only === undefined ? null : hitOf(heard, only.word, only.target);
}

/**
 * 되받음 판단(spec 설계 '알림 조건' 1 ~ 5):
 * 1. 들린 글의 영어 낱말이 1 이상 maxWords 이하일 때만 본다(0 이면 끔). 바로 앞 선생님 말의 마지막 물음 문장이 물음말 물음(or 없음)이면 보지 않는다
 *    (고침 2 H1).
 * 2. 후보 낱말: 기능어 · 맞장구 말이 아니고 세 글자 이상이며, 바로 앞 선생님 말의 어느 낱말과도 같은 낱말이 아니고(끝 s · es · ed · ing 를 뗀 꼴 ·
 *    동음이의어 대표로 견줌), 앞 차례 글에 나온 적이 없다.
 * 2·3 의 기능어 · 맞장구 말은 isChildFillerWord 표 · NEAR_FUNCTION_WORDS · 선생님 반응 말(REACTION_WORDS, 고침 1 F1)이다.
 * 3. 짝 낱말: 바로 앞 선생님 말의 낱말 가운데 기능어 · 맞장구 말이 아니고 두 글자 이상이며, like 가 아니고(고침 1 F6), 물음말로 여는 물음 문장(or
 *    없음, 여는 낱말은 반응 말 · 이음말을 건너뜀 — 고침 2 H2)에 들지 않고(questionWordsOf, 고침 1 F2),들린 글에 같은 낱말로 이미 있지 않은 것(고침 1 F4 — 'I see tree.' 의 see).
 * 4. 소리 가까움(soundsNear).
 * 5. 짝이 하나뿐일 때만 선다(같은 낱말의 다른 꼴은 한 짝으로 본다). 다른 후보 글은 들린 글에서 후보 낱말의 첫 자리를 짝 낱말로 바꾼 글이다. 첫
 *    글자 대소문자는 후보 낱말을 따르되, 글 첫머리가 아닌 자리의 대문자(인식기가 이름처럼 적은 'I Kong')는 따르지 않는다.
 * 기억 길(고침 3 K2 — recallOf): 1 의 낱말 수 조건을 지난 뒤, 1 의 물음말 물음 조건 · 2 · 3 보다 먼저 이 수업에서 앞서 선 짝(suspects)을 본다.
 * 기억 길이 서지 않으면 위 1 ~ 5 를 그대로 본다(기억이 없으면 고침 2 와 같다).
 */
export function nearHeardOf({
  heard,
  prevTeacherSay,
  earlierTexts,
  maxWords,
  homophones = [],
  suspects = [],
}: NearHeardInput): NearHeard | null {
  if (!Number.isInteger(maxWords) || maxWords < 1) return null;
  const words = wordsOf(heard);
  if (words.length === 0 || words.length > maxWords) return null;
  const headOf = homophoneHeadOf(homophones);
  const recalled = recallOf(heard, words, suspects, headOf);
  if (recalled !== null) return recalled;
  const teacherWords = [...new Set(wordsOf(prevTeacherSay))];
  if (teacherWords.length === 0) return null;
  const questions = questionsOf(prevTeacherSay);
  // 고침 2 H1: 마지막 물음 문장이 물음말 물음(or 없음)이면 답은 새 내용이라 운이 맞는 맞는 답이 흔하다 — 되받음을 보지 않는다
  if (questions.at(-1)?.open === true) return null;
  const teacherForms = new Set(
    teacherWords.flatMap((w) => [...formsOf(w, headOf)]),
  );
  const earlierForms = new Set(
    earlierTexts.flatMap((text) =>
      wordsOf(text).flatMap((w) => [...formsOf(w, headOf)]),
    ),
  );
  const heardForms = new Set(words.flatMap((w) => [...formsOf(w, headOf)]));
  const asked = questionWordsOf(questions);
  const candidates = [...new Set(words)].filter((w) => {
    if (isFunctionWord(w) || w.length < HEARD_WORD_MIN) return false;
    const forms = formsOf(w, headOf);
    return !overlaps(forms, teacherForms) && !overlaps(forms, earlierForms);
  });
  const targets = teacherWords.filter(
    (w) =>
      !isFunctionWord(w) &&
      w.length >= TARGET_WORD_MIN &&
      !NOT_TARGET_WORDS.has(w) &&
      !asked.has(w) &&
      !overlaps(formsOf(w, headOf), heardForms),
  );
  const pairs = candidates.flatMap((word) =>
    targets
      .filter((target) => soundsNear(word, target))
      .map((target) => ({ word, target })),
  );
  const first = pairs[0];
  if (first === undefined) return null;
  const firstForms = formsOf(first.target, headOf);
  if (
    pairs.some(
      (p) =>
        p.word !== first.word ||
        !overlaps(formsOf(p.target, headOf), firstForms),
    )
  )
    return null;
  return hitOf(heard, first.word, first.target);
}
