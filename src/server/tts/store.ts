import "server-only";
// 합성 기록 · 설정 읽기 · 하루와 달의 합성 비용(읽어 주기 AI 음성 spec 설계 8 · 9, plan 정한 것 7 · 10 · 어긋남 ㄴ1 · ㄴ2, 13절 C229 (5) · C255).
// tts_calls 에는 글 없는 메타데이터만 넣는다(보낸 글 · 받은 소리 · 이름 칸이 없다, AC-28m). 설정값은 인스턴스 메모리에 짧게 두어 문장마다
// DB 를 읽지 않는다(TTS_MEMORY_TTL_MS). 시각은 부르는 쪽이 한 시계 값으로 넘긴다(SQL 안에 now() 를 쓰지 않는다).
// Claude 비용과 합친 하루 · 달 알림은 1-나의 비용 알림 묶음이 이 파일의 ttsCostSummary 를 불러 만든다(C255 (ㄴ1)).
import { and, eq, inArray, isNull, like, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { monthKeyOf } from "@/core/ai/cost-alert";
import { learningDayOf } from "@/core/learning-day";
import { BANDS } from "@/core/level-band";
import { type TtsCost, ttsCostOf, ttsCostTotal } from "@/core/tts/cost";
import type { TtsDownRules } from "@/core/tts/down";
import type { TtsRateInputs } from "@/core/tts/rate";
import {
  type TtsSettings,
  ttsPriceOf,
  ttsSettingsFrom,
} from "@/core/tts/settings";
import type { TtsRosterTeacher } from "@/core/tts/voice";
import { settings } from "@/db/schema/operations";
import { ttsCalls } from "@/db/schema/tts";
import type { Db, DbOrTx } from "@/server/db";
import { appDayStartHourSchema, appTimezoneSchema } from "@/server/settings";

/**
 * 서버가 설정값과 'AI 음성 쉬는 중' 상태를 인스턴스 메모리에 두는 시간(ms). 기술 상수다(13절 C255 (ㄴ2), spec 설계 9 '짧게'): 시드 적재 ·
 * 상태 바뀜이 다른 인스턴스에 늦어도 이만큼 뒤에 닿고, 그동안 문장마다 DB 를 읽지 않는다.
 */
export const TTS_MEMORY_TTL_MS = 10_000;

/** tts.* 밖에서 끝점 · 확인 호출이 읽는 같은 뜻의 기존 키(spec 설계 10). */
const RATE_KO_KEY = "speech.rate_ko";
const SLOW_RATE_FACTOR_KEY = "speech.slow_rate_factor";
const DOWN_AFTER_FAILURES_KEY = "ai.down_after_failures";
const DOWN_RETRY_MINUTES_KEY = "ai.down_retry_minutes";
const PROBE_INTERVAL_KEY = "ai.probe_interval_minutes";
const TIMEZONE_KEY = "app.timezone";
const DAY_START_HOUR_KEY = "app.day_start_hour";
const bandRateKey = (band: string) => `speech.rate.${band}`;
const OTHER_KEYS = [
  ...BANDS.map(bandRateKey),
  RATE_KO_KEY,
  SLOW_RATE_FACTOR_KEY,
  DOWN_AFTER_FAILURES_KEY,
  DOWN_RETRY_MINUTES_KEY,
  PROBE_INTERVAL_KEY,
  TIMEZONE_KEY,
  DAY_START_HOUR_KEY,
];
/** tts 키 전부(계열을 바꾼 적재의 계열 키 셋까지 한 번에 읽는다, plan 접점 가 · ttsFamilySettingKeys). */
const TTS_KEY_PATTERN = "tts.%";

export type SettingRead = (key: string) => unknown;

/** 집 전체 설정 행(profile_id 가 빈 행)에서 tts 키 전부와 OTHER_KEYS 를 읽어 키 → 값 읽기 함수로. */
export async function readTtsSettingRows(db: DbOrTx): Promise<SettingRead> {
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(
      and(
        isNull(settings.profileId),
        or(
          like(settings.key, TTS_KEY_PATTERN),
          inArray(settings.key, OTHER_KEYS),
        ),
      ),
    );
  const values = new Map(rows.map((row) => [row.key, row.value as unknown]));
  return (key) => values.get(key);
}

function readKey<T>(read: SettingRead, key: string, schema: z.ZodType<T>): T {
  const parsed = schema.safeParse(read(key));
  if (!parsed.success)
    throw new Error(`음성 설정 '${key}' 가 없거나 꼴이 틀렸다`);
  return parsed.data;
}

/** 끝점 · 확인 호출의 설정 묶음. */
export type TtsServerConfig = Readonly<{
  settings: TtsSettings;
  rateInputs: TtsRateInputs;
  downRules: TtsDownRules;
  roster: readonly TtsRosterTeacher[];
}>;

/** 설정 읽기 함수와 명단으로 설정 묶음을 만든다. 키가 하나라도 없거나 꼴이 틀리면 던진다(조용한 기본값 없음, AC-28n). */
export function ttsServerConfigOf(
  read: SettingRead,
  roster: readonly TtsRosterTeacher[],
): TtsServerConfig {
  const tts = ttsSettingsFrom(read);
  const positive = z.number().positive();
  return {
    settings: tts,
    rateInputs: {
      bandRates: BANDS.map((band) =>
        readKey(read, bandRateKey(band), positive),
      ),
      rateKo: readKey(read, RATE_KO_KEY, positive),
      slowRateFactor: readKey(read, SLOW_RATE_FACTOR_KEY, positive),
      rateFactor: tts.rateFactor,
      rateFactorKo: tts.rateFactorKo,
    },
    downRules: {
      downAfterFailures: readKey(
        read,
        DOWN_AFTER_FAILURES_KEY,
        z.int().positive(),
      ),
      failureGapMs: tts.downFailureGapMs,
      retryMinutes: readKey(
        read,
        DOWN_RETRY_MINUTES_KEY,
        z.array(positive).min(1),
      ),
      probeIntervalMinutes: readKey(read, PROBE_INTERVAL_KEY, positive),
      safetyDailyChars: tts.safetyDailyChars,
      timeZone: readKey(read, TIMEZONE_KEY, appTimezoneSchema),
      dayStartHour: readKey(read, DAY_START_HOUR_KEY, appDayStartHourSchema),
    },
    roster,
  };
}

type ConfigCache = { config: TtsServerConfig; readAtMs: number };
const configCache = new WeakMap<object, ConfigCache>();

/** 설정 묶음(인스턴스 메모리에 TTS_MEMORY_TTL_MS 동안). 연결마다 따로 둔다(시험 DB 가 바뀌어도 섞이지 않게). */
export async function cachedTtsConfig(
  db: Db,
  {
    nowMs,
    roster,
  }: { nowMs: number; roster: () => readonly TtsRosterTeacher[] },
): Promise<TtsServerConfig> {
  const cached = configCache.get(db);
  if (cached && nowMs - cached.readAtMs < TTS_MEMORY_TTL_MS)
    return cached.config;
  const config = ttsServerConfigOf(await readTtsSettingRows(db), roster());
  configCache.set(db, { config, readAtMs: nowMs });
  return config;
}

/** 시험이 인스턴스 메모리를 비울 때 쓴다. */
export function resetTtsConfigCache(db: Db): void {
  configCache.delete(db);
}

export type TtsCallInsert = typeof ttsCalls.$inferInsert;

/** 합성 기록 한 행(Google 을 부른 호출 · 부르지 않고 '쉬는 중'으로 답한 요청 · 확인 호출). 글 칸은 표에 없다. */
export async function insertTtsCall(
  db: DbOrTx,
  row: TtsCallInsert,
): Promise<void> {
  await db.insert(ttsCalls).values(row);
}

/** 하루 · 달 셈에 드는 행: 확인 호출이 아니고 Google 이 소리를 돌려준 행(청구되는 글자, 안전 상한과 비용이 같은 수를 본다). */
const billedRow = and(ne(ttsCalls.use, "probe"), eq(ttsCalls.result, "ok"));

/** 그 학습일의 합성 글자 수(확인 호출 제외 — 안전 상한 셈, spec 설계 5 · 8). */
export async function ttsDayChars(
  db: DbOrTx,
  learningDay: string,
): Promise<number> {
  const [row] = await db
    .select({
      chars: sql<number>`coalesce(sum(${ttsCalls.chars}), 0)::int8`.mapWith(
        Number,
      ),
    })
    .from(ttsCalls)
    .where(and(eq(ttsCalls.learningDay, learningDay), billedRow));
  return row?.chars ?? 0;
}

/** 한 기간의 합성 비용(계열을 더한 값). */
export type TtsCostPart = Readonly<{
  chars: number;
  micros: number;
  noPriceFamilies: readonly string[];
}>;

export type TtsCostSummary = Readonly<{
  learningDay: string;
  /** 'YYYY-MM'(app.timezone 달력 달). */
  month: string;
  day: TtsCostPart;
  monthTotal: TtsCostPart;
}>;

/**
 * 그 순간의 학습일과 달력 달의 합성 비용(spec 설계 8 '비용의 셈', C255 (ㄴ1)). 계열마다 그달 글자 수에서 무료분을 뺀 글자 × 100만 자 값이고,
 * 하루 비용은 그날 쓴 글자 가운데 무료분을 넘은 몫이다(그달 그날 앞의 학습일 글자를 무료분에 먼저 셈한다). 값 행이 없는 계열은 '단가 없음'
 * 으로 이름만 돌려준다. 달은 호출 시각의 달력 달이라 하루 몫도 그달의 행만 본다.
 */
export async function ttsCostSummary(
  db: DbOrTx,
  { at }: { at: Date },
): Promise<TtsCostSummary> {
  const read = await readTtsSettingRows(db);
  const timeZone = readKey(read, TIMEZONE_KEY, appTimezoneSchema);
  const dayStartHour = readKey(read, DAY_START_HOUR_KEY, appDayStartHourSchema);
  const learningDay = learningDayOf(at, timeZone, dayStartHour);
  const month = monthKeyOf(at, timeZone);
  const rows = await db
    .select({
      family: ttsCalls.family,
      learningDay: ttsCalls.learningDay,
      chars: sql<number>`sum(${ttsCalls.chars})::int8`.mapWith(Number),
    })
    .from(ttsCalls)
    .where(
      and(
        billedRow,
        sql`to_char(${ttsCalls.calledAt} at time zone ${timeZone}, 'YYYY-MM') = ${month}`,
      ),
    )
    .groupBy(ttsCalls.family, ttsCalls.learningDay);
  const families = [...new Set(rows.map((row) => row.family))].sort();
  const dayParts: { family: string; cost: TtsCost }[] = [];
  const monthParts: { family: string; cost: TtsCost }[] = [];
  let dayChars = 0;
  let monthChars = 0;
  for (const family of families) {
    const mine = rows.filter((row) => row.family === family);
    const sum = (pick: (day: string) => boolean) =>
      mine
        .filter((row) => pick(row.learningDay))
        .reduce((n, row) => n + row.chars, 0);
    const today = sum((day) => day === learningDay);
    const before = sum((day) => day < learningDay);
    const total = sum(() => true);
    const price = ttsPriceOf(read, family);
    dayParts.push({
      family,
      cost: ttsCostOf({ charsBefore: before, chars: today, price }),
    });
    monthParts.push({
      family,
      cost: ttsCostOf({ charsBefore: 0, chars: total, price }),
    });
    dayChars += today;
    monthChars += total;
  }
  const dayTotal = ttsCostTotal(dayParts);
  const monthCost = ttsCostTotal(monthParts);
  return {
    learningDay,
    month,
    day: { chars: dayChars, ...dayTotal },
    monthTotal: { chars: monthChars, ...monthCost },
  };
}
