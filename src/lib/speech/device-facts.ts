// 이 브라우저의 기기 사실(P2a describeDevice 의 입력)과 그 재료가 되는 창 읽기(AI 음성 묶음 라 고침 2 — browser.ts 에서 옮김, 동작은 같다).
// 음성 접점(browser.ts device())과 기기 마이크 상태(src/lib/mic-state.ts) · 문서 단위 잠금 풀기(unlock.ts)가 같은 함수 · 같은 재료로 기기를
// 판정하게 한 벌로 둔다. 수업 목록처럼 음성 접점을 쓰지 않는 쪽이 이것만 가져와도 되게, 가벼운 모듈(core/speech/device 의 형)만 가져온다.
// window · navigator 는 함수 안에서만 읽는다.
import type { DeviceFacts } from "@/core/speech/device";

export type SpeechWindow = Window & {
  SpeechRecognition?: unknown;
  webkitSpeechRecognition?: unknown;
};

export function speechWindow(): SpeechWindow {
  return window as SpeechWindow;
}

export function synthesisAvailable(): boolean {
  return (
    typeof window.speechSynthesis === "object" &&
    window.speechSynthesis !== null &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

/**
 * 이 브라우저의 기기 사실(P2a describeDevice 의 입력). 렌더 뒤 · 누름 처리 안에서만 부른다(window 를 읽는다).
 * 음성 접점(device())과 기기 마이크 상태(src/lib/mic-state.ts)가 같이 쓴다(한 벌, 검토 review-p10-2-code M-3).
 */
export function deviceFacts(): DeviceFacts {
  const w = speechWindow();
  return {
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    hasStandardRecognition: typeof w.SpeechRecognition === "function",
    hasWebkitRecognition: typeof w.webkitSpeechRecognition === "function",
    hasSynthesis: synthesisAvailable(),
    isSecureContext: window.isSecureContext,
  };
}
