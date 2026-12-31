"use client";

// 문서 경계의 표지 조각(iPad AI 음성 켜기 spec 설계 6 (나) (4), plan 묶음 바 · 어긋남 7 · 위험 8, 13절 C262 · C263 (3)). 그림이 없다(null — 새
// 화면 · 새 문구 없음). 아이 화면 틀만 가져온다(기기 판정 · 범위 판정 모듈이 여기에 실린다). 지킴 조각은 doc-boundary-guard(루트 틀).
// - ScopeSettingsMark: 아이 화면 틀(app/(child)/layout)이 서버에서 읽은 tts.mode · speech.discard_mode 와 이 기기 판정(describeDevice ·
//   deviceFacts — 음성 접점과 같은 함수 · 같은 재료)으로 '범위 설정'(iosScopeSettingsOf) 참거짓을 문서 메모리(lib/tts/doc-marks)에 등록한다.
//   회화 고르기 누름의 잠금 풀기(lib/speech/unlock)가 그것을 읽는다(설계 6 (4)). 설정을 읽지 못했으면(null) 범위 설정 아님 — 지금 동작.
import { useEffect } from "react";
import { type DeviceVerdict, describeDevice } from "@/core/speech/device";
import type { DiscardMode } from "@/core/speech/discard-settings";
import { iosScopeSettingsOf } from "@/core/tts/ios-voice";
import type { TtsMode } from "@/core/tts/settings";
import { deviceFacts } from "@/lib/speech/device-facts";
import {
  registerScopeSettings,
  registerSessionFromLevel,
} from "@/lib/tts/doc-marks";

/** 아이 화면 틀이 넘기는 설정 값(읽지 못했으면 null). */
export type ScopeSettingsInput = {
  ttsMode: TtsMode;
  discardMode: DiscardMode;
  /** tts.session_from_level(13절 C378 (2)). 행이 없으면 없음. */
  sessionFromLevel?: number | undefined;
} | null;

/** 범위 설정 참거짓(순수). 설정을 읽지 못했으면 거짓(지금 동작 — 잠금 풀기 그대로 · 새로 불러오기 없음, C263 (3)). */
export function scopeSettingsMarkOf(
  verdict: Pick<DeviceVerdict, "name">,
  settings: ScopeSettingsInput,
): boolean {
  if (settings === null) return false;
  return iosScopeSettingsOf({
    verdict,
    ttsMode: settings.ttsMode,
    discardMode: settings.discardMode,
  });
}

/** 아이 화면 틀이 그릴 때마다 범위 설정을 다시 등록한다(기기를 읽지 못하면 범위 설정 아님). */
export function ScopeSettingsMark({
  settings,
}: {
  settings: ScopeSettingsInput;
}) {
  const ttsMode = settings?.ttsMode;
  const discardMode = settings?.discardMode;
  const sessionFromLevel = settings?.sessionFromLevel;
  useEffect(
    () => registerSessionFromLevel(sessionFromLevel),
    [sessionFromLevel],
  );
  useEffect(() => {
    let on = false;
    try {
      on = scopeSettingsMarkOf(
        describeDevice(deviceFacts()),
        ttsMode === undefined || discardMode === undefined
          ? null
          : { ttsMode, discardMode },
      );
    } catch {
      on = false;
    }
    registerScopeSettings(on);
  }, [ttsMode, discardMode]);
  return null;
}
