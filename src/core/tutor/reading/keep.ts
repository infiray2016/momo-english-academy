// 하던 활동(덮여서 앱이 지키는 것)과, 답이 말에 보인 활동을 걸음에서 읽는다. 지나온 걸음의 화면 꼴도 여기에서 만든다.

import { tokenize } from "@/core/seed/text";
import { isFromSet, isLetGoHeld, isMissCovered, setsOf } from "./after";
import { sameText } from "./answer";
import {
  type Keep,
  type KeepEvent,
  type KeepStep,
  type KeptDesk,
  type LetGoDesk,
  type LiveStep,
  rulesNow,
  type Tried,
} from "./chain";
import type { LiveKept, LiveTrailItem } from "./contract";
import { type Desk1, isViewOnly, isWriteSkip, isWriting } from "./desk";
import { isPassLost, isReading } from "./heard";
import { canPassOn, isUnsolved } from "./input";
import { packNow } from "./pack";
import type { CountRules } from "./spots";
import type { SayLine } from "./stage-schema";
import {
  allSaidIn,
  askOf,
  deskPutAtOf,
  givenOf,
  isPutAfter,
  liveDeskOf,
  offerLines,
} from "./steps";
import { sum } from "./words";

export function trailOf(steps: readonly LiveStep[]): LiveTrailItem[] {
  const keep = keepOf(steps);
  return steps.map((step, i) => {
    const desk = { ...step.desk, done: step.desk.done || step.event.did };
    return {
      turn: step.turn,
      desk: liveDeskOf(
        desk,
        isShownBefore(keep, step),
        canPassOn(desk, steps.slice(0, i + 1)),
      ),
      deskPutAt: deskPutAtOf(steps.slice(0, i)),
      given: givenOf(step),
      mark: step.mark,
      say: step.live,
      help: step.help,
      point: step.point,
      noReply: step.noReply,
    };
  });
}

export const triedIn = ({
  event,
  input,
}: Pick<KeepStep, "event" | "input">): Tried | null =>
  event.did ? "answered" : input.kind === "stuck" ? "stuck" : null;

/** 아이가 답을 내야 하고 아직 하지 않은 책상인가. 틀리게 답한 책상은 이미 한 것이다. */
export const isOpen = ({ desk, event }: Pick<KeepStep, "desk" | "event">) =>
  !desk.done && !event.did && !isViewOnly(desk.stage);

/** 지키지 않는 종이인가: 쪽지, 답을 정하지 않는 견주기, 선생님이 낸 새 글, 글로 쓰는 종이. */
const isLoose = (desk: Desk1) =>
  (isViewOnly(desk.stage) && !isReading(desk)) || isWriting(desk);

/** 오늘 글은 어느 id 로 놓였든 같은 글이다. */
const doneKeyOf = (desk: Desk1) => (isReading(desk) ? "오늘 글" : desk.id);

/** 아이가 할 것이 남았고 한 번도 하지 않은 책상인가(답을 내야 하는 활동이나, 넘기지 않은 오늘 글. 쓰기 종이는 아니다). */
export const isUndone = (desk: Desk1, done: ReadonlySet<string>) =>
  !desk.done && !isLoose(desk) && !done.has(doneKeyOf(desk));

/** 아이가 방금 한 것을 기다리는 목록에서 뺀다. 덮였던 오늘 글을 다른 id 로 넘긴 때도 같다. */
export const stillKept = <K extends KeptDesk>(
  kept: readonly K[],
  { desk, event }: Pick<KeepStep, "desk" | "event">,
): K[] =>
  kept.filter((k) => !event.did || doneKeyOf(k.desk) !== doneKeyOf(desk));

export function keepOf(steps: readonly KeepStep[]): Keep {
  let waiting: KeptDesk[] = [];
  let parked: KeptDesk[] = [];
  let letGo: LetGoDesk[] = [];
  let isBack = false;
  const sets = setsOf(steps);
  const tried = new Map<string, { desk: Desk1; last: Tried }>();
  const done = new Set<string>();
  /** 적지 않고 넘긴 쓰기 종이. */
  const skipped = new Set<string>();
  const shownAt = new Map<string, number>();
  const meaningShownAt = new Map<string, number>();
  const events: KeepEvent[] = [];
  // 아이에게 보인 말(내어 준 말까지). 응답 없는 걸음에서는 앞 차례의 말이 그대로 남는다
  let shown: readonly SayLine[] = [];
  for (const [i, step] of steps.entries()) {
    if (!step.noReply) shown = allSaidIn(step);
    const isSetStart = step.input.kind === "practice";
    const { turn, desk, deskAfter, output } = step;
    const { decision = "none", whyKo: why = "" } = output?.kept ?? {};
    const whyKo = why.trim() || null;
    const note = (type: KeepEvent["type"], kept: KeptDesk) =>
      events.push({ turn, type, ...kept });
    const last = triedIn(step);
    if (last) tried.set(desk.id, { desk, last });
    if (step.event.did && !isPassLost(step)) done.add(doneKeyOf(desk));
    if (isWriteSkip(step)) {
      skipped.add(desk.id);
      // 모르겠다고 한 뒤에 넘긴 종이는 막힌 채로 남은 활동이 아니다
      if (tried.get(desk.id)?.last === "stuck") tried.delete(desk.id);
    }
    waiting = stillKept(waiting, step);
    letGo = stillKept(letGo, step);
    if (isSetStart) {
      parked = waiting;
      waiting = [];
    }
    const isMoved = deskAfter.id !== desk.id;
    // 하지 않은 채 떠났는가. 떠난 것을 앱이 지키는가(isKept)와는 다른 물음이다
    const isLeft = isMoved && isOpen(step) && !isWriteSkip(step);
    // 아이가 아무 입력도 내지 않은 것만 지킨다. 답했거나 모르겠다고 한 활동은 다시 볼지를 선생님이 정한다. 쓰기 종이는 손대지 않았어도 쪽지처럼 지키지 않는다.
    // 오늘 글은 '계속해요'를 누르기 전이면 지킨다(읽다가 모르겠다고 한 것도 읽던 중이다)
    // 앞 묶음에서 하지 않고 남긴 문항은 새 묶음을 고르면 지키지 않는다
    const isLeftover = isSetStart && isFromSet(sets, desk.id);
    const isKept =
      !isLeftover &&
      (isReading(desk)
        ? isMoved && isUndone(desk, done)
        : isMissCovered(steps.slice(0, i), step) ||
          (isLeft && !isWriting(desk) && !tried.has(desk.id)));
    const covered = isKept
      ? { desk, coveredAt: turn, whyKo: decision === "later" ? whyKo : null }
      : null;
    if (covered && isSetStart) parked = [covered, ...parked];
    else if (covered) waiting = [covered, ...waiting];
    const back = waiting.find((k) => k.desk.id === deskAfter.id);
    const [front] = waiting;
    // 모르겠다고 한 책상이나 쓰기 종이를 바꾸는 차례의 let_go 는 그 책상의 이야기이므로, 앞서 지키던 것을 내려놓지 않는다
    const isAboutLeft =
      (isLeft && !covered) || isLetGoHeld(steps.slice(0, i), step);
    const isDropped =
      decision === "let_go" && !isAboutLeft && front && front !== back;
    if (covered && !isDropped) note("covered", covered);
    if (isDropped) {
      const dropped = { ...front, whyKo };
      waiting = waiting.slice(1);
      letGo.push({ ...dropped, isSwapped: false });
      note("letGo", dropped);
    } else if (
      decision === "later" &&
      isMoved &&
      !covered &&
      front &&
      front !== back
    ) {
      const later = { ...front, whyKo: whyKo ?? front.whyKo };
      waiting = [later, ...waiting.slice(1)];
      note("later", { ...later, whyKo });
    }
    if (
      isMoved &&
      isLoose(desk) &&
      !desk.done &&
      !done.has(doneKeyOf(desk)) &&
      !(isWriting(desk) && (tried.has(desk.id) || skipped.has(desk.id)))
    ) {
      const moveWhy = step.noReply ? "" : (output?.move?.whyKo ?? "");
      // 쓰기 종이를 두고 적은 let_go 의 까닭은 그 종이를 바꾼 까닭이다
      const ownWhy = isAboutLeft && decision === "let_go" ? whyKo : null;
      const swapped = {
        desk,
        coveredAt: turn,
        whyKo: ownWhy ?? (moveWhy.trim() || null),
      };
      // 쓰기 종이는 하지 않은 채 남아도 못한 것이 아니다(13절 C325)
      if (!isWriting(desk)) letGo.push({ ...swapped, isSwapped: true });
      note("swapped", swapped);
    }
    if (back) {
      waiting = waiting.filter((k) => k !== back);
      const isOwn = output?.useMaterial === back.desk.id;
      const byApp = step.noReply ? "backBySkip" : "backByApp";
      note(isOwn ? "backByTeacher" : byApp, back);
    }
    letGo = letGo.filter((k) => k.desk.id !== deskAfter.id);
    if (isPutAfter(step)) isBack = back !== undefined;
    // 틀린 문제는 다시 고를 수 있게 답한 채로 책상에 남는다. 그때 답을 들었으면 보인 것이다
    if (
      (!deskAfter.done || isUnsolved(deskAfter, steps.slice(0, i + 1))) &&
      !shownAt.has(deskAfter.id) &&
      saysAnswer(shown, deskAfter)
    )
      shownAt.set(deskAfter.id, turn);
    // 덮인 채 기다리는 활동도 이미 놓인 활동이다. 그동안 내어 준 말에 답이 보였으면 보인 것이다
    const offered = offerLines(output?.offers ?? []);
    for (const k of waiting)
      if (!shownAt.has(k.desk.id) && saysAnswer(offered, k.desk))
        shownAt.set(k.desk.id, turn);
    if (
      !deskAfter.done &&
      !meaningShownAt.has(deskAfter.id) &&
      saysMeaning(shown, deskAfter)
    )
      meaningShownAt.set(deskAfter.id, turn);
    // 묶음이 끝나면 고르기 전부터 지키던 활동으로 돌아간다. 묶음에서 하지 않고 남은 문항은 지키지 않는다
    if (sets.some((s) => s.endAt === i)) {
      waiting = parked;
      parked = [];
    }
  }
  return {
    waiting,
    parked,
    letGo,
    isBack,
    tried,
    done,
    shownAt,
    meaningShownAt,
    events,
  };
}

/** 화면에 주는 꼴. */
export const liveKeptOf = ({ waiting }: Keep): LiveKept[] =>
  waiting.map(({ desk, coveredAt, whyKo }) => ({
    deskId: desk.id,
    askKo: askOf(desk),
    coveredAt,
    whyKo,
  }));

export const wordsIn = (text: string) =>
  tokenize(text)
    .filter(({ kind }) => kind === "word" || kind === "number")
    .map((t) => t.text.toLowerCase());

/** 말에 그 글이 몇 번 나오는가. 영어는 낱말로, 한국어는 끝의 구두점을 떼고 글자로 견준다. */
function timesSaid(texts: readonly string[], phrase: string): number {
  const own = wordsIn(phrase);
  if (/[가-힣]/.test(phrase) || own.length === 0) {
    const bare = oneSpaced(phrase).replace(/[\s.,!?~…]+$/, "");
    if (bare === "") return 0;
    return sum(texts.map((t) => oneSpaced(t).split(bare).length - 1));
  }
  return sum(
    texts.map((text) => {
      const words = wordsIn(text);
      return words.filter((_, i) => own.every((w, k) => words[i + k] === w))
        .length;
    }),
  );
}

/** 고르기의 보기를 부른 횟수. 더 긴 보기(go home)에 든 짧은 보기(go)는 부른 것으로 세지 않는다. */
function timesNamed(
  texts: readonly string[],
  option: string,
  options: readonly string[],
): number {
  const longer = options.filter(
    (o) => !sameText(o, option) && timesSaid([o], option) > 0,
  );
  const within = longer.map(
    (o) => timesSaid(texts, o) * timesSaid([o], option),
  );
  return timesSaid(texts, option) - sum(within);
}

/** 보기를 모두 부른 물음 문장("run 일까요, runs 일까요?")을 뺀 말. 무엇을 고를지 묻는 것이지 답을 알려 준 것이 아니다. */
const withoutAsking = (text: string, options: readonly string[]) =>
  text
    .split(/(?<=[.!?…]["'”’)]*)\s+/)
    .filter(
      (line) =>
        !/\?["'”’)]*$/.test(line.trim()) ||
        options.some((o) => timesNamed([line], o, options) <= 0),
    )
    .join(" ");

/**
 * 말에 그 활동의 답이 들어 있는가. 응답을 막는 데 쓰지 않고 기록에만 남긴다.
 * 고르기는 보기를 모두 부른 물음 문장만 빼고 본다. 두 보기를 견주어 설명한 말("run 이 아니라 runs 예요")은 답을 알려 준 것이다. 애매하면 보인 것으로 센다.
 */
export function saysAnswer(
  say: readonly SayLine[],
  { id, stage, story }: Pick<Desk1, "stage" | "story"> & { id?: string },
): boolean {
  if (stage.kind === "write") return false;
  const { find, choose, build, compare } = stage;
  const texts = say.flatMap(({ ko, en }) => [ko, en ?? ""]);
  // 물음과 보기가 영어인 수업에서는 답을 우리말로 말한 것도 답을 말한 것이다
  const cue = id === undefined ? undefined : packNow().shownCues[id];
  if (cue && texts.some((text) => cue.test(text))) return true;
  if (stage.kind === "choose") {
    if (!choose) return false;
    const { answer, options } = choose;
    const told = texts.map((text) => withoutAsking(text, options));
    return timesNamed(told, answer, options) > 0;
  }
  const answers = {
    find: [
      story?.sentences.find((s) => sameText(s.id, find?.answerId ?? ""))?.en,
    ],
    build: [build?.answerEn, ...(build?.alsoOk ?? [])],
    compare: [compare?.answerWord],
    story: [],
    note: [],
    speak: [],
  }[stage.kind];
  return answers.some((answer) => answer && timesSaid(texts, answer) > 0);
}

/**
 * 답이 오늘 글의 문장 하나의 뜻인 쓰기 활동(ANSWER_IN 에 적힌 것)에서, 말에 그 뜻이 들어 있는가.
 * 우리말은 토씨와 끝이 바뀌므로 도움의 셈과 같은 말(CUES_KO 의 answer)로 본다. 애매하면 보인 것으로 센다. 영어 문장은 물음에 이미 적혀 있어 답이 아니다.
 */
export function saysMeaning(
  say: readonly SayLine[],
  { id, stage, isMade }: Pick<Desk1, "id" | "stage" | "isMade">,
): boolean {
  if (stage.kind !== "write" || isMade) return false;
  const { answerIn, cuesKo } = packNow();
  return (answerIn[id] ?? []).some((line) =>
    say.some(({ ko }) => cuesKo[line]?.answer.test(ko)),
  );
}

const oneSpaced = (text: string) => text.trim().replace(/\s+/g, " ");

/** 이 차례의 입력보다 앞서, 그 활동의 답이 말에 보였는가. */
export const isShownBefore = (
  { shownAt }: Keep,
  { turn, desk }: Pick<KeepStep, "turn" | "desk">,
) => (shownAt.get(desk.id) ?? turn) < turn;

/** 끝 종이의 answerShown. 답이 문장의 뜻인 쓰기 활동까지 센다. */
export const isAnswerSeen = (
  keep: Keep,
  step: Pick<KeepStep, "turn" | "desk">,
): boolean =>
  isShownBefore(keep, step) ||
  (keep.meaningShownAt.get(step.desk.id) ?? step.turn) < step.turn;

// ── 선생님이 답이 든 문장을 적은 활동 ──

/** 책상에 함께 놓인 글에서 그 id 의 문장. 없으면 null. */
export const lineOn = ({ story }: Pick<Desk1, "story">, id: string) =>
  story?.sentences.find((s) => sameText(s.id, id))?.en ?? null;

/** 만든 choose 마다 선생님이 적은, 답이 든 문장의 영어. 활동이 처음 놓인 걸음에서만 읽는다. 적지 않았거나 책상의 글에 없는 id 이면 들지 않는다. */
export function answerLinesOf(
  steps: readonly KeepStep[],
): Record<string, string> {
  const seen = new Set<string>();
  const out: Record<string, string> = {};
  for (const { desk, deskAfter, output } of steps) {
    seen.add(desk.id);
    const isNew = !seen.has(deskAfter.id) && output?.stage?.kind === "choose";
    const id = output?.answerSentenceId ?? null;
    const line = isNew && id !== null ? lineOn(deskAfter, id) : null;
    if (line !== null) out[deskAfter.id] = line;
    seen.add(deskAfter.id);
  }
  return out;
}

/**
 * 이 걸음들에서 만든 활동의 답 문장까지 든 규칙(준비된 새 이야기의 답 문장도 그대로 든다). 선생님이 만든 활동의 앞선 도움을 셀 때만 쓴다.
 * 선생님이 문장을 잘못 적으면 틀림과 모름이 엉뚱한 문장에 남으므로, 준비된 활동의 결과를 세는 데는 쓰지 않는다.
 */
export const countRulesOf = (steps: readonly KeepStep[]): CountRules => ({
  ...rulesNow(),
  answerLines: { ...rulesNow().answerLines, ...answerLinesOf(steps) },
});
