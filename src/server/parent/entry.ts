import "server-only";
// 들어올 때 일(부모 화면 1차 plan '접점' runEntryWork). 홈과 부모 화면이 응답 뒤(after)에 부른다. 아이와 부모를 기다리게 하지 않는다.
// 쿠키와 머리글은 읽지 않는다. 시각은 그 일이 돌 때의 now() 다. 일 하나가 실패해도 다음 일을 한다.
import { raiseCostAlertsIfDue } from "@/server/ai/cost-watch";
import { probeAiIfDue } from "@/server/ai/probe";
import { now } from "@/server/clock";
import { closeIdleTalks } from "@/server/conversation";
import { dbErrorTag } from "@/server/db/safe-error";
import { readHouseholdProfile } from "@/server/profile";
import { probeTtsIfDue } from "@/server/tts/probe";
import { retryPendingFeedback } from "@/server/writing";
import { createWeeklyReviewIfDue } from "./weekly-review";

export type EntryPlace = "home" | "parent";

async function attempt(
  name: string,
  work: () => Promise<unknown>,
): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error(`들어올 때 일 실패(${name}, ${dbErrorTag(error)})`);
  }
}

/** 홈에서만 하는 일. 둘은 서로 기다리지 않는다(밀린 첨삭이 길어도 떠난 대화를 닫는다). */
async function homeWork(): Promise<void> {
  const profile = await readHouseholdProfile();
  if (!profile) return;
  const profileId = profile.id;
  await Promise.all([
    attempt("밀린 첨삭", () => retryPendingFeedback({ profileId })),
    attempt("떠난 대화 닫기", () =>
      closeIdleTalks({ profileId, at: now() }, { now }),
    ),
  ]);
}

/**
 * 확인 호출 둘 → (홈만) 밀린 첨삭과 떠난 대화 닫기 → 비용 알림 → 주간 평가. 쉬는 중이 풀린 뒤에 다른 호출을 하고, 비용은 그 호출들 뒤에
 * 판정하며, 가장 오래 걸리는 주간 평가를 끝에 둔다. 던지지 않는다.
 */
export async function runEntryWork(place: EntryPlace): Promise<void> {
  await attempt("AI 확인 호출", probeAiIfDue);
  await attempt("목소리 확인 호출", () => probeTtsIfDue());
  if (place === "home") await attempt("홈 정리", homeWork);
  await attempt("비용 알림", raiseCostAlertsIfDue);
  await attempt("주간 평가", createWeeklyReviewIfDue);
}
