// 소리와 듣기의 단위 시험이 쓰는 서버의 값. 재료는 엔진 시험의 34단어 글이다(tests/fixtures/tutor/engine).
import type {
  LiveDesk,
  LiveGiven,
  LiveKept,
  LivePending,
  LiveTrailItem,
  LiveView,
} from "@/core/tutor/reading/contract";
import { MATERIALS } from "../engine/base-material";
import { STORY } from "../engine/past-material";

const isViewOnly = ({ kind }: LiveDesk["stage"]) =>
  kind === "story" || kind === "note";
export const deskOf = (id: string, over: Partial<LiveDesk> = {}): LiveDesk => {
  const found = MATERIALS.find((m) => m.id === id);
  if (!found) throw new Error(id);
  const { stage, category } = found;
  const story =
    stage.kind === "write"
      ? STORY
      : (stage.story ??
        (stage.kind === "find" ||
        (stage.kind === "choose" && stage.choose?.stemEn === null)
          ? STORY
          : null));
  return {
    id,
    isMade: false,
    category,
    stage,
    story,
    done: false,
    isMarked: stage.kind === "choose" || stage.kind === "find",
    isViewOnly: isViewOnly(stage),
    canPass: isViewOnly(stage),
    answerShown: false,
    ...over,
  };
};
/** 수업 도중에 새로 만든 문장 만들기. 같은 글의 카드가 둘이다. */
export const buildDesk = (over: Partial<LiveDesk> = {}): LiveDesk => ({
  ...deskOf("m5"),
  id: "t1",
  isMade: true,
  stage: {
    kind: "build",
    taskKo: "문장을 만들어요.",
    story: null,
    find: null,
    choose: null,
    build: {
      frameEn: null,
      tiles: ["takes", "My brother", "the", "bus", "the"],
      answerEn: "My brother takes the bus.",
      alsoOk: [],
    },
    compare: null,
    speak: null,
    note: null,
  },
  ...over,
});

export const viewOf = (over: Partial<LiveView> = {}): LiveView => ({
  lessonId: "live-1",
  phase: "child",
  turn: over.trail?.length ?? 0,
  titleKo: "제목",
  goalKo: "목표",
  teacherNameKo: "미나",
  say: [],
  help: null,
  desk: deskOf("m1"),
  deskPutAt: 0,
  deskIsBack: false,
  kept: [],
  point: null,
  mark: null,
  pending: null,
  trail: [],
  recap: null,
  after: null,
  closeOffer: false,
  whyKo: null,
  resumed: false,
  ...over,
});

export const stepOf = (
  turn: number,
  desk: LiveDesk,
  given: LiveGiven,
  over: Partial<LiveTrailItem> = {},
): LiveTrailItem => ({
  turn,
  desk: {
    ...desk,
    done: desk.done || !["talk", "stuck", "practice"].includes(given.kind),
  },
  deskPutAt: 0,
  given,
  mark: null,
  say: [],
  help: null,
  point: null,
  noReply: null,
  ...over,
});
export const answerOf = (answer: string): LiveGiven => ({
  kind: "answer",
  answer,
  text: answer,
});
export const talkOf = (text: string): LiveGiven => ({ kind: "talk", text });

export const waitingOf = (
  turn: number,
  given: LiveGiven,
  over: Partial<LivePending> = {},
): LivePending => ({
  turn,
  round: 1,
  given,
  state: "waiting",
  why: null,
  elapsedMs: 100,
  slowAfterMs: 12_000,
  canRetry: false,
  ...over,
});
export const stalledOf = (
  turn: number,
  given: LiveGiven,
  over: Partial<LivePending> = {},
): LivePending =>
  waitingOf(turn, given, {
    state: null,
    why: "cancelled",
    canRetry: true,
    ...over,
  });

/** 앱이 지키는 하던 활동. */
export const keptDeskOf = (over: Partial<LiveKept> = {}): LiveKept => ({
  deskId: "m2",
  askKo: "형은 학교에 어떻게 가나요?",
  coveredAt: 2,
  whyKo: null,
  ...over,
});
