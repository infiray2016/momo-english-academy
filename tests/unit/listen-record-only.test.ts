// 듣기 기록의 새 칸(13절 C301 보완 1 — fn · sn · sc · hm · os · ov · be · tv.ae · tm)이 기록만 더한다는 증명. 칸을 넣기 전 코드로 떠 둔 기준값
// (tests/fixtures/listen-record-only.txt)과 같은 대본을 견준다: 인식 객체를 부른 차례와 때 · 화면이 받는 알림의 차례와 때 · 듣기 결과 · 읽어 준 글 ·
// 옛 기록 칸이 한 글자도 다르지 않아야 한다. 기준값을 새로 뜨면 이 증명이 사라지므로, 듣기의 동작을 일부러 바꾼 때에만 다시 뜬다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionSpeech } from "@/components/session/session-speech";
import type { ClientListenEntry } from "@/core/conversation/client-listen";
import type { EndRule } from "@/core/speech/listen";
import type { RecognitionRun } from "@/core/speech/script";
import { createBrowserSpeech } from "@/lib/speech/browser";
import { createListenLog } from "@/lib/speech/listen-log";
import type { ListenCallbacks, SpeechPort } from "@/lib/speech/types";
import { iosVoicePort } from "@/lib/tts/ios-voice";
import {
  cleanupDevice,
  DESKTOP,
  discard,
  fakeSpeech,
  hidePage,
  IPAD,
  installDevice,
  plainIpadChain,
  portSettings,
  scopeChain,
  showPage,
  speech,
} from "./tts-device-harness";

const RULE: EndRule = { endSilenceMs: 1500, capMs: 15_000, chunkMs: 15_000 };
const SAID = "I like soccer";

// 브라우저 묶음에만 있는 표지 꾸러미(음성 접점이 가져온다)
vi.mock("client-only", () => ({}));

/** 새 칸을 뺀 요약(옛 칸만). */
const NEW_CELLS = ["fn", "sn", "sc", "hm", "os", "ov", "be", "tm"];
function oldCells(entry: ClientListenEntry) {
  const { tv, ...rest } = entry;
  const kept = Object.fromEntries(
    Object.entries(rest).filter(([key]) => !NEW_CELLS.includes(key)),
  );
  if (tv === undefined) return kept;
  return {
    ...kept,
    tv: Object.fromEntries(Object.entries(tv).filter(([key]) => key !== "ae")),
  };
}

const heardRun = (gapEnd = 40): RecognitionRun => ({
  events: [
    { at: 20, type: "start" },
    { at: 90, type: "audiostart" },
    { at: 600, type: "speechstart" },
    {
      at: 900,
      type: "result",
      results: [{ transcript: "I like", isFinal: false }],
    },
    {
      at: 1400,
      type: "result",
      results: [{ transcript: SAID, isFinal: true }],
    },
  ],
  onStop: [{ at: gapEnd, type: "end" }],
});
const silentRun: RecognitionRun = {
  events: [
    { at: 20, type: "start" },
    { at: 60, type: "audiostart" },
  ],
  onStop: [{ at: 30, type: "end" }],
};
/** iPad WebKit 의 말소리 없음(aborted · 'No speech detected'). */
const noSpeechRun: RecognitionRun = {
  events: [
    { at: 5, type: "start" },
    { at: 10, type: "audiostart" },
  ],
  onStop: [
    { at: 5, type: "error", error: "aborted", message: "No speech detected" },
    { at: 12, type: "end" },
  ],
};
const endlessStopRun: RecognitionRun = { ...heardRun(), onStop: [] };
const hangRun: RecognitionRun = { events: [], hang: true };
const throwRun: RecognitionRun = { events: [], startThrows: true };

/** 화면이 듣기에서 받는 것(알림 · 결과)을 때와 함께 적는다. */
function watcher() {
  const seen: unknown[] = [];
  const at = () => Math.round(performance.now());
  return {
    seen,
    listen(port: Pick<SpeechPort, "listen">, rule = RULE) {
      const n = seen.push(["듣기", at()]);
      const on: ListenCallbacks = {
        text: (text) => seen.push([n, "text", at(), text]),
        sound: () => seen.push([n, "sound", at()]),
        started: () => seen.push([n, "started", at()]),
        audio: () => seen.push([n, "audio", at()]),
      };
      const handle = port.listen(rule, on);
      void handle.outcome.then((out) => seen.push([n, "끝", at(), out]));
      return handle;
    },
    speak(port: Pick<SpeechPort, "speak">, text: string) {
      const n = seen.push(["읽기", at(), text]);
      void port.speak(text).then((out) => seen.push([n, "끝", at(), out]));
    },
  };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** 수업 하나의 음성 접점(회화 틀 · 감싸개 없음). */
function plain(device: typeof IPAD, recognitions: RecognitionRun[]) {
  installDevice({
    device,
    recognitions,
    utterances: [{ startAfter: 30, endAfter: 700 }],
  });
  const log = createListenLog();
  const port = createBrowserSpeech({ settings: speech, onTrace: log.record });
  return { log, port };
}

const SCENES: Record<
  string,
  () => Promise<{ seen: unknown[]; listens: ClientListenEntry[] }>
> = {
  "들음 · 조용함으로 끝 · 읽은 뒤 다시 들음(데스크톱)": async () => {
    const { log, port } = plain(DESKTOP, [heardRun(), heardRun(300)]);
    const w = watcher();
    w.listen(port);
    await wait(4000);
    w.speak(port, "Good job.");
    await wait(2000);
    w.listen(port);
    await wait(4000);
    return { seen: w.seen, listens: log.take() };
  },
  "단추로 끝 · 무음 · 상한(iPad)": async () => {
    const { log, port } = plain(IPAD, [heardRun(), noSpeechRun, silentRun]);
    const w = watcher();
    const first = w.listen(port);
    await wait(1600);
    first.press();
    await wait(1000);
    const second = w.listen(port);
    await wait(2500);
    second.press();
    await wait(1000);
    w.listen(port);
    await wait(16_000);
    return { seen: w.seen, listens: log.take() };
  },
  "끝이 오지 않음 · 멈춤 · 시작 실패": async () => {
    const { log, port } = plain(IPAD, [
      endlessStopRun,
      hangRun,
      hangRun,
      throwRun,
    ]);
    const w = watcher();
    w.listen(port);
    await wait(25_000);
    w.listen(port);
    await wait(45_000);
    w.listen(port);
    await wait(1000);
    return { seen: w.seen, listens: log.take() };
  },
  "듣는 중 쪽이 숨고 돌아와 다시 들음 · 듣는 중 읽기": async () => {
    const { log, port } = plain(IPAD, [heardRun(), heardRun(), heardRun()]);
    const w = watcher();
    w.listen(port);
    await wait(500);
    hidePage();
    await wait(3000);
    showPage();
    await wait(700);
    w.listen(port);
    await wait(700);
    w.speak(port, "Listen.");
    await wait(1500);
    w.listen(port);
    await wait(4000);
    return { seen: w.seen, listens: log.take() };
  },
  "버리는 듣기 층(iPad)": async () => {
    const chain = plainIpadChain({
      recognitions: [silentRun, heardRun(), silentRun, heardRun()],
      utterances: [{ startAfter: 30, endAfter: 700 }],
    });
    const w = watcher();
    w.speak(chain.layer.port, "Hello.");
    await wait(1500);
    chain.layer.soundEnd();
    await wait(300);
    w.listen(chain.layer.port);
    await wait(6000);
    w.listen(chain.layer.port);
    await wait(6000);
    const log = createListenLog();
    for (const entry of chain.trace) log.record(entry);
    return { seen: w.seen, listens: log.take() };
  },
  "범위 안 iPad 의 못 들은 듣기 둘": async () => {
    const chain = scopeChain({
      recognitions: [silentRun, noSpeechRun, silentRun, noSpeechRun, silentRun],
    });
    const w = watcher();
    chain.gate.unlockFromGesture();
    await wait(200);
    for (let i = 0; i < 2; i += 1) {
      const handle = w.listen(chain.gate);
      await wait(3500);
      handle.press();
      await wait(2500);
    }
    const log = createListenLog();
    for (const entry of chain.trace) log.record(entry);
    return { seen: w.seen, listens: log.take() };
  },
  "바뀐 수업의 못 들은 듣기 셋": async () => {
    installDevice({ device: IPAD, recognitions: [noSpeechRun] });
    const log = createListenLog();
    const browser = createBrowserSpeech({
      settings: speech,
      onTrace: log.record,
    });
    const w = watcher();
    const port = iosVoicePort(browser, {
      path: "device",
      switcher: {
        state: () => ({ why: null, closing: false }),
        subscribe: () => () => {},
      } as unknown as Parameters<typeof iosVoicePort>[1]["switcher"],
      settings: portSettings,
      onTrace: log.record,
      onStuck: () => w.seen.push(["안내"]),
    });
    for (let i = 0; i < 3; i += 1) {
      const handle = w.listen(port);
      await wait(3500);
      handle.press();
      await wait(1000);
    }
    return { seen: w.seen, listens: log.take() };
  },
  "말하기 · 쓰기 세션의 사슬": async () => {
    installDevice({
      device: IPAD,
      recognitions: [heardRun(), noSpeechRun, heardRun()],
      utterances: [{ startAfter: 30, endAfter: 700 }],
    });
    const w = watcher();
    const session = createSessionSpeech({
      create: (onTrace) => createBrowserSpeech({ settings: speech, onTrace }),
      speech,
      discard,
      discardWhen: "after_silence",
      spoken: false,
      overAs: () => "guide",
      onGuide: () => w.seen.push(["안내"]),
    });
    session.enter(true);
    for (let i = 0; i < 3; i += 1) {
      const handle = w.listen(session.port);
      await wait(3500);
      handle.press();
      await wait(1500);
    }
    session.leave();
    return { seen: w.seen, listens: session.takeListens() };
  },
};

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "performance", "Date"],
  });
});
afterEach(cleanupDevice);

describe("새 칸은 기록만 더한다(C301 보완 1)", () => {
  it("같은 대본에서 인식 객체를 부른 차례와 때 · 화면 알림 · 듣기 결과 · 옛 기록 칸이 칸을 넣기 전과 같다", async () => {
    const out: string[] = [];
    for (const [name, run] of Object.entries(SCENES)) {
      const { seen, listens } = await run();
      const { calls, spoken, spokenAt } = fakeSpeech();
      const start = calls[0]?.at ?? 0;
      out.push(`# ${name}`);
      for (const line of [
        ...calls.map((c) => ["부름", Math.round(c.at - start), c.id, c.method]),
        ...spoken.map((text, i) => [
          "소리",
          Math.round((spokenAt[i] ?? 0) - start),
          text,
        ]),
        ...seen,
        ...listens.map((l) => ["기록", oldCells(l)]),
      ])
        out.push(JSON.stringify(line));
      cleanupDevice();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "performance", "Date"],
      });
    }
    await expect(`${out.join("\n")}\n`).toMatchFileSnapshot(
      "../fixtures/listen-record-only.txt",
    );
  });
});
