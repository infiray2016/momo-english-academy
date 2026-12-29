// AI 사용량의 순수 셈(부모 화면 1차 묶음 가 · AC-P11): 묶은 줄에서 호출 · 비용 · 목적 · 수업 · 날 · 응답 시간 · 실패 · 캐시 비율을 내고, 월말
// 예상을 낸다. 확인 호출은 호출 수와 비용 합에 넣지 않고 목적 한 줄로만 남는다.
import { describe, expect, it, vi } from "vitest";
import {
  type AiUsageLine,
  aiUsageOf,
  forecastMonthMicros,
} from "@/server/ai/usage";
import { TEST_SETTINGS } from "../fixtures/settings";

vi.mock("next/server", () => ({ after: () => {} }));

const TZ = TEST_SETTINGS["app.timezone"].value;
const MIN_DAYS = TEST_SETTINGS["parent.forecast_min_days"].value;

const line = (over: Partial<AiUsageLine> = {}): AiUsageLine => ({
  purpose: "talk_turn",
  model: "claude-sonnet-5-5",
  sessionId: "s1",
  learningDay: "2026-12-10",
  status: "success",
  calls: 1,
  inputTokens: 0,
  outputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  costMicros: 0,
  priceMissing: 0,
  latencySumMs: 0,
  latencyCount: 0,
  latencyMaxMs: null,
  firstSumMs: 0,
  firstCount: 0,
  firstMaxMs: null,
  ...over,
});

const LINES: AiUsageLine[] = [
  line({
    calls: 4,
    inputTokens: 100,
    cacheReadTokens: 800,
    cacheWriteTokens: 100,
    outputTokens: 50,
    costMicros: 4000,
    latencySumMs: 8000,
    latencyCount: 4,
    latencyMaxMs: 3000,
    firstSumMs: 2000,
    firstCount: 2,
    firstMaxMs: 1500,
  }),
  line({
    sessionId: "s2",
    learningDay: "2026-12-11",
    status: "validation_failed",
    calls: 1,
    costMicros: 1000,
    latencySumMs: 7000,
    latencyCount: 1,
    latencyMaxMs: 7000,
    priceMissing: 1,
  }),
  line({
    purpose: "writing_feedback",
    model: "claude-opus-5-5",
    sessionId: "s2",
    learningDay: "2026-12-11",
    calls: 1,
    inputTokens: 1000,
    costMicros: 9000,
  }),
  // 끊긴 시도는 답한 모델이 없고, 그 시간은 응답 시간에 넣지 않는다
  line({
    status: "timeout",
    model: null,
    calls: 2,
    latencySumMs: 20_000,
    latencyCount: 2,
    latencyMaxMs: 10_000,
  }),
  line({ status: "safety_cap", model: null, sessionId: null, calls: 3 }),
  line({
    purpose: "probe",
    model: "claude-haiku-5-5",
    sessionId: null,
    calls: 5,
    costMicros: 7,
    inputTokens: 40,
  }),
  line({ purpose: "thinkout", sessionId: null, calls: 1, costMicros: 500 }),
];

describe("aiUsageOf", () => {
  const usage = aiUsageOf(LINES);

  it("AI 사용량(AC-P11): 목적별 비용의 합이 전체 합과 같고 확인 호출은 합과 호출 수에 없이 따로 한 줄이다", () => {
    const work = usage.byPurpose.filter((p) => p.purpose !== "probe");
    const sum = (pick: (p: (typeof work)[number]) => number) =>
      work.reduce((n, p) => n + pick(p), 0);
    expect(usage.costMicros).toBe(14_500);
    expect(sum((p) => p.costMicros)).toBe(usage.costMicros);
    expect(sum((p) => p.calls)).toBe(usage.calls);
    expect(usage.calls).toBe(9);
    expect(usage.byPurpose.at(-1)).toEqual({
      purpose: "probe",
      models: ["claude-haiku-5-5"],
      calls: 5,
      sentTokens: 40,
      receivedTokens: 0,
      costMicros: 7,
    });
  });

  it("AI 사용량(AC-P11): 목적 줄은 비용이 큰 순이고 보낸 토큰에 캐시 토큰까지 더한다", () => {
    expect(usage.byPurpose.map((p) => p.purpose)).toEqual([
      "writing_feedback",
      "talk_turn",
      "thinkout",
      "probe",
    ]);
    expect(usage.byPurpose[1]).toMatchObject({
      models: ["claude-sonnet-5-5"],
      calls: 7,
      sentTokens: 1000,
      receivedTokens: 50,
      costMicros: 5000,
    });
  });

  it("AI 사용량(AC-P11): 수업마다 비용은 큰 순이고 세션이 없는 호출은 한 줄로 묶인다", () => {
    expect(usage.bySession).toEqual([
      { sessionId: "s2", calls: 2, costMicros: 10_000 },
      { sessionId: "s1", calls: 6, costMicros: 4000 },
      { sessionId: null, calls: 1, costMicros: 500 },
    ]);
  });

  it("AI 사용량(AC-P11): 날마다 비용의 합이 전체 합과 같다", () => {
    expect(usage.byDay).toEqual([
      { learningDay: "2026-12-10", calls: 7, costMicros: 4500 },
      { learningDay: "2026-12-11", calls: 2, costMicros: 10_000 },
    ]);
  });

  it("AI 사용량(AC-P11): 응답 시간은 답을 받은 호출의 평균과 가장 느린 값이고 첫 문장까지의 시간은 따로다", () => {
    expect(usage.latency).toEqual({
      averageMs: 3000,
      slowestMs: 7000,
      firstSentenceAverageMs: 1000,
      firstSentenceSlowestMs: 1500,
    });
  });

  it("AI 사용량(AC-P11): 실패는 까닭마다의 수, 캐시 비율은 읽은 몫, 단가 없는 호출은 그 수다", () => {
    expect(usage.failures).toEqual({
      validation_failed: 1,
      timeout: 2,
      safety_cap: 3,
    });
    expect(usage.cacheRatio).toBeCloseTo(800 / 2000);
    expect(usage.unpriced).toBe(1);
  });

  it("AI 사용량(AC-P11): 기록이 없으면 셀 수 없는 값은 0 이 아니라 비어 있다", () => {
    const empty = aiUsageOf([]);
    expect(empty).toMatchObject({ calls: 0, costMicros: 0, byPurpose: [] });
    expect(empty.cacheRatio).toBeNull();
    expect(empty.latency).toEqual({
      averageMs: null,
      slowestMs: null,
      firstSentenceAverageMs: null,
      firstSentenceSlowestMs: null,
    });
  });

  it("AI 사용량(AC-R13): 비용을 모르는 호출은 따로 세고, 없으면 그 칸이 없다", () => {
    expect("costUnknown" in usage).toBe(false);
    const some = aiUsageOf([
      ...LINES,
      line({
        purpose: "reading_tutor",
        sessionId: "s9",
        learningDay: "2026-12-12",
        status: "timeout",
        model: null,
        calls: 2,
        costUnknown: 2,
      }),
    ]);
    expect(some).toMatchObject({
      calls: 11,
      costMicros: 14_500,
      costUnknown: 2,
    });
    const own = { calls: 2, costMicros: 0, costUnknown: 2 };
    expect(some.byPurpose).toContainEqual(
      expect.objectContaining({ purpose: "reading_tutor", ...own }),
    );
    expect(some.bySession).toContainEqual({ sessionId: "s9", ...own });
    expect(some.byDay).toContainEqual({ learningDay: "2026-12-12", ...own });
    // 다른 묶음에는 번지지 않는다
    expect(some.bySession.filter((x) => "costUnknown" in x)).toHaveLength(1);
  });
});

describe("월말 예상", () => {
  const forecast = (at: string, monthMicros = 7_000_000) =>
    forecastMonthMicros({
      monthMicros,
      at: new Date(at),
      timeZone: TZ,
      minDays: MIN_DAYS,
    });

  it("AI 사용량(AC-P11): 이번 달 합 ÷ 지난 날수 × 달의 날수이고, 지난 날이 모자라면 없다", () => {
    expect(forecast("2026-12-07T03:00:00Z")).toBe(31_000_000);
    expect(forecast("2026-12-06T03:00:00Z")).toBeNull();
    // 한국 시간으로는 이미 7일
    expect(forecast("2026-12-06T15:30:00Z")).toBe(31_000_000);
    expect(forecast("2028-02-29T03:00:00Z", 29)).toBe(29);
  });
});
