// 보내기 전 이름 확인(spec 설계 6 '보내기 전 이름 확인' · 13절 C237 (나) · C238, 반려동물 소개 꼴 면제 고침 4). 그때 만든 글에 아이가 말한
// 다른 사람 · 학교 · 사는 곳의 이름일 수 있는 낱말이 있으면 합성을 요청하지 않고 그 문장만 기기 음성으로 읽는다. 기기가 미리 받기와 차례가
// 온 요청을 보내기 전에 부른다. 걸린 글과 낱말은 기기 밖으로 나가지 않고 이 모듈도 그것을 돌려주지 않는다(참거짓만). 순수 함수.
//
// 이름일 수 있는 낱말: 면제(호칭 · 영어 이름 조각 · 선생님 이름 · I · 호칭 줄임말 · 모두 대문자인 낱말 가운데 아는 낱말이거나 세 글자
// 이하이면서 아이가 말한 낱말이 아닌 것(C255 보완 3 (2)) · 가족을 부르는 말 · vocab 에서 대문자인 낱말) 밖의 낱말 가운데
// (ㄱ) 아는 낱말이 아니고, 그 수업의 선생님 문장(지금 문장 포함)이나 아이 인식 글에서 첫머리가 아닌 자리에 대문자로 시작해 쓰인 적이 있다.
// (ㄴ) 아는 낱말이 아니고 문장 첫머리에 왔으며, 그 수업에서 아이가 말한 낱말이다(한국어로 묻기의 알려 준 표현은 아이가 말한 적이 없어도
//      첫머리의 모르는 대문자 낱말을 건다).
// (ㄷ) vocab 에서는 소문자 낱말인데 첫머리가 아닌 자리에 대문자로 쓰였다(Rose · Sunny). 그 수업의 선생님 문장이나 아이 인식 글에서
//      첫머리가 아닌 자리에 첫 글자만 대문자로 쓰인 적이 있으면 첫머리에서도 건다(13절 C255 보완 2 (3), 모두 대문자와 닫힌 부류의
//      기능 낱말은 증거가 아니다, C255 보완 3 (1)).
// 첫머리는 문장의 첫 낱말과 쌍점 · 따옴표 · 괄호 바로 뒤다(쌍반점 뒤 · 호칭 줄임말 뒤 · 낱말 끝 작은따옴표 뒤는 아니다, C255 보완 2 (1) (2)
// (5)). 낱말 끝에 붙은 작은따옴표는 낱말에서 뗀다. 아이가 반려동물을 소개하는 꼴로 말한 이름은 그 말 뒤로 그 수업 끝까지 걸지 않는다.
// 어림(비교 실험 대본 2,039 문장)의 셈법은 `.superpowers/sdd/2026-11-10-읽어-주기-AI-음성/fix3 · fix4-name-guard-estimate` 와 같다.

/** 낱말 하나(영문자로 시작, 영문자와 낱말 안의 작은따옴표 — 끝에 붙은 작은따옴표는 넣지 않는다, 13절 C255 보완 2 (2)). */
const WORD_SOURCE = "[A-Za-z](?:[A-Za-z]|['’](?=[A-Za-z]))*";
const WORD = new RegExp(WORD_SOURCE, "g");
/** 호칭 줄임말(마침표가 문장의 끝이 아니다, 13절 C255 보완 2 (1)). Mr · Mrs 는 vocab 에도 있고 Ms · Dr 는 여기서만 안다. */
const HONORIFIC_ABBREVIATIONS = ["mr", "mrs", "ms", "dr"] as const;
const HONORIFIC_SET: ReadonlySet<string> = new Set(HONORIFIC_ABBREVIATIONS);
const HONORIFIC = `\\b(?:${HONORIFIC_ABBREVIATIONS.join("|")})\\.`;
/** 문장 나누기(마침표 · 물음표 · 느낌표 뒤 빈칸, 호칭 줄임말의 마침표 뒤는 끊지 않는다). */
const SENTENCE_BREAK = new RegExp(`(?<=[.!?])(?<!${HONORIFIC})\\s+`, "i");
/**
 * 이 앞 글로 끝나면 그 낱말은 첫머리다(문장 처음 · 문장 부호 · 쌍점 · 여는 따옴표 · 괄호 바로 뒤). 쌍반점 뒤는 첫머리가 아니고(C255 보완
 * 2 (5)), 영문자 바로 뒤의 작은따옴표(소유꼴 Chris')는 여는 따옴표가 아니다.
 */
const START_BEFORE = /(^|[.!?:]\s*|(?<![A-Za-z])["'“‘(]\s*)$/;
/** 이 앞 글로 끝나면 첫머리가 아니다(호칭 줄임말 바로 뒤 — Mr. Park 의 Park). */
const HONORIFIC_BEFORE = new RegExp(`${HONORIFIC}\\s*$`, "i");
/**
 * 모두 대문자인 낱말을 아는 낱말이 아니어도 면제하는 글자 수의 끝(TV · AI 같은 줄임말, 13절 C255 보완 2 (4)의 기술 상수). 네 글자
 * 이상의 모르는 낱말을 모두 대문자로 쓴 것(JIMIN)은 면제하지 않는다.
 */
const ALL_CAPS_EXEMPT_MAX_LETTERS = 3;
/**
 * 닫힌 부류의 기능 낱말(13절 C255 보완 3 (1)): 대명사 · 한정사 · 접속사 · 전치사 · 조동사 · 의문사 · 맞장구 말. 이 목록은 (3)의 증거
 * (첫머리가 아닌 자리에 첫 글자만 대문자로 쓰인 vocab 낱말)에만 쓴다. (ㄱ)(ㄴ)(ㄷ)의 판정에는 쓰지 않는다. 이름처럼 쓰이는 낱말(will ·
 * may)은 넣지 않는다.
 */
const FUNCTION_WORDS: ReadonlySet<string> = new Set([
  // 대명사 · 지시
  ...["i", "you", "we", "they", "he", "she", "it", "me", "us", "them"],
  ...["him", "her", "my", "your", "our", "their", "its"],
  ...["this", "that", "these", "those", "there", "here"],
  // 한정사
  ...["a", "an", "the", "some", "any", "every", "all", "each"],
  // 접속사
  ...["and", "or", "but", "so", "because", "if", "then", "when"],
  // 전치사
  ...["in", "on", "at", "to", "of", "for", "with", "from", "by", "about"],
  ...["after", "before"],
  // 조동사(be · do · have 포함)
  ...["is", "are", "am", "was", "were", "be", "do", "does", "did"],
  ...["have", "has", "had", "can", "could", "would", "should"],
  // 의문사
  ...["what", "where", "who", "why", "how", "which"],
  // 맞장구 말
  ...["yes", "no", "ok", "okay", "now", "well", "oh", "wow", "let"],
  ...["please", "thank", "thanks", "hi", "hello"],
]);
/** 이름 자리 표시(서버 글에 남아 있을 수 있음 — 낱말로 보지 않는다). */
const NAME_SLOTS = ["{NAME}", "(이름)"] as const;

/** 줄임 꼴 끝(소유 · be · will · have · would). 떼면 바탕 낱말이다. */
const CLITICS = ["'s", "'m", "'re", "'ll", "'ve", "'d"] as const;
const NOT_CLITIC = "n't";
/** n't 를 뗀 바탕이 그대로 낱말이 아닌 것(don't → do …). */
const NOT_BASES: Readonly<Record<string, string>> = {
  don: "do",
  doesn: "does",
  didn: "did",
  isn: "is",
  aren: "are",
  wasn: "was",
  weren: "were",
  ca: "can",
  wo: "will",
  couldn: "could",
  shouldn: "should",
  haven: "have",
  hasn: "has",
  won: "will",
};
/** 아는 낱말로 보는 줄임말(소문자로 써도). */
const KNOWN_ABBREVIATIONS = new Set(["tv", "ai", "ok", "let"]);
/** 가족과 사람을 부르는 말(이름이 아니다, 그 소유꼴 포함). */
const KIN_WORDS = new Set([
  "mom",
  "dad",
  "mommy",
  "daddy",
  "mama",
  "papa",
  "mother",
  "father",
  "grandma",
  "grandpa",
  "grandmother",
  "grandfather",
  "teacher",
  "sir",
  "miss",
  "baby",
]);
/**
 * 반려동물 소개 꼴의 동물 낱말(plan '바뀌는 파일' 나 행): dog · cat · puppy · kitten · pet 과 vocab 의 기르는 동물 낱말(bird · fish ·
 * rabbit · turtle).
 */
export const PET_ANIMAL_WORDS = [
  "dog",
  "cat",
  "puppy",
  "kitten",
  "pet",
  "bird",
  "fish",
  "rabbit",
  "turtle",
] as const;
const ANIMAL = `(?:${PET_ANIMAL_WORDS.join("|")})`;
const NAME_TOKEN = `(${WORD_SOURCE})`;
/** (1) my 뒤에 동물 낱말, 바로 뒤에 이름(my dog Coco · my cat, Nabi). */
const PET_MY_ANIMAL_NAME = new RegExp(
  `\\bmy\\s+${ANIMAL}\\s*,?\\s+${NAME_TOKEN}`,
  "gi",
);
/**
 * (2) 이름 뒤에 is · 's 와 my 와 동물 낱말(Coco is my dog · Coco's my cat). 동물 낱말에 소유꼴이 붙으면('Jimin is my dog's friend')
 * 꼴로 보지 않는다(13절 C255 보완 2 (6)).
 */
const PET_NAME_IS_MY_ANIMAL = new RegExp(
  `\\b([A-Za-z][A-Za-z’']*?)(?:\\s+is|['’]s)\\s+my\\s+${ANIMAL}\\b(?!['’])`,
  "gi",
);
/** 소개 꼴의 이름 자리에 와도 이름이 아닌 기능 낱말. */
const PET_NAME_STOPWORDS = new Set([
  "is",
  "a",
  "the",
  "and",
  "he",
  "she",
  "it",
  "this",
  "that",
  "my",
  "with",
  "in",
  "at",
  "too",
]);

/** 아는 낱말 사전: known 은 소문자 낱말, capital 은 vocab 이 대문자로 쓴 낱말의 소문자(요일 · 달 · English · Korean · Mr. · I). */
export type NameGuardLexicon = Readonly<{
  known: ReadonlySet<string>;
  capital: ReadonlySet<string>;
}>;

/**
 * 아는 낱말 사전을 만든다(vocab 의 낱말과 활용형 · 회화 허용 낱말, spec 설계 6 '아는 낱말'). 낱말은 시드에 적힌 대소문자 그대로 받는다:
 * 대문자로 시작하는 낱말은 (ㄷ)의 면제 몫이다. 여러 낱말로 된 항목('ice cream')은 낱말마다, 마침표('Mr.')는 떼고 넣는다.
 */
export function nameGuardLexiconOf(words: Iterable<string>): NameGuardLexicon {
  const known = new Set<string>();
  const capital = new Set<string>();
  for (const entry of words) {
    for (const match of entry.matchAll(WORD)) {
      const word = match[0];
      const lower = normalizeApostrophe(word.toLowerCase());
      known.add(lower);
      if (isCapitalized(word)) capital.add(lower);
    }
  }
  return { known, capital };
}

/** 면제할 이름: 호칭(닉네임 · 영어 이름) · 영어 이름 · 선생님 명단의 영어 이름 등. 이름 전체를 빈칸 · 붙임표로 나눈 조각마다 면제한다. */
export type NameGuardPeople = Readonly<{
  /** 호칭(닉네임이 있으면 닉네임, 없으면 영어 이름). */
  callName: string;
  /** 그 프로필의 영어 이름. */
  englishName: string;
  /** 선생님 명단의 영어 이름(과 앱 글의 등장인물 이름). */
  names: readonly string[];
}>;

/** 수업 동안 모으는 재료(기기 안에서 그 수업 동안만, 다음 수업은 빈 것으로 시작한다). */
export type NameGuardMemo = Readonly<{
  /**
   * 첫머리가 아닌 자리에 대문자로 쓰인 낱말(바탕 소문자): 모르는 낱말과, 첫 글자만 대문자로 쓰인 vocab 소문자 낱말(13절 C255 보완 2 (3)).
   */
  proper: ReadonlySet<string>;
  /** 아이가 말한 모르는 낱말(바탕 소문자). */
  child: ReadonlySet<string>;
  /** 아이가 반려동물 소개 꼴로 말한 이름(바탕 소문자). */
  pets: ReadonlySet<string>;
}>;

/** 수업을 열 때의 빈 재료. */
export const NAME_GUARD_MEMO_START: NameGuardMemo = {
  proper: new Set(),
  child: new Set(),
  pets: new Set(),
};

function normalizeApostrophe(word: string): string {
  return word.replaceAll("’", "'");
}

function isCapitalized(word: string): boolean {
  return /^[A-Z]/.test(word);
}

/** 줄임 꼴 끝을 뗀 낱말(대소문자 그대로 — TV's → TV). */
function stemOf(word: string): string {
  const lower = normalizeApostrophe(word.toLowerCase());
  for (const clitic of CLITICS) {
    if (lower.endsWith(clitic) && lower.length > clitic.length)
      return word.slice(0, -clitic.length);
  }
  return word;
}

/** 모두 대문자인 낱말(TV · AI · I · JIMIN, 줄임 꼴 끝은 보지 않는다). */
function isAllCaps(word: string): boolean {
  const stem = stemOf(word);
  return stem === stem.toUpperCase() && stem !== stem.toLowerCase();
}

/** 첫 글자만 대문자인 낱말(Rose · Rose's, 모두 대문자는 아니다). */
function isTitleCase(word: string): boolean {
  return isCapitalized(word) && !isAllCaps(word);
}

/** 이름 견줌에 쓰는 바탕(소문자, 줄임 꼴 끝을 뗀 것 — Jimin's → jimin). */
function baseOf(word: string): string {
  return normalizeApostrophe(stemOf(word).toLowerCase());
}

/**
 * 면제하는 모두 대문자 낱말: 아는 낱말(강조해 쓴 LOVE)이거나, 세 글자 이하(TV · AI)이면서 그 수업에서 아이가 말한 낱말(said)이 아닌 것
 * (아이가 말한 LEE · KIM 은 면제하지 않는다, 13절 C255 보완 3 (2)).
 */
function isExemptAllCaps(
  word: string,
  lexicon: NameGuardLexicon,
  said: ReadonlySet<string>,
): boolean {
  return (
    isAllCaps(word) &&
    (isKnown(word, lexicon) ||
      (stemOf(word).length <= ALL_CAPS_EXEMPT_MAX_LETTERS &&
        !said.has(baseOf(word))))
  );
}

/** 낱말의 뜻과 무관하게 이름으로 보지 않는 것: 호칭 줄임말 · 가족을 부르는 말 · vocab 에서 대문자인 낱말. */
function isNeverName(base: string, lexicon: NameGuardLexicon): boolean {
  return (
    HONORIFIC_SET.has(base) || KIN_WORDS.has(base) || lexicon.capital.has(base)
  );
}

function isKnown(word: string, lexicon: NameGuardLexicon): boolean {
  const lower = normalizeApostrophe(word.toLowerCase());
  if (lexicon.known.has(lower) || KNOWN_ABBREVIATIONS.has(lower)) return true;
  for (const clitic of [...CLITICS, NOT_CLITIC]) {
    if (!lower.endsWith(clitic) || lower.length <= clitic.length) continue;
    const stem = lower.slice(0, -clitic.length);
    const base = clitic === NOT_CLITIC ? (NOT_BASES[stem] ?? stem) : stem;
    if (lexicon.known.has(base) || KNOWN_ABBREVIATIONS.has(base)) return true;
  }
  return false;
}

function sentencesOf(text: string): string[] {
  return text
    .trim()
    .split(SENTENCE_BREAK)
    .filter((s) => s !== "");
}

/** 문장의 낱말과 첫머리인지. */
function tokensOf(sentence: string): { word: string; start: boolean }[] {
  let text = sentence;
  for (const slot of NAME_SLOTS) text = text.replaceAll(slot, "");
  return Array.from(text.matchAll(WORD), (match) => ({
    word: match[0],
    start: isStartAt(text, match.index),
  }));
}

function isStartAt(text: string, index: number): boolean {
  const before = text.slice(0, index);
  return START_BEFORE.test(before) && !HONORIFIC_BEFORE.test(before);
}

/**
 * 글에서 첫머리가 아닌 자리에 대문자로 쓰인 낱말(바탕 소문자): 모르는 낱말은 대문자로 시작하면(면제하는 모두 대문자 낱말은 뺌, (ㄱ)의
 * 재료), vocab 의 소문자 낱말은 첫 글자만 대문자이고 기능 낱말이 아닐 때((ㄷ)을 첫머리에도 거는 재료, 13절 C255 보완 2 (3) · 보완 3
 * (1)). 이름으로 보지 않는 낱말은 뺀다. said 는 그 수업에서 아이가 말한 모르는 낱말이다(모두 대문자 면제를 가른다).
 */
function properWordsOf(
  text: string,
  lexicon: NameGuardLexicon,
  said: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  for (const sentence of sentencesOf(text)) {
    for (const { word, start } of tokensOf(sentence)) {
      if (start || !isCapitalized(word)) continue;
      const base = baseOf(word);
      if (isNeverName(base, lexicon)) continue;
      const evidence = isKnown(word, lexicon)
        ? isTitleCase(word) && !FUNCTION_WORDS.has(base)
        : !isExemptAllCaps(word, lexicon, said);
      if (evidence) out.push(base);
    }
  }
  return out;
}

/**
 * 아이 인식 글에서 반려동물 소개 꼴로 말한 이름(글자로만 본다 — 꼴이 아니면 없음). 이름 자리의 낱말은 spec 글자대로 아는 낱말이
 * 아니거나 대문자로 시작하는 낱말이다(첫머리여도, 'Happy is my puppy' 의 Happy, 13절 C255 보완 2 (6)). 'This is my dog' 같은 기능
 * 낱말은 PET_NAME_STOPWORDS 가 뺀다.
 */
export function petNamesOf(text: string, lexicon: NameGuardLexicon): string[] {
  const out: string[] = [];
  for (const pattern of [PET_MY_ANIMAL_NAME, PET_NAME_IS_MY_ANIMAL]) {
    for (const match of text.matchAll(pattern)) {
      const name = match[1];
      if (name === undefined) continue;
      if (PET_NAME_STOPWORDS.has(baseOf(name))) continue;
      if (!isKnown(name, lexicon) || isCapitalized(name))
        out.push(baseOf(name));
    }
  }
  return out;
}

const withAll = (set: ReadonlySet<string>, words: readonly string[]) =>
  words.length === 0 ? set : new Set([...set, ...words]);

/** 화면에 온 선생님 문장(그때 만든 글 · 고정 글 모두)을 재료에 더한다: 첫머리가 아닌 자리에 대문자로 쓰인 낱말. */
export function noteTeacherText(
  memo: NameGuardMemo,
  text: string,
  lexicon: NameGuardLexicon,
): NameGuardMemo {
  return {
    ...memo,
    proper: withAll(memo.proper, properWordsOf(text, lexicon, memo.child)),
  };
}

/** 아이의 인식 글을 재료에 더한다: 첫머리가 아닌 자리에 대문자로 쓰인 낱말 · 아이가 말한 모르는 낱말 · 반려동물 소개 꼴 이름. */
export function noteChildText(
  memo: NameGuardMemo,
  text: string,
  lexicon: NameGuardLexicon,
): NameGuardMemo {
  const said = Array.from(text.matchAll(WORD), (m) => m[0])
    .filter((word) => !isKnown(word, lexicon))
    .map(baseOf);
  const child = withAll(memo.child, said);
  return {
    proper: withAll(memo.proper, properWordsOf(text, lexicon, child)),
    child,
    pets: withAll(memo.pets, petNamesOf(text, lexicon)),
  };
}

function exemptNamesOf(people: NameGuardPeople): Set<string> {
  const out = new Set<string>(["i"]);
  for (const name of [people.callName, people.englishName, ...people.names]) {
    for (const piece of name.split(/[\s-]+/)) {
      if (piece !== "") out.add(normalizeApostrophe(piece.toLowerCase()));
    }
  }
  return out;
}

/**
 * 읽을 글이 이름 확인에 걸리는가(참이면 합성을 요청하지 않고 그 문장만 기기 음성으로 읽는다). 그때 만든 글에만 부른다.
 * koHelp 는 한국어로 묻기의 알려 준 표현이다((ㄴ)의 '아이가 말한' 조건 없이 첫머리의 모르는 대문자 낱말도 건다).
 * 글 안의 문장 가운데 하나라도 걸리면 참이다. 지금 글의 고유 명사 꼴 낱말도 (ㄱ)의 재료로 본다.
 */
export function nameGuardHit(
  text: string,
  {
    memo,
    lexicon,
    people,
    koHelp = false,
  }: {
    memo: NameGuardMemo;
    lexicon: NameGuardLexicon;
    people: NameGuardPeople;
    koHelp?: boolean | undefined;
  },
): boolean {
  const exempt = exemptNamesOf(people);
  const proper = withAll(memo.proper, properWordsOf(text, lexicon, memo.child));
  for (const sentence of sentencesOf(text)) {
    for (const { word, start } of tokensOf(sentence)) {
      const base = baseOf(word);
      if (
        exempt.has(base) ||
        isNeverName(base, lexicon) ||
        isExemptAllCaps(word, lexicon, memo.child)
      )
        continue;
      let flagged: boolean;
      if (!isKnown(word, lexicon)) {
        flagged =
          proper.has(base) ||
          (start && (memo.child.has(base) || (koHelp && isCapitalized(word))));
      } else {
        flagged = start ? proper.has(base) : isCapitalized(word);
      }
      if (flagged && !memo.pets.has(base)) return true;
    }
  }
  return false;
}
