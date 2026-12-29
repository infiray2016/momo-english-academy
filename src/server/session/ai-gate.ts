import "server-only";
// AI 가 필요한 수업 · 활동의 관문(정본 8절 · 13절 C80 · C178, 부모 화면 1차 묶음 가). 'AI 쉬는 중'(ai_status)이면 쉰다. 호출 수와 비용으로는 쉬지
// 않는다(C343). 쉬는 중에 다음 확인 시각이 지났으면 응답 뒤에 확인 호출을 하나 보내게 한다(쉬는 안내의 '다시 해 볼래요'가 이 관문을 지난다). 이
// 함수는 AI 를 기다리지 않는다. 시각은 부르는 쪽이 넘긴다.
import { aiProbeDue, aiRestingAt } from "@/core/ai/down";
import { probeAiIfDue } from "@/server/ai/probe";
import { afterResponse, readAiStatus } from "@/server/ai/status";
import { type Db, getDb } from "@/server/db";

// 부모 화면 조각은 src/server/ai 를 바로 가져오지 못한다(의존 규칙 ai-only-from-server). 읽기만 하는 자료를 이 자리에서 내준다
export {
  type AiRestView,
  type AiUsage,
  type AiUsagePanelData,
  readAiRest,
  readAiUsage,
  readAiUsagePanel,
} from "@/server/ai/usage";

/** 그 시각에 AI 가 쉬는가(쉬면 AI 가 필요한 수업 · 활동을 막는다). 쉼은 집 전체의 상태라 프로필은 보지 않는다. */
export async function aiRestingToday(
  { at }: { profileId: string; at: Date },
  { db = getDb() }: { db?: Db } = {},
): Promise<boolean> {
  const status = await readAiStatus(db, at);
  if (!aiRestingAt(status, at)) return false;
  if (aiProbeDue(status, at)) afterResponse(() => probeAiIfDue({ db }));
  return true;
}
