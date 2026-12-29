// 준비 기다림 감싸개(AI 음성 plan 묶음 라 · 정한 것 1 · 2 · 11 · 접점 마, spec 설계 3 '준비 기다림 감싸개' · '발화 감시' (1) · 설계 5,
// 정본 AC-28c · AC-28f · AC-28g · AC-28i). 감싸개 → 음성 접점(문서 단위 객체) → 가짜 소리 출력 · 가짜 Web Speech · 가짜 끝점 사슬로,
// 바뀌는 조건 다섯마다 그 문장이 처음부터 기기 음성이고 다음 문장은 다시 요청하는지, 이어진 대신 음성 · '쉬는 중' 뒤 요청 0,
// 아이가 말한 이름이 든 글도 AI 음성(13절 C265) · 잠김은 셈에 들지 않음, 기다리는 동안 끊기 · 듣기 · 숨김이 요청을 끊고 늦은 소리를 내지 않음을 본다.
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
  type FakeWake,
  fakeAudio,
  fakeEndpoint,
  fakeSpeech,
  hidePage,
  installDevice,
  makeDocument,
  speech,
  ttsClient,
  ttsKeepClient,
} from "./tts-device-harness";

const MADE: SpeakOptions = { rate: 1, tts: { kind: "made", named: false } };

function chain(
  options: {
    audio?: Partial<FakeAudioConfig>;
    plan?: EndpointReply[];
    fallback?: EndpointReply;
    wake?: FakeWake;
    /** 참이면 tts.keep_ai 를 켠 설정(13절 C363). */
    keep?: boolean;
    /** 선생님별 고른 목소리(13절 C362). */
    voices?: Record<string, string>;
  } = {},
) {
  const settings = options.keep === true ? ttsKeepClient : ttsClient;
  const missed: string[] = [];
  installDevice({
    ...(options.audio ? { audio: options.audio } : {}),
    recognitions: [{ events: [{ at: 5, type: "start" }] }],
  });
  const endpoint = fakeEndpoint(options.plan ?? [], options.fallback);
  const doc = makeDocument(
    endpoint,
    options.wake === undefined ? {} : { wake: options.wake },
  );
  const trace: SpeechTraceEntry[] = [];
  const browser = createBrowserSpeech({
    settings: speech,
    onTrace: (entry) => trace.push(entry),
    tts: doc,
    ...(options.keep === true
      ? { keepAi: true, onVoice: ({ why }) => missed.push(why) }
      : {}),
  });
  const gate = ttsGate(browser, {
    document: doc,
    settings,
    teacherKey: "mina",
    ...(options.voices ? { voices: options.voices } : {}),
    verdict: { name: "macOS Chrome 146" },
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
  return { endpoint, doc, gate, trace, read, paths, missed };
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

describe("고른 목소리(13절 C362)", () => {
  const voices = { mina: "leda", leo: "fenrir" };

  it("읽는 선생님의 후보를 싣고('인사 듣기'는 그 후보의 선생님), 고르지 않은 선생님의 줄에는 칸이 없다", () => {
    const ctx = { teacherKey: "mina", settings: { rateFactor: 1 }, speech };
    const greet = (teacher: string): SpeakOptions => ({
      rate: 1,
      tts: { kind: "fixed", named: false, teacher },
    });
    const picked = { ...ctx, voices };
    expect(ttsLineFor("Hi.", MADE, picked)?.voice).toBe("leda");
    expect(ttsLineFor("Hi.", greet("leo"), picked)?.voice).toBe("fenrir");
    for (const [options, context] of [
      [greet("rio"), picked],
      [MADE, ctx],
      [MADE, { ...ctx, voices: { leo: "fenrir" } }],
    ] as const) {
      const line = ttsLineFor("Hi.", options, context);
      expect(line).toBeDefined();
      expect(line).not.toHaveProperty("voice");
    }
  });

  it("감싸개로 읽으면 고른 후보로 청한다", async () => {
    const picked = chain({ voices });
    expect(await picked.read("Good morning!")).toEqual(PLAYED);
    expect(picked.endpoint.bodies).toEqual([
      expect.objectContaining({ teacher: "mina", voice: "leda" }),
    ]);
  });

  it("고르지 않은 수업의 요청 본문은 지금과 같다", async () => {
    const plain = chain();
    expect(await plain.read("Good morning!")).toEqual(PLAYED);
    expect(plain.endpoint.bodies).toEqual([
      {
        text: "Good morning!",
        use: "teacher_en",
        lang: speech.lang,
        teacher: "mina",
        rate: ttsRateOf(1, ttsClient.rateFactor),
        kind: "made",
        sessionId: "s-1",
      },
    ]);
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

  it("AC-28i 아이가 말한 이름이 든 그때 만든 글도 다른 글과 같이 소리 요청이 나가고 AI 음성으로 읽힌다(13절 C265)", async () => {
    const { read, endpoint, paths, doc } = chain();
    expect(await read("Do you play with Jimin every day?")).toEqual(PLAYED);
    expect(await read("That sounds fun, Sky!")).toEqual(PLAYED);
    expect(paths().map(([, p, w]) => [p, w])).toEqual([
      ["ai", undefined],
      ["ai", undefined],
    ]);
    expect(endpoint.bodies.map((b) => b.text)).toEqual([
      "Do you play with Jimin every day?",
      "That sounds fun, Sky!",
    ]);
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

describe("누름이 소리 출력을 깨우는 중(C255 보완 4)", () => {
  const FIXED: SpeakOptions = { rate: 1, tts: { kind: "fixed", named: false } };
  /** 깨우기를 부른 뒤 깨어나기까지(시작 상한 안 — 시험 값). */
  const WAKE_MS = Math.floor(ttsClient.startTimeoutMs / 4);
  /** 소리 없는 잠금 풀기 글을 뺀 기기 발화. */
  const deviceSpoken = () => fakeSpeech().spoken.filter((t) => t.trim() !== "");

  it("AC-28g 누름이 깨우는 중에 같은 차례로 부른 읽기는 깨어나기를 기다린 뒤 AI 음성이다(기기 발화 0 · 합성 요청 1)", async () => {
    const c = chain({
      audio: { initial: "suspended" },
      wake: { afterMs: WAKE_MS },
    });
    c.gate.unlockFromGesture();
    const p = c.gate.speak("Hello from Mina.", FIXED);
    await vi.advanceTimersByTimeAsync(WAKE_MS - 1);
    expect(c.endpoint.bodies).toEqual([]);
    expect(c.gate.isFetching()).toBe(true);
    await vi.advanceTimersByTimeAsync(ttsClient.fetchTimeoutMs + 6000);
    expect(await p).toEqual(PLAYED);
    expect(c.paths()).toEqual([["Hello from Mina.", "ai", undefined]]);
    expect(deviceSpoken()).toEqual([]);
    expect(c.endpoint.bodies).toHaveLength(1);
  });

  it("AC-28g 누름이 깨우는 중이면 미리 받아 둔 줄도 깨어나기를 기다린 뒤 새 요청 없이 AI 음성이다", async () => {
    const c = chain({
      audio: { initial: "suspended" },
      wake: { afterMs: WAKE_MS, ignoreFirst: 1 },
    });
    const ctx = { teacherKey: "mina", settings: ttsClient, speech };
    const l = ttsLineFor("Hello from Mina.", FIXED, ctx);
    if (l) c.doc.prefetch(l);
    await vi.advanceTimersByTimeAsync(ttsClient.fetchTimeoutMs);
    expect(c.endpoint.bodies).toHaveLength(1);
    c.gate.unlockFromGesture();
    expect(await c.read("Hello from Mina.", FIXED)).toEqual(PLAYED);
    expect(c.paths()).toEqual([["Hello from Mina.", "ai", undefined]]);
    expect(deviceSpoken()).toEqual([]);
    expect(c.endpoint.bodies).toHaveLength(1);
  });

  it("AC-28g 누름의 깨우기가 끝내 깨우지 못하면 tts.start_timeout_ms 뒤에 기기 음성(잠김)이고 합성 요청은 0 이다", async () => {
    const c = chain({ audio: { initial: "suspended" }, wake: "pending" });
    c.gate.unlockFromGesture();
    const p = c.gate.speak("Hello from Mina.", FIXED);
    await vi.advanceTimersByTimeAsync(ttsClient.startTimeoutMs - 1);
    expect(deviceSpoken()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(deviceSpoken()).toEqual(["Hello from Mina."]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual(PLAYED);
    expect(c.paths()).toEqual([["Hello from Mina.", "device", "locked"]]);
    expect(c.endpoint.bodies).toEqual([]);
    expect(c.doc.lesson()).toEqual({ streak: 0, stopped: null });
  });

  it("AC-28g 누름에서 깨우기를 부른 적이 없는 문서는 기다리지 않고 곧바로 기기 음성(잠김)이다(수업을 열 때의 깨워 보기는 셈에 들지 않는다)", async () => {
    const c = chain({
      audio: { initial: "suspended" },
      wake: { afterMs: WAKE_MS },
    });
    const p = c.gate.speak("Hello from Mina.", FIXED);
    await vi.advanceTimersByTimeAsync(0);
    expect(deviceSpoken()).toEqual(["Hello from Mina."]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual(PLAYED);
    expect(c.paths()).toEqual([["Hello from Mina.", "device", "locked"]]);
    expect(c.endpoint.bodies).toEqual([]);
  });

  it("AC-28g 깨어나기를 기다리는 동안 새 읽기가 오면 앞 읽기는 fetching 표지로 끊기고, 뒤 읽기가 깨어난 뒤 AI 음성으로 나며 소리가 겹치지 않는다", async () => {
    const c = chain({
      audio: { initial: "suspended" },
      wake: { afterMs: WAKE_MS },
    });
    c.gate.unlockFromGesture();
    const first = c.gate.speak("First line.", FIXED);
    await vi.advanceTimersByTimeAsync(Math.floor(WAKE_MS / 2));
    const second = c.gate.speak("Second line.", FIXED);
    expect(await first).toEqual({ kind: "cancelled", fetching: true });
    await vi.advanceTimersByTimeAsync(ttsClient.fetchTimeoutMs + 6000);
    expect(await second).toEqual(PLAYED);
    expect(c.paths()).toEqual([["Second line.", "ai", undefined]]);
    expect(c.endpoint.bodies.map((b) => b.text)).toEqual(["Second line."]);
    expect(deviceSpoken()).toEqual([]);
    expect(fakeAudio().sounded).toBe(1);
  });

  it("AC-28g 깨어나기를 기다리는 동안 읽기 끊기 · 쪽 숨김 · 닫기가 오면 그 읽기는 fetching 표지로 끝나고 늦은 소리 · 요청이 없다", async () => {
    const stops: [string, (c: ReturnType<typeof chain>) => void][] = [
      ["cancel", (c) => c.gate.cancelSpeaking()],
      ["hidden", () => hidePage()],
      ["dispose", (c) => c.gate.dispose()],
    ];
    for (const [name, stop] of stops) {
      const c = chain({
        audio: { initial: "suspended" },
        wake: { afterMs: WAKE_MS },
      });
      c.gate.unlockFromGesture();
      const p = c.gate.speak("Waiting line.", FIXED);
      await vi.advanceTimersByTimeAsync(Math.floor(WAKE_MS / 2));
      stop(c);
      expect(await p, name).toEqual({ kind: "cancelled", fetching: true });
      expect(c.gate.isFetching(), name).toBe(false);
      await vi.advanceTimersByTimeAsync(ttsClient.fetchTimeoutMs + 6000);
      expect(c.endpoint.bodies, name).toEqual([]);
      expect(fakeAudio().starts, name).toEqual([]);
      expect(deviceSpoken(), name).toEqual([]);
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
    }
  });

  it("AC-28g 깨우는 중에 온 아이가 말한 이름이 든 글도 다른 글처럼 깨어나기를 기다린 뒤 AI 음성으로 읽히고 기기 음성은 없다(13절 C265)", async () => {
    const c = chain({
      audio: { initial: "suspended" },
      wake: { afterMs: WAKE_MS },
    });
    c.gate.unlockFromGesture();
    const p = c.gate.speak("Is Jimin your friend?", MADE);
    await vi.advanceTimersByTimeAsync(0);
    expect(deviceSpoken()).toEqual([]);
    await vi.advanceTimersByTimeAsync(ttsClient.fetchTimeoutMs + 6000);
    expect(await p).toEqual(PLAYED);
    expect(c.paths()).toEqual([["Is Jimin your friend?", "ai", undefined]]);
    expect(c.endpoint.bodies.map((b) => b.text)).toEqual([
      "Is Jimin your friend?",
    ]);
    expect(deviceSpoken()).toEqual([]);
  });

  it("AC-28g 깨우는 중에도 글 길이 상한을 넘는 글은 기다리지 않고 곧바로 기기 음성(length)이고 요청이 없다", async () => {
    const c = chain({
      audio: { initial: "suspended" },
      wake: { afterMs: WAKE_MS },
    });
    c.gate.unlockFromGesture();
    const long = `${"word ".repeat(TTS_TEXT_MAX_CHARS / 5)}end.`;
    const p = c.gate.speak(long, MADE);
    await vi.advanceTimersByTimeAsync(0);
    expect(deviceSpoken()).toEqual([long]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toEqual(PLAYED);
    expect(c.paths()).toEqual([[long, "device", "length"]]);
    expect(c.endpoint.bodies).toEqual([]);
  });
});

describe("끝까지 AI 음성(tts.keep_ai 참 — 13절 C363)", () => {
  const NOT_PLAYED: SpeakOutcome = { kind: "ended", heard: "not_played" };
  const [firstWait = 0, secondWait = 0] = ttsKeepClient.keepRetryWaitsMs;
  const ERROR: EndpointReply = { after: 100, result: "error" };
  const deviceSpoken = () => fakeSpeech().spoken.filter((t) => t.trim() !== "");

  /** 읽기 하나를 끝날 때까지 돌리고 걸린 시간을 함께 준다. */
  async function readTimed(c: ReturnType<typeof chain>, text: string) {
    const from = performance.now();
    let at: number | undefined;
    const p = c.gate.speak(text, MADE).then((o) => {
      at = performance.now() - from;
      return o;
    });
    await vi.advanceTimersByTimeAsync(ttsKeepClient.keepWaitMs + 6000);
    return { outcome: await p, took: at };
  }

  it("AC-31k · AC-31l 요청이 두 번 실패하고 셋째에 오면 쉼을 두고 다시 청한 소리로 읽는다(요청 셋 · 기기 음성 0)", async () => {
    const c = chain({ keep: true, plan: [ERROR, ERROR] });
    const at: number[] = [];
    const push = c.endpoint.bodies.push.bind(c.endpoint.bodies);
    vi.spyOn(c.endpoint.bodies, "push").mockImplementation((...b) => {
      at.push(performance.now());
      return push(...b);
    });
    expect((await readTimed(c, "Three tries.")).outcome).toEqual(PLAYED);
    expect(c.endpoint.bodies).toHaveLength(3);
    expect(at.map((t) => t - (at[0] ?? 0))).toEqual([
      0,
      100 + firstWait,
      200 + firstWait + secondWait,
    ]);
    expect(c.paths()).toEqual([["Three tries.", "ai", undefined]]);
    expect(deviceSpoken()).toEqual([]);
    expect(c.missed).toEqual([]);
  });

  it("AC-31k · AC-31l 세 번 모두 실패하면 그 문장만 소리 없음이고 다음 문장은 AI 음성이다", async () => {
    const c = chain({ keep: true, plan: [ERROR, ERROR, ERROR] });
    expect((await readTimed(c, "All failed.")).outcome).toEqual(NOT_PLAYED);
    expect(c.endpoint.bodies).toHaveLength(3);
    expect(c.missed).toEqual(["error"]);
    expect((await readTimed(c, "Next one.")).outcome).toEqual(PLAYED);
    expect(c.paths()).toEqual([["Next one.", "ai", undefined]]);
    expect(deviceSpoken()).toEqual([]);
  });

  it("AC-31l 기다림의 상한은 tts.keep_wait_ms 이고, 앞 문장이 실패했으면 tts.fetch_timeout_ms 이며, 소리가 나면 되돌아온다", async () => {
    const late: EndpointReply = { after: 60_000, result: "ok" };
    const c = chain({
      keep: true,
      plan: [late, late, { after: 100, result: "ok" }, late],
    });
    expect(await readTimed(c, "One.")).toEqual({
      outcome: NOT_PLAYED,
      took: ttsKeepClient.keepWaitMs,
    });
    expect(await readTimed(c, "Two.")).toEqual({
      outcome: NOT_PLAYED,
      took: ttsKeepClient.fetchTimeoutMs,
    });
    expect((await readTimed(c, "Three.")).outcome).toEqual(PLAYED);
    expect((await readTimed(c, "Four.")).took).toBe(ttsKeepClient.keepWaitMs);
    expect(c.missed).toEqual(["timeout", "timeout", "timeout"]);
    expect(deviceSpoken()).toEqual([]);
  });

  it("AC-31l 상한 뒤에 늦게 온 소리는 다시 듣기에서 새 요청 없이 난다", async () => {
    const c = chain({
      keep: true,
      plan: [{ after: ttsKeepClient.keepWaitMs + 500, result: "ok" }],
    });
    expect((await readTimed(c, "Late one.")).outcome).toEqual(NOT_PLAYED);
    expect(c.endpoint.aborted).toEqual([]);
    expect((await readTimed(c, "Late one.")).outcome).toEqual(PLAYED);
    expect(c.endpoint.bodies).toHaveLength(1);
  });

  it("AC-31k · AC-31p 실패가 tts.fallback_streak_max 보다 많이 이어져도 다음 문장은 AI 음성을 청한다", async () => {
    const count = ttsClient.fallbackStreakMax + 1;
    const c = chain({
      keep: true,
      plan: Array.from({ length: count * 3 }, () => ERROR),
    });
    for (let i = 0; i < count; i += 1)
      expect((await readTimed(c, `Miss ${i}.`)).outcome).toEqual(NOT_PLAYED);
    expect((await readTimed(c, "Back again.")).outcome).toEqual(PLAYED);
    expect(deviceSpoken()).toEqual([]);
  });

  it("AC-31k 글 길이 상한을 넘는 글은 요청 없이 그 문장만 소리 없음이다", async () => {
    const c = chain({ keep: true });
    const long = "a".repeat(TTS_TEXT_MAX_CHARS + 1);
    expect((await readTimed(c, long)).outcome).toEqual(NOT_PLAYED);
    expect(c.endpoint.bodies).toEqual([]);
    expect(c.missed).toEqual(["length"]);
    expect((await readTimed(c, "Short.")).outcome).toEqual(PLAYED);
  });

  it("AC-31k 읽을 때 소리 출력이 자고 있으면 누름 밖에서 깨워 기다린 뒤 읽는다", async () => {
    const c = chain({
      keep: true,
      audio: { initial: "suspended" },
      // 수업을 열 때의 깨워 보기는 듣지 않는다
      wake: { afterMs: 300, ignoreFirst: 1 },
    });
    expect((await readTimed(c, "Wake up first.")).outcome).toEqual(PLAYED);
    expect(c.missed).toEqual([]);
    expect(deviceSpoken()).toEqual([]);
  });

  it("AC-31k 끝내 깨지 않으면 tts.start_timeout_ms 뒤 그 문장만 소리 없음(요청 0)이고, 기다리는 동안 끊으면 fetching 으로 끝난다", async () => {
    const c = chain({
      keep: true,
      audio: { initial: "suspended" },
      wake: "pending",
    });
    expect(await readTimed(c, "Still asleep.")).toEqual({
      outcome: NOT_PLAYED,
      took: ttsKeepClient.startTimeoutMs,
    });
    expect(c.missed).toEqual(["locked"]);
    expect(c.endpoint.bodies).toEqual([]);
    const cut = c.gate.speak("Cut me.", MADE);
    c.gate.cancelSpeaking();
    expect(await cut).toEqual({ kind: "cancelled", fetching: true });
    expect(deviceSpoken()).toEqual([]);
  });

  it("AC-31l 다시 청하기 전의 쉼 동안 끊으면 새 요청이 나가지 않는다", async () => {
    const c = chain({ keep: true, plan: [ERROR] });
    const p = c.gate.speak("Cut in the pause.", MADE);
    await vi.advanceTimersByTimeAsync(100 + Math.floor(firstWait / 2));
    c.gate.cancelSpeaking();
    expect(await p).toEqual({ kind: "cancelled", fetching: true });
    await vi.advanceTimersByTimeAsync(ttsKeepClient.keepWaitMs);
    expect(c.endpoint.bodies).toHaveLength(1);
  });

  it("AC-31p '쉬는 중' 답 뒤에는 기기 음성이고 소리 요청이 없다", async () => {
    const c = chain({ keep: true, plan: [{ after: 100, result: "resting" }] });
    expect((await readTimed(c, "Resting now.")).outcome).toEqual(PLAYED);
    expect((await readTimed(c, "Still resting.")).outcome).toEqual(PLAYED);
    expect(c.endpoint.bodies).toHaveLength(1);
    expect(c.paths()).toEqual([
      ["Resting now.", "device", "resting"],
      ["Still resting.", "device", "resting"],
    ]);
    expect(c.missed).toEqual([]);
  });
});
