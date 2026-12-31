import "server-only";
// 합성 기록 · 설정 읽기 · 하루와 달의 합성 비용(읽어 주기 AI 음성 spec 설계 8 · 9, plan 정한 것 7 · 10 · 어긋남 ㄴ1 · ㄴ2, 13절 C229 (5) · C255).
// tts_calls 에는 글 없는 메타데이터만 넣는다(보낸 글 · 받은 소리 · 이름 칸이 없다, AC-28m). 설정값은 인스턴스 메모리에 짧게 두어 문장마다
// DB 를 읽지 않는다(TTS_MEMORY_TTL_MS). 시각은 부르는 쪽이 한 시계 값으로 넘긴다(SQL 안에 now() 를 쓰지 않는다).
// Claude 비용과 합친 하루 · 달 알림은 ai/cost-watch.ts 가 이 파일의 readVoiceMonth 를 불러 만든다(C255 (ㄴ1)).
// 비용은 집마다 더하고, 무료 글자는 모든 집이 나눠 쓴다(13절 C366).
import { and, inArray, isNull, like, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { monthKeyOf } from "@/core/ai/cost-alert";
import { learningDayOf } from "@/core/learning-day";
import { BANDS } from "@/core/level-band";
import { speedFactorsOf } from "@/core/tts/choice";
import {
  ttsCostOf,
  ttsCostTotal,
  ttsSharedBillableChars,
} from "@/core/tts/cost";
import type { TtsDownRules } from "@/core/tts/down";
import type { TtsRateInputs } from "@/core/tts/rate";
import {
  type TtsPrice,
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
      speedFactors: speedFactorsOf(tts.speedFactors),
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

/** 합성 기록 한 행. 가족이 비어도 넣어지는 표라 어느 집의 것인지 형으로 꼭 받는다(13절 C366). 표의 family 칸은 목소리 계열이다. */
export type TtsCallInsert = Omit<typeof ttsCalls.$inferInsert, "familyId"> & {
  familyId: string;
};

/** 합성 기록 한 행(Google 을 부른 호출 · 부르지 않고 '쉬는 중'으로 답한 요청 · 확인 호출). 글 칸은 표에 없다. */
export async function insertTtsCall(
  db: DbOrTx,
  { familyId, ...call }: TtsCallInsert,
): Promise<void> {
  await db.insert(ttsCalls).values({ ...call, familyId });
}

/** 한 달의 합성을 (집 · 목소리 계열 · 학습일)로 묶은 줄. 확인 호출은 들지 않는다. */
export type VoiceLine = Readonly<{
  /** 지운 집이면 null. */
  familyId: string | null;
  voiceFamily: string;
  learningDay: string;
  /** Google 이 소리를 돌려준(청구되는) 글자 수. */
  chars: number;
  /** 그 가운데 모든 집이 나눠 쓰는 무료분을 넘은 이 집의 몫(ttsSharedBillableChars). */
  billableChars: number;
  failures: number;
  /** 단가 설정이 없는 계열이면 null. */
  price: TtsPrice | null;
}>;
export type VoiceMonth = Readonly<{
  learningDay: string;
  /** 'YYYY-MM'(app.timezone 달력 달). 달은 호출 시각으로 센다. */
  month: string;
  /** 모든 집의 줄. */
  lines: readonly VoiceLine[];
}>;

/** 그 순간이 든 달력 달의 합성 기록을 모든 집에서 한 번에 읽는다(spec 설계 8 '비용의 셈', C255 (ㄴ1)). */
export async function readVoiceMonth(
  db: DbOrTx,
  { at }: { at: Date },
): Promise<VoiceMonth> {
  const read = await readTtsSettingRows(db);
  const timeZone = readKey(read, TIMEZONE_KEY, appTimezoneSchema);
  const dayStartHour = readKey(read, DAY_START_HOUR_KEY, appDayStartHourSchema);
  const month = monthKeyOf(at, timeZone);
  const rows = await db
    .select({
      familyId: ttsCalls.familyId,
      voiceFamily: ttsCalls.family,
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
    .groupBy(ttsCalls.familyId, ttsCalls.family, ttsCalls.learningDay)
    // 나누고 남은 글자가 갈 집이 읽을 때마다 바뀌지 않게 한다
    .orderBy(ttsCalls.familyId, ttsCalls.family, ttsCalls.learningDay);
  return {
    learningDay: learningDayOf(at, timeZone, dayStartHour),
    month,
    lines: [...new Set(rows.map((row) => row.voiceFamily))]
      .sort()
      .flatMap((voiceFamily) => {
        const price = ttsPriceOf(read, voiceFamily);
        return ttsSharedBillableChars(
          rows.filter((row) => row.voiceFamily === voiceFamily),
          price?.freeCharsPerMonth ?? 0,
        ).map((line) => ({ ...line, price }));
      }),
  };
}

/** 한 기간의 합성 비용(계열을 더한 값). */
export type TtsCostPart = Readonly<{
  chars: number;
  micros: number;
  noPriceFamilies: readonly string[];
}>;

/** 한 집의 줄에서 고른 학습일의 비용. 값 행이 없는 계열은 그날 쓰지 않았어도 이름을 돌려준다. */
export function voiceCostOf(
  lines: readonly VoiceLine[],
  onDay: (learningDay: string) => boolean = () => true,
): TtsCostPart {
  const picked = lines.filter((line) => onDay(line.learningDay));
  const families = [
    ...new Set(
      lines.filter((line) => line.chars > 0).map((line) => line.voiceFamily),
    ),
  ];
  return {
    chars: picked.reduce((n, line) => n + line.chars, 0),
    ...ttsCostTotal(
      families.map((family) => ({
        family,
        cost: ttsCostOf({
          billableChars: picked
            .filter((line) => line.voiceFamily === family)
            .reduce((n, line) => n + line.billableChars, 0),
          price:
            lines.find((line) => line.voiceFamily === family)?.price ?? null,
        }),
      })),
    ),
  };
}

export type FamilyVoiceCost = Readonly<{
  familyId: string | null;
  day: TtsCostPart;
  monthTotal: TtsCostPart;
}>;

/** 집마다의 그 학습일과 그달의 합성 비용. 지운 집들은 familyId 가 null 인 한 줄이다. */
export function voiceCostsByFamily({
  learningDay,
  lines,
}: VoiceMonth): FamilyVoiceCost[] {
  return [...new Set(lines.map((line) => line.familyId))].map((familyId) => {
    const own = lines.filter((line) => line.familyId === familyId);
    return {
      familyId,
      day: voiceCostOf(own, (day) => day === learningDay),
      monthTotal: voiceCostOf(own),
    };
  });
}
