// 버리는 듣기와 닿는 약속의 켜는 판 1 몫(AI 음성 spec 설계 4 '접점이 지킬 약속' · plan 증명 AC-8 (나) 켜는 판 1 몫, 정본 AC-28h).
// 진짜 버리는 듣기 층 · 기계는 고치지도 쓰지도 않고, 층 자리에 받은 읽기를 적는 가짜 층(그대로 넘김)을 두어 감싸개 → 가짜 층 → 음성 접점
// 사슬로 본다: 가져오는 동안 층에 읽기가 없음 · 진짜 듣기가 열린 동안 재생 0 · 읽는 중이 재생 중 참이고 끊은 뒤 거짓 · 기계가 스스로 부른
// 줄은 받아 둔 소리를 새 요청 없이 씀 · 받아 온 소리의 시작 실패가 층에 '들려주지 못함'으로 닿지 않음.
// tts.ios_mix · tts.output_sleep 몫은 켜는 판 2 다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));

import { createBrowserSpeech } from "@/lib/speech/browser";
import type {
  SpeakOptions,
  SpeakOutcome,
  SpeechPort,
} from "@/lib/speech/types";
import type { FakeAudioConfig } from "@/lib/tts/fake-audio";
import { ttsGate, ttsLineFor } from "@/lib/tts/gate";
import {
  cleanupDevice,
  fakeAudio,
  fakeEndpoint,
  fakeSpeech,
  installDevice,
  KNOWN_WORDS,
  makeDocument,
  PEOPLE,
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
    knownWords: KNOWN_WORDS,
    people: PEOPLE,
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
