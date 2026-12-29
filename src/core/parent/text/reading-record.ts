// AI 읽기 수업의 기록 줄과 전체 보기의 글(정본 4절 '최근 기록' · 13절 C280 · C287 · C325 ⑤ · AC-R21). 있었던 일만 적고, 익혔는지는 말하지 않는다.
import type { Activity } from "@/core/parent/activity";
import type {
  ReadingCounts,
  ReadingOutcome,
} from "@/core/parent/reading-record";
import { durationText, statusName } from "@/core/parent/text/home";

export const READING_RECORD_TEXT = {
  stories: "읽은 글",
  /** 글의 종이를 넘기지도, 문제를 풀지도 않고 나간 수업. */
  noStory: "글을 보다가 멈췄습니다.",
  problems: "푼 문제",
  noProblem: "푼 문제가 없습니다.",
  prompt: "물음",
  /** 물음을 적지 않고 놓은 활동. */
  noPrompt: "물음 없음",
  answer: "아이의 답",
  result: "결과",
  /** '모르겠어요'를 누른 답. */
  stuck: "모르겠다고 함",
  questions: "아이가 물은 것과 선생님의 답",
  noQuestion: "글로 물은 것이 없습니다.",
  child: "아이",
  teacher: "선생님",
  noAnswer: "답을 받지 못했습니다.",
  practice: "이 기록은 연습 기록입니다. 단원 통과에는 쓰이지 않습니다.",
} as const;

const OUTCOME: Record<NonNullable<ReadingOutcome>, string> = {
  alone: "스스로 답함",
  taught: "배운 뒤에 맞힘",
  helped: "도움을 받고 맞힘",
  aided: "설명이나 도움을 받고 맞힘",
  again: "더 볼 문제",
};
export const outcomeText = (outcome: ReadingOutcome) =>
  outcome === null ? "채점하지 않음" : OUTCOME[outcome];

/** 줄에 적는 갈래의 이름. 차례는 아이의 끝 종이와 같다. */
const COUNTED: readonly [NonNullable<ReadingOutcome>, string][] = [
  ["alone", "스스로 답한 것"],
  ["taught", "배운 뒤에 맞힌 것"],
  ["helped", "도움을 받고 맞힌 것"],
  ["aided", "설명이나 도움을 받고 맞힌 것"],
  ["again", "더 볼 문제"],
];
/**
 * 결과 한 줄: 걸린 시간 · 채점한 문제 수 · 0 이 아닌 갈래마다의 수, 끝내지 않은 수업이면 상태. 셀 수 없거나(지운 기록) 채점한 문제가 없으면 시간만 적는다.
 */
export const readingResultText = (
  { minutes, status }: Pick<Activity, "minutes" | "status">,
  counts: ReadingCounts | null,
): string =>
  [
    durationText(minutes),
    ...(counts && counts.problems > 0
      ? [
          `문제 ${counts.problems}개`,
          ...COUNTED.flatMap(([outcome, name]) =>
            counts[outcome] > 0 ? [`${name} ${counts[outcome]}개`] : [],
          ),
        ]
      : []),
    ...(status === "completed" ? [] : [statusName(status)]),
  ].join(" · ");

const HANGUL = /[가-힣]/;
/** 영어로만 쓴 글이면 화면이 읽는 말을 영어로 정한다. */
export const langOf = (text: string) => (HANGUL.test(text) ? undefined : "en");
