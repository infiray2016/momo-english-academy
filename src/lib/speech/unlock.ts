// 문서 단위 읽어 주기 잠금 풀기(가르치고 배우는 수업 plan 정한 것 11 · 위험 4, 묶음 마-2). 음성 접점(createBrowserSpeech)이 아직 없는 쪽
// (수업 목록 · 홈 · 결과의 수업 카드)에서, 누름 처리 중에 소리 없는 글 하나를 읽어 이 문서의 읽어 주기 제약을 푼다(WebKit 은 누름 처리 중의
// speak() 가 제약을 푼다 — plan-p02 위험 2, browser.ts unlockFromGesture 와 같은 글 · 같은 크기). 클라이언트 이동으로 연 세션의 첫 줄(오늘
// 배울 것 한국어 줄)이 iPad 사파리에서도 읽히게 하려는 것이다. 같은 문서에서 풀림이 다음 쪽의 새 음성 접점까지 이어진다는 것은 추측이라
// 음성 점검(장부 L-2)에서 실측한다. 안 되면 감시 길(설계 10 — 시작 상한 뒤 단추 밝음 · '소리가 안 나와서 글로 봐요')이 그대로 받는다.
// 발화 결과 · 감시 · 음성 접점 상태는 건드리지 않는다(접점의 unlocked 셈과 따로 — 세션 틀의 첫 누름은 그대로 접점을 푼다).
// AI 음성(켜는 판 1 — plan 어긋남 14): iOS · iPadOS WebKit 밖 기기이고 이 문서에 문서 단위 객체가 이미 있을 때만 같은 누름 안에서 소리 출력도
// 깨운다(앞 회화 수업이 만든 것). 없으면 만들지 않고, iOS 기기에서는 깨우지 않는다(소리 출력을 만들지 않음 — 켜는 판 2 의 조합 표 몫).
// 수업 목록 묶음에 음성 접점 · 문서 단위 객체 · 듣기 규칙 모듈이 실리지 않게 가벼운 보기만 가져온다(묶음 라 고침 2). iOS 판정은 문서 단위
// 객체를 만들 때(ttsDocumentFor) 음성 접점과 같은 함수 · 같은 재료로 한 값을 등록해 둔 것을 읽는다.
// iPad Google 음성(spec 설계 6 (나) (4) · plan 묶음 바, 13절 C262): 셋째 값 talk(회화 수업을 여는 고르기 누름)이고 이 문서의 범위 설정
// (lib/tts/doc-marks scopeSettingsOf — 아이 화면 틀의 표지 조각이 등록)이 참이면 소리 없는 발화를 하지 않는다(기기 음성을 부른 문서에서는
// Web Audio 와 함께 깨끗한 듣기가 없었다 — 회화 틀은 '시작!'에서 스스로 푼다). 그 밖(다른 영역 · 범위 밖 · 아직 등록 안 됨)은 지금 그대로다.
// 발화를 부르면 문서 표지 '기기 음성을 부름'(markDeviceVoice)을 세운다(설계 6 (나) 세 자리 가운데 하나).
import { markDeviceVoice, scopeSettingsOf } from "@/lib/tts/doc-marks";
import { peekTtsIos, peekTtsWakeable } from "@/lib/tts/peek";

/** 소리 없는 글(browser.ts UNLOCK_TEXT 와 같은 값 — 기록 대본 listen-log 가 읽기로 보지 않는 글). */
const UNLOCK_TEXT = " ";
/** 소리 크기(browser.ts UNLOCK_VOLUME 과 같은 값). */
const UNLOCK_VOLUME = 0;

/** 잠금 풀기에 쓰는 브라우저 몫(시험이 가짜를 넘긴다). */
export type UnlockTarget = {
  speechSynthesis?: { speak(utterance: SpeechSynthesisUtterance): void } | null;
  SpeechSynthesisUtterance?: new (text: string) => SpeechSynthesisUtterance;
};

/** 고르기 누름의 몫(talk: 회화 수업을 여는 누름). */
export type UnlockPress = { talk?: boolean };

/**
 * 누름 처리 안에서 부른다(await 앞 — 제스처 안이어야 한다). 읽어 주기 API 가 없으면 아무것도 하지 않고 false, 읽었으면 true.
 * 범위 설정에서 회화 고르기 누름이면 발화하지 않고 false. 실패(던짐)는 삼킨다 — 수업 시작을 막지 않는다.
 */
export function unlockSpeechInDocument(
  target: UnlockTarget | undefined = typeof window === "undefined"
    ? undefined
    : window,
  wakeTts: () => void = wakeTtsOutsideIos,
  { talk = false }: UnlockPress = {},
): boolean {
  try {
    wakeTts();
  } catch {
    // 수업 시작을 막지 않는다
  }
  // 범위 설정의 회화 고르기 — 문서 단위 잠금 풀기(기기 음성)를 하지 않는다(소리 출력 깨우기는 iOS 에서 원래 없음)
  if (talk && scopeSettingsOf() === true) return false;
  const synthesis = target?.speechSynthesis;
  const Utterance = target?.SpeechSynthesisUtterance;
  if (
    typeof synthesis !== "object" ||
    synthesis === null ||
    typeof Utterance !== "function"
  )
    return false;
  try {
    const utterance = new Utterance(UNLOCK_TEXT);
    utterance.volume = UNLOCK_VOLUME;
    // 부르는 자리에서 세운다(던져도 불렀을 수 있다 — 표지는 넉넉하게)
    markDeviceVoice();
    synthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/** 문서 단위 객체가 이미 있고 iOS · iPadOS WebKit 밖 기기이면 소리 출력을 깨운다(없으면 기기를 읽지도 않는다). */
export function wakeTtsOutsideIos(
  document = peekTtsWakeable(),
  isIos: () => boolean = peekTtsIos,
): void {
  if (document === undefined || isIos()) return;
  document.wake();
}
