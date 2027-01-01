// 마이크 점검 쪽 '긴 듣기'(L 라운드, 브리프 2026-12-31-마이크/brief-listen-long)의 읽을 글과 세는 함수. 둘째 기기가 소리 내어 읽은 글과 iPad 가
// 받아 적은 글을 견주어 판마다의 수와 방식마다의 표를 낸다. DB · 브라우저 없는 순수 함수다(단위 tests/unit/mic-probe-round-l.test.ts).
// - 정렬은 수업의 따라 말하기와 같은 것(core/speech/match-rate)을 쓴다. Don't 는 don't · do not · dont 를 낱말 하나로 센다.
// - 문장의 끝 낱말은 그 글에 한 번만 나온다('문장마다 새로 엶'이 그 낱말로 문장의 끝을 안다 — 시험이 지킨다).
import {
  matchedTargetWords,
  normalizeForMatch,
} from "@/core/speech/match-rate";

/** 가: 하나를 끝까지 열어 둠 · 나: 15초마다 이어 붙임(이어 붙이는 방법만 수업의 긴 답과 같다 — l-round 머리글) · 다: 문장마다 새로 엶. */
export const L_WAYS = ["ga", "na", "da"] as const;
export type LWay = (typeof L_WAYS)[number];

export type LPassageKey = "a" | "b";
/** 읽을 글 두 벌(이 점검에 쓰려고 새로 지은 글). 벌마다 because 여섯 · Don't 넷 · She/He 넷이다. */
export const L_PASSAGES: Record<LPassageKey, readonly string[]> = {
  a: [
    "My family went to the beach because the weather was very warm.",
    "Don't leave your shoes here, because the big waves are coming.",
    "She found a small crab under a flat rock.",
    "He was quiet because he wanted to watch it closely.",
    "Don't touch the crab, because it can pinch your finger.",
    "We ate our lunch in the shade because the sun was strong.",
    "Don't give any bread to the white birds.",
    "She opened her umbrella because the wind brought some rain.",
    "Don't run down the wet stairs.",
    "He carried the heavy basket back to our car.",
  ],
  b: [
    "Our class made a garden because we like fresh vegetables.",
    "He planted small tomatoes in a line near the wall.",
    "Don't step on the seeds, because they are very tiny.",
    "She brought a long hose because the soil was so dry.",
    "Don't pull that plant, because it is my first pumpkin.",
    "We put up a fence because rabbits visit us every night.",
    "Don't feed the rabbits any of our carrots.",
    "She drew a big sign because visitors ask many questions.",
    "Don't open the gate after school.",
    "He waters all the plants early on Monday morning.",
  ],
};

const BECAUSE = "because";
const DONT = "dont";

/** 견줄 낱말. 축약을 펴기 앞에 Don't 의 세 꼴을 하나로 모은다. */
export function lWordsOf(text: string): string[] {
  return normalizeForMatch(foldDont(text), []);
}
const foldDont = (text: string) =>
  text.replace(/\b(?:don['\u2018\u2019\u02bc]t|do\s+not|dont)\b/gi, DONT);

// ---- 한 판의 셈 ----

/** 말해진 수와 그 자리에 적힌 수. */
export type LPair = { said: number; wrote: number };
/**
 * 눈여겨보는 낱말의 셈. inWritten 은 적힌 문장 안에서 말해진 수다(문장째 놓친 것과 가른다). 그 가운데 빠진 것은 둘로 나눈다: only 는 바로 앞뒤 낱말이
 * 모두 적혔는데 그 낱말만 없는 수, near 는 앞이나 뒤의 낱말도 함께 빠진 수(이어 붙이는 틈처럼 한 토막이 빠진 것). 앞뒤는 문장 안에서만 본다.
 */
export type LWordCount = LPair & {
  inWritten: number;
  only: number;
  near: number;
};
export type LCount = {
  /** 글의 낱말. */
  words: LPair;
  /** 문장. 눈여겨보는 낱말(because · Don't · 첫 낱말)을 뺀 나머지가 절반 넘게 적혔으면 적힌 문장이다. */
  sentences: LPair;
  because: LWordCount;
  dont: LWordCount;
  /** 문장의 첫 낱말. */
  firsts: LWordCount;
  /** 첫 낱말이 빠진 문장의 번호(1부터). */
  missedFirsts: number[];
};

type Mark = { word: string; matched: boolean };

const marksOf = (sentences: readonly string[], heard: string): Mark[] =>
  matchedTargetWords(foldDont(sentences.join(" ")), foldDont(heard), {
    homophones: [],
    nameSlot: "any-word",
  });
const pairOf = (list: readonly { matched: boolean }[]): LPair => ({
  said: list.length,
  wrote: list.filter((m) => m.matched).length,
});

export function lCountOf(sentences: readonly string[], heard: string): LCount {
  const marks = marksOf(sentences, heard);
  let at = 0;
  const lines = sentences.map((sentence) => {
    const own = marks.slice(at, at + lWordsOf(sentence).length);
    at += own.length;
    const rest = pairOf(
      own.filter((m, i) => i > 0 && m.word !== BECAUSE && m.word !== DONT),
    );
    return { own, matched: rest.wrote * 2 > rest.said };
  });
  const countOf = (picks: (mark: Mark, i: number) => boolean): LWordCount => {
    const all = lines.flatMap(({ own, matched: written }) =>
      own.flatMap((mark, i) => {
        if (!picks(mark, i)) return [];
        // 문장 끝의 바깥은 빠진 것으로 보지 않는다
        const alone =
          own[i - 1]?.matched !== false && own[i + 1]?.matched !== false;
        return [{ matched: mark.matched, written, alone }];
      }),
    );
    const inside = all.filter((m) => m.written);
    const missed = inside.filter((m) => !m.matched);
    const only = missed.filter((m) => m.alone).length;
    return {
      ...pairOf(all),
      inWritten: inside.length,
      only,
      near: missed.length - only,
    };
  };
  return {
    words: pairOf(marks),
    sentences: pairOf(lines),
    because: countOf((m) => m.word === BECAUSE),
    dont: countOf((m) => m.word === DONT),
    firsts: countOf((_, i) => i === 0),
    missedFirsts: lines.flatMap(({ own }, i) =>
      own[0]?.matched ? [] : [i + 1],
    ),
  };
}

/**
 * 받아 적힌 글에서 끝난 문장의 수. 앞에서 이미 끝난 문장(from) 뒤의 문장 가운데 끝 낱말이 적힌 가장 뒤의 것까지 끝난 것으로 본다(끝 낱말이 잘못
 * 적힌 문장은 다음 문장이 끝날 때 함께 지난다).
 */
export function lEndedOf(
  sentences: readonly string[],
  heard: string,
  from: number,
): number {
  const words = new Set(lWordsOf(heard));
  const last = sentences.findLastIndex(
    (sentence, i) => i >= from && words.has(lWordsOf(sentence).at(-1) ?? ""),
  );
  return Math.max(from, last + 1);
}

/** 읽은 글과 맞지 않아도 그대로 남기는 낱말: because 와 Don't 가 잘려 적힌 꼴. */
const NEAR_WORDS: ReadonlySet<string> = new Set([
  "cause",
  "cuz",
  "do",
  "not",
  "don",
  "be",
]);

/**
 * 보내고 남길 받아 적힌 글. 읽은 글과 차례가 맞은 낱말만 그대로 두고 나머지는 * 로 바꾼다: 서버 로그에는 곁에 있는 사람의 말 원문을 남기지 않는다
 * (probe-log 의 redactLogBody 와 같은 까닭).
 */
export function lShownOf(sentences: readonly string[], heard: string): string {
  const matched = marksOf(sentences, heard).filter((m) => m.matched);
  let next = 0;
  return lWordsOf(heard)
    .map((word) => {
      if (word === matched[next]?.word) {
        next += 1;
        return word;
      }
      return NEAR_WORDS.has(word) ? word : "*";
    })
    .join(" ");
}

// ---- 방식마다 모은 표 ----

/** 판을 버린 까닭: 화면이 가려짐 · 정한 때에 시작하지 못함 · 멈춤을 누름. */
export type LDrop = "hidden" | "late" | "stopped";
/** 표에 드는 한 판의 몫. */
export type LTally = {
  way: LWay;
  drop: LDrop | null;
  /** 결과가 하나도 오지 않았는가(통째로 놓친 판). */
  none: boolean;
  /** 정한 창이 다 가기 앞에 듣기가 끝났는가(수업이면 그 답이 거기서 끝난다). 문장마다 끝내는 방식 다는 늘 거짓이다. */
  cut: boolean;
  count: LCount;
  lastMs: number | null;
  opens: number;
  selfEnds: number;
  errors: Record<string, number>;
};
export type LSummary = {
  way: LWay;
  /** 끝까지 돈 판 · 버린 판 · 끝까지 돈 판 가운데 통째로 놓친 판. */
  plates: number;
  dropped: number;
  none: number;
  /** 끝까지 돈 판 가운데 듣기가 도중에 끝나 우리가 다시 연 판. */
  cut: number;
  /** 아래 다섯은 통째로 놓친 판을 뺀 합이다. */
  words: LPair;
  sentences: LPair;
  because: LWordCount;
  dont: LWordCount;
  firsts: LWordCount;
  /** 마지막 결과가 온 때의 가운뎃값(판 시작부터 ms). */
  lastMs: number | null;
  /** 아래 셋은 끝까지 돈 모든 판의 합이다. */
  opens: number;
  selfEnds: number;
  errors: Record<string, number>;
};

const medianOf = (values: readonly number[]): number | null => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? null;
};

export function lSummaryOf(plates: readonly LTally[]): LSummary[] {
  return L_WAYS.map((way) => {
    const mine = plates.filter((p) => p.way === way);
    const whole = mine.filter((p) => p.drop === null);
    const heard = whole.filter((p) => !p.none);
    const total = (of: (count: LCount) => number) =>
      heard.reduce((sum, p) => sum + of(p.count), 0);
    const pair = (key: "words" | "sentences"): LPair => ({
      said: total((c) => c[key].said),
      wrote: total((c) => c[key].wrote),
    });
    const word = (key: "because" | "dont" | "firsts"): LWordCount => ({
      said: total((c) => c[key].said),
      wrote: total((c) => c[key].wrote),
      inWritten: total((c) => c[key].inWritten),
      only: total((c) => c[key].only),
      near: total((c) => c[key].near),
    });
    const errors: Record<string, number> = {};
    for (const plate of whole) {
      for (const [name, times] of Object.entries(plate.errors)) {
        errors[name] = (errors[name] ?? 0) + times;
      }
    }
    return {
      way,
      plates: whole.length,
      dropped: mine.length - whole.length,
      none: whole.length - heard.length,
      cut: whole.filter((p) => p.cut).length,
      words: pair("words"),
      sentences: pair("sentences"),
      because: word("because"),
      dont: word("dont"),
      firsts: word("firsts"),
      lastMs: medianOf(heard.flatMap((p) => p.lastMs ?? [])),
      opens: whole.reduce((sum, p) => sum + p.opens, 0),
      selfEnds: whole.reduce((sum, p) => sum + p.selfEnds, 0),
      errors,
    };
  });
}
