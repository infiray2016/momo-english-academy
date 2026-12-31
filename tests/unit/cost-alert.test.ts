// AC-8a · AC-N2 · AC-O11 비용 알림 판정 · 대화 안전 상한 · 달 열쇠(plan-p09c 증명 표). 값은 모두 TEST_SETTINGS 에서 읽는다.
import { describe, expect, it } from "vitest";
import { usdToMicros } from "@/core/ai/cost";
import {
  AI_ALERT_KINDS,
  alertFamilyOf,
  type CostAlertSettings,
  costAlertKeyOf,
  dueCostAlerts,
  familyAlertKeyOf,
  monthKeyOf,
  talkSafetyOf,
} from "@/core/ai/cost-alert";
import { learningDayOf } from "@/core/learning-day";
import { TEST_SETTINGS } from "../fixtures/settings";

const TZ = TEST_SETTINGS["app.timezone"].value;
const DAY_START = TEST_SETTINGS["app.day_start_hour"].value;

const alertSettings: CostAlertSettings = {
  dailyCallAlert: TEST_SETTINGS["ai.daily_call_alert"].value,
  dailyCostAlertUsd: TEST_SETTINGS["ai.daily_cost_alert_usd"].value,
  monthlyCostAlertUsd: TEST_SETTINGS["ai.monthly_cost_alert_usd"].value,
  monthlyAlertMultiples: [...TEST_SETTINGS["ai.monthly_alert_multiples"].value],
};
const micros = (usd: number) => usdToMicros(usd);
const DAY = "2026-10-20";
const MONTH = "2026-10";
const CALLS_KEY = `ai.daily_call_alert:${alertSettings.dailyCallAlert}`;
const monthlyKey = (usd: number) =>
  `ai.monthly_cost_alert_usd:${micros(usd)}:${MONTH}`;

function usage(over: Partial<Parameters<typeof dueCostAlerts>[0]> = {}) {
  return {
    profileCallsToday: 0,
    householdCostTodayMicros: 0,
    householdCostMonthMicros: 0,
    learningDay: DAY,
    monthKey: MONTH,
    ...over,
  };
}

describe("AC-8a 판정", () => {
  it("AC-8a · AC-N2 알림 기준 셋(하루 호출 · 하루 비용 · 월 비용)에 닿으면 알림을 낸다", () => {
    const below = usage({
      profileCallsToday: alertSettings.dailyCallAlert - 1,
      householdCostTodayMicros: micros(alertSettings.dailyCostAlertUsd) - 1,
      householdCostMonthMicros: micros(alertSettings.monthlyCostAlertUsd) - 1,
    });
    expect(dueCostAlerts(below, alertSettings)).toEqual([]);

    const reached = usage({
      profileCallsToday: alertSettings.dailyCallAlert,
      householdCostTodayMicros: micros(alertSettings.dailyCostAlertUsd),
      householdCostMonthMicros: micros(alertSettings.monthlyCostAlertUsd),
    });
    const alerts = dueCostAlerts(reached, alertSettings);
    expect(alerts.map((a) => a.thresholdKey)).toEqual([
      CALLS_KEY,
      "ai.daily_cost_alert_usd",
      monthlyKey(alertSettings.monthlyCostAlertUsd),
    ]);
    expect(alerts.every((a) => a.kind === "cost")).toBe(true);
    expect(alerts.map((a) => a.once)).toEqual(["day", "day", "key"]);
    expect(alerts[0]?.scope).toBe("profile");
    expect(alerts[1]?.scope).toBe("household");
    expect(AI_ALERT_KINDS).toContain("cost");
  });

  it("AC-8a 월 비용 알림은 배수 1 · 2 · 4 마다 하나씩이다", () => {
    const base = micros(alertSettings.monthlyCostAlertUsd);
    const monthly = (cost: number) =>
      dueCostAlerts(usage({ householdCostMonthMicros: cost }), alertSettings)
        .filter((a) => a.thresholdKey.startsWith("ai.monthly_cost_alert_usd"))
        .map((a) => a.thresholdKey);
    const [m1, m2, m4] = alertSettings.monthlyAlertMultiples as [
      number,
      number,
      number,
    ];
    expect(monthly(base * m2 - 1)).toEqual([
      monthlyKey(alertSettings.monthlyCostAlertUsd * m1),
    ]);
    expect(monthly(base * m2)).toEqual([
      monthlyKey(alertSettings.monthlyCostAlertUsd * m1),
      monthlyKey(alertSettings.monthlyCostAlertUsd * m2),
    ]);
    expect(monthly(base * m4)).toHaveLength(
      alertSettings.monthlyAlertMultiples.length,
    );
  });

  it("기준을 바꾸면 호출 수와 달 비용의 표식이 달라지고, 배수가 달라도 금액이 같으면 표식이 같다. 하루 비용의 표식은 그대로다", () => {
    const keys = (over: Partial<CostAlertSettings>) =>
      dueCostAlerts(
        usage({
          profileCallsToday: 300,
          householdCostTodayMicros: micros(10),
          householdCostMonthMicros: micros(50),
        }),
        { ...alertSettings, monthlyAlertMultiples: [1, 2], ...over },
      ).map((a) => a.thresholdKey);
    const before = keys({ dailyCallAlert: 150, monthlyCostAlertUsd: 25 });
    const after = keys({ dailyCallAlert: 200, monthlyCostAlertUsd: 50 });
    expect(before).toEqual([
      "ai.daily_call_alert:150",
      "ai.daily_cost_alert_usd",
      monthlyKey(25),
      monthlyKey(50),
    ]);
    expect(after).toEqual([
      "ai.daily_call_alert:200",
      "ai.daily_cost_alert_usd",
      monthlyKey(50),
    ]);
  });

  it("앞 버전의 표식은 함께 적힌 기준 값으로 지금 꼴이 되고, 지금 꼴과 다른 알림의 표식은 그대로다", () => {
    const value = (threshold: number) => ({ threshold, actual: threshold });
    const old = `ai.monthly_cost_alert_usd:x2:${MONTH}`;
    expect(costAlertKeyOf(old, value(micros(50)))).toBe(monthlyKey(50));
    expect(costAlertKeyOf("ai.daily_call_alert", value(150))).toBe(
      "ai.daily_call_alert:150",
    );
    for (const key of [
      monthlyKey(50),
      "ai.daily_call_alert:150",
      "ai.daily_cost_alert_usd",
      `ai.console_alert_ratio:${MONTH}`,
      null,
    ])
      expect(costAlertKeyOf(key, value(7))).toBe(key);
    expect(costAlertKeyOf(old, null)).toBe(old);
  });

  it("AC-8a 대화가 80턴에 닿으면 닫고 같은 학습일 둘째에만 알린다", () => {
    const settings = {
      safetyMaxTurns: TEST_SETTINGS["talk.safety_max_turns"].value,
      safetyAlertCount: TEST_SETTINGS["talk.safety_alert_count"].value,
    };
    expect(
      talkSafetyOf(
        { turns: settings.safetyMaxTurns - 1, reachedToday: 0 },
        settings,
      ),
    ).toEqual({ close: false, alert: false });
    expect(
      talkSafetyOf(
        { turns: settings.safetyMaxTurns, reachedToday: 1 },
        settings,
      ),
    ).toEqual({ close: true, alert: false });
    expect(
      talkSafetyOf(
        {
          turns: settings.safetyMaxTurns,
          reachedToday: settings.safetyAlertCount,
        },
        settings,
      ),
    ).toEqual({ close: true, alert: true });
    expect(
      talkSafetyOf(
        {
          turns: settings.safetyMaxTurns,
          reachedToday: settings.safetyAlertCount + 1,
        },
        settings,
      ),
    ).toEqual({ close: true, alert: false });
  });

  it("AC-O11 하루 5달러 · 한 달 25달러에서 알림이 나오고, 그달 비용이 콘솔 한도 근접 기준이던 56달러를 넘어도 그 알림은 나오지 않는다", () => {
    const at = (day: number, month: number) =>
      dueCostAlerts(
        usage({
          householdCostTodayMicros: micros(day),
          householdCostMonthMicros: micros(month),
        }),
        alertSettings,
      );
    expect(at(4.99, 24.99)).toEqual([]);
    expect(at(5, 25).map((a) => a.thresholdKey)).toEqual([
      "ai.daily_cost_alert_usd",
      monthlyKey(alertSettings.monthlyCostAlertUsd),
    ]);
    const over = at(0, 57);
    expect(over.map((a) => a.thresholdKey)).toEqual([
      monthlyKey(alertSettings.monthlyCostAlertUsd),
      monthlyKey(alertSettings.monthlyCostAlertUsd * 2),
    ]);
    expect(over.every((a) => a.kind === "cost")).toBe(true);
    // 지난 알림 행의 이름은 남아 있다
    expect(AI_ALERT_KINDS).toContain("console_near_limit");
  });

  it("AC-8a 한국 시간 1일 0시 30분은 새 달이다", () => {
    // 한국 시간 2026-11-01 00:30 = UTC 2026-10-31 15:30
    const instant = new Date("2026-10-31T15:30:00Z");
    expect(monthKeyOf(instant, TZ)).toBe("2026-11");
    // 학습일은 아직 전달 말일(app.day_start_hour 전)이지만 달은 새 달이다(C63 (1))
    expect(learningDayOf(instant, TZ, DAY_START)).toBe("2026-10-31");
    expect(monthKeyOf(new Date("2026-10-31T14:59:59Z"), TZ)).toBe("2026-10");
  });
});

describe("다른 집의 비용 알림 열쇠(C366)", () => {
  const FAMILY = "11111111-1111-4111-8111-111111111111";

  it("가족 id 와 기준을 다시 나눠 읽고, 우리 집의 열쇠와 빈 열쇠는 그대로 돌려준다", () => {
    for (const key of [CALLS_KEY, monthlyKey(25), "ai.daily_cost_alert_usd"]) {
      expect(alertFamilyOf(familyAlertKeyOf(FAMILY, key))).toEqual({
        familyId: FAMILY,
        thresholdKey: key,
      });
      expect(alertFamilyOf(key)).toEqual({ familyId: null, thresholdKey: key });
    }
    expect(alertFamilyOf(null)).toEqual({ familyId: null, thresholdKey: null });
  });
});
