// AI 음성 기기 소리 길 시험의 공통 꾸밈(묶음 라). 가짜 Web Speech(fake-web-speech) · 가짜 소리 출력(lib/tts/fake-audio) · 가짜 합성 끝점 ·
// 가짜 화면 틀(setTimeout 으로 흉내 낸 requestAnimationFrame)을 window = globalThis 위에 둔다. 가짜 시계는 시험 파일이 켠다
// (toFake: setTimeout · clearTimeout · performance). 설계 숫자는 시험용 설정(12절 기본값)에서 읽는다.
import { vi } from "vitest";
import { discardSettingsFrom } from "@/core/speech/discard-settings";
import { speechSettingsFrom } from "@/core/speech/listen";
import {
  parseSpeechScript,
  type RecognitionRun,
  type UtteranceRun,
} from "@/core/speech/script";
import {
  type TtsClientSettings,
  ttsClientSettingsOf,
  ttsSettingsFrom,
} from "@/core/tts/settings";
import type { VoiceNoteEvent } from "@/core/tts/voice-note";
import { createBrowserSpeech } from "@/lib/speech/browser";
import {
  type DiscardLayer,
  type DiscardSoundLine,
  type DiscardSoundNeed,
  discardLayerFor,
} from "@/lib/speech/discard-layer";
import {
  type FakeSpeechRecord,
  installFakeWebSpeech,
} from "@/lib/speech/fake-web-speech";
import type { SpeechPort, SpeechTraceEntry } from "@/lib/speech/types";
import {
  createTtsDocument,
  type TtsDocument,
  type TtsLessonContext,
} from "@/lib/tts/document";
import {
  FAKE_AUDIO_DEFAULTS,
  type FakeAudioConfig,
  type FakeAudioRecord,
  installFakeAudio,
} from "@/lib/tts/fake-audio";
import { ttsGate } from "@/lib/tts/gate";
import {
  createIosSwitch,
  type IosSwitch,
  iosVoicePort,
} from "@/lib/tts/ios-voice";
import type { TtsFetched, TtsRequestBody } from "@/lib/tts/request";
import {
  type AudioContextLike,
  createTtsAudioOutput,
} from "@/lib/tts/web-audio";
import { testSettingValues } from "../fixtures/settings";

const values = testSettingValues();
export const speech = speechSettingsFrom((key) => values[key]);
/** 회화를 끝까지 AI 음성으로 읽는 설정(tts.keep_ai 참 — 13절 C363, 시드 값 그대로). */
export const ttsKeepClient: TtsClientSettings = {
  ...ttsClientSettingsOf(ttsSettingsFrom((key) => values[key])),
  keepAi: true,
};
/** 그 전 동작의 설정(tts.keep_ai 거짓 — AC-31r: 이 값을 쓰는 시험의 기대는 고치지 않는다). */
export const ttsClient: TtsClientSettings = { ...ttsKeepClient, keepAi: false };
/** 감싸개(iosVoicePort)가 받는 설정(회화 틀 talkVoiceChainOf 와 같은 꼴 — AI 음성 값 + 못 들은 듣기 값 둘). */
export const portSettings = {
  ...ttsClient,
  deafButtonMinMs: speech.deafButtonMinMs,
  deafSkipAfter: speech.deafSkipAfter,
};
export const discard = discardSettingsFrom((key) => values[key]);

/** 데스크톱 크롬(iOS 밖). */
export const DESKTOP = {
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36",
  maxTouchPoints: 0,
};
/** iPad Safari(Playwright iPad 꼴 UA). */
export const IPAD = {
  userAgent:
    "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1",
  maxTouchPoints: 5,
};

/** 화면 틀 하나의 흉내 간격(ms, 시험 값). */
export const FRAME_MS = 16;

const doc = { hidden: false };
let visibilityHandlers: (() => void)[] = [];

/** 쪽을 숨긴다(음성 접점 · 감싸개가 건 처리기를 모두 부른다). */
export function hidePage() {
  doc.hidden = true;
  for (const handler of [...visibilityHandlers]) handler();
}

/** 숨긴 쪽을 다시 보인다(같은 처리기를 부른다 — 범위 안 감싸개의 누름 밖 깨우기). */
export function showPage() {
  doc.hidden = false;
  for (const handler of [...visibilityHandlers]) handler();
}

export function installDevice(
  options: {
    device?: { userAgent: string; maxTouchPoints: number };
    utterances?: UtteranceRun[];
    recognitions?: RecognitionRun[];
    audio?: Partial<FakeAudioConfig>;
  } = {},
) {
  doc.hidden = false;
  visibilityHandlers = [];
  vi.stubGlobal("navigator", options.device ?? DESKTOP);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", {
    get hidden() {
      return doc.hidden;
    },
    addEventListener: (_type: string, fn: () => void) => {
      visibilityHandlers.push(fn);
    },
    removeEventListener: (_type: string, fn: () => void) => {
      visibilityHandlers = visibilityHandlers.filter((h) => h !== fn);
    },
  });
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) =>
    setTimeout(cb, FRAME_MS),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) =>
    clearTimeout(id),
  );
  installFakeWebSpeech(
    parseSpeechScript({
      name: "tts-device",
      source: "손으로 씀 — AI 음성 기기 소리 길 시험",
      recognitions: options.recognitions ?? [],
      synthesis: {
        voices: [
          {
            name: "Samantha",
            lang: "en-US",
            localService: true,
            default: true,
          },
        ],
        ...(options.utterances ? { utterances: options.utterances } : {}),
      },
    }),
  );
  installFakeAudio({ ...FAKE_AUDIO_DEFAULTS, ...options.audio });
}

export function cleanupDevice() {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const name of [
    "SpeechRecognition",
    "webkitSpeechRecognition",
    "speechSynthesis",
    "SpeechSynthesisUtterance",
    "__fakeSpeech",
    "AudioContext",
    "webkitAudioContext",
    "__fakeAudio",
  ])
    delete (globalThis as Record<string, unknown>)[name];
}

export const fakeSpeech = () =>
  (globalThis as unknown as { __fakeSpeech: FakeSpeechRecord }).__fakeSpeech;
export const fakeAudio = () =>
  (globalThis as unknown as { __fakeAudio: FakeAudioRecord }).__fakeAudio;

/** 가짜 합성 끝점의 답 하나: 늦게(ms) 소리 · 쉬는 중 · 오류. */
export type EndpointReply = {
  after: number;
  result: "ok" | "resting" | "error";
  /** 소리 바이트 길이(없으면 64). */
  size?: number;
};

/**
 * 가짜 합성 끝점(document 의 request 자리). plan 에 차례대로 답하고, 다 쓰면 fallback 을 되풀이한다. 받은 요청 본문을 남긴다.
 * 소리 바이트는 글과 무관한 고정 길이다(글을 담지 않는다).
 */
export function fakeEndpoint(
  plan: EndpointReply[] = [],
  fallback: EndpointReply = { after: 100, result: "ok" },
) {
  const bodies: TtsRequestBody[] = [];
  const aborted: TtsRequestBody[] = [];
  let open = 0;
  let maxOpen = 0;
  const request = (
    body: TtsRequestBody,
    { signal }: { signal: AbortSignal },
  ): Promise<TtsFetched> => {
    bodies.push(body);
    const reply = plan.shift() ?? fallback;
    open += 1;
    maxOpen = Math.max(maxOpen, open);
    return new Promise<TtsFetched>((resolve) => {
      const timer = setTimeout(() => {
        open -= 1;
        if (reply.result === "ok")
          resolve({ ok: true, bytes: new ArrayBuffer(reply.size ?? 64) });
        else resolve({ ok: false, failure: reply.result });
      }, reply.after);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        open -= 1;
        aborted.push(body);
        resolve({ ok: false, failure: "aborted" });
      });
    });
  };
  return {
    request,
    bodies,
    aborted,
    get open() {
      return open;
    },
    get maxOpen() {
      return maxOpen;
    },
  };
}

/**
 * 소리 출력의 깨어나기 흉내(C255 보완 4): 진짜 브라우저처럼 resume 을 부른 뒤 조금 있다가 깨어나거나(afterMs), 끝내 끝나지 않는다(pending —
 * 누를 수 없는 때의 크로뮴처럼 약속이 남아 있음). 가짜 소리 출력(initial suspended · resume ok)을 감싼다.
 */
export type FakeWake =
  | {
      afterMs: number;
      /** 처음 이만큼의 resume 은 끝나지 않는다(누름 없이 부른 깨우기 — 수업을 열 때의 깨워 보기). */
      ignoreFirst?: number;
    }
  | "pending";

function slowWakeContext(wake: FakeWake): AudioContextLike {
  let calls = 0;
  const Ctor = (
    globalThis as unknown as { AudioContext: new () => AudioContextLike }
  ).AudioContext;
  const inner = new Ctor();
  return {
    get state() {
      return inner.state;
    },
    get currentTime() {
      return inner.currentTime;
    },
    get destination() {
      return inner.destination;
    },
    resume() {
      if (inner.state === "running") return inner.resume();
      calls += 1;
      if (wake === "pending" || calls <= (wake.ignoreFirst ?? 0))
        return new Promise<void>(() => {});
      return new Promise<void>((resolve) => {
        setTimeout(() => {
          void inner.resume().then(resolve);
        }, wake.afterMs);
      });
    },
    decodeAudioData: (data) => inner.decodeAudioData(data),
    createBufferSource: () => inner.createBufferSource(),
  };
}

/** 가짜 끝점 · 가짜 화면 틀로 문서 단위 객체를 만든다(소리 출력은 가짜 소리 출력을 쓴다). */
export function makeDocument(
  endpoint: ReturnType<typeof fakeEndpoint>,
  options: {
    frames?: "run" | "never";
    wake?: FakeWake;
    /** 거짓이면 iPad 범위 안 객체(수업을 열 때 깨워 보지 않음 — ttsDocumentFor 의 iosScope, 묶음 라). */
    openWake?: boolean;
  } = {},
): TtsDocument {
  const wake = options.wake;
  return createTtsDocument({
    ...(options.openWake === undefined ? {} : { openWake: options.openWake }),
    request: endpoint.request,
    output: createTtsAudioOutput({
      ...(wake === undefined
        ? {}
        : { createContext: () => slowWakeContext(wake) }),
      // never: 화면 틀이 끝내 오지 않는 창(멈추거나 늦은 창 · 막힌 주 스레드)
      frame:
        options.frames === "never"
          ? () => () => {}
          : (cb) => {
              const id = setTimeout(cb, FRAME_MS);
              return () => clearTimeout(id);
            },
    }),
  });
}

export function lessonContext(
  overrides: Partial<TtsLessonContext> = {},
): TtsLessonContext {
  return {
    settings: ttsClient,
    unit: "sentence",
    sessionId: "s-1",
    ...overrides,
  };
}

// ── iPad 범위 안 사슬(iPad AI 음성 켜기 plan 묶음 마 · '회화 틀 이음' 3 의 짓는 차례) ──

/** 버림 층의 자리별 대비 줄(틀이 seed 짧은 말 목록의 첫 줄을 넣는 꼴 — 시험 글). */
export const FALLBACK_LINES = {
  again: { text: "Okay, it's your turn.", sound: "short" },
  mic: { text: "Oops! Let me turn it on.", sound: "short" },
} satisfies Record<DiscardSoundNeed, DiscardSoundLine>;

/**
 * 기기 음성(speechSynthesis)의 speak · cancel 호출을 센다(가짜 읽기는 cancel 을 세지 않는다 — 묶음 마 검토 I-1). installDevice 뒤에
 * 부르고, 부른 뒤의 호출만 센다. 원래 동작은 그대로 지나간다.
 */
export function synthCalls() {
  const synth = window.speechSynthesis;
  return {
    speak: vi.spyOn(synth, "speak"),
    cancel: vi.spyOn(synth, "cancel"),
  };
}

/** 가짜 소리 출력의 재우기 · 닫기 셈(범위 안 수업 동안 0 이어야 한다 — spec 설계 2). */
export function audioSleeps(): { suspends: number; closes: number } {
  const record = fakeAudio();
  return { suspends: record.suspends, closes: record.closes };
}

export type ScopeChain = {
  doc: TtsDocument;
  endpoint: ReturnType<typeof fakeEndpoint>;
  switcher: IosSwitch;
  /** 새로 불러온 주소 검색 글(?voice=<까닭>). */
  reloads: string[];
  /** 화면이 알린 일(keep 일 때 — 목소리 기록 onVoice). */
  voice: VoiceNoteEvent[];
  /** 기기 저장소에 쓴 [열쇠, 글]. */
  stored: [string, string][];
  /** 음성 접점 · 감싸개 · 층이 같은 통로에 남긴 기록. */
  trace: SpeechTraceEntry[];
  /** 사슬을 지은 뒤의 기기 음성 speak · cancel 호출(synthCalls). */
  synth: ReturnType<typeof synthCalls>;
  browser: SpeechPort;
  port: SpeechPort;
  layer: DiscardLayer;
  /** 회화 틀이 쓰는 맨 위(감싸개 gate). */
  gate: ReturnType<typeof ttsGate>;
};

/**
 * 범위 안 사슬을 짓는다(회화 틀 이음 3 의 차례): 문서 단위 객체(수업을 열 때 깨우지 않음) → 바꿈 관리자 → 음성 접점(iosAi) → 범위 안
 * 감싸개(path ai) → 버림 층(startedOnAudio) → 준비 기다림 감싸개(gate). iPad 판정 · 가짜 Web Speech · 가짜 소리 출력 · 가짜 합성 끝점을 쓴다.
 * 새로 불러오기와 기기 저장소는 적기만 한다. keep 이면 tts.keep_ai 참의 사슬이다(13절 C363).
 */
export function scopeChain(
  options: {
    recognitions?: RecognitionRun[];
    utterances?: UtteranceRun[];
    audio?: Partial<FakeAudioConfig>;
    endpoint?: ReturnType<typeof fakeEndpoint>;
    wake?: FakeWake;
    keep?: boolean;
  } = {},
): ScopeChain {
  const client = options.keep === true ? ttsKeepClient : ttsClient;
  const voice: VoiceNoteEvent[] = [];
  const keep =
    options.keep === true
      ? { keepAi: true, onVoice: (n: VoiceNoteEvent) => voice.push(n) }
      : {};
  installDevice({
    device: IPAD,
    ...(options.recognitions ? { recognitions: options.recognitions } : {}),
    ...(options.utterances ? { utterances: options.utterances } : {}),
    ...(options.audio ? { audio: options.audio } : {}),
  });
  const synth = synthCalls();
  const endpoint = options.endpoint ?? fakeEndpoint();
  const document = makeDocument(endpoint, {
    openWake: false,
    ...(options.wake === undefined ? {} : { wake: options.wake }),
  });
  const reloads: string[] = [];
  const stored: [string, string][] = [];
  const switcher = createIosSwitch({
    sessionId: "s-1",
    store: {
      getItem: () => null,
      setItem: (key, value) => {
        stored.push([key, value]);
      },
      removeItem: () => {},
    },
    reload: (search) => reloads.push(search),
    keep: options.keep === true,
  });
  const trace: SpeechTraceEntry[] = [];
  const onTrace = (entry: SpeechTraceEntry) => trace.push(entry);
  const browser = createBrowserSpeech({
    settings: speech,
    onTrace,
    tts: document,
    iosAi: { switcher },
    ...keep,
  });
  const port = iosVoicePort(browser, {
    path: "ai",
    doc: document,
    switcher,
    settings: { ...portSettings, ...client },
    onTrace,
    ...keep,
  });
  const verdict = browser.device();
  const layer = discardLayerFor(port, {
    discard,
    speech,
    verdict,
    fallbackLines: FALLBACK_LINES,
    onTrace,
    startedOnAudio: { waitMs: ttsClient.iosOpenWaitMs },
  });
  if (layer === null) throw new Error("범위 안 사슬에 층이 없다");
  const gate = ttsGate(layer.port, {
    document,
    settings: client,
    teacherKey: "rio",
    verdict,
    speech,
    sessionId: "s-1",
  });
  return {
    doc: document,
    endpoint,
    switcher,
    reloads,
    voice,
    stored,
    trace,
    synth,
    browser,
    port,
    layer,
    gate,
  };
}

/** 범위 밖 iPad 의 지금 사슬(문서 단위 객체 없음 · 음성 접점 → 버림 층, started 지금처럼) — 범위 안과 견줄 때 쓴다. */
export function plainIpadChain(
  options: {
    recognitions?: RecognitionRun[];
    utterances?: UtteranceRun[];
  } = {},
): { browser: SpeechPort; layer: DiscardLayer; trace: SpeechTraceEntry[] } {
  installDevice({
    device: IPAD,
    ...(options.recognitions ? { recognitions: options.recognitions } : {}),
    ...(options.utterances ? { utterances: options.utterances } : {}),
  });
  const trace: SpeechTraceEntry[] = [];
  const onTrace = (entry: SpeechTraceEntry) => trace.push(entry);
  const browser = createBrowserSpeech({ settings: speech, onTrace });
  const layer = discardLayerFor(browser, {
    discard,
    speech,
    verdict: browser.device(),
    fallbackLines: FALLBACK_LINES,
    onTrace,
  });
  if (layer === null) throw new Error("범위 밖 사슬에 층이 없다");
  return { browser, layer, trace };
}
