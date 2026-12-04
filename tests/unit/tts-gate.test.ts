// 준비 기다림 감싸개(AI 음성 plan 묶음 라 · 정한 것 1 · 2 · 11 · 접점 마, spec 설계 3 '준비 기다림 감싸개' · '발화 감시' (1) · 설계 5,
// 정본 AC-28c · AC-28f · AC-28g · AC-28i). 감싸개 → 음성 접점(문서 단위 객체) → 가짜 소리 출력 · 가짜 Web Speech · 가짜 끝점 사슬로,
// 바뀌는 조건 다섯마다 그 문장이 처음부터 기기 음성이고 다음 문장은 다시 요청하는지, 이어진 대신 음성 · '쉬는 중' 뒤 요청 0,
// 이름 확인 · 잠김은 셈에 들지 않음, 기다리는 동안 끊기 · 듣기 · 숨김이 요청을 끊고 늦은 소리를 내지 않음을 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));

import { TTS_TEXT_MAX_CHARS } from "@/core/tts/path";
import { ttsRateOf } from "@/core/tts/rate";
import { createBrowserSpeech } from "@/lib/speech/browser";
import { teacherSpeech } from "@/lib/speech/teacher";
import type {
  SpeakOptions,
  SpeakOutcome,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import type { FakeAudioConfig } from "@/lib/tts/fake-audio";
import { ttsGate, ttsLineFor } from "@/lib/tts/gate";
import {
  cleanupDevice,
  type EndpointReply,
  fakeAudio,
  fakeEndpoint,
  fakeSpeech,
  hidePage,
  installDevice,
  KNOWN_WORDS,
  makeDocument,
  PEOPLE,
  speech,
  ttsClient,
} from "./tts-device-harness";

const MADE: SpeakOptions = { rate: 1, tts: { kind: "made", named: false } };

function chain(
  options: {
    audio?: Partial<FakeAudioConfig>;
    plan?: EndpointReply[];
    fallback?: EndpointReply;
  } = {},
) {
  installDevice({
    ...(options.audio ? { audio: options.audio } : {}),
    recognitions: [{ events: [{ at: 5, type: "start" }] }],
  });
  const endpoint = fakeEndpoint(options.plan ?? [], options.fallback);
  const doc = makeDocument(endpoint);
  const trace: SpeechTraceEntry[] = [];
  const browser = createBrowserSpeech({
    settings: speech,
    onTrace: (entry) => trace.push(entry),
    tts: doc,
  });
  const gate = ttsGate(browser, {
    document: doc,
    settings: ttsClient,
    teacherKey: "mina",
    verdict: { name: "macOS Chrome 146" },
    knownWords: KNOWN_WORDS,
    people: PEOPLE,
    speech,
    sessionId: "s-1",
  });
  /** 한 문장을 읽고 끝까지 돌린다. */
  async function read(text: string, speakOptions: SpeakOptions = MADE) {
    const p = gate.speak(text, speakOptions);
    await vi.advanceTimersByTimeAsync(ttsClient.fetchTimeoutMs + 6000);
    return p;
  }
  const paths = () =>
    // 잠금 풀기의 소리 없는 글은 읽기가 아니다
    trace.flatMap((e) =>
      e.kind === "speak" && e.text.trim() !== ""
        ? [[e.text, e.path, e.why]]
        : [],
    );
  return { endpoint, doc, gate, trace, read, paths };
}

const PLAYED: SpeakOutcome = { kind: "ended", heard: "played" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});
afterEach(() => cleanupDevice());

describe("읽기 줄과 빠르기(AC-28c)", () => {
  it("AC-28c 합성 빠르기는 기기가 넘긴 빠르기 × tts.rate_factor 를 한 번에 소수 둘째 자리로 맞춘 값이고(천천히 읽기도 중간 반올림 없음) 높이는 싣지 않는다", () => {
    const ctx = { teacherKey: "rio", settings: { rateFactor: 0.9 }, speech };
    const band = 0.85;
    const slow = 0.9;
    expect(ttsLineFor("Hi.", { rate: band, pitch: 0.97 }, ctx)).toEqual({
      text: "Hi.",
      use: "teacher_en",
      lang: speech.lang,
      teacher: "rio",
      rate: ttsRateOf(band, 0.9),
      kind: "fixed",
    });
    expect(
      ttsLineFor(
        "Hi.",
        { rate: band * slow, tts: { kind: "fixed", named: false } },
        ctx,
      )?.rate,
    ).toBe(ttsRateOf(band * slow, 0.9));
  });

  it("AC-28c 이 판에서 AI 음성으로 읽지 않는 읽기(한국어 줄 · 글 자료 · 빠르기 없음 · 선생님 없음)는 줄이 없다", () => {
    const ctx = { teacherKey: "mina", settings: { rateFactor: 1 }, speech };
    expect(
      ttsLineFor("안녕", { rate: 1, lang: "ko-KR", pitch: 1 }, ctx),
    ).toBeUndefined();
    expect(ttsLineFor("Apple.", { rate: 1 }, ctx)).toBeUndefined();
    expect(ttsLineFor("Hi.", { pitch: 1 }, ctx)).toBeUndefined();
    expect(
      ttsLineFor(
        "Hi.",
        { rate: 1, pitch: 1 },
        { ...ctx, teacherKey: undefined },
      ),
    ).toBeUndefined();
    expect(
      ttsLineFor(
        "Hi, I'm Rio.",
        { rate: 1, tts: { kind: "fixed", named: false, teacher: "rio" } },
        ctx,
      )?.teacher,
    ).toBe("rio");
  });
});

describe("준비 기다림과 대신 음성(AC-28g · AC-28i)", () => {
  it("AC-28i 준비된 소리는 AI 음성으로 읽고, 1초 넘게 걸렸어도 기다림 상한 안이면 AI 음성이다", async () => {
    const { read, endpoint, paths } = chain({
      fallback: { after: 1500, result: "ok" },
    });
    expect(await read("Good morning!")).toEqual(PLAYED);
    expect(paths()).toEqual([["Good morning!", "ai", undefined]]);
    expect(endpoint.bodies).toHaveLength(1);
    expect(fakeSpeech().spoken).toEqual([]);
  });

  it("AC-28i 바뀌는 조건 (1) 시간 넘김 · (2) 차례 뒤 요청 오류 · (4) 풀기 실패 · (5) 시작 실패마다 그 문장이 처음부터 기기 음성이고 다음 문장은 다시 요청해 AI 음성이다", async () => {
    const cases: [string, Parameters<typeof chain>[0], string][] = [
      [
        "timeout",
        { plan: [{ after: ttsClient.fetchTimeoutMs * 2, result: "ok" }] },
        "timeout",
      ],
      ["error", { plan: [{ after: 50, result: "error" }] }, "error"],
      ["decode", { audio: { decode: "fail" } }, "decode"],
      ["start", { audio: { clock: "stuck" } }, "start"],
    ];
    for (const [name, options, why] of cases) {
      const { read, endpoint, paths } = chain(options);
      expect(await read("First sentence."), name).toEqual(PLAYED);
      expect(fakeAudio().sounded, name).toBe(0);
      expect(fakeSpeech().spoken, name).toEqual(["First sentence."]);
      fakeAudio().config.decode = "ok";
      fakeAudio().config.clock = "runs";
      expect(await read("Second sentence."), name).toEqual(PLAYED);
      expect(paths().at(-1), name).toEqual([
        "Second sentence.",
        "ai",
        undefined,
      ]);
      expect(
        paths().some(([, p, w]) => p === "device" && w === why),
        name,
      ).toBe(true);
      expect(
        endpoint.bodies.filter((b) => b.text === "First sentence.").length,
        name,
      ).toBeLessThanOrEqual(2);
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
    }
  });

  it("AC-28i 바뀌는 조건 (3) '쉬는 중' 답 뒤에는 그 수업에서 소리 요청이 0이고 모두 기기 음성이다", async () => {
    const { read, endpoint, paths } = chain({
      plan: [{ after: 50, result: "resting" }],
    });
    await read("One.");
    await read("Two.");
    await read("Three.");
    expect(endpoint.bodies.map((b) => b.text)).toEqual(["One."]);
    expect(paths().map(([, p, w]) => [p, w])).toEqual([
      ["device", "resting"],
      ["device", "resting"],
      ["device", "resting"],
    ]);
  });

  it("AC-28i 대신 음성이 tts.fallback_streak_max 번 이어지면 그 수업에서 소리 요청이 0이다", async () => {
    const { read, endpoint, doc } = chain({
      fallback: { after: 50, result: "error" },
    });
    for (let i = 0; i < ttsClient.fallbackStreakMax; i += 1)
      await read(`Fail ${i}.`);
    expect(doc.lesson().stopped).toBe("streak");
    const sent = endpoint.bodies.length;
    expect(await read("After the streak.")).toEqual(PLAYED);
    expect(endpoint.bodies.length).toBe(sent);
  });

  it("AC-28i 글 길이 상한을 넘는 글은 소리 요청 없이 기기 음성이다", async () => {
    const { read, endpoint, paths } = chain();
    const long = `${"word ".repeat(TTS_TEXT_MAX_CHARS / 5)}end.`;
    expect(await read(long)).toEqual(PLAYED);
    expect(endpoint.bodies).toEqual([]);
    expect(paths()[0]?.slice(1)).toEqual(["device", "length"]);
  });

  it("AC-28i 이름 확인에 걸린 그때 만든 글은 소리 요청 없이 기기 음성이고 셈에 들지 않으며, 다음 문장 · 호칭 든 글은 AI 음성이다", async () => {
    const { read, endpoint, paths, doc } = chain();
    doc.noteChild("I play with jimin");
    expect(await read("Do you play with Jimin every day?")).toEqual(PLAYED);
    expect(await read("That sounds fun, Sky!")).toEqual(PLAYED);
    expect(paths().map(([, p, w]) => [p, w])).toEqual([
      ["device", "name"],
      ["ai", undefined],
    ]);
    expect(JSON.stringify(endpoint.bodies)).not.toContain("Jimin");
    expect(doc.lesson()).toEqual({ streak: 0, stopped: null });
  });

  it("AC-28g 소리 출력이 깨어 있지 않음을 아는 동안은 시작 상한을 기다리지 않고 곧바로 대신 음성(잠김)이고 셈에 들지 않으며, 다음 누름 뒤의 읽기는 AI 음성이다", async () => {
    const { read, gate, endpoint, paths, doc } = chain({
      audio: { initial: "suspended", resume: "never" },
    });
    const p = gate.speak("Locked line.", MADE);
    await vi.advanceTimersByTimeAsync(0);
    expect(fakeSpeech().spoken).toEqual(["Locked line."]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual(PLAYED);
    expect(endpoint.bodies).toEqual([]);
    expect(doc.lesson()).toEqual({ streak: 0, stopped: null });
    fakeAudio().config.resume = "ok";
    gate.unlockFromGesture();
    expect(await read("Awake line.")).toEqual(PLAYED);
    expect(paths().map(([, p2, w]) => [p2, w])).toEqual([
      ["device", "locked"],
      ["ai", undefined],
    ]);
  });
});

describe("기다리는 동안(AC-28g · AC-28f · 정한 것 11)", () => {
  it("AC-28g 기다리는 동안에는 안쪽에 읽기가 넘어가지 않고, 읽기 끊기 · 듣기 · 마이크 확인 · 쪽 숨김 · 새 읽기가 요청을 끊으며 그 읽기는 fetching 표지로 끝나고 늦은 소리는 나지 않는다", async () => {
    const stops: [string, (c: ReturnType<typeof chain>) => void][] = [
      ["cancel", (c) => c.gate.cancelSpeaking()],
      [
        "listen",
        (c) => c.gate.listen({ endSilenceMs: 1000, chunkMs: 60000 }).cancel(),
      ],
      ["mic", (c) => void c.gate.checkMicrophone()],
      ["hidden", () => hidePage()],
      [
        "next",
        (c) =>
          void c.gate.speak("Locked?", { rate: 1, lang: "ko-KR", pitch: 1 }),
      ],
    ];
    for (const [name, stop] of stops) {
      const c = chain({ fallback: { after: 800, result: "ok" } });
      const p = c.gate.speak("Waiting line.", MADE);
      await vi.advanceTimersByTimeAsync(100);
      expect(c.gate.isFetching(), name).toBe(true);
      expect(
        c.trace.filter((e) => e.kind === "speak"),
        name,
      ).toEqual([]);
      stop(c);
      expect(await p, name).toEqual({ kind: "cancelled", fetching: true });
      expect(c.gate.isFetching(), name).toBe(false);
      expect(
        c.endpoint.aborted.map((b) => b.text),
        name,
      ).toEqual(["Waiting line."]);
      await vi.advanceTimersByTimeAsync(3000);
      expect(fakeAudio().starts, name).toEqual([]);
      expect(fakeSpeech().spoken.includes("Waiting line."), name).toBe(false);
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
    }
  });

  it("AC-28f 감싸개가 돌려주는 접점에는 미리 받기 메서드가 없다(미리 받기는 문서 단위 객체가 한다)", () => {
    const { gate } = chain();
    expect(Object.keys(gate).filter((k) => /prefetch/i.test(k))).toEqual([]);
  });

  it("AC-28g 선생님 감싸개 안쪽에서 말하기 상태는 실제 소리 시작에만 켜진다(가져오는 동안은 꺼져 있다)", async () => {
    const { gate } = chain({ fallback: { after: 600, result: "ok" } });
    const speaking: boolean[] = [];
    const teacher = teacherSpeech(gate, {
      pitch: 1.08,
      voicePrefer: [],
      onSpeaking: (s) => speaking.push(s),
    });
    const p = teacher.speak("Hello there!", { rate: 1 });
    await vi.advanceTimersByTimeAsync(300);
    expect(speaking).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual(PLAYED);
    expect(speaking).toEqual([true, false]);
    expect(fakeAudio().sounded).toBe(1);
  });

  it("AC-28i 한국어 줄은 이 판에서 지금 길 그대로(요청 0 · 기록 칸 없음)이다", async () => {
    const { read, endpoint, trace } = chain();
    await read("안녕하세요", { rate: 1, lang: "ko-KR", pitch: 1.08 });
    expect(endpoint.bodies).toEqual([]);
    expect(trace.some((e) => e.kind === "speak" && "path" in e)).toBe(false);
  });
});

describe("고침 1: 감싸개를 닫으면(검토 rev-ra M-5)", () => {
  it("AC-28f 감싸개를 닫으면 남은 미리 받기 줄이 더 나가지 않는다", async () => {
    const { gate, doc, endpoint } = chain({
      fallback: { after: 1000, result: "ok" },
    });
    const ctx = { teacherKey: "mina", settings: ttsClient, speech };
    for (let i = 0; i < ttsClient.prefetchConcurrency + 3; i += 1) {
      const l = ttsLineFor(`Ahead ${i}.`, MADE, ctx);
      if (l) doc.prefetch(l);
    }
    const sent = endpoint.bodies.length;
    gate.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(endpoint.bodies).toHaveLength(sent);
    expect(endpoint.aborted).toHaveLength(sent);
  });
});
