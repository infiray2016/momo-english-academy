// 끝 종이(LiveRecap)의 셈.
import {
  asksOf,
  baseDoneAtOf,
  isFromSet,
  isItemOf,
  isStoppedSet,
  type PracticeSet,
  partsOf,
  setsOf,
} from "./after";
import { sameText } from "./answer";
import { type DidStep, type Keep, rulesNow } from "./chain";
import type { LiveRecap, LiveRecapItem, LiveSay, LiveTally } from "./contract";
import { type Desk1, isWriteSkip, isWriting } from "./desk";
import { newWords1Of, placed1Of, totals1Of } from "./facts";
import { passNameOf } from "./input";
import {
  isAnswerSeen,
  isUndone,
  keepOf,
  saysAnswer,
  saysMeaning,
  triedIn,
} from "./keep";
import { helpsOf, isRight, outcomeOf } from "./outcome";
import { packNow } from "./pack";
import {
  barePeek,
  type PeekFacts,
  type PeekLog,
  peekFactsOf,
  peekLogOf,
  withPeekHelps,
  withPeeks,
} from "./peeks";
import type { LiveSource } from "./source";
import { type FactStep1, isMainStory } from "./spots";
import { allSaidIn, askOf } from "./steps";
import { writtenOf } from "./written";

export function totalsOf(
  steps: readonly DidStep[],
  keep: Keep,
  source: LiveSource,
  peeks?: PeekFacts,
): LiveRecap["totals"] {
  const totals = totals1Of(steps, source.lexicon, rulesNow());
  const rights = new Map<string, "unaided" | "aided">();
  for (const [i, step] of steps.entries()) {
    const outcome = withPeeks(
      outcomeOf(steps.slice(0, i), step, keep, source),
      peeks?.on(step).during ?? null,
    );
    if (outcome !== "unaided" && outcome !== "aided") continue;
    if (!rights.has(step.desk.id)) rights.set(step.desk.id, outcome);
  }
  const all = [...rights.values()];
  return {
    ...totals,
    unaided: all.filter((o) => o === "unaided").length,
    aided: all.filter((o) => o === "aided").length,
  };
}

function childTextOf({ event: { act } }: FactStep1): string | null {
  return act.type === "answer" || act.type === "wrote" ? act.text : null;
}

/** 선생님이 같은 글을 다시 적어 놓은 활동에서는 글을 뺀다. 같은 글의 낱말을 놓일 때마다 세지 않는다. */
function withoutSameStory(desks: readonly Desk1[]): Desk1[] {
  const seen = new Set<string>();
  return desks.map((desk) => {
    const { stage } = desk;
    if (stage.kind === "write" || !stage.story) return desk;
    const key = JSON.stringify(stage.story.sentences.map((s) => s.en));
    if (seen.has(key)) return { ...desk, stage: { ...stage, story: null } };
    seen.add(key);
    return desk;
  });
}

// ── 만든 연습과 넘긴 차례 ──
// 있었던 일의 수다. 맞고 틀림의 셈(totals)과 섞지 않고, 이것으로 아무것도 판정하지 않는다.

/** 만든 활동에 낸 답이 선생님이 적은 답과 같은가. 만든 활동이 아니거나, 답을 낸 것이 아니거나, 적힌 답이 없으면 null. */
function madePickOf({
  desk,
  event: { act },
}: Pick<DidStep, "desk" | "event">): "same" | "other" | null {
  if (!desk.isMade || act.type !== "answer") return null;
  return act.verdict === "right" ? "same" : "other";
}

/** 답을 내거나 글을 쓴 걸음인가('모르겠어요'와 넘긴 것은 아니다). */
const isAnswering = ({ event: { did, act } }: Pick<DidStep, "event">) =>
  did && act.type !== "read";

/**
 * 도움 뒤에 같은 활동에 다시 낸 답인가. 아이가 그 활동을 이미 한 번 해 보았고(답하거나 쓰거나 '모르겠어요'를 누름),
 * 그 활동에서 틀림 표시 · 모름 · 선생님이 적은 도움이 있었거나 답이 선생님의 말에 보였을 때다.
 */
function isRetried(past: readonly DidStep[], step: DidStep, keep: Keep) {
  const { desk } = step;
  const own = past.filter((s) => s.desk.id === desk.id);
  if (!isAnswering(step) || !own.some((s) => triedIn(s) !== null)) return false;
  return (
    isAnswerSeen(keep, step) ||
    own.some(
      (s) =>
        s.mark === "wrong" ||
        triedIn(s) === "stuck" ||
        (s.help !== null && s.help !== "none") ||
        saysAnswer(allSaidIn(s), desk) ||
        saysMeaning(allSaidIn(s), desk),
    )
  );
}

/** 글로 쓰는 종이의 셈. start 는 수업을 열 때 놓인 책상이다. */
function writesOf(
  steps: readonly DidStep[],
  start?: Desk1,
): NonNullable<LiveRecap["writes"]> {
  const idsOf = (desks: readonly Desk1[]) =>
    new Set(desks.filter(isWriting).map((d) => d.id));
  const written = idsOf(steps.flatMap((s) => (s.event.did ? [s.desk] : [])));
  const passed = idsOf(steps.flatMap((s) => (isWriteSkip(s) ? [s.desk] : [])));
  return {
    shown: idsOf([
      ...(start ? [start] : []),
      ...steps.flatMap((s) => [s.desk, s.deskAfter]),
    ]).size,
    written: written.size,
    skipped: [...passed].filter((id) => !written.has(id)).length,
  };
}

const offerTapsOf = (steps: readonly Pick<DidStep, "input">[]) =>
  steps.filter(({ input }) => input.kind === "talk" && input.isOffer).length;

type Flow = Required<
  Pick<LiveRecap, "made" | "passes" | "retried" | "explained">
>;

function flowOf(steps: readonly DidStep[], keep: Keep): Flow {
  const tried = steps.filter((s) => s.desk.isMade && isAnswering(s));
  const picks = tried.map(madePickOf);
  const idsOf = (own: readonly DidStep[]) => new Set(own.map((s) => s.desk.id));
  const words = steps.flatMap(({ point }) => point?.word?.trim() || []);
  return {
    made: {
      tried: idsOf(tried).size,
      same: picks.filter((p) => p === "same").length,
      other: picks.filter((p) => p === "other").length,
      noKey: idsOf(tried.filter((s) => madePickOf(s) === null)).size,
    },
    passes: steps.filter(
      ({ event, desk }) =>
        event.act.type === "read" &&
        passNameOf(desk) === "계속해요" &&
        // 새 글을 이 이름으로 넘기던 때의 기록이다
        !event.textKo.includes("'다 읽었어요'를 누름"),
    ).length,
    retried: steps.filter((s, i) => isRetried(steps.slice(0, i), s, keep))
      .length,
    explained: words.filter(
      (word, i) => words.findIndex((w) => sameText(w, word)) === i,
    ),
  };
}

// ── 수업의 가름(13절 C333) ──

type PartFacts = {
  sets: PracticeSet[];
  /** 읽기 확인에서 해 본 활동의 셈. */
  check: LiveTally;
  practices: NonNullable<LiveRecap["practices"]>;
};

/**
 * 활동의 수로 센다. 마지막 결과가 틀림이거나 모름이면 missed 이고, 아니면 처음 맞힌 때의 결과다.
 * 만든 활동은 앱이 맞고 틀림을 정하지 않으므로 tried 에만 든다('모르겠어요'로 남으면 missed 에도 든다).
 */
function tallyOf(
  ids: readonly string[],
  items: readonly LiveRecapItem[],
  left: ReadonlyMap<string, string>,
): LiveTally {
  const ends = ids.map((id) =>
    left.has(id)
      ? "missed"
      : items.find((i) => i.deskId === id && isRight(i.outcome))?.outcome,
  );
  const countOf = (end: string) => ends.filter((e) => e === end).length;
  return {
    tried: ids.length,
    unaided: countOf("unaided"),
    aided: countOf("aided"),
    missed: countOf("missed"),
  };
}

function partFactsOf(
  steps: readonly DidStep[],
  items: readonly LiveRecapItem[],
  left: ReadonlyMap<string, string>,
): PartFacts {
  const sets = setsOf(steps);
  const idsIn = (isOwn: (item: LiveRecapItem) => boolean) => [
    ...new Set(items.filter(isOwn).map((i) => i.deskId)),
  ];
  const checked = idsIn(({ part }) => part?.kind === "check");
  return {
    sets,
    check: tallyOf(checked, items, left),
    practices: sets.map((set) => {
      const { no, from, story, size } = set;
      const stage = story?.paper.stage;
      const text =
        stage && stage.kind !== "write" ? stage.story : packNow().story;
      const own = idsIn(
        ({ part, deskId }) =>
          part?.kind === "practice" && part.no === no && isItemOf(set, deskId),
      );
      return {
        no,
        from,
        storyTitle: text?.title ?? "",
        size,
        tally: tallyOf(own, items, left),
        isStopped: isStoppedSet(set),
      };
    }),
  };
}

const peekCountsOf = ({ log, sorted }: PeekFacts): LiveRecap["peekCounts"] => {
  if (log.untold.length > 0) return null;
  const counts = { direct: 0, before: 0, review: 0, other: 0 };
  for (const { sort } of sorted) counts[sort]++;
  return counts;
};

/** 끝 종이. 부모님이 정한 것(parent)은 셈에 쓰지 않으므로 부르는 쪽이 더한다. */
export function recapOf(
  steps: readonly DidStep[],
  start: Desk1,
  endedBy: LiveRecap["endedBy"],
  source: LiveSource,
  log: PeekLog = peekLogOf({ steps }),
  open: readonly LiveSay[] = packNow().opening,
): Omit<LiveRecap, "parent"> {
  const { lexicon, unitWords } = source;
  const keep = keepOf(steps);
  const peeks = peekFactsOf(steps, log);
  const partAt = partsOf(steps);
  const items = steps.flatMap((step, i): LiveRecapItem[] => {
    if (!step.event.did && step.event.act.type !== "stuck") return [];
    const past = steps.slice(0, i);
    const { during: peeked, before } = peeks.on(step);
    const outcome = withPeeks(outcomeOf(past, step, keep, source), peeked);
    const isCounted = outcome !== "unmarked" && outcome !== "none";
    const helps = withPeekHelps(helpsOf(past, step, keep, source), peeked);
    return [
      {
        turn: step.turn,
        deskId: step.desk.id,
        kind: step.desk.stage.kind,
        category: step.desk.category,
        askKo: askOf(step.desk),
        childText: childTextOf(step),
        outcome: isCounted ? outcome : null,
        noReply: step.noReply,
        answerShown: isAnswerSeen(keep, step),
        priorHelp: helps && helps.length > 0,
        helps,
        written: writtenOf(steps, i, log, open),
        peeked: peeked?.map(barePeek) ?? null,
        peekedBefore: before?.map(barePeek) ?? null,
        madePick: madePickOf(step),
        part: partAt(step.turn),
      },
    ];
  });
  /**
   * 맞히지 못하고 남은 활동의 id 와 물음. 활동마다 마지막 결과로 정한다.
   * 만든 활동은 앱이 맞고 틀림을 정하지 않으므로 '모르겠어요'만 결과다. 그 뒤에 선생님의 정답과 다르게 답한 것은 풀린 것이 아니라서 그대로 남는다.
   * 글로 쓰는 종이는 모르겠다고 한 채 남았어도 넣지 않는다. 읽기 수업의 필수 통과 과제가 아니다(13절 C325). '모르겠어요'를 누른 횟수(totals)에는 든다.
   */
  const left = new Map<string, string>();
  for (const { turn, deskId, kind, outcome, askKo } of items) {
    if (kind === "write") continue;
    const act = steps.find((s) => s.turn === turn)?.event.act;
    const isOther = act?.type === "answer" && act.verdict === "wrong";
    if (outcome === "wrong" || outcome === "dontKnow") left.set(deskId, askKo);
    else if (outcome !== null || !isOther) left.delete(deskId);
  }
  const { sets, check, practices } = partFactsOf(steps, items, left);
  // 하지 않은 채 끝난 것: 끝날 때 책상에 놓여 있던 것, 앱이 지키던 것, 선생님이 내려놓은 것, 누르기 전에 바뀐 것
  const last = steps.at(-1);
  const end = last?.deskAfter ?? start;
  /**
   * 마치자고 권한 차례에 선생님이 적은 까닭. 그대로 놓인 책상의 까닭으로만 읽는다.
   * 책상이 바뀌었으면 떠난 활동의 까닭일 수 있고, 앞서 지키던 활동을 내려놓는 데 쓰인 까닭은 그 활동에 이미 남아 있다.
   */
  const closingWhy = () => {
    const kept = last?.output?.kept;
    if (last?.closing !== "offered") return null;
    if (last.desk.id !== end.id) return null;
    if (kept?.decision !== "let_go" && kept?.decision !== "later") return null;
    const isUsed = keep.events.some(
      (e) => e.turn === last.turn && (e.type === "letGo" || e.type === "later"),
    );
    // later 는 기다리는 활동의 까닭이다. 기다리는 활동이 있으면 책상에 놓인 활동에 붙이지 않는다
    const isForWaiting = kept.decision === "later" && keep.waiting.length > 0;
    return isUsed || isForWaiting ? null : kept.whyKo.trim() || null;
  };
  const undone = [
    ...(isUndone(end, keep.done)
      ? [
          {
            desk: end,
            whyKo: closingWhy(),
            state: "kept" as const,
            isSwapped: false,
          },
        ]
      : []),
    ...[...keep.waiting, ...keep.parked].map((k) => ({
      ...k,
      state: "kept" as const,
      isSwapped: false,
    })),
    ...keep.letGo.map((k) => ({ ...k, state: "letGo" as const })),
    // 추가 연습은 언제든 그만둘 수 있어, 내지 않은 문항은 하다가 만 활동으로 세지 않는다(13절 C333)
  ].filter(({ desk }) => !isFromSet(sets, desk.id));
  // 올렸지만 아이가 하지 않은 활동의 낱말은 세지 않는다. 글이 함께 보이는 활동을 했으면 그 글은 읽은 것이다
  const did = steps.flatMap(({ event, desk }) =>
    event.did
      ? [...(isMainStory(desk.story) ? [start] : []), desk].map((d) => ({
          desk: d,
          deskAfter: d,
        }))
      : [],
  );
  const read = steps.find(
    ({ event, desk }) =>
      event.did && desk.stage.kind === "story" && desk.stage.story?.title,
  );
  const { goalKo, newWords } = packNow();
  return {
    goalKo,
    storyTitle: read?.desk.story?.title ?? null,
    items,
    totals: totalsOf(steps, keep, source, peeks),
    ...flowOf(steps, keep),
    offerTaps: offerTapsOf(steps),
    writes: writesOf(steps, start),
    peekCounts: peekCountsOf(peeks),
    words: newWords1Of(
      withoutSameStory(placed1Of(did)),
      newWords.map((w) => w.en),
      lexicon,
    ).map((w) => ({
      ...w,
      ko:
        newWords.find((n) => n.en === w.word)?.ko ??
        unitWords.find((u) => u.word === w.word)?.ko ??
        "",
    })),
    talks: steps.flatMap(({ input }) =>
      input.kind === "talk" ? [input.text] : [],
    ),
    left: [...left.values()],
    unfinished: undone.flatMap(({ desk, state, whyKo, isSwapped }) =>
      left.has(desk.id)
        ? []
        : [{ deskId: desk.id, askKo: askOf(desk), state, whyKo, isSwapped }],
    ),
    driver: "person",
    endedBy,
    base: { doneAt: baseDoneAtOf(steps), check },
    practices,
    asks: asksOf(steps),
  };
}

export const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ");
