import "server-only";
// 부모 화면 'AI 사용량'의 자료(부모 화면 1차 spec 설계 5 · AC-P11 · AC-8b · AC-8h, 묶음 가). ai_calls 를 (목적 · 모델 · 세션 · 학습일 · 상태)로 묶어 한 번
// 읽고 나머지는 순수 함수 aiUsageOf 가 센다. 비용과 호출은 집 전체이고, 알림 기준과 견주는 오늘 호출 수만 그 아이의 것이다.
// 하루는 학습일, 달은 호출 시각의 달력 달이다(C63 (1)). 확인 호출은 호출 수와 비용 합에 넣지 않는다(6.6). 셀 수 없는 값은 null 로 둔다.
import {
  and,
  count,
  eq,
  inArray,
  max,
  ne,
  type SQL,
  sql,
  sum,
} from "drizzle-orm";
import { z } from "zod";
import type { AiPurpose } from "@/core/ai/combo";
import { sumToMicros, usdToMicros } from "@/core/ai/cost";
import { monthKeyOf } from "@/core/ai/cost-alert";
import { type AiRestReason, aiRestingAt } from "@/core/ai/down";
import type { Area } from "@/core/seed/structure";
import { ttsCostOf, ttsCostTotal } from "@/core/tts/cost";
import { ttsPriceOf } from "@/core/tts/settings";
import { lessons } from "@/db/schema/content";
import { sessions } from "@/db/schema/learning";
import { aiCalls } from "@/db/schema/operations";
import { ttsCalls } from "@/db/schema/tts";
import type { Db } from "@/server/db";
import type { ParentContext } from "@/server/parent/context";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSetting,
  getSettings,
} from "@/server/settings";
import { readTtsSettingRows, ttsCostSummary } from "@/server/tts/store";
import { COST_UNKNOWN } from "@/server/tutor/call";
import { readAiStatus } from "./status";
import {
  type AiCallStatus,
  calledInMonth,
  DAILY_CALL_ALERT_KEY,
  dailyCallAlertSchema,
  dailyUsage,
} from "./store";

// ── 순수 셈 ──────────────────────────────────────────────────────

/** ai_calls 를 묶은 줄 하나. */
export type AiUsageLine = {
  purpose: AiPurpose;
  /** 답한 모델(답을 받지 못한 시도면 null). */
  model: string | null;
  sessionId: string | null;
  learningDay: string;
  status: AiCallStatus;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** 비용을 모르는 호출(costUnknown)에 적힌 값은 들지 않는다. */
  costMicros: number;
  /** 쓴 토큰을 끝까지 받지 못해 비용을 모르는 호출 수. */
  costUnknown?: number;
  priceMissing: number;
  latencySumMs: number;
  latencyCount: number;
  latencyMaxMs: number | null;
  firstSumMs: number;
  firstCount: number;
  firstMaxMs: number | null;
};

type SumPart = {
  calls: number;
  costMicros: number;
  /** calls 가운데 비용을 모르는 호출 수. 하나도 없으면 칸이 없다. costMicros 는 나머지 호출의 합이다. */
  costUnknown?: number;
};

export type PurposeUsage = SumPart & {
  purpose: AiPurpose;
  models: string[];
  /** 보낸 토큰(캐시에서 읽은 것과 쓴 것까지). */
  sentTokens: number;
  receivedTokens: number;
};

/** 실패로 세는 상태(성공 밖 모두). */
export type AiFailureStatus = Exclude<AiCallStatus, "success">;

export type AiUsageSums = SumPart & {
  /** 단가표에 없는 모델로 센 호출 수. */
  unpriced: number;
  /** 비용이 큰 순. 확인 호출(probe)은 있으면 끝에 따로 한 줄이고 합에 들지 않는다. */
  byPurpose: PurposeUsage[];
  /** 비용이 큰 순. sessionId 가 null 인 줄은 수업 밖의 호출이다. */
  bySession: (SumPart & { sessionId: string | null })[];
  byDay: (SumPart & { learningDay: string })[];
  latency: {
    averageMs: number | null;
    slowestMs: number | null;
    firstSentenceAverageMs: number | null;
    firstSentenceSlowestMs: number | null;
  };
  failures: Partial<Record<AiFailureStatus, number>>;
  /** 캐시에서 읽은 토큰 ÷ 보낸 토큰. 보낸 토큰이 없으면 null. */
  cacheRatio: number | null;
};

/** 답을 받은 호출의 상태(그 밖은 끊기거나 보내지 않아 응답 시간이 아니다). */
const ANSWERED: ReadonlySet<AiCallStatus> = new Set([
  "success",
  "refusal",
  "validation_failed",
]);

function groupBy<K, T>(items: readonly T[], keyOf: (item: T) => K) {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups];
}

const total = <T>(items: readonly T[], pick: (item: T) => number) =>
  items.reduce((n, item) => n + pick(item), 0);

const average = (sumMs: number, n: number) =>
  n === 0 ? null : Math.round(sumMs / n);

function slowest(values: readonly (number | null)[]): number | null {
  const known = values.filter((v) => v !== null);
  return known.length === 0 ? null : Math.max(...known);
}

const sentOf = (l: AiUsageLine) =>
  l.inputTokens + l.cacheReadTokens + l.cacheWriteTokens;
/** 하루 상한이 있던 때 막은 호출(safety_cap)은 부른 것이 아니다(dailyUsage 와 같은 셈). */
const callsOf = (lines: readonly AiUsageLine[]) =>
  total(lines, (l) => (l.status === "safety_cap" ? 0 : l.calls));
function partOf(lines: readonly AiUsageLine[]): SumPart {
  const costUnknown = total(lines, (l) => l.costUnknown ?? 0);
  return {
    calls: callsOf(lines),
    costMicros: total(lines, (l) => l.costMicros),
    ...(costUnknown > 0 ? { costUnknown } : {}),
  };
}
const byCost = (a: SumPart, b: SumPart) =>
  b.costMicros - a.costMicros || b.calls - a.calls;

/** 묶은 줄에서 한 기간의 사용량을 센다. */
export function aiUsageOf(lines: readonly AiUsageLine[]): AiUsageSums {
  const work = lines.filter((l) => l.purpose !== "probe");
  const probes = lines.filter((l) => l.purpose === "probe");
  const purposesOf = (some: readonly AiUsageLine[]): PurposeUsage[] =>
    groupBy(some, (l) => l.purpose)
      .map(([purpose, own]) => ({
        purpose,
        models: [
          ...new Set(own.flatMap((l) => (l.model === null ? [] : [l.model]))),
        ].sort(),
        ...partOf(own),
        sentTokens: total(own, sentOf),
        receivedTokens: total(own, (l) => l.outputTokens),
      }))
      .filter((p) => p.calls > 0)
      .sort(byCost);
  const answered = work.filter((l) => ANSWERED.has(l.status));
  const sent = total(work, sentOf);
  const failures: AiUsageSums["failures"] = {};
  for (const { status, calls } of work)
    if (status !== "success")
      failures[status] = (failures[status] ?? 0) + calls;
  return {
    ...partOf(work),
    unpriced: total(work, (l) => l.priceMissing),
    byPurpose: [...purposesOf(work), ...purposesOf(probes)],
    bySession: groupBy(work, (l) => l.sessionId)
      .map(([sessionId, own]) => ({ sessionId, ...partOf(own) }))
      .filter((s) => s.calls > 0)
      .sort(byCost),
    byDay: groupBy(work, (l) => l.learningDay)
      .map(([learningDay, own]) => ({ learningDay, ...partOf(own) }))
      .filter((d) => d.calls > 0)
      .sort((a, b) => a.learningDay.localeCompare(b.learningDay)),
    latency: {
      averageMs: average(
        total(answered, (l) => l.latencySumMs),
        total(answered, (l) => l.latencyCount),
      ),
      slowestMs: slowest(answered.map((l) => l.latencyMaxMs)),
      firstSentenceAverageMs: average(
        total(work, (l) => l.firstSumMs),
        total(work, (l) => l.firstCount),
      ),
      firstSentenceSlowestMs: slowest(work.map((l) => l.firstMaxMs)),
    },
    failures,
    cacheRatio:
      sent === 0 ? null : total(work, (l) => l.cacheReadTokens) / sent,
  };
}

/** 월말 예상 = 이번 달 합 ÷ 지난 날수(오늘 포함) × 달의 날수. 지난 날수가 minDays 보다 적으면 null. */
export function forecastMonthMicros({
  monthMicros,
  at,
  timeZone,
  minDays,
}: {
  monthMicros: number;
  at: Date;
  timeZone: string;
  minDays: number;
}): number | null {
  const elapsed = Number(
    new Intl.DateTimeFormat("en-US", { timeZone, day: "numeric" }).format(at),
  );
  if (elapsed < minDays) return null;
  const [year = 0, month = 0] = monthKeyOf(at, timeZone).split("-").map(Number);
  // 다음 달 0일 = 이 달의 끝날
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Math.round((monthMicros / elapsed) * days);
}

// ── 읽기 ─────────────────────────────────────────────────────────

export type AiUsageRange = "day" | "month";

export type VoiceUsage = {
  chars: number;
  costMicros: number;
  failures: number;
  /** 단가 설정이 없어 비용을 세지 못한 목소리 계열. */
  unpricedFamilies: readonly string[];
};

export type SessionLesson = {
  area: Area;
  level: number | null;
  title: string | null;
  startedAt: Date;
};

export type AiUsage = Omit<AiUsageSums, "bySession" | "byDay"> & {
  voice: VoiceUsage;
  bySession: (AiUsageSums["bySession"][number] & {
    lesson: SessionLesson | null;
  })[];
  /** 날마다(학습일). costMicros 는 Claude, voiceMicros 는 선생님 목소리. */
  byDay: (AiUsageSums["byDay"][number] & { voiceMicros: number })[];
};

const sumNumber = (column: Parameters<typeof sum>[0]) =>
  sql<number>`coalesce(${sum(column)}, 0)`.mapWith(Number);

const isCostUnknown: SQL = sql`coalesce(${aiCalls.errorCode}, '') like ${`%:${COST_UNKNOWN}`}`;

async function readLines(
  db: Db,
  within: ReturnType<typeof eq>,
): Promise<AiUsageLine[]> {
  const rows = await db
    .select({
      purpose: aiCalls.purpose,
      model: aiCalls.answeredModel,
      sessionId: aiCalls.sessionId,
      learningDay: aiCalls.learningDay,
      status: aiCalls.status,
      calls: count(),
      inputTokens: sumNumber(aiCalls.inputTokens),
      outputTokens: sumNumber(aiCalls.outputTokens),
      cacheWriteTokens: sumNumber(aiCalls.cacheWriteTokens),
      cacheReadTokens: sumNumber(aiCalls.cacheReadTokens),
      cost: sql<
        string | null
      >`(sum(${aiCalls.costUsd}) filter (where not (${isCostUnknown})))::text`,
      costUnknown:
        sql<number>`count(*) filter (where ${isCostUnknown})`.mapWith(Number),
      priceMissing:
        sql<number>`count(*) filter (where ${aiCalls.priceMissing})`.mapWith(
          Number,
        ),
      latencySumMs: sumNumber(aiCalls.latencyMs),
      latencyCount: count(aiCalls.latencyMs),
      latencyMaxMs: max(aiCalls.latencyMs),
      firstSumMs: sumNumber(aiCalls.firstSentenceMs),
      firstCount: count(aiCalls.firstSentenceMs),
      firstMaxMs: max(aiCalls.firstSentenceMs),
    })
    .from(aiCalls)
    .where(within)
    .groupBy(
      aiCalls.purpose,
      aiCalls.answeredModel,
      aiCalls.sessionId,
      aiCalls.learningDay,
      aiCalls.status,
    );
  return rows.map(({ cost, ...row }) => ({
    ...row,
    costMicros: sumToMicros(cost),
  }));
}

/** 목소리 합성의 날마다 비용과 실패 수. 무료분은 그달 앞의 날이 먼저 쓴 것으로 센다(ttsCostSummary 와 같은 셈). */
async function readVoiceDays(
  db: Db,
  { month, timeZone }: { month: string; timeZone: string },
): Promise<{ learningDay: string; micros: number; failures: number }[]> {
  const read = await readTtsSettingRows(db);
  const rows = await db
    .select({
      family: ttsCalls.family,
      learningDay: ttsCalls.learningDay,
      chars:
        sql<number>`coalesce(sum(${ttsCalls.chars}) filter (where ${ttsCalls.result} = 'ok'), 0)`.mapWith(
          Number,
        ),
      failures:
        sql<number>`count(*) filter (where ${ttsCalls.result} in ('timeout', 'error', 'limit'))`.mapWith(
          Number,
        ),
    })
    .from(ttsCalls)
    .where(
      and(
        ne(ttsCalls.use, "probe"),
        sql`to_char(${ttsCalls.calledAt} at time zone ${timeZone}, 'YYYY-MM') = ${month}`,
      ),
    )
    .groupBy(ttsCalls.family, ttsCalls.learningDay);
  return groupBy(rows, (r) => r.learningDay).map(([learningDay, own]) => ({
    learningDay,
    failures: total(own, (r) => r.failures),
    micros: ttsCostTotal(
      own.map(({ family, chars }) => ({
        family,
        cost: ttsCostOf({
          charsBefore: total(
            rows.filter(
              (r) => r.family === family && r.learningDay < learningDay,
            ),
            (r) => r.chars,
          ),
          chars,
          price: ttsPriceOf(read, family),
        }),
      })),
    ).micros,
  }));
}

async function readLessons(
  db: Db,
  sessionIds: readonly string[],
): Promise<Map<string, SessionLesson>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: sessions.id,
      area: sessions.area,
      level: sessions.level,
      title: lessons.listTitle,
      startedAt: sessions.startedAt,
    })
    .from(sessions)
    .leftJoin(lessons, eq(sessions.lessonId, lessons.id))
    .where(inArray(sessions.id, [...sessionIds]));
  return new Map(rows.map(({ id, ...lesson }) => [id, lesson]));
}

/** 이번 달(달력 달) 또는 오늘(학습일)의 집 전체 AI 사용량. */
export async function readAiUsage(
  { db, now, today }: ParentContext,
  range: AiUsageRange,
): Promise<AiUsage> {
  const timeZone = await getSetting("app.timezone", appTimezoneSchema, { db });
  const month = monthKeyOf(now, timeZone);
  const [lines, voiceCost, voiceDays] = await Promise.all([
    readLines(
      db,
      range === "day"
        ? eq(aiCalls.learningDay, today)
        : calledInMonth(month, timeZone),
    ),
    ttsCostSummary(db, { at: now }),
    readVoiceDays(db, { month, timeZone }),
  ]);
  const usage = aiUsageOf(lines);
  const days =
    range === "day"
      ? voiceDays.filter((d) => d.learningDay === today)
      : voiceDays;
  const part = range === "day" ? voiceCost.day : voiceCost.monthTotal;
  const lessonOf = await readLessons(
    db,
    usage.bySession.flatMap((s) => (s.sessionId === null ? [] : [s.sessionId])),
  );
  const allDays = new Set(
    [...usage.byDay, ...days.filter((d) => d.micros > 0)].map(
      (d) => d.learningDay,
    ),
  );
  return {
    ...usage,
    voice: {
      chars: part.chars,
      costMicros: part.micros,
      failures: total(days, (d) => d.failures),
      unpricedFamilies: part.noPriceFamilies,
    },
    bySession: usage.bySession.map((s) => ({
      ...s,
      lesson: s.sessionId === null ? null : (lessonOf.get(s.sessionId) ?? null),
    })),
    byDay: [...allDays].sort().map((learningDay) => {
      const own = usage.byDay.find((d) => d.learningDay === learningDay);
      return {
        learningDay,
        calls: own?.calls ?? 0,
        costMicros: own?.costMicros ?? 0,
        ...(own?.costUnknown ? { costUnknown: own.costUnknown } : {}),
        voiceMicros:
          days.find((d) => d.learningDay === learningDay)?.micros ?? 0,
      };
    }),
  };
}

// ── 부모 화면 조각 ───────────────────────────────────────────────

/** 'AI 쉬는 중' 안내에 쓰는 값(까닭 · 풀리는 시각 · 다음 확인 시각 · 확인 간격). 하루 상한(daily_cap)으로는 쉬지 않는다(C343). */
export type AiRestView = {
  reason: Exclude<AiRestReason, "daily_cap">;
  resumesAt: Date | null;
  nextCheckAt: Date | null;
  probeIntervalMinutes: number;
};

/** 쉬는 중이면 그 안내 값, 아니면 null. */
export async function readAiRest({
  db,
  now,
}: Pick<ParentContext, "db" | "now">): Promise<AiRestView | null> {
  const status = await readAiStatus(db, now);
  const { reason } = status;
  if (!aiRestingAt(status, now) || reason === null || reason === "daily_cap")
    return null;
  return {
    reason,
    resumesAt: status.resumesAt,
    nextCheckAt: status.nextCheckAt,
    probeIntervalMinutes: await getSetting(
      "ai.probe_interval_minutes",
      z.number().positive(),
      { db },
    ),
  };
}

const panelSettings = {
  "app.timezone": appTimezoneSchema,
  "app.day_start_hour": appDayStartHourSchema,
  // 아이마다 다른 값(나머지는 집 전체 값)
  [DAILY_CALL_ALERT_KEY]: dailyCallAlertSchema,
  "ai.daily_cost_alert_usd": z.number().positive(),
  "ai.monthly_cost_alert_usd": z.number().positive(),
  "parent.forecast_min_days": z.int().min(1),
};

export type AiUsagePanelData = {
  rest: AiRestView | null;
  /** 이번 달('YYYY-MM', 앱의 시간대). */
  monthKey: string;
  month: AiUsage;
  day: AiUsage;
  forecastMicros: number | null;
  /** 이 아이의 오늘 호출 수와 알림 기준. */
  child: { callsToday: number; alertCalls: number };
  /** 집 전체 비용 알림 기준(마이크로달러). */
  alerts: { dayMicros: number; monthMicros: number };
  timeZone: string;
  dayStartHour: number;
};

/** 'AI 사용량' 조각의 자료. */
export async function readAiUsagePanel(
  ctx: ParentContext,
): Promise<AiUsagePanelData> {
  const { db, profileId, now, today } = ctx;
  const s = await getSettings(panelSettings, { db, profileId });
  const [rest, month, day, own] = await Promise.all([
    readAiRest(ctx),
    readAiUsage(ctx, "month"),
    readAiUsage(ctx, "day"),
    dailyUsage(db, { profileId, learningDay: today }),
  ]);
  return {
    rest,
    monthKey: monthKeyOf(now, s["app.timezone"]),
    month,
    day,
    forecastMicros: forecastMonthMicros({
      monthMicros: month.costMicros + month.voice.costMicros,
      at: now,
      timeZone: s["app.timezone"],
      minDays: s["parent.forecast_min_days"],
    }),
    child: {
      callsToday: own.profileCalls,
      alertCalls: s[DAILY_CALL_ALERT_KEY],
    },
    alerts: {
      dayMicros: usdToMicros(s["ai.daily_cost_alert_usd"]),
      monthMicros: usdToMicros(s["ai.monthly_cost_alert_usd"]),
    },
    timeZone: s["app.timezone"],
    dayStartHour: s["app.day_start_hour"],
  };
}
