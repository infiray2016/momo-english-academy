// '이 수업은 기기 음성' 표지의 읽기 · 쓰기 · 지우기(iPad AI 음성 켜기 spec 설계 7-4 · plan 접점 표 '표지 꼴', 컨트롤러 판정 — 묶음 마).
// 표지는 두 자리다: 새로 불러오는 주소의 검색 칸(voice=<까닭>)과 이 브라우저 기기 저장소의 열쇠 하나(IOS_VOICE_STORE_KEY — 세션 id · 까닭 ·
// 시각 세 칸). 기기 저장소에 닿는 코드는 이 파일 하나뿐이다(소리 · 합성 · 듣기 코드는 넣지 않는다). 꼴은 core/tts/ios-voice 의 순수 함수가
// 정한다. 저장소 접근이 던지면 삼킨다: 쓰기 · 지우기 실패는 없던 일로, 읽기 실패는 표지 없음으로 본다(주소 표지가 새로 불러오기의
// 되풀이를 막는다 — 설계 7-4).
import {
  IOS_VOICE_STORE_KEY,
  type IosSwitchWhy,
  iosVoiceMarkOf,
  iosVoiceMarkText,
  iosVoiceParamOf,
} from "@/core/tts/ios-voice";

/** 기기 저장소의 쓰는 만큼(시험이 가짜를 넘긴다). */
export type IosVoiceStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** 이 브라우저의 기기 저장소(못 쓰면 없음 — 사생활 보호 모드 등). */
function deviceStore(): IosVoiceStore | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** 지금 쪽 주소의 검색 글(브라우저가 아니면 빈 글). */
function currentSearch(): string {
  return typeof window === "undefined" ? "" : window.location.search;
}

/**
 * 그 세션의 표지(회화 틀이 처음 그릴 때 범위를 판정하기 전에 읽는다 — plan '회화 틀 이음' 1). flag 는 주소 검색 칸(새로 불러온 쪽)이나 기기
 * 저장소(나갔다 다시 연 쪽)에서 읽은 까닭이고, sw 는 주소에서 읽은 까닭만이다(새로 불러온 쪽의 첫 진짜에만 싣는 기록 칸, spec 설계 9). 주소의
 * 검색 칸은 세션 id 를 싣지 않는다: 세션 쪽 주소 길에 있으므로 그 쪽에서 읽은 값은 그 세션의 것이다. 기기 저장소의 표지는 세션 id 가 맞을
 * 때만 읽는다.
 * keep(tts.keep_ai 참 — 13절 C363)이면 기기 저장소의 표지를 읽지 않고 지운다. 주소는 resting 만 기기 음성의 표지(flag)로 읽고, 다른 까닭은 '한 번
 * 새로 불러왔다'는 뜻(sw)으로만 돌려준다.
 */
export function iosVoiceFlagOf(
  sessionId: string,
  deps: {
    search?: string;
    store?: IosVoiceStore | undefined;
    keep?: boolean;
  } = {},
): { flag: IosSwitchWhy | null; sw: IosSwitchWhy | null } {
  const sw = iosVoiceParamOf(deps.search ?? currentSearch());
  if (deps.keep === true) {
    clearIosVoiceMark({ store: deps.store });
    return { flag: sw === "resting" ? sw : null, sw };
  }
  if (sw !== null) return { flag: sw, sw };
  let text: string | null = null;
  try {
    text = (deps.store ?? deviceStore())?.getItem(IOS_VOICE_STORE_KEY) ?? null;
  } catch {
    text = null;
  }
  return { flag: iosVoiceMarkOf(text, sessionId)?.w ?? null, sw: null };
}

/** 기기 저장소에 그 세션의 표지를 쓴다(열쇠 하나 — 앞 세션의 표지는 덮인다). at 은 toISOString 꼴(Z). */
export function writeIosVoiceMark(
  sessionId: string,
  why: IosSwitchWhy,
  deps: { store?: IosVoiceStore | undefined; at?: string } = {},
): void {
  try {
    (deps.store ?? deviceStore())?.setItem(
      IOS_VOICE_STORE_KEY,
      iosVoiceMarkText({
        s: sessionId,
        w: why,
        at: deps.at ?? new Date().toISOString(),
      }),
    );
  } catch {
    // 기기 저장소를 못 씀 — 없던 일로
  }
}

/** 기기 저장소의 표지 열쇠를 지운다(못 지우면 삼킨다). */
export function clearIosVoiceMark(
  deps: { store?: IosVoiceStore | undefined } = {},
): void {
  try {
    (deps.store ?? deviceStore())?.removeItem(IOS_VOICE_STORE_KEY);
  } catch {
    // 기기 저장소를 못 씀 — 없던 일로
  }
}
