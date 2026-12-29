// 합성 끝점 요청기(AI 음성 plan 접점 바 · 정한 것 4, 묶음 라). 문장 하나의 소리를 같은 출처의 POST /api/tts/speak 로 받는다.
// 답은 소리 바이트(200)이거나 JSON 한 줄이다. 받은 바이트는 그대로 돌려주고 기기 저장소에 쓰지 않는다(HTTP 캐시에도 두지 않는다).
// 글은 요청 본문에만 싣고 기록 · 오류 어디에도 남기지 않는다.
import type { VoiceUse } from "@/core/teacher/voice";
import type { TtsTextKind } from "@/core/tts/key";

/** 합성 끝점의 길(같은 출처). */
export const TTS_SPEAK_PATH = "/api/tts/speak";

/** 요청 본문(접점 바). 글은 정규화한 읽을 글, 빠르기는 소수 둘째 자리로 맞춘 값이다. */
export type TtsRequestBody = {
  text: string;
  use: VoiceUse;
  lang: string;
  teacher?: string;
  /** 부모가 고른 목소리 후보의 key(13절 C362). 고르지 않았으면 이 칸이 없다. */
  voice?: string;
  rate: number;
  kind: TtsTextKind;
  sessionId?: string;
};

/**
 * 요청 하나의 끝: 소리 바이트 · resting(끝점이 'AI 음성 쉬는 중'이라고 답함 — 503) · error(연결 · 서버 · 시간 넘김 · 한도 · 잘못된 요청 ·
 * 접근 오류 · 소리가 아닌 답) · aborted(부르는 쪽이 끊음 — 실패가 아니다).
 */
export type TtsFetched =
  | { ok: true; bytes: ArrayBuffer }
  | { ok: false; failure: "resting" | "error" | "aborted" };

const RESTING_STATUS = 503;
const AUDIO_TYPE = /^audio\//i;

/** 끝점에 소리 하나를 요청한다. 던지지 않는다. fetchImpl 은 시험이 넘긴다. */
export async function requestTtsAudio(
  body: TtsRequestBody,
  {
    signal,
    fetchImpl = (input, init) => fetch(input, init),
  }: {
    signal?: AbortSignal | undefined;
    fetchImpl?: (input: string, init: RequestInit) => Promise<Response>;
  } = {},
): Promise<TtsFetched> {
  try {
    const response = await fetchImpl(TTS_SPEAK_PATH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
      ...(signal === undefined ? {} : { signal }),
    });
    if (response.ok) {
      const type = response.headers.get("content-type") ?? "";
      if (!AUDIO_TYPE.test(type)) return { ok: false, failure: "error" };
      const bytes = await response.arrayBuffer();
      return bytes.byteLength > 0
        ? { ok: true, bytes }
        : { ok: false, failure: "error" };
    }
    if (response.status === RESTING_STATUS) {
      const answer: unknown = await response.json().catch(() => undefined);
      const resting =
        typeof answer === "object" &&
        answer !== null &&
        (answer as { t?: unknown }).t === "resting";
      return { ok: false, failure: resting ? "resting" : "error" };
    }
    return { ok: false, failure: "error" };
  } catch {
    return { ok: false, failure: signal?.aborted ? "aborted" : "error" };
  }
}
