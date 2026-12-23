import "server-only";
// AI 가 필요한 수업 · 활동의 관문(정본 8절 · 13절 C50 (2) · C80 · C178, 부모 화면 1차 묶음 가). 'AI 쉬는 중'(ai_status)이거나 그 학습일의 하루 안전
// 상한에 닿았으면 쉰다. 상한 판정은 호출 앞 판정(preCallGate)과 같은 함수 · 같은 사용량(dailyUsage)이라 호출 흐름이 막는 때와 어긋나지 않고,
// 닿았으면 상태에도 남긴다. 쉬는 중에 다음 확인 시각이 지났으면 응답 뒤에 확인 호출을 하나 보내게 한다(쉬는 안내의 '다시 해 볼래요'가 이 관문을
// 지난다). 이 함수는 AI 를 기다리지 않는다. 시각은 부르는 쪽이 넘긴다.
import { z } from "zod";
import { preCallGate } from "@/core/ai/cost-alert";
import { aiProbeDue, aiRestingAt } from "@/core/ai/down";
import { learningDayOf } from "@/core/learning-day";
import { probeAiIfDue } from "@/server/ai/probe";
import { afterResponse, enterDailyCap, readAiStatus } from "@/server/ai/status";
import { dailyUsage } from "@/server/ai/store";
import { type Db, getDb } from "@/server/db";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";

// 부모 화면 조각은 src/server/ai 를 바로 가져오지 못한다(의존 규칙 ai-only-from-server). 읽기만 하는 자료를 이 자리에서 내준다
export {
  type AiRestView,
  type AiUsage,
  type AiUsagePanelData,
  readAiRest,
  readAiUsage,
  readAiUsagePanel,
} from "@/server/ai/usage";

const gateSettings = {
  "app.timezone": appTimezoneSchema,
  "app.day_start_hour": appDayStartHourSchema,
  "ai.safety_daily_calls": z.int().min(1),
  "ai.safety_daily_cost_usd": z.number().positive(),
};

/** 그 시각에 AI 가 쉬는가(쉬면 AI 가 필요한 수업 · 활동을 막는다). */
export async function aiRestingToday(
  { profileId, at }: { profileId: string; at: Date },
  { db = getDb() }: { db?: Db } = {},
): Promise<boolean> {
  // 회화의 매 턴이 지나는 길이라 서로 기대지 않는 두 읽기를 함께 한다(C125 (4))
  const [status, s] = await Promise.all([
    readAiStatus(db, at),
    getSettings(gateSettings, { db, profileId }),
  ]);
  if (aiRestingAt(status, at)) {
    if (aiProbeDue(status, at)) afterResponse(() => probeAiIfDue({ db }));
    return true;
  }
  const learningDay = learningDayOf(
    at,
    s["app.timezone"],
    s["app.day_start_hour"],
  );
  const usage = await dailyUsage(db, { profileId, learningDay });
  const { allowed } = preCallGate(usage, {
    safetyDailyCalls: s["ai.safety_daily_calls"],
    safetyDailyCostUsd: s["ai.safety_daily_cost_usd"],
  });
  if (!allowed) await enterDailyCap(db, at);
  return !allowed;
}
