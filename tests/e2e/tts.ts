// AI 음성 e2e 도우미(읽어 주기 AI 음성 plan 정한 것 9 · 증명 AC-28a · AC-28e · AC-28k · AC-28m · AC-28n, 묶음 마). 가짜 합성 끝점은 page.route 로
// /api/tts/speak 를 가로채 요청 본문을 모으고(글 · 쓰임 · 선생님 키 · 갈래) 차례마다 늦게 답함 · 실패 · '쉬는 중'을 정한다. 가짜 소리 출력은
// src/lib/tts/fake-audio installFakeAudio 를 초기 스크립트로 넣어 window.__fakeAudio 를 읽는다(묶음 라 보고 '통합 · e2e'). 실제 Google 과
// 서버 합성 끝점(묶음 다)은 부르지 않는다. 기기 판정은 데스크톱 사용자 에이전트로 iOS 밖이 되게 한다(e2e 기본 기기는 iPad 꼴이라 tts.mode
// non_ios 에서 AI 음성이 켜지지 않는다 — core/tts/mode ttsOnDevice · core/speech/listen isIosWebkit).
import type { Page, Route } from "@playwright/test";
import {
  FAKE_AUDIO_DEFAULTS,
  type FakeAudioConfig,
  type FakeAudioRecord,
  installFakeAudio,
} from "../../src/lib/tts/fake-audio";

/** 회화 틀이 읽는 켜고 끄는 키(core/tts/settings TTS_MODE_KEY 와 같은 글). */
export const TTS_MODE_KEY = "tts.mode";
/** 합성 끝점 길(lib/tts/request — 서버 src/app/api/tts/speak/route.ts). */
export const TTS_SPEAK_PATH = "/api/tts/speak";
/** iOS 밖 기기 판정(Windows Chrome — core/speech/device platformOf, talk-discard.spec 의 데스크톱 판정과 같은 글). */
export const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
/** 가짜 소리 길이(ms, 시험 값 — 수업이 빨리 흐르게). */
const FAKE_SOUND_MS = 200;
/** 가짜 소리 바이트(내용은 보지 않는다 — 가짜 소리 출력은 길이만 본다). */
const FAKE_BYTES = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);

/** 가짜 합성 끝점이 받은 요청 하나(plan 접점 바의 본문 칸). */
export type TtsRequestSeen = {
  text: string;
  use: string;
  lang: string;
  teacher?: string;
  rate: number;
  kind: "fixed" | "named" | "made";
  sessionId?: string;
};

/** 요청 하나의 답: 소리(늦춤 ms) · '쉬는 중' · 오류. */
export type TtsAnswer =
  | { kind: "audio"; delayMs?: number }
  | { kind: "resting" }
  | { kind: "error" };

/**
 * 가짜 소리 출력과 가짜 합성 끝점을 그 쪽에 건다(쪽을 열기 전에 부른다). answer 는 요청마다 답을 고른다(기본은 곧바로 소리). 돌려준 배열에
 * 받은 요청이 차례대로 쌓인다.
 */
export async function installTts(
  page: Page,
  {
    audio = {},
    answer = () => ({ kind: "audio" }),
  }: {
    audio?: Partial<FakeAudioConfig>;
    answer?: (request: TtsRequestSeen, index: number) => TtsAnswer;
  } = {},
): Promise<TtsRequestSeen[]> {
  await page.addInitScript(installFakeAudio, {
    ...FAKE_AUDIO_DEFAULTS,
    durationMs: FAKE_SOUND_MS,
    ...audio,
  });
  const seen: TtsRequestSeen[] = [];
  await page.route(`**${TTS_SPEAK_PATH}`, async (route: Route) => {
    const body = route.request().postDataJSON() as TtsRequestSeen;
    const index = seen.length;
    seen.push(body);
    const reply = answer(body, index);
    if (reply.kind === "resting") {
      await route.fulfill({ status: 503, json: { t: "resting" } });
      return;
    }
    if (reply.kind === "error") {
      await route.fulfill({ status: 502, json: { t: "error" } });
      return;
    }
    if (reply.delayMs)
      await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
    await route
      .fulfill({ status: 200, contentType: "audio/mpeg", body: FAKE_BYTES })
      .catch(() => {
        // 기기가 요청을 끊었으면(가져오는 중 누름 · 쪽 닫힘) 답하지 못해도 된다
      });
  });
  return seen;
}

/** 가짜 소리 출력의 기록(만든 소리 출력 수 · 재생 시작 · 소리 난 수). 소리 출력을 만들지 않았으면 기록 그대로 0. */
export async function fakeAudioRecord(page: Page): Promise<FakeAudioRecord> {
  return page.evaluate(
    () => (window as unknown as { __fakeAudio: FakeAudioRecord }).__fakeAudio,
  );
}

/** 기기 저장소(Cache Storage)의 이름 목록(AC-28m — 받은 소리를 기기 저장소에 쓰지 않는다). */
export async function cacheStorageNames(page: Page): Promise<string[]> {
  return page.evaluate(async () =>
    typeof caches === "undefined" ? [] : await caches.keys(),
  );
}
