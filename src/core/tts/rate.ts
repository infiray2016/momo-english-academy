// AI 음성의 빠르기(spec 설계 3 '빠르기 · 쉼' · FR-3 · plan 정한 것 5). 기기가 최종 값을 싣고 서버가 허용 집합으로 확인한다. 두 쪽이 같은
// 함수로 소수 둘째 자리에 맞추므로 같은 설정에서 같은 수가 나온다. 높이 값은 보내지 않는다(목소리 자체가 다르다). 순수 함수.
import type { VoiceUse } from "@/core/teacher/voice";

/** 소수 둘째 자리(빠르기 값을 맞추는 자리 — 기술 값). */
const RATE_DECIMALS = 2;
const RATE_SCALE = 10 ** RATE_DECIMALS;

/** 빠르기를 소수 둘째 자리로 맞춘다(0.765 같은 경계 값이 부동소수 때문에 내려가지 않게 아주 작은 값을 더한다). */
export function roundTtsRate(rate: number): number {
  return Math.round((rate + Number.EPSILON) * RATE_SCALE) / RATE_SCALE;
}

/** 열쇠 · 기록에 쓰는 빠르기 글자('1.00' · '0.85'). */
export function ttsRateText(rate: number): string {
  return roundTtsRate(rate).toFixed(RATE_DECIMALS);
}

/**
 * 합성 요청의 빠르기: 기기 음성이 쓰는 빠르기(speech.rate.<구간> 또는 그 값 × speech.slow_rate_factor, 한국어 줄은 speech.rate_ko)에
 * AI 음성 배수(tts.rate_factor · 한국어 줄은 tts.rate_factor_ko)를 곱해 소수 둘째 자리로 맞춘 값.
 */
export function ttsRateOf(deviceRate: number, factor: number): number {
  return roundTtsRate(deviceRate * factor);
}

/** 두 배수(tts.rate_factor · tts.rate_factor_ko)에 말 빠르기의 배수를 곱한 값(13절 C362). 화면에 주는 값과 서버의 허용 집합이 함께 쓴다. */
export const spedFactorsOf = (
  {
    rateFactor,
    rateFactorKo,
  }: Pick<TtsRateInputs, "rateFactor" | "rateFactorKo">,
  speedFactor: number,
) => ({
  rateFactor: rateFactor * speedFactor,
  rateFactorKo: rateFactorKo * speedFactor,
});

export type TtsRateInputs = {
  /** speech.rate.<구간> 의 값들. */
  bandRates: readonly number[];
  /** speech.rate_ko. */
  rateKo: number;
  /** speech.slow_rate_factor. */
  slowRateFactor: number;
  /** tts.rate_factor. */
  rateFactor: number;
  /** tts.rate_factor_ko. */
  rateFactorKo: number;
  /** 고를 수 있는 말 빠르기의 배수들. 주지 않으면 '보통'(1) 하나다. */
  speedFactors?: readonly number[] | undefined;
};

/**
 * 쓰임마다 설정값에서 나올 수 있는 빠르기(서버의 값 검증, spec 설계 9 끝점). 선생님 한국어 줄은 speech.rate_ko × tts.rate_factor_ko 하나,
 * 선생님 영어 · 글 자료는 구간마다 speech.rate.<구간> × tts.rate_factor 와 그 값 × speech.slow_rate_factor 다. 말 빠르기(speedFactors)마다
 * 있다. 겹침 없이 작은 것부터.
 */
export function allowedTtsRates(
  use: VoiceUse,
  inputs: TtsRateInputs,
): readonly number[] {
  const rates = (inputs.speedFactors ?? [1]).flatMap((speedFactor) => {
    const { rateFactor, rateFactorKo } = spedFactorsOf(inputs, speedFactor);
    return use === "teacher_ko"
      ? [ttsRateOf(inputs.rateKo, rateFactorKo)]
      : inputs.bandRates.flatMap((band) => [
          ttsRateOf(band, rateFactor),
          ttsRateOf(band * inputs.slowRateFactor, rateFactor),
        ]);
  });
  return [...new Set(rates)].sort((a, b) => a - b);
}

/** 요청의 빠르기가 허용 집합에 있는가(소수 둘째 자리로 맞춘 값끼리 본다). */
export function isAllowedTtsRate(
  rate: number,
  allowed: readonly number[],
): boolean {
  if (!Number.isFinite(rate)) return false;
  const rounded = roundTtsRate(rate);
  return rounded === rate && allowed.includes(rounded);
}
