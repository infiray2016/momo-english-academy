// 부모 화면 AI 사용량 자료의 통합 몫(부모 화면 1차 spec 설계 5 · AC-P11 · AC-8h, 묶음 가): 기록에서 바로 센 값과 readAiUsage 의 값이 같다. 순수 셈은
// tests/unit/ai-usage.test.ts 가 본다.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { learningDayOf } from "@/core/learning-day";
import { sessions } from "@/db/schema/learning";
import { aiCalls, aiStatus } from "@/db/schema/operations";
import { ttsCalls } from "@/db/schema/tts";
import {
  type AiCallFacts,
  type AiCallOwner,
  insertAiCall,
} from "@/server/ai/store";
import { readAiUsage, readAiUsagePanel } from "@/server/ai/usage";
import type { Db } from "@/server/db";
import { readDeviceStatus } from "@/server/parent/alerts";
import type { ParentContext } from "@/server/parent/context";
import { insertTtsCall, type TtsCallInsert } from "@/server/tts/store";
import { COST_UNKNOWN } from "@/server/tutor/call";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  NOW,
  resetHousehold,
  SONNET,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";

const TODAY = "2026-10-22";
const YESTERDAY = new Date("2026-10-21T19:00:00+09:00");
const LAST_MONTH = new Date("2026-09-30T19:00:00+09:00");
/** 학습일은 9월 30일이고 달력 달은 10월이다. */
const MONTH_EDGE = new Date("2026-10-01T00:30:00+09:00");
const VOICE_PRICE =
  TEST_SETTINGS["tts.price_usd_per_million_chars.chirp3_hd"].value;
const VOICE_FREE = TEST_SETTINGS["tts.free_chars_per_month.chirp3_hd"].value;

let talk: TalkDb;
let db: Db;
let ctx: ParentContext;
let sessionId: string;

const dayOf = (at: Date) =>
  learningDayOf(
    at,
    TEST_SETTINGS["app.timezone"].value,
    TEST_SETTINGS["app.day_start_hour"].value,
  );
const call = (
  at: Date,
  over: Partial<AiCallFacts>,
  owner: AiCallOwner = { profileId: ctx.profileId },
) =>
  insertAiCall(db, {
    ...owner,
    sessionId: null,
    calledAt: at,
    learningDay: dayOf(at),
    purpose: "talk_turn",
    requestedModel: SONNET,
    answeredModel: SONNET,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    costUsd: "0.000000",
    priceMissing: false,
    latencyMs: null,
    status: "success",
    errorCode: null,
    ...over,
  });
const voice = (at: Date, over: Partial<TtsCallInsert>) =>
  insertTtsCall(db, {
    familyId: HOME_FAMILY_ID,
    calledAt: at,
    learningDay: dayOf(at),
    use: "teacher_en",
    textKind: "fixed",
    family: "chirp3_hd",
    voice: "en-US-Test-HD-One",
    lang: "en-US",
    rate: "0.80",
    encoding: "mp3",
    chars: 0,
    result: "ok",
    ...over,
  });

beforeAll(async () => {
  talk = await setupTalkDb();
  db = talk.db;
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  const profileId = await resetHousehold(db, 1);
  await db.delete(aiStatus);
  await db.delete(ttsCalls);
  ctx = {
    db,
    familyId: HOME_FAMILY_ID,
    profileId,
    children: [],
    now: NOW,
    today: TODAY,
  };
  const [session] = await db
    .insert(sessions)
    .values({
      profileId,
      area: "talk",
      level: 1,
      unit: 1,
      kind: "regular",
      status: "completed",
      startedAt: YESTERDAY,
      completedAt: YESTERDAY,
    })
    .returning({ id: sessions.id });
  if (!session) throw new Error("세션을 넣지 못했다");
  sessionId = session.id;

  await call(NOW, {
    sessionId,
    inputTokens: 100,
    cacheReadTokens: 300,
    outputTokens: 20,
    costUsd: "0.010000",
    latencyMs: 2000,
    firstSentenceMs: 800,
  });
  await call(YESTERDAY, {
    sessionId,
    costUsd: "0.020000",
    latencyMs: 4000,
    priceMissing: true,
  });
  await call(YESTERDAY, {
    purpose: "writing_feedback",
    costUsd: "0.500000",
    status: "validation_failed",
    errorCode: "schema",
  });
  await call(NOW, {
    answeredModel: null,
    status: "timeout",
    errorCode: "timeout",
    latencyMs: 9000,
  });
  await call(
    NOW,
    { purpose: "probe", costUsd: "0.000100" },
    { profileId: null, familyId: HOME_FAMILY_ID },
  );
  await call(MONTH_EDGE, { purpose: "thinkout", costUsd: "0.030000" });
  await call(LAST_MONTH, { costUsd: "7.000000" });
});

describe("readAiUsage", () => {
  it("AI 사용량(AC-R13): 비용을 모르는 호출은 따로 세고 적힌 일부 값은 합에 넣지 않는다", async () => {
    const before = await readAiUsage(ctx, "day");
    expect("costUnknown" in before).toBe(false);
    for (const costUsd of ["0.000000", "0.004000"])
      await call(NOW, {
        purpose: "reading_tutor",
        answeredModel: null,
        costUsd,
        status: "timeout",
        errorCode: `timeout:${COST_UNKNOWN}`,
      });
    const after = await readAiUsage(ctx, "day");
    expect(after.costMicros).toBe(before.costMicros);
    expect(after).toMatchObject({
      calls: before.calls + 2,
      costUnknown: 2,
      byDay: [{ learningDay: TODAY, costUnknown: 2 }],
    });
    expect(
      after.byPurpose.find((p) => p.purpose === "reading_tutor"),
    ).toMatchObject({ calls: 2, costMicros: 0, costUnknown: 2 });
  });

  it("AI 사용량(AC-P11): 이번 달 목적별 비용의 합이 기록의 이번 달 합과 같고, 확인 호출은 합과 수에 없이 따로 한 줄이다", async () => {
    const month = await readAiUsage(ctx, "month");
    const from = new Date("2026-10-01T00:00:00+09:00");
    const rows = (await db.select().from(aiCalls)).filter(
      (r) => r.calledAt >= from && r.purpose !== "probe",
    );
    const micros = rows.reduce(
      (n, r) => n + Math.round(Number(r.costUsd) * 1_000_000),
      0,
    );
    const work = month.byPurpose.filter((p) => p.purpose !== "probe");
    expect(micros).toBe(560_000);
    expect(month.costMicros).toBe(micros);
    expect(work.reduce((n, p) => n + p.costMicros, 0)).toBe(micros);
    expect(month.byDay.reduce((n, d) => n + d.costMicros, 0)).toBe(micros);
    expect(month.calls).toBe(rows.length);
    expect(month.byPurpose.at(-1)).toMatchObject({
      purpose: "probe",
      calls: 1,
      costMicros: 100,
    });
    expect(month.unpriced).toBe(1);
  });

  it("AI 사용량(AC-P11): 캐시 비율 · 실패 까닭 · 응답 시간 · 수업마다 비용이 기록과 같다", async () => {
    const month = await readAiUsage(ctx, "month");
    expect(month.cacheRatio).toBeCloseTo(300 / 400);
    expect(month.failures).toEqual({ validation_failed: 1, timeout: 1 });
    expect(month.latency).toEqual({
      averageMs: 3000,
      slowestMs: 4000,
      firstSentenceAverageMs: 800,
      firstSentenceSlowestMs: 800,
    });
    expect(month.bySession).toEqual([
      { sessionId: null, calls: 3, costMicros: 530_000, lesson: null },
      {
        sessionId,
        calls: 2,
        costMicros: 30_000,
        lesson: { area: "talk", level: 1, title: null, startedAt: YESTERDAY },
      },
    ]);
  });

  it("AI 사용량(AC-P11): 목소리 글자 수 · 비용 · 실패가 기록과 같고, 날마다 비용의 합이 달 비용이다", async () => {
    await voice(YESTERDAY, { chars: VOICE_FREE - 500 });
    await voice(NOW, { chars: 2500 });
    await voice(NOW, { chars: 900, result: "timeout" });
    await voice(NOW, { chars: 5, result: "error", use: "probe" });
    const month = await readAiUsage(ctx, "month");
    expect(month.voice).toEqual({
      chars: VOICE_FREE + 2000,
      costMicros: 2000 * VOICE_PRICE,
      failures: 1,
      unpricedFamilies: [],
    });
    expect(month.byDay.map((d) => [d.learningDay, d.voiceMicros])).toEqual([
      ["2026-09-30", 0],
      ["2026-10-21", 0],
      [TODAY, 2000 * VOICE_PRICE],
    ]);
    const day = await readAiUsage(ctx, "day");
    expect(day.voice).toMatchObject({ chars: 2500, failures: 1 });
  });

  it("AC-8h 오늘 자료는 그 학습일의 호출만 목적별 · 세션별로 센다", async () => {
    const day = await readAiUsage(ctx, "day");
    expect(day).toMatchObject({ calls: 2, costMicros: 10_000 });
    expect(day.byPurpose.map((p) => [p.purpose, p.calls])).toEqual([
      ["talk_turn", 2],
      ["probe", 1],
    ]);
    expect(day.bySession.map((s) => s.sessionId)).toEqual([sessionId, null]);
  });

  it("AI 사용량(AC-P11): 조각 자료에 월말 예상과 알림 기준 · 그 아이의 오늘 호출 수가 있고, 쉬지 않으면 안내가 없다", async () => {
    const data = await readAiUsagePanel(ctx);
    expect(data).toMatchObject({
      rest: null,
      forecastMicros: Math.round((560_000 / 22) * 31),
      child: {
        callsToday: 2,
        alertCalls: TEST_SETTINGS["ai.daily_call_alert"].value,
      },
      alerts: {
        dayMicros: TEST_SETTINGS["ai.daily_cost_alert_usd"].value * 1_000_000,
        monthMicros:
          TEST_SETTINGS["ai.monthly_cost_alert_usd"].value * 1_000_000,
      },
    });
  });

  it("AI 사용량(AC-P11): 이번 달은 앱의 시간대로 정한다(1일 새벽은 세계 표준시로 아직 앞 달이다)", async () => {
    const dawn = new Date("2026-11-01T01:00:00+09:00");
    const data = await readAiUsagePanel({
      ...ctx,
      now: dawn,
      today: dayOf(dawn),
    });
    expect(data.monthKey).toBe("2026-11");
  });

  it("기기 칸의 AI 확인 시각은 마지막으로 답을 받은 호출의 시각이고, 그 뒤의 실패로 바뀌지 않으며, 답한 적이 없으면 비어 있다", async () => {
    await call(new Date(NOW.getTime() + 60_000), {
      status: "timeout",
      errorCode: "timeout",
    });
    expect((await readDeviceStatus(ctx)).aiAnsweredAt).toEqual(NOW);
    await db.delete(aiCalls);
    expect((await readDeviceStatus(ctx)).aiAnsweredAt).toBeNull();
  });
});
