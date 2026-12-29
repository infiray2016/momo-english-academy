// 부모가 설정 탭에서 고르는 값의 키 · 받는 값 · 범위(13절 C287 · C333 · C343). 화면과 서버가 같은 것을 쓴다. DB 를 모르는 순수 모듈이다.
import type { LiveParent } from "@/core/tutor/reading/contract";

/** settings_history.source 의 '부모 화면에서 바꿈' 값. */
export const PARENT_SETTING_SOURCE = "parent_change";

export const CHECK_COUNT_KEY = "lesson.check_items.reading";
export const EXTRA_PRACTICE_KEY = "lesson.extra_practice.reading";
/** 부모가 고를 수 있는 읽기 확인의 문제 수(C333). */
export const CHECK_COUNTS = [
  3, 5, 7,
] as const satisfies readonly LiveParent["checkBase"][];
export type CheckCount = (typeof CHECK_COUNTS)[number];

export const ALERT_LIMIT_KINDS = ["monthlyCost", "dailyCalls"] as const;
export type AlertLimitKind = (typeof ALERT_LIMIT_KINDS)[number];

/**
 * 알림 기준마다의 설정 키와 받는 값. 범위는 잘못 넣은 값을 막는 것이고 쓸 수 있는 돈이나 호출의 한도가 아니다(기준에 닿아도 수업은 이어진다).
 */
export const ALERT_LIMITS: Record<
  AlertLimitKind,
  {
    key: string;
    scope: "household" | "profile";
    min: number;
    max: number;
    /** 소수 자릿수. */
    decimals: number;
  }
> = {
  /** 한 달 비용(달러). */
  monthlyCost: {
    key: "ai.monthly_cost_alert_usd",
    scope: "household",
    min: 0.01,
    max: 10_000,
    decimals: 2,
  },
  /** 하루 호출 수(회). */
  dailyCalls: {
    key: "ai.daily_call_alert",
    scope: "profile",
    min: 1,
    max: 10_000,
    decimals: 0,
  },
};

/** 그 기준으로 받는 값인가. */
export function isAlertLimit(kind: AlertLimitKind, value: number): boolean {
  const { min, max, decimals } = ALERT_LIMITS[kind];
  return (
    value >= min && value <= max && Number(value.toFixed(decimals)) === value
  );
}

/** 숫자, 또는 세 자리마다 쉼표를 넣은 숫자. */
const NUMBER_TEXT = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/;

/** 칸에 적은 글 → 받는 값. 숫자가 아니거나 범위 밖이면 null. */
export function alertLimitOf(
  kind: AlertLimitKind,
  text: string,
): number | null {
  const trimmed = text.trim();
  if (!NUMBER_TEXT.test(trimmed)) return null;
  const value = Number(trimmed.replaceAll(",", ""));
  return isAlertLimit(kind, value) ? value : null;
}
