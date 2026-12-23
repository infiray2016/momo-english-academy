import "server-only";
// 비용 알림 판정(정본 6.6 · 8절 '비용 알림 기준 도달' · AC-8e · AC-28l, C6 · C15 · C28 · C229 (5) · C255 (ㄴ1), 부모 화면 1차 묶음 가). 홈과 부모
// 화면의 응답 뒤 일(runEntryWork)과 호출 기록 뒤(status.ts noteAiCall)에 부른다. 판정은 순수 함수(dueCostAlerts)가 하고, 기준 · 기간마다 한 번은
// createAlertOnce 가 지킨다. AI 호출마다 도는 길이라, 이미 있는 알림을 한 번에 읽어 새로 만들 것이 없으면 잠금 거래를 열지 않는다. 알림만 만들고 호출은 막지 않는다. 비용은 Claude 와 읽어 주기 합성의 합이고, 합성은 호출 수에 넣지 않는다.
import { z } from "zod";
import {
  type CostAlertUsage,
  type DueAlert,
  dueCostAlerts,
  monthKeyOf,
} from "@/core/ai/cost-alert";
import { learningDayOf } from "@/core/learning-day";
import { now as appNow } from "@/server/clock";
import { type Db, getDb } from "@/server/db";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSetting,
  getSettings,
} from "@/server/settings";
import { ttsCostSummary } from "@/server/tts/store";
import {
  type AlertOnce,
  alertsNotMade,
  createAlertOnce,
  DAILY_CALL_ALERT_KEY,
  dailyCallAlertSchema,
  dailyCallsByProfile,
  dailyUsage,
  householdMonthCostMicros,
} from "./store";

const watchSettings = {
  "app.timezone": appTimezoneSchema,
  "app.day_start_hour": appDayStartHourSchema,
  "ai.daily_cost_alert_usd": z.number().positive(),
  "ai.monthly_cost_alert_usd": z.number().positive(),
  "ai.monthly_alert_multiples": z.array(z.number().positive()),
  "ai.console_limit_usd": z.number().positive(),
  "ai.console_alert_ratio": z.number().positive(),
  [DAILY_CALL_ALERT_KEY]: dailyCallAlertSchema,
};

/** 하루 · 달 비용과 호출 수가 알림 기준에 닿았으면 부모 알림을 남긴다. */
export async function raiseCostAlertsIfDue({
  db = getDb(),
  now = appNow,
}: {
  db?: Db;
  now?: () => Date;
} = {}): Promise<void> {
  const at = now();
  const s = await getSettings(watchSettings, { db });
  const timeZone = s["app.timezone"];
  const learningDay = learningDayOf(at, timeZone, s["app.day_start_hour"]);
  const monthKey = monthKeyOf(at, timeZone);
  const [today, claudeMonth, voice, profileCalls] = await Promise.all([
    dailyUsage(db, { profileId: null, learningDay }),
    householdMonthCostMicros(db, { month: monthKey, timeZone }),
    ttsCostSummary(db, { at }),
    dailyCallsByProfile(db, learningDay),
  ]);
  const usage: CostAlertUsage = {
    profileCallsToday: 0,
    householdCostTodayMicros: today.householdCostMicros + voice.day.micros,
    householdCostMonthMicros: claudeMonth + voice.monthTotal.micros,
    claudeCostMonthMicros: claudeMonth,
    learningDay,
    monthKey,
  };
  const dueOf = (
    scope: DueAlert["scope"],
    dailyCallAlert: number,
    profileCallsToday: number,
  ) =>
    dueCostAlerts(
      { ...usage, profileCallsToday },
      {
        dailyCallAlert,
        dailyCostAlertUsd: s["ai.daily_cost_alert_usd"],
        monthlyCostAlertUsd: s["ai.monthly_cost_alert_usd"],
        monthlyAlertMultiples: s["ai.monthly_alert_multiples"],
        consoleLimitUsd: s["ai.console_limit_usd"],
        consoleAlertRatio: s["ai.console_alert_ratio"],
      },
    ).filter((alert) => alert.scope === scope);
  const due: AlertOnce[] = [];
  const add = (alerts: DueAlert[], profileId: string | null) => {
    for (const { kind, thresholdKey, once, value } of alerts)
      due.push({
        kind,
        profileId,
        thresholdKey,
        learningDay,
        value,
        createdAt: at,
        once,
      });
  };
  add(dueOf("household", s[DAILY_CALL_ALERT_KEY], 0), null);
  for (const { profileId, calls } of profileCalls) {
    const threshold = await getSetting(
      DAILY_CALL_ALERT_KEY,
      dailyCallAlertSchema,
      { db, profileId },
    );
    add(dueOf("profile", threshold, calls), profileId);
  }
  for (const alert of await alertsNotMade(db, due))
    await createAlertOnce(db, alert);
}
