import "server-only";
// 비용 알림 판정(정본 6.6 · 8절 '비용 알림 기준 도달' · AC-8e · AC-28l, C6 · C15 · C28 · C229 (5) · C255 (ㄴ1), 부모 화면 1차 묶음 가). 홈과 부모
// 화면의 응답 뒤 일(runEntryWork)과 호출 기록 뒤(status.ts noteAiCall)에 부른다. 판정은 순수 함수(dueCostAlerts)가 하고, 기준 · 기간마다 한 번은
// createAlertOnce 가 지킨다. AI 호출마다 도는 길이라, 이미 있는 알림을 한 번에 읽어 새로 만들 것이 없으면 잠금 거래를 열지 않는다. 알림만 만들고 호출은 막지 않는다. 비용은 Claude 와 읽어 주기 합성의 합이고, 합성은 호출 수에 넣지 않는다.
// 비용은 집마다 더하고, 어느 집이 기준을 넘든 알림은 요청자의 집에만 만든다(13절 C366). 쿠키를 읽지 않고 모든 집을 한 질의로 보므로 집이 늘어도 질의 수가
// 같다.
import { z } from "zod";
import {
  type CostAlertUsage,
  type DueAlert,
  dueCostAlerts,
  familyAlertKeyOf,
  monthKeyOf,
} from "@/core/ai/cost-alert";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { learningDayOf } from "@/core/learning-day";
import { now as appNow } from "@/server/clock";
import { type Db, getDb } from "@/server/db";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSetting,
  getSettings,
} from "@/server/settings";
import { readVoiceMonth, voiceCostsByFamily } from "@/server/tts/store";
import {
  type AlertOnce,
  aiCostsByFamily,
  alertsNotMade,
  createAlertOnce,
  DAILY_CALL_ALERT_KEY,
  dailyCallAlertSchema,
  dailyCallsByProfile,
} from "./store";

const watchSettings = {
  "app.timezone": appTimezoneSchema,
  "app.day_start_hour": appDayStartHourSchema,
  "ai.daily_cost_alert_usd": z.number().positive(),
  "ai.monthly_cost_alert_usd": z.number().positive(),
  "ai.monthly_alert_multiples": z.array(z.number().positive()),
  [DAILY_CALL_ALERT_KEY]: dailyCallAlertSchema,
};

/** 어느 집의 하루 · 달 비용이나 호출 수가 알림 기준에 닿았으면 부모 알림을 남긴다. */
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
  const [claude, voiceMonth, profileCalls] = await Promise.all([
    aiCostsByFamily(db, { learningDay, month: monthKey, timeZone }),
    readVoiceMonth(db, { at }),
    dailyCallsByProfile(db, learningDay),
  ]);
  const voice = voiceCostsByFamily(voiceMonth);
  const dueOf = (
    scope: DueAlert["scope"],
    dailyCallAlert: number,
    usage: Partial<CostAlertUsage>,
  ) =>
    dueCostAlerts(
      {
        profileCallsToday: 0,
        householdCostTodayMicros: 0,
        householdCostMonthMicros: 0,
        learningDay,
        monthKey,
        ...usage,
      },
      {
        dailyCallAlert,
        dailyCostAlertUsd: s["ai.daily_cost_alert_usd"],
        monthlyCostAlertUsd: s["ai.monthly_cost_alert_usd"],
        monthlyAlertMultiples: s["ai.monthly_alert_multiples"],
      },
    ).filter((alert) => alert.scope === scope);
  const due: AlertOnce[] = [];
  /** 받는 집은 언제나 요청자의 집이다. 다른 집의 것이면 기준 키에 그 집을 적고, 그 집의 아이는 적지 않는다. */
  const add = (
    alerts: DueAlert[],
    familyId: string,
    profileId: string | null,
  ) => {
    const isHome = familyId === HOME_FAMILY_ID;
    for (const { kind, thresholdKey, formerKeys, once, value } of alerts)
      due.push({
        familyId: HOME_FAMILY_ID,
        kind,
        profileId: isHome ? profileId : null,
        thresholdKey: isHome
          ? thresholdKey
          : familyAlertKeyOf(familyId, thresholdKey),
        formerKeys: isHome ? formerKeys : undefined,
        learningDay,
        value,
        createdAt: at,
        once,
      });
  };
  // 지운 집의 비용(familyId 가 빈 줄)은 알리지 않는다
  const spenders = new Set(
    [...claude, ...voice].flatMap(({ familyId }) => familyId ?? []),
  );
  for (const familyId of spenders) {
    const ai = claude.find((row) => row.familyId === familyId);
    const tts = voice.find((row) => row.familyId === familyId);
    const usage = {
      householdCostTodayMicros: (ai?.dayMicros ?? 0) + (tts?.day.micros ?? 0),
      householdCostMonthMicros:
        (ai?.monthMicros ?? 0) + (tts?.monthTotal.micros ?? 0),
    };
    add(dueOf("household", s[DAILY_CALL_ALERT_KEY], usage), familyId, null);
  }
  for (const { familyId, profileId, calls } of profileCalls) {
    const threshold = await getSetting(
      DAILY_CALL_ALERT_KEY,
      dailyCallAlertSchema,
      { db, profileId },
    );
    add(
      dueOf("profile", threshold, { profileCallsToday: calls }),
      familyId,
      profileId,
    );
  }
  for (const alert of await alertsNotMade(db, due))
    await createAlertOnce(db, alert);
}
