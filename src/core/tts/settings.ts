// AI 음성 설정(읽어 주기 AI 음성 spec 설계 10 · plan 정한 것 7 · 접점 가). 회화 세션 쪽 · 합성 끝점 · 첫 실행 자료(tts.mode 하나)만 읽는다.
// 모든 영역이 읽는 음성 설정 목록(SPEECH_SETTING_KEYS)에는 넣지 않는다(회화 밖 화면이 새 키 때문에 던질 일을 만들지 않는다).
// 키가 하나라도 없거나 꼴이 틀리면 던진다(조용한 기본값 없음, AC-28n). DB · 브라우저 없는 순수 모듈.
import { z } from "zod";
import { type SpeedFactors, speedFactorOf, type VoiceSpeed } from "./choice";
import { spedFactorsOf } from "./rate";

/** tts.mode 의 값: off(끔 — 되돌림 스위치) · non_ios(iOS · iPadOS WebKit 밖 기기만) · all(모든 기기, 켜는 판 2). */
export const TTS_MODES = ["off", "non_ios", "all"] as const;
export type TtsMode = (typeof TTS_MODES)[number];

/** tts.audio_encoding 의 값(받는 소리 형식). */
export const TTS_ENCODINGS = ["mp3", "wav", "ogg_opus"] as const;
export type TtsEncoding = (typeof TTS_ENCODINGS)[number];

/** tts.ios_fallback_scope 의 값: iOS · iPadOS WebKit 기기의 대신 음성 단위(수업 · 문장). iOS 밖 기기는 늘 문장 단위다. */
export const TTS_IOS_FALLBACK_SCOPES = ["lesson", "sentence"] as const;
export type TtsIosFallbackScope = (typeof TTS_IOS_FALLBACK_SCOPES)[number];

/** 소리 형식마다 Google 의 audioEncoding 이름과 응답의 Content-Type(Google 규약 값 · HTTP 형 이름). */
export const TTS_ENCODING_INFO: Readonly<
  Record<TtsEncoding, { google: string; contentType: string }>
> = {
  mp3: { google: "MP3", contentType: "audio/mpeg" },
  wav: { google: "LINEAR16", contentType: "audio/wav" },
  ogg_opus: { google: "OGG_OPUS", contentType: "audio/ogg" },
};

/** tts.mode(첫 실행 자료는 이 키 하나만 읽는다). */
export const TTS_MODE_KEY = "tts.mode";
const VOICE_FAMILY_KEY = "tts.voice_family";
const AUDIO_ENCODING_KEY = "tts.audio_encoding";
const REGION_KEY = "tts.region";
const RATE_FACTOR_KEY = "tts.rate_factor";
const RATE_FACTOR_KO_KEY = "tts.rate_factor_ko";
/** 말 빠르기 '느리게' · '빠르게'의 배수(13절 C362). */
export const SPEED_FACTOR_KEYS = {
  slow: "tts.speed_factor.slow",
  fast: "tts.speed_factor.fast",
} as const;
const FETCH_TIMEOUT_KEY = "tts.fetch_timeout_ms";
const TIMEOUT_KEY = "tts.timeout_ms";
const TIMEOUT_PER_CHAR_KEY = "tts.timeout_ms_per_char";
const START_TIMEOUT_KEY = "tts.start_timeout_ms";
const PREFETCH_LINES_KEY = "tts.prefetch_lines";
const PREFETCH_CONCURRENCY_KEY = "tts.prefetch_concurrency";
const IOS_FALLBACK_SCOPE_KEY = "tts.ios_fallback_scope";
const FALLBACK_STREAK_MAX_KEY = "tts.fallback_streak_max";
const DOWN_FAILURE_GAP_KEY = "tts.down_failure_gap_seconds";
/** iPad Google 음성(13절 C260 · C263, plan '설정 키 셋'): 아무것도 듣지 못한 진짜가 이어진 수 — 이만큼이면 deaf 로 돌려준다. */
const IOS_DEAF_AFTER_KEY = "tts.ios_deaf_after";
/** 같은 셈이 이만큼이면 그 수업을 기기 음성으로 바꾼다(deafAfter 보다 커야 한다). */
const IOS_SWITCH_AFTER_KEY = "tts.ios_switch_after";
/** 층이 진짜의 audiostart 를 기다려 '듣고 있어요'를 미루는 상한(ms). */
const IOS_OPEN_WAIT_MS_KEY = "tts.ios_open_wait_ms";
/** 회화를 끝까지 AI 음성으로(13절 C363): 참이면 기기 음성은 resting 때만. 거짓이면 그 전 동작이다. */
const KEEP_AI_KEY = "tts.keep_ai";
/** keep 에서 한 문장의 소리를 기다리는 상한(fetch_timeout_ms 이상). */
const KEEP_WAIT_KEY = "tts.keep_wait_ms";
/** keep 에서 다시 청하기 전의 쉼 목록(길이가 곧 다시 청하는 횟수). */
const KEEP_RETRY_WAITS_KEY = "tts.keep_retry_waits_ms";

/**
 * 말하기 · 쓰기 세션도 AI 음성으로 읽는 첫 단계(13절 C378 (2)). 13 이면 끈다. 행이 없으면 걸지 않으므로 아래 필수 목록에 넣지 않는다(시드를
 * 적재하기 전에 새 코드가 먼저 올라가도 회화가 던지지 않게).
 */
export const TTS_SESSION_FROM_LEVEL_KEY = "tts.session_from_level";

/** 계열마다 있는 키 셋(글 자료 목소리 · 100만 자 값 · 매달 무료 글자 수). 계열 키를 붙여 쓴다. */
const materialVoiceKey = (family: string) => `tts.material_voice.${family}`;
const priceKey = (family: string) =>
  `tts.price_usd_per_million_chars.${family}`;
const freeCharsKey = (family: string) => `tts.free_chars_per_month.${family}`;

/** 계열 하나의 키 셋(계열을 바꾼 적재에서 그 계열 행을 함께 읽을 때 쓴다, spec 설계 8 '계열을 바꿀 때'). */
export function ttsFamilySettingKeys(family: string): readonly string[] {
  return [materialVoiceKey(family), priceKey(family), freeCharsKey(family)];
}

/**
 * 첫 판에 적재하는 계열 키(시드 settings.json 의 키 이름에 든 글자). 목소리를 고르는 논리는 이 값을 보지 않고 tts.voice_family 와 명단을
 * 본다(AC-28p). 이 글자는 아래 키 목록의 키 이름을 만드는 데에만 쓴다.
 */
const FIRST_FAMILY_KEY = "chirp3_hd";

/**
 * ttsSettingsFrom 이 꼭 읽는 12절 키 스물여섯(첫 판 열여덟 — spec 설계 10 · plan '새 설정 키' 표, iPad 키 셋 — iPad Google 음성 plan
 * '설정 키 셋', 말 빠르기 둘 — 13절 C362, 끝까지 AI 음성 키 셋 — 13절 C363). 하나라도 없으면 던진다. 합성 끝점도 이 목록을 읽으므로 키가 없으면
 * 함께 던진다(그 plan 어긋남 8).
 */
export const TTS_SETTING_KEYS: readonly string[] = [
  TTS_MODE_KEY,
  VOICE_FAMILY_KEY,
  AUDIO_ENCODING_KEY,
  REGION_KEY,
  RATE_FACTOR_KEY,
  RATE_FACTOR_KO_KEY,
  SPEED_FACTOR_KEYS.slow,
  SPEED_FACTOR_KEYS.fast,
  FETCH_TIMEOUT_KEY,
  TIMEOUT_KEY,
  TIMEOUT_PER_CHAR_KEY,
  START_TIMEOUT_KEY,
  PREFETCH_LINES_KEY,
  PREFETCH_CONCURRENCY_KEY,
  IOS_FALLBACK_SCOPE_KEY,
  FALLBACK_STREAK_MAX_KEY,
  DOWN_FAILURE_GAP_KEY,
  ...ttsFamilySettingKeys(FIRST_FAMILY_KEY),
  IOS_DEAF_AFTER_KEY,
  IOS_SWITCH_AFTER_KEY,
  IOS_OPEN_WAIT_MS_KEY,
  KEEP_AI_KEY,
  KEEP_WAIT_KEY,
  KEEP_RETRY_WAITS_KEY,
];

/** 서버가 쓰는 AI 음성 설정. 초 단위 키는 ms 로 바꿔 둔다. */
export type TtsSettings = {
  /** tts.mode — AI 음성을 쓸 기기. */
  mode: TtsMode;
  /** tts.voice_family — 쓰는 음성 계열의 키(명단 voice.ai 의 계열 키와 같은 이름). */
  voiceFamily: string;
  /** tts.material_voice.<계열> — 지금 계열의 글 자료 목소리 이름. 빈 글이면 없음(그 쓰임을 쓰는 화면은 기기 음성, spec 설계 7). */
  materialVoice: string;
  /** tts.audio_encoding — 받는 소리 형식. */
  audioEncoding: TtsEncoding;
  /** tts.region — 합성 요청을 보내는 리전. */
  region: string;
  /** tts.rate_factor — speech.rate.<구간> 에 곱하는 값. */
  rateFactor: number;
  /** tts.rate_factor_ko — speech.rate_ko 에 곱하는 값. */
  rateFactorKo: number;
  /** tts.speed_factor.* — 말 빠르기를 고른 때 위 두 값에 곱하는 값. */
  speedFactors: SpeedFactors;
  /** tts.fetch_timeout_ms — 읽을 차례가 온 때부터 소리를 기다리는 상한. */
  fetchTimeoutMs: number;
  /** tts.timeout_ms — 서버가 Google 합성 하나를 기다리는 상한의 바탕. */
  timeoutMs: number;
  /** tts.timeout_ms_per_char — 그 상한에 글자 수마다 더하는 값. */
  timeoutMsPerChar: number;
  /** tts.start_timeout_ms — 재생을 부른 뒤 소리 출력이 돌기까지의 상한. */
  startTimeoutMs: number;
  /** tts.prefetch_lines — 읽는 차례보다 앞서 받아 두는 줄 수. */
  prefetchLines: number;
  /** tts.prefetch_concurrency — 미리 받기로 동시에 나가 있는 요청 수의 상한. */
  prefetchConcurrency: number;
  /** tts.ios_fallback_scope — iOS · iPadOS WebKit 기기의 대신 음성 단위. */
  iosFallbackScope: TtsIosFallbackScope;
  /** tts.fallback_streak_max — 이어진 대신 음성이 이만큼이면 그 쪽이 끝날 때까지 요청하지 않는다. */
  fallbackStreakMax: number;
  /** tts.down_failure_gap_seconds(ms 로) — 'AI 음성 쉬는 중'의 이어진 실패를 서로 다른 때로 세는 간격. */
  downFailureGapMs: number;
  /** tts.ios_deaf_after — iPad 범위 안에서 아무것도 듣지 못한 진짜가 이만큼 이어지면 deaf. */
  iosDeafAfter: number;
  /** tts.ios_switch_after — 같은 셈이 이만큼이면 기기 음성으로 바꿈(iosDeafAfter 보다 크다). */
  iosSwitchAfter: number;
  /** tts.ios_open_wait_ms — 층이 진짜의 audiostart 를 기다리는 상한. */
  iosOpenWaitMs: number;
  /** tts.keep_ai — 회화를 끝까지 AI 음성으로 읽는가(기기 음성은 resting 때만, 13절 C363). */
  keepAi: boolean;
  /** tts.keep_wait_ms — keepAi 에서 한 문장의 소리를 기다리는 상한(fetchTimeoutMs 이상). */
  keepWaitMs: number;
  /** tts.keep_retry_waits_ms — keepAi 에서 다시 청하기 전의 쉼(차례대로, 하나 이상). */
  keepRetryWaitsMs: readonly number[];
};

/** 화면(회화 틀)에 내려 주는 값(접점 가). 서버 전용 값(리전 · 서버 상한 · 계열)은 싣지 않는다. */
export type TtsClientSettings = {
  mode: TtsMode;
  fetchTimeoutMs: number;
  startTimeoutMs: number;
  prefetchLines: number;
  prefetchConcurrency: number;
  fallbackStreakMax: number;
  iosFallbackScope: TtsIosFallbackScope;
  rateFactor: number;
  rateFactorKo: number;
  iosDeafAfter: number;
  iosSwitchAfter: number;
  iosOpenWaitMs: number;
  keepAi: boolean;
  keepWaitMs: number;
  keepRetryWaitsMs: readonly number[];
};

/** 계열 하나의 비용 값(spec 설계 8). */
export type TtsPrice = {
  /** tts.price_usd_per_million_chars.<계열> — 100만 자 값(달러). */
  usdPerMillionChars: number;
  /** tts.free_chars_per_month.<계열> — 매달 무료 글자 수. */
  freeCharsPerMonth: number;
};

const MS_PER_SECOND = 1000;
const familySchema = z
  .string()
  .regex(/^[a-z0-9_]+$/, { message: "계열 키는 소문자 · 숫자 · '_' 만" });
const positiveMs = z.int().positive();
const priceSchema = z.number().nonnegative();
const freeCharsSchema = z.int().nonnegative();

function readSetting<T>(
  read: (key: string) => unknown,
  key: string,
  schema: z.ZodType<T>,
): T {
  const parsed = schema.safeParse(read(key));
  if (!parsed.success) {
    const reason = parsed.error.issues[0]?.message ?? "";
    throw new Error(`음성 설정 '${key}' 가 없거나 꼴이 틀렸다: ${reason}`);
  }
  return parsed.data;
}

/** 키가 없으면(undefined) 없음, 있는데 꼴이 틀리면 던진다. 첫 판 계열 밖 계열의 키 셋에만 쓴다. */
function readOptional<T>(
  read: (key: string) => unknown,
  key: string,
  schema: z.ZodType<T>,
): T | undefined {
  if (read(key) === undefined) return undefined;
  return readSetting(read, key, schema);
}

/** tts.mode 하나만 읽는다(첫 실행 자료). 없거나 꼴이 틀리면 던진다. */
export function ttsModeFrom(read: (key: string) => unknown): TtsMode {
  return readSetting(read, TTS_MODE_KEY, z.enum(TTS_MODES));
}

/** 말하기 · 쓰기 세션의 첫 단계. 행이 없거나 꼴이 틀리면 없음(걸지 않음)이다. */
export function ttsSessionFromLevelOf(value: unknown): number | undefined {
  return z.int().min(1).safeParse(value).data;
}

/** iPad 셈 두 키: 양의 정수이고 deafAfter < switchAfter(deaf 로 돌려준 뒤에 바꾼다). 어기면 deafAfter 키 이름으로 던진다. */
function iosCountsFrom(read: (key: string) => unknown): {
  iosDeafAfter: number;
  iosSwitchAfter: number;
} {
  const iosDeafAfter = readSetting(
    read,
    IOS_DEAF_AFTER_KEY,
    z.int().positive(),
  );
  const iosSwitchAfter = readSetting(
    read,
    IOS_SWITCH_AFTER_KEY,
    z.int().positive(),
  );
  if (iosDeafAfter >= iosSwitchAfter)
    throw new Error(
      `음성 설정 '${IOS_DEAF_AFTER_KEY}' 가 없거나 꼴이 틀렸다: '${IOS_SWITCH_AFTER_KEY}' 보다 작아야 한다`,
    );
  return { iosDeafAfter, iosSwitchAfter };
}

/** 끝까지 AI 음성 키 셋(13절 C363). 기다림의 상한이 tts.fetch_timeout_ms 보다 작으면 keep_wait_ms 키 이름으로 던진다. */
function keepSettingsFrom(
  read: (key: string) => unknown,
  fetchTimeoutMs: number,
): Pick<TtsSettings, "keepAi" | "keepWaitMs" | "keepRetryWaitsMs"> {
  const keepAi = readSetting(read, KEEP_AI_KEY, z.boolean());
  const keepWaitMs = readSetting(read, KEEP_WAIT_KEY, positiveMs);
  const keepRetryWaitsMs = readSetting(
    read,
    KEEP_RETRY_WAITS_KEY,
    z.array(z.int().nonnegative()).min(1),
  );
  // 끈 때(keepAi 거짓)는 쓰지 않는 값이라 견주지 않는다: 스위치를 끄면 그 전 동작 그대로다(AC-31r)
  if (keepAi && keepWaitMs < fetchTimeoutMs)
    throw new Error(
      `음성 설정 '${KEEP_WAIT_KEY}' 가 없거나 꼴이 틀렸다: '${FETCH_TIMEOUT_KEY}' 보다 작을 수 없다`,
    );
  return { keepAi, keepWaitMs, keepRetryWaitsMs };
}

/**
 * 설정 읽기 함수로 AI 음성 설정을 만든다. TTS_SETTING_KEYS 가운데 하나라도 없거나 꼴이 틀리면 던진다.
 * 글 자료 목소리는 지금 계열(tts.voice_family)의 키에서 읽는다. 첫 판 계열이 아닌 계열로 바꾼 적재에서 그 계열의 키가 없으면 빈 글(없음)이다:
 * 그 쓰임을 쓰는 화면만 기기 음성이 되는 쪽이라 화면이 열리지 않는 것보다 낫다(spec 설계 7 '켜는 조건').
 */
export function ttsSettingsFrom(read: (key: string) => unknown): TtsSettings {
  // 첫 판 계열의 키 셋은 지금 계열과 무관하게 꼭 있어야 한다(TTS_SETTING_KEYS, AC-28n).
  readSetting(read, materialVoiceKey(FIRST_FAMILY_KEY), z.string());
  readSetting(read, priceKey(FIRST_FAMILY_KEY), priceSchema);
  readSetting(read, freeCharsKey(FIRST_FAMILY_KEY), freeCharsSchema);
  const voiceFamily = readSetting(read, VOICE_FAMILY_KEY, familySchema);
  const fetchTimeoutMs = readSetting(read, FETCH_TIMEOUT_KEY, positiveMs);
  return {
    mode: ttsModeFrom(read),
    voiceFamily,
    materialVoice:
      readOptional(read, materialVoiceKey(voiceFamily), z.string()) ?? "",
    audioEncoding: readSetting(read, AUDIO_ENCODING_KEY, z.enum(TTS_ENCODINGS)),
    region: readSetting(read, REGION_KEY, z.string().min(1)),
    rateFactor: readSetting(read, RATE_FACTOR_KEY, z.number().positive()),
    rateFactorKo: readSetting(read, RATE_FACTOR_KO_KEY, z.number().positive()),
    speedFactors: {
      slow: readSetting(read, SPEED_FACTOR_KEYS.slow, z.number().positive()),
      fast: readSetting(read, SPEED_FACTOR_KEYS.fast, z.number().positive()),
    },
    fetchTimeoutMs,
    timeoutMs: readSetting(read, TIMEOUT_KEY, positiveMs),
    timeoutMsPerChar: readSetting(
      read,
      TIMEOUT_PER_CHAR_KEY,
      z.number().nonnegative(),
    ),
    startTimeoutMs: readSetting(read, START_TIMEOUT_KEY, positiveMs),
    prefetchLines: readSetting(read, PREFETCH_LINES_KEY, z.int().nonnegative()),
    prefetchConcurrency: readSetting(
      read,
      PREFETCH_CONCURRENCY_KEY,
      z.int().positive(),
    ),
    iosFallbackScope: readSetting(
      read,
      IOS_FALLBACK_SCOPE_KEY,
      z.enum(TTS_IOS_FALLBACK_SCOPES),
    ),
    fallbackStreakMax: readSetting(
      read,
      FALLBACK_STREAK_MAX_KEY,
      z.int().positive(),
    ),
    downFailureGapMs:
      readSetting(read, DOWN_FAILURE_GAP_KEY, z.number().nonnegative()) *
      MS_PER_SECOND,
    ...iosCountsFrom(read),
    iosOpenWaitMs: readSetting(read, IOS_OPEN_WAIT_MS_KEY, positiveMs),
    ...keepSettingsFrom(read, fetchTimeoutMs),
  };
}

/** 화면에 내려 줄 값만 고른다(접점 가). 그 수업의 말 빠르기는 두 배수에 곱해 준다. */
export function ttsClientSettingsOf(
  settings: TtsSettings,
  speed: VoiceSpeed = "normal",
): TtsClientSettings {
  return {
    mode: settings.mode,
    fetchTimeoutMs: settings.fetchTimeoutMs,
    startTimeoutMs: settings.startTimeoutMs,
    prefetchLines: settings.prefetchLines,
    prefetchConcurrency: settings.prefetchConcurrency,
    fallbackStreakMax: settings.fallbackStreakMax,
    iosFallbackScope: settings.iosFallbackScope,
    ...spedFactorsOf(settings, speedFactorOf(speed, settings.speedFactors)),
    iosDeafAfter: settings.iosDeafAfter,
    iosSwitchAfter: settings.iosSwitchAfter,
    iosOpenWaitMs: settings.iosOpenWaitMs,
    keepAi: settings.keepAi,
    keepWaitMs: settings.keepWaitMs,
    keepRetryWaitsMs: settings.keepRetryWaitsMs,
  };
}

/**
 * 계열 하나의 비용 값. 값 · 무료분 키 가운데 하나라도 없으면 없음('단가 없음', spec 설계 8 — 계열을 바꾼 적재에 그 계열 행이 없을 때).
 * 있는데 꼴이 틀리면 던진다. 합성 기록의 계열마다 부른다(한 달에 계열이 둘일 수 있다).
 */
export function ttsPriceOf(
  read: (key: string) => unknown,
  family: string,
): TtsPrice | null {
  const usdPerMillionChars = readOptional(read, priceKey(family), priceSchema);
  const freeCharsPerMonth = readOptional(
    read,
    freeCharsKey(family),
    freeCharsSchema,
  );
  if (usdPerMillionChars === undefined || freeCharsPerMonth === undefined)
    return null;
  return { usdPerMillionChars, freeCharsPerMonth };
}
