// 4단계부터 말하기 · 쓰기의 선생님 소리를 회화의 Google 소리 길로(13절 C378 (2)). 가짜 Web Speech · 가짜 소리 출력 · 가짜 합성 끝점 위에 세션의
// 진짜 사슬(session-voice → session-speech)을 짓는다. 시험의 시각(ms)은 장면을 적은 자료이고 설계 숫자는 시험용 설정에서 읽는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));
vi.mock("server-only", () => ({}));

import {
  createSessionSpeech,
  type SessionSpeech,
  sessionListen,
} from "@/components/session/session-speech";
import {
  openResultVoice,
  openSessionVoice,
} from "@/components/session/session-voice";
import type { DiscardSession } from "@/core/speech/discard-settings";
import type { EndRule } from "@/core/speech/listen";
import { speakRateOf } from "@/core/speech/pace";
import type { RecognitionRun } from "@/core/speech/script";
import type { IosSwitchWhy } from "@/core/tts/ios-voice";
import { allowedTtsRates, isAllowedTtsRate } from "@/core/tts/rate";
import { ttsSessionOn } from "@/core/tts/session";
import {
  TTS_SESSION_FROM_LEVEL_KEY,
  ttsSessionFromLevelOf,
  ttsSettingsFrom,
} from "@/core/tts/settings";
import type { VoiceNoteEvent } from "@/core/tts/voice-note";
import { createBrowserSpeech } from "@/lib/speech/browser";
import { createIosSwitch } from "@/lib/tts/ios-voice";
import { beginTalkVoice, type TalkFrameDoc } from "@/lib/tts/lesson-voice";
import type { SessionTtsView } from "@/server/tts/config";
import { talkTtsViewOf } from "@/server/tts/config";
import { testSettingValues } from "../fixtures/settings";
import {
  cleanupDevice,
  DESKTOP,
  discard,
  fakeEndpoint,
  IPAD,
  installDevice,
  makeDocument,
  speech,
  synthCalls,
  ttsKeepClient,
} from "./tts-device-harness";

const LEVEL = 4;
const RATE = speakRateOf(LEVEL, speech);
const RULE: EndRule = { endSilenceMs: 1500, chunkMs: 15000, capMs: 15000 };
const values = testSettingValues();

const VIEW: SessionTtsView = {
  on: true,
  resting: false,
  settings: { ...ttsKeepClient, mode: "all" },
  voices: { mina: "kore" },
  teacherKey: "mina",
};

/** 마이크가 곧바로 열렸지만 아무 소리도 없이 끝난 듣기(WebKit 의 말소리 없음은 aborted 로 온다). */
const SILENT: RecognitionRun = {
  events: [
    { at: 5, type: "start" },
    { at: 12, type: "audiostart" },
    {
      at: 5020,
      type: "error",
      error: "aborted",
      message: "No speech detected",
    },
    { at: 5030, type: "end" },
  ],
};
/** 마이크가 곧바로 열리고, 아이가 띠 감지의 기다림보다 늦게 말한 듣기. */
const LATE_AT = speech.deafSilenceMs + 1500;
const HEARD: RecognitionRun = {
  events: [
    { at: 5, type: "start" },
    { at: 12, type: "audiostart" },
    { at: LATE_AT, type: "soundstart" },
    { at: LATE_AT + 50, type: "speechstart" },
    {
      at: LATE_AT + 600,
      type: "result",
      results: [{ transcript: "I like apples", isFinal: true }],
    },
    { at: LATE_AT + 700, type: "end" },
  ],
};

const live: SessionSpeech[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});
afterEach(() => {
  for (const session of live.splice(0)) session.dispose();
  cleanupDevice();
});

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function open({
  device = IPAD,
  tts = VIEW,
  recognitions = [],
  endpoint = fakeEndpoint(),
  sw = null,
  flag = null,
  deviceCalled = false,
  google,
  overAs = () => "guide",
  when = "after_silence",
  speechOver = {},
}: {
  device?: typeof IPAD;
  tts?: SessionTtsView | null;
  recognitions?: RecognitionRun[];
  endpoint?: ReturnType<typeof fakeEndpoint>;
  sw?: IosSwitchWhy | null;
  flag?: IosSwitchWhy | null;
  deviceCalled?: boolean;
  /** 이 문서에서 앞서 Google 길로 연 세션. */
  google?: string;
  overAs?: () => "guide" | "skip";
  when?: DiscardSession;
  speechOver?: Partial<typeof speech>;
} = {}) {
  installDevice({ device, recognitions });
  const synth = synthCalls();
  const settings = { ...speech, ...speechOver };
  const doc = makeDocument(endpoint, { openWake: device !== IPAD });
  const reloads: string[] = [];
  const notes: VoiceNoteEvent[] = [];
  const onReload = vi.fn();
  const onGuide = vi.fn();
  const frameDoc: TalkFrameDoc = { framed: new Set(), ai: false };
  const marked: string[] = [];
  const voice = openSessionVoice(
    {
      sessionId: "s-1",
      tts,
      teacherKey: undefined,
      speech: settings,
      discard,
      rate: RATE,
      onReload,
    },
    {
      begin: (input) =>
        beginTalkVoice(input, {
          flagOf: () => ({ flag, sw }),
          deviceVoiceCalled: () => deviceCalled,
          docLeaving: () => false,
          markScopeTalk: () => {},
          reload: () => reloads.push("open"),
          dropVoiceParam: () => {},
          frameDoc,
        }),
      documentFor: () => doc,
      googleSession: () => google,
      markGoogleSession: (id) => marked.push(id),
      reload: () => reloads.push("open"),
      holdNoter: (() => ({
        note: (event: VoiceNoteEvent) => notes.push(event),
        release: () => {},
      })) as never,
      switcherOf: (sessionId) =>
        createIosSwitch({
          sessionId,
          store: {
            getItem: () => null,
            setItem: () => {},
            removeItem: () => {},
          },
          reload: (search) => reloads.push(search),
          keep: true,
        }),
    },
  );
  const build = () => {
    const session = createSessionSpeech({
      create: (onTrace) => createBrowserSpeech({ settings, onTrace }),
      google: voice.kind === "google" ? voice.chain : undefined,
      speech: settings,
      discard,
      discardWhen: when,
      spoken: true,
      paced: { rate: RATE, pauseMs: settings.sentencePauseMs },
      overAs,
      onGuide,
    });
    live.push(session);
    // 수업 카드의 누름(소리 출력은 누름 안에서 만들어진다)
    session.port.unlockFromGesture();
    return session;
  };
  return {
    voice,
    build,
    endpoint,
    synth,
    reloads,
    notes,
    marked,
    onReload,
    onGuide,
  };
}

/** 말하기 단추를 한 번 눌러 듣는다. */
async function hear(session: SessionSpeech) {
  session.port.unlockFromGesture();
  const done = sessionListen({
    speech: session.port,
    mic: session.mic,
    rule: RULE,
    cue: "I like apples.",
    on: { handle() {}, preparing() {}, opened() {}, sound() {} },
  });
  let ended = false;
  void done.then(() => {
    ended = true;
  });
  // 저절로 다시 듣는 때에는 한 번의 누름에 듣기가 둘 이상이다
  for (let i = 0; i < 10 && !ended; i += 1) await advance(6000);
  return done;
}

const WHENS: DiscardSession[] = ["off", "after_silence"];
/** 이어진 못 들은 듣기를 셋까지 세는 데 드는 누름 수. 버림 층이 켜지면 둘째 뒤에 저절로 다시 듣는다. */
const PRESSES = { off: 3, after_silence: 2, always: 2 };
/** 그 세션의 기록에 남은 셈과 되살림 단계. */
const marksOf = (session: SessionSpeech) =>
  session
    .takeListens()
    .flatMap(({ tv }) => (tv?.dn === undefined ? [] : [[tv.dn, tv.dr]]));

describe("거는 단계(tts.session_from_level)", () => {
  it("시드 값이면 말하기 · 쓰기의 4단계부터만 걸고, 읽기 · 회화와 1~3단계는 걸지 않는다", () => {
    const from = ttsSessionFromLevelOf(values[TTS_SESSION_FROM_LEVEL_KEY]);
    for (const area of ["speaking", "writing"]) {
      expect(ttsSessionOn({ area, level: 3 }, from)).toBe(false);
      expect(ttsSessionOn({ area, level: 4 }, from)).toBe(true);
      expect(ttsSessionOn({ area, level: 12 }, from)).toBe(true);
      expect(ttsSessionOn({ area, level: 12 }, 13)).toBe(false);
    }
    for (const area of ["reading", "talk"])
      expect(ttsSessionOn({ area, level: 12 }, from)).toBe(false);
  });

  it("행이 없거나 꼴이 틀리면 걸지 않고, 회화의 설정 읽기도 던지지 않는다", () => {
    for (const value of [undefined, null, "4", 0, 4.5])
      expect(ttsSessionFromLevelOf(value)).toBeUndefined();
    expect(ttsSessionOn({ area: "speaking", level: 12 }, undefined)).toBe(
      false,
    );
    expect(() =>
      ttsSettingsFrom((key) =>
        key === TTS_SESSION_FROM_LEVEL_KEY ? undefined : values[key],
      ),
    ).not.toThrow();
  });

  it("한국어 목소리가 없는 명단이면 회화는 켜지고 세션은 켜지지 않는다", () => {
    const roster = [
      {
        key: "mina",
        voice: { ai: { chirp3_hd: { en: "en-US-Chirp3-HD-A", ko: "" } } },
      },
    ];
    const read = (key: string) => (key === "tts.mode" ? "all" : values[key]);
    const base = { read, roster, resting: false };
    expect(talkTtsViewOf(base)?.on).toBe(true);
    expect(
      talkTtsViewOf({ ...base, uses: ["teacher_en", "teacher_ko"] })?.on,
    ).toBe(false);
  });
});

describe("어느 길로 여는가", () => {
  it("자료가 없으면(1~3단계 · 끔) 기기 음성이고 아무 기록도 남기지 않는다", () => {
    const { voice, notes, reloads } = open({ tts: null });
    expect(voice.kind).toBe("device");
    expect(notes).toEqual([]);
    expect(reloads).toEqual([]);
  });

  it("쉬는 중이거나 목소리가 없으면 기기 음성으로 열고, 앞서 기기 음성을 부른 문서여도 새로 불러오지 않는다", () => {
    for (const [over, why] of [
      [{ resting: true }, "resting"],
      [{ on: false }, "no_voice"],
    ] as const) {
      const { voice, notes, reloads } = open({
        tts: { ...VIEW, ...over },
        deviceCalled: true,
      });
      expect(voice.kind).toBe("device");
      expect(notes).toEqual([{ did: "open_device", why }]);
      expect(reloads).toEqual([]);
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
    }
  });

  it("앞서 기기 음성을 부른 iPad 문서이면 회화처럼 쪽을 한 번 새로 불러오고 아무것도 짓지 않는다", () => {
    const { voice, reloads } = open({ deviceCalled: true });
    expect(voice.kind).toBe("reload");
    expect(reloads).toEqual(["open"]);
  });

  it("범위 안으로 열면 그 세션의 표지를 세운다. iPad 밖에서는 세우지 않는다", () => {
    expect(open().marked).toEqual(["s-1"]);
    cleanupDevice();
    expect(open({ device: DESKTOP }).marked).toEqual([]);
  });

  it("앞 세션의 Google 소리가 남은 문서에서 기기 음성으로 열 때에는 섞지 않고 쪽을 한 번 새로 불러온다", () => {
    for (const tts of [null, { ...VIEW, resting: true }]) {
      const { voice, reloads, notes } = open({ tts, google: "s-0" });
      expect(voice.kind).toBe("reload");
      expect(reloads).toEqual(["open"]);
      expect(notes).toEqual([]);
      cleanupDevice();
    }
  });

  it("쉬는 중으로 새로 불러온 쪽이면 주소의 표지를 지운다(나중에 새로 고치면 다시 살핀다). 다른 까닭의 표지는 둔다", async () => {
    for (const [search, left] of [
      ["?voice=resting", ""],
      ["?voice=mic", "?voice=mic"],
    ] as const) {
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
      const at = new URL(`https://app.test/session/s-1${search}`);
      vi.stubGlobal("location", at);
      vi.stubGlobal("history", {
        state: null,
        replaceState: (_state: unknown, _title: string, next: string) => {
          at.href = new URL(next, at).href;
        },
      });
      const { voice } = open({ tts: { ...VIEW, resting: true } });
      expect(voice.kind).toBe("device");
      await advance(1);
      expect(at.search).toBe(left);
      cleanupDevice();
    }
  });
});

describe("선생님 소리", () => {
  it("iPad 에서 영어 줄과 한국어 줄을 모두 고른 목소리로 받아 읽고 기기 음성을 한 번도 부르지 않는다", async () => {
    const { build, endpoint, synth } = open();
    const { port } = build();
    const en = port.speak("I like apples.");
    await advance(5000);
    expect(await en).toMatchObject({ kind: "ended", heard: "played" });
    const ko = port.speak("나는 사과를 좋아해요.", { lang: "ko-KR" });
    await advance(5000);
    expect(await ko).toMatchObject({ kind: "ended", heard: "played" });
    expect(
      endpoint.bodies.map(({ use, teacher, voice }) => [use, teacher, voice]),
    ).toEqual([
      ["teacher_en", "mina", "kore"],
      ["teacher_ko", "mina", "kore"],
    ]);
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it("보내는 빠르기는 합성 끝점이 받는 값이다", async () => {
    const { build, endpoint } = open();
    const { port } = build();
    void port.speak("I like apples.");
    await advance(3000);
    void port.speak("좋아요.", { lang: "ko-KR" });
    await advance(3000);
    const inputs = {
      bandRates: Object.values(speech.rate),
      rateKo: speech.rateKo,
      slowRateFactor: 1,
      rateFactor: VIEW.settings.rateFactor,
      rateFactorKo: VIEW.settings.rateFactorKo,
    };
    expect(endpoint.bodies).toHaveLength(2);
    for (const { use, rate } of endpoint.bodies)
      expect(isAllowedTtsRate(rate, allowedTtsRates(use, inputs))).toBe(true);
  });

  it("여러 문장이면 문장마다 한 번씩만 받고 뒤 문장은 앞 문장을 읽는 동안 받아 둔다", async () => {
    const { build, endpoint } = open();
    const { port } = build();
    const reading = port.speak("I like apples. She likes pears. We eat.");
    await advance(1);
    expect(endpoint.bodies.map((b) => b.text)).toEqual(
      expect.arrayContaining(["I like apples.", "She likes pears."]),
    );
    await advance(20_000);
    expect(await reading).toMatchObject({ kind: "ended", heard: "played" });
    expect(endpoint.bodies.map((b) => b.text).sort()).toEqual([
      "I like apples.",
      "She likes pears.",
      "We eat.",
    ]);
  });

  it("소리를 받지 못한 문장은 기기 음성으로 넘기지 않고 소리 없음(글로 보임)으로 끝난다", async () => {
    const { build, synth } = open({
      endpoint: fakeEndpoint([], { after: 100, result: "error" }),
    });
    const { port } = build();
    for (const [text, lang] of [
      ["I like apples.", undefined],
      ["좋아요.", "ko-KR"],
    ] as const) {
      const reading = port.speak(text, lang ? { lang } : {});
      await advance(30_000);
      expect(await reading).toEqual({ kind: "ended", heard: "not_played" });
    }
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it("한국어 읽기를 끈 설정이면 한국어 줄은 받지도 읽지도 않는다", async () => {
    const { build, endpoint } = open({ speechOver: { readKo: false } });
    const { port } = build();
    expect(await port.speak("좋아요.", { lang: "ko-KR" })).toEqual({
      kind: "skipped",
      reason: "read_ko_off",
    });
    expect(endpoint.bodies).toEqual([]);
  });

  it("iPad 밖에서도 두 언어를 Google 소리로 읽는다", async () => {
    const { build, endpoint, synth } = open({ device: DESKTOP });
    const session = build();
    // 누름의 소리 없는 잠금 풀기 발화는 회화와 같이 남는다. 그 뒤의 읽기만 본다
    synth.speak.mockClear();
    void session.port.speak("I like apples.");
    await advance(5000);
    void session.port.speak("좋아요.", { lang: "ko-KR" });
    await advance(5000);
    expect(endpoint.bodies.map((b) => b.use)).toEqual([
      "teacher_en",
      "teacher_ko",
    ]);
    expect(synth.speak).not.toHaveBeenCalled();
    expect(session.mic).toBeUndefined();
  });
});

describe("듣기(iPad)", () => {
  it("마이크가 곧바로 열린 멀쩡한 듣기를 띠 감지로 끝내지 않는다", async () => {
    const { build } = open({ recognitions: [HEARD] });
    const session = build();
    expect(session.mic?.deaf).toBeUndefined();
    const out = await hear(session);
    expect(out).toMatchObject({
      kind: "outcome",
      outcome: { kind: "result", text: "I like apples" },
    });
  });

  describe.each(WHENS)("버림 층을 켜는 때 %s", (when) => {
    const presses = PRESSES[when];

    it("못 들은 듣기는 회화의 셈을 따른다: 셋째에 쓰던 것을 두고 쪽을 한 번 새로 불러오며 안내는 띄우지 않는다", async () => {
      const { build, reloads, onReload, onGuide } = open({
        recognitions: [SILENT],
        when,
      });
      const session = build();
      for (let i = 1; i < presses; i += 1) {
        expect(await hear(session)).toEqual({ kind: "silent" });
        expect(reloads).toEqual([]);
      }
      expect(await hear(session)).toEqual({ kind: "silent" });
      expect(reloads).toEqual(["?voice=mic"]);
      expect(onReload).toHaveBeenCalledTimes(1);
      expect(onGuide).not.toHaveBeenCalled();
      expect(marksOf(session)).toEqual([
        [1, undefined],
        [2, "recover"],
        [3, "switch"],
      ]);
    });

    it("끝내기를 기다리는 동안에는 새로 불러오지 않고, 이 활동에 남게 된 때에 불러온다", async () => {
      const { build, reloads } = open({ recognitions: [SILENT], when });
      const session = build();
      session.hold(true);
      for (let i = 0; i < presses; i += 1) await hear(session);
      expect(reloads).toEqual([]);
      session.hold(false);
      expect(reloads).toEqual(["?voice=mic"]);
    });

    it("떠난 뒤에는 새로 불러오지 않는다", async () => {
      const { build, reloads } = open({ recognitions: [SILENT], when });
      const session = build();
      session.hold(true);
      for (let i = 0; i < presses; i += 1) await hear(session);
      session.dispose();
      session.hold(false);
      expect(reloads).toEqual([]);
    });

    it("이미 새로 불러온 쪽에서 또 이어지면 '새로 열기' 안내에 닿고 다시 불러오지 않는다", async () => {
      const { build, reloads, onGuide } = open({
        recognitions: [SILENT],
        when,
        sw: "mic",
      });
      const session = build();
      const outs: string[] = [];
      for (let i = 0; i < presses; i += 1)
        outs.push((await hear(session)).kind);
      expect(outs).toEqual([...Array(presses - 1).fill("silent"), "over"]);
      expect(onGuide).toHaveBeenCalledTimes(1);
      expect(reloads).toEqual([]);
      expect(marksOf(session)).toEqual([
        [1, undefined],
        [2, "recover"],
        [3, "guide"],
      ]);
    });

    it("활동을 건너뛴 뒤의 활동은 한 번 못 들었다고 곧바로 건너뛰지 않고, 안내를 띄우지 않은 활동을 안내한 활동으로 남기지 않는다", async () => {
      const { build, onGuide } = open({
        recognitions: [SILENT],
        when,
        sw: "mic",
        overAs: () => "skip",
      });
      const session = build();
      const outs: string[] = [];
      for (let i = 0; i < presses + speech.deafSkipAfter; i += 1)
        outs.push((await hear(session)).kind);
      const till = (count: number) => [
        ...Array(count - 1).fill("silent"),
        "skip",
      ];
      expect(outs).toEqual([...till(presses), ...till(speech.deafSkipAfter)]);
      expect(onGuide).not.toHaveBeenCalled();
      const marks = marksOf(session);
      expect(marks.map(([n]) => n)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(marks.filter(([, stage]) => stage === "guide")).toEqual([]);
    });
  });
});

describe("선생님 고르기의 인사(세션 안)", () => {
  const LEO = "Hey! I'm Leo. I'm happy you're here.";
  const options = {
    rate: RATE,
    pitch: 0.9,
    voicePrefer: [],
    tts: { kind: "fixed", named: false, teacher: "leo" },
  } as const;

  it("미리 받기와 읽기가 모두 그 후보의 목소리로 나가고, 문장마다 한 번만 받는다", async () => {
    const { build, endpoint } = open({
      tts: { ...VIEW, voices: { mina: "kore", leo: "puck" } },
    });
    const session = build();
    expect(session.tts).toBeDefined();
    session.tts?.prefetch(LEO, options);
    await advance(3000);
    const early = endpoint.bodies.map((b) => b.text);
    expect(early.toSorted()).toEqual([
      "Hey!",
      "I'm Leo.",
      "I'm happy you're here.",
    ]);
    void session.port.speak(LEO, options);
    await advance(20_000);
    expect(endpoint.bodies.map((b) => b.text)).toEqual(early);
    expect(
      new Set(endpoint.bodies.map((b) => `${b.teacher}:${b.voice}`)),
    ).toEqual(new Set(["leo:puck"]));
  });

  it("기기 음성으로 연 세션에는 미리 받기가 없다", () => {
    expect(open({ tts: null }).build().tts).toBeUndefined();
  });
});

describe("결과 화면의 소리", () => {
  function result({
    device = IPAD,
    tts = VIEW,
    session = "s-1",
    deviceCalled = false,
    endpoint = fakeEndpoint(),
  }: {
    device?: typeof IPAD;
    tts?: SessionTtsView | null;
    /** 이 문서에서 Google 길로 연 세션. */
    session?: string | null;
    deviceCalled?: boolean;
    endpoint?: ReturnType<typeof fakeEndpoint>;
  } = {}) {
    installDevice({ device });
    const synth = synthCalls();
    const doc = makeDocument(endpoint, { openWake: false });
    const reload = vi.fn();
    const marked: string[] = [];
    const voice = openResultVoice(
      {
        sessionId: "s-1",
        tts,
        teacherKey: "mina",
        speech,
        discard,
        rate: RATE,
      },
      {
        begin: (input) =>
          beginTalkVoice(input, {
            flagOf: () => ({ flag: null, sw: null }),
            deviceVoiceCalled: () => deviceCalled,
            docLeaving: () => false,
            markScopeTalk: () => {},
            reload,
            dropVoiceParam: () => {},
            frameDoc: { framed: new Set(["s-1"]), ai: session !== null },
          }),
        documentFor: () => doc,
        googleSession: () => session ?? undefined,
        markGoogleSession: (id) => marked.push(id),
        deviceVoiceCalled: () => deviceCalled,
        reload,
      },
    );
    if (voice.kind === "google") {
      live.push(voice as never);
      // 세션을 연 누름이 깨운 소리 출력
      doc.wake();
    }
    return { voice, synth, endpoint, reload, marked };
  }

  it("Google 길로 끝난 세션이면 되짚기도 같은 목소리로 읽고 기기 음성을 부르지 않으며 새로 불러오지 않는다", async () => {
    const { voice, synth, endpoint, reload } = result();
    if (voice.kind !== "google") throw new Error(voice.kind);
    const ko = voice.port.speak("오늘 정말 잘했어요.", { lang: "ko-KR" });
    await advance(5000);
    expect(await ko).toMatchObject({ kind: "ended", heard: "played" });
    const en = voice.port.speak("singer");
    await advance(5000);
    expect(await en).toMatchObject({ kind: "ended", heard: "played" });
    expect(endpoint.bodies.map((b) => [b.use, b.teacher])).toEqual([
      ["teacher_ko", "mina"],
      ["teacher_en", "mina"],
    ]);
    expect(synth.speak).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("도중에 목소리가 쉬게 되어도 기기 음성으로 넘기거나 새로 불러오지 않고 글로 보인다", async () => {
    const { voice, synth, reload } = result({
      tts: { ...VIEW, resting: true },
      endpoint: fakeEndpoint([], { after: 100, result: "resting" }),
    });
    if (voice.kind !== "google") throw new Error(voice.kind);
    for (const text of ["singer", "driver"]) {
      const reading = voice.port.speak(text);
      await advance(30_000);
      expect(await reading).toEqual({ kind: "ended", heard: "not_played" });
    }
    expect(synth.speak).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("걸지 않는 수업 · 쉬는 중에 연 수업 · 이미 기기 음성을 부른 문서이면 지금 그대로 기기 음성이고 새로 불러오지 않는다", () => {
    for (const over of [
      { tts: null, session: null },
      { tts: { ...VIEW, resting: true }, session: null },
      { deviceCalled: true, session: null },
    ]) {
      const { voice, reload } = result(over);
      expect(voice.kind).toBe("device");
      expect(reload).not.toHaveBeenCalled();
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
    }
  });

  it.each([
    ["세션을 끝내고 온", "s-1"],
    ["결과를 곧바로 연", null],
  ])(
    "iPad 밖에서는 누름이 기기 음성의 잠금을 풀어 둔 문서여도 되짚기를 세션과 같은 Google 목소리로 읽는다(%s 문서)",
    async (_from, session) => {
      const { voice, synth, endpoint, reload } = result({
        device: DESKTOP,
        deviceCalled: true,
        session,
      });
      if (voice.kind !== "google") throw new Error(voice.kind);
      const en = voice.port.speak("singer");
      await advance(5000);
      expect(await en).toMatchObject({ kind: "ended", heard: "played" });
      expect(endpoint.bodies.map((b) => [b.use, b.teacher])).toEqual([
        ["teacher_en", "mina"],
      ]);
      expect(synth.speak).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    },
  );

  it("결과를 곧바로 연 쪽도 Google 길이면 그 세션의 표지를 세운다(다음 수업에서 새로 불러오지 않게)", () => {
    const { voice, marked } = result({ session: null });
    expect(voice.kind).toBe("google");
    expect(marked).toEqual(["s-1"]);
  });
});

it("기기 음성 길의 띠 감지는 그대로다(자료가 없는 iPad 세션)", () => {
  const { build } = open({ tts: null });
  expect(build().mic?.deaf).toBeDefined();
});
