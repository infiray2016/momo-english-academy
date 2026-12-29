// 버리는 듣기와 닿는 약속의 켜는 판 1 몫(AI 음성 spec 설계 4 '접점이 지킬 약속' · plan 증명 AC-8 (나) 켜는 판 1 몫, 정본 AC-28h).
// 진짜 버리는 듣기 층 · 기계는 고치지도 쓰지도 않고, 층 자리에 받은 읽기를 적는 가짜 층(그대로 넘김)을 두어 감싸개 → 가짜 층 → 음성 접점
// 사슬로 본다: 가져오는 동안 층에 읽기가 없음 · 진짜 듣기가 열린 동안 재생 0 · 읽는 중이 재생 중 참이고 끊은 뒤 거짓 · 기계가 스스로 부른
// 줄은 받아 둔 소리를 새 요청 없이 씀 · 받아 온 소리의 시작 실패가 층에 '들려주지 못함'으로 닿지 않음.
// tts.ios_mix · tts.output_sleep 몫은 켜는 판 2 다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));

import type { RecognitionRun } from "@/core/speech/script";
import { IOS_VOICE_STORE_KEY } from "@/core/tts/ios-voice";
import { TTS_TEXT_MAX_CHARS } from "@/core/tts/path";
import { createBrowserSpeech } from "@/lib/speech/browser";
import type {
  SpeakOptions,
  SpeakOutcome,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import type { FakeAudioConfig } from "@/lib/tts/fake-audio";
import { ttsGate, ttsLineFor } from "@/lib/tts/gate";
import {
  audioSleeps,
  cleanupDevice,
  discard,
  fakeAudio,
  fakeEndpoint,
  fakeSpeech,
  hidePage,
  installDevice,
  makeDocument,
  plainIpadChain,
  type ScopeChain,
  scopeChain,
  showPage,
  speech,
  ttsClient,
} from "./tts-device-harness";

const OPTIONS: SpeakOptions = {
  rate: 1,
  tts: { kind: "fixed", named: false },
};

/** 층 자리의 가짜: 받은 읽기와 그 결과를 적고 그대로 넘긴다(openDiscard · synthState 도 그대로). */
function recordingLayer(inner: SpeechPort) {
  const speaks: { text: string; outcome?: SpeakOutcome }[] = [];
  const port: SpeechPort = {
    ...inner,
    speak(text, options) {
      const entry: { text: string; outcome?: SpeakOutcome } = { text };
      speaks.push(entry);
      return inner.speak(text, options).then((outcome) => {
        entry.outcome = outcome;
        return outcome;
      });
    },
  };
  return { port, speaks };
}

function chain(audio?: Partial<FakeAudioConfig>) {
  installDevice({
    ...(audio ? { audio } : {}),
    recognitions: [{ events: [{ at: 5, type: "start" }] }],
  });
  const endpoint = fakeEndpoint([], { after: 500, result: "ok" });
  const doc = makeDocument(endpoint);
  const browser = createBrowserSpeech({ settings: speech, tts: doc });
  const layer = recordingLayer(browser);
  const gate = ttsGate(layer.port, {
    document: doc,
    settings: ttsClient,
    teacherKey: "rio",
    verdict: { name: "Windows Chrome 146" },
    speech,
  });
  return { endpoint, doc, browser, layer, gate };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});
afterEach(() => cleanupDevice());

describe("버리는 듣기 층과 닿는 약속(AC-28h (나)의 켜는 판 1 몫)", () => {
  it("AC-28h 가져오는 동안에는 층(기계)에 읽기가 넘어가 있지 않고, 소리가 준비된 뒤에 한 번 넘어간다", async () => {
    const { gate, layer } = chain();
    const p = gate.speak("Here we go.", OPTIONS);
    await vi.advanceTimersByTimeAsync(400);
    expect(layer.speaks).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual({ kind: "ended", heard: "played" });
    expect(layer.speaks.map((s) => s.text)).toEqual(["Here we go."]);
  });

  it("AC-28h 진짜 듣기가 열린 동안에는 어떤 소리도 재생하지 않고, 듣기를 연 뒤 늦게 도착한 소리는 버린다", async () => {
    const { gate, layer } = chain();
    const p = gate.speak("Late sound.", OPTIONS);
    await vi.advanceTimersByTimeAsync(100);
    const handle = gate.listen({ endSilenceMs: 1000, chunkMs: 60000 });
    expect(await p).toEqual({ kind: "cancelled", fetching: true });
    await vi.advanceTimersByTimeAsync(2000);
    expect(fakeAudio().starts).toEqual([]);
    expect(layer.speaks).toEqual([]);
    handle.cancel();
  });

  it("AC-28h 접점의 읽는 중은 받아 온 소리의 재생 중에 참이고 끊은 뒤 곧 거짓이다", async () => {
    const { gate, browser } = chain();
    const p = gate.speak("Speaking now.", OPTIONS);
    await vi.advanceTimersByTimeAsync(560);
    expect(browser.synthState?.().speaking).toBe(true);
    gate.cancelSpeaking();
    expect(browser.synthState?.()).toEqual({ speaking: false, pending: false });
    expect(await p).toEqual({ kind: "cancelled" });
    expect(fakeAudio().playing).toBe(0);
  });

  it("AC-28h 기계가 스스로 부른 짧은 말(층이 접점에 곧바로 넘김)은 받아 둔 소리를 새 요청 없이 쓰고, 받아 두지 않은 줄은 요청 없이 기기 음성이다", async () => {
    const { doc, browser, endpoint } = chain();
    const line = ttsLineFor("Say it again.", OPTIONS, {
      teacherKey: "rio",
      settings: ttsClient,
      speech,
    });
    if (line === undefined) throw new Error("줄 없음");
    doc.prefetch(line);
    await vi.advanceTimersByTimeAsync(600);
    const sent = endpoint.bodies.length;
    const p = browser.speak("Say it again.", { rate: 1, pitch: 0.97 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await p).toEqual({ kind: "ended", heard: "played" });
    expect(fakeAudio().sounded).toBe(1);
    const q = browser.speak("One more time.", { rate: 1, pitch: 0.97 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await q).toEqual({ kind: "ended", heard: "played" });
    expect(fakeSpeech().spoken).toEqual(["One more time."]);
    expect(endpoint.bodies.length).toBe(sent);
  });

  it("AC-28h 받아 온 소리의 시작 실패는 층에 '들려주지 못함'으로 닿지 않는다(같은 읽기 안에서 기기 음성으로 들려줌)", async () => {
    const { gate, layer } = chain({ clock: "stuck" });
    const p = gate.speak("Quiet output.", OPTIONS);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await p).toEqual({ kind: "ended", heard: "played" });
    expect(layer.speaks).toEqual([
      { text: "Quiet output.", outcome: { kind: "ended", heard: "played" } },
    ]);
    expect(fakeAudio().sounded).toBe(0);
  });
});

// ── iPad 범위 안 사슬(iPad AI 음성 켜기 plan 묶음 마 · 증명 표 AC-2 · AC-4 · AC-5 · AC-6 · AC-8) ──
// 실제 버리는 듣기 층 · 기계(고치지 않음)를 범위 안 사슬(음성 접점 → 감싸개 → 층 → gate)에 놓고 범위 밖 iPad 의 지금 사슬과 견준다.

const RULE = { endSilenceMs: 1000, chunkMs: 60000 };
/** 산 진짜: audiostart 12ms · speechstart 300ms · 확정 결과 800ms(기록 9 12줄의 꼴, 시각은 장면 자료). */
const LIVE_REAL: RecognitionRun = {
  events: [
    { at: 5, type: "start" },
    { at: 12, type: "audiostart" },
    { at: 300, type: "speechstart" },
    {
      at: 800,
      type: "result",
      results: [{ transcript: "apple", isFinal: true }],
    },
  ],
};
/** 죽은 버림: audiostart 12ms(speech.discard_live_as_ms 안). */
const DEAD_DISCARD: RecognitionRun = {
  events: [
    { at: 5, type: "start" },
    { at: 12, type: "audiostart" },
  ],
};
const TEACHER = "Great job, you said it.";

/** 인식 객체 호출 차례(진짜 · 버림 — 기계가 본 차례). */
const callOrder = (trace: SpeechTraceEntry[]) =>
  trace.flatMap((e) =>
    e.kind === "recognizer-call"
      ? [`real:${e.call}`]
      : e.kind === "discard-call"
        ? [`discard:${e.call}`]
        : [],
  );

/** 첫 누름 → 산 진짜 → 진짜 뒤 기다림 → 죽은 버림 → 버림 안 선생님 말 → 다음 누름까지. speakLine 은 그 사슬의 선생님 읽기. */
async function oneTurn(
  layer: { port: SpeechPort; soundEnd(): void },
  speakLine: () => Promise<SpeakOutcome>,
) {
  // '시작!' 누름(깨우기) 뒤 첫 듣기 누름은 선생님 첫 말 뒤다(같은 누름이면 시계가 나아갈 틈이 없어 ck 를 싣지 않는다)
  layer.port.unlockFromGesture();
  await vi.advanceTimersByTimeAsync(500);
  const first = layer.port.listen(RULE);
  await vi.advanceTimersByTimeAsync(3000);
  const firstOutcome = await first.outcome;
  await vi.advanceTimersByTimeAsync(discard.openAfterMs + 100);
  const read = speakLine();
  await vi.advanceTimersByTimeAsync(2000);
  const readOutcome = await read;
  layer.soundEnd();
  const second = layer.port.listen(RULE);
  await vi.advanceTimersByTimeAsync(discard.minMs + discard.gapMs + 1000);
  second.cancel();
  await vi.advanceTimersByTimeAsync(100);
  return { firstOutcome, readOutcome };
}

/** 범위 안 사슬에서 TEACHER 의 소리를 미리 받아 둔다(가져오는 동안의 차례가 견줌에 끼지 않게). */
async function prefetched(chain: ScopeChain) {
  const line = ttsLineFor(TEACHER, OPTIONS, {
    teacherKey: "rio",
    settings: ttsClient,
    speech,
  });
  if (line === undefined) throw new Error("줄 없음");
  chain.doc.prefetch(line);
  await vi.advanceTimersByTimeAsync(200);
}

describe("iPad 범위 안 사슬과 버리는 듣기 기계(AC-31e · AC-31d · AC-31f)", () => {
  it("AC-31e · AC-31i 범위 안에서도 진짜 · 버림 start · stop 차례와 버림 안 선생님 말이 범위 밖 iPad 의 지금 사슬과 같고(기계 고침 없음), 진짜마다 tv 를 남긴다", async () => {
    const recognitions = [LIVE_REAL, DEAD_DISCARD, DEAD_DISCARD, LIVE_REAL];
    const plain = plainIpadChain({
      recognitions,
      utterances: [{ startAfter: 16, endAfter: 816 }],
    });
    const before = await oneTurn(plain.layer, () =>
      plain.layer.port.speak(TEACHER, OPTIONS),
    );
    const plainOrder = callOrder(plain.trace);
    cleanupDevice();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });

    const scope = scopeChain({ recognitions });
    await prefetched(scope);
    const after = await oneTurn(scope.layer, () =>
      scope.gate.speak(TEACHER, OPTIONS),
    );
    expect(after).toEqual(before);
    expect(callOrder(scope.trace)).toEqual(plainOrder);
    expect(plainOrder.slice(0, 3)).toEqual([
      "real:start",
      "real:stop",
      "discard:start",
    ]);
    expect(fakeAudio().sounded).toBe(1);
    expect(fakeSpeech().spoken).toEqual([]);
    // 검토 I-1: 범위 안 문서는 speechSynthesis 의 speak 도 cancel 도 부르지 않는다
    expect(scope.synth.speak).not.toHaveBeenCalled();
    expect(scope.synth.cancel).not.toHaveBeenCalled();
    expect(audioSleeps()).toEqual({ suspends: 0, closes: 0 });
    expect(scope.switcher.state().why).toBeNull();
    // AC-31i 진짜마다 listen-begin 바로 앞에 voice-note(p ai · ac running · ck)
    const kinds = scope.trace.map((e) => e.kind);
    const noteAt = kinds.flatMap((k, i) => (k === "voice-note" ? [i] : []));
    expect(noteAt).toHaveLength(2);
    for (const i of noteAt) expect(kinds[i + 1]).toBe("listen-begin");
    expect(
      scope.trace.flatMap((e) => (e.kind === "voice-note" ? [e.tv] : [])),
    ).toEqual([
      { p: "ai", ac: "running", ck: true },
      { p: "ai", ac: "running", ck: true },
    ]);
  });

  it("AC-31d 범위 안 사슬은 진짜의 '듣고 있어요'(started)를 audiostart(2,054ms)까지 미루고, 범위 밖 사슬은 진짜를 연 그때다", async () => {
    const late: RecognitionRun = {
      events: [
        { at: 5, type: "start" },
        { at: 2054, type: "audiostart" },
      ],
    };
    const scope = scopeChain({ recognitions: [late] });
    const startedAt: number[] = [];
    scope.layer.port.unlockFromGesture();
    const handle = scope.layer.port.listen(RULE, {
      started: () => startedAt.push(performance.now()),
    });
    await vi.advanceTimersByTimeAsync(2053);
    expect(startedAt).toEqual([]);
    await vi.advanceTimersByTimeAsync(10);
    expect(startedAt).toHaveLength(1);
    expect(startedAt[0]).toBeGreaterThanOrEqual(2054);
    handle.cancel();
    cleanupDevice();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });

    const plain = plainIpadChain({ recognitions: [late] });
    const plainStarted: number[] = [];
    plain.layer.port.listen(RULE, {
      started: () => plainStarted.push(performance.now()),
    });
    // 지금 사슬은 진짜를 연 그때(첫 누름의 소리 없는 발화가 끝난 뒤 진짜를 열고 곧바로) — audiostart 앞이다
    await vi.advanceTimersByTimeAsync(2053);
    expect(plainStarted).toHaveLength(1);
    expect(plainStarted[0]).toBeLessThan(2054);
  });

  it("AC-31f 범위 안 사슬에서 첫 누름 · 글 길이 계기 줄 · 그 뒤 줄 모두 기기 음성 0 이고, 첫 까닭이 length 로 남는다(streak · ios_lesson 이 첫 까닭으로 오지 않음)", async () => {
    const scope = scopeChain();
    scope.gate.unlockFromGesture();
    const made: SpeakOptions = { rate: 1, tts: { kind: "made", named: false } };
    const hit = scope.gate.speak(
      `${"word ".repeat(TTS_TEXT_MAX_CHARS / 5)}end.`,
      made,
    );
    await vi.advanceTimersByTimeAsync(100);
    expect(await hit).toEqual({ kind: "ended", heard: "not_played" });
    const next = scope.gate.speak("Here we go.", OPTIONS);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await next).toEqual({ kind: "cancelled" });
    expect(scope.switcher.state().why).toBe("length");
    expect(scope.reloads).toEqual(["?voice=length"]);
    expect(scope.stored.map(([key]) => key)).toEqual([IOS_VOICE_STORE_KEY]);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(scope.synth.speak).not.toHaveBeenCalled();
    expect(scope.synth.cancel).not.toHaveBeenCalled();
    expect(fakeAudio().starts).toEqual([]);
  });

  it("AC-31f 범위 안 사슬은 첫 누름부터 받아 온 소리 · 읽기 끊기 · 듣기 · 숨김 · 계기(바꿈) · 닫기까지 기기 음성(speechSynthesis)의 speak · cancel 을 한 번도 부르지 않는다(검토 I-1 — 그 문서가 기기 음성을 부른 적 없음)", async () => {
    const scope = scopeChain({ recognitions: [LIVE_REAL] });
    await prefetched(scope);
    scope.gate.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(500);
    // 받아 온 소리를 읽는 중 읽기 끊기
    const cut = scope.gate.speak(TEACHER, OPTIONS);
    await vi.advanceTimersByTimeAsync(100);
    expect(fakeAudio().playing).toBe(1);
    scope.gate.cancelSpeaking();
    expect(await cut).toEqual({ kind: "cancelled" });
    // 받아 온 소리를 읽는 중 듣기(읽기를 끊고 듣는다)
    const beforeListen = scope.gate.speak(TEACHER, OPTIONS);
    await vi.advanceTimersByTimeAsync(100);
    expect(fakeAudio().playing).toBe(1);
    const real = scope.gate.listen(RULE);
    expect(await beforeListen).toEqual({ kind: "cancelled" });
    await vi.advanceTimersByTimeAsync(3000);
    await real.outcome;
    await vi.advanceTimersByTimeAsync(discard.openAfterMs + 100);
    // 받아 온 소리를 읽는 중 쪽 숨김
    const hidden = scope.gate.speak(TEACHER, OPTIONS);
    await vi.advanceTimersByTimeAsync(100);
    hidePage();
    expect(await hidden).toEqual({ kind: "cancelled" });
    showPage();
    scope.gate.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(500);
    // 받아 온 소리를 읽는 중 계기(바꿈이 걸리면 재생 중인 소리를 멈춘다)
    const switched = scope.gate.speak(TEACHER, OPTIONS);
    await vi.advanceTimersByTimeAsync(100);
    expect(fakeAudio().playing).toBe(1);
    scope.switcher.trigger("mic");
    expect(await switched).toEqual({ kind: "cancelled" });
    scope.gate.cancelSpeaking();
    scope.gate.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(scope.reloads).toEqual(["?voice=mic"]);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(scope.synth.speak).not.toHaveBeenCalled();
    expect(scope.synth.cancel).not.toHaveBeenCalled();
  });

  it("AC-31k tts.keep_ai 참: 층이 스스로 부른 짧은 말이 두 번 소리 없음이어도 기기 음성 0 · 새로 불러오기 0 이고, 다음 누름에서 진짜 듣기가 열린다", async () => {
    const scope = scopeChain({
      keep: true,
      endpoint: fakeEndpoint([], { after: 50, result: "error" }),
      recognitions: [DEAD_DISCARD, DEAD_DISCARD, LIVE_REAL],
    });
    scope.gate.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(500);
    for (const text of ["Say it again.", "One more time."]) {
      const said = scope.layer.port.speak(text, { rate: 1, pitch: 0.97 });
      await vi.advanceTimersByTimeAsync(ttsClient.fetchTimeoutMs * 4);
      expect(await said).toEqual({ kind: "ended", heard: "not_played" });
    }
    const before = scope.trace.filter((e) => e.kind === "listen-begin").length;
    const real = scope.gate.listen(RULE);
    await vi.advanceTimersByTimeAsync(discard.minMs + discard.gapMs + 3000);
    expect(
      scope.trace.filter((e) => e.kind === "listen-begin").length,
    ).toBeGreaterThan(before);
    real.cancel();
    expect(fakeSpeech().spoken).toEqual([]);
    expect(scope.synth.speak).not.toHaveBeenCalled();
    expect(scope.reloads).toEqual([]);
    expect(scope.stored).toEqual([]);
  });

  it("AC-31b 숨김 → 보임 뒤 범위 안 감싸개가 소리 출력을 누름 밖에서 깨우고(깨우는 중으로 셈), 재우기 · 닫기는 0 이다", async () => {
    const scope = scopeChain({
      wake: { afterMs: 120 },
      audio: { initial: "suspended" },
    });
    scope.gate.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(200);
    expect(scope.doc.isAwake()).toBe(true);
    const resumes = fakeAudio().resumes;
    const wake = vi.spyOn(scope.doc.output, "wake");
    hidePage();
    showPage();
    expect(wake.mock.calls).toEqual([["resume"]]);
    expect(fakeAudio().contexts).toBe(1);
    expect(fakeAudio().resumes).toBe(resumes);
    expect(audioSleeps()).toEqual({ suspends: 0, closes: 0 });
  });
});
