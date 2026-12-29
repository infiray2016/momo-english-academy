// 설정 탭의 '읽기 수업' 칸과 '기기와 알림' 칸의 알림 기준 두 줄의 글(13절 C287 — 목업 판 3 · C333 · C343).
import {
  ALERT_LIMITS,
  type AlertLimitKind,
  type CheckCount,
} from "@/core/parent/settings";
import { householdPart } from "@/core/parent/text/usage-ai";

export const SETTINGS_TEXT = {
  change: "변경",
  save: "저장",
  cancel: "취소",
  changed: "변경됨",
  failed: "저장하지 못함 · 잠시 뒤 다시 시도",
  // 읽기 수업
  reading: "읽기 수업",
  checkCount: "확인 문제 수",
  extraPractice: "문제 더 풀기",
  on: "켬",
  off: "끔",
  readingNote:
    "미나와 함께 읽는 수업에 적용됩니다. 변경하면 다음 수업부터 적용됩니다.",
  // 알림 기준
  alertNote: "기준에 닿으면 알림만 보내고 수업은 멈추지 않습니다.",
} as const;

export const checkCountText = (count: CheckCount) => `${count}문제`;

export const ALERT_LIMIT_NAME: Record<AlertLimitKind, string> = {
  monthlyCost: "비용 알림 기준",
  dailyCalls: "일일 호출 알림",
};
/** 칸의 이름(단위를 밝힌다). */
export const ALERT_LIMIT_FIELD: Record<AlertLimitKind, string> = {
  monthlyCost: "비용 알림 기준(한 달, 달러)",
  dailyCalls: "일일 호출 알림(회)",
};

const number = (value: number) => value.toLocaleString("en-US");
const UNIT: Record<AlertLimitKind, (value: number) => string> = {
  monthlyCost: (value) => `${number(value)}달러`,
  dailyCalls: (value) => `${number(value)}회`,
};

/** 지금 기준('월 25달러' · '150회'). 아이가 둘 이상이면 누구의 값인지 앞에 붙인다. */
export function alertLimitText(
  kind: AlertLimitKind,
  value: number,
  several: boolean,
): string {
  const amount = UNIT[kind](value);
  const text = kind === "monthlyCost" ? `월 ${amount}` : amount;
  if (!several) return text;
  return ALERT_LIMITS[kind].scope === "household"
    ? householdPart(text)
    : `이 아이 · ${text}`;
}

/** 받지 않는 값을 넣은 때의 안내. */
export function alertLimitRange(kind: AlertLimitKind): string {
  const { min, max, decimals } = ALERT_LIMITS[kind];
  const range = `${UNIT[kind](min)}부터 ${UNIT[kind](max)}까지 입력`;
  return decimals === 0
    ? `${range} · 소수 없이`
    : `${range} · 소수 ${decimals}자리까지`;
}
