import "server-only";
// 'AI 음성 쉬는 중' 상태 읽기 · 쓰기와 부모 알림(읽어 주기 AI 음성 spec 설계 5 · 정본 8절, 13절 C229 (5) · C255, plan 정한 것 10).
// 상태는 tts_status 한 행(id 1)이고 'AI 쉬는 중'(ai_status)과 따로 둔다 — 이 파일은 ai_status · ai_calls 를 읽지도 쓰지도 않는다(AC-28j).
// 판정은 순수 함수(core/tts/down.ts)가 하고, 여기서는 행을 잠그고 읽어 판정을 적용해 쓴다. 쓰는 곳은 끝점의 응답 뒤 작업과 확인 호출뿐이다.
// 끝점은 상태를 인스턴스 메모리에서 읽는다(TTS_MEMORY_TTL_MS). 이 인스턴스가 상태를 쓰면 메모리도 곧바로 바꾼다.
import { eq } from "drizzle-orm";
import type { AiAlertKind } from "@/core/ai/cost-alert";
import { learningDayOf } from "@/core/learning-day";
import {
  TTS_STATUS_CLEAR,
  type TtsCallResult,
  type TtsDownRules,
  type TtsStatus,
  ttsRestStarted,
  ttsStatusAfterCall,
  ttsStatusAfterChars,
} from "@/core/tts/down";
import { ttsStatus } from "@/db/schema/tts";
import { createAlertOnce } from "@/server/ai/store";
import type { Db, DbOrTx, Tx } from "@/server/db";
import { TTS_MEMORY_TTL_MS } from "./store";

/** tts_status 의 한 행 id(검사 제약 id = 1). */
const STATUS_ROW_ID = 1;
/** 'AI 음성 쉬는 중'에 새로 들어간 날의 부모 알림 종류(core/ai/cost-alert.ts AI_ALERT_KINDS). */
export const TTS_REST_ALERT_KIND: AiAlertKind = "tts_rest";

type StatusRow = typeof ttsStatus.$inferSelect;

function statusOfRow(row: StatusRow | undefined): TtsStatus {
  if (!row) return TTS_STATUS_CLEAR;
  return {
    resting: row.resting,
    reason: row.reason,
    startedAt: row.startedAt,
    resumesAt: row.resumesAt,
    nextCheckAt: row.nextCheckAt,
    checkStep: row.checkStep,
    failures: row.failures,
    lastFailureAt: row.lastFailureAt,
  };
}

const rowOfStatus = (status: TtsStatus) => ({
  resting: status.resting,
  reason: status.reason,
  startedAt: status.startedAt,
  resumesAt: status.resumesAt,
  nextCheckAt: status.nextCheckAt,
  checkStep: status.checkStep,
  failures: status.failures,
  lastFailureAt: status.lastFailureAt,
});

/** 지금 행(없으면 쉬지 않는 처음 상태). */
export async function readTtsStatus(db: DbOrTx): Promise<TtsStatus> {
  const [row] = await db
    .select()
    .from(ttsStatus)
    .where(eq(ttsStatus.id, STATUS_ROW_ID))
    .limit(1);
  return statusOfRow(row);
}

type StatusCache = { status: TtsStatus; readAtMs: number };
const statusCache = new WeakMap<object, StatusCache>();

/** 끝점이 읽는 상태(인스턴스 메모리에 TTS_MEMORY_TTL_MS 동안, 문장마다 DB 를 읽지 않는다 — spec 설계 9 '순서'). */
export async function cachedTtsStatus(
  db: Db,
  { nowMs }: { nowMs: number },
): Promise<TtsStatus> {
  const cached = statusCache.get(db);
  if (cached && nowMs - cached.readAtMs < TTS_MEMORY_TTL_MS)
    return cached.status;
  const status = await readTtsStatus(db);
  statusCache.set(db, { status, readAtMs: nowMs });
  return status;
}

/** 시험이 인스턴스 메모리를 비울 때 쓴다. */
export function resetTtsStatusCache(db: Db): void {
  statusCache.delete(db);
}

/** 이 인스턴스가 쓴 상태를 메모리에도 곧바로 둔다. */
export function rememberTtsStatus(
  db: Db,
  status: TtsStatus,
  nowMs: number,
): void {
  statusCache.set(db, { status, readAtMs: nowMs });
}

/** 행을 잠그고(없으면 처음 상태로 만든 뒤) 판정을 적용해 쓴다. 겹친 응답 뒤 작업 여럿이 같은 행을 차례로 고친다. */
export async function updateTtsStatus(
  db: Db,
  decide: (before: TtsStatus, tx: Tx) => TtsStatus | Promise<TtsStatus>,
): Promise<{ before: TtsStatus; after: TtsStatus }> {
  return db.transaction(async (tx) => {
    await tx
      .insert(ttsStatus)
      .values({ id: STATUS_ROW_ID, ...rowOfStatus(TTS_STATUS_CLEAR) })
      .onConflictDoNothing({ target: ttsStatus.id });
    const [row] = await tx
      .select()
      .from(ttsStatus)
      .where(eq(ttsStatus.id, STATUS_ROW_ID))
      .for("update");
    const before = statusOfRow(row);
    const after = await decide(before, tx);
    await tx
      .update(ttsStatus)
      .set(rowOfStatus(after))
      .where(eq(ttsStatus.id, STATUS_ROW_ID));
    return { before, after };
  });
}

/**
 * 쉬는 중에 새로 들어갔으면 부모 알림을 그 학습일에 한 번 만든다(집 전체 알림, 값은 까닭만 — 글 · 이름 없음). 부모 화면의 행과 문구는 1-나다.
 * 만들었으면 true.
 */
export async function noteTtsRestAlert(
  db: Db,
  {
    before,
    after,
    at,
    rules,
  }: { before: TtsStatus; after: TtsStatus; at: Date; rules: TtsDownRules },
): Promise<boolean> {
  if (!ttsRestStarted(before, after, at)) return false;
  return createAlertOnce(db, {
    kind: TTS_REST_ALERT_KIND,
    profileId: null,
    thresholdKey: null,
    learningDay: learningDayOf(at, rules.timeZone, rules.dayStartHour),
    value: { reason: after.reason },
    createdAt: at,
    once: "day",
  });
}

/** 쉬지 않는 처음 상태인가(칸마다 TTS_STATUS_CLEAR 와 같음 — 처음 상태의 시각 칸은 모두 비어 있다). */
export function isTtsStatusClear(status: TtsStatus): boolean {
  return (Object.keys(TTS_STATUS_CLEAR) as (keyof TtsStatus)[]).every(
    (key) => status[key] === TTS_STATUS_CLEAR[key],
  );
}

/**
 * 합성 호출 하나(확인 호출 밖)의 결과를 상태에 적용한다(실패 세기 · 계정 오류 · 성공이면 처음으로).
 * 성공이고 행이 이미 처음 상태면(없으면 처음 상태다) 잠그고 쓰지 않는다: 판정은 처음 상태 그대로라 같고, 수업을 열 때 미리 받기 여럿이 한
 * 행에서 줄 서지 않게 한다(검토 rev-da M-3). 잠그지 않고 읽은 사이에 겹친 실패가 끝났다면 그 실패가 이 성공 뒤에 온 차례와 같다.
 */
export async function noteTtsCallResult(
  db: Db,
  {
    result,
    at,
    rules,
    nowMs,
  }: { result: TtsCallResult; at: Date; rules: TtsDownRules; nowMs: number },
): Promise<TtsStatus> {
  if (result === "ok") {
    const current = await readTtsStatus(db);
    if (isTtsStatusClear(current)) {
      rememberTtsStatus(db, current, nowMs);
      return current;
    }
  }
  const change = await updateTtsStatus(db, (before) =>
    ttsStatusAfterCall(before, { result, at }, rules),
  );
  rememberTtsStatus(db, change.after, nowMs);
  await noteTtsRestAlert(db, { ...change, at, rules });
  return change.after;
}

/** 그 학습일의 합성 글자 수를 상태에 적용한다(안전 상한에 닿으면 다음 학습일 시작까지 쉰다). */
export async function noteTtsDayChars(
  db: Db,
  {
    dayChars,
    at,
    rules,
    nowMs,
  }: { dayChars: number; at: Date; rules: TtsDownRules; nowMs: number },
): Promise<TtsStatus> {
  const change = await updateTtsStatus(db, (before) =>
    ttsStatusAfterChars(before, { dayChars, at }, rules),
  );
  rememberTtsStatus(db, change.after, nowMs);
  await noteTtsRestAlert(db, { ...change, at, rules });
  return change.after;
}
