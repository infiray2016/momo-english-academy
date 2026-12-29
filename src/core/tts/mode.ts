// AI 음성을 쓸 기기 판정(spec 설계 10 tts.mode · 설계 5 대신 음성의 단위, 접점 가). 기기 판정은 버리는 듣기(speech.discard_mode)와
// '마이크 안 잡힘' 감지(speech.deaf_detect)와 같은 함수 isIosWebkit 을 쓴다(AC-28h (가) — 어긋나면 iPad 에 실측 없이 켜진다). 순수 함수.
import type { DeviceVerdict } from "@/core/speech/device";
import { isIosWebkit } from "@/core/speech/listen";
import type { TtsIosFallbackScope, TtsMode } from "./settings";

/** 이 기기에서 AI 음성을 쓰는가: off 는 어디서나 아니오, all 은 어디서나 예, non_ios 는 iOS · iPadOS WebKit 밖만 예. */
export function ttsOnDevice(
  mode: TtsMode,
  verdict: Pick<DeviceVerdict, "name">,
): boolean {
  if (mode === "off") return false;
  if (mode === "all") return true;
  return !isIosWebkit(verdict);
}

/**
 * 대신 음성의 단위. keep(tts.keep_ai 참, C363)은 기기와 상관없이 실패한 문장만 소리 없음이고 수업을 멈추지 않는다(resting 만 멈춘다).
 * keep 이 아니면(C229 (3)): iOS 밖 기기는 늘 문장(그 문장만 기기 음성, 다음 문장부터 AI 음성), iOS · iPadOS WebKit 은
 * tts.ios_fallback_scope(기본 lesson — 그 문장부터 그 수업 끝까지 기기 음성).
 */
export type TtsFallbackUnit = "sentence" | "lesson" | "keep";

export function ttsFallbackUnit(
  verdict: Pick<DeviceVerdict, "name">,
  iosScope: TtsIosFallbackScope,
  keepAi: boolean,
): TtsFallbackUnit {
  if (keepAi) return "keep";
  return isIosWebkit(verdict) ? iosScope : "sentence";
}
