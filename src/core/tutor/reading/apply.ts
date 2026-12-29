// 선생님의 응답 하나를 걸음으로 적고 책상에 옮긴다. 응답 없이 닫는 걸음도 여기에서 적는다.
import {
  type AfterStep,
  baseDoneAtOf,
  chosenOf,
  fillingOf,
  partOf,
} from "./after";
import type { Held, LiveStep, RoundNote } from "./chain";
import type { LivePending } from "./contract";
import {
  type Desk1,
  isViewOnly,
  isWriteSkip,
  pointedOn,
  pointText,
} from "./desk";
import { isPassLost } from "./heard";
import { isStuckOn, isUnsolved, readTalkAs } from "./input";
import { keepOf, lineOn, stillKept } from "./keep";
import type { LiveTurn } from "./live-schema";
import {
  deskKo,
  isOnPaper,
  moveDesk,
  onOwnStory,
  putBack,
  putReady,
  stayOn,
  waitingStepOf,
} from "./move";
import { shelfNow } from "./pack";
import type { LessonState } from "./state";
import { oneTaskOf } from "./task";
import { englishInKoOf } from "./written";

/** 오늘 글이 놓인 활동. 수업은 이 종이로 열린다. */
export const START = "m1";

const stepBaseOf = (held: Held) => ({
  turn: held.turn,
  place: held.input.kind,
  placeKo: held.placeKo,
  didKo: held.didKo,
  input: held.input,
  desk: held.desk,
  mark: held.mark,
  point: null,
  facts: held.facts,
  factsKo: held.factsKo,
  dropped: null,
  closing: "none" as const,
  rounds: held.rounds,
});

/** 끝난 부름을 보관한 입력에 적는다. */
export function noteRound(
  held: Held,
  outcome: RoundNote["outcome"],
  endedAt: number,
  issues: readonly string[] = [],
): void {
  held.rounds.push({
    round: held.rounds.length + 1,
    outcome,
    issues: [...issues],
  });
  held.elapsedMs = Math.max(0, endedAt - (held.runningSince ?? endedAt));
}
/** 응답 없이 끝난 부름 뒤에 입력을 보관한다. 말 · 도움 · 짚은 곳은 입력을 받기 직전으로 돌아가고, 표시와 책상의 done 은 그대로다. */
export function keepHeld(
  state: LessonState,
  held: Held,
  why: NonNullable<LivePending["why"]>,
): void {
  held.runningSince = null;
  held.why = why;
  Object.assign(state, held.before);
  state.phase = "stalled";
}
/** 보관한 입력을 응답 없는 걸음으로 닫는다. 아이가 한 일은 그대로 남는다. */
export function closeHeld(
  state: LessonState,
  held: Held,
  noReply: NonNullable<LiveStep["noReply"]>,
): void {
  Object.assign(state, held.before);
  if (isPassLost({ ...held, noReply })) {
    const { desk } = state.table;
    state.table = { ...state.table, desk: { ...desk, done: held.desk.done } };
  }
  state.chain.steps.push({
    ...stepBaseOf(held),
    event: held.event,
    noReply,
    say: [],
    live: [],
    help: null,
    deskAfter: state.table.desk,
    output: null,
    issues: held.rounds.flatMap((r) => r.issues),
  });
  state.chain.held = null;
}

/** 이 입력으로 지금 책상을 마쳤는가. 마쳤으면 앱이 하던 활동을 다시 놓을 수 있다. */
function isOver({ table: { desk }, chain }: LessonState, held: Held): boolean {
  const isDone = desk.done && !isUnsolved(desk, [...chain.steps, held]);
  return isDone || isWriteSkip(held);
}
/** 이 차례 뒤에 앱이 다시 놓을 수 있는 하던 활동. 더 풀기를 고른 차례에는 다시 놓지 않는다. 묶음이 끝날 때까지 따로 둔다. */
const waitingAt = (steps: readonly LiveStep[], held: Held) =>
  held.input.kind === "practice" ? [] : stillKept(keepOf(steps).waiting, held);

/** 응답 없이 이어 간다. 마친 책상에 머물지 않게, 기다리던 활동이 있으면 앱이 바로 놓는다. */
export function skipHeld(
  state: LessonState,
  held: Held,
  noReply: NonNullable<LiveStep["noReply"]>,
): void {
  const { steps } = state.chain;
  const [back] = waitingAt(steps, held);
  const isBack = isOver(state, held) && back !== undefined;
  const filling = isBack
    ? null
    : fillingOf(steps, waitingStepOf(held), { done: false });
  if (isBack) state.table = putBack(state.table, back);
  else if (filling !== null) state.table = putReady(state.table, filling);
  closeHeld(state, held, noReply);
  // 짚은 곳은 앞 책상의 문장이다
  if (isBack || filling !== null) state.point = null;
  state.phase = "child";
}

/** 읽기 확인의 표시가 빠졌거나 어긋난 것을 적는다. 앱이 짐작해 채우지 않는다. */
function noteChecks(
  steps: readonly LiveStep[],
  step: LiveStep,
  { isCheck }: LiveTurn,
  isPlaced: boolean,
  isFirstOffer: boolean,
): void {
  if (isCheck && (!isPlaced || isViewOnly(step.deskAfter.stage)))
    step.issues.push(
      "읽기 확인으로 표시했지만 이번에 올린 물음이 없어 표시를 쓰지 않았다",
    );
  const isChecked = steps.some(
    ({ turn, event }) =>
      (event.did || event.act.type === "stuck") &&
      partOf(steps, turn).kind === "check",
  );
  if (isFirstOffer && !isChecked)
    step.issues.push("아이가 읽기 확인을 하나도 하지 않은 채 맺기를 권했다");
}

/** 선생님의 응답 하나를 걸음으로 적고 책상에 옮긴다. text 는 응답의 글 그대로다(다음 차례의 대화에 싣는다). */
export function applyTurn(
  state: LessonState,
  held: Held,
  {
    text,
    output,
    issues,
  }: {
    text: string;
    output: LiveTurn;
    issues: readonly string[];
  },
): LiveStep {
  const { steps } = state.chain;
  const { event } = held;
  const before = state.table;
  const step: LiveStep = {
    ...stepBaseOf(held),
    event:
      held.input.kind === "talk"
        ? readTalkAs(event, output.read.signal)
        : event,
    noReply: null,
    say: output.say,
    live: output.live,
    help: output.help,
    deskAfter: before.desk,
    output,
    issues: [...issues],
    closing: output.done ? "offered" : "none",
  };
  const waiting = waitingAt(steps, held);
  // 만든 활동의 과제는 물음 한 곳에만 둔다. 걸음의 output 에는 선생님이 적은 그대로 남는다
  const made = output.stage && oneTaskOf(output.stage);
  const own: AfterStep = waitingStepOf(held);
  const isStuck = isStuckOn(steps, held);
  const asked = { ...output, stage: made ? made.stage : output.stage };
  const { stage, useMaterial, issue } = isStuck
    ? { ...asked, issue: null }
    : chosenOf(steps, own, asked);
  const chosen = { ...output, useMaterial, stage };
  const isMissed = (desk: Desk1) => isUnsolved(desk, [...steps, held]);
  const wanted = moveDesk(
    stage ? before : onOwnStory(before, useMaterial),
    chosen,
    waiting,
    isOver(state, held),
    isMissed,
  );
  const isAsking = held.input.kind === "talk" && isUnsolved(before.desk, steps);
  const { strayKo, ...next } =
    isStuck || (isAsking && isOnPaper(before, wanted, chosen))
      ? stayOn(before, wanted, chosen)
      : wanted;
  if (issue !== null) {
    step.issues.push(issue);
    next.isPlaced = false;
  }
  // 고른 묶음이 바로 열리고 멈춰 있지 않게, 놓인 것이 없으면 앱이 쓸 수 있는 첫 문항을 놓는다. 다시 부르지 않는다
  const isMoved =
    next.table.desk.id !== before.desk.id ||
    (before.desk.done && !next.table.desk.done);
  // 넘어가자고 했는데 막힌 문제가 그대로 남으면, 오늘 글을 놓아 '계속해요'로 다음으로 가게 한다. 마치자고 한 차례에는 마치는 쪽지가 펴진다
  const isLeftStuck =
    isAsking &&
    output.kept.decision === "let_go" &&
    !wanted.isPlaced &&
    !output.done;
  const filling = isLeftStuck
    ? START
    : isMoved
      ? null
      : fillingOf(steps, own, output);
  if (filling !== null) {
    next.table = putReady(next.table, filling);
    next.issues.push(
      isLeftStuck
        ? `넘어가자고 한 문제 ${before.desk.id} 이 책상에 남아 오늘 글(${filling})을 놓았다`
        : `추가 연습에서 올린 활동이 없어 쓸 수 있는 ${filling} 을 놓았다`,
    );
  }
  if (next.isPlaced && made?.unusedTaskKo)
    step.unusedTaskKo = made.unusedTaskKo;
  // 선생님이 만든 활동은 다시 올려도 만든 활동이다
  const isMade = !shelfNow().has(next.table.desk.id);
  const table = { ...next.table, desk: { ...next.table.desk, isMade } };
  step.deskAfter = table.desk;
  step.issues.push(...next.issues);
  step.issues.push(...englishInKoOf(output.lines));
  if (next.isPlaced && output.stage?.kind === "find")
    state.demands[table.desk.id] = output.demand;
  const { answerSentenceId } = output;
  if (
    next.isPlaced &&
    output.stage?.kind === "choose" &&
    answerSentenceId !== null &&
    lineOn(table.desk, answerSentenceId) === null
  )
    step.issues.push(
      `choose 의 답이 든 문장으로 적은 id(${answerSentenceId})가 책상의 글에 없어 쓰지 않았다`,
    );
  if (output.point) {
    // 문장의 id 는 글마다 s1 부터라, 선생님이 정한 책상이 아니면 다른 글의 엉뚱한 문장이 짚인다
    const isByApp = issue !== null || filling !== null || strayKo !== null;
    if (isByApp)
      step.issues.push(
        `책상이 선생님이 정한 것과 달라 짚은 곳(${pointText(output.point)})을 버렸다`,
      );
    const whyKo = isByApp
      ? (strayKo ??
        "네가 정한 책상을 앱이 그대로 놓지 않아, 짚은 곳이 다른 글의 문장이 될 수 있다")
      : pointedOn(table.desk, output.point).whyKo;
    if (whyKo === null) step.point = output.point;
    else step.dropped = { ...output.point, deskKo: deskKo(table.desk), whyKo };
  }
  const isFirstOffer = output.done && baseDoneAtOf(steps) === null;
  steps.push(step);
  noteChecks(steps, step, output, next.isPlaced, isFirstOffer);
  state.chain.held = null;
  state.messages.push(
    { role: "user", content: held.content },
    { role: "assistant", content: text },
  );
  state.table = table;
  state.dropped = step.dropped;
  state.say = output.live;
  state.help = output.help;
  state.point = step.point;
  state.phase = "child";
  return step;
}
