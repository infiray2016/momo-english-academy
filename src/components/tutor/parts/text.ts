import type { AskRoute, SceneStage, SortStage } from "./scene-types";
import type { Gloss, Stage, Verdict } from "./types";

/** 글자 견줌: 대소문자 · 구두점 · 겹친 빈칸을 고르게 한다. */
export const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:"“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export const same = (a: string, b: string) => plain(a) === plain(b);
const wordsOf = (text: string) => plain(text).split(" ").filter(Boolean);

/** 낱말의 바뀐 꼴까지 같은가(wake · wakes · waking). */
export function isFormOf(word: string, base: string) {
  const w = plain(word);
  const b = plain(base);
  if (w === b) return true;
  const stem = b.replace(/e$/, "");
  return [
    `${b}s`,
    `${b}es`,
    `${b}ed`,
    `${b}ing`,
    `${stem}ed`,
    `${stem}ing`,
    `${b.replace(/y$/, "")}ies`,
    `${b}'s`,
  ].includes(w);
}

export type Piece = {
  text: string;
  /** 낱말이 시작하는 자리(글자 번호). 화면의 key 로 쓴다. */
  at: number;
  gloss: Gloss | null;
};

/** 문장을 빈칸으로 가른 조각. 낱말 목록의 말(두 낱말짜리 포함)은 한 조각으로 묶는다. */
export function piecesOf(text: string, glossary: readonly Gloss[]): Piece[] {
  const found = [...text.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    at: m.index,
  }));
  const out: Piece[] = [];
  let i = 0;
  while (i < found.length) {
    const hit = glossary
      .map((g) => ({ g, parts: wordsOf(g.en) }))
      .filter(
        ({ parts }) =>
          parts.length > 0 &&
          parts.every((p, k) => {
            const w = found[i + k];
            return w !== undefined && isFormOf(w.text, p);
          }),
      )
      .sort((a, b) => b.parts.length - a.parts.length)[0];
    const size = hit?.parts.length ?? 1;
    out.push({
      text: found
        .slice(i, i + size)
        .map((w) => w.text)
        .join(" "),
      at: found[i].at,
      gloss: hit?.g ?? null,
    });
    i += size;
  }
  return out;
}

/** 문장에서 색으로 가를 낱말이 시작하는 자리들. 두 낱말로 된 말은 이어져 있을 때 낱말마다 칠한다. 화면과 장면 검사가 함께 쓴다. */
export function tonedAt(text: string, focus: readonly string[]): Set<number> {
  const found = [...text.matchAll(/\S+/g)];
  const words = found.map((m) => plain(m[0]));
  const at = new Set<number>();
  for (const parts of focus.map(wordsOf))
    for (const i of words.keys())
      if (parts.length > 0 && parts.every((p, k) => words[i + k] === p))
        for (const k of parts.keys()) at.add(found[i + k].index);
  return at;
}

/** 낱말과 그 뒤의 구두점을 가른다. */
export function splitTail(text: string): [string, string] {
  const m = /^(.*?)([.,!?;:"”]*)$/.exec(text);
  return m ? [m[1], m[2]] : [text, ""];
}

// ── 글 알아보기 ──
// match 의 말은 다음처럼 견준다. 준비된 말만 알아보는 겉 견줌이고, 뜻을 이해하는 것이 아니다.
//   한국어가 든 말      그 글자가 들어 있는가
//   영어 낱말 하나      그 낱말이나 뒤에 붙은 꼴(arrive · arrives)이 있는가. 낱말의 일부(great 안의 eat)는 보지 않는다
//   영어 낱말 여럿      그 낱말들이 그대로 이어서 있는가. * 는 아무 낱말 하나, <one> 같은 것은 아래 낱말 묶음의 하나
//   ^말 · 말$           글이 이 말로 시작하는가 · 끝나는가
//   =문장               글 전체가 이 문장인가(am · is · are 와 a · the, 하는 일 낱말 끝의 s 가 빠지거나 달라도 같은 말로 본다)
//   말 & 말 · !말       둘 다 있는가 · 없는가
//   ? · NO              묻는 글인가 · 아니라는 말이 있는가
//   TWO · OTHER_LIKES   누가 하는지가 둘(and)인가 · 다른 한 사람이 좋아한다는 한국어인가
//   OTHER_KO            나 말고 다른 사람을 앞세운 한국어인가(수지는 … · 내 친구는 …)

const DO =
  "play like go read draw eat drink watch study sing run work cook dance write walk sleep make swim ride take come wake clean listen help love have do get teach wash buy call see meet visit use want need open close start stop stay sit stand talk speak tell say send bring give find feel think know learn practice exercise travel drive fly climb jump kick throw catch cut bake build paint relax shop smile laugh cry wear keep feed carry hike skate ski surf jog chat enjoy hate hug wait try collect finish bark move live".split(
    " ",
  );
const withS = (word: string) =>
  word === "have"
    ? "has"
    : /[^aeiou]y$/.test(word)
      ? `${word.slice(0, -1)}ies`
      : /(s|x|ch|sh|o)$/.test(word)
        ? `${word}es`
        : `${word}s`;
const DOES = DO.map(withS);
const KIN =
  "mom mommy mother dad daddy father brother sister grandma grandmother grandpa grandfather uncle aunt cousin teacher baby son daughter husband wife dog puppy cat".split(
    " ",
  );
const ADJ =
  "kind funny special nice smart tall short cute cool happy sad tired hungry thirsty fine good great okay ok strong fast pretty quiet shy brave friendly famous clever honest busy angry sleepy excited bored sick scared nervous worried lonely beautiful handsome young old lovely sweet loud lazy active creative popular warm cheerful calm".split(
    " ",
  );
/** 친구 · 가족이 아닌 다른 한 사람. */
const PERSON =
  "classmate roommate neighbor neighbour boyfriend girlfriend partner boss coach doctor nurse boy girl man woman person buddy pal niece nephew".split(
    " ",
  );
/** 한 사람의 이름이나 낱말로 볼 수 없는 것(여럿 · 나와 너 · 이음말 · 사람이 아닌 것). 이 밖의 모르는 낱말은 이름일 수 있다고 본다. */
const NOT_WHO = new Set([
  ..."i you we they me us them and or but so because if a an the my your his her our their to of at in on for with from by some many much two three no not don't dont doesn't doesnt can't cant cannot can will am is are be was were do does did who what where when why how".split(
    " ",
  ),
  ..."people children kids men women family everyone everybody nobody someone both all it this that these those there here".split(
    " ",
  ),
  ..."name today tomorrow yesterday now monday tuesday wednesday thursday friday saturday sunday morning night weather time school home class math english science music art soccer tennis baseball basketball game food lunch dinner breakfast pizza ramen book hobby birthday color movie".split(
    " ",
  ),
  ...ADJ,
  ...DO,
  ...DOES,
]);
const isWho = (word: string) =>
  /^[a-z]+$/.test(word) &&
  !NOT_WHO.has(word) &&
  (!word.endsWith("s") || /^(always|sometimes|james|chris)$/.test(word));
const WORDS: Record<string, (word: string) => boolean> = {
  "*": () => true,
  /** 다른 한 사람: 친구 · 가족 · he · she. */
  "<one>": (w) => ["friend", "he", "she", ...KIN, ...PERSON].includes(w),
  "<kin>": (w) => KIN.includes(w),
  /** 친구가 아닌 다른 사람(동물은 빼고). */
  "<human>": (w) =>
    PERSON.includes(w) ||
    (KIN.includes(w) && !["dog", "puppy", "cat"].includes(w)),
  /** 이름일 수 있는 모르는 낱말. */
  "<who>": (w) => isWho(w) && !KIN.includes(w),
  "<do>": (w) => DO.includes(w),
  "<does>": (w) => DOES.includes(w),
  "<adj>": (w) => ADJ.includes(w),
};

const HANGUL = /[가-힣]/;
/** 's 가 is 를 줄인 것인가: he's · my friend's kind 는 그렇고, 뒤에 가진 것이 오는 my friend's dog 는 아니다. */
const isShortIs = (word: string, next = "") =>
  /^(he|she|it|that|this|there|here|what|who|where|how)$/.test(word) ||
  /^(a|an|the|my|not|very|so|really|too)$/.test(next) ||
  ADJ.includes(next);
/** 낱말로 가른다. 줄인 말은 풀고(i'm → i am), 한국어 토막은 사이를 끊는 것으로 남긴다. */
const tokensOf = (text: string) =>
  (plain(text).match(/[a-z0-9']+|[가-힣ㄱ-ㅎㅏ-ㅣ]+/g) ?? []).flatMap(
    (raw, i, all) => {
      const w = raw.replace(/^'+|'+$/g, "");
      if (w === "im") return ["i", "am"];
      const cut = /^([a-z]+)'(m|s|re)$/.exec(w);
      return cut && (cut[2] !== "s" || isShortIs(cut[1], all[i + 1]))
        ? [cut[1], { m: "am", s: "is", re: "are" }[cut[2]] ?? ""]
        : w
          ? [w]
          : [];
    },
  );

/** match 에 적는 '아니라는 말'의 이름. */
export const NO = "(아니라는 말)";
const NO_EN = new Set(
  "no not nope never nothing nobody none don't dont doesn't doesnt didn't didnt can't cant cannot isn't isnt aren't arent wasn't won't wont haven't hasn't hate hates dislike dislikes without".split(
    " ",
  ),
);
const NO_KO =
  /않|싫|말고|없|아니|별로|(^|\s)(못|안(?!녕|경|내|전|에|쪽|아|고|무|방|개|타|부))|못\s?(해|하|먹|가|쳐|불|그)|[^아돼]지\s?(마(?!리|음|당)|말)/;
/** 아니라거나 싫다는 말이 들어 있는가. */
export const isNo = (text: string) =>
  tokensOf(text).some((w) => NO_EN.has(w)) || NO_KO.test(plain(text));

/** match 에 적는 '두 사람 이야기'의 이름. */
export const TWO = "(두 사람)";
const VERBS = new Set([
  ...DO,
  ...DOES,
  ..."am is are was were be can can't cannot will do don't does doesn't did didn't".split(
    " ",
  ),
]);
/** 누가 하는지를 and 로 둘 이상 적었는가(Suji and Mina is …). 하는 말이 앞에 있는 and 는 문장이나 다른 것을 잇는 말이다. */
const isTwo = (text: string) =>
  tokensOf(text)
    .join(" ")
    .split(/ (?:but|because|so|when|if) /)
    .some((part) => {
      const words = part.split(" ");
      const at = words.indexOf("and");
      const verb = words.findIndex((w) => VERBS.has(w));
      return at > 0 && verb > at;
    });

/** match 에 적는 '다른 한 사람이 무엇을 좋아한다'는 한국어의 이름. */
export const OTHER_LIKES = "(다른 한 사람이 좋아함)";
/** 누가(나 · 우리 · 여럿 · 때를 말하는 낱말이 아닌 것)와 무엇을이 모두 있을 때만 알아본다. */
const LIKES_KO =
  /^(?:(?:우리|내|제|저희) )?(?!나|저|너|난 |전 |내가|제가|우리|저희|오늘|요즘|지금|이제|사실|원래|평소|모두|다들|가족)[가-힣]{0,7}[가-힣](?<!들|에|때|에서)(?:는|은|가|이) (?:[가-힣]+(?:을|를|기)|게임|축구|책|[가-힣]+는 (?:걸|거|것을)) ?좋아(?:해|한다|합니다|하는)/;
const isOtherLikes = (text: string) =>
  !isNo(text) &&
  !text.includes("?") &&
  !/[가-힣](?:랑|와|과|하고) /.test(plain(text).split("좋아")[0]) &&
  LIKES_KO.test(plain(text));

/** match 에 적는 '나 말고 다른 사람 이야기로 시작하는 한국어'의 이름. */
export const OTHER_KO = "(다른 사람 이야기)";
/** 나 · 우리나 때와 곳을 말하는 낱말, '친구가 없어요'의 친구는 다른 사람을 앞세운 것이 아니다. */
const ABOUT_OTHER =
  /^(?:(?:우리|내|제|저희) )?(?!(?:나|저|내|제|우리|저희)(?:는|도|만|가) |(?:오늘|요즘|지금|이제|아직|사실|원래|여기|학교|학원|반)(?:은|는|이|가|도) |친구(?:가|는|도) (?:(?!친구)[가-힣]+ )?없)[가-힣]+(?<!에|에서|때)(?:은|는|이|가|도) /;

/** 뜻이 바뀌지 않고 빠지거나 더해질 수 있는 낱말. */
const LOOSE = new Set(["am", "is", "are", "be", "a", "an", "the"]);
const koreanOf = (text: string) =>
  plain(text)
    .replace(/정말|진짜|아주|너무|조금|매우|오늘|지금|좀/g, "")
    .replace(/[^가-힣a-z0-9]/g, "");
/** 글 전체가 이 문장과 같은 말인가. 모르는 낱말이 하나라도 더 있으면 아니다. */
function isWhole(text: string, sentence: string) {
  if (text.includes("?")) return false;
  if (HANGUL.test(sentence)) return koreanOf(text) === koreanOf(sentence);
  if (HANGUL.test(text)) return false;
  const said = tokensOf(text);
  // is my friend kind 처럼 묻는 차례이면 같은 말이 아니다
  if (said.length > 2 && ["am", "is", "are"].includes(said[0])) return false;
  const mine = said.filter((w) => !LOOSE.has(w));
  const want = tokensOf(sentence).filter((w) => !LOOSE.has(w));
  return (
    mine.length === want.length &&
    want.every((w, i) => w === mine[i] || w === withS(mine[i]))
  );
}

/** 영어 낱말들이 이어서 있는가. 낱말 하나면 바뀐 꼴도 받는다(두 글자까지의 짧은 말은 그대로만). */
function hasWords(text: string, match: string) {
  const isStart = match.startsWith("^");
  const isEnd = match.endsWith("$");
  const want = match
    .replace(/^\^|\$$/g, "")
    .trim()
    .split(/\s+/)
    .flatMap((w) => (w in WORDS ? [w] : tokensOf(w)));
  const said = tokensOf(text);
  const isSame = (w: string, m: string) =>
    WORDS[m]?.(w) ||
    w === m ||
    (want.length === 1 && m.length > 2 && w.startsWith(m) && isFormOf(w, m));
  if (want.length === 0) return false;
  return said.some(
    (_, at) =>
      (!isStart || at === 0) &&
      (!isEnd || at + want.length === said.length) &&
      at + want.length <= said.length &&
      want.every((m, k) => isSame(said[at + k], m)),
  );
}

/** 글에 match 의 말 하나가 있는가. */
export function hasMatch(text: string, match: string): boolean {
  if (match.includes(" & "))
    return match.split(" & ").every((m) => hasMatch(text, m.trim()));
  if (match === NO) return isNo(text);
  if (match === TWO) return isTwo(text);
  if (match === OTHER_LIKES) return isOtherLikes(text);
  if (match === OTHER_KO) return ABOUT_OTHER.test(plain(text));
  if (match === "?") return text.includes("?");
  if (match.startsWith("!")) return !hasMatch(text, match.slice(1));
  if (match.startsWith("=")) return isWhole(text, match.slice(1));
  if (HANGUL.test(match)) {
    if (match.startsWith("^")) return tokensOf(text)[0] === match.slice(1);
    if (match.endsWith("$"))
      return tokensOf(text).at(-1) === match.slice(0, -1);
    return plain(text).includes(plain(match));
  }
  return hasWords(text, match);
}

/** 쓴 글에 match 의 말이 들어 있는 첫 길. 없으면 other. 물어본 뒤의 글이면 그때의 길(askedTo)을 먼저 본다. */
export function routed(
  text: string,
  routes:
    | readonly { match: string[]; to: string; askedTo?: string | null }[]
    | null
    | undefined,
  other: string,
  isAsked = false,
) {
  const route = routes?.find((r) => r.match.some((m) => hasMatch(text, m)));
  return (isAsked && route?.askedTo) || (route?.to ?? other);
}

/** 이 물음에 준비된 답인가. '왜'는 그 수업의 영어 낱말과 함께 있을 때만 알아본다. */
export function isAskOf(ask: Pick<AskRoute, "match" | "why">, text: string) {
  if (ask.match.some((m) => hasMatch(text, m))) return true;
  const flat = plain(text);
  const english = flat.match(/[a-z']+/g) ?? [];
  return flat.includes("왜") && english.some((w) => ask.why?.includes(w));
}

type Build = NonNullable<Stage["build"]>;
const BLANK = /_{2,}/;

/** 문장 틀의 글 조각(빈칸 앞뒤). 틀이 없으면 빈칸 하나뿐인 틀로 본다. */
export const framePartsOf = (build: Build): string[] =>
  build.frameEn && BLANK.test(build.frameEn)
    ? build.frameEn.split(BLANK)
    : ["", ""];

/** 카드로 sentence 를 만드는 길: 빈칸마다 카드의 번호들. 만들 수 없으면 null. */
export function planOf(build: Build, sentence: string): number[][] | null {
  const target = wordsOf(sentence);
  const tiles = build.tiles.map(wordsOf);
  const parts = framePartsOf(build).map(wordsOf);
  const matches = (at: number, run: string[]) =>
    run.every((w, i) => target[at + i] === w);

  const fill = (
    blank: number,
    at: number,
    used: number[],
    here: number[],
  ): number[][] | null => {
    // 이 빈칸을 닫고 틀의 다음 글로 넘어가 본다
    const after = parts[blank + 1];
    if (here.length > 0 && matches(at, after)) {
      const next = at + after.length;
      if (blank + 2 === parts.length) {
        if (next === target.length) return [here];
      } else {
        const rest = fill(blank + 1, next, used, []);
        if (rest) return [here, ...rest];
      }
    }
    for (const [i, tile] of tiles.entries()) {
      if (used.includes(i) || tile.length === 0 || !matches(at, tile)) continue;
      const got = fill(blank, at + tile.length, [...used, i], [...here, i]);
      if (got) return got;
    }
    return null;
  };
  return matches(0, parts[0]) ? fill(0, parts[0].length, [], []) : null;
}

/** 빈칸마다 놓을 카드 수. */
export function slotCountsOf(build: Build): number[] {
  const plan = planOf(build, build.answerEn);
  if (plan) return plan.map((p) => p.length);
  const blanks = framePartsOf(build).length - 1;
  if (blanks > 1 || build.frameEn) return Array(blanks).fill(1);
  return [Math.min(build.tiles.length, wordsOf(build.answerEn).length)];
}

/** 놓인 카드로 만든 문장. 빈 자리는 건너뛴다. */
export function builtOf(build: Build, slots: readonly (number | null)[]) {
  const counts = slotCountsOf(build);
  const parts = framePartsOf(build);
  let at = 0;
  let text = parts[0];
  counts.forEach((n, blank) => {
    const cards = slots
      .slice(at, at + n)
      .flatMap((t) => (t === null ? [] : [build.tiles[t]]));
    at += n;
    text += ` ${cards.join(" ")} ${parts[blank + 1]}`;
  });
  return text
    .replace(/\s+/g, " ")
    .replace(/\s([.,!?])/g, "$1")
    .trim();
}

const isSorted = (stage: SortStage, answer: string) =>
  answer === stage.cards.map((c) => c.pile).join("|");

/** 앱의 판정. 정답이 없는 활동은 null. 카드 나누기의 답은 카드마다 놓은 무더기를 | 로 이은 글이다. */
export function judge(stage: SceneStage, answer: string): Verdict | null {
  if (stage.kind === "sort") return isSorted(stage, answer) ? "right" : "wrong";
  const answers =
    stage.kind === "find" && stage.find
      ? [stage.find.answerId]
      : stage.kind === "choose" && stage.choose
        ? [stage.choose.answer]
        : stage.kind === "build" && stage.build
          ? [stage.build.answerEn, ...stage.build.alsoOk]
          : stage.kind === "compare" && stage.compare?.answerWord
            ? [stage.compare.answerWord]
            : null;
  if (!answers) return null;
  return answers.some((a) => same(a, answer)) ? "right" : "wrong";
}

/** 같은 이름의 종이를 가르는 짧은 말. 정답은 쓰지 않는다. */
export function aboutOf(
  stage: SceneStage,
  title: string | undefined,
): { text: string; lang?: "en" } | null {
  switch (stage.kind) {
    case "write":
      return { text: stage.promptKo };
    case "sort":
      return { text: stage.askKo };
    case "talk":
      return { text: stage.topicKo };
    case "micHelp":
    case "recap":
      return null;
  }
  const { choose, build, compare, speak, note } = stage;
  if (stage.find) return { text: stage.find.ofKo ?? stage.find.questionKo };
  if (choose && !choose.stemEn) return { text: choose.stemKo };
  if (title) return { text: title, lang: "en" };
  if (choose) return { text: choose.options.join(" · "), lang: "en" };
  if (compare) return { text: compare.focus.join(" · "), lang: "en" };
  if (build?.meaningKo) return { text: build.meaningKo };
  if (speak?.mode === "answer")
    return speak.questionKo ? { text: speak.questionKo } : null;
  if (speak?.modelEn) return { text: speak.modelEn, lang: "en" };
  if (note) return { text: note.linesKo[0] ?? "" };
  return null;
}

export const AREA_LABEL = {
  reading: "읽기",
  writing: "쓰기",
  speaking: "말하기",
  talk: "회화",
  lesson: "수업",
} as const;
