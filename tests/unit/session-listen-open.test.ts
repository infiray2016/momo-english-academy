// 말하기 · 쓰기의 듣기 표시와 단추 끝(13절 C378): 4단계부터는 마이크가 정말 열린 뒤에 '듣고 있어요', 그 전에는 '준비 중이에요'이고, 단추로 끝낸 듣기를
// 다시 열지 않는다. 1 ~ 3단계는 부르는 일 · 표시 · 결과가 지금 그대로다. 실제 음성 접점에 가짜 Web Speech 를 물려 본다.
// 시각(ms)은 장면을 적은 자료이고 설계 숫자는 시험용 설정에서 읽는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSessionSpeech,
  sessionListen,
} from "@/components/session/session-speech";
import type { ClientListenEntry } from "@/core/conversation/client-listen";
import {
  endRuleFor,
  listenFixFrom,
  type SpeechSettings,
} from "@/core/speech/listen";
import type { RecognitionRun } from "@/core/speech/script";
import { createBrowserSpeech } from "@/lib/speech/browser";
import type { ListenHandle } from "@/lib/speech/types";
import { testSettingValues } from "../fixtures/settings";
import {
  cleanupDevice,
  DESKTOP,
  discard,
  fakeSpeech,
  IPAD,
  installDevice,
  speech as plain,
} from "./tts-device-harness";

// 브라우저 묶음에만 있는 표지 꾸러미(음성 접점이 가져온다)
vi.mock("client-only", () => ({}));

const values = testSettingValues();
const speech: SpeechSettings = {
  ...plain,
  ...listenFixFrom((key) => values[key]),
};
const PAGE = { tag: "0a1b2c3d", wall: (at: number) => Math.round(at) };
const OPEN_MS = 1400;
const SAID = "I like soccer";

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const hears: RecognitionRun = {
  events: [
    { at: 20, type: "start" },
    { at: OPEN_MS, type: "audiostart" },
    { at: OPEN_MS + 700, type: "speechstart" },
    {
      at: OPEN_MS + 900,
      type: "result",
      results: [{ transcript: SAID, isFinal: true }],
    },
  ],
  onStop: [{ at: 40, type: "end" }],
};
/** 시작 신호도 끝 신호도 내지 않는 인식. */
const hang: RecognitionRun = { events: [], hang: true };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});
afterEach(() => cleanupDevice());

function open(
  recognitions: RecognitionRun[],
  {
    level,
    device = IPAD,
    settings = speech,
    discardWhen = "after_silence",
  }: {
    level: number;
    device?: typeof IPAD;
    settings?: SpeechSettings;
    discardWhen?: "after_silence" | "always";
  },
) {
  installDevice({ device, recognitions });
  const unheard: ClientListenEntry[] = [];
  const session = createSessionSpeech({
    create: (onTrace) => createBrowserSpeech({ settings, onTrace }),
    speech: settings,
    discard,
    discardWhen,
    spoken: true,
    overAs: () => "guide",
    onGuide: () => {},
    listenPage: PAGE,
    onUnheard: (e) => unheard.push(e),
    page: { silent: false },
    visibility: { hidden: () => false, subscribe: () => () => {} },
  });
  const from = performance.now();
  const seen: [string, number][] = [];
  const see = (what: string) => () =>
    void seen.push([what, Math.round(performance.now() - from)]);
  let handle: ListenHandle | undefined;
  const end = sessionListen({
    speech: session.port,
    mic: session.mic,
    rule: endRuleFor(
      { area: "speaking", level, answer: "one-sentence" },
      settings,
    ),
    cue: SAID,
    on: {
      handle: (next) => {
        handle = next;
      },
      preparing: see("preparing"),
      opened: see("opened"),
      sound: see("sound"),
    },
  });
  let ended: { end: Awaited<typeof end>; at: number } | undefined;
  void end.then((out) => {
    ended = { end: out, at: Math.round(performance.now() - from) };
  });
  return {
    session,
    seen,
    unheard,
    press: () => handle?.press(),
    ended: () => ended,
    starts: () => fakeSpeech().calls.filter((c) => c.method === "start").length,
  };
}

describe("마이크가 정말 열린 뒤에 '듣고 있어요'(4단계부터)", () => {
  for (const [name, device] of [
    ["iPad", IPAD],
    ["다른 기기", DESKTOP],
  ] as const) {
    it(`${name}: 누른 즉시 '준비 중이에요'이고 audiostart 에 '듣고 있어요'로 한 번 바뀐다`, async () => {
      const o = open([hears], { level: 4, device });
      await wait(OPEN_MS - 1);
      expect(o.seen).toEqual([["preparing", 0]]);
      await wait(6000);
      expect(o.seen).toEqual([
        ["preparing", 0],
        ["opened", OPEN_MS],
        ["sound", OPEN_MS + 700],
      ]);
      expect(o.ended()?.end).toMatchObject({
        kind: "outcome",
        outcome: { kind: "result", text: SAID },
      });
    });

    it(`${name}: 3단계와 설정이 없는 때는 지금처럼 누른 즉시 '듣고 있어요'이고 '준비 중이에요'가 없다`, async () => {
      for (const scene of [
        { level: 3, device },
        { level: 4, device, settings: plain },
      ]) {
        const o = open([hears], scene);
        await wait(8000);
        expect(o.seen).toEqual([
          ["opened", 0],
          ["sound", OPEN_MS + 700],
        ]);
        cleanupDevice();
        vi.useFakeTimers({
          toFake: ["setTimeout", "clearTimeout", "performance"],
        });
      }
    });
  }

  it("audiostart 를 알리지 않는 기기에서는 소리나 인식 글이 온 때 바뀐다", async () => {
    const only = (type: "speechstart" | "result"): RecognitionRun => ({
      ...hears,
      events: hears.events.filter((e) => e.type === type),
    });
    for (const [type, at] of [
      ["speechstart", OPEN_MS + 700],
      ["result", OPEN_MS + 900],
    ] as const) {
      const o = open([only(type)], { level: 4, device: DESKTOP });
      await wait(8000);
      // 가짜 시계의 1ms 반올림은 보지 않는다
      expect(o.seen[1]?.[0]).toBe("opened");
      expect(Math.abs((o.seen[1]?.[1] ?? 0) - at)).toBeLessThanOrEqual(1);
      expect(o.seen.filter(([what]) => what === "opened")).toHaveLength(1);
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
    }
  });

  it("열렸다는 알림이 끝내 오지 않으면 회화와 같은 상한(tts.ios_open_wait_ms)에 바뀌고, 그 뒤 온 알림으로 또 바뀌지 않는다", async () => {
    const waitMs = values["tts.ios_open_wait_ms"] as number;
    const late: RecognitionRun = {
      events: [{ at: waitMs + 500, type: "audiostart" }],
      onStop: [{ at: 40, type: "end" }],
    };
    for (const device of [IPAD, DESKTOP]) {
      const o = open([late], { level: 4, device });
      await wait(waitMs - 1);
      expect(o.seen).toEqual([["preparing", 0]]);
      await wait(1000);
      expect(o.seen).toEqual([
        ["preparing", 0],
        ["opened", waitMs],
      ]);
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
    }
  });

  it("버리는 듣기 층이 있으면 상한을 누른 때가 아니라 층이 진짜 듣기를 연 때부터 잰다", async () => {
    const waitMs = values["tts.ios_open_wait_ms"] as number;
    const silent: RecognitionRun = {
      events: [],
      onStop: [{ at: 40, type: "end" }],
    };
    const o = open([silent, silent, silent], {
      level: 4,
      discardWhen: "always",
    });
    await wait(12_000);
    const opened = o.seen.filter(([what]) => what === "opened");
    expect(opened).toHaveLength(1);
    // 이 장면의 층은 누른 뒤 간격을 두고 진짜를 연다
    const real = fakeSpeech().calls.find((c) => c.method === "start");
    if (!real) throw new Error("인식을 열지 않았다");
    expect(real.at).toBeGreaterThan(100);
    expect(
      Math.abs((opened[0]?.[1] ?? 0) - (real.at + waitMs)),
    ).toBeLessThanOrEqual(1);
  });

  it("상한 전에 끝난 듣기는 끝난 뒤에 '듣고 있어요'로 바뀌지 않는다", async () => {
    for (const device of [IPAD, DESKTOP]) {
      const o = open([{ events: [], onStop: [{ at: 40, type: "end" }] }], {
        level: 4,
        device,
      });
      await wait(500);
      o.press();
      await wait(100);
      expect(o.ended()).toBeDefined();
      await wait(10_000);
      expect(o.seen).toEqual([["preparing", 0]]);
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance"],
      });
    }
  });
});

describe("단추로 끝낸 듣기", () => {
  it("4단계: 답하지 않는 인식을 다시 열지 않고 3초 안에 끝나며, 아이의 실패로 돌려주지 않고 못 들은 듣기로 남는다", async () => {
    const o = open([hang], { level: 4 });
    await wait(4000);
    o.press();
    await wait(speech.watchdogExtraMs + 10);
    // 가짜 시계의 1ms 반올림은 보지 않는다
    const { end, at } = o.ended() ?? { end: undefined, at: 0 };
    expect(end).toEqual({ kind: "silent" });
    expect(Math.abs(at - (4000 + speech.watchdogExtraMs))).toBeLessThanOrEqual(
      1,
    );
    expect(o.starts()).toBe(1);
    await wait(60_000);
    expect(o.starts()).toBe(1);
    expect(o.unheard).toMatchObject([
      {
        o: "no-result",
        by: "button",
        dt: PAGE.tag,
        tv: { p: "device", dn: 1 },
      },
    ]);
  });

  it("4단계: 감지를 켜지 않은 기기에서는 지금의 '결과 없음'으로 돌려주어 셈이 끝없이 비지 않는다", async () => {
    const o = open([hang], { level: 4, device: DESKTOP });
    await wait(4000);
    o.press();
    await wait(speech.watchdogExtraMs + 10);
    expect(o.ended()?.end).toMatchObject({
      kind: "outcome",
      outcome: { kind: "no-result" },
    });
    expect(o.starts()).toBe(1);
  });

  it("3단계: 지금처럼 감시 타이머가 한 번 다시 연다", async () => {
    const o = open([hang, hang], { level: 3 });
    await wait(4000);
    o.press();
    await wait(speech.watchdogExtraMs + 10);
    expect(o.ended()).toBeUndefined();
    await wait(60_000);
    expect(o.starts()).toBe(2);
    expect(o.ended()?.end).toMatchObject({ outcome: { kind: "stalled" } });
  });
});

describe("수업을 떠남", () => {
  it("듣는 도중 화면을 닫으면 끊긴 듣기가 곧바로 넘어가고, 앞서 넘긴 것은 되풀이하지 않는다", async () => {
    const o = open([hears], { level: 2 });
    await wait(1000);
    o.session.dispose();
    expect(o.unheard.map((e) => [e.o, e.dt])).toEqual([
      ["interrupted:leave", PAGE.tag],
    ]);
    await wait(1000);
    expect(o.unheard).toHaveLength(1);
  });
});
