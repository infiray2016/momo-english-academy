// AI 음성 설정 · 기기 판정 · 빠르기(읽어 주기 AI 음성 plan 묶음 나 · 접점 가 · 정한 것 5, spec 설계 10 · 설계 3 '빠르기'). 키 열여덟이 하나라도
// 빠지면 던지고(조용한 기본값 없음), 기기 판정이 버리는 듣기와 같은 함수를 부르며, 빠르기 허용 집합이 구간 × 배수에서 나온다.
// 시험 값은 spec 설계 10 의 기본값이다(시드 · 시험 설정에 키를 넣는 일은 묶음 가 몫이라 여기서 따로 둔다).
import { describe, expect, it } from "vitest";
import { BANDS } from "@/core/level-band";
import { discardOnDevice } from "@/core/speech/discard-settings";
import { deafDetectsOn } from "@/core/speech/listen";
import { ttsFallbackUnit, ttsOnDevice } from "@/core/tts/mode";
import {
  allowedTtsRates,
  isAllowedTtsRate,
  roundTtsRate,
  ttsRateOf,
  ttsRateText,
} from "@/core/tts/rate";
import {
  TTS_ENCODING_INFO,
  TTS_ENCODINGS,
  TTS_MODES,
  TTS_SETTING_KEYS,
  ttsClientSettingsOf,
  ttsFamilySettingKeys,
  ttsModeFrom,
  ttsPriceOf,
  ttsSettingsFrom,
} from "@/core/tts/settings";

/** spec 설계 10 의 첫 판 기본값(tts.mode 는 프리뷰에서 켜는 값으로 둔다). */
const SPEC_VALUES: Readonly<Record<string, unknown>> = {
  "tts.mode": "non_ios",
  "tts.voice_family": "chirp3_hd",
  "tts.material_voice.chirp3_hd": "",
  "tts.audio_encoding": "mp3",
  "tts.region": "global",
  "tts.rate_factor": 1.0,
  "tts.rate_factor_ko": 1.0,
  "tts.speed_factor.slow": 0.85,
  "tts.speed_factor.fast": 1.15,
  "tts.fetch_timeout_ms": 2500,
  "tts.timeout_ms": 1500,
  "tts.timeout_ms_per_char": 10,
  "tts.start_timeout_ms": 1000,
  "tts.prefetch_lines": 3,
  "tts.prefetch_concurrency": 4,
  "tts.ios_fallback_scope": "lesson",
  "tts.fallback_streak_max": 3,
  "tts.down_failure_gap_seconds": 20,
  "tts.price_usd_per_million_chars.chirp3_hd": 30,
  "tts.free_chars_per_month.chirp3_hd": 1000000,
  "tts.ios_deaf_after": 2,
  "tts.ios_switch_after": 3,
  "tts.ios_open_wait_ms": 3000,
  "tts.keep_ai": true,
  "tts.keep_wait_ms": 8000,
  "tts.keep_retry_waits_ms": [200, 800],
};
/** iPad Google 음성(13절 C260 · C263)의 키 셋. 꼭 읽는 키다(AC-N42). */
const IOS_KEYS = [
  "tts.ios_deaf_after",
  "tts.ios_switch_after",
  "tts.ios_open_wait_ms",
] as const;
/** 회화를 끝까지 AI 음성으로(13절 C363)의 키 셋. */
const KEEP_KEYS = [
  "tts.keep_ai",
  "tts.keep_wait_ms",
  "tts.keep_retry_waits_ms",
] as const;
const readFrom = (values: Readonly<Record<string, unknown>>) => (key: string) =>
  values[key];
const without = (key: string) =>
  Object.fromEntries(Object.entries(SPEC_VALUES).filter(([k]) => k !== key));

const DESKTOP = { name: "macOS Chrome 142" };
const IPAD = { name: "iPad Safari 26.1" };
const IPHONE = { name: "iPhone Safari 26.1" };

describe("AI 음성 설정 읽기", () => {
  it("키 목록은 첫 판 열여덟과 iPad 키 셋 · 말 빠르기 둘 · 끝까지 AI 음성 키 셋을 더한 스물여섯이고 겹치지 않으며 모두 tts. 로 시작한다", () => {
    expect(TTS_SETTING_KEYS).toHaveLength(26);
    for (const key of [...IOS_KEYS, ...KEEP_KEYS])
      expect(TTS_SETTING_KEYS).toContain(key);
    expect(new Set(TTS_SETTING_KEYS).size).toBe(TTS_SETTING_KEYS.length);
    expect(TTS_SETTING_KEYS.every((key) => key.startsWith("tts."))).toBe(true);
    expect([...TTS_SETTING_KEYS].sort()).toEqual(
      Object.keys(SPEC_VALUES).sort(),
    );
  });

  it("spec 기본값을 읽어 ms · 값으로 맞춘다", () => {
    const settings = ttsSettingsFrom(readFrom(SPEC_VALUES));
    expect(settings).toEqual({
      mode: "non_ios",
      voiceFamily: "chirp3_hd",
      materialVoice: "",
      audioEncoding: "mp3",
      region: "global",
      rateFactor: 1,
      rateFactorKo: 1,
      speedFactors: { slow: 0.85, fast: 1.15 },
      fetchTimeoutMs: 2500,
      timeoutMs: 1500,
      timeoutMsPerChar: 10,
      startTimeoutMs: 1000,
      prefetchLines: 3,
      prefetchConcurrency: 4,
      iosFallbackScope: "lesson",
      fallbackStreakMax: 3,
      downFailureGapMs: 20_000,
      iosDeafAfter: 2,
      iosSwitchAfter: 3,
      iosOpenWaitMs: 3000,
      keepAi: true,
      keepWaitMs: 8000,
      keepRetryWaitsMs: [200, 800],
    });
  });

  it.each([
    ["tts.keep_ai", "true"],
    ["tts.keep_ai", 1],
    ["tts.keep_wait_ms", 0],
    ["tts.keep_wait_ms", 8000.5],
    ["tts.keep_retry_waits_ms", []],
    ["tts.keep_retry_waits_ms", [200, -1]],
    ["tts.keep_retry_waits_ms", [0.5]],
    ["tts.keep_retry_waits_ms", 200],
  ])(
    "AC-31l 끝까지 AI 음성 키 %s 의 꼴이 틀린 값(%j)이면 던진다",
    (key, value) => {
      expect(() =>
        ttsSettingsFrom(readFrom({ ...SPEC_VALUES, [key]: value })),
      ).toThrow(`음성 설정 '${key}'`);
    },
  );

  it("AC-31l · AC-31r tts.keep_wait_ms 가 tts.fetch_timeout_ms 보다 작으면 던지고, 같으면 받는다. tts.keep_ai 가 거짓이면 견주지 않는다", () => {
    const at = (keep: number, on = true) =>
      ttsSettingsFrom(
        readFrom({
          ...SPEC_VALUES,
          "tts.fetch_timeout_ms": 2500,
          "tts.keep_wait_ms": keep,
          "tts.keep_ai": on,
        }),
      );
    expect(() => at(2499)).toThrow("음성 설정 'tts.keep_wait_ms'");
    expect(at(2500).keepWaitMs).toBe(2500);
    expect(at(2499, false).keepWaitMs).toBe(2499);
  });

  it.each(IOS_KEYS.map((key) => [key]))(
    "AC-N42 iPad 키 셋의 %s 가 없으면 ttsSettingsFrom 이 키 이름을 담아 던진다",
    (key) => {
      expect(() => ttsSettingsFrom(readFrom(without(key)))).toThrow(
        `음성 설정 '${key}' 가 없거나 꼴이 틀렸다`,
      );
    },
  );

  it.each([
    ["tts.ios_deaf_after", 0],
    ["tts.ios_deaf_after", 1.5],
    ["tts.ios_deaf_after", "2"],
    ["tts.ios_switch_after", -3],
    ["tts.ios_switch_after", 2.5],
    ["tts.ios_open_wait_ms", 0],
    ["tts.ios_open_wait_ms", 3000.5],
    ["tts.ios_open_wait_ms", null],
  ])(
    "AC-N42 iPad 키 %s 의 꼴이 틀린 값(%j)이면 던진다(양의 정수 둘 · 양의 ms 하나)",
    (key, value) => {
      expect(() =>
        ttsSettingsFrom(readFrom({ ...SPEC_VALUES, [key]: value })),
      ).toThrow(`음성 설정 '${key}'`);
    },
  );

  it.each([
    [3, 3],
    [4, 3],
  ])(
    "AC-N42 tts.ios_deaf_after(%i) 가 tts.ios_switch_after(%i) 보다 작지 않으면 던진다",
    (deaf, sw) => {
      expect(() =>
        ttsSettingsFrom(
          readFrom({
            ...SPEC_VALUES,
            "tts.ios_deaf_after": deaf,
            "tts.ios_switch_after": sw,
          }),
        ),
      ).toThrow("음성 설정 'tts.ios_deaf_after'");
      const ok = ttsSettingsFrom(
        readFrom({
          ...SPEC_VALUES,
          "tts.ios_deaf_after": sw - 1,
          "tts.ios_switch_after": sw,
        }),
      );
      expect([ok.iosDeafAfter, ok.iosSwitchAfter]).toEqual([sw - 1, sw]);
    },
  );

  it.each(TTS_SETTING_KEYS.map((key) => [key]))(
    "키 %s 가 없으면 키 이름을 담아 던진다",
    (key) => {
      expect(() => ttsSettingsFrom(readFrom(without(key)))).toThrow(
        `음성 설정 '${key}' 가 없거나 꼴이 틀렸다`,
      );
    },
  );

  it.each([
    ["tts.mode", "on"],
    ["tts.voice_family", "Chirp 3"],
    ["tts.audio_encoding", "aac"],
    ["tts.region", ""],
    ["tts.rate_factor", 0],
    ["tts.fetch_timeout_ms", 2.5],
    ["tts.prefetch_concurrency", 0],
    ["tts.ios_fallback_scope", "page"],
    ["tts.fallback_streak_max", 0],
    ["tts.material_voice.chirp3_hd", null],
    ["tts.free_chars_per_month.chirp3_hd", 0.5],
  ])("키 %s 의 꼴이 틀린 값(%j)이면 던진다", (key, value) => {
    expect(() =>
      ttsSettingsFrom(readFrom({ ...SPEC_VALUES, [key]: value })),
    ).toThrow(`음성 설정 '${key}'`);
  });

  it("글 자료 목소리는 지금 계열의 키에서 읽고, 첫 판 밖 계열의 키가 없으면 빈 글이다", () => {
    const filled = { ...SPEC_VALUES, "tts.material_voice.chirp3_hd": "M1" };
    expect(ttsSettingsFrom(readFrom(filled)).materialVoice).toBe("M1");
    const other = { ...filled, "tts.voice_family": "other_family" };
    expect(ttsSettingsFrom(readFrom(other)).materialVoice).toBe("");
    const otherFilled = { ...other, "tts.material_voice.other_family": "M2" };
    expect(ttsSettingsFrom(readFrom(otherFilled)).materialVoice).toBe("M2");
  });

  it("tts.mode 하나만 읽을 수 있고 값은 셋이다", () => {
    expect(TTS_MODES).toEqual(["off", "non_ios", "all"]);
    expect(ttsModeFrom(readFrom({ "tts.mode": "off" }))).toBe("off");
    expect(() => ttsModeFrom(readFrom({}))).toThrow("tts.mode");
  });

  it("AC-N42 화면에 내려 주는 값은 접점 가의 아홉 칸과 iPad 키 셋 · 끝까지 AI 음성 키 셋 여섯 칸뿐이다(리전 · 서버 상한 · 계열 없음)", () => {
    const client = ttsClientSettingsOf(ttsSettingsFrom(readFrom(SPEC_VALUES)));
    expect(Object.keys(client).sort()).toEqual(
      [
        "mode",
        "fetchTimeoutMs",
        "startTimeoutMs",
        "prefetchLines",
        "prefetchConcurrency",
        "fallbackStreakMax",
        "iosFallbackScope",
        "rateFactor",
        "rateFactorKo",
        "iosDeafAfter",
        "iosSwitchAfter",
        "iosOpenWaitMs",
        "keepAi",
        "keepWaitMs",
        "keepRetryWaitsMs",
      ].sort(),
    );
    expect(client).toMatchObject({
      iosDeafAfter: 2,
      iosSwitchAfter: 3,
      iosOpenWaitMs: 3000,
    });
  });

  it("계열의 비용 값은 두 키가 다 있을 때만 있고, 없으면 단가 없음(null)이다", () => {
    expect(ttsPriceOf(readFrom(SPEC_VALUES), "chirp3_hd")).toEqual({
      usdPerMillionChars: 30,
      freeCharsPerMonth: 1000000,
    });
    expect(ttsPriceOf(readFrom(SPEC_VALUES), "other_family")).toBeNull();
    expect(
      ttsPriceOf(
        readFrom({ "tts.price_usd_per_million_chars.other_family": 16 }),
        "other_family",
      ),
    ).toBeNull();
    expect(() =>
      ttsPriceOf(
        readFrom({ "tts.price_usd_per_million_chars.other_family": "16" }),
        "other_family",
      ),
    ).toThrow("tts.price_usd_per_million_chars.other_family");
  });

  it("계열 키 셋은 글 자료 목소리 · 100만 자 값 · 무료 글자 수다", () => {
    expect(ttsFamilySettingKeys("x_family")).toEqual([
      "tts.material_voice.x_family",
      "tts.price_usd_per_million_chars.x_family",
      "tts.free_chars_per_month.x_family",
    ]);
  });

  it("소리 형식마다 Google 이름과 응답 형이 있다", () => {
    for (const encoding of TTS_ENCODINGS) {
      expect(TTS_ENCODING_INFO[encoding].google).not.toBe("");
      expect(TTS_ENCODING_INFO[encoding].contentType).toMatch(/^audio\//);
    }
  });
});

describe("AI 음성을 쓸 기기", () => {
  it("off 는 어디서나 끄고 all 은 어디서나 켠다", () => {
    for (const verdict of [DESKTOP, IPAD, IPHONE]) {
      expect(ttsOnDevice("off", verdict)).toBe(false);
      expect(ttsOnDevice("all", verdict)).toBe(true);
    }
  });

  it("non_ios 는 iOS · iPadOS WebKit 밖만 켠다", () => {
    expect(ttsOnDevice("non_ios", DESKTOP)).toBe(true);
    expect(ttsOnDevice("non_ios", IPAD)).toBe(false);
    expect(ttsOnDevice("non_ios", IPHONE)).toBe(false);
  });

  it("non_ios 의 기기 판정이 버리는 듣기 · 마이크 감지의 ios 판정과 기기마다 반대로 맞는다(같은 함수)", () => {
    for (const verdict of [DESKTOP, IPAD, IPHONE, { name: "Android Chrome" }]) {
      expect(ttsOnDevice("non_ios", verdict)).toBe(
        !discardOnDevice("ios", verdict),
      );
      expect(ttsOnDevice("non_ios", verdict)).toBe(
        !deafDetectsOn("ios", verdict),
      );
    }
  });

  it("대신 음성 단위는 iOS 밖이면 늘 문장, iOS 면 tts.ios_fallback_scope 다", () => {
    expect(ttsFallbackUnit(DESKTOP, "lesson", false)).toBe("sentence");
    expect(ttsFallbackUnit(DESKTOP, "sentence", false)).toBe("sentence");
    expect(ttsFallbackUnit(IPAD, "lesson", false)).toBe("lesson");
    expect(ttsFallbackUnit(IPAD, "sentence", false)).toBe("sentence");
  });

  it("AC-31p tts.keep_ai 가 참이면 기기 · tts.ios_fallback_scope 와 상관없이 keep 이다", () => {
    for (const verdict of [DESKTOP, IPAD, IPHONE])
      for (const scope of ["lesson", "sentence"] as const)
        expect(ttsFallbackUnit(verdict, scope, true)).toBe("keep");
  });
});

describe("AI 음성의 빠르기", () => {
  const bandRates = [0.85, 0.9, 0.95, 1.0];
  const inputs = {
    bandRates,
    rateKo: 1.0,
    slowRateFactor: 0.8,
    rateFactor: 1.1,
    rateFactorKo: 0.9,
  };

  it("구간 빠르기 × 배수를 소수 둘째 자리로 맞춘다", () => {
    expect(ttsRateOf(0.85, 1.1)).toBe(0.94);
    expect(ttsRateOf(1.0, 1.0)).toBe(1);
    expect(roundTtsRate(0.765)).toBe(0.77);
    expect(ttsRateText(1)).toBe("1.00");
    expect(ttsRateText(0.935)).toBe("0.94");
  });

  it("선생님 영어 · 글 자료의 허용 집합은 구간마다 보통 · 천천히 두 값이다", () => {
    const allowed = allowedTtsRates("teacher_en", inputs);
    for (const band of bandRates) {
      expect(allowed).toContain(ttsRateOf(band, 1.1));
      expect(allowed).toContain(ttsRateOf(band * 0.8, 1.1));
    }
    expect(allowed.length).toBeLessThanOrEqual(BANDS.length * 2);
    expect(allowedTtsRates("material", inputs)).toEqual(allowed);
    expect(allowed).not.toContain(ttsRateOf(1.0, 0.9));
  });

  it("선생님 한국어 줄은 speech.rate_ko × tts.rate_factor_ko 하나다", () => {
    expect(allowedTtsRates("teacher_ko", inputs)).toEqual([0.9]);
  });

  it("허용 집합 밖의 값 · 소수 셋째 자리 값 · 수가 아닌 값은 받지 않는다", () => {
    const allowed = allowedTtsRates("teacher_en", inputs);
    const first = allowed[0] ?? Number.NaN;
    expect(isAllowedTtsRate(first, allowed)).toBe(true);
    expect(isAllowedTtsRate(first + 0.001, allowed)).toBe(false);
    expect(isAllowedTtsRate(3, allowed)).toBe(false);
    expect(isAllowedTtsRate(Number.NaN, allowed)).toBe(false);
  });
});
