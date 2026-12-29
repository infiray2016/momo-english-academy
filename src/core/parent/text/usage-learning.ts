// '학습 시간' · '저장 공간' · '학습 기록' 칸과 기록 하나의 전체 보기의 글(부모 화면 1차 묶음 바, 13절 C280 · C287 — 목업 판 3 의 꼴).
// 이름표와 숫자, 짧은 안내만 둔다. 쉰 날을 나무라는 글을 쓰지 않는다(C284).
import type { Activity } from "@/core/parent/activity";
import type { HourRange } from "@/core/parent/learning-usage";
import {
  resultText,
  statusName,
  summaryText,
  titleText,
} from "@/core/parent/text/home";

export const USAGE_LEARNING_TEXT = {
  // 학습 시간
  time: "학습 시간",
  period: "기간",
  thisWeek: "이번 주",
  lastWeek: "지난주",
  sum: "합계",
  dayAverage: "공부한 날 평균",
  lessonAverage: "수업 하나 평균",
  byArea: "영역별",
  area: "영역",
  spent: "시간",
  started: "시작",
  finished: "완료",
  aborted: "중단",
  byHour: "시간대별",
  mainHours: "주로 하는 시간대",
  /** 셈의 기준(spec 설계 5 '학습 사용량'). */
  basis: "시작하자마자 닫은 수업은 세지 않습니다.",
  placementBasis: "시간에는 배치 평가도 들어 있습니다.",
  // 저장 공간
  storage: "저장 공간",
  talks: "이 아이의 대화 기록",
  eraseAt: "대화 기록은 기록 탭에서 삭제할 수 있습니다.",
  // 학습 기록
  records: "학습 기록",
  date: "날짜",
  lesson: "수업",
  result: "결과",
  open: "보기",
  noRecording: "음성은 녹음하지 않습니다. 인식된 글만 저장합니다.",
  noRecord: "기록 없음",
  erased: "삭제된 기록",
  // 기록 하나
  back: "기록으로",
  prompt: "물음",
  answer: "아이의 답",
  right: "정답",
  /** 정답 칸: 첫 답이 맞은 문항. */
  wasRight: "맞음",
  /** 한 기록에 둘이 함께 있을 때(말하기) 표마다 붙이는 이름. */
  graded: "채점한 문제",
  ungraded: "채점하지 않은 답",
  /** 틀린 문항 뒤의 짝. */
  spare: "한 번 더",
  feedback: "첨삭",
  praise: "칭찬",
  fixes: "고칠 곳",
  original: "쓴 말",
  corrected: "고친 말",
  reason: "까닭",
  modelAnswer: "모범 답안",
} as const;

export const hourText = (hour: number) => `${hour}시`;
export const hoursText = ({ from, to }: HourRange) => `${from} – ${to}시`;
export const lessonCount = (n: number) => `${n}`;

export function megabytes(mb: number): string {
  const whole = Math.round(mb);
  return whole === 0 ? "1MB 미만" : `${whole}MB`;
}
/** 비율 → 퍼센트(단위 바꿈, 설정값이 아니다). */
const PERCENT = 100;
/** 한도와 그 가운데 쓴 비율. 크기는 집 전체의 것이다. */
export function limitText(usedMb: number, limitMb: number): string {
  const share = Math.round((usedMb / limitMb) * PERCENT);
  return `집 전체 · 한도 ${limitMb}MB의 ${share === 0 ? "1% 미만" : `${share}%`}`;
}

/** 기록 줄의 결과: 학습 현황 탭과 같은 한 줄에, 끝내지 않은 수업이면 상태를 붙인다. */
export const recordResultText = (a: Activity) =>
  a.status === "completed"
    ? summaryText(a)
    : `${summaryText(a)} · ${statusName(a.status)}`;

/** 첨삭의 제목(짝의 확인이면 한 번 더 한 것임을 붙인다). */
export const feedbackTitle = (spare: boolean) =>
  spare
    ? `${USAGE_LEARNING_TEXT.feedback} · ${USAGE_LEARNING_TEXT.spare}`
    : USAGE_LEARNING_TEXT.feedback;
/** 쓰기 확인을 하지 못한 글(첨삭을 하지 못한 글과 같은 말). */
export const feedbackFailedText = () =>
  resultText({ type: "feedback", state: "failed" });

/** 정답 칸의 글. */
export const rightCellText = (right: string | null) =>
  right ?? USAGE_LEARNING_TEXT.wasRight;

/** '보기' 단추의 글. */
export function openText(area: Activity["area"]): string {
  if (area === "talk") return "대화 보기";
  return area === "writing" ? "글 보기" : USAGE_LEARNING_TEXT.open;
}
/** 줄마다 다른 접근 이름(보이는 글이 끝에 그대로 든다). */
export const openName = (a: Activity) => `${titleText(a)} ${openText(a.area)}`;
