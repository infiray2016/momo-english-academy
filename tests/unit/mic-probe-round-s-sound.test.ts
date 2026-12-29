// 마이크 점검 쪽 'S 라운드'의 AI 음성 길(브리프 2026-12-23-AI-수업-구조-재검토/task10-impl-probe2 요구사항 1). 소리 출력을 문서에 하나만 만들어 깨운 채 두는
// 것 · 낸 소리의 때와 재생 시계 · 깨지 않을 때 · 갈래 ba 가 수업과 같은 층(버림 안 소리 → 틈 → 듣기)을 도는 것을 덮는다.
// 소리 출력은 가짜(fake-audio.ts)이고 인식도 가짜다. 소리를 내지 않고 합성 요청도 나가지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { discardSettingsFrom } from "@/core/speech/discard-settings";
import { speechSettingsFrom } from "@/core/speech/listen";
import { ttsClientSettingsOf, ttsSettingsFrom } from "@/core/tts/settings";
import type { SpeechPort, SpeechTraceEntry } from "@/lib/speech/types";
import {
  FAKE_AUDIO_DEFAULTS,
  type FakeAudioConfig,
  type FakeAudioRecord,
  installFakeAudio,
} from "@/lib/tts/fake-audio";
import type { AudioContextLike } from "@/lib/tts/web-audio";
import type { SPlayed, SPort } from "../../src/app/dev/mic-probe/s-round";
import { aiChatPort, createAiSound } from "../../src/app/dev/mic-probe/s-sound";
import { testSettingValues } from "../fixtures/settings";

vi.mock("client-only", () => ({}));

const values = testSettingValues();
const read = (key: string) => values[key];
const speech = speechSettingsFrom(read);
const discard = discardSettingsFrom(read);
const tts = ttsClientSettingsOf(ttsSettingsFrom(read));

let record: FakeAudioRecord;
function audio(config: Partial<FakeAudioConfig> = {}) {
  installFakeAudio({ ...FAKE_AUDIO_DEFAULTS, ...config });
  record = (globalThis as unknown as { __fakeAudio: FakeAudioRecord })
    .__fakeAudio;
}
const timers = {
  now: () => performance.now(),
  later: (fn: () => void, ms: number) =>
    setTimeout(fn, ms) as unknown as number,
  cancelLater: (id: number) => clearTimeout(id),
};
function makeSound(over: Partial<Parameters<typeof createAiSound>[0]> = {}) {
  return createAiSound({
    ...timers,
    createContext: () => {
      const { AudioContext: Ctor } = globalThis as unknown as {
        AudioContext: new () => AudioContextLike;
      };
      return new Ctor();
    },
    load: async () => new ArrayBuffer(1_234),
    startTimeoutMs: tts.startTimeoutMs,
    endExtraMs: speech.speakEndExtraMs,
    frame: (callback) => {
      const id = setTimeout(callback, 16);
      return () => clearTimeout(id);
    },
    ...over,
  });
}
async function played(sound: ReturnType<typeof makeSound>) {
  let got: SPlayed | null = null;
  sound.play({
    done: (p) => {
      got = p;
    },
  });
  await vi.advanceTimersByTimeAsync(60_000);
  return (got ?? expect.unreachable("소리가 끝나지 않음")) as SPlayed;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("fetch", () => expect.unreachable("요청이 나감"));
  audio();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("S 라운드 AI 음성 — 소리 내기", () => {
  it("소리 출력을 하나만 만들어 되풀이해 쓰고, 그만둘 때까지 닫지도 재우지도 않는다", async () => {
    audio({ initial: "suspended" });
    const sound = makeSound();
    expect([sound.state(), record.contexts]).toEqual([null, 0]);
    sound.wake();
    expect(sound.state()).toBe("running");
    for (let i = 0; i < 3; i += 1) {
      const got = await played(sound);
      expect(got).toMatchObject({ how: "ended", from: "running" });
      expect(got.endAt - Number(got.startAt)).toBeGreaterThan(700);
      expect(got.flowMs).toBeGreaterThan(700);
    }
    expect(record).toMatchObject({ contexts: 1, closes: 0, suspends: 0 });
    expect(record.decodes).toEqual([1_234, 1_234, 1_234]);
    sound.close();
    expect(record.closes).toBe(1);
    expect(sound.state()).toBeNull();
  });

  it("재생 시계가 서 있으면 소리가 시작하지 않은 것으로 남는다", async () => {
    audio({ clock: "stuck" });
    const sound = makeSound();
    sound.wake();
    const got = await played(sound);
    expect(got.startAt).toBeNull();
    expect(got.flowMs).toBe(0);
    expect(got.how).not.toBe("ended");
  });

  it("누름 없이 깨지 않으면 수업의 시작 상한 뒤 깨지 않음으로 알리고, 깨어 있으면 곧바로 알린다", async () => {
    audio({ initial: "suspended", resume: "never" });
    const asleep = makeSound();
    const got = vi.fn();
    asleep.ready(got);
    await vi.advanceTimersByTimeAsync(tts.startTimeoutMs + 100);
    expect(got).toHaveBeenCalledTimes(1);
    expect(got.mock.calls[0]?.[0]).toBe(false);
    expect(asleep.state()).toBe("suspended");

    record.config.resume = "ok";
    const awake = vi.fn();
    asleep.wake();
    asleep.ready(awake);
    await vi.advanceTimersByTimeAsync(0);
    expect(awake).toHaveBeenCalledWith(true, 0);
    expect(record.contexts).toBe(1);
  });

  it("소리 파일을 받지 못하면 그 까닭으로 끝나고, 다음에 다시 받아 본다", async () => {
    let fails = true;
    const sound = makeSound({
      load: async () => {
        if (fails) throw new Error("http 404");
        return new ArrayBuffer(8);
      },
    });
    sound.wake();
    expect(await played(sound)).toMatchObject({
      ...{ how: "no-file", startAt: null },
    });
    fails = false;
    expect(await played(sound)).toMatchObject({ how: "ended" });
  });

  it("소리 출력의 상태 바뀜을 알리고, 그만 듣거나 닫은 뒤에는 알리지 않는다", () => {
    const listeners: (() => void)[] = [];
    const context = {
      ...{ state: "running", currentTime: 0, destination: {} },
      ...{ resume: async () => undefined, close: async () => undefined },
      addEventListener: (_type: string, fn: () => void) => listeners.push(fn),
    };
    const sound = makeSound({
      createContext: () => context as unknown as AudioContextLike,
    });
    const seen: string[] = [];
    const off = sound.watch((state) => seen.push(state));
    sound.wake();
    const change = (state: string) => {
      context.state = state;
      for (const fn of listeners) fn();
    };
    change("interrupted");
    change("running");
    expect(seen).toEqual(["interrupted", "running"]);
    off();
    change("interrupted");
    expect(seen).toHaveLength(2);
    sound.watch((state) => seen.push(state));
    sound.close();
    change("closed");
    expect(seen).toHaveLength(2);
  });
});

/** 인식만 흉내 내는 접점. 기기 음성을 쓰면 시험이 실패한다. */
class FakePort implements SpeechPort {
  log: [what: string, at: number][] = [];
  listens = 0;
  discards = 0;
  constructor(
    private readonly hears: boolean,
    private readonly trace: (entry: SpeechTraceEntry) => void,
  ) {}
  private mark(what: string) {
    this.log.push([what, performance.now()]);
  }
  device() {
    return {
      ...{ verdict: "ok" as const, listed: true, synthesis: true },
      name: "iPad Safari 27.0",
    };
  }
  unlockFromGesture() {
    this.mark("unlock");
  }
  speak(): never {
    return expect.unreachable("기기 음성으로 읽음");
  }
  cancelSpeaking() {
    this.mark("cancel-speaking");
  }
  listen(rule: Parameters<SpeechPort["listen"]>[0]) {
    this.listens += 1;
    const listen = this.listens;
    this.mark("listen");
    const at = () => performance.now();
    this.trace({ at: at(), kind: "listen-begin", listen, rule });
    const call = { at: at(), kind: "recognizer-call", listen } as const;
    this.trace({ ...call, recognizer: 1, call: "start" });
    let finish: (heard: boolean) => void = () => {};
    const outcome = new Promise<
      Awaited<ReturnType<SpeechPort["listen"]>["outcome"]>
    >((resolve) => {
      finish = (heard) => {
        const got = heard
          ? {
              ...{ kind: "result" as const, text: "x", pieces: ["x"] },
              ...{ endedBy: "button" as const, restarts: 0 },
              watchdogRestarts: 0,
            }
          : { kind: "deaf" as const, audiostartMs: 8, retries: 0 };
        this.trace({ at: at(), kind: "listen-done", listen, outcome: got });
        resolve(got);
      };
    });
    if (!this.hears) setTimeout(() => finish(false), speech.deafSilenceMs);
    return {
      ...{ press: () => finish(true), cancel: () => finish(false) },
      ...{ outcome, capAt: undefined },
    };
  }
  async checkMicrophone() {
    return { ok: true as const };
  }
  openDiscard(on: Parameters<NonNullable<SpeechPort["openDiscard"]>>[0]) {
    this.discards += 1;
    const id = this.discards;
    this.mark("discard");
    const event = (type: "audiostart" | "end") =>
      this.trace({
        ...{ at: performance.now(), kind: "discard-event", discard: id },
        event: { type },
      } as SpeechTraceEntry);
    this.trace({
      ...{ at: performance.now(), kind: "discard-call", discard: id },
      call: "start",
    } as SpeechTraceEntry);
    setTimeout(() => {
      event("audiostart");
      on.audio?.();
    }, 9);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      this.mark("discard-end");
      event("end");
      on.end?.();
    };
    return { stop: () => setTimeout(end, 30), abort: end } as never;
  }
  dispose() {}
}
function chat(hears: boolean) {
  const sound = makeSound();
  sound.wake();
  let fake: FakePort | undefined;
  const port = aiChatPort({
    ...{ ...timers, speech, discard, tts, sound, rate: 0.85 },
    create: (trace) => {
      fake = new FakePort(hears, trace);
      return fake;
    },
  });
  if (port === null || fake === undefined) {
    return expect.unreachable("접점을 만들지 못함");
  }
  return { port, fake, sound };
}
async function turn(port: SPort) {
  const done = vi.fn<Parameters<SPort["turn"]>[1]>();
  port.turn({ text: "Hi.", holdMs: 3_500 }, done);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(done).toHaveBeenCalledTimes(1);
  return done.mock.calls[0]?.[0] ?? expect.unreachable();
}

describe("S 라운드 AI 음성 — 회화의 순서(ba)", () => {
  it("버리는 듣기 안에서 소리를 내고, 다 닫힌 뒤 수업의 틈을 두고 듣는다. 기기 음성과 합성 요청은 쓰지 않는다", async () => {
    const { port, fake } = chat(true);
    port.unlock();
    expect(fake.log).toEqual([]);
    const got = await turn(port);
    expect(got.failed).toBeNull();
    expect(got.read).toMatchObject({ ok: true, err: null });
    const order = fake.log.map(([what]) => what);
    expect(order.slice(0, 3)).toEqual(["discard", "discard-end", "listen"]);
    const at = Object.fromEntries(fake.log.slice(0, 3));
    const sound = got.sound ?? expect.unreachable();
    expect(sound).toMatchObject({
      ...{ how: "ended", inside: true, from: "running", open: "running" },
      sw: null,
    });
    expect(Number(sound.startAt)).toBeGreaterThan(Number(at.discard));
    expect(sound.endAt).toBeLessThan(Number(at["discard-end"]));
    expect(Number(at["discard-end"]) - sound.endAt).toBeGreaterThanOrEqual(
      discard.afterSoundMs,
    );
    expect(
      Number(at.listen) - Number(at["discard-end"]),
    ).toBeGreaterThanOrEqual(discard.gapMs);
    expect(got.listens[0]).toMatchObject({ heard: expect.any(String) });
  });

  it("이어서 못 들어 수업이면 기기 음성으로 바꿨을 차례에 까닭만 적고 AI 음성으로 이어 간다", async () => {
    const { port } = chat(false);
    port.unlock();
    const why: (string | null | undefined)[] = [];
    for (let i = 0; i < tts.iosSwitchAfter + 1; i += 1) {
      const got = await turn(port);
      expect(got.sound?.how).toBe("ended");
      why.push(got.sound?.sw);
    }
    expect(why.some((w) => typeof w === "string")).toBe(true);
    expect(why[0]).toBeNull();
  });

  it("(M-4) 소리가 시작하지 않거나 풀리지 않으면 수업이 기기 음성으로 바꿨을 까닭이 남는다", async () => {
    for (const [config, why] of [
      [{ clock: "stuck" }, "start"],
      [{ decode: "fail" }, "decode"],
    ] as const) {
      audio(config);
      const { port } = chat(true);
      port.unlock();
      const got = await turn(port);
      expect(got.sound).toMatchObject({ how: why, sw: why, startAt: null });
    }
  });

  it("그만두면 소리도 멈추고 늦은 결과를 알리지 않는다", async () => {
    const { port } = chat(true);
    port.unlock();
    const done = vi.fn();
    const stop = port.turn({ text: "Hi.", holdMs: 3_500 }, done);
    await vi.advanceTimersByTimeAsync(300);
    stop();
    port.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done).not.toHaveBeenCalled();
    expect(record.playing).toBe(0);
  });
});
