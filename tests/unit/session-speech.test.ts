// 말하기 · 쓰기 세션의 음성 접점(13절 C292 (4) — 버리는 듣기 층 · 띠 감지 · 못 들은 듣기 셈 · 듣기 요약). 손으로 쓴 가짜 음성 접점과 가짜
// 시계로 본다. 시험의 시각(ms)은 장면을 적은 자료이고 설계 숫자는 시험용 설정에서 읽는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSessionSpeech,
  type SessionListenOn,
  type SessionSpeech,
  sessionListen,
} from "@/components/session/session-speech";
import {
  DISCARD_SESSION_VALUES,
  type DiscardSession,
  discardSettingsFrom,
} from "@/core/speech/discard-settings";
import {
  type EndRule,
  type ListenOutcome,
  speechSettingsFrom,
} from "@/core/speech/listen";
import type {
  DiscardCallbacks,
  ListenCallbacks,
  ListenHandle,
  SpeakOutcome,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import { testSettingValues } from "../fixtures/settings";

const values = testSettingValues();
const speech = speechSettingsFrom((key) => values[key]);
const discard = discardSettingsFrom((key) => values[key]);
const RULE: EndRule = { endSilenceMs: 1500, chunkMs: 15000, capMs: 15000 };
const TARGET = "The singer sings a song.";
const IPAD = "iPad Safari 27.0";
const MAC = "Mac Chrome 140";
/** 읽기 하나의 길이 · 빠른 audiostart(무음 상태의 꼴). */
const READ_MS = 800;
const FAST_AS = 8;

const heardAs = (text: string): ListenOutcome => ({
  kind: "result",
  text,
  pieces: [text],
  endedBy: "silence",
  restarts: 0,
  watchdogRestarts: 0,
});
const NO_SPEECH: ListenOutcome = {
  kind: "error",
  code: "no-speech",
  group: "retry",
  partialText: "",
};
const DEAF: ListenOutcome = { kind: "deaf", audiostartMs: FAST_AS, retries: 0 };

/** 진짜 듣기마다 할 일. */
type Scene =
  /** 들림. */
  | { hears: string }
  /** 소리 없이 audiostart 만 오고, 아이가 openMs 뒤 단추를 누른다. */
  | { pressAfter: number }
  /** 띠 감지가 끝냄. */
  | { deaf: true }
  /** 띠(빠른 audiostart)에 걸린 듣기를 아이가 openMs 뒤 단추로 끝냄 — 실제 접점도 이때 deaf 를 돌려준다(listen.ts). */
  | { deafPressAfter: number };

class FakePort implements SpeechPort {
  readonly calls: string[] = [];
  /** 받은 부름과 접점을 만든 뒤의 시각(ms). */
  readonly timed: { at: number; call: string }[] = [];
  private readonly madeAt = performance.now();
  readonly listens: { rule: EndRule; on: ListenCallbacks | undefined }[] = [];
  openDiscards = 0;
  speaking = false;
  /** 아이가 말하기 단추를 다시 누름(화면 손잡이로 — 장면의 pressAfter). */
  pressButton: () => void = () => {};

  constructor(
    readonly name: string,
    readonly scenes: Scene[],
    readonly trace: (entry: SpeechTraceEntry) => void,
  ) {}

  private did(call: string) {
    this.calls.push(call);
    this.timed.push({ at: performance.now() - this.madeAt, call });
  }
  device() {
    return {
      verdict: "ok" as const,
      listed: true,
      synthesis: true,
      name: this.name,
    };
  }
  unlockFromGesture() {}
  speak(text: string, options?: { onStart?: () => void }) {
    this.did(`speak:${text}${this.openDiscards > 0 ? " (버림 안)" : ""}`);
    this.speaking = true;
    options?.onStart?.();
    return new Promise<SpeakOutcome>((resolve) => {
      setTimeout(() => {
        this.speaking = false;
        resolve({ kind: "ended", heard: "played" });
      }, READ_MS);
    });
  }
  cancelSpeaking() {
    this.speaking = false;
  }
  listen(rule: EndRule, on?: ListenCallbacks): ListenHandle {
    const listen = this.listens.push({ rule, on });
    const scene = this.scenes.shift();
    this.did("listen");
    const at = () => performance.now();
    this.trace({ at: at(), kind: "listen-begin", listen, rule });
    let done = false;
    let resolve: (o: ListenOutcome) => void = () => {};
    const outcome = new Promise<ListenOutcome>((r) => {
      resolve = r;
    });
    const finish = (o: ListenOutcome) => {
      if (done) return;
      done = true;
      this.trace({ at: at(), kind: "listen-done", listen, outcome: o });
      resolve(o);
    };
    setTimeout(() => {
      on?.audio?.();
      if (!scene) return;
      if ("hears" in scene) {
        on?.sound?.();
        finish(heardAs(scene.hears));
      } else if ("deaf" in scene) {
        setTimeout(() => finish(DEAF), speech.deafSilenceMs);
      } else
        setTimeout(
          () => this.pressButton(),
          "pressAfter" in scene ? scene.pressAfter : scene.deafPressAfter,
        );
    }, FAST_AS);
    return {
      press: () => {
        this.trace({ at: at(), kind: "button", listen });
        finish(scene && "deafPressAfter" in scene ? DEAF : NO_SPEECH);
      },
      cancel: () =>
        finish({ kind: "interrupted", reason: "leave", partialText: "" }),
      outcome,
      capAt: undefined,
    };
  }
  async checkMicrophone() {
    return { ok: true as const };
  }
  dispose() {
    this.did("dispose");
  }
  openDiscard(on: DiscardCallbacks) {
    this.openDiscards += 1;
    this.did("discard");
    setTimeout(() => on.audio?.(), FAST_AS);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      this.openDiscards -= 1;
      this.did("discard-end");
      on.end?.();
    };
    return { stop: () => setTimeout(end, FAST_AS), abort: end };
  }
  synthState() {
    return { speaking: this.speaking, pending: false };
  }
}

function setup(
  name: string,
  scenes: Scene[],
  {
    when = "always",
    spoken = true,
    overAs = () => "guide" as const,
    page = { silent: false },
  }: {
    when?: DiscardSession;
    spoken?: boolean;
    overAs?: () => "guide" | "skip";
    page?: { silent: boolean };
  } = {},
) {
  let port: FakePort | undefined;
  const over = vi.fn();
  const session = createSessionSpeech({
    create: (onTrace) => {
      port = new FakePort(name, scenes, onTrace);
      return port;
    },
    speech,
    discard,
    discardWhen: when,
    spoken,
    overAs,
    onGuide: over,
    page,
    visibility: { hidden: () => false, subscribe: () => () => {} },
  });
  if (!port) throw new Error("음성 접점이 없다");
  return { session, port, over };
}

/** 말하기 단추 한 번(장면이 pressAfter 면 audiostart 뒤 그만큼 지나 다시 누른다). */
async function speakOnce(session: SessionSpeech, port: FakePort) {
  const seen: string[] = [];
  const on: SessionListenOn = {
    handle: (next) => {
      port.pressButton = () => next?.press();
    },
    preparing: () => seen.push("preparing"),
    opened: () => seen.push("opened"),
    sound: () => seen.push("sound"),
  };
  session.port.unlockFromGesture();
  session.port.cancelSpeaking();
  const done = sessionListen({
    speech: session.port,
    mic: session.mic,
    rule: RULE,
    cue: TARGET,
    on,
  });
  await vi.advanceTimersByTimeAsync(60_000);
  return { end: await done, seen };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("켜지 않은 기기는 지금 그대로(C292 (4) — speech.discard_mode · speech.deaf_detect 의 ios 범위)", () => {
  it("iPad 가 아니면 보호가 없고, 규칙 · 알림을 더하지 않으며, 긴 무음 뒤 누름도 지금의 말소리 없음으로 돌려준다", async () => {
    const scenes: Scene[] = [{ pressAfter: speech.deafButtonMinMs + 500 }];
    const { session, port, over } = setup(MAC, scenes);
    expect(session.mic).toBeUndefined();
    const { end, seen } = await speakOnce(session, port);
    expect(end).toEqual({ kind: "outcome", outcome: NO_SPEECH });
    expect(seen).toEqual(["opened"]);
    expect(port.listens[0]?.rule).toBe(RULE);
    expect(Object.keys(port.listens[0]?.on ?? {})).toEqual(["sound"]);
    expect(port.calls).toEqual(["listen"]);
    expect(over).not.toHaveBeenCalled();
    // 듣기 요약은 모든 기기에 남는다
    expect(session.takeListens()).toHaveLength(1);
  });
});

describe("iPad 의 말하기 · 쓰기 듣기(C292 (4))", () => {
  it("듣기 뒤 다음 본보기는 버림 안에서 나오고, 읽기가 끝나면 버림이 닫힌 뒤 진짜가 열린다", async () => {
    const scenes: Scene[] = [{ hears: "one" }, { hears: "two" }];
    const { session, port } = setup(IPAD, scenes);
    const first = await speakOnceShort(session);
    expect(first).toEqual({ kind: "outcome", outcome: heardAs("one") });
    await vi.advanceTimersByTimeAsync(discard.openAfterMs + discard.liveAsMs);
    expect(port.openDiscards).toBe(1);
    const read = session.port.speak(TARGET);
    await vi.advanceTimersByTimeAsync(READ_MS);
    await read;
    expect(port.calls.at(-1)).toBe(`speak:${TARGET} (버림 안)`);
    // 활동이 따로 알리지 않아도 소리 끝에 버림이 닫힌다
    await vi.advanceTimersByTimeAsync(
      speech.sentencePauseMs + discard.afterSoundMs * 2 + discard.minMs,
    );
    expect(port.openDiscards).toBe(0);
    await vi.advanceTimersByTimeAsync(discard.gapMs);
    const { end, seen } = await speakOnce(session, port);
    expect(end).toEqual({ kind: "outcome", outcome: heardAs("two") });
    expect(seen).toEqual(["preparing", "opened", "sound"]);
    expect(port.listens[1]?.rule.deaf).toEqual({
      audiostartMs: speech.deafAudiostartMs,
      silenceMs: speech.deafSilenceMs,
      retryMax: speech.deafRetryMax,
    });
    expect(session.takeListens().at(-1)?.dc).toMatchObject({ sk: "teacher" });
  });

  it("끊어 읽는 조각 사이의 쉼에는 버림이 닫히지 않는다", async () => {
    const scenes: Scene[] = [{ hears: "one" }];
    const { session, port } = setup(IPAD, scenes);
    await speakOnceShort(session);
    await vi.advanceTimersByTimeAsync(discard.openAfterMs + discard.liveAsMs);
    for (const part of ["The singer", "sings", "a song."]) {
      const read = session.port.speak(part);
      await vi.advanceTimersByTimeAsync(READ_MS);
      await read;
      await vi.advanceTimersByTimeAsync(speech.sentencePauseMs);
    }
    expect(port.calls.filter((c) => c.startsWith("speak:"))).toEqual([
      "speak:The singer (버림 안)",
      "speak:sings (버림 안)",
      "speak:a song. (버림 안)",
    ]);
  });

  it("띠 감지가 가른 듣기는 따라 말할 글을 버림 안에서 다시 읽고 누름 없이 다시 듣는다", async () => {
    const scenes: Scene[] = [{ deaf: true }, { hears: TARGET }];
    const { session, port, over } = setup(IPAD, scenes);
    const { end, seen } = await speakOnce(session, port);
    expect(end).toEqual({ kind: "outcome", outcome: heardAs(TARGET) });
    expect(port.calls).toContain(`speak:${TARGET} (버림 안)`);
    expect(seen).toEqual([
      "preparing",
      "opened",
      "preparing",
      "opened",
      "sound",
    ]);
    expect(over).not.toHaveBeenCalled();
    expect(session.takeListens().map((l) => l.tv)).toEqual([
      { p: "device", dn: 1, dr: "recover" },
      undefined,
    ]);
  });

  it("12-23 밤 활동 6 · 7: 들린 글 둘 뒤 단추로 끝낸 긴 무음은 아이의 실패로 돌아오지 않고, speech.deaf_skip_after 번 이어지면 안내에 닿는다", async () => {
    const silent: Scene = { pressAfter: speech.deafButtonMinMs + 1000 };
    const scenes: Scene[] = [
      { hears: "The singer sings saw" },
      { hears: "The singer sings awesome" },
      ...Array.from({ length: speech.deafSkipAfter }, () => ({ ...silent })),
    ];
    const { session, port, over } = setup(IPAD, scenes);
    const ends: string[] = [];
    while (scenes.length > 0)
      ends.push((await speakOnce(session, port)).end.kind);
    expect(ends).toEqual([
      "outcome",
      "outcome",
      ...Array.from({ length: speech.deafSkipAfter - 1 }, () => "silent"),
      "over",
    ]);
    expect(over).toHaveBeenCalledTimes(1);
    const listens = session.takeListens();
    expect(listens.slice(2).map((l) => l.tv?.dn)).toEqual(
      Array.from({ length: speech.deafSkipAfter }, (_, i) => i + 1),
    );
    expect(listens.at(-1)?.tv?.dr).toBe("guide");
    // 글은 남지 않는다
    expect(JSON.stringify(listens)).not.toContain("singer");
  });

  it("짧은 누름은 지금처럼 말소리 없음으로 돌려준다", async () => {
    const scenes: Scene[] = [{ pressAfter: 227 }];
    const { session, port } = setup(IPAD, scenes);
    expect((await speakOnce(session, port)).end).toEqual({
      kind: "outcome",
      outcome: NO_SPEECH,
    });
    expect(session.takeListens()[0]?.tv).toBeUndefined();
  });

  it("M-1 띠 감지에 걸린 짧은 누름은 세지 않는다: 마이크를 저절로 다시 열지 않고 지금의 말소리 없음으로 돌려준다", async () => {
    for (const when of DISCARD_SESSION_VALUES) {
      const scenes: Scene[] = [{ deafPressAfter: 400 }];
      const { session, port, over } = setup(IPAD, scenes, { when });
      const { end, seen } = await speakOnce(session, port);
      expect(end, when).toEqual({ kind: "outcome", outcome: NO_SPEECH });
      expect(seen.filter((s) => s === "opened")).toHaveLength(1);
      expect(port.listens).toHaveLength(1);
      expect(session.takeListens()[0]?.tv).toBeUndefined();
      expect(over).not.toHaveBeenCalled();
    }
  });

  it("못 들은 듣기 뒤 다시 말할 차례에는 따라 말할 글을 버림 안에서 다시 읽는다", async () => {
    const scenes: Scene[] = [{ pressAfter: speech.deafButtonMinMs + 500 }];
    const { session, port } = setup(IPAD, scenes);
    expect((await speakOnce(session, port)).end).toEqual({ kind: "silent" });
    expect(port.calls).toContain(`speak:${TARGET} (버림 안)`);
  });

  it("떠나면 열린 버림이 닫히고, 화면이 사라지면 음성 접점까지 닫힌다", async () => {
    const scenes: Scene[] = [{ hears: "one" }, { hears: "two" }];
    const { session, port } = setup(IPAD, scenes);
    await speakOnceShort(session);
    await vi.advanceTimersByTimeAsync(discard.openAfterMs + discard.liveAsMs);
    expect(port.openDiscards).toBe(1);
    session.leave();
    await vi.advanceTimersByTimeAsync(FAST_AS);
    expect(port.openDiscards).toBe(0);
    session.dispose();
    expect(port.calls.at(-1)).toBe("dispose");
  });
});

describe("말하지 않는 활동에서는 마이크를 열어 두지 않는다(C292 보완 2 (1))", () => {
  it("들어갈 때 열린 버림을 닫고, 그 활동의 읽기는 버림이 다 닫힌 뒤 층을 거치지 않고 나오며 버림을 열지 않는다", async () => {
    const scenes: Scene[] = [{ hears: "one" }, { hears: "two" }];
    const { session, port } = setup(IPAD, scenes);
    await speakOnceShort(session);
    await vi.advanceTimersByTimeAsync(discard.openAfterMs + discard.liveAsMs);
    expect(port.openDiscards).toBe(1);
    session.enter(false);
    const script = session.port.speak("Listen to the story.");
    await vi.advanceTimersByTimeAsync(FAST_AS + READ_MS);
    expect(await script).toEqual({ kind: "ended", heard: "played" });
    expect(port.openDiscards).toBe(0);
    expect(port.calls.slice(-2)).toEqual([
      "discard-end",
      "speak:Listen to the story.",
    ]);
    // 읽을 것이 없어도, 다시 들어도 마이크가 열리지 않는다
    void session.port.speak("Once more.");
    await vi.advanceTimersByTimeAsync(speech.maxListenMs * 2);
    expect(port.calls.at(-1)).toBe("speak:Once more.");
    expect(port.openDiscards).toBe(0);
  });

  it("버림이 닫히기를 기다리는 읽기를 화면이 거두면 읽지 않는다", async () => {
    const scenes: Scene[] = [{ hears: "one" }];
    const { session, port } = setup(IPAD, scenes);
    await speakOnceShort(session);
    await vi.advanceTimersByTimeAsync(discard.openAfterMs + discard.liveAsMs);
    session.enter(false);
    const script = session.port.speak("Listen to the story.");
    session.port.cancelSpeaking();
    await vi.advanceTimersByTimeAsync(READ_MS);
    expect(await script).toEqual({ kind: "cancelled" });
    expect(port.calls.at(-1)).toBe("discard-end");
  });

  it("다시 말하는 활동으로 가면 첫 본보기가 새 버림 안에서 나온다", async () => {
    const scenes: Scene[] = [{ hears: "one" }];
    const { session, port } = setup(IPAD, scenes);
    await speakOnceShort(session);
    await vi.advanceTimersByTimeAsync(discard.openAfterMs + discard.liveAsMs);
    session.enter(false);
    void session.port.speak("Listen to the story.");
    await vi.advanceTimersByTimeAsync(FAST_AS + READ_MS);
    session.enter(true);
    void session.port.speak(TARGET);
    await vi.advanceTimersByTimeAsync(discard.liveAsMs);
    expect(port.calls.slice(-2)).toEqual([
      "discard",
      `speak:${TARGET} (버림 안)`,
    ]);
  });
});

describe("버림 층을 켜는 때(speech.discard_session, C292 보완 2 (2) · 보완 4)", () => {
  /** 듣기 셋 · 읽기 셋을 번갈아 한다: 접점이 받은 부름과 시각을 돌려준다. */
  async function healthyLesson(session: SessionSpeech, port: FakePort) {
    const seen: string[][] = [];
    const waits: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const read = session.port.speak(TARGET);
      await vi.advanceTimersByTimeAsync(READ_MS);
      await read;
      const from = performance.now();
      const ons: string[] = [];
      const before = port.listens.length;
      const done = sessionListen({
        speech: session.port,
        mic: session.mic,
        rule: RULE,
        cue: TARGET,
        on: {
          handle: () => {},
          preparing: () => ons.push("preparing"),
          opened: () => {
            ons.push("opened");
            waits.push(performance.now() - from);
          },
          sound: () => ons.push("sound"),
        },
      });
      expect(port.listens.length).toBe(before + 1);
      await vi.advanceTimersByTimeAsync(FAST_AS);
      await done;
      seen.push(ons);
      // 다음 활동까지 아이가 결과를 보는 시간
      await vi.advanceTimersByTimeAsync(discard.openAfterMs * 2);
    }
    return { seen, waits, calls: [...port.calls] };
  }
  const hears = (): Scene[] => [
    { hears: "one" },
    { hears: "two" },
    { hears: "three" },
  ];

  it("after_silence: 마이크가 멀쩡한 수업에서는 층이 쉬어, 듣기와 읽기가 보호 없는 기기와 같은 차례 · 같은 때에 나간다", async () => {
    const mac = setup(MAC, hears());
    const plain = await healthyLesson(mac.session, mac.port);
    const ipad = setup(IPAD, hears(), { when: "after_silence" });
    const resting = await healthyLesson(ipad.session, ipad.port);
    expect(resting).toEqual(plain);
    expect(resting.waits).toEqual([0, 0, 0]);
    expect(resting.calls.filter((c) => c.startsWith("discard"))).toEqual([]);
    expect(ipad.session.mic?.listenAuto).toBeUndefined();
    // 무음 감지 · 기록은 그대로 돈다
    expect(ipad.port.listens[0]?.rule.deaf).toBeDefined();
    expect(ipad.session.takeListens()).toHaveLength(3);
  });

  /** 본보기를 읽고 말하기 단추를 한 번씩 누르는 활동을 장면이 다할 때까지 잇는다. */
  async function lessonOf(
    session: SessionSpeech,
    port: FakePort,
    scenes: Scene[],
  ) {
    const seen: string[][] = [];
    const ends: string[] = [];
    while (scenes.length > 0) {
      const read = session.port.speak(TARGET);
      await vi.advanceTimersByTimeAsync(READ_MS);
      await read;
      const once = await speakOnce(session, port);
      seen.push(once.seen);
      ends.push(once.end.kind);
    }
    return { seen, ends };
  }
  /** 단추로 끝낸 긴 무음(띠에 걸리지 않은 것). */
  const quiet = (): Scene => ({ pressAfter: speech.deafButtonMinMs + 500 });

  it("after_silence: 말없이 한 번 누르고 그 뒤 계속 들리면 층이 끝까지 켜지지 않아, 접점이 받는 부름과 시각이 보호 없는 기기와 같다(보완 4)", async () => {
    const scenes = (): Scene[] => [{ hears: "one" }, quiet(), ...hears()];
    const macScenes = scenes();
    const mac = setup(MAC, macScenes);
    const plain = await lessonOf(mac.session, mac.port, macScenes);
    const page = { silent: false };
    const ipadScenes = scenes();
    const ipad = setup(IPAD, ipadScenes, { when: "after_silence", page });
    const resting = await lessonOf(ipad.session, ipad.port, ipadScenes);
    expect(ipad.port.timed).toEqual(mac.port.timed);
    expect(resting.seen).toEqual(plain.seen);
    expect(ipad.port.calls.filter((c) => c.startsWith("discard"))).toEqual([]);
    expect(page.silent).toBe(false);
    // 그 무음은 층을 켜지 않아도 아이의 실패로 돌려주지 않는다
    expect(resting.ends[1]).toBe("silent");
    // 같은 문서의 다음 수업도 쉰 채 시작한다
    const later = setup(IPAD, [], { when: "after_silence", page });
    expect(later.session.mic?.listenAuto).toBeUndefined();
  });

  it("after_silence: 단추로 끝낸 긴 무음이 두 번 이어지면 층이 켜져, 둘째의 다시 말할 차례부터 버림 안에서 읽고 뒤 활동도 버림을 거친다", async () => {
    const page = { silent: false };
    const scenes: Scene[] = [
      { hears: "one" },
      quiet(),
      quiet(),
      { hears: "two" },
    ];
    const { session, port } = setup(IPAD, scenes, {
      when: "after_silence",
      page,
    });
    await speakOnce(session, port);
    expect((await speakOnce(session, port)).end).toEqual({ kind: "silent" });
    expect(port.calls).toEqual(["listen", "listen"]);
    expect(page.silent).toBe(false);
    expect(session.mic?.listenAuto).toBeUndefined();
    expect((await speakOnce(session, port)).end).toEqual({ kind: "silent" });
    expect(page.silent).toBe(true);
    expect(port.calls).toContain(`speak:${TARGET} (버림 안)`);
    expect(session.mic?.listenAuto).toBeDefined();
    expect((await speakOnce(session, port)).seen[0]).toBe("preparing");
    // 같은 문서의 다음 수업은 처음부터 켜져 있다
    const later = setup(IPAD, [], { when: "after_silence", page });
    expect(later.session.mic?.listenAuto).toBeDefined();
  });

  it("after_silence: 두 긴 무음 사이에 들린 듣기가 있으면 켜지지 않고, 짧은 누름은 셈을 늘리지도 되돌리지도 않는다", async () => {
    const apart: Scene[] = [
      quiet(),
      { hears: "one" },
      quiet(),
      { hears: "two" },
      quiet(),
    ];
    const rests = setup(IPAD, apart, { when: "after_silence" });
    await lessonOf(rests.session, rests.port, apart);
    expect(rests.session.mic?.listenAuto).toBeUndefined();
    expect(rests.port.calls.filter((c) => c.startsWith("discard"))).toEqual([]);

    const short: Scene[] = [quiet(), { pressAfter: 227 }];
    const arms = setup(IPAD, short, { when: "after_silence" });
    await lessonOf(arms.session, arms.port, short);
    expect(arms.session.mic?.listenAuto).toBeUndefined();
    short.push(quiet());
    await lessonOf(arms.session, arms.port, short);
    expect(arms.session.mic?.listenAuto).toBeDefined();
  });

  it("after_silence: 층을 켜는 셈은 문서에, 안내의 셈은 수업에 이어져 서로 섞이지 않는다", async () => {
    const page = { silent: false };
    const last: Scene[] = [quiet()];
    const first = setup(IPAD, last, { when: "after_silence", page });
    await lessonOf(first.session, first.port, last);
    expect(first.session.mic?.listenAuto).toBeUndefined();
    // 다음 수업의 첫 무음에서 층은 켜지지만(문서에서 둘째), 안내는 그 수업의 speech.deaf_skip_after 번째에 닿는다
    const scenes = Array.from({ length: speech.deafSkipAfter }, quiet);
    const next = setup(IPAD, scenes, { when: "after_silence", page });
    const ends: string[] = [];
    while (scenes.length > 0) {
      ends.push((await speakOnce(next.session, next.port)).end.kind);
      expect(next.session.mic?.listenAuto).toBeDefined();
    }
    expect(ends.at(-1)).toBe("over");
    expect(ends.slice(0, -1).every((kind) => kind === "silent")).toBe(true);
    expect(next.over).toHaveBeenCalledTimes(1);
    expect(next.session.takeListens().map((l) => l.tv?.dn)).toEqual(
      ends.map((_, i) => i + 1),
    );
  });

  it("after_silence: 띠 감지에 걸린 무음이면 한 번으로 켜져, 그 자리에서 버림 안 본보기를 거쳐 누름 없이 다시 듣는다", async () => {
    const scenes: Scene[] = [{ deaf: true }, { hears: TARGET }];
    const { session, port } = setup(IPAD, scenes, { when: "after_silence" });
    const { end, seen } = await speakOnce(session, port);
    expect(end).toEqual({ kind: "outcome", outcome: heardAs(TARGET) });
    expect(seen).toEqual(["opened", "preparing", "opened", "sound"]);
    expect(port.calls.slice(0, 4)).toEqual([
      "listen",
      "discard",
      `speak:${TARGET} (버림 안)`,
      "discard-end",
    ]);
    expect(session.takeListens()[0]?.tv).toEqual({
      p: "device",
      dn: 1,
      dr: "recover",
    });
  });

  it("off: 층이 없어도 무음은 세고, 못 들은 듣기를 아이의 실패로 돌려주지 않으며, 안내에 닿는다", async () => {
    const scenes: Scene[] = Array.from(
      { length: speech.deafSkipAfter },
      () => ({
        deaf: true as const,
      }),
    );
    const { session, port, over } = setup(IPAD, scenes, { when: "off" });
    const ends: string[] = [];
    while (scenes.length > 0)
      ends.push((await speakOnce(session, port)).end.kind);
    expect(ends.at(-1)).toBe("over");
    expect(ends.slice(0, -1).every((kind) => kind === "silent")).toBe(true);
    expect(over).toHaveBeenCalledTimes(1);
    expect(port.calls.every((c) => c === "listen")).toBe(true);
  });
});

describe("갇히지 않게(C292 보완 2 (3))", () => {
  it("틀이 건너뛰라고 하면 안내 없이 skip 을 돌려주고, 다음 활동의 셈은 처음부터다", async () => {
    const silent: Scene = { pressAfter: speech.deafButtonMinMs + 1000 };
    const scenes: Scene[] = Array.from(
      { length: speech.deafSkipAfter + 1 },
      () => ({ ...silent }),
    );
    const { session, port, over } = setup(IPAD, scenes, {
      overAs: () => "skip",
    });
    const ends: string[] = [];
    while (scenes.length > 0)
      ends.push((await speakOnce(session, port)).end.kind);
    expect(ends.slice(-2)).toEqual(["skip", "silent"]);
    expect(over).not.toHaveBeenCalled();
    const tv = session.takeListens().map((l) => l.tv);
    expect(tv.at(-2)).toEqual({ p: "device", dn: speech.deafSkipAfter });
    expect(tv.at(-1)?.dn).toBe(1);
  });
});

/** 쪽의 첫 듣기(버림 없이 바로 열려 곧 들린다) — 뒤 버림의 때를 재려고 시계를 조금만 넘긴다. */
async function speakOnceShort(session: SessionSpeech) {
  session.port.unlockFromGesture();
  const done = sessionListen({
    speech: session.port,
    mic: session.mic,
    rule: RULE,
    cue: TARGET,
    on: {
      handle: () => {},
      preparing: () => {},
      opened: () => {},
      sound: () => {},
    },
  });
  await vi.advanceTimersByTimeAsync(FAST_AS);
  return done;
}
