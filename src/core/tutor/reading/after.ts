// 기본 수업의 마침과 그 뒤: 읽기 확인의 표시, 더 풀기의 묶음, 질문.
import type {
  LiveAct,
  LiveAfter,
  LiveParent,
  LivePart,
  LivePracticeFrom,
  LivePracticeSide,
  LiveRecap,
} from "./contract";
import { isViewOnly, isWriting } from "./desk";
import { isMissedIn, isStuckOn, isUnsolved, practiceKo } from "./input";
import { ASKS_MAX, ASKS_MIN, type LiveTurn } from "./live-schema";
import {
  extraNow,
  type NewStory,
  type Prepared,
  packNow,
  perPack,
  shelfNow,
} from "./pack";
import type { FactStep1 } from "./spots";
import type { Story } from "./stage-schema";

/** 셈에 쓰는 걸음의 칸. 새 칸이 없던 때의 기록도 읽는다. */
export type AfterStep = Pick<
  FactStep1,
  "turn" | "desk" | "event" | "deskAfter"
> & {
  input: {
    kind: LiveAct["kind"];
    from?: LivePracticeFrom;
    text?: string;
    isOffer?: boolean | undefined;
    cardKo?: string | undefined;
  };
  mark?: FactStep1["mark"];
  /** 아직 응답이 오지 않은 지금 차례이면 칸이 없다. 응답 없이 닫힌 걸음이면 null. */
  output?:
    | (Partial<Pick<LiveTurn, "stage" | "isCheck" | "askExamples" | "kept">> & {
        useMaterial?: string | null;
      })
    | null;
  /** offered: 선생님이 마치자고 권했다. 끝낼지는 아이가 고른다. */
  closing?: "none" | "offered";
};

const lessonIds = perPack(
  ({ materials }): ReadonlySet<string> => new Set(materials.map((m) => m.id)),
);

/** 오늘 글의 문항. 추가 연습에만 쓰는 것이 읽기 확인에 쓰고 남은 것보다 앞이다. */
const sameItems = perPack(({ shelf, links }): readonly Prepared[] =>
  (["more", "check"] as const).flatMap((use) =>
    shelf.filter(({ id }) => {
      const link = links[id];
      return link?.story === "main" && link.use === use;
    }),
  ),
);

const storyIds = perPack(
  ({ newStories }): ReadonlySet<string> =>
    new Set(
      newStories.flatMap((s) => [s.paper.id, ...s.items.map((i) => i.id)]),
    ),
);

/** 아이가 고른 묶음 안에서만 놓을 수 있는 것인가: 추가 문항, 새 글, 새 글의 문항. 수업을 여는 글에는 들지 않는다. */
const isPracticeOnly = (id: string): boolean =>
  shelfNow().has(id) && !lessonIds().has(id);

/** 읽기 확인에 쓸 수 있는 준비된 물음인가. 배우는 동안에도 쓸 수 있어, 낸 것만으로는 확인인지 알 수 없다. */
const isCheckable = (id: string): boolean =>
  packNow().links[id]?.use === "check";

const paperIds = perPack(
  ({ newStories }): ReadonlySet<string> =>
    new Set(newStories.map(({ paper }) => paper.id)),
);

// ── 걸음 하나에서 읽는 것 ──

/** 선생님이 맺기를 권한 걸음인가. */
const isOffer = ({ closing }: AfterStep) => closing === "offered";

/** 답을 내거나 썼거나 '모르겠어요'를 누른 걸음인가. */
const isTried = ({ event, input }: AfterStep) =>
  (event.did && event.act.type !== "read") || input.kind === "stuck";

/** 이 걸음 뒤에 책상이 새로 놓였는가(같은 활동이 하지 않은 것으로 다시 놓인 것도 든다). */
const isPut = ({ desk, event, deskAfter }: AfterStep) =>
  deskAfter.id !== desk.id || ((desk.done || event.did) && !deskAfter.done);

/** 걸음마다, 놓인 활동이 그때 처음 놓인 것인가. */
function firstPutsOf(steps: readonly AfterStep[]): boolean[] {
  const seen = new Set<string>();
  return steps.map(({ desk, deskAfter }) => {
    seen.add(desk.id);
    const isFirst = !seen.has(deskAfter.id);
    seen.add(deskAfter.id);
    return isFirst;
  });
}

/** 걸음마다, 그 응답이 책상에 활동을 낸 것인가. 앱이 하던 활동을 다시 놓은 것은 낸 것이 아니다. */
function placingsOf(steps: readonly AfterStep[]): boolean[] {
  const firsts = firstPutsOf(steps);
  return steps.map(
    (step, i) =>
      isPut(step) &&
      (firsts[i] === true ||
        // 막힌 문제를 다시 올린 것은 새로 낸 것이 아니다. 처음 낸 자리에서 이어서 센다
        (step.output?.useMaterial === step.deskAfter.id &&
          !isUnsolved(step.deskAfter, steps.slice(0, i + 1)))),
  );
}

const placedIn = (steps: readonly AfterStep[]) =>
  new Set(steps.flatMap((s) => [s.desk.id, s.deskAfter.id]));

// ── 쓸 수 있는 문항 ──

/** 이미 놓인 문항, 답이 같은 문항, 놓인 문항이 답을 알려 준 문항을 뺀다. 열쇠는 같은 글 안에서만 견준다. */
function leftOf(
  items: readonly Prepared[],
  placed: ReadonlySet<string>,
): Prepared[] {
  const { links } = packNow();
  const used = [...placed].flatMap((id) => links[id] ?? []);
  return items.filter(({ id }) => {
    const link = links[id];
    const isTold = used.some(
      (u) =>
        link !== undefined &&
        u.story === link.story &&
        (u.answerKey === link.answerKey || u.tells.includes(link.answerKey)),
    );
    return !placed.has(id) && !isTold;
  });
}

/** 아이가 새 글의 종이를 넘겼는가('계속해요'). */
const isReadIn = (steps: readonly AfterStep[], paperId: string): boolean =>
  steps.some((s) => s.desk.id === paperId && s.event.did);

/** 아직 하나도 쓰지 않은 새 글 가운데 첫 번째. */
const nextStoryOf = (placed: ReadonlySet<string>): NewStory | null =>
  packNow().newStories.find(
    ({ paper, items }) => ![paper, ...items].some((i) => placed.has(i.id)),
  ) ?? null;

const itemsOf = (
  from: LivePracticeFrom,
  story: NewStory | null,
): readonly Prepared[] =>
  from === "same" ? sameItems() : (story?.items ?? []);

/** 한 묶음에서 낼 수 있는 수. 앞의 것부터 낸다고 보고, 하나를 낼 때마다 그것이 답을 알려 준 것을 뺀다. */
function countOf(
  items: readonly Prepared[],
  placed: ReadonlySet<string>,
): number {
  const now = new Set(placed);
  const { size } = extraNow();
  let count = 0;
  while (count < size) {
    const [next] = leftOf(items, now);
    if (!next) break;
    now.add(next.id);
    count++;
  }
  return count;
}

// ── 추가 연습의 묶음 ──

/** 추가 연습 한 묶음. startAt 과 endAt 은 걸음의 자리(0부터)다. */
export type PracticeSet = {
  no: number;
  from: LivePracticeFrom;
  /** 새 이야기 묶음의 글. */
  story: NewStory | null;
  size: number;
  startAt: number;
  /** 이 걸음의 응답까지가 묶음이다. 도는 중이면 null. */
  endAt: number | null;
  /** size: 정한 수만큼 해 봄 · empty: 더 낼 문항이 없음 · teacher: 선생님이 맺기를 권함 */
  endedBy: "size" | "empty" | "teacher" | null;
  /** 해 본(답했거나 '모르겠어요'를 누른) 준비된 문항의 id. 만든 활동은 들지 않는다. */
  tried: string[];
  /** 이 묶음에서 처음 놓인 것(만든 활동과 쪽지까지). */
  placed: string[];
  /** 막힌 채 책상에 있거나, 덮여서 앱이 지키는 문항(13절 C350). */
  missed: string[];
  /** 낼 문항은 다 냈고, 막힌 문항(missed)이 남아 있어 아직 닫지 않은 묶음인가. 아니면 칸이 없다. */
  isLastLeft?: true;
};

/** 이 묶음에서 세는 준비된 문항인가. */
export const isItemOf = ({ from, story }: PracticeSet, id: string): boolean =>
  itemsOf(from, story).some((i) => i.id === id);

/** 놓였지만 아이가 아직 해 보지 않은 문항이 남아 있는가. 그 위에 덮은 쪽지를 넘기면 앱이 다시 놓는다. */
function isWaitingItem(
  set: PracticeSet,
  step: AfterStep,
  letGo: ReadonlySet<string>,
): boolean {
  const left = set.placed.filter(
    (id) => isItemOf(set, id) && !set.tried.includes(id) && !letGo.has(id),
  );
  if (left.includes(step.deskAfter.id)) return true;
  // 넘겼는데도 놓인 것이 없으면 앱이 지키는 문항도 없다
  const isStuckHere = step.output !== undefined && !isPut(step);
  return left.length > 0 && !(step.input.kind === "seen" && isStuckHere);
}

/** 앱이 막힌 문제를 그대로 둔 차례에 다른 것을 올리며 적은 let_go 인가. 그 문제의 이야기라서 앞서 지키던 활동을 내려놓지 않는다. */
export const isLetGoHeld = (
  past: readonly AfterStep[],
  step: AfterStep,
): boolean => {
  const { desk, deskAfter, output } = step;
  return (
    output?.kept?.decision === "let_go" &&
    deskAfter.id === desk.id &&
    (Boolean(output.stage) || (output.useMaterial ?? desk.id) !== desk.id) &&
    isStuckOn(past, step)
  );
};

/** 아이가 질문한 차례에 막힌 문제가 덮였는가. 이런 문제는 앱이 하던 활동으로 지킨다(13절 C350). */
export const isMissCovered = (
  past: readonly AfterStep[],
  step: AfterStep,
): boolean =>
  step.input.kind === "talk" &&
  step.deskAfter.id !== step.desk.id &&
  isUnsolved(step.desk, past);

/**
 * 묶음에서 덮여 있는 활동의 id(가장 최근에 덮인 것이 맨 앞). keepOf 의 waiting 과 같은 차례로 덮이고 내려놓인다.
 * keepOf 가 묶음의 끝을 여기에서 읽으므로 그 값을 쓰지 못하고 따로 센다.
 */
function coveredAfter(
  covered: readonly string[],
  past: readonly AfterStep[],
  step: AfterStep,
): string[] {
  const { desk, deskAfter, event, input, output } = step;
  if (input.kind === "practice") return [];
  const isLeftOpen =
    deskAfter.id !== desk.id &&
    !desk.done &&
    !event.did &&
    !isViewOnly(desk.stage);
  const isNew =
    isMissCovered(past, step) ||
    (isLeftOpen &&
      !isWriting(desk) &&
      ![...past, step].some((s) => s.desk.id === desk.id && isTried(s)));
  const all = isNew ? [desk.id, ...covered] : [...covered];
  const isDropping =
    output?.kept?.decision === "let_go" &&
    (isNew || !isLeftOpen) &&
    !isLetGoHeld(past, step) &&
    all[0] !== deskAfter.id;
  return (isDropping ? all.slice(1) : all).filter((id) => id !== deskAfter.id);
}

/** 이 걸음 뒤에 이 묶음에서 막힌 채 남은 문항. 낼 문항을 다 낸 뒤에 아이가 넘어가자고 해 선생님이 let_go 를 적었으면, 책상에 남아 있어도 내려놓은 것이다. */
function missedAfter(
  set: PracticeSet,
  covered: readonly string[],
  past: readonly AfterStep[],
  step: AfterStep,
): string[] {
  const { desk, deskAfter, input, output } = step;
  const isGivenUp =
    input.kind === "talk" &&
    output?.kept?.decision === "let_go" &&
    deskAfter.id === desk.id &&
    set.tried.length >= set.size;
  return isGivenUp
    ? []
    : [deskAfter.id, ...covered].filter(
        (id) => isItemOf(set, id) && isMissedIn(id, [...past, step]),
      );
}

export function setsOf(steps: readonly AfterStep[]): PracticeSet[] {
  const sets: PracticeSet[] = [];
  const firsts = firstPutsOf(steps);
  const placed = new Set<string>();
  /** 선생님이 내려놓아 앱이 다시 놓지 않는 것. */
  const letGo = new Set<string>();
  let covered: string[] = [];
  for (const [i, step] of steps.entries()) {
    const { desk, deskAfter, input, output } = step;
    placed.add(desk.id);
    if (input.kind === "practice") {
      const { from = "same" } = input;
      const story = from === "new" ? nextStoryOf(placed) : null;
      sets.push({
        no: sets.length + 1,
        from,
        story,
        size: countOf(itemsOf(from, story), placed),
        startAt: i,
        endAt: null,
        endedBy: null,
        tried: [],
        placed: [],
        missed: [],
      });
    }
    placed.add(deskAfter.id);
    const set = sets.at(-1);
    if (set?.endAt !== null) continue;
    if (isTried(step) && isItemOf(set, desk.id) && !set.tried.includes(desk.id))
      set.tried.push(desk.id);
    if (output?.kept?.decision === "let_go")
      for (const id of set.placed) letGo.add(id);
    letGo.delete(deskAfter.id);
    if (firsts[i]) set.placed.push(deskAfter.id);
    const past = steps.slice(0, i);
    covered = coveredAfter(covered, past, step);
    set.missed = missedAfter(set, covered, past, step);
    const isEmpty =
      leftOf(itemsOf(set.from, set.story), placed).length === 0 &&
      !isWaitingItem(set, step, letGo);
    const isFull = set.tried.length >= set.size;
    // 아이가 방금 더 풀기를 골랐는데 함께 온 맺음은 묶음을 닫지 않는다
    const isClosing = isOffer(step) && i > set.startAt;
    delete set.isLastLeft;
    if ((isFull || isEmpty) && !isClosing && set.missed.length > 0) {
      set.isLastLeft = true;
      continue;
    }
    set.endedBy = isFull
      ? "size"
      : isClosing
        ? "teacher"
        : isEmpty
          ? "empty"
          : null;
    if (set.endedBy !== null) set.endAt = i;
  }
  return sets;
}

/** 도는 묶음. 없으면 null. */
const runningOf = (sets: readonly PracticeSet[]): PracticeSet | null => {
  const last = sets.at(-1);
  return last?.endAt === null ? last : null;
};

/** 도중에 그만둔 묶음인가. 정한 수를 다 했거나 낼 문항이 떨어진 것은 아니다(막힌 마지막 문항을 두고 끝낸 것도 다 해 본 것이다). */
export const isStoppedSet = ({ endedBy, isLastLeft }: PracticeSet): boolean =>
  !isLastLeft && (endedBy === null || endedBy === "teacher");

/** 묶음 안에서 놓인 것인가(만든 활동과 쪽지까지). 하지 않은 채 남아도 수업에서 하다가 만 활동으로 세지 않는다. */
export const isFromSet = (sets: readonly PracticeSet[], id: string): boolean =>
  sets.some((s) => s.placed.includes(id));

// ── 기본 수업과 활동의 자리 ──

const baseAtOf = (steps: readonly AfterStep[]) => steps.findIndex(isOffer);

/** 기본 수업을 마친 차례(선생님이 처음 맺기를 권한 때). 마치지 않았으면 null. */
export const baseDoneAtOf = (steps: readonly AfterStep[]): number | null =>
  steps.find(isOffer)?.turn ?? null;

/** 걸음의 차례를 주면 그 걸음의 활동이 속한 자리를 돌려주는 함수. 그 활동을 가장 최근에 놓은 차례로 정한다. */
export function partsOf(
  steps: readonly AfterStep[],
): (turn: number) => LivePart {
  const sets = setsOf(steps);
  const placings = placingsOf(steps);
  const base = baseAtOf(steps);
  return (turn) => {
    const at = steps.findIndex((s) => s.turn === turn);
    const id = steps[at]?.desk.id;
    // 묶음의 문항은 묶음이 끝난 뒤에 다시 해도 그 묶음의 것이다
    const own = sets.find(
      (s) => id !== undefined && s.placed.includes(id) && isItemOf(s, id),
    );
    if (own) return { kind: "practice", no: own.no, from: own.from };
    const put = steps
      .slice(0, Math.max(at, 0))
      .findLastIndex((s, i) => s.deskAfter.id === id && placings[i]);
    const step = steps[put];
    // 수업을 열 때 놓인 활동
    if (!step) return { kind: "teach" };
    // 묶음을 끝낸 응답이 놓은 것은 그 묶음의 것이 아니다
    const set = sets.find(
      (s) => s.startAt <= put && (s.endAt === null || put < s.endAt),
    );
    if (set) return { kind: "practice", no: set.no, from: set.from };
    if (base !== -1 && put >= base) return { kind: "after" };
    const isCheck =
      step.output?.isCheck === true && !isViewOnly(step.deskAfter.stage);
    return { kind: isCheck ? "check" : "teach" };
  };
}

/** 이 차례에 아이가 입력을 낸 활동의 자리. */
export const partOf = (steps: readonly AfterStep[], turn: number): LivePart =>
  partsOf(steps)(turn);

/** 읽기 확인으로 표시해 놓은 물음의 id(놓은 차례대로). 기본 수업을 마치기 전의 것만이다. */
function checksIn(steps: readonly AfterStep[]): string[] {
  const base = baseAtOf(steps);
  const placings = placingsOf(steps);
  const own = base === -1 ? steps : steps.slice(0, base);
  return [
    ...new Set(
      own.flatMap((s, i) =>
        s.output?.isCheck && placings[i] && !isViewOnly(s.deskAfter.stage)
          ? [s.deskAfter.id]
          : [],
      ),
    ),
  ];
}

// ── 화면에 주는 것 ──

const bareOf = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** 질문 예시 카드: 선생님이 마지막에 적은 것을 쓰고, 모자라면 준비된 것으로 셋까지 채운다. 아이가 이미 보낸 말과 같은 글은 뺀다. */
function askCardsOf(steps: readonly AfterStep[]): string[] {
  const seen = new Set(
    steps.flatMap(({ input }) =>
      input.kind === "talk" ? [bareOf(input.text ?? "")] : [],
    ),
  );
  const fresh = (all: readonly string[]) =>
    all.filter((text) => {
      const key = bareOf(text);
      return !seen.has(key) && seen.add(key);
    });
  const own = steps
    .slice(Math.max(baseAtOf(steps), 0))
    .findLast((s) => (s.output?.askExamples ?? []).length > 0);
  const cards = fresh(own?.output?.askExamples ?? []).slice(0, ASKS_MAX);
  const short = Math.max(ASKS_MIN - cards.length, 0);
  return [...cards, ...fresh(packNow().askCardsKo).slice(0, short)];
}

/** used: 낼 문항이 다 떨어짐 · limit: 문항은 남았지만 열 수 있는 묶음의 수를 다 씀 · none: 처음부터 없음 */
const BLOCKED: Readonly<
  Record<LivePracticeFrom, { used: string; limit: string; none: string }>
> = {
  same: {
    used: "이 이야기로 풀 문제는 다 풀었어요.",
    limit: "이 이야기 문제는 오늘 여기까지예요.",
    none: "이 이야기로 더 풀 문제가 없어요.",
  },
  new: {
    used: "준비한 새 이야기를 다 읽었어요.",
    limit: "새 이야기는 오늘 여기까지예요.",
    none: "준비한 새 이야기가 없어요.",
  },
};

const JOSA: Readonly<Record<string, string>> = { 를: "을", 는: "은", 가: "이" };

/** 비문학 글은 '이야기'라고 부르지 않는다. 영어로 묻는 수업의 새 글에는 비문학도 있어 늘 '새 글'이라고 한다. */
const named = (ko: string) => {
  const { genreKo, asksInEn } = packNow();
  return ko.replace(/(이|새) 이야기([를는가])?/g, (own, which, josa = "") =>
    (which === "이" ? genreKo === "비문학" : asksInEn)
      ? `${which} 글${JOSA[josa] ?? josa}`
      : own,
  );
};

function sideOf(
  from: LivePracticeFrom,
  steps: readonly AfterStep[],
  sets: readonly PracticeSet[],
): LivePracticeSide {
  const placed = placedIn(steps);
  const { length } = sets.filter((s) => s.from === from);
  const items = itemsOf(from, nextStoryOf(placed));
  const open = countOf(items, placed);
  const count = length >= extraNow().sets ? 0 : open;
  const { used, limit, none } = BLOCKED[from];
  const blockedKo = named(open > 0 ? limit : length > 0 ? used : none);
  return { count, blockedKo: count > 0 ? null : blockedKo };
}

/**
 * 권하는 쪽과 까닭. 읽기 확인에 틀림이나 '모르겠어요'가 있었으면 지금 읽은 이야기, 없었으면 새 이야기다. 권할 쪽을 고를 수 없으면 다른 쪽이다.
 * 확인으로 표시한 물음을 하나도 해 보지 않았으면 기본 수업 전체에서 틀리거나 모른다고 한 것을 본다. 어려워한 아이에게 새 이야기를 먼저 권하지 않으려는 것이다.
 */
function recommendOf(
  steps: readonly AfterStep[],
  same: LivePracticeSide,
  fresh: LivePracticeSide,
): Pick<NonNullable<LiveAfter["more"]>, "recommend" | "whyKo"> {
  const { recommend, whyKo } = pickOf(steps, same, fresh);
  return { recommend, whyKo: named(whyKo) };
}

function pickOf(
  steps: readonly AfterStep[],
  same: LivePracticeSide,
  fresh: LivePracticeSide,
): Pick<NonNullable<LiveAfter["more"]>, "recommend" | "whyKo"> {
  const of = partsOf(steps);
  const checks = steps.filter(
    (s) =>
      (isTried(s) || s.event.act.type === "stuck") &&
      of(s.turn).kind === "check",
  );
  const lesson = steps.slice(0, baseAtOf(steps) + 1);
  const wasHard = (checks.length > 0 ? checks : lesson).some(
    (s) => s.mark === "wrong" || s.event.act.type === "stuck",
  );
  if (same.count === 0)
    return {
      recommend: "new",
      whyKo:
        same.blockedKo === named(BLOCKED.same.limit)
          ? "이 이야기 문제는 오늘 여기까지니, 새 이야기로 해 볼 수 있어요."
          : "이 이야기 문제는 다 봤으니, 새 이야기로 해 볼 수 있어요.",
    };
  if (fresh.count === 0)
    return {
      recommend: "same",
      whyKo:
        fresh.blockedKo === named(BLOCKED.new.limit)
          ? "새 이야기는 오늘 여기까지니, 이 이야기로 더 해 볼 수 있어요."
          : "새 이야기는 다 봤으니, 이 이야기로 더 해 볼 수 있어요.",
    };
  if (wasHard)
    return {
      recommend: "same",
      whyKo: "헷갈린 곳이 있었으니, 이 이야기를 한 번 더 보면 좋아요.",
    };
  return {
    recommend: "new",
    whyKo:
      checks.length > 0
        ? "이 이야기를 잘 읽었으니, 새 이야기도 읽어 볼 만해요."
        : "오늘 읽은 방법으로 새 이야기도 읽어 볼 수 있어요.",
  };
}

/** 마친 뒤의 상태. 기본 수업을 마치기 전이면 null. */
export function afterOf(
  steps: readonly AfterStep[],
  { allowMore }: Pick<LiveParent, "allowMore">,
): LiveAfter | null {
  const baseDoneAt = baseDoneAtOf(steps);
  if (baseDoneAt === null) return null;
  const sets = setsOf(steps);
  const set = runningOf(sets);
  const same = sideOf("same", steps, sets);
  const fresh = sideOf("new", steps, sets);
  const hasMore = allowMore && same.count + fresh.count > 0;
  return {
    baseDoneAt,
    practice: set && {
      no: set.no,
      from: set.from,
      size: set.size,
      tried: set.tried.length,
    },
    more: hasMore
      ? { same, new: fresh, ...recommendOf(steps, same, fresh) }
      : null,
    askCards: askCardsOf(steps),
  };
}

/** 맺은 뒤의 질문: 기본 수업을 마친 뒤, 도는 묶음이 없을 때 쓴 말. 선생님이 내어 준 말을 누른 것은 아이가 한 질문이 아니라 뺀다. 카드인지는 그때 보이던 카드와 견준다. */
export function asksOf<S extends AfterStep & Pick<Ask, "noReply">>(
  steps: readonly S[],
): Ask[] {
  return steps.flatMap(({ turn, input, noReply }, i) => {
    if (input.kind !== "talk" || input.isOffer) return [];
    // 더 풀 수 있는지는 여기에서 읽지 않는다
    const after = afterOf(steps.slice(0, i), { allowMore: false });
    if (!after || after.practice) return [];
    const { text = "", cardKo } = input;
    const isCard = cardKo !== undefined && after.askCards.includes(cardKo);
    const from = !isCard ? "own" : cardKo === text ? "card" : "edited";
    return [{ turn, text, from, noReply }];
  });
}

type Ask = NonNullable<LiveRecap["asks"]>[number];

// ── 묶음에서 책상에 놓는 것 ──

/** 묶음에서 다음에 놓을 것: 아직 다 읽지 않은 새 글, 그다음은 쓸 수 있는 첫 문항. */
function nextIn(set: PracticeSet, steps: readonly AfterStep[]): string | null {
  const paper = set.story?.paper.id;
  if (paper !== undefined && !isReadIn(steps, paper)) return paper;
  return leftOf(itemsOf(set.from, set.story), placedIn(steps))[0]?.id ?? null;
}

/** 책상에 놓을 것. issue 는 선생님이 올린 것과 다르게 놓는 까닭이고, 그대로 놓으면 null 이다. */
type Chosen = {
  stage: LiveTurn["stage"];
  useMaterial: string | null;
  issue: string | null;
};

/**
 * 선생님이 올린 활동을 그대로 놓아도 되는가. 안 되면 대신 놓을 것(책상을 그대로 두면 null)과 까닭이다.
 * now 는 아직 응답을 옮기지 않은 지금 차례다. 책상에 없는 id 는 여기에서 다루지 않고, 만든 활동은 아이가 새 글을 다 읽기 전의 물음인지만 본다.
 */
export function chosenOf(
  steps: readonly AfterStep[],
  now: AfterStep,
  {
    useMaterial: id,
    done,
    stage = null,
    kept,
  }: {
    useMaterial: string | null;
    done: boolean;
    stage?: LiveTurn["stage"];
    kept?: LiveTurn["kept"];
  },
): Chosen {
  const item = id === null ? undefined : shelfNow().get(id);
  const asIs = { stage, useMaterial: id, issue: null };
  const put = stage ?? item?.stage;
  if (!put) return asIs;
  const all = [...steps, now];
  // 이미 읽은 새 글은 오늘 글처럼 언제든 다시 놓는다. 아이가 그 글을 물었을 때 물은 글을 놓고 짚게 한다
  if (!stage && id !== null && paperIds().has(id) && isReadIn(all, id))
    return asIs;
  const instead = (useMaterial: string | null, issue: string): Chosen => ({
    stage: null,
    useMaterial,
    issue,
  });
  const last = setsOf(all).at(-1);
  const isDone = done && now.input.kind !== "practice";
  const isEnding =
    last !== undefined &&
    (last.endAt === all.length - 1 || (last.endAt === null && isDone));
  const isQuestion = !isViewOnly(put);
  if (last?.endAt !== null || isEnding) {
    if (stage || id === null) return asIs;
    const isOut = isPracticeOnly(id) || (isEnding && isQuestion);
    // 놓여 있는 문항을 다시 해 보게 하는 것은 새로 내는 것이 아니다
    if (!isOut || id === now.desk.id) return asIs;
    return instead(
      null,
      isEnding
        ? `추가 연습의 묶음이 끝나는 차례라 올린 활동(${id})을 놓지 않았다`
        : `추가 연습의 묶음 밖이라 올린 활동(${id})을 놓지 않았다`,
    );
  }
  const isMissed = id !== null && last.missed.includes(id);
  if (last.isLastLeft && isQuestion && !stage && !isMissed)
    return instead(
      null,
      `추가 연습에서 막힌 문항을 다시 고르는 중이라 올린 활동(${id})을 놓지 않았다`,
    );
  const nameKo = stage ? `새 ${stage.kind}` : id;
  const paper = last.story?.paper.id;
  if (paper !== undefined && isQuestion && !isReadIn(all, paper))
    return instead(
      now.desk.id === paper ? null : paper,
      `아이가 새 글(${paper})을 아직 다 읽지 않아 올린 물음(${nameKo})을 놓지 않았다`,
    );
  if (stage || id === null) return asIs;
  const placed = placedIn(all);
  const isRight = all.some((s) => s.desk.id === id && s.mark === "right");
  const isOpen = leftOf(itemsOf(last.from, last.story), placed).some(
    (i) => i.id === id,
  );
  const isAgain = last.placed.includes(id) && !isRight;
  const isAid = !isQuestion && !isPracticeOnly(id);
  if (isOpen || isAgain || id === paper || isAid) return asIs;
  const next = nextIn(last, all);
  // 읽던 글이 이미 책상에 있으면 다시 놓지 않고 그대로 둔다. 막힌 문항이 남아 있으면 넘어가자고 한 때에만 다음 문항으로 대신한다
  const isHeld = last.missed.length > 0 && kept?.decision !== "let_go";
  return next === null || next === now.desk.id || isHeld
    ? instead(null, `추가 연습에 쓸 수 없는 활동(${id})이라 놓지 않았다`)
    : instead(
        next,
        `추가 연습에 쓸 수 없는 활동(${id})을 올려서, 쓸 수 있는 ${next} 을 놓았다`,
      );
}

/** 아이가 묶음을 고르거나 다 한 종이를 넘겼는데 새로 놓인 것이 없을 때 앱이 놓을 것. 놓을 때가 아니거나 남은 것이 없으면 null. */
export function fillingOf(
  steps: readonly AfterStep[],
  now: AfterStep,
  { done }: { done: boolean },
): string | null {
  const { kind } = now.input;
  if (kind !== "practice" && (kind !== "seen" || done)) return null;
  const all = [...steps, now];
  const set = runningOf(setsOf(all));
  return set && !set.isLastLeft ? nextIn(set, all) : null;
}

/** 새 글을 읽은 뒤에 오늘 글의 활동을 올리는가. 그때는 책상의 글을 오늘 글로 되돌려야 한다. */
export const isOnMain = (id: string | null): boolean =>
  id !== null && shelfNow().has(id) && !storyIds().has(id);

/** 고른 묶음이 읽는 글. 새 이야기의 글이 남지 않았으면 오늘 글이다. */
export function storyOfSet(
  steps: readonly AfterStep[],
  from: LivePracticeFrom,
): Story {
  const next = from === "new" ? nextStoryOf(placedIn(steps)) : null;
  const stage = next?.paper.stage;
  return (
    (stage && stage.kind !== "write" ? stage.story : null) ?? packNow().story
  );
}

/** 추가 연습의 새 글인가. */
export const isPracticeStory = (sentences: readonly { en: string }[]) =>
  packNow().newStories.some(({ paper }) => {
    const story = paper.stage.kind === "write" ? null : paper.stage.story;
    return (
      JSON.stringify(story?.sentences.map((s) => s.en)) ===
      JSON.stringify(sentences.map((s) => s.en))
    );
  });

// ── 선생님에게 알리는 글 ──
// 머리(`- 읽기 확인:` · `- 마친 뒤:`)는 안내문(system.md)이 같은 이름으로 설명한다.

const CHECK_HEAD_KO = "- 읽기 확인:";

export const AFTER_HEAD_KO = "- 마친 뒤:";

/** 시험용 대본이 이 두 말 뒤의 id 를 읽는다. */
export const USABLE_KO = "쓸 수 있는 준비된 물음:";

export const PAPER_KO = "먼저 올릴 새 글:";

const SLIP_KO =
  "네가 답하면 앱이 고르는 쪽지(더 풀기 · 질문하기 · 끝내기)를 다시 보인다.";

/**
 * 지금까지 읽기 확인으로 표시해 낸 물음. 기본 수업을 마쳤으면 빈 글이다.
 * 표시한 것이 없어도 확인에 쓸 수 있는 물음을 냈으면 0개라고 알린다. 알리지 않으면 선생님은 표시가 빠진 것을 알 수 없다.
 */
export function checkTextOf(
  steps: readonly AfterStep[],
  { checkBase }: LiveParent,
): string {
  const ids = checksIn(steps);
  const hasCheckable = steps.some((s) => isCheckable(s.deskAfter.id));
  if ((ids.length === 0 && !hasCheckable) || baseAtOf(steps) !== -1) return "";
  const names = ids.length === 0 ? "" : `(${ids.join(", ")})`;
  return `\n${CHECK_HEAD_KO} 네가 읽기 확인으로 표시해 낸 물음은 지금까지 ${ids.length}개다${names}. 기준 수는 ${checkBase}개다.`;
}

/** 이번 차례에 선생님이 고를 수 있는 것. 시험용 대본도 이 글에서 읽는다. */
function usableKo(set: PracticeSet, all: readonly AfterStep[]): string {
  const placed = placedIn(all);
  const paper = set.story?.paper.id;
  const ids = leftOf(itemsOf(set.from, set.story), placed).map((i) => i.id);
  const isUnread = paper !== undefined && !placed.has(paper);
  const isReading = paper !== undefined && !isReadIn(all, paper);
  const items =
    ids.length === 0
      ? "쓸 수 있는 준비된 물음이 더 남지 않았다."
      : `${USABLE_KO} ${ids.join(", ")}.`;
  // 새 글은 앱이 오늘 글처럼 뜻까지 들려준다(13절 C351)
  if (isUnread)
    return `${PAPER_KO} ${paper}. 앱이 글을 문장마다 영어와 뜻으로 들려준 뒤에 누른 '계속해요'가 너에게 오면 물음을 낸다. ${items}`;
  if (isReading)
    return `새 글 ${paper} 이 책상에 있고, 글을 들은 뒤에 누르는 '계속해요'가 아직 너에게 오지 않았다. 그 뒤에 물음을 낸다. ${items}`;
  return items;
}

/** 지난 차례에 앱이 대신 놓은 것. 선생님의 말과 책상이 다를 수 있어 알린다. */
function filledKo(steps: readonly AfterStep[], set: PracticeSet): string {
  const last = steps.at(-1);
  if (!last?.output || !isPut(last)) return "";
  const { id, isMade } = last.deskAfter;
  // 막혔던 문항이 돌아온 것은 새로 놓은 것이 아니다
  const isByApp =
    !isMade && last.output.useMaterial !== id && !isMissedIn(id, steps);
  return isByApp && set.placed.includes(id)
    ? ` 지난 차례에는 네가 쓸 수 있는 물음을 올리지 않아 앱이 ${id} 을 놓았다.`
    : "";
}

/** 기본 수업을 마친 뒤의 차례마다, 아이가 고른 것과 묶음의 진행. 마치기 전이면 빈 글이다. now 는 응답을 기다리는 지금 차례다. */
export function afterTextOf(
  steps: readonly AfterStep[],
  now: AfterStep,
): string {
  if (baseAtOf(steps) === -1) return "";
  const line = (text: string) => `\n${AFTER_HEAD_KO} ${text}`;
  const all = [...steps, now];
  const set = setsOf(all).at(-1);
  const isNow = set && (set.endAt === null || set.endAt === all.length - 1);
  if (!isNow) {
    const { kind } = now.input;
    const did =
      kind === "talk"
        ? "기본 수업을 마친 뒤에 아이가 네게 한 말이다."
        : "기본 수업을 마친 뒤에 아이가 책상의 활동을 이어서 했다.";
    return line(`${did} ${SLIP_KO}`);
  }
  const name = `'${practiceKo(set.from)}' ${set.size}문제 묶음`;
  if (now.input.kind === "practice")
    return line(
      `아이가 ${name}을 골랐다. ${usableKo(set, all)} 이번 차례에는 ${set.story ? "새 글을" : "물음 하나를"} 올린다.`,
    );
  const doneKo = `${set.size}문제 가운데 ${set.tried.length}문제를 해 보았다.`;
  if (set.endAt !== null)
    return line(
      `아이가 고른 ${name}에서 ${doneKo} 이번 입력으로 묶음이 끝났으니 새 물음을 올리지 않는다. ${SLIP_KO}`,
    );
  return line(
    `아이가 고른 ${name}을 하고 있다. ${doneKo}${filledKo(steps, set)} ${set.isLastLeft ? "아직 맞히지 못한 문제가 있어 묶음이 열려 있다. 새 물음을 올리지 않는다. 아이가 그 문제를 맞히면 묶음이 끝난다. 아이가 넘어가자고 하면 `kept` 에 let_go 를 적는다. 그러면 묶음이 끝난다." : usableKo(set, all)}`,
  );
}

/** 이 차례의 묶음에서 쓰는 것 가운데 수업을 여는 글에 없던 재료. 선생님에게 이미 보냈는지는 부르는 쪽이 가른다. */
export function setMaterialsOf(
  steps: readonly AfterStep[],
  now: AfterStep,
): Prepared[] {
  const all = [...steps, now];
  const set = setsOf(all).at(-1);
  if (!set || (set.endAt !== null && set.endAt !== all.length - 1)) return [];
  const placed = placedIn(all);
  const own = itemsOf(set.from, set.story);
  const left = new Set(leftOf(own, placed).map((i) => i.id));
  return [
    ...(set.story ? [set.story.paper] : []),
    ...own.filter(({ id }) => left.has(id) || set.placed.includes(id)),
  ].filter(({ id }) => isPracticeOnly(id));
}
