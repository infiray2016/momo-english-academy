// 문서 메모리 표지(iPad AI 음성 켜기 spec 설계 6 (나) · plan 접점 표 '문서 표지', 13절 C262 · C263). 이 문서(쪽을 불러온 뒤 새로 불러올
// 때까지)에서 '기기 음성을 부름' · '범위 설정에서 회화를 엶' · '떠나는 중'이 섰는지와 범위 설정 참거짓을 모듈 메모리에만 둔다. 새로 불러오면 모두 없어진다
// (그 세션의 '이 수업은 기기 음성' 표지는 기기 저장소 · 주소에 따로 남는다 — lib/tts/ios-voice). 가져오는 모듈이 없고 기기 저장소를 쓰지 않는다.
// 표지는 세우기만 하고 내리지 않는다(범위 설정은 아이 화면 틀이 그릴 때마다 다시 등록하고, 다음 수업의 누름 표지는 읽으면 내려간다).

let deviceVoice = false;
let scopeTalk = false;
let scopeSettings: boolean | undefined;
let leaving = false;

/** 이 문서가 기기 음성(speechSynthesis.speak)을 불렀다 — 부르는 세 자리(음성 접점 speak 두 자리 · 문서 단위 잠금 풀기)가 세운다. */
export function markDeviceVoice(): void {
  deviceVoice = true;
}

/** 이 문서가 기기 음성을 부른 적이 있는가(범위 안 수업의 조건 · 회화로 들어갈 때 새로 불러오기, 설계 6 (1) · (2)). */
export function deviceVoiceCalled(): boolean {
  return deviceVoice;
}

/** 범위 설정인 iPad 에서 이 문서가 회화 세션 쪽을 그렸다(범위 안 · 바뀐 · 그 밖 기기 음성 수업 모두 — 회화 틀이 세운다). */
export function markScopeTalk(): void {
  scopeTalk = true;
}

/** 이 문서가 범위 설정에서 회화를 열었는가(회화 세션 쪽을 떠날 때 새로 불러오기, 설계 6 (3)). */
export function scopeTalkOpened(): boolean {
  return scopeTalk;
}

/** 범위 설정 참거짓을 둔다(아이 화면 틀의 표지 조각이 기기 판정과 설정 두 키로 정해 등록 — 회화 고르기 누름 규칙, 설계 6 (4)). */
export function registerScopeSettings(on: boolean): void {
  scopeSettings = on;
}

/** 등록된 범위 설정. 아직 등록되지 않았으면(아이 화면 틀 밖 · 그리기 전) 없음. */
export function scopeSettingsOf(): boolean | undefined {
  return scopeSettings;
}

let sessionFromLevel: number | undefined;

/** tts.session_from_level 을 둔다(범위 설정과 같은 조각이 등록 — 수업 카드의 누름이 읽음, 13절 C378 (2)). */
export function registerSessionFromLevel(level: number | undefined): void {
  sessionFromLevel = level;
}

/** 등록된 tts.session_from_level. 행이 없거나 아직 등록되지 않았으면 없음(걸지 않음). */
export function sessionFromLevelOf(): number | undefined {
  return sessionFromLevel;
}

let googleSession: string | undefined;
let nextOnGoogle = false;

/** 이 문서가 iPad 에서 Google 소리 길로 연 말하기 · 쓰기 세션(그 결과 화면도 같은 소리로 읽음). 마지막 것만 둔다(13절 C378 (2)). */
export function markGoogleSession(sessionId: string): void {
  googleSession = sessionId;
}

/** 그 세션. 자기 결과로 갈 때 새로 불러오지 않는 것과, 기기 음성으로 열 때 새로 불러오는 것이 읽는다. */
export function googleSessionOf(): string | undefined {
  return googleSession;
}

/** 누름이 Google 길로 열릴 세션의 소리 출력을 깨웠다(session-wake). 결과에서 그 세션으로 갈 때 새로 불러오면 누름이 사라진다. */
export function markNextOnGoogle(): void {
  nextOnGoogle = true;
}

/** 그 표지를 읽고 내린다(지킴 조각이 세션 길에 닿을 때마다 부른다). */
export function takeNextOnGoogle(): boolean {
  const on = nextOnGoogle;
  nextOnGoogle = false;
  return on;
}

/** 지킴 조각(components/doc-boundary-guard)이 이 문서를 새로 불러오기 직전에 세운다(회화 세션 길을 떠남, 설계 6 (3)). */
export function markLeaving(): void {
  leaving = true;
}

/** 이 문서가 새로 불러오는 중인가 — 회화 틀은 떠나는 문서에서 AI 음성 사슬 · 미리 받기를 만들지 않는다(검토 review-ba 조건 1). */
export function docLeaving(): boolean {
  return leaving;
}
