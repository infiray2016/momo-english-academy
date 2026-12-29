// 수업을 떠날 때의 소리: 읽던 것을 멈추고 소리 출력을 재운다. 다시 들어오는 누름은 깨운다(voice-page.ts 의 holdVoice · wake.ts · nap.ts).
// 앱의 소리 출력(src/lib/tts/web-audio.ts)을 그대로 쓰고, 브라우저의 AudioContext 만 가짜다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Nappable, napOf } from "@/components/tutor/voice/nap";
import { LIMITS } from "@/components/tutor/voice/voice-kit";
import {
  FAKE_AUDIO_DEFAULTS,
  type FakeAudioRecord,
  installFakeAudio,
} from "@/lib/tts/fake-audio";
import { createTtsAudioOutput } from "@/lib/tts/web-audio";
import { viewOf } from "../fixtures/tutor/voice/views";

const view = viewOf({
  lessonId: "3f1f9f9e-64a4-4a4c-9d7e-0d4c0f6a1b11",
  voice: { mode: "real", isReady: true, rates: { en: 0.85, ko: 1 } },
});
const PARTS = [
  { text: "He runs.", lang: "en" },
  { text: "He eats.", lang: "en" },
] as const;
let record: FakeAudioRecord;
const load = async () => ({
  ...(await import("@/components/tutor/voice/voice-page")),
  ...(await import("@/components/tutor/voice/wake")),
});
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  const win = Object.assign(new EventTarget(), {
    performance,
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 16),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), { visibilityState: "visible" }),
  );
  installFakeAudio({ ...FAKE_AUDIO_DEFAULTS, initial: "suspended" });
  const made = win as unknown as {
    __fakeAudio: FakeAudioRecord;
    AudioContext: unknown;
  };
  record = made.__fakeAudio;
  vi.stubGlobal("AudioContext", made.AudioContext);
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(new Uint8Array(8), {
          headers: { "content-type": "audio/mpeg" },
        }),
    ),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 목록의 카드를 눌러 수업을 열고 첫말을 읽기 시작한다. */
async function entered(voice: Awaited<ReturnType<typeof load>>) {
  voice.wakeTutorVoice();
  const leave = voice.holdVoice(LIMITS);
  voice.setTapLesson(view);
  voice.player.begin("say:0", PARTS, 0, () => undefined).close();
  await pass(100);
  return leave;
}

describe("수업을 떠나면", () => {
  it("읽던 것이 멈추고 다음 토막도 나지 않으며, 소리 출력이 잔다", async () => {
    const voice = await load();
    const leave = await entered(voice);
    expect(record.playing).toBe(1);
    expect(record.suspends).toBe(0);
    leave();
    await pass(0);
    expect(voice.player.state()).toMatchObject({
      playing: null,
      isAsleep: true,
    });
    expect(record).toMatchObject({ playing: 0, suspends: 1 });
    await pass(5000);
    expect(record.sounded).toBe(1);
  });
  it("바로 다시 들어와도 첫 소리가 난다", async () => {
    const voice = await load();
    (await entered(voice))();
    await pass(0);
    const leave = await entered(voice);
    expect(voice.player.state()).toMatchObject({
      playing: "say:0",
      isAsleep: false,
    });
    expect(record).toMatchObject({ contexts: 1, sounded: 2, playing: 1 });
    leave();
  });
  it("누름 없이 돌아와도(뒤로 가기) 이미 있던 소리 출력을 깨운다", async () => {
    const voice = await load();
    (await entered(voice))();
    await pass(0);
    voice.holdVoice(LIMITS);
    await pass(0);
    expect(voice.player.state().isAsleep).toBe(false);
  });
  it("같은 화면이 바로 다시 붙으면(StrictMode) 재우지 않는다", async () => {
    const voice = await load();
    voice.wakeTutorVoice();
    voice.holdVoice(LIMITS)();
    voice.holdVoice(LIMITS);
    await pass(0);
    expect(record.suspends).toBe(0);
    expect(voice.player.state().isAsleep).toBe(false);
  });
  it("수업 화면이 붙기 전에 떠나도 재운다. 붙어 있으면 재우지 않는다", async () => {
    const voice = await load();
    voice.wakeTutorVoice();
    await pass(0);
    voice.sleepTutorVoice();
    expect(record.suspends).toBe(1);
    await entered(voice);
    voice.sleepTutorVoice();
    expect(record).toMatchObject({ suspends: 1, playing: 1 });
  });
  it("소리만 꺼도 읽던 것이 멈춘다. 소리 출력은 재우지 않는다", async () => {
    const voice = await load();
    const off = voice.watchPage();
    await entered(voice);
    expect(record.playing).toBe(1);
    off();
    expect(voice.player.state().playing).toBeNull();
    expect(record).toMatchObject({ playing: 0, suspends: 0 });
  });
});

describe("재우기가 늦게 끝나는 브라우저", () => {
  /** 재우기의 답을 손으로 주는 AudioContext. 답이 오기 전에는 상태가 그대로이고, 깨어 있다고 보이는 동안의 깨우기는 아무 일도 하지 않는다. */
  function late() {
    let state = "suspended";
    let finish: () => void = () => undefined;
    const ctx = {
      get state() {
        return state;
      },
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => {
        state = "running";
      }),
      suspend: () =>
        new Promise<void>((done) => {
          finish = () => {
            state = "suspended";
            done();
          };
        }),
    } as unknown as Nappable;
    const nap = napOf(() => ctx);
    const output = createTtsAudioOutput({ createContext: nap.createContext });
    return { ctx, nap, output, finish: () => finish() };
  }
  it("재운 바로 뒤에는 깨어 있지 않다고 답하고, 누르면 다시 깨운다", async () => {
    const { ctx, nap, output } = late();
    output.wake();
    await pass(0);
    expect(output.isAwake()).toBe(true);
    nap.sleep();
    expect(ctx.state).toBe("running");
    expect(output.isAwake()).toBe(false);
    output.wake();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(await output.whenAwake(1000)).toBe(true);
  });
  it("깨운 뒤에 재우기가 끝나도 다시 깨어 있다", async () => {
    const { ctx, nap, output, finish } = late();
    output.wake();
    await pass(0);
    nap.sleep();
    output.wake();
    await pass(0);
    finish();
    await pass(0);
    expect(ctx.state).toBe("running");
    expect(output.isAwake()).toBe(true);
  });
  it("깨우는 사이에 떠났으면 자는 것으로 둔다", async () => {
    const { nap, output } = late();
    output.wake();
    nap.sleep();
    await pass(0);
    expect(output.isAwake()).toBe(false);
  });
});
