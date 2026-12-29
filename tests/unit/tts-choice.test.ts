// 부모가 고르는 목소리와 말 빠르기(13절 C362): 수업에 적는 꼴을 읽는 것과, 화면이 셈한 빠르기가 모두 서버의 허용 집합에 있는 것.
import { describe, expect, it } from "vitest";
import { BANDS } from "@/core/level-band";
import {
  lessonVoiceOf,
  speedFactorOf,
  VOICE_SPEEDS,
  type VoiceSpeed,
} from "@/core/tts/choice";
import { allowedTtsRates, isAllowedTtsRate, ttsRateOf } from "@/core/tts/rate";
import { ttsClientSettingsOf } from "@/core/tts/settings";
import { ttsServerConfigOf } from "@/server/tts/store";
import { teacherRoster } from "../fixtures/seed/builders";
import { testSettingValues } from "../fixtures/settings";

describe("수업에 적은 목소리(sessions.voice)", () => {
  it("적은 대로 읽는다", () => {
    const voice = { voices: { mina: "leda" }, speed: "slow" };
    expect(lessonVoiceOf(voice)).toEqual(voice);
    expect(lessonVoiceOf({ voices: {}, speed: "normal" })).toEqual({
      voices: {},
      speed: "normal",
    });
  });
  it.each([
    null,
    undefined,
    "slow",
    {},
    { voices: {}, speed: "faster" },
    { voices: { mina: "Leda" }, speed: "slow" },
    { voices: ["leda"], speed: "slow" },
  ])("비었거나 꼴이 틀린 값(%j)은 null 이다", (value) => {
    expect(lessonVoiceOf(value)).toBeNull();
  });
});

const settingsWith = (over: Record<string, unknown> = {}) => {
  const values = { ...testSettingValues(), ...over };
  return ttsServerConfigOf((key) => values[key], teacherRoster().teachers);
};
/** 화면이 그 말 빠르기에서 보내는 값(회화의 줄과 '천천히 다시', 한국어 말). */
function askedRates(
  { settings, rateInputs }: ReturnType<typeof settingsWith>,
  speed: VoiceSpeed,
) {
  const { rateFactor, rateFactorKo } = ttsClientSettingsOf(settings, speed);
  return {
    en: rateInputs.bandRates.flatMap((band) => [
      ttsRateOf(band, rateFactor),
      ttsRateOf(band * rateInputs.slowRateFactor, rateFactor),
    ]),
    ko: ttsRateOf(rateInputs.rateKo, rateFactorKo),
  };
}

describe("말 빠르기", () => {
  it("'보통'은 배수가 늘 1이고 화면에 주는 값이 설정 그대로다", () => {
    expect(speedFactorOf("normal", { slow: 0.5, fast: 2 })).toBe(1);
    const { settings } = settingsWith({ "tts.rate_factor": 0.97 });
    expect(ttsClientSettingsOf(settings, "normal")).toEqual(
      ttsClientSettingsOf(settings),
    );
    expect(ttsClientSettingsOf(settings).rateFactor).toBe(0.97);
  });

  it("4 ~ 6단계의 값은 느리게 0.72 · 0.85, 빠르게 0.98 · 1.15 다", () => {
    const at = BANDS.indexOf("4-6") * 2;
    const valuesOf = (speed: VoiceSpeed) => {
      const { en, ko } = askedRates(settingsWith(), speed);
      return [en[at], ko];
    };
    expect(VOICE_SPEEDS.map(valuesOf)).toEqual([
      [0.72, 0.85],
      [0.85, 1],
      [0.98, 1.15],
    ]);
  });

  it.each([1, 0.97])(
    "구간 넷 × 빠르기 셋 × '천천히 다시' 둘이 모두 허용 집합에 있다(tts.rate_factor %d)",
    (factor) => {
      const config = settingsWith({
        "tts.rate_factor": factor,
        "tts.rate_factor_ko": factor,
      });
      const allowed = {
        en: allowedTtsRates("teacher_en", config.rateInputs),
        ko: allowedTtsRates("teacher_ko", config.rateInputs),
      };
      const asked = VOICE_SPEEDS.map((speed) => askedRates(config, speed));
      const en = asked.flatMap((one) => one.en);
      const ko = asked.map((one) => one.ko);
      expect(en).toHaveLength(BANDS.length * VOICE_SPEEDS.length * 2);
      expect(en.filter((rate) => !isAllowedTtsRate(rate, allowed.en))).toEqual(
        [],
      );
      // 허용 집합에 화면이 보내지 않는 값은 없다
      expect([...allowed.en]).toEqual([...new Set(en)].sort((a, b) => a - b));
      expect([...allowed.ko]).toEqual([...new Set(ko)].sort((a, b) => a - b));
    },
  );
});
