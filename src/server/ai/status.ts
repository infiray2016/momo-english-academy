import "server-only";
// 'AI 쉬는 중' 상태 읽기 · 쓰기와 부모 알림(정본 8절 표 · C1 · C17 · C18 · C46, 부모 화면 1차 묶음 가). 상태는 ai_status 한 행(id 1)이고
// 'AI 음성 쉬는 중'(tts_status)과 서로를 바꾸지 않는다. 판정은 순수 함수(core/ai/down.ts)가 하고, 여기서는 행을 잠그고 읽어 판정을 적용해 쓴다.
// 알림(ai_rest)은 상태와 같은 거래에서 고친다. 쉬는 까닭 · 학습일마다 한 행이고, 풀리면 그 행에 풀린 시각을 덧붙이고 확인 필요를 내린다(C46).
// 시각은 부르는 쪽이 한 시계 값으로 넘긴다.
import { and, eq, gt, sql } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import type { AiPurpose } from "@/core/ai/combo";
import type { AiAlertKind } from "@/core/ai/cost-alert";
import {
  AI_STATUS_CLEAR,
  type AiAttemptResult,
  type AiDownRules,
  type AiRestReason,
  type AiStatus,
  aiRestingAt,
  aiStatusAfterCall,
  aiStatusAt,
  aiStatusDailyCap,
} from "@/core/ai/down";
import { learningDayOf } from "@/core/learning-day";
import { aiStatus, parentAlerts } from "@/db/schema/operations";
import type { Db, DbOrTx, Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";
import { raiseCostAlertsIfDue } from "./cost-watch";
import { purposeCountsTowardDown } from "./store";

/** ai_status 의 한 행 id(검사 제약 id = 1). */
export const AI_STATUS_ROW_ID = 1;
const AI_REST_ALERT_KIND: AiAlertKind = "ai_rest";

/** ai_rest 알림의 내용(plan '접점' 알림 값). 시각은 ISO 글이다. */
export type AiRestAlertValue = {
  reason: AiRestReason;
  /** 풀리는 시각. 연결 장애 · 계정 확인 필요는 정해진 때가 없어 비운다. */
  until: string | null;
  clearedAt: string | null;
};

const downSettings = {
  "app.timezone": appTimezoneSchema,
  "app.day_start_hour": appDayStartHourSchema,
  "ai.down_after_failures": z.int().min(1),
  "ai.down_failure_gap_seconds": z.number().nonnegative(),
  "ai.down_failure_window_minutes": z.number().positive(),
  "ai.down_retry_minutes": z.array(z.number().positive()).min(1),
  "ai.probe_interval_minutes": z.number().positive(),
};

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;

/** 쉬는 중 판정의 설정값(모두 집 전체 값). */
export async function aiDownRulesOf(db: DbOrTx): Promise<AiDownRules> {
  const s = await getSettings(downSettings, { db });
  return {
    downAfterFailures: s["ai.down_after_failures"],
    failureGapMs: s["ai.down_failure_gap_seconds"] * MS_PER_SECOND,
    failureWindowMs: s["ai.down_failure_window_minutes"] * MS_PER_MINUTE,
    retryMinutes: s["ai.down_retry_minutes"],
    probeIntervalMinutes: s["ai.probe_interval_minutes"],
    timeZone: s["app.timezone"],
    dayStartHour: s["app.day_start_hour"],
  };
}

function statusOfRow(row: typeof aiStatus.$inferSelect | undefined): AiStatus {
  if (!row) return AI_STATUS_CLEAR;
  const { id: _id, ...status } = row;
  return status;
}

/**
 * 이 순간의 상태(행이 없으면 처음 상태). 하루 안전 상한의 풀리는 때가 지났으면 이 읽기가 시각만 보고 푼다(C46 — 홈 · 부모 화면 · 카드 누름
 * 가운데 먼저 온 요청). 던지지 않는다: 읽지 못하면 '쉬지 않음'으로 이어 가, 이 한 행 때문에 홈과 AI 수업이 멈추거나 초고의 첨삭 실패 수가
 * 늘지 않게 한다. 하루 안전 상한은 사용량으로 따로 막는다(preCallGate).
 * 예외: 상한 설정을 그 학습일 안에 올린 때는 사용량이 아니라 이 행이 막고 있다(AC-8h). 그 사이 읽기에 실패하면 새 상한 안의 호출이
 * 나가고, 행은 지워지지 않아 다음 읽기부터 다시 막는다.
 */
export async function readAiStatus(db: Db, at: Date): Promise<AiStatus> {
  try {
    const [row] = await db
      .select()
      .from(aiStatus)
      .where(eq(aiStatus.id, AI_STATUS_ROW_ID))
      .limit(1);
    const status = statusOfRow(row);
    if (status.resting && !aiRestingAt(status, at))
      return await updateAiStatus(db, at, (locked) => aiStatusAt(locked, at));
    return status;
  } catch (error) {
    console.error(`AI 쉬는 중 읽기 실패(${dbErrorTag(error)})`);
    return AI_STATUS_CLEAR;
  }
}

/** 열린 ai_rest 알림(풀린 시각이 빈 행)의 조건. */
const openRestAlert = and(
  eq(parentAlerts.kind, AI_REST_ALERT_KIND),
  sql`${parentAlerts.value} ->> 'clearedAt' is null`,
);

async function openAlert(
  tx: Tx,
  value: AiRestAlertValue,
  at: Date,
): Promise<void> {
  const rules = await aiDownRulesOf(tx);
  const learningDay = learningDayOf(at, rules.timeZone, rules.dayStartHour);
  // 상태 행을 잠근 거래 안이라 같은 까닭의 알림이 겹쳐 생기지 않는다. 같은 날 같은 까닭으로 다시 쉬면 그 행을 다시 연다
  const again = await tx
    .update(parentAlerts)
    .set({ value, acknowledgedAt: null })
    .where(
      and(
        eq(parentAlerts.kind, AI_REST_ALERT_KIND),
        eq(parentAlerts.thresholdKey, value.reason),
        eq(parentAlerts.learningDay, learningDay),
      ),
    )
    .returning({ id: parentAlerts.id });
  if (again.length > 0) return;
  await tx.insert(parentAlerts).values({
    kind: AI_REST_ALERT_KIND,
    profileId: null,
    thresholdKey: value.reason,
    learningDay,
    createdAt: at,
    value,
  });
}

/** 상태가 바뀐 만큼 알림을 고친다(새로 쉼 · 까닭 바뀜 · 풀림 · 풀리는 시각 바뀜). */
async function syncRestAlert(
  tx: Tx,
  before: AiStatus,
  next: AiStatus,
  at: Date,
): Promise<void> {
  const same =
    aiRestingAt(before, at) && next.resting && before.reason === next.reason;
  if (before.resting && !same) {
    await tx
      .update(parentAlerts)
      .set({
        value: sql`${parentAlerts.value} || jsonb_build_object('clearedAt', ${at.toISOString()}::text)`,
        acknowledgedAt: sql`coalesce(${parentAlerts.acknowledgedAt}, ${at.toISOString()}::timestamptz)`,
      })
      .where(openRestAlert);
  }
  if (!next.resting || next.reason === null) return;
  const until = next.resumesAt?.toISOString() ?? null;
  if (!same)
    await openAlert(tx, { reason: next.reason, until, clearedAt: null }, at);
  else if (until !== (before.resumesAt?.toISOString() ?? null))
    await tx
      .update(parentAlerts)
      .set({
        value: sql`${parentAlerts.value} || jsonb_build_object('until', ${until}::text)`,
      })
      .where(openRestAlert);
}

/** 행을 잠그고(없으면 바뀔 것이 있을 때만 만든다) 판정을 적용해 쓰고 알림을 맞춘다. 겹친 호출 끝 여럿이 같은 행을 차례로 고친다. */
export async function updateAiStatus(
  db: Db,
  at: Date,
  decide: (locked: AiStatus) => AiStatus,
): Promise<AiStatus> {
  return db.transaction(async (tx) => {
    const lockRow = () =>
      tx
        .select()
        .from(aiStatus)
        .where(eq(aiStatus.id, AI_STATUS_ROW_ID))
        .for("update");
    let [row] = await lockRow();
    if (!row) {
      if (decide(AI_STATUS_CLEAR) === AI_STATUS_CLEAR) return AI_STATUS_CLEAR;
      await tx
        .insert(aiStatus)
        .values({ id: AI_STATUS_ROW_ID, ...AI_STATUS_CLEAR })
        .onConflictDoNothing({ target: aiStatus.id });
      [row] = await lockRow();
    }
    const before = statusOfRow(row);
    const next = decide(before);
    if (next === before) return before;
    await tx
      .update(aiStatus)
      .set(next)
      .where(eq(aiStatus.id, AI_STATUS_ROW_ID));
    await syncRestAlert(tx, before, next, at);
    return next;
  });
}

/** 응답 뒤(after)에 할 일을 예약한다. 요청 밖(이미 응답 뒤에 도는 일 · 시험)이면 예약하지 않는다: 다음 들어올 때 일이 같은 일을 한다. */
export function afterResponse(task: () => Promise<unknown>): void {
  try {
    after(task);
  } catch {
    // next 의 after 는 요청 밖에서 던진다
  }
}

/** 하루 안전 상한에 닿았음을 상태에 남긴다. 던지지 않는다: 남기지 못해도 부르는 쪽은 상한으로 막는다. */
export async function enterDailyCap(db: Db, at: Date): Promise<void> {
  try {
    const rules = await aiDownRulesOf(db);
    await updateAiStatus(db, at, (locked) =>
      aiStatusDailyCap(locked, at, rules),
    );
  } catch (error) {
    console.error(`AI 쉬는 중 기록 실패(안전 상한, ${dbErrorTag(error)})`);
  }
}

/**
 * 호출 한 차례(시도 모두)의 결과를 상태에 적용하고, 응답 뒤에 비용 알림을 판정하게 한다. 던지지 않는다: 이미 받은 답과 흘려 보낸 문장을
 * 실패로 바꾸지 않는다.
 */
export async function noteAiCall(
  db: Db,
  {
    purpose,
    model,
    attempts,
    at,
  }: {
    purpose: AiPurpose;
    /** 마지막 시도의 모델(쉬게 되면 확인 호출의 모델). */
    model: string;
    attempts: readonly AiAttemptResult[];
    at: Date;
  },
): Promise<void> {
  const last = attempts.at(-1);
  if (last === undefined) return;
  const counted = purposeCountsTowardDown(purpose);
  try {
    if (last.kind === "answered") {
      // 답을 받은 호출은 대부분 셈이 이미 0 이라 거래와 잠금 없이 조건부로 한 번만 쓴다
      if (counted)
        await db
          .update(aiStatus)
          .set({ consecutiveFailures: 0, lastFailureAt: null })
          .where(
            and(
              eq(aiStatus.id, AI_STATUS_ROW_ID),
              eq(aiStatus.resting, false),
              gt(aiStatus.consecutiveFailures, 0),
            ),
          );
    } else {
      const rules = await aiDownRulesOf(db);
      await updateAiStatus(db, at, (locked) =>
        aiStatusAfterCall(locked, { attempts, model, at, counted }, rules),
      );
    }
  } catch (error) {
    console.error(`AI 쉬는 중 기록 실패(호출 결과, ${dbErrorTag(error)})`);
  }
  afterResponse(() => raiseCostAlertsIfDue({ db }));
}
