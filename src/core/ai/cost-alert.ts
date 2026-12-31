// 비용 알림 판정 · 대화 안전 상한 판정 · 달 열쇠 · 알림 종류 값
// (6.1 · 8절 '비용 알림 기준 도달' · '대화 안전 상한' · C6 · C56 (4) · C63 (1), plan-p09c 파일별 값 2). 비용과 호출 수로 호출을 막지 않는다(C343).
// 금액은 마이크로달러 정수로 견주고 '닿으면'은 같거나 넘음(≥)이다. 순수 모듈이다(시각 · DB 없음 — 시각은 부르는 쪽이 넘긴다).
// 판정만 한다. 비용 알림 행은 server/ai/cost-watch.ts 가, 'AI 쉬는 중'은 core/ai/down.ts 와 server/ai/status.ts 가 맡는다.
import { usdToMicros } from "@/core/ai/cost";

/** parent_alerts.kind 값(C56 (4) 'P9 · 1-나가 정한다', 정할 것 마). 다른 P 는 이 꼴(snake_case 영어)로 더한다. */
export const AI_ALERT_KINDS = [
  "cost",
  // 더 만들지 않는다. 지난 알림 행의 이름으로만 남긴다(C343)
  "console_near_limit",
  "call_config_check",
  "ai_rest",
  "talk_safety_cap",
  "feedback_failed",
  // 'AI 음성 쉬는 중'에 새로 들어간 학습일에 한 번(읽어 주기 AI 음성 spec 설계 5 · 정본 8절, C229 (5) · C255)
  "tts_rest",
] as const;
export type AiAlertKind = (typeof AI_ALERT_KINDS)[number];

const DAILY_CALL_ALERT_KEY = "ai.daily_call_alert";
const DAILY_COST_ALERT_KEY = "ai.daily_cost_alert_usd";
const MONTHLY_COST_ALERT_KEY = "ai.monthly_cost_alert_usd";

// ── 비용 알림 판정 ───────────────────────────────────────────────

export type CostAlertUsage = {
  profileCallsToday: number;
  /** 그 집의 비용: Claude 와 읽어 주기 합성의 합(C229 (5) · C255 (ㄴ1)). */
  householdCostTodayMicros: number;
  householdCostMonthMicros: number;
  learningDay: string;
  /** monthKeyOf 의 값(호출 시각의 달력 달, C63 (1)). */
  monthKey: string;
};

export type CostAlertSettings = {
  dailyCallAlert: number;
  dailyCostAlertUsd: number;
  monthlyCostAlertUsd: number;
  monthlyAlertMultiples: readonly number[];
};

export type DueAlert = {
  kind: Extract<AiAlertKind, "cost">;
  /** profile 이면 그 프로필 알림, household 면 profile_id 를 비운 집 전체 알림. */
  scope: "profile" | "household";
  /** 기준 금액(마이크로달러)이나 호출 수가 든다. 부모가 기준을 바꾸면 새 기준으로 다시 한 번 알린다(하루 비용은 바꾸는 칸이 없어 넣지 않는다). */
  thresholdKey: string;
  /** 같은 알림이 앞 버전에서 가졌을 수 있는 기준 키(costAlertKeyOf 가 지금 꼴로 읽는다). */
  formerKeys?: readonly string[];
  /** P9a createAlertOnce 의 once(그날은 day, 그달은 key — 달은 기준 키에 든다). */
  once: "day" | "key";
  /** 알림 내용(parent_alerts.value). 금액은 마이크로달러. */
  value: { threshold: number; actual: number };
};

/** 달 비용 알림의 기준 키: 같은 달의 같은 금액이면 배수가 달라도 같은 알림이다(25달러의 2배와 50달러의 1배). 달은 끝에 둔다(화면이 달을 읽는다). */
const monthlyKeyOf = (thresholdMicros: number, monthKey: string) =>
  `${MONTHLY_COST_ALERT_KEY}:${thresholdMicros}:${monthKey}`;
const dailyCallKeyOf = (threshold: number) =>
  `${DAILY_CALL_ALERT_KEY}:${threshold}`;

/** 앞 버전의 달 비용 기준 키: 금액 대신 배수가 들었다('…:x2:2026-12'). */
const FORMER_MONTHLY_KEY = /^ai\.monthly_cost_alert_usd:x[\d.]+:(\d{4}-\d{2})$/;

/** 남은 알림 행의 기준 키를 지금 꼴로 읽는다. 앞 버전의 키에는 기준이 없으므로 함께 적힌 값(value.threshold)에서 읽는다. 나머지는 그대로다. */
export function costAlertKeyOf(
  thresholdKey: string | null,
  value: unknown,
): string | null {
  const threshold = (value as Partial<DueAlert["value"]> | null)?.threshold;
  if (thresholdKey === null || typeof threshold !== "number")
    return thresholdKey;
  if (thresholdKey === DAILY_CALL_ALERT_KEY) return dailyCallKeyOf(threshold);
  const month = FORMER_MONTHLY_KEY.exec(thresholdKey)?.[1];
  return month === undefined ? thresholdKey : monthlyKeyOf(threshold, month);
}

/** 다른 집의 비용 알림은 요청자의 집이 받는다. 기준 키 앞에 그 집의 id 를 붙여 집마다 따로 만들고, 화면은 이 id 로 별명을 읽는다(13절 C366). */
const FAMILY_KEY = /^family:([0-9a-f-]{36}):(.+)$/;
export const familyAlertKeyOf = (familyId: string, thresholdKey: string) =>
  `family:${familyId}:${thresholdKey}`;
/** 알림의 기준 키에서 어느 집의 비용인지 가른다. 받은 집 자신의 알림이면 familyId 가 null 이다. */
export function alertFamilyOf(thresholdKey: string | null): {
  familyId: string | null;
  thresholdKey: string | null;
} {
  const found = FAMILY_KEY.exec(thresholdKey ?? "");
  return found?.[1] && found[2]
    ? { familyId: found[1], thresholdKey: found[2] }
    : { familyId: null, thresholdKey };
}

/** 기준에 닿은 알림을 모두 낸다(호출은 막지 않는다, 6.1 · AC-8a). 한 번만 만드는 일은 createAlertOnce 가 한다. */
export function dueCostAlerts(
  usage: CostAlertUsage,
  settings: CostAlertSettings,
): DueAlert[] {
  const alerts: DueAlert[] = [];
  if (usage.profileCallsToday >= settings.dailyCallAlert) {
    alerts.push({
      kind: "cost",
      scope: "profile",
      thresholdKey: dailyCallKeyOf(settings.dailyCallAlert),
      formerKeys: [DAILY_CALL_ALERT_KEY],
      once: "day",
      value: {
        threshold: settings.dailyCallAlert,
        actual: usage.profileCallsToday,
      },
    });
  }
  const dailyCost = usdToMicros(settings.dailyCostAlertUsd);
  if (usage.householdCostTodayMicros >= dailyCost) {
    alerts.push({
      kind: "cost",
      scope: "household",
      thresholdKey: DAILY_COST_ALERT_KEY,
      once: "day",
      value: { threshold: dailyCost, actual: usage.householdCostTodayMicros },
    });
  }
  const monthly = usdToMicros(settings.monthlyCostAlertUsd);
  for (const multiple of settings.monthlyAlertMultiples) {
    const threshold = Math.round(monthly * multiple);
    if (usage.householdCostMonthMicros >= threshold) {
      alerts.push({
        kind: "cost",
        scope: "household",
        thresholdKey: monthlyKeyOf(threshold, usage.monthKey),
        formerKeys: settings.monthlyAlertMultiples.map(
          (m) => `${MONTHLY_COST_ALERT_KEY}:x${m}:${usage.monthKey}`,
        ),
        once: "key",
        value: { threshold, actual: usage.householdCostMonthMicros },
      });
    }
  }
  return alerts;
}

// ── 대화 안전 상한 ───────────────────────────────────────────────

/**
 * 대화 하나가 talk.safety_max_turns 에 닿으면 닫고, 그 학습일 닿은 수가 talk.safety_alert_count 일 때만 알린다
 * (3.3 · 8절 '대화 안전 상한'). reachedToday 는 이번 것을 넣은 수다. 회화는 1-나라 판정 함수만 둔다.
 */
export function talkSafetyOf(
  { turns, reachedToday }: { turns: number; reachedToday: number },
  {
    safetyMaxTurns,
    safetyAlertCount,
  }: { safetyMaxTurns: number; safetyAlertCount: number },
): { close: boolean; alert: boolean } {
  const close = turns >= safetyMaxTurns;
  return { close, alert: close && reachedToday === safetyAlertCount };
}

// ── 달 열쇠 ──────────────────────────────────────────────────────

const monthFormatters = new Map<string, Intl.DateTimeFormat>();

/** "YYYY-MM" — 호출 시각의 app.timezone 달력 달(학습일이 아니다, C63 (1) · AC-8e). */
export function monthKeyOf(instant: Date, timeZone: string): string {
  let formatter = monthFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
    });
    monthFormatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(instant);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  if (year === undefined || month === undefined) {
    throw new RangeError("달을 읽지 못했습니다");
  }
  return `${year}-${month}`;
}
