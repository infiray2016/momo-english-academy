// 읽기 수업의 엔진. 꼴은 shape.ts 의 TutorEngine 이고, 끝점은 그 꼴만 본다.
// 시계 · DB · Claude 를 모른다. 받은 상태를 고치지 않고 다음 상태를 돌려준다.
import {
  type AfterStep,
  afterOf,
  afterTextOf,
  baseDoneAtOf,
  checkTextOf,
  setMaterialsOf,
  storyOfSet,
} from "./after";
import {
  applyTurn,
  closeHeld,
  keepHeld,
  noteRound,
  START,
  skipHeld,
} from "./apply";
import { type Held, rulesNow } from "./chain";
import type { LiveFixed, LiveHold, LivePending, LiveView } from "./contract";
import { openTable1 } from "./desk";
import { facts1Of } from "./facts";
import { heardTextOf, readAllTextOf, readFirstOf } from "./heard";
import {
  canPassOn,
  eventOfLive,
  fitReadAll,
  readMove,
  readPeeks,
  readTurn,
} from "./input";
import { keepOf, liveKeptOf, trailOf } from "./keep";
import { parseLive, WIRE_LIVE } from "./live-schema";
import { deskLine, setMaterialsTextOf } from "./move";
import { nowStepOf } from "./outcome";
import { inPack, packNow, shelfNow } from "./pack";
import { addPeeks, peekLogOf, peeksIn } from "./peeks";
import { recapOf } from "./recap";
import { closedLinesOf, liveSayOf } from "./say";
import {
  type ReceivedAct,
  Refused,
  type TutorEngine,
  type TutorNow,
  type TutorRequest,
  type TutorSource,
  type TutorState,
} from "./shape";
import {
  checkRangeOf,
  fillTemplate,
  type LiveSource,
  sourceOf,
} from "./source";
import {
  assertPhase,
  type LessonState,
  nowOf,
  readState,
  roundOf,
} from "./state";
import { deskPutAtOf, givenOf, liveDeskOf, offersAfter } from "./steps";
import {
  againTextOf,
  factsTextOf,
  fairFactsOf,
  keepTextOf,
  madeHelpTextOf,
  untoldTextOf,
} from "./teacher-text";
import { lastTurnOf, leftoverOf } from "./turn-record";
import { slimOf } from "./wire";

const TITLE_KO = "읽기 수업";

// ── 지금 수업에서 ──

const liveOf = (source: TutorSource) => source as LiveSource;
/** 상태를 풀어, 그 수업의 꾸러미와 그 수업을 열 때의 설정값으로 run 을 부른다. */
function within<T>(
  source: TutorSource,
  saved: TutorState,
  run: (state: LessonState, source: LiveSource) => T,
): T {
  const own = liveOf(source);
  const state = readState(saved);
  return inPack(own.lesson, () => run(state, own), state.chain.rules.extra);
}
/** 수업을 열 때 놓인 책상. */
const openedNow = () => openTable1(shelfNow(), START, packNow().story).desk;
/** 아이가 지금 눌러 보낼 수 있는 말. 화면에 주는 것과 받을 때 견주는 것이 같다. */
const offersNow = ({ phase, chain }: LessonState) =>
  phase === "child" ? offersAfter(chain.steps) : [];
const afterNow = ({ chain: { steps, rules } }: LessonState) =>
  afterOf(steps, rules.parent);
/** 마친 뒤에 아이가 고를 차례인가. 선생님이 맺기를 다시 권했는지에 기대지 않는다. */
const isChoosing = (
  { phase }: LessonState,
  after: ReturnType<typeof afterNow>,
) => phase === "child" && after !== null && after.practice === null;

// ── 받을 수 있는가 ──

function assertHere({ chain }: LessonState, lessonId: string): void {
  if (lessonId !== chain.lessonId)
    throw new Refused("bad", "지금 열려 있는 수업의 화면이 아니다");
}
/** cancel · retry · skip 이 가리키는 보관한 입력. */
function heldAt(
  state: LessonState,
  { lessonId, turn, round }: LiveHold,
  phase: "teacher" | "stalled",
): Held {
  assertHere(state, lessonId);
  assertPhase(state, phase);
  const { held } = state.chain;
  if (held?.turn !== turn)
    throw new Refused("behind", "지난 차례에 대한 요청이라 받지 않았다");
  if (round !== roundOf(state))
    throw new Refused("behind", "지난 부름에 대한 요청이라 받지 않았다");
  return held;
}
/** 도는 부름의 입력. */
function runningAt(state: LessonState): Held {
  assertPhase(state, "teacher");
  const { held } = state.chain;
  if (!held) throw new Error("선생님의 차례인데 보관한 입력이 없다");
  return held;
}
/** 받을 수 있는 입력으로 고른다. 내어 준 말은 이름을 채우기 전의 글로 되돌린다. */
function acceptedOf(
  state: LessonState,
  received: ReceivedAct,
  fillName: (text: string) => string,
): ReceivedAct {
  const { desk } = state.table;
  const input = fitReadAll(received, desk);
  assertHere(state, input.lessonId);
  assertPhase(state, "child");
  if (input.deskId !== desk.id)
    throw new Refused("behind", "지난 책상에 대한 입력이라 받지 않았다");
  if (input.turn !== state.chain.steps.length + 1)
    throw new Refused("behind", "지난 차례의 입력이라 받지 않았다");
  if (input.kind === "talk" && input.isOffer) {
    const { text } = input;
    const offer = offersNow(state).find(
      (own) => own === text || fillName(own) === text,
    );
    if (offer === undefined)
      throw new Refused("bad", "선생님이 지금 내어 준 말에 없는 글이다");
    return { ...input, text: offer };
  }
  if (input.kind === "practice") {
    const after = afterNow(state);
    if (!after?.more || !isChoosing(state, after))
      throw new Refused("behind", "지금은 문제를 더 고르는 때가 아니다");
    if (after.more[input.from].blockedKo !== null)
      throw new Refused("bad", "더 풀 문제가 남지 않은 쪽이다");
  }
  return input;
}

// ── 부르기 ──

const requestOf = (
  source: LiveSource,
  { messages, chain }: LessonState,
  held: Held,
): TutorRequest => ({
  system: source.systemOf(checkRangeOf(chain.rules)),
  messages: [...messages, { role: "user", content: held.content }],
  schema: WIRE_LIVE,
});
/** 보관한 입력으로 선생님을 부르는 상태로 바꾼다. */
function startRound(
  source: LiveSource,
  state: LessonState,
  held: Held,
  startedAt: number,
): TutorNow & { request: TutorRequest } {
  held.runningSince = startedAt;
  held.why = null;
  held.elapsedMs = 0;
  state.phase = "teacher";
  state.say = [];
  state.help = null;
  return { ...nowOf(state), request: requestOf(source, state, held) };
}
/** 입력 하나를 보관할 꼴로: 아이가 한 일, 앱의 표시, 선생님에게 보낼 글. */
function heldOf(
  source: LiveSource,
  state: LessonState,
  input: ReceivedAct,
): Held {
  const { chain, messages, table, say, help, point } = state;
  const { steps, rules, opening } = chain;
  const { desk } = table;
  const turn = steps.length + 1;
  const { event, mark, placeKo, didKo } = eventOfLive(desk, input, steps);
  const did = nowStepOf({ turn, input, desk, event, mark });
  const { findDemands, newWords } = packNow();
  const counted = facts1Of({
    steps,
    now: did,
    // 준비된 찾기의 것은 재료에 있고, state 에는 선생님이 만든 찾기의 것이 쌓인다
    demands: { ...state.demands, ...findDemands },
    deferred: null,
    dropped: state.dropped,
    words: newWords.map((w) => w.en),
    lexicon: source.lexicon,
    rules: rulesNow(),
  });
  const facts = fairFactsOf(counted, steps, did, source);
  const own: AfterStep = { ...did, output: undefined };
  const factsKo = [
    factsTextOf(facts),
    heardTextOf(steps, input, opening),
    readAllTextOf(steps, { desk, input }),
    checkTextOf(steps, rules.parent),
    afterTextOf(steps, own),
    setMaterialsTextOf(setMaterialsOf(steps, own), messages),
    madeHelpTextOf(steps, did, source),
    keepTextOf(steps, did),
    againTextOf(steps, did, openedNow(), source),
  ].join("");
  const asked = fillTemplate(source.turnText, {
    deskNow: deskLine({ ...desk, done: desk.done || event.did }, steps, did),
    event: event.textKo,
    facts: factsKo,
  });
  const isFirst = messages.length === 0;
  return {
    turn,
    input,
    desk,
    event,
    mark,
    placeKo,
    didKo,
    facts,
    factsKo,
    content: `${isFirst ? `${source.startText}\n\n` : ""}${untoldTextOf(steps)}${asked}`,
    before: { say, help, point },
    rounds: [],
    runningSince: null,
    why: null,
    elapsedMs: 0,
  };
}

// ── 화면 ──

function pendingOf(
  state: LessonState,
  now: number,
  slowAfterMs: number,
): LivePending | null {
  const { held } = state.chain;
  if (!held || (state.phase !== "teacher" && state.phase !== "stalled"))
    return null;
  const base = {
    turn: held.turn,
    round: roundOf(state),
    given: givenOf(held),
    slowAfterMs,
  };
  if (state.phase === "stalled")
    return {
      ...base,
      state: null,
      why: held.why,
      elapsedMs: held.elapsedMs,
      canRetry: true,
    };
  const elapsedMs = Math.max(0, now - (held.runningSince ?? now));
  return {
    ...base,
    state: elapsedMs > slowAfterMs ? "slow" : "waiting",
    why: null,
    elapsedMs,
    canRetry: false,
  };
}
function lessonInfoOf(): LiveFixed["lesson"] {
  const {
    id,
    titleKo,
    genreKo,
    level,
    goalKo,
    paragraphStarts,
    teachKo,
    practiceKo,
  } = packNow();
  return {
    id,
    titleKo,
    genreKo,
    level,
    goalKo,
    paragraphStarts,
    teachKo,
    practiceKo,
  };
}
/** 지금 수업의 화면 자료. 끝 종이와 소리와 '이어서 하는 수업인가'는 부르는 쪽이 더한다. */
function viewOf(
  { teacherNameKo }: LiveSource,
  state: LessonState,
  { now, slowAfterMs }: { now: number; slowAfterMs: number },
): LiveView {
  const { phase, say, help, table, point, mark, chain } = state;
  const { steps, held, lessonId } = chain;
  const { goalKo } = packNow();
  const keep = keepOf(steps);
  const after = afterNow(state);
  const all = held ? [...steps, held] : steps;
  const readFirst = readFirstOf(table.desk, all);
  return {
    lessonId,
    phase,
    turn: steps.length,
    titleKo: TITLE_KO,
    goalKo,
    lesson: lessonInfoOf(),
    ...(readFirst ? { readFirst } : {}),
    teacherNameKo,
    say,
    offers: offersNow(state),
    help,
    desk: liveDeskOf(
      table.desk,
      keep.shownAt.has(table.desk.id),
      canPassOn(table.desk, all),
    ),
    deskPutAt: deskPutAtOf(steps),
    deskIsBack: keep.isBack,
    kept: liveKeptOf(keep),
    point,
    mark,
    pending: pendingOf(state, now, slowAfterMs),
    trail: trailOf(steps),
    recap: null,
    after,
    closeOffer: isChoosing(state, after),
    whyKo: null,
    resumed: false,
  };
}
const fixedNow = (): LiveFixed => ({
  lesson: lessonInfoOf(),
  stories: Object.fromEntries([
    [START, packNow().story],
    ...packNow().newStories.flatMap(({ id, paper: { stage } }) =>
      stage.kind === "write" || !stage.story ? [] : [[id, stage.story]],
    ),
  ]),
});

// ── 내보내는 것 ──

export const engine: TutorEngine = {
  version: "1",
  readTurn,
  readMove,
  readPeeks,
  sourceOf,

  open: (source, { lessonId, rules }) => {
    const { lesson } = liveOf(source);
    return inPack(lesson, () =>
      nowOf({
        phase: "child",
        chain: {
          lessonId,
          lesson: lesson.id,
          rules,
          opening: [...lesson.opening],
          steps: [],
          held: null,
        },
        messages: [],
        demands: {},
        dropped: null,
        say: [...lesson.opening],
        help: null,
        point: null,
        mark: null,
        table: openTable1(shelfNow(), START, lesson.story),
      }),
    );
  },

  act: (source, saved, received, { receivedAt, fillName }) =>
    within(source, saved, (state, own) => {
      const { chain, table } = state;
      const input = acceptedOf(state, received, fillName);
      const held = heldOf(own, state, input);
      const { turn, mark, event } = held;
      chain.held = held;
      state.table = {
        ...table,
        desk: { ...table.desk, done: table.desk.done || event.did },
        // 고른 묶음의 글로 책상의 글을 맞춘다. 그 묶음에서 글 없이 올린 찾기와 고르기에 다른 글이 함께 놓이지 않게 한다
        lastStory:
          input.kind === "practice"
            ? storyOfSet(chain.steps, input.from)
            : table.lastStory,
      };
      state.mark = mark === null ? null : { turn, verdict: mark };
      return startRound(own, state, held, receivedAt);
    }),

  retry: (source, saved, hold, receivedAt) =>
    within(source, saved, (state, own) =>
      startRound(own, state, heldAt(state, hold, "stalled"), receivedAt),
    ),

  linesOf: (source, textSoFar) =>
    inPack(liveOf(source).lesson, () => liveSayOf(closedLinesOf(textSoFar))),

  answered: (source, saved, text, endedAt) =>
    within(source, saved, (state, own) => {
      const held = runningAt(state);
      const { steps } = state.chain;
      const parsed = parseLive(text);
      if (!parsed.ok) {
        noteRound(held, "invalid", endedAt, parsed.issues);
        keepHeld(state, held, "invalid");
        return { type: "invalid", issues: parsed.issues, ...nowOf(state) };
      }
      const wasDone = baseDoneAtOf(steps) !== null;
      const { value: output, issues } = parsed;
      noteRound(held, "answered", endedAt);
      applyTurn(state, held, { text, output, issues });
      return {
        type: "answered",
        turn: lastTurnOf(steps, own),
        isBaseDone: !wasDone && baseDoneAtOf(steps) !== null,
        ...nowOf(state),
      };
    }),

  stall: (source, saved, why, endedAt) =>
    within(source, saved, (state) => {
      const held = runningAt(state);
      noteRound(held, why, endedAt);
      keepHeld(state, held, why);
      return nowOf(state);
    }),

  cancel: (source, saved, hold, endedAt) =>
    within(source, saved, (state) => {
      const held = heldAt(state, hold, "teacher");
      noteRound(held, "cancelled", endedAt);
      keepHeld(state, held, "cancelled");
      return nowOf(state);
    }),

  skip: (source, saved, hold) =>
    within(source, saved, (state, own) => {
      const held = heldAt(state, hold, "stalled");
      skipHeld(state, held, held.why ?? "failed");
      return { ...nowOf(state), turn: lastTurnOf(state.chain.steps, own) };
    }),

  close: (source, { state: saved, peeks }, why) =>
    within(source, saved, (state, own) => {
      assertPhase(state, "child", "teacher", "stalled");
      const { steps, held, opening, rules } = state.chain;
      if (held) closeHeld(state, held, held.why ?? why);
      state.phase = "closed";
      const { length: turnNo } = steps;
      // 입력에 실려 온 옛 꼴도 같은 목록에 넣는다. 끝난 뒤의 상태로는 더할 수 없어 아이의 차례로 넣는다
      const old = { turnNo, phase: "child", receivedAt: 0 } as const;
      const all = addPeeks(peeks, peeksIn(steps), old) ?? peeks;
      const log = peekLogOf({ steps, peeks: all });
      const recap = {
        ...recapOf(
          steps,
          openedNow(),
          // 기본 수업을 마친 뒤이면 언제 끝내더라도 선생님이 마치자고 한 수업이다
          baseDoneAtOf(steps) === null ? "person" : "teacher",
          own,
          log,
          opening,
        ),
        parent: rules.parent,
      };
      // 끝난 화면에는 기다리는 차례가 없어 때를 쓰지 않는다
      const view = viewOf(own, state, { now: 0, slowAfterMs: 0 });
      return {
        turn: held ? lastTurnOf(steps, own) : null,
        recap: slimOf({ ...view, recap }, fixedNow()),
      };
    }),

  leftoverOf,
  addPeeks,

  view: (source, saved, { now, slowAfterMs, isResumed, voice }) =>
    within(source, saved, (state, own) => ({
      ...viewOf(own, state, { now, slowAfterMs }),
      voice,
      resumed: isResumed,
    })),

  fixedOf: (source) => inPack(liveOf(source).lesson, fixedNow),
};
