// 음성 접점의 AI 음성 이음(AI 음성 plan 묶음 라 · 정한 것 2, spec 설계 3 '발화 감시' (2) · (3) · 설계 4 '접점이 지킬 약속', 정본 AC-28g ·
// AC-28h (가) · AC-28n). 문서 단위 객체가 없으면(tts.mode off · iOS) 읽기 · 기록이 고치기 전과 같다. 있으면 감싸개가 걸어 둔 소리를
// 찾아 Web Audio 로 내고, 풀기 · 시작 실패는 같은 호출 안에서 그 문장을 처음부터 기기 음성으로 읽는다(들려주지 못함이 아니다).
// 가짜 Web Speech · 가짜 소리 출력 · 가짜 시계로 돌린다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));
// 문서 메모리 표지는 모듈 메모리라 시험마다 새로 세려고 대역으로 둔다(부른 자리만 본다)
const marks = vi.hoisted(() => ({ markDeviceVoice: vi.fn() }));
vi.mock("@/lib/tts/doc-marks", () => marks);

import type { TtsLineResult } from "@/core/tts/path";
import { createBrowserSpeech } from "@/lib/speech/browser";
import type {
  SpeakOutcome,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import type { TtsDocument, TtsLine } from "@/lib/tts/document";
import { createIosSwitch, type IosSwitch } from "@/lib/tts/ios-voice";
import {
  cleanupDevice,
  fakeAudio,
  fakeEndpoint,
  fakeSpeech,
  hidePage,
  IPAD,
  installDevice,
  lessonContext,
  makeDocument,
  speech,
  synthCalls,
  ttsClient,
  ttsKeepClient,
} from "./tts-device-harness";

const LINE: TtsLine = {
  text: "Hello, how are you today?",
  use: "teacher_en",
  lang: "en-US",
  teacher: "mina",
  rate: 1,
  kind: "fixed",
};

function openPort(tts?: TtsDocument) {
  const trace: SpeechTraceEntry[] = [];
  const port = createBrowserSpeech({
    settings: speech,
    onTrace: (entry) => trace.push(entry),
    ...(tts === undefined ? {} : { tts }),
  });
  return { port, trace };
}

/** 문서 단위 객체를 열고 LINE 의 소리를 받아 둔다. */
async function readyDocument(frames: "run" | "never" = "run") {
  const endpoint = fakeEndpoint();
  const doc = makeDocument(endpoint, { frames });
  doc.beginLesson(lessonContext());
  doc.prefetch(LINE);
  await vi.advanceTimersByTimeAsync(200);
  expect(doc.peekReady(LINE)).toBe(true);
  return { doc, endpoint };
}

/** 감싸개처럼 소리를 걸고 읽는다. */
function speakArmed(port: SpeechPort, doc: TtsDocument, onStart?: () => void) {
  const paths: TtsLineResult[] = [];
  doc.arm(LINE.text, {
    path: "ai",
    line: LINE,
    calledAt: performance.now(),
    onPath: (r) => paths.push(r),
  });
  let outcome: SpeakOutcome | undefined;
  const done = port
    .speak(LINE.text, { rate: 1, pitch: 1.08, ...(onStart ? { onStart } : {}) })
    .then((o) => {
      outcome = o;
      return o;
    });
  return { paths, done, outcome: () => outcome };
}

const withoutAt = (trace: SpeechTraceEntry[]) =>
  trace.map(({ at: _at, ...rest }) => rest);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  marks.markDeviceVoice.mockClear();
});
afterEach(() => cleanupDevice());

describe("문서 단위 객체가 없으면 고치기 전과 같다(AC-28h (가) · AC-28n)", () => {
  async function script(port: SpeechPort) {
    port.unlockFromGesture();
    const first = await (async () => {
      const p = port.speak("Hello there.", { rate: 0.9, pitch: 1.08 });
      await vi.advanceTimersByTimeAsync(5000);
      return p;
    })();
    const cut = port.speak("Second line.", { rate: 0.9 });
    port.cancelSpeaking();
    const state = port.synthState?.();
    return { first, cut: await cut, state };
  }

  it("AC-28n 문서 단위 객체 없이 만든 접점은 소리 출력을 만들지 않고, 대신 음성 표지만 걸린 읽기와 기록 · 결과 · 발화가 같다(기록 칸 path · why 없음)", async () => {
    installDevice();
    const plain = openPort();
    const a = await script(plain.port);
    const spokenPlain = [...fakeSpeech().spoken];
    expect(fakeAudio().contexts).toBe(0);
    expect(
      plain.trace.some(
        (e) => e.kind === "speak" && ("path" in e || "why" in e),
      ),
    ).toBe(false);
    cleanupDevice();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });

    // 문서 단위 객체는 있으나 감싸개가 '이 판에서 AI 음성으로 읽지 않는 줄(plain)'로 건 읽기
    installDevice();
    const doc = makeDocument(fakeEndpoint());
    const linked = openPort(doc);
    doc.arm("Hello there.", { path: "plain" });
    doc.arm("Second line.", { path: "plain" });
    const b = await script(linked.port);
    expect(b).toEqual(a);
    expect(fakeSpeech().spoken).toEqual(spokenPlain);
    expect(withoutAt(linked.trace)).toEqual(withoutAt(plain.trace));
  });

  it("AC-28h 문서 단위 객체가 없으면 같은 글을 받아 둔 소리가 있어도 찾지 않고 기기 음성으로 읽는다", async () => {
    installDevice();
    await readyDocument();
    const { port } = openPort();
    const p = port.speak(LINE.text, { rate: 1 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual({ kind: "ended", heard: "played" });
    expect(fakeSpeech().spoken).toContain(LINE.text);
    expect(fakeAudio().starts).toEqual([]);
  });
});

describe("받아 온 소리 읽기(AC-28g)", () => {
  it("AC-28g 걸린 소리는 Web Audio 로 내고 시작 알림 · 끝 알림 뒤 들려줌이다. 기기 음성은 부르지 않고 기록에 길 · 두 시각이 남는다", async () => {
    installDevice();
    const { doc } = await readyDocument();
    const { port, trace } = openPort(doc);
    const onStart = vi.fn();
    const run = speakArmed(port, doc, onStart);
    await vi.advanceTimersByTimeAsync(50);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(port.synthState?.()).toEqual({ speaking: true, pending: false });
    await vi.advanceTimersByTimeAsync(2000);
    expect(await run.done).toEqual({ kind: "ended", heard: "played" });
    expect(run.paths).toEqual([{ path: "ai" }]);
    expect(fakeSpeech().spoken).not.toContain(LINE.text);
    expect(fakeAudio().sounded).toBe(1);
    const speak = trace.find((e) => e.kind === "speak");
    expect(speak).toMatchObject({ path: "ai" });
    expect(speak && "calledAt" in speak && "receivedAt" in speak).toBe(true);
    expect(
      trace.filter((e) => e.kind === "speak-event").map((e) => e.type),
    ).toEqual(["start", "end"]);
    expect(port.synthState?.()).toEqual({ speaking: false, pending: false });
  });

  it("AC-28g 받은 바이트는 그대로 남아 같은 줄을 다시 들을 수 있다(풀기는 사본을 넘긴다)", async () => {
    installDevice();
    const { doc, endpoint } = await readyDocument();
    const { port } = openPort(doc);
    for (let i = 0; i < 2; i += 1) {
      const run = speakArmed(port, doc);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await run.done).toEqual({ kind: "ended", heard: "played" });
    }
    expect(fakeAudio().decodes).toEqual([64, 64]);
    expect(endpoint.bodies).toHaveLength(1);
  });

  it("AC-28g 풀지 못하면 소리 없이 같은 호출 안에서 그 문장을 처음부터 기기 음성으로 읽고 '들려주지 못함'이 아니다", async () => {
    installDevice({ audio: { decode: "fail" } });
    const { doc } = await readyDocument();
    const { port, trace } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await run.done).toEqual({ kind: "ended", heard: "played" });
    expect(run.paths).toEqual([{ path: "device", why: "decode" }]);
    expect(fakeAudio().sounded).toBe(0);
    expect(fakeSpeech().spoken).toEqual([LINE.text]);
    expect(
      trace.filter((e) => e.kind === "speak").map((e) => [e.path, e.why]),
    ).toEqual([
      ["ai", undefined],
      ["device", "decode"],
    ]);
    expect(doc.deviceCalls()).toBe(1);
  });

  it("AC-28g 재생을 부른 뒤 tts.start_timeout_ms 안에 시계가 나아가지 않으면 받아 온 소리를 멈추고 대신 음성으로 읽는다(한 문장 안 섞임 없음)", async () => {
    installDevice({ audio: { clock: "stuck" } });
    const { doc } = await readyDocument();
    const { port } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(ttsClient.startTimeoutMs - 1);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(port.synthState?.()).toEqual({ speaking: false, pending: true });
    await vi.advanceTimersByTimeAsync(1);
    expect(fakeAudio().stops).toBe(1);
    expect(fakeSpeech().spoken).toEqual([LINE.text]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await run.done).toEqual({ kind: "ended", heard: "played" });
    expect(run.paths).toEqual([{ path: "device", why: "start" }]);
    expect(fakeAudio().sounded).toBe(0);
  });

  it("AC-28g 깨우지 못한 소리 출력(누름 없이 resume 이 안 되는 브라우저)도 시작 실패로 대신 음성이다", async () => {
    installDevice({ audio: { initial: "suspended", resume: "never" } });
    const { doc } = await readyDocument();
    const { port } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await run.done).toEqual({ kind: "ended", heard: "played" });
    expect(run.paths).toEqual([{ path: "device", why: "start" }]);
  });

  it("AC-28g 대신 음성도 시작하지 못하면 그때만 '들려주지 못함'이다(기기 음성의 감시)", async () => {
    installDevice({
      audio: { decode: "fail" },
      utterances: [{ neverStart: true }],
    });
    const { doc } = await readyDocument();
    const { port } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(speech.speakStartTimeoutMs + 1000);
    expect(await run.done).toEqual({ kind: "ended", heard: "not_played" });
  });

  it("AC-28g 시작 뒤 '소리 길이 + speech.speak_end_timeout_extra_seconds' 안에 끝 알림이 없으면 끝 알림 없음이고 다시 읽지 않는다", async () => {
    installDevice({ audio: { end: "never", durationMs: 800 } });
    const { doc } = await readyDocument();
    const { port, trace } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(50);
    await vi.advanceTimersByTimeAsync(800 + speech.speakEndExtraMs - 100);
    expect(run.outcome()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(await run.done).toEqual({ kind: "ended", heard: "no_end" });
    expect(fakeAudio().playing).toBe(0);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(trace.at(-1)).toMatchObject({ type: "timeout", code: "no-end" });
  });

  it("AC-28g 읽기 끊기 · 듣기 · 쪽 숨김 · 닫기는 받아 온 소리를 곧바로 멈추고 읽는 중이 거짓이 된다", async () => {
    installDevice({
      recognitions: [{ events: [{ at: 5, type: "start" }] }],
    });
    const { doc } = await readyDocument();
    const { port } = openPort(doc);
    const stops: (() => void)[] = [
      () => port.cancelSpeaking(),
      () => {
        port.listen({ endSilenceMs: 1000, chunkMs: 60000 }).cancel();
      },
      () => hidePage(),
    ];
    for (const stop of stops) {
      const run = speakArmed(port, doc);
      await vi.advanceTimersByTimeAsync(50);
      expect(fakeAudio().playing).toBe(1);
      stop();
      await vi.advanceTimersByTimeAsync(10);
      expect(await run.done).toEqual({ kind: "cancelled" });
      expect(fakeAudio().playing).toBe(0);
      expect(port.synthState?.().speaking).toBe(false);
    }
    const last = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(50);
    port.dispose();
    expect(await last.done).toEqual({ kind: "cancelled" });
    expect(fakeAudio().playing).toBe(0);
  });

  it("AC-28g 누름마다 소리 출력을 깨운다(기기 음성 잠금 풀기는 지금처럼 한 번)", async () => {
    installDevice({ audio: { initial: "suspended" } });
    const doc = makeDocument(fakeEndpoint());
    const { port, trace } = openPort(doc);
    port.unlockFromGesture();
    expect(doc.isAwake()).toBe(true);
    port.unlockFromGesture();
    expect(fakeAudio().contexts).toBe(1);
    expect(trace.filter((e) => e.kind === "speak")).toHaveLength(1);
  });

  it("AC-28g 감싸개가 대신 음성으로 보낸 읽기는 기록에 길 device 와 까닭을 달고 지금처럼 기기 음성으로 읽는다", async () => {
    installDevice();
    const doc = makeDocument(fakeEndpoint());
    const { port, trace } = openPort(doc);
    doc.arm("Wait a second.", { path: "device", why: "timeout", calledAt: 5 });
    const p = port.speak("Wait a second.", { rate: 1 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual({ kind: "ended", heard: "played" });
    expect(trace.find((e) => e.kind === "speak")).toMatchObject({
      path: "device",
      why: "timeout",
      calledAt: 5,
    });
  });
});

describe("고침 1: 시작 상한 때 시계를 직접 본다(검토 rev-ra I-1) · 끊김 기록의 차례(M-1)", () => {
  it("AC-28g 화면 틀이 끝내 오지 않아도 시계가 돌면 시작으로 보고 받아 온 소리를 끝까지 낸다(끊고 기기 음성으로 다시 읽지 않는다)", async () => {
    const duration = ttsClient.startTimeoutMs * 3;
    installDevice({ audio: { durationMs: duration } });
    const { doc } = await readyDocument("never");
    const { port } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(ttsClient.startTimeoutMs + 10);
    expect(fakeAudio().stops).toBe(0);
    expect(port.synthState?.()).toEqual({ speaking: true, pending: false });
    await vi.advanceTimersByTimeAsync(duration);
    expect(await run.done).toEqual({ kind: "ended", heard: "played" });
    expect(run.paths).toEqual([{ path: "ai" }]);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(fakeAudio().sounded).toBe(1);
    // 소리를 끊은 기록은 끝 알림 뒤의 정리 하나뿐이다
    expect(fakeAudio().stops).toBeLessThanOrEqual(1);
  });

  it("AC-28g 화면 틀이 멈춘 동안 소리가 나다가 시작 상한 앞에 소리 출력이 멈춰도(suspended) 시계가 나아갔으면 시작으로 보고 끊어 다시 읽지 않는다(라 재검토 N-1)", async () => {
    const duration = ttsClient.startTimeoutMs * 3;
    installDevice({ audio: { durationMs: duration } });
    // 소리 출력의 상태만 바꿔 보이는 대역(운영체제의 소리 장치 바뀜 꼴 — 시계는 이미 나아갔다)
    const inner = (globalThis as unknown as { AudioContext: new () => object })
      .AudioContext;
    const output = { suspended: false };
    (globalThis as unknown as { AudioContext: unknown }).AudioContext =
      function SuspendableAudioContext() {
        const ctx = new inner();
        return new Proxy(ctx, {
          get(target, key) {
            if (key === "state" && output.suspended) return "suspended";
            const value = Reflect.get(target, key, target);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      };
    const { doc } = await readyDocument("never");
    const { port } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(ttsClient.startTimeoutMs / 2);
    output.suspended = true;
    await vi.advanceTimersByTimeAsync(ttsClient.startTimeoutMs);
    expect(run.paths).toEqual([{ path: "ai" }]);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(fakeAudio().stops).toBe(0);
  });

  it("AC-28g 화면 틀이 오지 않고 시계도 나아가지 않으면 지금처럼 시작 상한에 대신 음성이다", async () => {
    installDevice({ audio: { clock: "stuck" } });
    const { doc } = await readyDocument("never");
    const { port } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await run.done).toEqual({ kind: "ended", heard: "played" });
    expect(run.paths).toEqual([{ path: "device", why: "start" }]);
    expect(fakeSpeech().spoken).toEqual([LINE.text]);
  });

  it("AC-28g 듣기가 받아 온 소리를 끊으면 끊김 기록은 듣기 시작 기록 뒤에 남는다(기기 음성의 끊김 알림과 같은 차례)", async () => {
    installDevice({ recognitions: [{ events: [{ at: 5, type: "start" }] }] });
    const { doc } = await readyDocument();
    const { port, trace } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(50);
    const handle = port.listen({ endSilenceMs: 1000, chunkMs: 60000 });
    await vi.advanceTimersByTimeAsync(10);
    expect(await run.done).toEqual({ kind: "cancelled" });
    const kinds = trace.map((e) =>
      e.kind === "speak-event" ? `speak-${e.type}` : e.kind,
    );
    const begin = kinds.indexOf("listen-begin");
    const cut = kinds.indexOf("speak-error");
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(cut).toBeGreaterThan(begin);
    handle.cancel();
  });

  it("AC-28g 끊김 기록을 미루는 동안 접점을 닫으면 남기지 않는다", async () => {
    installDevice();
    const { doc } = await readyDocument();
    const { port, trace } = openPort(doc);
    const run = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(50);
    port.dispose();
    await vi.advanceTimersByTimeAsync(10);
    expect(await run.done).toEqual({ kind: "cancelled" });
    expect(
      trace.some((e) => e.kind === "speak-event" && e.type === "error"),
    ).toBe(false);
  });
});

// ── iPad 범위 안 음성 접점(iPad AI 음성 켜기 plan 묶음 마 '범위 안 접점' 표, spec 설계 2 · 6 · 7-7) ──

const NOT_PLAYED: SpeakOutcome = { kind: "ended", heard: "not_played" };

/** 범위 안 접점: 수업을 열 때 깨워 보지 않는 문서 단위 객체 · 바꿈 관리자(새로 불러오기는 적기만). */
function openScopePort(
  options: {
    frames?: "run" | "never";
    endpoint?: ReturnType<typeof fakeEndpoint>;
  } = {},
) {
  const endpoint = options.endpoint ?? fakeEndpoint();
  const doc = makeDocument(endpoint, {
    openWake: false,
    ...(options.frames === undefined ? {} : { frames: options.frames }),
  });
  doc.beginLesson(lessonContext());
  const reloads: string[] = [];
  const switcher: IosSwitch = createIosSwitch({
    sessionId: "s-1",
    store: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    reload: (search) => reloads.push(search),
  });
  const trace: SpeechTraceEntry[] = [];
  const port = createBrowserSpeech({
    settings: speech,
    onTrace: (entry) => trace.push(entry),
    tts: doc,
    iosAi: { switcher },
  });
  return { port, doc, switcher, reloads, trace, endpoint };
}

/** LINE 의 소리를 받아 둔다(범위 안 객체는 수업을 열 때 깨우지 않으므로 소리 출력은 첫 누름이 만든다). */
async function prefetchLine(doc: TtsDocument) {
  doc.prefetch(LINE);
  await vi.advanceTimersByTimeAsync(200);
  expect(doc.peekReady(LINE)).toBe(true);
}

describe("iPad 범위 안 음성 접점 — 기기 음성 0 · 계기에서 바꿈(spec 설계 6 · 7)", () => {
  it("AC-31f 범위 안 첫 누름은 소리 출력만 만들어 깨우고 소리 없는 기기 발화를 하지 않는다(기기 음성 표지 없음)", async () => {
    installDevice({ device: IPAD });
    const { port, doc } = openScopePort();
    expect(fakeAudio().contexts).toBe(0);
    port.unlockFromGesture();
    port.unlockFromGesture();
    expect(fakeAudio().contexts).toBe(1);
    expect(doc.isAwake()).toBe(true);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(marks.markDeviceVoice).not.toHaveBeenCalled();
    expect(doc.deviceCalls()).toBe(0);
  });

  it("AC-31a 범위 안에서 걸린 소리는 Web Audio 로 낸다(기기 음성 0)", async () => {
    installDevice({ device: IPAD });
    const { port, doc } = openScopePort();
    await prefetchLine(doc);
    port.unlockFromGesture();
    const { done } = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await done).toEqual({ kind: "ended", heard: "played" });
    expect(fakeAudio().sounded).toBe(1);
    expect(fakeSpeech().spoken).toEqual([]);
  });

  it("AC-31f 감싸개가 기기 음성으로 정한 줄은 기기 음성을 부르지 않고 바꿈(그 까닭)을 건 뒤 '들려주지 못함'으로 답하고, 그 뒤 읽기는 곧바로 끊김이다", async () => {
    installDevice({ device: IPAD });
    const { port, doc, switcher, reloads } = openScopePort();
    await prefetchLine(doc);
    port.unlockFromGesture();
    doc.arm("Hi Sky's friend Bobo.", {
      path: "device",
      why: "length",
      calledAt: 0,
    });
    expect(await port.speak("Hi Sky's friend Bobo.", { rate: 1 })).toEqual(
      NOT_PLAYED,
    );
    expect(switcher.state().why).toBe("length");
    expect(reloads).toEqual(["?voice=length"]);
    const after = speakArmed(port, doc);
    expect(await after.done).toEqual({ kind: "cancelled" });
    await vi.advanceTimersByTimeAsync(3000);
    expect(fakeAudio().starts).toEqual([]);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(marks.markDeviceVoice).not.toHaveBeenCalled();
  });

  it("AC-31h 감싸개가 넘긴 대신 음성 까닭 streak · ios_lesson 은 바꿈의 까닭 error 로 건다", async () => {
    installDevice({ device: IPAD });
    const a = openScopePort();
    a.port.unlockFromGesture();
    a.doc.arm("One.", { path: "device", why: "ios_lesson", calledAt: 0 });
    expect(await a.port.speak("One.", { rate: 1 })).toEqual(NOT_PLAYED);
    expect(a.switcher.state().why).toBe("error");
    expect(a.reloads).toEqual(["?voice=error"]);
    const b = openScopePort();
    b.port.unlockFromGesture();
    b.doc.arm("Two.", { path: "device", why: "streak", calledAt: 0 });
    await b.port.speak("Two.", { rate: 1 });
    expect(b.switcher.state().why).toBe("error");
  });

  it("AC-31f 기계가 부른 줄(걸린 것 · 받아 둔 소리 없음)과 이 판에서 AI 음성으로 읽지 않는 줄(plain)은 바꿈(plain)이다", async () => {
    installDevice({ device: IPAD });
    const a = openScopePort();
    a.port.unlockFromGesture();
    expect(await a.port.speak("Say it again.", { rate: 1 })).toEqual(
      NOT_PLAYED,
    );
    expect(a.switcher.state().why).toBe("plain");
    const b = openScopePort();
    b.port.unlockFromGesture();
    b.doc.arm("Plain line.", { path: "plain" });
    expect(await b.port.speak("Plain line.", { rate: 1 })).toEqual(NOT_PLAYED);
    expect(b.switcher.state().why).toBe("plain");
    expect(fakeSpeech().spoken).toEqual([]);
  });

  it("AC-31f Web Audio 시작 실패(시계 멈춤)는 기기 음성으로 다시 읽지 않고 바꿈(start)이며, 감싸개에는 길 device 로 알린다", async () => {
    installDevice({ device: IPAD, audio: { clock: "stuck" } });
    const { port, doc, switcher } = openScopePort();
    await prefetchLine(doc);
    port.unlockFromGesture();
    const { done, paths } = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(ttsClient.startTimeoutMs + 100);
    expect(await done).toEqual(NOT_PLAYED);
    expect(paths).toEqual([{ path: "device", why: "start" }]);
    expect(switcher.state().why).toBe("start");
    expect(fakeSpeech().spoken).toEqual([]);
  });

  it("AC-31f Web Audio 풀기 실패는 바꿈(decode)이다", async () => {
    installDevice({ device: IPAD, audio: { decode: "fail" } });
    const { port, doc, switcher } = openScopePort();
    await prefetchLine(doc);
    port.unlockFromGesture();
    const { done } = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(100);
    expect(await done).toEqual(NOT_PLAYED);
    expect(switcher.state().why).toBe("decode");
    expect(fakeSpeech().spoken).toEqual([]);
  });

  it("AC-31f 바꿈이 걸리면 재생 중인 받아 온 소리를 멈추고, 듣기 · 버림 · 마이크 확인은 마이크를 열지 않고 끊김으로 끝낸다", async () => {
    installDevice({ device: IPAD });
    const { port, doc, switcher } = openScopePort();
    await prefetchLine(doc);
    port.unlockFromGesture();
    const { done } = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(100);
    expect(fakeAudio().playing).toBe(1);
    switcher.trigger("mic");
    expect(await done).toEqual({ kind: "cancelled" });
    expect(fakeAudio().playing).toBe(0);
    const handle = port.listen({ endSilenceMs: 1000, chunkMs: 60000 });
    expect(await handle.outcome).toEqual({
      kind: "interrupted",
      reason: "leave",
      partialText: "",
    });
    const ends: string[] = [];
    port.openDiscard?.({ end: () => ends.push("end") });
    await vi.advanceTimersByTimeAsync(10);
    expect(ends).toEqual(["end"]);
    expect(await port.checkMicrophone()).toMatchObject({
      ok: false,
      code: "interrupted-leave",
    });
    expect(fakeSpeech().created).toBe(0);
    expect(fakeSpeech().spoken).toEqual([]);
  });

  it("AC-31f 마무리 카드 단계(closing)에서 기기 음성으로 갈 줄은 새로 불러오지 않고 곧바로 '들려주지 못함'이고, 다음 누름이 기기 음성을 푼 뒤에는 기기 음성으로 읽는다", async () => {
    installDevice({ device: IPAD });
    const { port, doc, switcher, reloads } = openScopePort();
    port.unlockFromGesture();
    switcher.closing();
    doc.arm("Bye Bobo.", { path: "device", why: "length", calledAt: 0 });
    expect(await port.speak("Bye Bobo.", { rate: 1 })).toEqual(NOT_PLAYED);
    expect(reloads).toEqual([]);
    expect(switcher.state().why).toBeNull();
    expect(fakeSpeech().spoken).toEqual([]);
    port.unlockFromGesture();
    expect(fakeSpeech().spoken).toEqual([" "]);
    doc.arm("Bye Bobo.", { path: "device", why: "length", calledAt: 0 });
    const p = port.speak("Bye Bobo.", { rate: 1 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual({ kind: "ended", heard: "played" });
    expect(fakeSpeech().spoken).toEqual([" ", "Bye Bobo."]);
    expect(marks.markDeviceVoice).toHaveBeenCalledTimes(2);
  });
});

describe("음성 접점의 진짜 audiostart 알림 · 기기 음성 표지(plan 접점 표, 묶음 마)", () => {
  it("AC-31d 진짜 듣기의 audiostart 를 알림을 넘긴 듣기마다 한 번 알린다(모든 기기)", async () => {
    installDevice({
      recognitions: [
        {
          events: [
            { at: 5, type: "start" },
            { at: 12, type: "audiostart" },
            { at: 30, type: "audiostart" },
          ],
        },
      ],
    });
    const { port } = openPort();
    const audio = vi.fn();
    const handle = port.listen(
      { endSilenceMs: 1000, chunkMs: 60000 },
      { audio },
    );
    await vi.advanceTimersByTimeAsync(11);
    expect(audio).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(audio).toHaveBeenCalledTimes(1);
    handle.cancel();
  });

  it("AC-31g 기기 음성을 부르는 두 자리(읽기 · 소리 없는 잠금 풀기)는 문서 표지 '기기 음성을 부름'을 세운다(범위 밖 기기)", async () => {
    installDevice();
    const { port } = openPort();
    port.unlockFromGesture();
    expect(marks.markDeviceVoice).toHaveBeenCalledTimes(1);
    const p = port.speak("Hello there.", { rate: 1 });
    await vi.advanceTimersByTimeAsync(5000);
    await p;
    expect(marks.markDeviceVoice).toHaveBeenCalledTimes(2);
  });
});

describe("iPad 범위 안 음성 접점 — 마무리 카드 단계 · 바꿈 상태 검사가 계기보다 앞(묶음 다 검토 넘길 조건 2)", () => {
  it("AC-31f 마무리 카드 단계에서 온 ios_lesson · streak 줄은 계기를 걸지 않고 7-7 처리만 한다(누름 전 '들려주지 못함', 누름 뒤 기기 음성)", async () => {
    installDevice({ device: IPAD });
    const { port, doc, switcher, reloads } = openScopePort();
    port.unlockFromGesture();
    switcher.closing();
    const trigger = vi.spyOn(switcher, "trigger");
    doc.arm("Bye now.", { path: "device", why: "ios_lesson", calledAt: 0 });
    expect(await port.speak("Bye now.", { rate: 1 })).toEqual(NOT_PLAYED);
    doc.arm("See you.", { path: "device", why: "streak", calledAt: 0 });
    expect(await port.speak("See you.", { rate: 1 })).toEqual(NOT_PLAYED);
    expect(trigger).not.toHaveBeenCalled();
    port.unlockFromGesture();
    doc.arm("See you.", { path: "device", why: "streak", calledAt: 0 });
    const p = port.speak("See you.", { rate: 1 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual({ kind: "ended", heard: "played" });
    expect(trigger).not.toHaveBeenCalled();
    expect(reloads).toEqual([]);
  });

  it("AC-31f 범위 안 접점은 기기 음성을 부른 적이 없는 동안 읽기 끊기 · 받아 온 소리 · 듣기 · 숨김 · 닫기에서 speechSynthesis.cancel 을 부르지 않고, 마무리 카드 단계의 누름이 기기 음성을 푼 뒤에는 지금처럼 부른다(검토 I-1)", async () => {
    installDevice({ device: IPAD });
    const synth = synthCalls();
    const { port, doc, switcher } = openScopePort();
    await prefetchLine(doc);
    port.cancelSpeaking();
    port.unlockFromGesture();
    const { done } = speakArmed(port, doc);
    await vi.advanceTimersByTimeAsync(100);
    expect(fakeAudio().playing).toBe(1);
    const handle = port.listen({ endSilenceMs: 1000, chunkMs: 60000 });
    expect(await done).toEqual({ kind: "cancelled" });
    handle.cancel();
    hidePage();
    expect(synth.cancel).not.toHaveBeenCalled();
    expect(synth.speak).not.toHaveBeenCalled();
    // 마무리 카드 단계: 누름이 기기 음성을 풀면(소리 없는 발화) 그 뒤 끊기는 지금처럼 기기 음성 줄을 비운다
    switcher.closing();
    port.unlockFromGesture();
    expect(synth.speak).toHaveBeenCalledTimes(1);
    port.cancelSpeaking();
    expect(synth.cancel).toHaveBeenCalledTimes(1);
    port.dispose();
  });

  it("AC-31f 범위 밖(iosAi 없음) 접점은 지금처럼 기기 음성을 부르기 전에도 읽기 끊기 · 받아 온 소리에서 speechSynthesis.cancel 을 부른다", async () => {
    installDevice({ device: IPAD });
    const synth = synthCalls();
    const { doc } = await readyDocument();
    const { port } = openPort(doc);
    port.cancelSpeaking();
    expect(synth.cancel).toHaveBeenCalledTimes(1);
    expect(synth.speak).not.toHaveBeenCalled();
    const { done } = speakArmed(port, doc);
    expect(synth.cancel).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await done).toEqual({ kind: "ended", heard: "played" });
    port.dispose();
  });

  it("AC-31f 바꿈 상태에서 온 줄은 계기를 다시 걸지 않고 곧바로 끊김이다", async () => {
    installDevice({ device: IPAD });
    const { port, doc, switcher } = openScopePort();
    port.unlockFromGesture();
    switcher.trigger("length");
    const trigger = vi.spyOn(switcher, "trigger");
    doc.arm("Next.", { path: "device", why: "ios_lesson", calledAt: 0 });
    expect(await port.speak("Next.", { rate: 1 })).toEqual({
      kind: "cancelled",
    });
    expect(trigger).not.toHaveBeenCalled();
    expect(switcher.state().why).toBe("length");
  });
});

describe("끝까지 AI 음성인 음성 접점(tts.keep_ai 참 — 13절 C363)", () => {
  /** keep 접점: scope 면 iPad 범위 안(바꿈 관리자와 함께), 아니면 iPad 밖. */
  function openKeepPort(
    options: {
      scope?: boolean;
      endpoint?: ReturnType<typeof fakeEndpoint>;
      audio?: Parameters<typeof installDevice>[0];
    } = {},
  ) {
    const scope = options.scope ?? true;
    installDevice({
      ...(scope ? { device: IPAD } : {}),
      ...options.audio,
    });
    const endpoint = options.endpoint ?? fakeEndpoint();
    const doc = makeDocument(endpoint, { openWake: !scope });
    doc.beginLesson(lessonContext({ settings: ttsKeepClient, unit: "keep" }));
    const reloads: string[] = [];
    const switcher: IosSwitch = createIosSwitch({
      sessionId: "s-1",
      store: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      reload: (search) => reloads.push(search),
    });
    const missed: string[] = [];
    const port = createBrowserSpeech({
      settings: speech,
      tts: doc,
      ...(scope ? { iosAi: { switcher } } : {}),
      keepAi: true,
      onVoice: ({ why }) => missed.push(why),
    });
    const spoken = () => fakeSpeech().spoken.filter((t) => t.trim() !== "");
    return { port, doc, endpoint, switcher, reloads, missed, spoken };
  }
  const SETTLE_MS = 10_000;

  for (const scope of [true, false]) {
    const where = scope ? "iPad 범위 안" : "iPad 밖";

    it(`AC-31k · AC-31p ${where}: 풀지 못하면 소리를 한 번 다시 받아 읽고, 또 풀지 못하면 그 문장만 소리 없음이다`, async () => {
      const c = openKeepPort({ scope });
      await prefetchLine(c.doc);
      c.port.unlockFromGesture();
      fakeAudio().config.decode = "fail";
      const first = speakArmed(c.port, c.doc);
      await vi.advanceTimersByTimeAsync(10);
      expect(c.endpoint.bodies).toHaveLength(2);
      fakeAudio().config.decode = "ok";
      await vi.advanceTimersByTimeAsync(SETTLE_MS);
      expect(await first.done).toEqual({ kind: "ended", heard: "played" });
      expect(first.paths).toEqual([{ path: "ai" }]);
      expect(c.missed).toEqual([]);

      fakeAudio().config.decode = "fail";
      const second = speakArmed(c.port, c.doc);
      await vi.advanceTimersByTimeAsync(SETTLE_MS);
      expect(await second.done).toEqual(NOT_PLAYED);
      expect(second.paths).toEqual([{ path: "none", why: "decode" }]);
      expect(c.endpoint.bodies).toHaveLength(3);
      expect(c.missed).toEqual(["decode"]);
      expect(c.spoken()).toEqual([]);
      expect(c.reloads).toEqual([]);
    });

    it(`AC-31k · AC-31p ${where}: 재생이 시작되지 않으면 한 번 더 재생하고, 또 안 되면 그 문장만 소리 없음이며 다음 누름에서 소리 출력을 새로 만든다`, async () => {
      const c = openKeepPort({ scope });
      await prefetchLine(c.doc);
      c.port.unlockFromGesture();
      fakeAudio().config.clock = "stuck";
      const { starts } = fakeAudio();
      const push = starts.push.bind(starts);
      const watched = vi.spyOn(starts, "push").mockImplementation((...at) => {
        // 둘째 재생부터 시계가 돈다
        if (starts.length === 1) fakeAudio().config.clock = "runs";
        return push(...at);
      });
      const first = speakArmed(c.port, c.doc);
      await vi.advanceTimersByTimeAsync(ttsKeepClient.startTimeoutMs - 10);
      expect(first.outcome()).toBeUndefined();
      expect(c.port.synthState?.().pending).toBe(true);
      await vi.advanceTimersByTimeAsync(SETTLE_MS);
      watched.mockRestore();
      expect(await first.done).toEqual({ kind: "ended", heard: "played" });
      expect(first.paths).toEqual([{ path: "ai" }]);

      fakeAudio().config.clock = "stuck";
      const second = speakArmed(c.port, c.doc);
      await vi.advanceTimersByTimeAsync(SETTLE_MS);
      expect(await second.done).toEqual(NOT_PLAYED);
      expect(second.paths).toEqual([{ path: "none", why: "start" }]);
      expect(c.missed).toEqual(["start"]);
      expect(fakeAudio().contexts).toBe(1);
      c.port.unlockFromGesture();
      expect(fakeAudio().contexts).toBe(2);
      expect(fakeAudio().closes).toBe(1);
      fakeAudio().config.clock = "runs";
      const third = speakArmed(c.port, c.doc);
      await vi.advanceTimersByTimeAsync(SETTLE_MS);
      expect(await third.done).toEqual({ kind: "ended", heard: "played" });
      expect(c.spoken()).toEqual([]);
      expect(c.reloads).toEqual([]);
    });
  }

  it("AC-31k 다시 받거나 다시 재생하기를 기다리는 동안 읽기 끊기가 들어 늦은 소리가 나지 않는다", async () => {
    const c = openKeepPort();
    await prefetchLine(c.doc);
    c.port.unlockFromGesture();
    fakeAudio().config.decode = "fail";
    const cut = speakArmed(c.port, c.doc);
    await vi.advanceTimersByTimeAsync(10);
    fakeAudio().config.decode = "ok";
    c.port.cancelSpeaking();
    expect(await cut.done).toEqual({ kind: "cancelled" });
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(fakeAudio().starts).toEqual([]);
    expect(c.missed).toEqual([]);
  });

  it("AC-31k 소리 없음으로 정한 줄은 새로 불러오지 않고 '들려주지 못함'으로 답하며, 다음 줄은 Web Audio 다", async () => {
    const c = openKeepPort();
    await prefetchLine(c.doc);
    c.port.unlockFromGesture();
    c.doc.arm("Missed.", { path: "none", why: "timeout", calledAt: 0 });
    expect(await c.port.speak("Missed.", { rate: 1 })).toEqual(NOT_PLAYED);
    expect(c.missed).toEqual(["timeout"]);
    expect(c.switcher.state().why).toBeNull();
    const next = speakArmed(c.port, c.doc);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(await next.done).toEqual({ kind: "ended", heard: "played" });
    expect(c.spoken()).toEqual([]);
  });

  it("AC-31k 소리가 준비되지 않은 짧은 말은 그 말만 소리 없음이고, 뒤에서 다시 받아 둬 다음에는 난다", async () => {
    const c = openKeepPort({
      endpoint: fakeEndpoint([{ after: 100, result: "error" }]),
    });
    c.doc.prefetch(LINE);
    await vi.advanceTimersByTimeAsync(200);
    c.port.unlockFromGesture();
    expect(await c.port.speak(LINE.text, { rate: 1 })).toEqual(NOT_PLAYED);
    expect(c.missed).toEqual(["plain"]);
    expect(c.endpoint.bodies).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(200);
    const again = c.port.speak(LINE.text, { rate: 1 });
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(await again).toEqual({ kind: "ended", heard: "played" });
    expect(c.reloads).toEqual([]);
    expect(c.spoken()).toEqual([]);
  });

  it("AC-31k 짧은 말을 읽을 때 소리 출력이 멈춰 있으면 깨워서 읽고, 깨지 않으면 그 말만 소리 없음(locked)이다. 기다리는 동안 끊을 수 있다", async () => {
    const c = openKeepPort({ audio: { audio: { initial: "interrupted" } } });
    await prefetchLine(c.doc);
    fakeAudio().config.resume = "never";
    c.port.unlockFromGesture();
    const missed = c.port.speak(LINE.text, { rate: 1 });
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(await missed).toEqual(NOT_PLAYED);
    expect(c.missed).toEqual(["locked"]);
    const cut = c.port.speak(LINE.text, { rate: 1 });
    c.port.cancelSpeaking();
    expect(await cut).toEqual({ kind: "cancelled" });
    fakeAudio().config.resume = "ok";
    const woke = c.port.speak(LINE.text, { rate: 1 });
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(await woke).toEqual({ kind: "ended", heard: "played" });
    expect(c.missed).toEqual(["locked"]);
  });

  it("AC-31k 마무리 카드 단계에서는 어떤 까닭이어도(쉬는 중 포함) 기기 음성을 풀지도 부르지도 않는다", async () => {
    const c = openKeepPort();
    c.switcher.closing();
    c.port.unlockFromGesture();
    for (const why of ["resting", "error"] as const) {
      c.doc.arm("Bye!", { path: "device", why, calledAt: 0 });
      expect(await c.port.speak("Bye!", { rate: 1 })).toEqual(NOT_PLAYED);
    }
    expect(fakeSpeech().spoken).toEqual([]);
    expect(marks.markDeviceVoice).not.toHaveBeenCalled();
    expect(c.reloads).toEqual([]);
  });

  it("AC-31o '쉬는 중'이면 iPad 는 그 까닭으로 새로 불러오고(걸린 것 없는 짧은 말도), iPad 밖은 기기 음성으로 읽는다", async () => {
    const pad = openKeepPort();
    pad.port.unlockFromGesture();
    pad.doc.arm("Hi.", { path: "device", why: "resting", calledAt: 0 });
    expect(await pad.port.speak("Hi.", { rate: 1 })).toEqual(NOT_PLAYED);
    expect(pad.reloads).toEqual(["?voice=resting"]);

    const machine = openKeepPort();
    machine.port.unlockFromGesture();
    machine.doc.afterLine({ path: "device", why: "resting" });
    expect(await machine.port.speak("Okay!", { rate: 1 })).toEqual(NOT_PLAYED);
    expect(machine.reloads).toEqual(["?voice=resting"]);

    const desktop = openKeepPort({ scope: false });
    desktop.doc.arm("Hi.", { path: "device", why: "resting", calledAt: 0 });
    const done = desktop.port.speak("Hi.", { rate: 1 });
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(await done).toEqual({ kind: "ended", heard: "played" });
    expect(desktop.spoken()).toEqual(["Hi."]);
    expect(desktop.missed).toEqual([]);
  });
});
