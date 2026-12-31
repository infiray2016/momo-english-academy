import "server-only";
// 'AI 쉬는 중'을 푸는 확인 호출(정본 8절 '확인 호출' · C1 · C17 · C29 · C46, 부모 화면 1차 묶음 가). 홈과 부모 화면의 응답 뒤 일(runEntryWork)과
// 아이 화면 관문(session/ai-gate.ts — '다시 해 볼래요')이 부른다. 연결 · 콘솔 한도 · 계정으로 쉬는 중이고 다음 확인 시각이 지났을 때만, 그
// 시각을 먼저 미루는 데 성공한 요청 하나만 보낸다. 입력은 아이 정보가 없는 고정 한 낱말이고, ai_calls 에 목적 '확인'으로 profile_id 를 비워
// 남긴다. 하루 호출 수 · 비용 알림 셈에는 들지 않는다(store.ts 의 셈이 probe 를 뺀다).
import type Anthropic from "@anthropic-ai/sdk";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { probeConfigOf } from "@/core/ai/combo";
import { billedAttemptsOf, costOf, type MessageLike } from "@/core/ai/cost";
import {
  ACCOUNT_PROBE_MODEL,
  type AiAttemptResult,
  type AiDownRules,
  type AiStatus,
  aiProbeDue,
  aiStatusAfterProbe,
} from "@/core/ai/down";
import { classifyFailure } from "@/core/ai/failure";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { learningDayOf } from "@/core/learning-day";
import { aiStatus } from "@/db/schema/operations";
import { now as appNow } from "@/server/clock";
import { type Db, getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { getSettings } from "@/server/settings";
import {
  type AttemptBody,
  type AttemptResult,
  getAnthropicClient,
  sendAttempt,
} from "./client";
import {
  AI_STATUS_ROW_ID,
  aiDownRulesOf,
  readAiStatus,
  updateAiStatus,
} from "./status";
import { insertAiCall, loadPriceBook } from "./store";

/** 확인 호출의 고정 입력(아이 정보 없음, C46). */
const PROBE_INPUT = "ok";
const ZERO_COST = "0.000000";

const probeSettings = {
  "ai.max_tokens.probe": z.int().min(1),
  "ai.timeout_seconds.realtime": z.number().positive(),
};

export type AiProbeOutcome = "not_due" | "claimed_elsewhere" | "ok" | "failed";

export type AiProbeDeps = {
  db?: Db;
  client?: () => Anthropic;
  now?: () => Date;
};

/** 같은 다음 확인 시각을 본 요청 가운데 하나만 그 시각을 미룬다(미룬 값은 확인이 실패했을 때의 다음 시각). 미뤘으면 true. */
async function claimProbe(
  db: Db,
  before: AiStatus,
  rules: AiDownRules,
  at: Date,
): Promise<boolean> {
  const { nextCheckAt } = aiStatusAfterProbe(
    before,
    { result: { kind: "connection" }, at },
    rules,
  );
  if (before.nextCheckAt === null || nextCheckAt === null) return false;
  const claimed = await db
    .update(aiStatus)
    .set({ nextCheckAt })
    .where(
      and(
        eq(aiStatus.id, AI_STATUS_ROW_ID),
        eq(aiStatus.resting, true),
        eq(aiStatus.nextCheckAt, before.nextCheckAt),
      ),
    )
    .returning({ id: aiStatus.id });
  return claimed.length > 0;
}

/** 다음 확인 시각이 지났으면 확인 호출 하나를 보내고 상태를 고친다. 던지지 않는다(응답 뒤 일이라 실패는 로그 — 이름과 코드만). */
export async function probeAiIfDue(
  deps: AiProbeDeps = {},
): Promise<AiProbeOutcome> {
  try {
    return await probe(deps);
  } catch (error) {
    console.error(`AI 확인 호출 실패(${dbErrorTag(error)})`);
    return "failed";
  }
}

async function probe(deps: AiProbeDeps): Promise<AiProbeOutcome> {
  const db = deps.db ?? getDb();
  const clock = deps.now ?? appNow;
  const at = clock();
  const before = await readAiStatus(db, at);
  if (!aiProbeDue(before, at)) return "not_due";

  // 보낼 수 있는지를 먼저 본다: 키나 설정이 없으면 다음 확인 시각을 미루지 않는다
  const rules = await aiDownRulesOf(db);
  const s = await getSettings(probeSettings, { db });
  const learningDay = learningDayOf(at, rules.timeZone, rules.dayStartHour);
  const book = await loadPriceBook(db, learningDay);
  const wanted = before.checkModel ?? ACCOUNT_PROBE_MODEL;
  const model = book.has(wanted) ? wanted : ACCOUNT_PROBE_MODEL;
  const caps = book.get(model)?.caps;
  if (caps === undefined)
    throw new RangeError("확인 호출 모델의 단가 줄이 없다");
  const config = probeConfigOf(
    model,
    caps,
    s["ai.max_tokens.probe"],
    s["ai.timeout_seconds.realtime"],
  );
  const client = (deps.client ?? getAnthropicClient)();
  if (!(await claimProbe(db, before, rules, at))) return "claimed_elsewhere";

  const sent = await sendAttempt(
    client,
    {
      body: {
        model,
        max_tokens: config.maxTokens,
        thinking: config.thinking as AttemptBody["thinking"],
        output_config: { effort: config.effort },
        messages: [{ role: "user", content: PROBE_INPUT }],
      },
      betas: config.betas,
      timeoutMs: config.timeoutMs,
    },
    { now: clock },
  );
  // HTTP 200 이면 stop_reason 과 관계없이 성공이다(max_tokens 1)
  const result: AiAttemptResult = sent.ok ? { kind: "answered" } : sent.failure;
  // 상태를 먼저 고친다: 기록 한 행을 넣지 못해도 풀림은 남는다
  await updateAiStatus(db, clock(), (locked) =>
    aiStatusAfterProbe(locked, { result, at: clock() }, rules),
  );
  await recordProbe(db, { sent, model, at, learningDay, book });
  return sent.ok ? "ok" : "failed";
}

async function recordProbe(
  db: Db,
  {
    sent,
    model,
    at,
    learningDay,
    book,
  }: {
    sent: AttemptResult;
    model: string;
    at: Date;
    learningDay: string;
    book: Awaited<ReturnType<typeof loadPriceBook>>;
  },
): Promise<void> {
  const base = {
    // 확인 호출은 앱 전체의 일이라 누가 들어왔든 요청자의 집에 적는다. 비용 합에는 들지 않는다
    profileId: null,
    familyId: HOME_FAMILY_ID,
    sessionId: null,
    calledAt: at,
    learningDay,
    purpose: "probe",
    requestedModel: model,
    latencyMs: sent.latencyMs,
  } as const;
  if (!sent.ok) {
    const { status, errorCode } = classifyFailure(sent.failure);
    console.error(`AI 확인 호출 실패(${errorCode})`);
    await insertAiCall(db, {
      ...base,
      answeredModel: null,
      inputTokens: 0,
      outputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      costUsd: ZERO_COST,
      priceMissing: false,
      status,
      errorCode,
    });
    return;
  }
  const message = sent.message as unknown as MessageLike;
  const cost = costOf(billedAttemptsOf(message, model), book);
  await insertAiCall(db, {
    ...base,
    answeredModel: message.model,
    inputTokens: cost.tokens.input,
    outputTokens: cost.tokens.output,
    cacheWriteTokens: cost.tokens.cacheWrite,
    cacheReadTokens: cost.tokens.cacheRead,
    costUsd: cost.costUsd,
    priceMissing: cost.priceMissing,
    status: "success",
    errorCode: null,
  });
}
