// AI 음성 e2e 도우미(읽어 주기 AI 음성 plan 정한 것 9 · 증명 AC-28a · AC-28e · AC-28k · AC-28m · AC-28n, 묶음 마). 가짜 합성 끝점은 page.route 로
// /api/tts/speak 를 가로채 요청 본문을 모으고(글 · 쓰임 · 선생님 키 · 갈래) 차례마다 늦게 답함 · 실패 · '쉬는 중'을 정한다. 가짜 소리 출력은
// src/lib/tts/fake-audio installFakeAudio 를 초기 스크립트로 넣어 window.__fakeAudio 를 읽는다(묶음 라 보고 '통합 · e2e'). 실제 Google 과
// 서버 합성 끝점(묶음 다)은 부르지 않는다. 기기 판정은 데스크톱 사용자 에이전트로 iOS 밖이 되게 한다(e2e 기본 기기는 iPad 꼴이라 tts.mode
// non_ios 에서 AI 음성이 켜지지 않는다 — core/tts/mode ttsOnDevice · core/speech/listen isIosWebkit).
// iPad Google 음성(iPad AI 음성 켜기 plan 묶음 사 · 증명 표의 e2e): 쪽 불러오기 셈(load), 문서마다의 기록(떠날 때 세션 저장소에 남김 — 새로
// 불러오면 window 기록이 비므로), '이 수업은 기기 음성' 표지(기기 저장소), 새로 불러온 쪽(주소에 voice=)에만 다른 음성 대본, 요청을 그때의
// 쪽 불러오기 차례로 묶음. 앱 코드는 바꾸지 않는다.
import type { Page, Route } from "@playwright/test";
import type { SpeechScript } from "../../src/core/speech/script";
import { IOS_VOICE_STORE_KEY } from "../../src/core/tts/ios-voice";
import { installFakeWebSpeech } from "../../src/lib/speech/fake-web-speech";
import {
  FAKE_AUDIO_DEFAULTS,
  type FakeAudioConfig,
  type FakeAudioRecord,
  installFakeAudio,
} from "../../src/lib/tts/fake-audio";

/** 회화 틀이 읽는 켜고 끄는 키(core/tts/settings TTS_MODE_KEY 와 같은 글). */
export const TTS_MODE_KEY = "tts.mode";
/** 회화를 끝까지 AI 음성으로 읽는 스위치(core/tts/settings, 13절 C363). */
export const TTS_KEEP_KEY = "tts.keep_ai";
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
  voice?: string;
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

/** 가짜 소리 출력의 동작을 도중에 바꾼다(다음 동작부터 따른다 — 깨지 않음 · 다시 깸). */
export async function setFakeAudio(
  page: Page,
  config: Partial<FakeAudioConfig>,
): Promise<void> {
  await page.evaluate((next) => {
    const w = window as unknown as { __fakeAudio: FakeAudioRecord };
    Object.assign(w.__fakeAudio.config, next);
  }, config);
}

/**
 * 다음 재생 n 번은 시계가 멈춰 소리가 나지 않고(출력이 죽음), 그 뒤 재생부터 다시 돈다. 재생 시작 기록(starts)에 한 번만 끼어들고, 남은 횟수는 기록
 * 객체에 두어 다시 부르면 횟수만 바꾼다.
 */
export async function failNextStarts(page: Page, n: number): Promise<void> {
  await page.evaluate((times) => {
    const record = (
      window as unknown as {
        __fakeAudio: FakeAudioRecord & { failLeft?: number };
      }
    ).__fakeAudio;
    const hooked = record.failLeft !== undefined;
    record.failLeft = times;
    if (hooked) return;
    const push = record.starts.push.bind(record.starts);
    record.starts.push = (...at: number[]) => {
      const left = record.failLeft ?? 0;
      record.config.clock = left > 0 ? "stuck" : "runs";
      record.failLeft = Math.max(0, left - 1);
      return push(...at);
    };
  }, n);
}

/** 기기 음성이 실제로 읽은 글(소리 없는 잠금 풀기 글은 뺀다). */
export async function deviceSpoken(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (
      window as unknown as { __fakeSpeech: { spoken: string[] } }
    ).__fakeSpeech.spoken.filter((text) => text.trim() !== ""),
  );
}

/** 기기 저장소(Cache Storage)의 이름 목록(AC-28m — 받은 소리를 기기 저장소에 쓰지 않는다). */
export async function cacheStorageNames(page: Page): Promise<string[]> {
  return page.evaluate(async () =>
    typeof caches === "undefined" ? [] : await caches.keys(),
  );
}

// ── iPad Google 음성(묶음 사) ──

/** 회화 턴 요청 길(lib/talk-stream TALK_TURN_PATH — 화면 묶음을 가져오지 않으려 다시 적는다). */
const TALK_TURN_PATH = "/api/talk/turn";

/** 쪽 불러오기(문서 load) 셈. 쪽을 열기 전에 건다. count 는 지금까지의 수(첫 goto 가 1). */
export function trackLoads(page: Page): { count(): number; urls: string[] } {
  const urls: string[] = [];
  page.on("load", () => urls.push(page.url()));
  return { count: () => urls.length, urls };
}

/**
 * 그 요청이 나간 때의 쪽 불러오기 차례(1 부터) — 합성 요청 · 회화 턴 요청을 문서마다 센다. at 은 시험 쪽이 요청 사건을 받은 벽시계(ms —
 * 표지 시각과 견줄 때 쓴다. 쪽이 보낸 때보다 조금 늦다).
 */
export type DocRequest = { doc: number; at: number; text?: string };

/**
 * 합성 요청 · 회화 턴 요청을 그때의 쪽 불러오기 차례로 모은다(trackLoads 와 함께 쪽을 열기 전에 건다). 합성 요청은 글도 싣는다(가로챈 길도
 * request 사건은 난다).
 */
export function requestsByDoc(
  page: Page,
  loads: { count(): number },
): { tts: DocRequest[]; turns: DocRequest[] } {
  const tts: DocRequest[] = [];
  const turns: DocRequest[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    const path = new URL(request.url()).pathname;
    if (path === TTS_SPEAK_PATH) {
      let text: string | undefined;
      try {
        text = (JSON.parse(request.postData() ?? "{}") as { text?: string })
          .text;
      } catch {
        text = undefined;
      }
      tts.push({
        doc: loads.count(),
        at: Date.now(),
        ...(text === undefined ? {} : { text }),
      });
    }
    if (path === TALK_TURN_PATH)
      turns.push({ doc: loads.count(), at: Date.now() });
  });
  return { tts, turns };
}

/** 떠난 문서 하나의 기록(pagehide 때). */
export type DocRecord = {
  url: string;
  /** 그 문서의 performance.timeOrigin(ms — 소리 출력 재생 시각을 벽시계로 바꾼다). */
  origin: number;
  spoken: string[];
  /** 그 문서의 speechSynthesis.cancel 호출 수(가짜 음성은 세지 않아 이 스크립트가 감싸 센다). */
  cancels: number;
  audio: {
    contexts: number;
    starts: number[];
    sounded: number;
    suspends: number;
    closes: number;
  } | null;
};

/**
 * 쪽 시작 스크립트: speechSynthesis.cancel 을 감싸 그 문서의 호출 수를 window.__synthCancels 에 세고(가짜 음성 스크립트 뒤에 넣는다 — 그
 * 객체를 감싼다), 문서가 떠날 때(pagehide — 새로 불러오기 · 주소 바꿈) 그 문서의 가짜 음성 읽은 글 · cancel 수 · 가짜 소리 출력 기록을 세션
 * 저장소에 쌓는다. 밖 이름을 쓰지 않는다(Playwright 가 함수 글을 옮긴다).
 */
export function installDocRecords(): void {
  const counted = window as unknown as { __synthCancels: number };
  counted.__synthCancels = 0;
  const synth = window.speechSynthesis as SpeechSynthesis | undefined;
  if (synth) {
    const cancel = synth.cancel.bind(synth);
    synth.cancel = () => {
      counted.__synthCancels += 1;
      cancel();
    };
  }
  window.addEventListener("pagehide", () => {
    const w = window as unknown as {
      __synthCancels?: number;
      __fakeSpeech?: { spoken: string[] };
      __fakeAudio?: {
        contexts: number;
        starts: number[];
        sounded: number;
        suspends: number;
        closes: number;
      };
    };
    const key = "__momoDocRecords";
    const list = JSON.parse(sessionStorage.getItem(key) ?? "[]") as unknown[];
    const audio = w.__fakeAudio;
    list.push({
      url: location.href,
      origin: performance.timeOrigin,
      spoken: [...(w.__fakeSpeech?.spoken ?? [])],
      cancels: w.__synthCancels ?? 0,
      audio: audio
        ? {
            contexts: audio.contexts,
            starts: [...audio.starts],
            sounded: audio.sounded,
            suspends: audio.suspends,
            closes: audio.closes,
          }
        : null,
    });
    sessionStorage.setItem(key, JSON.stringify(list));
  });
}

/** 지금 문서의 speechSynthesis.cancel 호출 수(installDocRecords 를 넣은 쪽). */
export async function synthCancels(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as { __synthCancels?: number }).__synthCancels ?? 0,
  );
}

/** 떠난 문서들의 기록(떠난 차례대로). */
export async function docRecords(page: Page): Promise<DocRecord[]> {
  return page.evaluate(
    () =>
      JSON.parse(
        sessionStorage.getItem("__momoDocRecords") ?? "[]",
      ) as DocRecord[],
  );
}

/** '이 수업은 기기 음성' 기기 저장소 표지(없으면 null — 값 꼴 { s, w, at }). */
export async function iosVoiceMarkOf(
  page: Page,
): Promise<{ s: string; w: string; at: string } | null> {
  const text = await page.evaluate(
    (key) => localStorage.getItem(key),
    IOS_VOICE_STORE_KEY,
  );
  return text === null ? null : (JSON.parse(text) as never);
}

/**
 * 새로 불러온 쪽(주소 검색 칸에 voice= 가 있는 쪽)에만 다른 가짜 음성 대본을 건다(speechPage 의 대본 뒤에 넣어 덮는다). 대본은 문서마다 처음부터
 * 다시 돌므로 바뀐 쪽의 듣기를 따로 적는다.
 */
export async function installSwitchedSpeech(
  page: Page,
  script: SpeechScript,
): Promise<void> {
  await page.addInitScript({
    content: `if (new URLSearchParams(location.search).has("voice")) (${installFakeWebSpeech.toString()})(${JSON.stringify(script)});`,
  });
}

/**
 * 쪽 시작 스크립트: 가짜 소리 출력(installFakeAudio)이 만든 소리 출력을 window.__audioContexts 에 모은다(installTts 뒤에 넣는다 — 그 생성자를
 * 감싼다). 시험이 OS 의 멈춤(iOS 가 숨긴 쪽의 소리 출력을 멈춤)을 흉내 낼 때 쓴다(interruptAudio). 밖 이름을 쓰지 않는다.
 */
export function installAudioHandles(): void {
  const w = window as unknown as {
    AudioContext?: new () => unknown;
    __audioContexts: unknown[];
  };
  w.__audioContexts = [];
  const Made = w.AudioContext;
  if (Made === undefined) return;
  w.AudioContext = function Handled() {
    const made = new Made();
    w.__audioContexts.push(made);
    return made;
  } as unknown as new () => unknown;
}

/**
 * OS 가 숨긴 쪽의 소리 출력을 멈춘 것처럼 마지막 소리 출력을 재운다(가짜는 숨겨도 running 이라 다시 보일 때 깨울 것이 없다 — 앱의 깨우기는
 * running 이 아닐 때만 resume 을 부른다). 가짜 기록의 suspends 에 하나가 더해진다(시험이 낸 재우기).
 */
export async function interruptAudio(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const list = (
      window as unknown as { __audioContexts?: { suspend(): Promise<void> }[] }
    ).__audioContexts;
    await list?.at(-1)?.suspend();
  });
}
