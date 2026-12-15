// iPad 범위 안 음성 사슬 쪽(iPad Google 음성 plan 묶음 아 · 장면 ios-voice-wake, spec AC-2 = 정본 AC-31b). 회화 틀은 묶지 않고, 틀이 짓는
// 차례(묶음 마 보고 · tests/unit/tts-device-harness.ts scopeChain)대로 실제 조각을 잇는다: 바꿈 관리자 → 음성 접점(createBrowserSpeech, 가짜 인식
// 생성자 · iosAi) → 범위 안 감싸개(iosVoicePort) → 버리는 듣기 층(discardLayerFor) → 준비 기다림 감싸개(ttsGate). 문서 단위 객체
// (createTtsDocument, openWake 거짓 — 범위 안)는 실제 Web Audio(브라우저의 진짜 AudioContext)로 소리를 낸다.
// 실제 합성 · AI 호출은 없다: 합성 요청은 쪽 안의 가짜가 짧은 WAV(쪽 안에서 만든 사인파)로 답한다. 기기 저장소에도 쓰지 않는다(표지 저장소는 메모리).
// 쪽 숨김 · 보임은 진짜 탭 숨김이 아니라 document.hidden · visibilityState 를 덮고 visibilitychange 를 보내는 합성 사건이다(장면은 누름 밖에서
// window.__voice 로 부른다). 브라우저가 스스로 하는 숨김 처리(소리 출력 멈춤 · 타이머 늦춤)는 따라오지 않는다.
import { discardSettingsFrom } from "@/core/speech/discard-settings";
import { speechSettingsFrom } from "@/core/speech/listen";
import type { NameGuardPeople } from "@/core/tts/name-guard";
import { ttsClientSettingsOf, ttsSettingsFrom } from "@/core/tts/settings";
import { createBrowserSpeech } from "@/lib/speech/browser";
import {
  type DiscardSoundLine,
  type DiscardSoundNeed,
  discardLayerFor,
} from "@/lib/speech/discard-layer";
import type {
  RecognitionLike,
  SpeakOptions,
  SpeakOutcome,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import { createTtsDocument } from "@/lib/tts/document";
import { ttsGate } from "@/lib/tts/gate";
import { createIosSwitch, iosVoicePort } from "@/lib/tts/ios-voice";
import type { TtsFetched, TtsRequestBody } from "@/lib/tts/request";
import settingsSeed from "../../../../seed/settings.json";

/** 선생님 문장의 읽기 선택(틀이 넘기는 꼴 — 빠르기와 tts 칸이 있어야 AI 음성 줄이 된다). */
const SPEAK: SpeakOptions = { rate: 1, tts: { kind: "fixed", named: false } };
/**
 * 가짜 합성 응답의 늦춤(ms)과 소리(초 · 헤르츠 · 크기) — 쪽 안 값. 긴 글(LONG_TEXT_CHARS 자 이상)은 긴 소리로 답한다: 장면의
 * '읽는 중 숨김' 차례가 재생 도중에 숨김을 맞게 하려는 것이다(짧은 소리는 숨김보다 먼저 끝난다).
 */
const FAKE_TTS_DELAY_MS = 50;
const TONE = { seconds: 0.4, longSeconds: 2, rate: 24000, hz: 440, gain: 0.05 };
const LONG_TEXT_CHARS = 40;
/** 지어낸 표본 이름(실제 아이 이름이 아니다). */
const PEOPLE: NameGuardPeople = {
  callName: "Sky",
  englishName: "Sky",
  names: ["Mina", "Rio", "Tori"],
};
const KNOWN_WORDS = "hello hi how are you today is good nice great let's talk";
/** 버림 층의 자리별 대비 줄(틀이 seed 짧은 말 목록의 첫 줄을 넣는 꼴 — 쪽 글). */
const FALLBACK_LINES = {
  again: { text: "Okay, it's your turn.", sound: "short" },
  mic: { text: "Oops! Let me turn it on.", sound: "short" },
} satisfies Record<DiscardSoundNeed, DiscardSoundLine>;

const values = new Map<string, unknown>(
  (
    settingsSeed as { settings: { key: string; value: unknown }[] }
  ).settings.map((s) => [s.key, s.value]),
);
const read = (key: string) => values.get(key);
const speech = speechSettingsFrom(read);
const ttsClient = ttsClientSettingsOf(ttsSettingsFrom(read));
const discard = discardSettingsFrom(read);

/** 사인파 WAV(16비트 모노, seconds 초). 부를 때마다 새 버퍼다(decodeAudioData 가 넘긴 버퍼를 떼어 가도 다음 요청에 닿지 않게). */
function toneWav(seconds: number): ArrayBuffer {
  const samples = Math.round(seconds * TONE.rate);
  const bytes = new ArrayBuffer(44 + samples * 2);
  const v = new DataView(bytes);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  v.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, TONE.rate, true);
  v.setUint32(28, TONE.rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) {
    const s = Math.sin((2 * Math.PI * TONE.hz * i) / TONE.rate) * TONE.gain;
    v.setInt16(44 + i * 2, Math.round(s * 0x7fff), true);
  }
  return bytes;
}

const requests: TtsRequestBody[] = [];

/** 가짜 합성 끝점: 네트워크 없이 짧은 WAV 로 답한다(끊으면 aborted). */
function fakeRequest(
  body: TtsRequestBody,
  { signal }: { signal: AbortSignal },
): Promise<TtsFetched> {
  requests.push(body);
  const seconds =
    body.text.length >= LONG_TEXT_CHARS ? TONE.longSeconds : TONE.seconds;
  return new Promise<TtsFetched>((resolve) => {
    const timer = window.setTimeout(
      () => resolve({ ok: true, bytes: toneWav(seconds) }),
      FAKE_TTS_DELAY_MS,
    );
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      resolve({ ok: false, failure: "aborted" });
    });
  });
}

type Handler = ((event: Event) => void) | null;

/** 가짜 인식 생성자: 마이크를 열지 않는다. start 에 시작 · 소리 듣기 시작, stop · abort 에 끝 알림만 보낸다. */
class QuietRecognition implements RecognitionLike {
  lang = "en-US";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: Handler = null;
  onaudiostart: Handler = null;
  onsoundstart: Handler = null;
  onspeechstart: Handler = null;
  onspeechend: Handler = null;
  onsoundend: Handler = null;
  onaudioend: Handler = null;
  onnomatch: Handler = null;
  onresult: RecognitionLike["onresult"] = null;
  onerror: RecognitionLike["onerror"] = null;
  onend: Handler = null;
  start() {
    window.setTimeout(() => {
      this.onstart?.(new Event("start"));
      this.onaudiostart?.(new Event("audiostart"));
    }, 0);
  }
  stop() {
    window.setTimeout(() => this.onend?.(new Event("end")), 0);
  }
  abort() {
    this.stop();
  }
}

// ── 사슬 짓기(scopeChain 과 같은 차례) ──
const trace: SpeechTraceEntry[] = [];
const onTrace = (entry: SpeechTraceEntry) => trace.push(entry);
const reloads: string[] = [];
const memory = new Map<string, string>();
const doc = createTtsDocument({ openWake: false, request: fakeRequest });
const switcher = createIosSwitch({
  sessionId: "s-ios-voice",
  store: {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => {
      memory.set(key, value);
    },
    removeItem: (key) => {
      memory.delete(key);
    },
  },
  reload: (search) => reloads.push(search),
});
const browser = createBrowserSpeech({
  settings: speech,
  onTrace,
  recognitionCtor: QuietRecognition,
  tts: doc,
  iosAi: { switcher },
});
const port = iosVoicePort(browser, {
  path: "ai",
  doc,
  switcher,
  settings: ttsClient,
  onTrace,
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
const gate = ttsGate(layer?.port ?? port, {
  document: doc,
  settings: ttsClient,
  teacherKey: "rio",
  verdict,
  knownWords: KNOWN_WORDS,
  people: PEOPLE,
  speech,
  sessionId: "s-ios-voice",
});

// ── 쪽 숨김 · 보임 흉내 ──
let hidden = false;
Object.defineProperty(document, "hidden", {
  configurable: true,
  get: () => hidden,
});
Object.defineProperty(document, "visibilityState", {
  configurable: true,
  get: () => (hidden ? "hidden" : "visible"),
});
function setHidden(next: boolean) {
  hidden = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

type Said = {
  label: string;
  outcome: SpeakOutcome | { kind: "threw"; message: string };
};
const said: Said[] = [];

/** 선생님 문장 하나를 감싸개로 읽는다(결과는 said 에 남는다). */
function say(label: string, text: string): void {
  gate.speak(text, SPEAK).then(
    (outcome) => said.push({ label, outcome }),
    (error: unknown) =>
      said.push({
        label,
        outcome: { kind: "threw", message: String(error) },
      }),
  );
}

type VoiceWindow = Window & {
  __inStart?: boolean;
  __voice?: unknown;
};
const w = window as VoiceWindow;

/** 장면이 읽는 창(값은 직렬화할 수 있는 꼴로만 돌려준다). */
w.__voice = {
  ready: true,
  layer: layer !== null,
  device: verdict.name,
  hide: () => setHidden(true),
  show: () => setHidden(false),
  say,
  view: () => ({
    said: said.map((s) => ({ label: s.label, outcome: s.outcome })),
    requests: requests.length,
    state: doc.output.state() ?? null,
    awake: doc.isAwake(),
    waking: doc.isWaking(),
    deviceCalls: doc.deviceCalls(),
    switched: switcher.state(),
    reloads: [...reloads],
    marks: memory.size,
    traceKinds: trace.map((t) => t.kind),
  }),
};

// ── 화면: '시작!' · 숨김 · 보임 흉내 단추 ──
const root = document.getElementById("root");
if (root !== null) {
  const button = (label: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", onClick);
    root.append(b);
    return b;
  };
  // '시작!': 틀의 첫 누름과 같이 누름 처리 안에서 잠금 풀기(범위 안은 소리 출력 깨우기만) 뒤 첫 선생님 문장을 읽는다
  button("시작!", () => {
    w.__inStart = true;
    try {
      gate.unlockFromGesture();
      say("start", "Hello! How are you today?");
    } finally {
      w.__inStart = false;
    }
  });
  button("숨김 흉내", () => setHidden(true));
  button("보임 흉내", () => setHidden(false));
}
