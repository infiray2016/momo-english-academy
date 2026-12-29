// 끝 화면의 첫 모습(세 덩이)을 만드는 순수 함수. 서버가 기록에서 센 것만 옮기고, 잘했는지나 아는지를 말하지 않는다.

import type {
  LiveHelp,
  LivePart,
  LiveRecap,
  LiveRecapItem,
  LiveTally,
  LiveTrailItem,
} from "@/core/tutor/reading/contract";
import { TAPPED_KO } from "./papers";
import { STAGES } from "./parts/stages/table";

/** 활동의 이름. 쓰는 활동은 종이에 보인 이름을 쓴다(papers.ts 가 모두 자기 말로 적는 종이로 놓는다). */
const nameOf = (kind: LiveRecapItem["kind"]) =>
  kind === "write" ? "내 말로 설명하기" : STAGES[kind].label;
/** 넘겨 보기만 한 종이의 이름. 앱은 종이를 펴고 넘기는 단추('계속해요' · '다 봤어요')를 누른 것만 알므로 읽거나 견주었다고 하지 않는다. */
const TURNED_KO: Partial<Record<LiveRecapItem["kind"], string>> = {
  story: "이야기",
  note: "선생님 쪽지",
  compare: "비교하기",
};

/** 이름과 횟수(처음 나온 차례대로). */
type Count = { nameKo: string; count: number };
/** 활동 묶음 하나에서 한 것. */
export type Did = {
  /** 답을 낸 활동. '모르겠어요'는 한 것으로 세지 않는다. */
  kinds: Count[];
  /** 도움 없이 맞힌 물음. 긴 글의 수업에서만 적는다. */
  alone: string[];
  /** 앞에서 도움을 받고 맞힌 물음. 끝내지 못한 것(again)과 갈라 적는다. */
  helped: string[];
  /** helped 가운데 그 문제가 놓이기 전에 배운 것만으로 맞힌 물음(isTaught). 긴 글의 수업에서는 도움을 받은 것과 갈라 적는다. */
  taught: string[];
  /** 넘기는 단추만 누른 종이. 한 종이에서 여러 번 넘겼어도 한 번으로 센다. */
  turned: Count[];
  /** 아이가 만들거나 쓴 문장 그대로. */
  made: string[];
};
export type RecapParts = {
  storyTitle: string | null;
  did: Did & {
    /** '선생님께 쓰기' 칸에 쓴 말 그대로. */
    talks: string[];
    /** 선생님이 내어 준 말 가운데 눌러서 보낸 말. */
    tapped: string[];
    /** 선생님이 짚어 준 낱말과 표현. 짚어 주었다는 사실이고, 익혔다는 뜻이 아니다. */
    explained: string[];
  };
  /**
   * 끝내 맞히지 못한 물음(활동마다 마지막 결과로 본다) · 하다가 만 활동 · 응답을 받지 못한 것만 든다. 맞힌 물음은 도움을 받았거나 응답이 없었어도 넣지 않는다.
   * 고르는 규칙은 선생님에게 미리 알리는 글(live1-record.ts 의 againTextOf)과 같아야 한다. 이쪽을 바꾸면 그쪽도 바꾼다.
   * 같은 물음은 한 번만 적는다. isNoReply 이면 선생님의 응답을 받지 못한 것이다.
   * ask: 활동의 물음 · talk: 선생님께 쓴 말 · tap: 눌러서 보낸 말 · unfinished: 하다가 만 활동의 물음
   */
  again: {
    text: string;
    kind: "ask" | "talk" | "tap" | "unfinished";
    isNoReply: boolean;
  }[];
};

/**
 * 끝 종이에 줄로 적을 활동. 넘긴 걸음은 보기만 하는 종이를 처음 넘긴 것만 남긴다.
 * 선생님의 말을 듣고 같은 종이에서 '계속해요'를 다시 누른 것과, 이미 한 활동에서 누른 것은 새로 한 활동이 아니다.
 */
export function didItemsOf<T extends Pick<LiveRecapItem, "turn">>(
  items: readonly T[],
  trail: readonly LiveTrailItem[],
): T[] {
  const sheets = new Set<string>();
  const again = new Set<number>();
  for (const { turn, desk, deskPutAt, given } of trail) {
    if (given.kind !== "seen") continue;
    const sheet = `${desk.id}#${deskPutAt}`;
    if (!desk.isViewOnly || sheets.has(sheet)) again.add(turn);
    sheets.add(sheet);
  }
  return items.filter((i) => !again.has(i.turn));
}

function countsOf(names: readonly string[]): Count[] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([nameKo, count]) => ({ nameKo, count }));
}

/** 아이에게 보이는 '하다가 만 활동'. 누르기 전에 바뀐 쪽지와 견주기는 아이가 하다가 만 것이 아니라서 뺀다(검증 띠에는 남는다). */
export const leftOf = ({ unfinished }: Pick<LiveRecap, "unfinished">) =>
  unfinished.filter((u) => !u.isSwapped);

/** 쓴 글에 보인 글이 들어 있을 때(글자가 같은 때도 든다) 아이에게 보이는 사실. 보고 썼는지는 앱이 모르므로 말하지 않고, 들어 있는 글을 찾지 못했거나 견주지 않았으면 null 이다. */
export const writtenKoOf = ({
  written,
}: Pick<LiveRecapItem, "written">): string | null =>
  written?.match === "now"
    ? "화면에 보이던 글이 들어 있어요"
    : written?.match === "earlier"
      ? "앞에서 본 글이 들어 있어요"
      : null;

/** 펴 본 뜻의 영어. 낱말이면 그 낱말이고, 문장이면 펼 때 보인 글에서 찾는다(같은 활동이 나중에 다른 글과 함께 다시 놓일 수 있다). 찾지 못하면 문장의 id 를 준다. */
export const peekedEnOf = (
  { turn, peeked }: Pick<LiveRecapItem, "turn" | "peeked">,
  trail: readonly LiveTrailItem[],
): string[] => {
  const lines = (peeked ?? []).map((peek) => {
    const { deskId, sentenceId, word, afterTurn = turn, waiting } = peek;
    if (word) return word;
    // 펼 때 책상에 있던 활동의 걸음은 늦어도 바로 다음 차례다. 답을 기다리는 동안에는 그 입력의 걸음까지다
    const until = Math.min(turn, waiting ? afterTurn : afterTurn + 1);
    const story = trail.findLast((s) => s.turn <= until && s.desk.id === deskId)
      ?.desk.story;
    return story?.sentences.find((s) => s.id === sentenceId)?.en ?? sentenceId;
  });
  return [...new Set(lines)];
};

/** 앞선 도움이 답에 닿는 뜻을 펴 본 것뿐인가. 도움을 모르거나 없으면 아니다. */
export const hasOnlyPeeks = ({
  helps,
}: Pick<LiveRecapItem, "helps">): boolean =>
  Boolean(helps?.length && helps.every((h) => h.kind === "peeked"));
/** 도움이 답에 닿는 뜻을 펴 본 것뿐인 답인가. 선생님의 말에 답이 보였거나 다른 도움이 섞였으면 아니다. */
export const isPeekOnly = (
  item: Pick<LiveRecapItem, "outcome" | "answerShown" | "helps">,
): boolean =>
  item.outcome === "aided" && !item.answerShown && hasOnlyPeeks(item);

/** 선생님이 먼저 한 도움. 아이가 틀리거나 모른다고 하거나 묻거나 뜻을 편 것은 들지 않는다. */
const BY_TEACHER: ReadonlySet<LiveHelp["kind"]> = new Set([
  "told",
  "shown",
  "pointed",
  "helped",
]);
/**
 * 앞선 도움이 선생님이 먼저 한 것뿐이고, 선생님의 말(told)이나 종이(shown)에 그 문장의 말이 먼저 나온, 맞힌 답인가.
 * 틀리거나 모른다고 한 뒤의 도움과 갈라 적는 데 쓴다. 낱말 하나만 나와도 남으므로 그 문장을 읽어 주거나 가르쳤다는 뜻은 아니다.
 * helped · pointed 뿐이면 그 문장의 말이 나왔는지 알 수 없어 들지 않는다.
 */
export const isSaidFirst = ({
  outcome,
  helps,
}: Pick<LiveRecapItem, "outcome" | "helps">): boolean =>
  outcome === "aided" &&
  Boolean(
    helps?.every((h) => BY_TEACHER.has(h.kind)) &&
      helps.some((h) => h.kind === "told" || h.kind === "shown"),
  );
/**
 * 그 문제가 놓이기 전에 배운 것만으로 맞힌 답인가(긴 글의 수업에서 쓴다). 앞선 도움이 모두 다른 활동에서 있었고, 그 가운데 선생님이 해 준 것이 있으면 그렇다.
 * 그 문제가 놓인 뒤에 틀리거나 모른다고 하거나 물은 것, 그 문제를 푸는 동안 뜻을 펴 본 것, 답이 선생님의 말에 보인 채로 한 것은 들지 않는다.
 */
export const isTaught = ({
  deskId,
  outcome,
  answerShown,
  helps,
}: Pick<
  LiveRecapItem,
  "deskId" | "outcome" | "answerShown" | "helps"
>): boolean =>
  outcome === "aided" &&
  !answerShown &&
  Boolean(
    helps?.length &&
      helps.every((h) => h.deskId !== deskId && h.kind !== "peeked") &&
      helps.some((h) => BY_TEACHER.has(h.kind)),
  );

/** 더 긴 말에 그대로 든 말을 뺀다('wasn't any oil'이 있으면 'wasn't any'). 긴 글의 수업에서는 짚어 준 말이 많아 겹쳐 적힌다. */
export const withoutParts = (words: readonly string[]): string[] => {
  const spaced = (text: string) => ` ${text.toLowerCase()} `;
  return words.filter(
    (word) =>
      !words.some(
        (other) =>
          other.length > word.length && spaced(other).includes(spaced(word)),
      ),
  );
};

const isRight = (outcome: LiveRecapItem["outcome"] | undefined) =>
  outcome === "unaided" || outcome === "aided";
/** 활동마다 처음 맞힌 결과(서버의 셈 totals 와 같다). */
export function rightsOf(items: readonly LiveRecapItem[]): LiveRecapItem[] {
  const rights = new Map<string, LiveRecapItem>();
  for (const item of items)
    if (isRight(item.outcome) && !rights.has(item.deskId))
      rights.set(item.deskId, item);
  return [...rights.values()];
}

/**
 * 선생님께 간 말(recap.talks)을 자판으로 쓴 것과 눌러서 보낸 것으로 가른다. talks 에는 글만 있어, 같은 차례로 선 걸음에서 어느 쪽인지 찾는다.
 * 걸음이 없거나 표시가 없는 지난 기록의 말은 모두 쓴 말이다.
 */
export function saidPartsOf(
  talks: readonly string[],
  trail: readonly LiveTrailItem[],
): { talks: string[]; tapped: string[] } {
  const steps = trail.flatMap(({ given }) =>
    given.kind === "talk" ? [given] : [],
  );
  const parts = { talks: [] as string[], tapped: [] as string[] };
  let at = 0;
  for (const text of talks) {
    const found = steps.findIndex((s, i) => i >= at && s.text === text);
    if (found >= 0) at = found + 1;
    parts[steps[found]?.isOffer ? "tapped" : "talks"].push(text);
  }
  return parts;
}

/** 글로 쓴 것과 눌러서 보낸 말의 셈(13절 C325). 0 인 것과, 이 칸이 생기기 전의 기록에서는 적지 않는다. 적지 않고 넘긴 것은 못한 것이 아니다. */
export function tapLinesOf({
  writes,
  offerTaps,
}: Pick<LiveRecap, "writes" | "offerTaps">): string[] {
  const lineOf = (counts: [string, number | undefined][]) =>
    counts
      .flatMap(([ko, count]) => (count ? [`${ko} ${count}번`] : []))
      .join(" · ");
  return [
    lineOf([
      ["내 말로 적은 것", writes?.written],
      ["적지 않고 넘어간 것", writes?.skipped],
    ]),
    lineOf([[TAPPED_KO, offerTaps]]),
  ].filter(Boolean);
}

type Written = NonNullable<LiveRecapItem["written"]>;
const MATCH_KO: Record<Written["match"], string> = {
  now: "쓸 때 화면에 보이던 글이 들어 있음",
  earlier: "앞에서 보인 글이 들어 있음",
  none: "들어 있는 글을 찾지 못함",
};
const FROM_KO: Record<NonNullable<Written["at"]>["from"], string> = {
  say: "선생님의 말",
  paper: "종이의 글",
  ask: "종이의 물음",
  tap: "눌러야 보이는 뜻. 눌렀는지는 모름",
};
const OVERLAP_KO: Record<keyof Written["overlap"], string> = {
  now: "보이던 글",
  earlier: "앞에서 보인 글",
  tap: "눌러야 보이는 뜻",
};
/** 편 뜻을 화면이 알린 기록(peeked 가 있음)에서는 아이가 실제로 편 문장의 뜻만 tap 으로 온다. */
const OPENED_KO = "눌러서 편 뜻";
const whereOf = (
  { turn, deskId, from, text }: NonNullable<Written["at"]>,
  isTold: boolean,
) =>
  `${[`차례 ${turn}`, deskId, isTold && from === "tap" ? OPENED_KO : FROM_KO[from]].filter(Boolean).join(" ")}: "${text}"`;
/** 검증 띠에 적는 쓴 글의 견줌과 글자 겹침. 겹침은 수만 적고 판정하지 않는다. 글로 쓴 것이 아니면 null. */
export function writtenNoteOf({
  kind,
  childText,
  written,
  peeked,
}: Pick<LiveRecapItem, "kind" | "childText" | "written" | "peeked">):
  | string
  | null {
  if (kind !== "write" || childText === null) return null;
  if (written === undefined) return "견줌을 적지 않던 때의 기록";
  if (written === null) return "짧아서 견주지 않음";
  const { match, at, overlap } = written;
  const isTold = peeked != null;
  const shares = (["now", "earlier", "tap"] as const).map((key) => {
    const most = overlap[key];
    const nameKo = isTold && key === "tap" ? OPENED_KO : OVERLAP_KO[key];
    return `${nameKo} ${most ? `${Math.round(most.share * 100)}%(${whereOf(most, isTold)})` : "0%"}`;
  });
  return `${MATCH_KO[match]}${at ? `(${whereOf(at, isTold)})` : ""} · 글자 겹침 ${shares.join(", ")}`;
}

/** 활동마다 마지막 결과. 맞힌 뒤에 다시 놓여 틀린 활동은 맞힌 물음이 아니다. */
function endsOf(items: readonly LiveRecapItem[]) {
  const ends = new Map<string, LiveRecapItem["outcome"]>();
  for (const item of items)
    if (item.outcome !== null) ends.set(item.deskId, item.outcome);
  return ends;
}
/** 도움 없이(unaided) 또는 도움을 받고(aided) 맞힌 활동. 고르는 규칙은 서버의 셈(live1-record.ts 의 tallyOf)과 같다. */
function rightIn(
  items: readonly LiveRecapItem[],
  outcome: "unaided" | "aided",
): LiveRecapItem[] {
  const ends = endsOf(items);
  return rightsOf(items).filter(
    (i) => i.outcome === outcome && isRight(ends.get(i.deskId)),
  );
}
/** 한 묶음(items)의 활동 가운데 배운 것만으로 맞힌 것의 수. 서버의 셈처럼 맞힌 결과와 마지막 결과를 수업 전체(all)에서 찾는다. */
export const taughtIn = (
  items: readonly LiveRecapItem[],
  all: readonly LiveRecapItem[],
) => {
  const own = new Set(items.map((i) => i.deskId));
  return rightIn(all, "aided").filter((i) => own.has(i.deskId) && isTaught(i))
    .length;
};
function didOf(
  items: readonly LiveRecapItem[],
  trail: readonly LiveTrailItem[],
): Did {
  // 보기만 한 활동은 종류가 아니라 넘기는 단추를 누른 걸음으로 안다. 견주기는 답하는 것과 보기만 하는 것이 다 있다
  const seen = new Set(
    trail.flatMap((s) => (s.given.kind === "seen" ? [s.turn] : [])),
  );
  const answered = items.filter((i) => i.childText !== null);
  const turned = didItemsOf(items, trail).filter((i) => seen.has(i.turn));
  const helped = rightIn(items, "aided");
  const asksOf = (list: readonly LiveRecapItem[]) => [
    ...new Set(list.map((i) => i.askKo)),
  ];
  return {
    kinds: countsOf(answered.map((i) => nameOf(i.kind))),
    alone: asksOf(rightIn(items, "unaided")),
    helped: asksOf(helped),
    taught: asksOf(helped.filter(isTaught)),
    turned: countsOf(turned.map((i) => TURNED_KO[i.kind] ?? nameOf(i.kind))),
    made: items.flatMap(({ kind, childText }) =>
      (kind === "build" || kind === "write") && childText !== null
        ? [childText]
        : [],
    ),
  };
}

type Asks = NonNullable<LiveRecap["asks"]>;
type Practice = NonNullable<LiveRecap["practices"]>[number];
/** 수업의 자리로 가른 활동(13절 C333). 앞에서부터 배우면서 · 이야기 확인 · 더 푼 묶음 · 마친 뒤에 묶음 밖에서 한 것이다. */
export type RecapGroup<T> = { items: T[] } & (
  | { kind: "teach" | "check" | "after"; practice: null }
  | { kind: "practice"; practice: Practice }
);
/** 자리마다의 활동. 활동이 없는 자리도 빈 채로 준다. 자리를 적지 않던 지난 기록이면 null. */
export function groupsIn<T extends Pick<LiveRecapItem, "part">>(
  { base, practices = [] }: Pick<LiveRecap, "base" | "practices">,
  items: readonly T[],
): RecapGroup<T>[] | null {
  if (!base) return null;
  const itemsOf = (kind: LivePart["kind"], no?: number) =>
    items.filter(({ part = { kind: "teach" } }) =>
      part.kind === "practice"
        ? kind === "practice" && part.no === no
        : part.kind === kind,
    );
  return [
    { kind: "teach", practice: null, items: itemsOf("teach") },
    { kind: "check", practice: null, items: itemsOf("check") },
    ...practices.map((practice) => ({
      kind: "practice" as const,
      practice,
      items: itemsOf("practice", practice.no),
    })),
    { kind: "after", practice: null, items: itemsOf("after") },
  ];
}
/** 선생님께 쓴 말에서 맺은 뒤의 질문을 뺀 것. 질문은 talks 의 뒤쪽에 있어, 같은 글이 여럿이면 뒤의 것을 뺀다. */
export function talksBesideAsks(
  talks: readonly string[],
  asks: Asks = [],
): string[] {
  const left = [...talks];
  for (const { text } of [...asks].reverse()) {
    const at = left.lastIndexOf(text);
    if (at >= 0) left.splice(at, 1);
  }
  return left;
}
/** 기본 수업을 마쳤지만 이야기 확인을 하지 않은 수업인가(아이가 도중에 그만하자고 한 때). */
export const hasNoCheck = ({ base }: Pick<LiveRecap, "base">) =>
  base !== undefined && base.doneAt !== null && base.check.tried === 0;
/** 해 보았지만 앱이 맞고 틀림을 정하지 않은 문제의 수(선생님이 만든 물음, 글로 쓴 것). */
export const unmarkedIn = ({ tried, unaided, aided, missed }: LiveTally) =>
  tried - unaided - aided - missed;
/** 푼 문제의 수. 맞혔는지는 말하지 않는다. */
export const solvedKo = (tried: number, size = tried) =>
  tried === 0
    ? "문제는 풀지 않았어요."
    : tried < size
      ? `${size}문제 가운데 ${tried}문제를 풀어 봤어요.`
      : `${tried}문제를 풀어 봤어요.`;

/** 맞힌 물음. */
export type Rights = Pick<Did, "alone" | "helped" | "taught">;
/** 끝 종이의 첫 모습에 갈래마다 적을 것. */
export type RecapGroups = {
  taught: Did & { talks: string[]; tapped: string[] };
  /** 이야기 확인. 마치지 않은 수업에서 하지 않았으면 null. */
  check: ({ solvedKo: string } & Rights) | null;
  practices: ({
    no: number;
    storyTitle: string;
    solvedKo: string;
  } & Rights)[];
  /** 마친 뒤에 묶음 밖에서 한 것. 없으면 null. */
  after: Did | null;
  asks: Asks;
};
/** 갈래를 적지 않던 지난 기록이면 null. */
export function recapGroupsOf(
  recap: LiveRecap,
  trail: readonly LiveTrailItem[],
): RecapGroups | null {
  const { base, asks = [] } = recap;
  const groups = groupsIn(recap, recap.items);
  if (!groups || !base) return null;
  const didIn = (kind: "teach" | "check" | "after") =>
    didOf(groups.find((g) => g.kind === kind)?.items ?? [], trail);
  const after = didIn("after");
  const rightsIn = ({ alone, helped, taught }: Did): Rights => ({
    alone,
    helped,
    taught,
  });
  const { tried } = base.check;
  return {
    taught: {
      ...didIn("teach"),
      ...saidPartsOf(talksBesideAsks(recap.talks, asks), trail),
    },
    check: hasNoCheck(recap)
      ? {
          solvedKo: "이야기 확인은 하지 않았어요.",
          ...rightsIn(didOf([], trail)),
        }
      : tried > 0
        ? { solvedKo: solvedKo(tried), ...rightsIn(didIn("check")) }
        : null,
    practices: groups.flatMap(({ practice, items }) => {
      if (!practice) return [];
      const { no, storyTitle, tally, size } = practice;
      return [
        {
          no,
          storyTitle,
          solvedKo: solvedKo(tally.tried, size),
          ...rightsIn(didOf(items, trail)),
        },
      ];
    }),
    after: Object.values(after).some((l) => l.length > 0) ? after : null,
    asks,
  };
}

export function recapPartsOf(
  { storyTitle, items, talks, left, unfinished, explained = [] }: LiveRecap,
  trail: readonly LiveTrailItem[],
): RecapParts {
  const again = new Map<string, RecapParts["again"][number]>();
  const add = (
    text: string,
    kind: RecapParts["again"][number]["kind"],
    isNoReply = false,
  ) => {
    // 같은 물음이 하다가 만 활동이기도 하면 그 이름으로 한 번만 적는다
    const key = `${kind === "talk" || kind === "tap"}:${text}`;
    const was = again.get(key)?.isNoReply ?? false;
    again.set(key, { text, kind, isNoReply: was || isNoReply });
  };
  const ends = endsOf(items);
  const asks = items
    .filter((i) => i.noReply !== null && !isRight(ends.get(i.deskId)))
    .map((i) => ({ ...i, text: i.askKo, kind: "ask" as const }));
  // '선생님께 쓰기' 칸에 쓴 말은 recap.items 에 없다. 응답을 받지 못한 것은 걸음에서 찾는다
  const said = trail.flatMap(({ turn, given, noReply }) =>
    given.kind === "talk" && noReply !== null
      ? [
          {
            turn,
            noReply,
            text: given.text,
            kind: given.isOffer ? ("tap" as const) : ("talk" as const),
          },
        ]
      : [],
  );
  for (const { text, kind, noReply } of [...asks, ...said].sort(
    (a, b) => a.turn - b.turn,
  ))
    add(text, kind, noReply !== null);
  for (const text of left) add(text, "ask");
  for (const { askKo } of leftOf({ unfinished })) add(askKo, "unfinished");
  return {
    storyTitle,
    did: {
      ...didOf(items, trail),
      ...saidPartsOf(talks, trail),
      explained,
    },
    again: [...again.values()],
  };
}
