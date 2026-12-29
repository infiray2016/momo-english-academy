// '진도·단계' 탭의 글(부모 화면 1차 묶음 라, 13절 C280 · C287 — 목업 판 3 의 꼴). 이름표와 숫자, 짧은 안내만 둔다.
// 단계는 'n단계(앱 자체 단계)'로 적는다(AC-21a). 학년 · 참고 범위 · 관리용 기준은 승인된 값이 없어 글 자체를 두지 않는다(AC-21b · AC-21c).
import type { Condition } from "@/core/parent/conditions";
import type { LevelPlace, LevelReason } from "@/core/parent/level-reason";
import {
  areaName,
  isAlphabet,
  levelText,
  unitText,
} from "@/core/parent/text/home";
import type { Area } from "@/core/seed/structure";

export const PROGRESS_TEXT = {
  progress: "진도",
  change: "단계 변경",
  history: "단계 이력",
  notPlaced: "배치 평가 전",
  met: "충족",
  /** 수업이 아직 없어 고를 수 없는 단계(운영 열기 spec 설계 3 바꿈 4). */
  preparing: "수업 준비 중",
  gateOff:
    "아직은 단원과 단계가 저절로 올라가지 않습니다. 단계는 이 화면에서만 바꿀 수 있습니다.",
  area: "영역",
  submit: "변경",
  cancel: "취소",
  inProgress: "하던 수업은 이어서 할 수 없습니다.",
  unseenFeedback:
    "아직 보지 않은 첨삭이 있습니다. 바꾼 뒤에는 기록 탭의 그 글에서 볼 수 있습니다.",
  /** 회화의 시작 단계는 말하기를 따른다(3.1). */
  talkPlacementFirst: "회화는 말하기 배치 평가를 마친 뒤에 바꿀 수 있습니다.",
  failed: "지금 바꿀 수 없음 · 잠시 뒤 다시 시도",
  noHistory: "이력 없음",
  day: "날짜",
  from: "이전",
  to: "이후",
  reason: "까닭",
  /** 처음 정해진 단계의 '이전' 칸. */
  notStarted: "시작 전",
} as const;

const REASON_NAME: Record<LevelReason, string> = {
  placement: "배치 평가로 정함",
  level_test: "단계 평가 통과",
  parent: "부모가 바꿈",
  not_passed: "평가를 통과하지 못했으나 기한이 지나 올라감",
  first_run: "첫 설정에서 부모가 고름",
};
const CONDITION: Record<Condition["id"], { name: string; unit: string }> = {
  lessons: { name: "정규 수업", unit: "회" },
  talks: { name: "완료한 대화", unit: "회" },
  days: { name: "학습일", unit: "일" },
};

export const reasonName = (reason: LevelReason | null) =>
  reason === null ? "" : REASON_NAME[reason];
export const conditionName = (id: Condition["id"]) => CONDITION[id].name;

/** '4 / 8회', 채웠으면 '9 / 6회 · 충족'. 수업이 모자라 채울 수 없으면 '1회 · 지금 있는 수업 4개'. */
export function conditionText({
  id,
  now,
  min,
  met,
  onlyLessons,
}: Condition): string {
  if (onlyLessons !== undefined)
    return `${now}${CONDITION[id].unit} · 지금 있는 수업 ${onlyLessons}개`;
  const count = `${now} / ${min}${CONDITION[id].unit}`;
  return met ? `${count} · ${PROGRESS_TEXT.met}` : count;
}

/** 학습 현황의 한 줄: '정규 수업 1 / 2회' · '완료한 대화 1 / 2회'. 보일 조건이 없으면 null. */
export const conditionLine = (condition: Condition | null) =>
  condition && `${conditionName(condition.id)} ${conditionText(condition)}`;

/** 단계 줄(AC-21a). */
export const ownLevelText = (level: number) =>
  `${levelText(level)}(앱 자체 단계)`;
export const unitName = (unit: number) => unitText(unit, null);
export const placeText = ({ level, unit }: LevelPlace) =>
  `${levelText(level)} ${unitName(unit)}`;
export const nowPlaceText = (at: LevelPlace) => `지금 ${placeText(at)}`;
export const areaChangeName = (area: Area) =>
  `${areaName(area)} ${PROGRESS_TEXT.change}`;
export const levelPreparingName = (level: number) =>
  `${levelText(level)} ${PROGRESS_TEXT.preparing}`;
export const areaLevelsName = (area: Area) => `${areaName(area)} 단계`;

/** 학습일 → '12월 12일'. 올해가 아니면 해를 붙인다. */
export function dayText(day: string, today: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const text = `${month}월 ${date}일`;
  return today.startsWith(`${year}-`) ? text : `${year}년 ${text}`;
}
/** '12월 12일 4단계 시작 · 배치 평가로 정함'. */
export function sinceText(
  since: { day: string; reason: LevelReason | null },
  level: number,
  today: string,
): string {
  return [
    `${dayText(since.day, today)} ${levelText(level)} 시작`,
    reasonName(since.reason),
  ]
    .filter((part) => part !== "")
    .join(" · ");
}

/** 바꾸기 전에 읽는 안내. */
export const changeText = (area: Area, to: LevelPlace) =>
  `${areaName(area)} ${placeText(to)}부터 시작합니다. 수업 수와 학습한 날은 처음부터 다시 셉니다. 이전 학습 기록은 그대로 남습니다.`;
export const changedText = (area: Area, to: LevelPlace) =>
  `${areaName(area)} ${placeText(to)}${isAlphabet(to.unit) ? "으로" : "로"} 바뀜`;
/** 배치 평가 전 영역들의 줄. 회화는 배치 평가가 따로 없어 줄을 나눈다. */
export function placementFirstLines(areas: readonly Area[]): string[] {
  const placing = areas.filter((area) => area !== "talk");
  return [
    ...(placing.length > 0
      ? [
          `${placing.map(areaName).join(" · ")}는 배치 평가를 마친 뒤에 바꿀 수 있습니다.`,
        ]
      : []),
    ...(areas.includes("talk") ? [PROGRESS_TEXT.talkPlacementFirst] : []),
  ];
}
