// iPad 회화 Google 음성의 바꿈 관리자 · 범위 안 감싸개 · 표지 읽기와 쓰기(iPad AI 음성 켜기 plan 묶음 마 · 증명 표 AC-2 · AC-3 · AC-6 ·
// AC-8 · AC-9 · AC-N1, spec 설계 2 · 3 · 7 · 9). 손으로 쓴 가짜 음성 접점(감싸개 아래) · 가짜 소리 출력(lib/tts/fake-audio)의 문서 단위
// 객체 · 가짜 시계로 본다. 시험 이름은 정본 15절 번호(AC-31a ~ AC-31j · AC-N39 ~ AC-N43)로 시작한다. 설계 숫자는 시험용 설정에서 읽는다.
// '깨지 않는 소리 출력'은 가짜(resume 이 끝나지 않음)로 흉내 낸다. 살아 있는 소리 출력을 OS 가 멈추는 일은 가짜에 손잡이가 없어(묶음 라
// 검토 넘길 조건 5 — WebKit 에서 확인 안 됨) 다시 보임 뒤 깨우기는 부른 자리만 본다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));

import type { EndRule, ListenOutcome } from "@/core/speech/listen";
import {
  IOS_VOICE_STORE_KEY,
  type IosSwitchWhy,
  iosUnheardOf,
  iosVoiceMarkOf,
} from "@/core/tts/ios-voice";
import type { VoiceNoteEvent } from "@/core/tts/voice-note";
import { createBrowserSpeech } from "@/lib/speech/browser";
import type {
  DiscardCallbacks,
  ListenCallbacks,
  SpeakOutcome,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import type { TtsDocument } from "@/lib/tts/document";
import {
  createIosSwitch,
  type IosSwitch,
  iosSwitchWhyOf,
  iosVoicePort,
} from "@/lib/tts/ios-voice";
import {
  clearIosVoiceMark,
  type IosVoiceStore,
  iosVoiceFlagOf,
  writeIosVoiceMark,
} from "@/lib/tts/voice-mark";
import {
  cleanupDevice,
  type FakeWake,
  fakeAudio,
  fakeEndpoint,
  IPAD,
  installDevice,
  makeDocument,
  portSettings,
  speech,
  ttsClient,
} from "./tts-device-harness";

const SESSION = "s-1";
const RULE: EndRule = {
  endSilenceMs: 1000,
  chunkMs: 60000,
  deaf: { audiostartMs: 200, silenceMs: 1500, retryMax: 1 },
};
const RESULT: ListenOutcome = {
  kind: "result",
  text: "apple",
  pieces: [],
  endedBy: "silence",
  restarts: 0,
  watchdogRestarts: 0,
};
/** WebKit 의 말소리 없음(aborted 'No speech detected' → no-speech, 모은 글 없음). */
const NO_SPEECH: ListenOutcome = {
  kind: "error",
  code: "no-speech",
  group: "retry",
  partialText: "",
};

// ── 손으로 쓴 가짜 음성 접점(감싸개 아래 — 범위 안 음성 접점처럼 누름에서 소리 출력만 깨운다) ──

type InnerListen = {
  rule: EndRule;
  on: ListenCallbacks | undefined;
  presses: number;
  cancels: number;
  finish(outcome: ListenOutcome): void;
};

class InnerPort implements SpeechPort {
  readonly calls: string[] = [];
  readonly listens: InnerListen[] = [];
  readonly discards: { on: DiscardCallbacks; calls: string[] }[] = [];
  constructor(private readonly doc?: TtsDocument) {}
  device() {
    return {
      verdict: "ok" as const,
      listed: true,
      synthesis: true,
      name: "iPad Safari 27",
    };
  }
  unlockFromGesture() {
    this.calls.push("unlock");
    this.doc?.wake();
  }
  speak(text: string): Promise<SpeakOutcome> {
    this.calls.push(`speak:${text}`);
    return Promise.resolve({ kind: "ended", heard: "played" });
  }
  cancelSpeaking() {
    this.calls.push("cancelSpeaking");
  }
  listen(rule: EndRule, on?: ListenCallbacks) {
    this.calls.push("listen");
    let resolve: (o: ListenOutcome) => void = () => {};
    const outcome = new Promise<ListenOutcome>((r) => {
      resolve = r;
    });
    const fake: InnerListen = {
      rule,
      on,
      presses: 0,
      cancels: 0,
      finish: (o) => resolve(o),
    };
    this.listens.push(fake);
    return {
      press: () => {
        fake.presses += 1;
      },
      cancel: () => {
        fake.cancels += 1;
        resolve({ kind: "interrupted", reason: "leave", partialText: "" });
      },
      outcome,
      capAt: 4321,
    };
  }
  checkMicrophone() {
    this.calls.push("checkMicrophone");
    return Promise.resolve({ ok: true as const });
  }
  dispose() {
    this.calls.push("dispose");
  }
  openDiscard(on: DiscardCallbacks) {
    this.calls.push("openDiscard");
    const fake = { on, calls: [] as string[] };
    this.discards.push(fake);
    return {
      stop: () => fake.calls.push("stop"),
      abort: () => fake.calls.push("abort"),
    };
  }
  synthState() {
    return { speaking: false, pending: false };
  }
  last(): InnerListen {
    const l = this.listens.at(-1);
    if (l === undefined) throw new Error("진짜 없음");
    return l;
  }
}

function fakeVisibility() {
  const state = { hidden: false, fns: new Set<() => void>() };
  return {
    visibility: {
      hidden: () => state.hidden,
      subscribe(fn: () => void) {
        state.fns.add(fn);
        return () => state.fns.delete(fn);
      },
    },
    set(hidden: boolean) {
      state.hidden = hidden;
      for (const fn of [...state.fns]) fn();
    },
  };
}

function memoryStore(): IosVoiceStore & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

function makeSwitch(store: IosVoiceStore = memoryStore(), keep = false) {
  const reloads: string[] = [];
  const switcher = createIosSwitch({
    sessionId: SESSION,
    store,
    reload: (search) => reloads.push(search),
    at: () => "2026-12-14T09:00:00.000Z",
    keep,
  });
  return { switcher, reloads };
}

/** 범위 안 사슬의 아래 둘(가짜 접점 → 감싸개)과 가짜 소리 출력의 문서 단위 객체. */
function scope(
  options: {
    wake?: FakeWake;
    path?: "ai" | "device";
    sw?: IosSwitchWhy;
    switcher?: IosSwitch;
    onStuck?: () => void;
    keep?: boolean;
  } = {},
) {
  // 깨우기를 흉내 내는 소리 출력은 멈춘 채 만들어진다(누름의 resume 이 끝나야 running)
  if (options.wake !== undefined) fakeAudio().config.initial = "suspended";
  const doc = makeDocument(fakeEndpoint(), {
    openWake: false,
    ...(options.wake === undefined ? {} : { wake: options.wake }),
  });
  const inner = new InnerPort(doc);
  const keep = options.keep === true;
  const made = makeSwitch(undefined, keep);
  const switcher = options.switcher ?? made.switcher;
  const voice: VoiceNoteEvent[] = [];
  const trace: SpeechTraceEntry[] = [];
  const vis = fakeVisibility();
  const port = iosVoicePort(inner, {
    path: options.path ?? "ai",
    doc,
    switcher,
    settings: portSettings,
    ...(options.sw === undefined ? {} : { sw: options.sw }),
    onTrace: (entry) => trace.push(entry),
    ...(options.onStuck === undefined ? {} : { onStuck: options.onStuck }),
    ...(keep ? { keepAi: true, onVoice: (n) => voice.push(n) } : {}),
    visibility: vis.visibility,
  });
  return {
    doc,
    inner,
    switcher,
    reloads: made.reloads,
    trace,
    vis,
    port,
    voice,
  };
}

const flush = () => vi.advanceTimersByTimeAsync(0);
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const notes = (trace: SpeechTraceEntry[]) =>
  trace.flatMap((e) => (e.kind === "voice-note" ? [e.tv] : []));

/** 감싸개로 진짜 하나를 열고 inner 결과로 끝낸 뒤 감싸개가 돌려준 결과(sound · text 알림은 진짜 안에서). */
async function oneReal(
  s: ReturnType<typeof scope>,
  end: ListenOutcome,
  heard: { audioAt?: number; sound?: boolean; text?: string } = {},
): Promise<ListenOutcome> {
  const handle = s.port.listen(RULE);
  await flush();
  const real = s.inner.last();
  if (heard.audioAt !== undefined) {
    await advance(heard.audioAt);
    real.on?.audio?.();
  }
  if (heard.sound) real.on?.sound?.();
  if (heard.text !== undefined) real.on?.text?.(heard.text);
  real.finish(end);
  return handle.outcome;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  installDevice({ device: IPAD });
});
afterEach(() => cleanupDevice());

describe("바꿈 관리자(spec 설계 7-3 · 7-4 · 7-7)", () => {
  it("AC-31h 계기는 처음 한 번만 받는다: 기기 저장소에 그 세션 표지(세션 id · 까닭 · 시각)를 쓰고, 서버 차례를 기다리지 않으면 곧바로 같은 길 ?voice=<까닭> 로 한 번 새로 불러온다", () => {
    const store = memoryStore();
    const { switcher, reloads } = makeSwitch(store);
    const seen: (IosSwitchWhy | null)[] = [];
    switcher.subscribe((s) => seen.push(s.why));
    switcher.trigger("length");
    switcher.trigger("mic");
    expect(reloads).toEqual(["?voice=length"]);
    expect(switcher.state()).toEqual({
      why: "length",
      closing: false,
      reloading: true,
    });
    expect(
      iosVoiceMarkOf(store.items.get(IOS_VOICE_STORE_KEY), SESSION),
    ).toEqual({ s: SESSION, w: "length", at: "2026-12-14T09:00:00.000Z" });
    expect([...store.items.keys()]).toEqual([IOS_VOICE_STORE_KEY]);
    expect(seen).toEqual(["length", "length"]);
  });

  it("AC-31h 서버 차례를 기다리는 중에 걸린 계기는 끝 줄(serverWait 거짓) 뒤에 한 번만 새로 불러온다", () => {
    const { switcher, reloads } = makeSwitch();
    switcher.serverWait(true);
    switcher.trigger("timeout");
    expect(reloads).toEqual([]);
    expect(switcher.state().why).toBe("timeout");
    switcher.serverWait(false);
    switcher.serverWait(true);
    switcher.serverWait(false);
    expect(reloads).toEqual(["?voice=timeout"]);
  });

  it("AC-31f 마무리 카드 단계(closing)에서 걸린 계기는 표지 · 새로 불러오기 없이 버리고, 끝 줄을 기다리던 바꿈도 끝 줄이 close 면 불러오지 않는다", () => {
    const store = memoryStore();
    const { switcher, reloads } = makeSwitch(store);
    switcher.closing();
    switcher.trigger("length");
    expect(switcher.state()).toEqual({
      why: null,
      closing: true,
      reloading: false,
    });
    expect(store.items.size).toBe(0);
    expect(reloads).toEqual([]);

    const waiting = makeSwitch();
    waiting.switcher.serverWait(true);
    waiting.switcher.trigger("plain");
    waiting.switcher.closing();
    waiting.switcher.serverWait(false);
    expect(waiting.reloads).toEqual([]);
  });

  it("AC-31f 차례 약속(닫는 줄): 바꿈을 기다리는 중 closing() 을 serverWait(false) 앞에 부르면 불러오지 않는다", () => {
    const { switcher, reloads } = makeSwitch();
    switcher.serverWait(true);
    switcher.trigger("mic");
    switcher.closing();
    switcher.serverWait(false);
    expect(reloads).toEqual([]);
    expect(switcher.state()).toMatchObject({ why: "mic", closing: true });
  });

  it("AC-31f 차례 약속(닫는 줄): 차례가 거꾸로면(serverWait(false) 다음 closing()) 이미 새로 불러온다 — 부르는 쪽은 closing() 을 먼저 부른다", () => {
    const { switcher, reloads } = makeSwitch();
    switcher.serverWait(true);
    switcher.trigger("mic");
    switcher.serverWait(false);
    switcher.closing();
    expect(reloads).toEqual(["?voice=mic"]);
  });

  it("AC-31h 차례 약속(떠남): 바꿈을 기다리는 중 dispose() 를 serverWait(false) 앞에 부르면 불러오지 않고, 이미 쓴 기기 저장소 표지는 남는다", () => {
    const store = memoryStore();
    const { switcher, reloads } = makeSwitch(store);
    switcher.serverWait(true);
    switcher.trigger("timeout");
    switcher.dispose();
    switcher.serverWait(false);
    expect(reloads).toEqual([]);
    expect(
      iosVoiceMarkOf(store.items.get(IOS_VOICE_STORE_KEY), SESSION),
    ).toEqual({ s: SESSION, w: "timeout", at: "2026-12-14T09:00:00.000Z" });
  });

  it("AC-31h dispose() 뒤에는 trigger · serverWait · closing 이 아무 일도 하지 않는다(표지 · 새로 불러오기 · 알림 없음, 두 번 불러도 같음)", () => {
    const store = memoryStore();
    const { switcher, reloads } = makeSwitch(store);
    const seen: unknown[] = [];
    switcher.subscribe((s) => seen.push(s));
    switcher.dispose();
    switcher.dispose();
    switcher.trigger("length");
    switcher.serverWait(true);
    switcher.serverWait(false);
    switcher.closing();
    expect(reloads).toEqual([]);
    expect(store.items.size).toBe(0);
    expect(seen).toEqual([]);
    expect(switcher.state()).toEqual({
      why: null,
      closing: false,
      reloading: false,
    });
  });

  it("AC-31h 기기 저장소를 못 쓰면 삼키고 주소 표지로 새로 불러온다", () => {
    const broken: IosVoiceStore = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(() => clearIosVoiceMark({ store: broken })).not.toThrow();
    const { switcher, reloads } = makeSwitch(broken);
    expect(() => switcher.trigger("error")).not.toThrow();
    expect(reloads).toEqual(["?voice=error"]);
    expect(iosVoiceFlagOf(SESSION, { search: "", store: broken })).toEqual({
      flag: null,
      sw: null,
    });
  });

  it("AC-31h 표지 읽기: 주소 검색 칸이면 flag · sw 둘 다, 기기 저장소면 그 세션 id 일 때만 flag(sw 없음), 다른 세션 · 깨진 글은 없음", () => {
    const store = memoryStore();
    writeIosVoiceMark(SESSION, "mic", { store, at: "2026-12-14T09:00:00Z" });
    expect(iosVoiceFlagOf(SESSION, { search: "?voice=ctx", store })).toEqual({
      flag: "ctx",
      sw: "ctx",
    });
    expect(iosVoiceFlagOf(SESSION, { search: "", store })).toEqual({
      flag: "mic",
      sw: null,
    });
    expect(iosVoiceFlagOf("s-2", { search: "", store })).toEqual({
      flag: null,
      sw: null,
    });
    store.setItem(IOS_VOICE_STORE_KEY, "{not json");
    expect(iosVoiceFlagOf(SESSION, { search: "?voice=bogus", store })).toEqual({
      flag: null,
      sw: null,
    });
  });

  it("AC-31h 대신 음성 까닭 streak · ios_lesson 은 바꿈의 까닭 error 로 옮기고, 나머지 일곱과 plain 은 그대로다", () => {
    expect(iosSwitchWhyOf("streak")).toBe("error");
    expect(iosSwitchWhyOf("ios_lesson")).toBe("error");
    for (const why of [
      "length",
      "timeout",
      "error",
      "resting",
      "decode",
      "start",
      "locked",
      "plain",
    ] as const)
      expect(iosSwitchWhyOf(why)).toBe(why);
  });
});

describe("범위 안 감싸개 — 못 들음 셈(spec 설계 3)", () => {
  it("AC-31c 진짜 규칙에서 deaf 를 빼고 열며 그 밖 칸 · 알림은 그대로 넘긴다", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    const sound = vi.fn();
    s.port.listen(RULE, { sound, alternatives: 3 });
    const real = s.inner.last();
    expect(real.rule).toEqual({ endSilenceMs: 1000, chunkMs: 60000 });
    expect(real.on?.alternatives).toBe(3);
    real.on?.sound?.();
    expect(sound).toHaveBeenCalledTimes(1);
  });

  it("AC-31c 표본 차례: audiostart 12ms · speechstart 2,300ms 뒤 결과는 결과로 끝난다(deaf 아님)", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    const handle = s.port.listen(RULE);
    const real = s.inner.last();
    await advance(12);
    real.on?.audio?.();
    await advance(2288);
    real.on?.sound?.();
    real.on?.text?.("apple");
    real.finish(RESULT);
    expect(await handle.outcome).toEqual(RESULT);
  });

  it("AC-31c 아무것도 듣지 못한 진짜: 첫째는 말소리 없음 그대로, 둘째는 deaf(회복), 셋째는 deaf 로 돌려주기 전에 바꿈(mic)을 건다", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    expect(await oneReal(s, NO_SPEECH, { audioAt: 12 })).toEqual({
      ...NO_SPEECH,
      unheard: { n: 1 },
    });
    expect(await oneReal(s, { kind: "no-result" }, { audioAt: 15 })).toEqual({
      kind: "deaf",
      audiostartMs: 15,
      retries: 0,
      unheard: { n: 2, stage: "recover" },
    });
    expect(s.switcher.state().why).toBeNull();
    const third = s.port.listen(RULE);
    const whyAtEnd: (IosSwitchWhy | null)[] = [];
    void third.outcome.then(() => whyAtEnd.push(s.switcher.state().why));
    s.inner.last().finish(NO_SPEECH);
    expect(await third.outcome).toEqual({
      kind: "deaf",
      audiostartMs: 0,
      retries: 0,
      unheard: { n: 3, stage: "switch" },
    });
    expect(whyAtEnd).toEqual(["mic"]);
    expect(s.reloads).toEqual(["?voice=mic"]);
  });

  it("AC-31c 들은 진짜(speechstart · 모은 글 · 결과) 뒤 셈은 0 이고, 짧은 단추 끝 · 끊김 · 그 밖 오류는 셈을 바꾸지 않는다", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    expect(await oneReal(s, NO_SPEECH)).toMatchObject(NO_SPEECH);
    // speechstart 만 있고 말소리 없음 — 들은 진짜(셈 0)
    expect(await oneReal(s, NO_SPEECH, { sound: true })).toEqual(NO_SPEECH);
    expect(await oneReal(s, NO_SPEECH)).toMatchObject(NO_SPEECH);
    // 단추 끝(결과 없음) · 끊김 · 마이크를 쓸 수 없음은 셈 그대로(1)
    const pressed = s.port.listen(RULE);
    pressed.press();
    s.inner.last().finish({ kind: "no-result" });
    expect(await pressed.outcome).toEqual({ kind: "no-result" });
    expect(
      await oneReal(s, {
        kind: "interrupted",
        reason: "speak",
        partialText: "",
      }),
    ).toMatchObject({ kind: "interrupted" });
    expect(
      await oneReal(s, {
        kind: "error",
        code: "not-allowed",
        group: "mic-unavailable",
        partialText: "",
      }),
    ).toMatchObject({ kind: "error" });
    // 그래서 다음 아무것도 듣지 못한 진짜가 둘째 — deaf
    expect(await oneReal(s, { kind: "no-result" })).toMatchObject({
      kind: "deaf",
    });
    // 모은 글이 있는 진짜는 들은 진짜(셈 0)
    expect(await oneReal(s, { kind: "no-result" }, { text: "app" })).toEqual({
      kind: "no-result",
    });
    expect(await oneReal(s, { kind: "no-result" })).toEqual({
      kind: "no-result",
      unheard: { n: 1 },
    });
    expect(s.switcher.state().why).toBeNull();
  });

  it("AC-31c 셈은 감싸개(수업) 하나 안에서만 센다 — 새 감싸개는 0 부터", async () => {
    const a = scope();
    a.port.unlockFromGesture();
    expect(await oneReal(a, NO_SPEECH)).toMatchObject(NO_SPEECH);
    const inner = new InnerPort(a.doc);
    const b = iosVoicePort(inner, {
      path: "ai",
      doc: a.doc,
      switcher: makeSwitch().switcher,
      settings: portSettings,
    });
    const handle = b.listen(RULE);
    inner.last().finish(NO_SPEECH);
    expect(await handle.outcome).toEqual({ ...NO_SPEECH, unheard: { n: 1 } });
  });
});

describe("12-23 밤의 듣기(13절 C292 — 모두 단추로 끝남 · audiostart 만 오고 소리 없음)", () => {
  /** 기록의 듣기 길이(ms, 분석 보고 1절 · 브리프 할 일 7). 바꿈까지와 바꾼 뒤로 나눈다. */
  const NIGHT = [4298, 227, 5978, 5166, 2626, 4190, 5377, 542, 3137];
  const AUDIOSTART_MS = 12;

  /** 단추로 끝낸 소리 없는 진짜 하나(열고 ms 뒤 단추). */
  async function pressedReal(
    s: ReturnType<typeof scope>,
    ms: number,
    rule: EndRule = RULE,
  ) {
    const handle = s.port.listen(rule);
    await flush();
    const real = s.inner.last();
    await advance(AUDIOSTART_MS);
    real.on?.audio?.();
    await advance(ms - AUDIOSTART_MS);
    handle.press();
    expect(real.presses).toBe(1);
    real.finish(NO_SPEECH);
    return handle.outcome;
  }
  const kindsOf = (o: ListenOutcome) => [o.kind, iosUnheardOf(o)] as const;

  it("셈 1 → 짧은 누름은 그대로 → 셈 2 회복 → 셈 3 바꿈 → (새로 불러온 쪽) 회복 둘 → 안내로 가고, 어느 듣기도 표지 없는 긴 무음으로 남지 않는다", async () => {
    const before = scope();
    before.port.unlockFromGesture();
    const seen: ReturnType<typeof kindsOf>[] = [];
    let used = 0;
    while (before.switcher.state().why === null) {
      seen.push(kindsOf(await pressedReal(before, NIGHT[used] ?? 0)));
      used += 1;
    }
    expect(seen).toEqual([
      ["error", { n: 1 }],
      ["error", undefined],
      ["deaf", { n: 2, stage: "recover" }],
      ["deaf", { n: 3, stage: "switch" }],
    ]);
    expect(before.reloads).toEqual(["?voice=mic"]);

    const stuck = vi.fn();
    const after = scope({ path: "device", sw: "mic", onStuck: stuck });
    const later: ReturnType<typeof kindsOf>[] = [];
    while (stuck.mock.calls.length === 0 && used < NIGHT.length) {
      later.push(kindsOf(await pressedReal(after, NIGHT[used] ?? 0)));
      used += 1;
    }
    expect(later).toEqual([
      ["deaf", { n: 1, stage: "recover" }],
      ["deaf", { n: 2, stage: "recover" }],
      ["deaf", { n: 3, stage: "guide" }],
    ]);
    expect(stuck).toHaveBeenCalledTimes(1);
    expect(after.reloads).toEqual([]);
  });

  it("한국어 물음 듣기(ko-KR)도 같은 셈에 든다: 영어 듣기의 긴 무음 뒤 한국어 듣기의 긴 무음이 둘째(회복)다", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    await pressedReal(s, 4190);
    const ko = await pressedReal(s, 5377, { ...RULE, lang: "ko-KR" });
    expect(s.inner.last().rule.lang).toBe("ko-KR");
    expect(kindsOf(ko)).toEqual(["deaf", { n: 2, stage: "recover" }]);
  });

  it("생각하다 2초 넘게 말없이 누른 아이: 두 번이면 회복 한 번이고, 다음에 말하면 셈이 0 이라 바꿈으로 가지 않는다", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    await pressedReal(s, 2600);
    expect(kindsOf(await pressedReal(s, 3000))).toEqual([
      "deaf",
      { n: 2, stage: "recover" },
    ]);
    expect(await oneReal(s, RESULT, { audioAt: 12, sound: true })).toEqual(
      RESULT,
    );
    expect(kindsOf(await pressedReal(s, 3000))[1]).toEqual({ n: 1 });
    expect(s.switcher.state().why).toBeNull();
  });

  it("12-21 의 잘된 듣기(소리 · 결과 있음, 단추로 끝남)는 길어도 세지 않고 결과를 그대로 돌려준다", async () => {
    for (const path of ["ai", "device"] as const) {
      const s = scope({ path });
      s.port.unlockFromGesture();
      for (const ms of [2600, 4300, 6100]) {
        const handle = s.port.listen(RULE);
        await flush();
        const real = s.inner.last();
        await advance(AUDIOSTART_MS);
        real.on?.audio?.();
        await advance(ms);
        real.on?.sound?.();
        real.on?.text?.("apple");
        handle.press();
        const ended: ListenOutcome = { ...RESULT, endedBy: "button" };
        real.finish(ended);
        expect(await handle.outcome).toEqual(ended);
      }
      expect(notes(s.trace).every((tv) => tv.dn === undefined)).toBe(true);
    }
  });

  it("바뀐 수업의 저절로 끝난 말소리 없음은 지금 그대로 돌려주고(표지 없음) 안내의 셈에 넣지 않는다", async () => {
    const stuck = vi.fn();
    const s = scope({ path: "device", onStuck: stuck });
    for (let i = 0; i < portSettings.deafSkipAfter + 1; i += 1)
      expect(await oneReal(s, NO_SPEECH, { audioAt: 300 })).toEqual(NO_SPEECH);
    expect(stuck).not.toHaveBeenCalled();
  });

  it("셈 · 되살림 단계를 그 듣기 끝의 voice-note(dn · dr)로 바꿈보다 먼저 남기고, 짧은 누름은 남기지 않는다. 글 칸은 없다", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    const notesAtSwitch: number[] = [];
    s.switcher.subscribe(() => notesAtSwitch.push(notes(s.trace).length));
    for (const ms of NIGHT.slice(0, 4)) await pressedReal(s, ms);
    const ends = notes(s.trace).filter((tv) => tv.dn !== undefined);
    expect(ends).toEqual([
      { p: "ai", dn: 1 },
      { p: "ai", dn: 2, dr: "recover" },
      { p: "ai", dn: 3, dr: "switch" },
    ]);
    expect(notesAtSwitch[0]).toBe(notes(s.trace).length);
  });
});

describe("범위 안 감싸개 — 인식 세션을 열기 전 소리 출력 확인(spec 설계 2)", () => {
  it("AC-31b 소리 출력이 깨어 있으면 진짜를 같은 차례에서 연다", () => {
    const s = scope();
    s.port.unlockFromGesture();
    s.port.listen(RULE);
    expect(s.inner.calls).toEqual(["unlock", "listen"]);
  });

  it("AC-31b 깨어 있지 않으면 누름 밖 깨우기를 부르고 깨어난 뒤에 연다(손잡이는 먼저 돌려줌)", async () => {
    // 누름의 깨우기가 끝나기 전(깨우는 중) — 가짜는 resume 120ms 뒤 깨어남
    const s = scope({ wake: { afterMs: 120 } });
    s.port.unlockFromGesture();
    const handle = s.port.listen(RULE);
    expect(s.inner.listens).toHaveLength(0);
    expect(handle.capAt).toBeUndefined();
    await advance(119);
    expect(s.inner.listens).toHaveLength(0);
    await advance(1);
    expect(s.inner.listens).toHaveLength(1);
    expect(handle.capAt).toBe(4321);
    expect(fakeAudio().suspends).toBe(0);
    expect(fakeAudio().closes).toBe(0);
  });

  it("AC-31b 깨지 않는 소리 출력이면 tts.start_timeout_ms 뒤 세션을 start 하지 않고 바꿈(ctx)으로 가며 듣기는 끊김(leave)으로 끝난다", async () => {
    const s = scope({ wake: "pending" });
    s.port.unlockFromGesture();
    const handle = s.port.listen(RULE);
    await advance(ttsClient.startTimeoutMs - 1);
    expect(s.switcher.state().why).toBeNull();
    await advance(1);
    expect(await handle.outcome).toEqual({
      kind: "interrupted",
      reason: "leave",
      partialText: "",
    });
    expect(s.inner.listens).toHaveLength(0);
    expect(s.switcher.state().why).toBe("ctx");
    expect(s.reloads).toEqual(["?voice=ctx"]);
  });

  it("AC-31b resume 약속은 끝났는데 상태가 running 이 되지 않는 소리 출력(WebKit interrupted 꼴)이면 세션을 열지 않고 바꿈(ctx)으로 간다", async () => {
    fakeAudio().config.initial = "interrupted";
    fakeAudio().config.resume = "never";
    const s = scope();
    s.port.unlockFromGesture();
    await flush();
    const resumes = fakeAudio().resumes;
    const handle = s.port.listen(RULE);
    expect(await handle.outcome).toEqual({
      kind: "interrupted",
      reason: "leave",
      partialText: "",
    });
    expect(fakeAudio().resumes).toBe(resumes + 1);
    expect(s.inner.listens).toHaveLength(0);
    expect(s.switcher.state().why).toBe("ctx");
    expect(s.reloads).toEqual(["?voice=ctx"]);
  });

  it("AC-31b 첫 누름 전(소리 출력 없음)에 연 듣기는 곧바로 바꿈(ctx)이다", async () => {
    const s = scope();
    const handle = s.port.listen(RULE);
    await flush();
    expect(await handle.outcome).toMatchObject({ kind: "interrupted" });
    expect(s.inner.listens).toHaveLength(0);
    expect(s.switcher.state().why).toBe("ctx");
    expect(fakeAudio().contexts).toBe(0);
  });

  it("AC-31b 열기를 기다리는 동안 cancel · 숨김 · 새 듣기가 오면 열지 않고 끊김으로 끝내며 바꿈을 걸지 않는다", async () => {
    const s = scope({ wake: "pending" });
    s.port.unlockFromGesture();
    const cut = s.port.listen(RULE);
    cut.cancel();
    expect(await cut.outcome).toEqual({
      kind: "interrupted",
      reason: "leave",
      partialText: "",
    });
    const hidden = s.port.listen(RULE);
    s.vis.set(true);
    expect(await hidden.outcome).toMatchObject({
      kind: "interrupted",
      reason: "hidden",
    });
    s.vis.set(false);
    const first = s.port.listen(RULE);
    const second = s.port.listen(RULE);
    expect(await first.outcome).toMatchObject({
      kind: "interrupted",
      reason: "leave",
    });
    second.cancel();
    await advance(ttsClient.startTimeoutMs * 2);
    expect(s.inner.listens).toHaveLength(0);
    expect(s.switcher.state().why).toBeNull();
  });

  it("AC-31e 버림도 같은 확인 뒤에 열고, 열기 전에 stop · abort 가 오면 열지 않고 end 를 같은 차례 밖에서 알린다", async () => {
    const s = scope({ wake: { afterMs: 100 } });
    s.port.unlockFromGesture();
    const ends: string[] = [];
    const late = s.port.openDiscard?.({ end: () => ends.push("late") });
    expect(s.inner.discards).toHaveLength(0);
    await advance(100);
    expect(s.inner.discards).toHaveLength(1);
    late?.stop();
    expect(s.inner.discards[0]?.calls).toEqual(["stop"]);

    const t = scope({ wake: "pending" });
    t.port.unlockFromGesture();
    const early = t.port.openDiscard?.({ end: () => ends.push("early") });
    early?.stop();
    expect(ends).toEqual([]);
    await flush();
    expect(ends).toEqual(["early"]);
    await advance(ttsClient.startTimeoutMs * 2);
    expect(t.inner.discards).toHaveLength(0);
    expect(t.switcher.state().why).toBeNull();
  });

  it("AC-31b 깨지 않는 소리 출력이면 버림도 열지 않고 바꿈(ctx)으로 간다", async () => {
    const s = scope({ wake: "pending" });
    s.port.unlockFromGesture();
    const ends: string[] = [];
    s.port.openDiscard?.({ end: () => ends.push("end") });
    await advance(ttsClient.startTimeoutMs);
    await advance(10);
    expect(s.inner.discards).toHaveLength(0);
    expect(s.switcher.state().why).toBe("ctx");
    expect(ends).toEqual(["end"]);
  });

  it("AC-31b 쪽이 다시 보이면 소리 출력을 누름 밖에서 깨운다(wake resume, 숨김에는 부르지 않음)", () => {
    const s = scope();
    s.port.unlockFromGesture();
    const wake = vi.spyOn(s.doc.output, "wake");
    s.vis.set(true);
    expect(wake).not.toHaveBeenCalled();
    s.vis.set(false);
    expect(wake.mock.calls).toEqual([["resume"]]);
    expect(fakeAudio().suspends).toBe(0);
    expect(fakeAudio().closes).toBe(0);
  });

  it("AC-31b 바뀐 수업(path device)과 닫은 감싸개는 다시 보임에 깨우지 않는다", () => {
    const s = scope({ path: "device" });
    const wake = vi.spyOn(s.doc.output, "wake");
    s.vis.set(true);
    s.vis.set(false);
    const t = scope();
    const wakeT = vi.spyOn(t.doc.output, "wake");
    t.port.dispose();
    t.vis.set(true);
    t.vis.set(false);
    expect(wake).not.toHaveBeenCalled();
    expect(wakeT).not.toHaveBeenCalled();
    expect(t.inner.calls).toEqual(["dispose"]);
  });
});

describe("끝까지 AI 음성(tts.keep_ai 참 — 13절 C363)", () => {
  const { startTimeoutMs, iosSwitchAfter } = ttsClient;

  it("AC-31n 바꿈 관리자는 resting · mic · ctx 만 받고 기기 저장소에 쓰지 않는다. 다른 까닭은 새로 불러오지 않는다", () => {
    for (const why of ["length", "timeout", "error", "plain"] as const) {
      const { switcher, reloads } = makeSwitch(undefined, true);
      switcher.trigger(why);
      expect(switcher.state().why, why).toBeNull();
      expect(reloads, why).toEqual([]);
    }
    for (const why of ["resting", "mic", "ctx"] as const) {
      const store = memoryStore();
      const { switcher, reloads } = makeSwitch(store, true);
      switcher.trigger(why);
      switcher.trigger("mic");
      expect(reloads).toEqual([`?voice=${why}`]);
      expect(store.items.size).toBe(0);
    }
  });

  it("AC-31n 표지 읽기: 기기 저장소의 옛 표지는 읽지 않고 지우며, 주소는 resting 만 기기 음성(flag)이고 mic · ctx 는 sw 로만 돌려준다", () => {
    const store = memoryStore();
    writeIosVoiceMark(SESSION, "length", { store });
    expect(store.items.size).toBe(1);
    expect(iosVoiceFlagOf(SESSION, { search: "", store, keep: true })).toEqual({
      flag: null,
      sw: null,
    });
    expect(store.items.size).toBe(0);
    const read = (search: string) =>
      iosVoiceFlagOf(SESSION, { search, store, keep: true });
    expect(read("?voice=resting")).toEqual({ flag: "resting", sw: "resting" });
    expect(read("?voice=mic")).toEqual({ flag: null, sw: "mic" });
    expect(read("?voice=ctx")).toEqual({ flag: null, sw: "ctx" });
  });

  it("AC-31m 깨지 않는 소리 출력이면 세션을 열지 않고 표지 press 로 끝내며, 바꿈 · 새로 불러오기가 없고 다음 누름이 깨우면 듣기가 열린다", async () => {
    const s = scope({ wake: "pending", keep: true });
    s.port.unlockFromGesture();
    const handle = s.port.listen(RULE);
    await advance(startTimeoutMs);
    expect(await handle.outcome).toEqual({
      kind: "deaf",
      audiostartMs: 0,
      retries: 0,
      unheard: { n: 1, stage: "press" },
    });
    expect(s.inner.listens).toHaveLength(0);
    expect(s.switcher.state().why).toBeNull();
    expect(s.reloads).toEqual([]);
    expect(s.voice).toEqual([{ did: "press", why: "ctx", ae: "suspended" }]);
    // 열지 못한 듣기는 듣기 기록을 남기지 않는다(앞 듣기에 잘못 붙지 않게)
    expect(notes(s.trace)).toEqual([]);
    vi.spyOn(s.doc.output, "isAwake").mockReturnValue(true);
    s.port.unlockFromGesture();
    s.port.listen(RULE);
    expect(s.inner.listens).toHaveLength(1);
  });

  it("AC-31m 열지 못한 듣기가 tts.ios_switch_after 번 이어지면 한 번 새로 불러오고(ctx, 알림이 먼저), 버림은 바꿈 없이 끝만 알린다", async () => {
    const s = scope({ wake: "pending", keep: true });
    s.port.unlockFromGesture();
    const ends: string[] = [];
    s.port.openDiscard?.({ end: () => ends.push("end") });
    await advance(startTimeoutMs + 10);
    expect(ends).toEqual(["end"]);
    expect(s.inner.discards).toHaveLength(0);
    expect(s.switcher.state().why).toBeNull();
    const stages: (string | undefined)[] = [];
    for (let i = 0; i < iosSwitchAfter; i += 1) {
      const handle = s.port.listen(RULE);
      await advance(startTimeoutMs);
      stages.push(iosUnheardOf(await handle.outcome)?.stage);
    }
    expect(stages).toEqual(["press", "press", "switch"]);
    expect(s.voice.map((v) => [v.did, v.why])).toEqual([
      ["press", "ctx"],
      ["press", "ctx"],
      ["reload", "ctx"],
    ]);
    expect(s.reloads).toEqual(["?voice=ctx"]);
  });

  it("AC-31n 못 들은 듣기 셋: 셈 → 회복 → 알림(reload · mic) 뒤 새로 불러오기 한 번이다", async () => {
    const s = scope({ keep: true });
    s.port.unlockFromGesture();
    const seen: (string | undefined)[] = [];
    for (let i = 0; i < iosSwitchAfter; i += 1)
      seen.push(iosUnheardOf(await oneReal(s, NO_SPEECH))?.stage);
    expect(seen).toEqual([undefined, "recover", "switch"]);
    expect(s.voice).toEqual([{ did: "reload", why: "mic", ae: "running" }]);
    expect(s.reloads).toEqual(["?voice=mic"]);
  });

  it("AC-31o 못 들어서 새로 불러온 쪽(sw mic)에서 또 셋이면 안내로 끝나고 다시 불러오지 않는다", async () => {
    const onStuck = vi.fn();
    const s = scope({ keep: true, sw: "mic", onStuck });
    s.port.unlockFromGesture();
    const seen: (string | undefined)[] = [];
    for (let i = 0; i < iosSwitchAfter; i += 1)
      seen.push(iosUnheardOf(await oneReal(s, NO_SPEECH))?.stage);
    expect(seen).toEqual([undefined, "recover", "guide"]);
    expect(onStuck).toHaveBeenCalledTimes(1);
    expect(s.voice.map((v) => v.did)).toEqual(["guide"]);
    expect(s.reloads).toEqual([]);
    // 새로 불러온 쪽의 첫 진짜에만 까닭이 남는다
    expect(notes(s.trace)[0]).toMatchObject({ p: "ai", sw: "mic" });
  });

  it("AC-31o 새로 불러온 쪽에서 한 번 들었으면 그 뒤의 셋은 다시 새로 불러오기다", async () => {
    const onStuck = vi.fn();
    const s = scope({ keep: true, sw: "mic", onStuck });
    s.port.unlockFromGesture();
    expect(await oneReal(s, RESULT, { text: "apple" })).toEqual(RESULT);
    for (let i = 0; i < iosSwitchAfter; i += 1) await oneReal(s, NO_SPEECH);
    expect(onStuck).not.toHaveBeenCalled();
    expect(s.reloads).toEqual(["?voice=mic"]);
  });
});

describe("범위 안 감싸개 — 기록 tv(spec 설계 9)", () => {
  it("AC-31i 범위 안 진짜 listen 바로 앞에 voice-note(p ai · ac running · ck)를 남기고, 시계는 앞 진짜 start(첫 진짜는 깨운 때) 뒤로 나아갔는지 본다", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    await advance(500);
    await oneReal(s, RESULT, { sound: true });
    await advance(300);
    await oneReal(s, RESULT, { sound: true });
    expect(notes(s.trace)).toEqual([
      { p: "ai", ac: "running", ck: true },
      { p: "ai", ac: "running", ck: true },
    ]);
  });

  it("AC-31i 견줄 앞 시각이 없거나(깨운 적 없음) 깨운 누름 · 앞 진짜와 같은 차례에 연 진짜는 ck 를 싣지 않는다(시간이 흐르지 않아 시계가 나아갈 틈이 없음)", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    // 깨운 누름과 같은 차례의 첫 진짜
    const first = s.port.listen(RULE);
    s.inner.last().finish(RESULT);
    await first.outcome;
    await advance(300);
    await oneReal(s, RESULT, { sound: true });
    expect(notes(s.trace)).toEqual([
      { p: "ai", ac: "running" },
      { p: "ai", ac: "running", ck: true },
    ]);
  });

  it("AC-31i 가짜 소리 출력의 시계를 멈춰 두면 ck 가 거짓이고 세션은 그대로 열린다", async () => {
    installDevice({ device: IPAD, audio: { clock: "stuck" } });
    const s = scope();
    s.port.unlockFromGesture();
    await advance(500);
    s.port.listen(RULE);
    expect(s.inner.listens).toHaveLength(1);
    expect(notes(s.trace)).toEqual([{ p: "ai", ac: "running", ck: false }]);
  });

  it("AC-31i 바뀐 수업(path device)은 진짜마다 voice-note(p device)만 남기고 sw 는 첫 진짜에만 싣는다. 감지 규칙 · 알림은 그대로 넘긴다", async () => {
    const s = scope({ path: "device", sw: "length" });
    const on = { sound: vi.fn() };
    s.port.listen(RULE, on);
    s.port.listen(RULE);
    expect(notes(s.trace)).toEqual([
      { p: "device", sw: "length" },
      { p: "device" },
    ]);
    expect(s.inner.listens[0]?.rule).toEqual(RULE);
    s.inner.listens[0]?.on?.sound?.();
    expect(on.sound).toHaveBeenCalledTimes(1);
  });

  it("AC-31i 바꿈 상태의 감싸개는 voice-note 를 남기지 않는다(음성 접점이 마이크를 열지 않고 끝냄)", async () => {
    const s = scope();
    s.port.unlockFromGesture();
    s.switcher.trigger("plain");
    s.port.listen(RULE);
    expect(notes(s.trace)).toEqual([]);
  });
});

describe("녹음 · 저장 없음(AC-N39 — 이 변경의 새 파일 · 고친 파일)", () => {
  const MARKS = "src/lib/tts/voice-mark.ts";
  const FILES = [
    MARKS,
    "src/lib/tts/ios-voice.ts",
    "src/core/tts/ios-voice.ts",
    "src/lib/tts/doc-marks.ts",
    "src/lib/speech/browser.ts",
    "src/lib/speech/discard-layer.ts",
  ];
  const codeOf = (file: string) =>
    readFileSync(join(process.cwd(), file), "utf8").replace(
      /^\s*(\/\/|\*|\/\*\*).*$/gm,
      "",
    );

  it("AC-N39 새 파일 · 고친 파일의 코드에 마이크 · 녹음 API · IndexedDB · Cache Storage · sessionStorage · 소리 통로 꼴이 없다", () => {
    for (const file of FILES)
      expect(codeOf(file), file).not.toMatch(
        /getUserMedia|MediaRecorder|indexedDB|caches\.|sessionStorage|audioSession/,
      );
  });

  it("AC-N39 기기 저장소는 표지 파일(voice-mark) 한 곳에서만 닿고, 그 파일은 core/tts/ios-voice 만 가져오며 열쇠 IOS_VOICE_STORE_KEY 하나만 쓴다", () => {
    for (const file of FILES.filter((f) => f !== MARKS))
      expect(codeOf(file), file).not.toMatch(/localStorage/);
    const marks = codeOf(MARKS);
    expect(marks.match(/localStorage/g)).toHaveLength(1);
    expect([...marks.matchAll(/from "([^"]+)"/g)].map((m) => m[1])).toEqual([
      "@/core/tts/ios-voice",
    ]);
    // getItem · setItem · removeItem 의 첫 인자는 모두 그 상수다
    const calls = [
      ...marks.matchAll(/\.(getItem|setItem|removeItem)\(\s*([^,)]+)/g),
    ];
    expect(calls.map((m) => m[1])).toEqual([
      "getItem",
      "setItem",
      "removeItem",
    ]);
    for (const m of calls) expect(m[2]?.trim()).toBe("IOS_VOICE_STORE_KEY");
  });

  it("AC-N39 표지 읽기 · 쓰기 · 지우기 한 바퀴가 기기 저장소에 닿는 열쇠는 IOS_VOICE_STORE_KEY 하나이고, 쓰는 값은 세션 id · 까닭 · 시각(Z 꼴) 세 칸뿐이다", () => {
    const touched: [string, string][] = [];
    const written: string[] = [];
    const store: IosVoiceStore = {
      getItem: (key) => {
        touched.push(["get", key]);
        return written.at(-1) ?? null;
      },
      setItem: (key, value) => {
        touched.push(["set", key]);
        written.push(value);
      },
      removeItem: (key) => {
        touched.push(["remove", key]);
      },
    };
    vi.stubGlobal("localStorage", store);
    const switcher = createIosSwitch({ sessionId: SESSION, reload: () => {} });
    switcher.trigger("start");
    expect(iosVoiceFlagOf(SESSION, { search: "" })).toEqual({
      flag: "start",
      sw: null,
    });
    clearIosVoiceMark();
    expect(touched).toEqual([
      ["set", IOS_VOICE_STORE_KEY],
      ["get", IOS_VOICE_STORE_KEY],
      ["remove", IOS_VOICE_STORE_KEY],
    ]);
    const value = JSON.parse(written[0] ?? "{}") as Record<string, string>;
    expect(Object.keys(value)).toEqual(["s", "w", "at"]);
    expect(value.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });
});

describe("실제 음성 접점의 알림 차례로 본 못 들음 셈(묶음 다 검토 넘길 조건 1)", () => {
  it("AC-31c 실제 음성 접점은 듣기 시작 · audiostart 때 빈 모은 글을 알리지만, audiostart 만 오고 말소리 없음으로 끝난 진짜 셋은 셈 1 → deaf → deaf 와 바꿈(mic)이다", async () => {
    const silent = {
      events: [
        { at: 5, type: "start" as const },
        { at: 12, type: "audiostart" as const },
        // WebKit 의 말소리 없음은 aborted 와 메시지 'No speech detected' 로 온다(listen.ts recognitionErrorCodeOf 가 no-speech 로 읽음)
        {
          at: 5020,
          type: "error" as const,
          error: "aborted",
          message: "No speech detected",
        },
        { at: 5030, type: "end" as const },
      ],
    };
    installDevice({ device: IPAD, recognitions: [silent] });
    const doc = makeDocument(fakeEndpoint(), { openWake: false });
    const { switcher, reloads } = makeSwitch();
    const browser = createBrowserSpeech({
      settings: speech,
      tts: doc,
      iosAi: { switcher },
    });
    const port = iosVoicePort(browser, {
      path: "ai",
      doc,
      switcher,
      settings: portSettings,
      visibility: fakeVisibility().visibility,
    });
    port.unlockFromGesture();
    const texts: string[] = [];
    const outcomes: ListenOutcome[] = [];
    for (let i = 0; i < 3; i += 1) {
      const handle = port.listen(RULE, { text: (t) => texts.push(t) });
      await advance(8000);
      outcomes.push(await handle.outcome);
    }
    // 실제 접점이 빈 글을 알렸다(이것만으로 '들은 진짜'가 되지 않는다)
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((t) => t === "")).toBe(true);
    expect(outcomes[0]).toMatchObject({ kind: "error", code: "no-speech" });
    expect(outcomes[1]).toMatchObject({ kind: "deaf", retries: 0 });
    expect(outcomes[2]).toMatchObject({ kind: "deaf", retries: 0 });
    expect(switcher.state().why).toBe("mic");
    expect(reloads).toEqual(["?voice=mic"]);
  });
});
