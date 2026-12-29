// '학습 현황' 탭의 글(부모 화면 1차 묶음 나, 13절 C280 · C287 — 목업 판 3 의 꼴). 이름표와 숫자만 둔다. 대화 거리의 한 줄은 정본 4절 문장 그대로다.
import type {
  Activity,
  ActivityResult,
  ActivityStatus,
  RightOf,
} from "@/core/parent/activity";
import type { TopicWhen } from "@/core/parent/topic";
import { ALPHABET_UNIT, type Area } from "@/core/seed/structure";

export const HOME_TEXT = {
  today: "오늘",
  week: "이번 주",
  progress: "영역별 진도",
  manage: "진도 관리",
  time: "학습 시간",
  finished: "완료 수업",
  spoken: "영어로 말한 문장",
  studyDays: "학습일",
  noRecord: "기록 없음",
  /** 그날 하지 않은 영역. */
  notDone: "미학습",
  lesson: "수업",
  kind: "종류",
  status: "상태",
  spent: "걸린 시간",
  result: "결과",
  area: "영역",
  /** 요일 칸을 읽어 주는 말(점은 글자가 아니다). */
  did: "학습함",
  didNot: "없음",
  multi: "두 영역 이상 한 날",
  notStarted: "시작 전",
  ask: "이 말을 언제 쓰는지 아이에게 물어봐 주세요",
} as const;

const AREA_NAME: Record<Area, string> = {
  reading: "읽기",
  writing: "쓰기",
  speaking: "말하기",
  talk: "회화",
};
const KIND_NAME: Record<Activity["kind"], string> = {
  regular: "새 수업",
  retry: "다시 하기",
  remedial: "보강",
  practice: "연습",
  untried: "안 해 본 수업",
  review: "복습",
  level_test: "평가",
  placement: "평가",
  tutor: "AI 읽기 수업",
};
const STATUS_NAME: Record<ActivityStatus, string> = {
  completed: "완료",
  aborted: "중단",
  in_progress: "진행 중",
  archived: "보관",
};
const TOPIC_TITLE: Record<TopicWhen, string> = {
  today: "오늘의 대화 거리",
  earlier: "지난 대화 거리",
};
/** 요일(getUTCDay 의 차례 — 일요일이 0). */
const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"] as const;

export const areaName = (area: Area) => AREA_NAME[area];
export const kindName = (kind: Activity["kind"]) => KIND_NAME[kind];
export const statusName = (status: ActivityStatus) => STATUS_NAME[status];
export const topicTitle = (when: TopicWhen) => TOPIC_TITLE[when];

/** 수업 제목. 수업이 없는 평가는 평가의 이름. */
export function titleText(a: Pick<Activity, "title" | "kind">): string {
  if (a.title !== null) return a.title;
  if (a.kind === "placement") return "배치 평가";
  return a.kind === "level_test" ? "단계 평가" : kindName(a.kind);
}

export const days = (n: number) => `${n}일`;
export const pieces = (n: number) => `${n}개`;
export const others = (n: number) => `외 ${n}개`;
export const levelText = (level: number) => `${level}단계`;
export const isAlphabet = (unit: number) => unit === ALPHABET_UNIT.unit;
/** 번호가 0 인 단원은 이름으로 적는다(3.1). */
const ALPHABET_NAME = "알파벳 · 소리 단원";
export const unitText = (unit: number, topic: string | null) => {
  if (isAlphabet(unit)) return ALPHABET_NAME;
  return topic === null ? `단원 ${unit}` : `단원 ${unit} · ${topic}`;
};
export const unitPlace = (unit: number, units: number) =>
  isAlphabet(unit) ? ALPHABET_NAME : `단원 ${units}개 가운데 ${unit}번째`;

const MINUTES_PER_HOUR = 60;

/** 학습 시간('9분' · '1시간 49분' · '1분 미만'). */
export function durationText(minutes: number): string {
  const total = Math.round(minutes);
  if (total === 0) return minutes > 0 ? "1분 미만" : "0분";
  const hours = Math.floor(total / MINUTES_PER_HOUR);
  const rest = total % MINUTES_PER_HOUR;
  if (hours === 0) return `${rest}분`;
  return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`;
}

const partsOf = (day: string) => {
  const at = new Date(`${day}T00:00:00Z`);
  return {
    month: at.getUTCMonth() + 1,
    date: at.getUTCDate(),
    weekday: WEEKDAY[at.getUTCDay()] ?? "",
  };
};
export const weekdayText = (day: string) => partsOf(day).weekday;

/** 학습일 → '12월 23일 (수)'. */
export function dateText(day: string): string {
  const { month, date, weekday } = partsOf(day);
  return `${month}월 ${date}일 (${weekday})`;
}

/** 기간 → '12월 21일 – 27일'(달이 바뀌면 뒤에도 달을 적는다). */
export function rangeText(fromDay: string, toDay: string): string {
  const from = partsOf(fromDay);
  const to = partsOf(toDay);
  const end =
    from.month === to.month ? `${to.date}일` : `${to.month}월 ${to.date}일`;
  return `${from.month}월 ${from.date}일 – ${end}`;
}

const rightText = ({ right, total }: RightOf) => `정답 ${right}/${total}`;

/** 비율 → 퍼센트(단위 바꿈, 설정값이 아니다). */
const PERCENT = 100;

/** 결과 한 줄. 셀 수 없으면 빈 글. */
export function resultText(result: ActivityResult | null): string {
  switch (result?.type) {
    case undefined:
      return "";
    case "correct":
      return rightText(result);
    case "fixes":
      return `고칠 곳 ${result.count}개`;
    case "corrections":
      return `교정 ${result.count}개`;
    case "feedback":
      return result.state === "pending" ? "첨삭 대기" : "첨삭 못 함";
    case "speaking":
      return [
        ...(result.score === null
          ? []
          : [`점수 ${Math.round(result.score * PERCENT)}%`]),
        ...(result.listening === null
          ? []
          : [`듣기 ${rightText(result.listening)}`]),
      ].join(" · ");
    case "talk":
      return `말 주고받기 ${result.exchanges}번`;
  }
}

/** 영역 줄의 오른쪽: 걸린 시간 · 결과 · 말한 문장(말하기와 회화). */
export function summaryText(a: Activity): string {
  const spoken =
    a.area === "speaking" || a.area === "talk" ? `말한 문장 ${a.spoken}개` : "";
  return [durationText(a.minutes), resultText(a.result), spoken]
    .filter((part) => part !== "")
    .join(" · ");
}
