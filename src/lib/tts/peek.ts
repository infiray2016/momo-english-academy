// 이 문서에 이미 있는 문서 단위 객체의 가벼운 보기(AI 음성 묶음 라 고침 2 — 수업 목록 묶음 크기). 문서 단위 잠금 풀기(lib/speech/unlock.ts)가
// 수업 목록의 누름 안에서 소리 출력을 깨울 때 쓴다. 깨우기에 필요한 꼴만 형으로 알고 무거운 모듈(document · web-audio · request · 이름 확인 ·
// 음성 접점 · core/speech/listen)을 가져오지 않는다. 객체는 document.ts 의 ttsDocumentFor 가 만들 때 그때의 iOS 판정(core/speech/listen
// isIosWebkit — 음성 접점 · 버리는 듣기 · 마이크 감지와 같은 함수, 판정 재료는 회화 틀이 넘긴 describeDevice(deviceFacts()))과 함께 등록한다.
// 만들지 않았으면 늘 없음이다(끔 · non_ios 의 iOS · 서버 렌더).

/** 깨울 수 있는 문서 단위 객체의 몫. */
export type TtsWakeable = { wake(): void };

let registered: { document: TtsWakeable; ios: boolean } | undefined;

/** document.ts 만 부른다: 이 문서의 문서 단위 객체와 만들 때의 iOS · iPadOS WebKit 판정을 등록한다. */
export function registerTtsDocument(document: TtsWakeable, ios: boolean): void {
  registered = { document, ios };
}

/** 이미 만든 문서 단위 객체(없으면 없음 — 만들지 않는다). */
export function peekTtsWakeable(): TtsWakeable | undefined {
  return registered?.document;
}

/** 등록한 객체를 만든 기기가 iOS · iPadOS WebKit 인가(없으면 거짓 — 깨울 객체도 없다). */
export function peekTtsIos(): boolean {
  return registered?.ios ?? false;
}
