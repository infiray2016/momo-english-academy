// 화면의 단위 시험이 함께 쓰는 서버의 값. 책상 · 수업 · 차례의 값은 소리 시험과 같은 것을 쓰고, 여기에는 끝 종이와 마친 뒤의 값을 더한다.
import type {
  LiveAfter,
  LiveDesk,
  LiveLessonInfo,
  LivePracticeFrom,
  LiveRecap,
  LiveRecapItem,
  LiveView,
} from "@/core/tutor/reading/contract";
import { isViewOnly } from "@/core/tutor/reading/desk";
import { deskOf as plainDeskOf, viewOf } from "../voice/views";

export * from "../voice/views";

/** 준비된 활동 하나. 보기만 하는 종이인가를 엔진과 같은 기준으로 적는다. */
export const deskOf = (id: string, over: Partial<LiveDesk> = {}): LiveDesk => {
  const desk = plainDeskOf(id);
  const isOnlySeen = isViewOnly(desk.stage);
  return { ...desk, isViewOnly: isOnlySeen, canPass: isOnlySeen, ...over };
};

/** 아이가 이미 답했고, 선생님이 그 종이를 둔 채 말을 잇는 활동. */
export const didDeskOf = (id: string, over: Partial<LiveDesk> = {}) =>
  deskOf(id, { done: true, canPass: true, ...over });

export const itemOf = (
  turn: number,
  kind: LiveRecapItem["kind"],
  askKo: string,
  over: Partial<LiveRecapItem> = {},
): LiveRecapItem => ({
  turn,
  deskId: `d${turn}`,
  kind,
  category: "comprehension",
  askKo,
  childText: null,
  outcome: null,
  noReply: null,
  answerShown: false,
  priorHelp: null,
  written: null,
  ...over,
});
export const recapOf = (over: Partial<LiveRecap> = {}): LiveRecap => ({
  goalKo: "목표",
  storyTitle: "My Brother's Morning",
  items: [],
  totals: { unaided: 0, aided: 0, wrong: 0, dontKnow: 0 },
  words: [],
  talks: [],
  left: [],
  unfinished: [],
  driver: "person",
  endedBy: "teacher",
  ...over,
});

/** 기본 수업을 마친 뒤의 상태. 두 쪽 모두 고를 수 있고 새 이야기를 권한다. */
export const afterOf = (over: Partial<LiveAfter> = {}): LiveAfter => ({
  baseDoneAt: 4,
  practice: null,
  more: {
    same: { count: 2, blockedKo: null },
    new: { count: 2, blockedKo: null },
    recommend: "new",
    whyKo: "이야기를 잘 살펴봤으니 새 이야기도 읽어 봐요.",
  },
  askCards: [
    "wakes up은 무슨 뜻이에요?",
    "He는 누구를 가리켜요?",
    "왜 drinks에는 s가 붙어요?",
    "이 문장을 다시 읽어 주세요.",
  ],
  ...over,
});
/** 한 수업에서 풀 수 있는 묶음의 수를 다 채운 쪽에 서버가 주는 글. */
export const LIMIT_KO = "이 이야기 문제는 오늘 여기까지예요.";
/** 한쪽이 묶음 수의 한계에 닿아 다른 쪽만 고를 수 있는 상태. */
export const limitMoreOf = (
  from: LivePracticeFrom,
): NonNullable<LiveAfter["more"]> => {
  const open = { count: 2, blockedKo: null };
  const more = {
    same: open,
    new: open,
    whyKo: "이 이야기로 더 해 볼 수 있어요.",
  };
  return {
    ...more,
    [from]: { count: 0, blockedKo: LIMIT_KO },
    recommend: from === "same" ? "new" : "same",
  };
};
/** 34단어 글을 6단계 이야기 수업의 꼴로 둔 것. */
export const LESSON: LiveLessonInfo = {
  id: "story-1",
  titleKo: "형의 아침",
  genreKo: "이야기",
  level: 6,
  goalKo: "목표",
  paragraphStarts: {},
  practiceKo: {
    same: "지금 읽은 이야기로 더 연습하기",
    new: "새로운 짧은 글로 도전하기",
  },
};
/** 마친 뒤에 아이가 고를 차례인 수업. */
export const doneViewOf = (
  after: Partial<LiveAfter> = {},
  over: Partial<LiveView> = {},
): LiveView =>
  viewOf({
    turn: 4,
    closeOffer: true,
    after: afterOf(after),
    lesson: LESSON,
    ...over,
  });
