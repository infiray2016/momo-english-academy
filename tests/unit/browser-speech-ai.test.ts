// 음성 접점의 AI 음성 이음(AI 음성 plan 묶음 라 · 정한 것 2, spec 설계 3 '발화 감시' (2) · (3) · 설계 4 '접점이 지킬 약속', 정본 AC-28g ·
// AC-28h (가) · AC-28n). 문서 단위 객체가 없으면(tts.mode off · iOS) 읽기 · 기록이 고치기 전과 같다. 있으면 감싸개가 걸어 둔 소리를
// 찾아 Web Audio 로 내고, 풀기 · 시작 실패는 같은 호출 안에서 그 문장을 처음부터 기기 음성으로 읽는다(들려주지 못함이 아니다).
// 가짜 Web Speech · 가짜 소리 출력 · 가짜 시계로 돌린다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));

import type { TtsLineResult } from "@/core/tts/path";
import { createBrowserSpeech } from "@/lib/speech/browser";
import type {
  SpeakOutcome,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import type { TtsDocument, TtsLine } from "@/lib/tts/document";
import {
  cleanupDevice,
  fakeAudio,
  fakeEndpoint,
  fakeSpeech,
  hidePage,
  installDevice,
  lessonContext,
  makeDocument,
  speech,
  ttsClient,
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
