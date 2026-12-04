// 보내기 전 이름 확인(spec 설계 6 '보내기 전 이름 확인' · 13절 C237 (나) · C238, 반려동물 소개 꼴 면제 고침 4). 그때 만든 글에 아이가 말한
// 다른 사람 · 학교 · 사는 곳의 이름일 수 있는 낱말이 있으면 합성을 요청하지 않고 그 문장만 기기 음성으로 읽는다. 기기가 미리 받기와 차례가
// 온 요청을 보내기 전에 부른다. 걸린 글과 낱말은 기기 밖으로 나가지 않고 이 모듈도 그것을 돌려주지 않는다(참거짓만). 순수 함수.
//
// 이름일 수 있는 낱말: 면제(호칭 · 영어 이름 조각 · 선생님 이름 · I · 모두 대문자인 줄임말 · 가족을 부르는 말 · vocab 에서 대문자인 낱말)
// 밖의 낱말 가운데
// (ㄱ) 아는 낱말이 아니고, 그 수업의 선생님 문장(지금 문장 포함)이나 아이 인식 글에서 첫머리가 아닌 자리에 대문자로 시작해 쓰인 적이 있다.
// (ㄴ) 아는 낱말이 아니고 문장 첫머리에 왔으며, 그 수업에서 아이가 말한 낱말이다(한국어로 묻기의 알려 준 표현은 아이가 말한 적이 없어도
//      첫머리의 모르는 대문자 낱말을 건다).
// (ㄷ) vocab 에서는 소문자 낱말인데 첫머리가 아닌 자리에 대문자로 쓰였다(Rose · Sunny).
// 첫머리는 문장의 첫 낱말과 쌍점 · 따옴표 · 괄호 바로 뒤다. 아이가 반려동물을 소개하는 꼴로 말한 이름은 그 말 뒤로 그 수업 끝까지 걸지 않는다.
// 어림(비교 실험 대본 2,039 문장)의 셈법은 `.superpowers/sdd/2026-11-10-읽어-주기-AI-음성/fix3 · fix4-name-guard-estimate` 와 같다.

/** 낱말 하나(영문자로 시작, 영문자와 작은따옴표). */
const WORD = /[A-Za-z][A-Za-z'’]*/g;
/** 문장 나누기(마침표 · 물음표 · 느낌표 뒤 빈칸). */
const SENTENCE_BREAK = /(?<=[.!?])\s+/;
/** 이 앞 글로 끝나면 그 낱말은 첫머리다(문장 처음 · 문장 부호 · 쌍점 · 따옴표 · 괄호 바로 뒤). */
const START_BEFORE = /(^|[.!?:;]\s*|["'“‘(]\s*)$/;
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
const NAME_TOKEN = "([A-Za-z][A-Za-z'’]*)";
/** (1) my 뒤에 동물 낱말, 바로 뒤에 이름(my dog Coco · my cat, Nabi). */
const PET_MY_ANIMAL_NAME = new RegExp(
  `\\bmy\\s+${ANIMAL}\\s*,?\\s+${NAME_TOKEN}`,
  "gi",
);
/** (2) 이름 뒤에 is · 's 와 my 와 동물 낱말(Coco is my dog · Coco's my cat). */
const PET_NAME_IS_MY_ANIMAL = new RegExp(
  `\\b([A-Za-z][A-Za-z’']*?)(?:\\s+is|['’]s)\\s+my\\s+${ANIMAL}\\b`,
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
  /** 첫머리가 아닌 자리에 대문자로 쓰인 모르는 낱말(바탕 소문자). */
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

/** 모두 대문자인 낱말(TV · AI · I). */
function isAllCaps(word: string): boolean {
  return word === word.toUpperCase() && word !== word.toLowerCase();
}

/** 이름 견줌에 쓰는 바탕(소문자, 줄임 꼴 끝을 뗀 것 — Jimin's → jimin). */
function baseOf(word: string): string {
  const lower = normalizeApostrophe(word.toLowerCase());
  for (const clitic of CLITICS) {
    if (lower.endsWith(clitic) && lower.length > clitic.length)
      return lower.slice(0, -clitic.length);
  }
  return lower;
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
    start: START_BEFORE.test(text.slice(0, match.index)),
  }));
}

/** 글에서 고유 명사 꼴의 모르는 낱말(첫머리가 아닌 자리의 대문자, 모두 대문자는 뺌). */
function properWordsOf(text: string, lexicon: NameGuardLexicon): string[] {
  const out: string[] = [];
  for (const sentence of sentencesOf(text)) {
    for (const { word, start } of tokensOf(sentence)) {
      if (
        !start &&
        isCapitalized(word) &&
        !isAllCaps(word) &&
        !isKnown(word, lexicon)
      )
        out.push(baseOf(word));
    }
  }
  return out;
}

/**
 * 아이 인식 글에서 반려동물 소개 꼴로 말한 이름(글자로만 본다 — 꼴이 아니면 없음). 이름 자리의 낱말은 아는 낱말이 아니거나 대문자로
 * 시작하는 낱말이다. 아는 낱말이 첫머리라서 대문자인 것('This is my dog')은 이름으로 보지 않는다.
 */
export function petNamesOf(text: string, lexicon: NameGuardLexicon): string[] {
  const out: string[] = [];
  for (const pattern of [PET_MY_ANIMAL_NAME, PET_NAME_IS_MY_ANIMAL]) {
    for (const match of text.matchAll(pattern)) {
      const name = match[1];
      if (name === undefined) continue;
      if (PET_NAME_STOPWORDS.has(baseOf(name))) continue;
      const at =
        pattern === PET_NAME_IS_MY_ANIMAL
          ? match.index
          : match.index + match[0].length - name.length;
      const start = START_BEFORE.test(text.slice(0, at));
      if (!isKnown(name, lexicon) || (isCapitalized(name) && !start))
        out.push(baseOf(name));
    }
  }
  return out;
}

const withAll = (set: ReadonlySet<string>, words: readonly string[]) =>
  words.length === 0 ? set : new Set([...set, ...words]);

/** 화면에 온 선생님 문장(그때 만든 글 · 고정 글 모두)을 재료에 더한다: 고유 명사 꼴 낱말. */
export function noteTeacherText(
  memo: NameGuardMemo,
  text: string,
  lexicon: NameGuardLexicon,
): NameGuardMemo {
  return {
    ...memo,
    proper: withAll(memo.proper, properWordsOf(text, lexicon)),
  };
}

/** 아이의 인식 글을 재료에 더한다: 고유 명사 꼴 낱말 · 아이가 말한 모르는 낱말 · 반려동물 소개 꼴 이름. */
export function noteChildText(
  memo: NameGuardMemo,
  text: string,
  lexicon: NameGuardLexicon,
): NameGuardMemo {
  const said = Array.from(text.matchAll(WORD), (m) => m[0])
    .filter((word) => !isKnown(word, lexicon))
    .map(baseOf);
  return {
    proper: withAll(memo.proper, properWordsOf(text, lexicon)),
    child: withAll(memo.child, said),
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
  const proper = withAll(memo.proper, properWordsOf(text, lexicon));
  for (const sentence of sentencesOf(text)) {
    for (const { word, start } of tokensOf(sentence)) {
      const base = baseOf(word);
      if (
        exempt.has(base) ||
        isAllCaps(word) ||
        KIN_WORDS.has(base) ||
        lexicon.capital.has(base)
      )
        continue;
      let flagged: boolean;
      if (!isKnown(word, lexicon)) {
        flagged =
          proper.has(base) ||
          (start && (memo.child.has(base) || (koHelp && isCapitalized(word))));
      } else {
        flagged = !start && isCapitalized(word);
      }
      if (flagged && !memo.pets.has(base)) return true;
    }
  }
  return false;
}
