// 듣기 요약의 판별 칸(fn · sn · sc · hm · os · ov · be · tv.ae)과 아이 차례의 시간 묶음(tm) — 13절 C301 보완 1. 칸의 값 · 재지 못한 칸은 비움 · 글을
// 담지 않음 · 옛 기록이 그대로 읽힘 · 앞뒤 차례가 섞이지 않음을 본다. 듣기와 화면이 그대로라는 것은 listen-record-only.test.ts 가 맡는다.
// 시각(ms)은 장면을 적은 자료이고 설계 숫자가 아니다.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLIENT_LISTEN_MS_MAX,
  CLIENT_LISTENS_MAX,
  CLIENT_ORDER_MAX,
  type ClientListen,
  type ClientListenEntry,
  ClientListenSchema,
  fitTalkRequestBody,
  TALK_REQUEST_BODY_MAX,
  TurnTimeSchema,
} from "@/core/conversation/client-listen";
import { withListenSummary } from "@/core/speaking/listen-summary";
import type { EndedBy, EndRule, ListenOutcome } from "@/core/speech/listen";
import type { RecognitionRun } from "@/core/speech/script";
import type { IosAudioState, IosVoiceNote } from "@/core/tts/ios-voice";
import { createBrowserSpeech } from "@/lib/speech/browser";
import { createListenLog, type ListenLog } from "@/lib/speech/listen-log";
import {
  type ListenStashStore,
  stashListens,
  takeStashedListens,
} from "@/lib/speech/listen-stash";
import type { SpeechTraceEntry } from "@/lib/speech/types";
import {
  cleanupDevice,
  hidePage,
  IPAD,
  installDevice,
  scopeChain,
  showPage,
  speech,
} from "./tts-device-harness";

// 브라우저 묶음에만 있는 표지 꾸러미(음성 접점이 가져온다)
vi.mock("client-only", () => ({}));

const RULE: EndRule = { endSilenceMs: 1500, capMs: 15_000, chunkMs: 15_000 };
const SAID = "I like soccer";
const ID = "00000000-0000-4000-8000-000000000001";
const NEXT_ID = "00000000-0000-4000-8000-000000000002";

const summaryWith = (listens: ClientListenEntry[]): ClientListen => ({
  br: "iPad Safari 27.0",
  r3d: false,
  listens,
  mf: 0,
});
const heardAs = (endedBy: EndedBy): ListenOutcome => ({
  kind: "result",
  text: SAID,
  pieces: [SAID],
  endedBy,
  restarts: 0,
  watchdogRestarts: 0,
});
const noSpeech: ListenOutcome = {
  kind: "error",
  code: "no-speech",
  group: "retry",
  partialText: "",
};

type Step =
  | [at: number, what: "start" | "stop"]
  | [at: number, what: "onstart" | "audiostart" | "end" | "button"]
  | [at: number, what: "result", text: string];
/** 손으로 적은 듣기 하나를 기록에 넣는다. */
function listen(
  log: ListenLog,
  no: number,
  beginAt: number,
  steps: Step[],
  doneAt: number,
  outcome: ListenOutcome,
  extra: {
    hiddenMs?: number;
    session?: number;
    overlap?: true;
  } = {},
) {
  const { hiddenMs, session, overlap = false } = extra;
  let recognizer = no * 10;
  log.record({
    at: beginAt,
    kind: "listen-begin",
    listen: no,
    rule: RULE,
    ...(hiddenMs === undefined ? {} : { hiddenMs }),
  });
  for (const [at, what, text] of steps) {
    if (what === "button") {
      log.record({ at, kind: "button", listen: no });
      continue;
    }
    if (what === "start" || what === "stop") {
      if (what === "start") recognizer += 1;
      log.record(
        { at, kind: "recognizer-call", listen: no, recognizer, call: what },
        what === "start" && session !== undefined
          ? { no: session, overlap }
          : undefined,
      );
      continue;
    }
    log.record({
      at,
      kind: "recognizer-event",
      listen: no,
      recognizer,
      event:
        what === "result"
          ? {
              type: "result",
              results: [{ transcript: text ?? "", isFinal: false }],
            }
          : { type: what === "onstart" ? "start" : what },
    } as SpeechTraceEntry);
  }
  log.record({ at: doneAt, kind: "listen-done", listen: no, outcome });
}
/** 단추로 끝난 듣기(누른 때 3000, 마지막 글 2600, 결과 3200). */
const buttonListen = (log: ListenLog, no = 1, from = 0) =>
  listen(
    log,
    no,
    from,
    [
      [from, "start"],
      [from + 30, "onstart"],
      [from + 1000, "result", "I like"],
      [from + 2600, "result", SAID],
      [from + 2900, "result", SAID],
      [from + 3000, "button"],
      [from + 3000, "stop"],
      [from + 3180, "end"],
    ],
    from + 3200,
    heardAs("button"),
  );

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "performance", "Date"],
  });
});
afterEach(cleanupDevice);
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("판별 칸", () => {
  it("몇 번째 듣기 · 인식 세션인지, 시작 알림 · 끝 알림까지의 시간을 적는다", () => {
    const log = createListenLog();
    listen(
      log,
      1,
      0,
      [
        [5, "start"],
        [45, "onstart"],
        [3000, "stop"],
        [3120, "end"],
      ],
      3120,
      noSpeech,
      { session: 4 },
    );
    const [entry] = log.take();
    expect(entry).toMatchObject({ fn: 1, sn: 4, os: 40, be: 120 });
    // 해당하지 않는 칸은 값이 아니라 칸이 없다
    for (const cell of ["sc", "hm", "ov", "tm"])
      expect(entry).not.toHaveProperty(cell);
  });

  it("알림이 오지 않았거나 멈추지 않은 듣기는 os · be 를 비운다", () => {
    const log = createListenLog();
    listen(log, 1, 0, [[0, "start"]], 9000, noSpeech);
    listen(
      log,
      2,
      10_000,
      [
        [10_000, "start"],
        [10_020, "onstart"],
        [12_000, "stop"],
      ],
      30_000,
      heardAs("stall-after-stop"),
    );
    const [first, second] = log.take();
    expect(first).not.toHaveProperty("os");
    expect(first).not.toHaveProperty("be");
    expect(second).toMatchObject({ fn: 2, os: 20 });
    expect(second).not.toHaveProperty("be");
  });

  it("앞 객체를 멈춘 뒤 새 객체로 다시 열었으면 첫 객체의 os · 마지막 객체의 be 다", () => {
    const log = createListenLog();
    listen(
      log,
      1,
      0,
      [
        [0, "start"],
        [10, "onstart"],
        [1000, "stop"],
        [1500, "end"],
        [1500, "start"],
        [1590, "onstart"],
        [3000, "stop"],
        [3070, "end"],
      ],
      3070,
      noSpeech,
    );
    expect(log.take()[0]).toMatchObject({ os: 10, be: 70, rs: 1 });
  });

  it("장면이 바뀐 뒤의 첫 듣기에만 sc 가 있다(그 수업의 첫 듣기에는 없음)", () => {
    const log = createListenLog();
    log.scene();
    buttonListen(log, 1, 0);
    buttonListen(log, 2, 5000);
    log.scene();
    log.scene();
    buttonListen(log, 3, 10_000);
    buttonListen(log, 4, 15_000);
    expect(log.take().map((e) => e.sc)).toEqual([
      undefined,
      undefined,
      true,
      undefined,
    ]);
  });

  it("차례와 시간은 서버 꼴의 상한으로 자른다", () => {
    const log = createListenLog();
    listen(log, 1, 0, [[0, "start"]], 100, noSpeech, {
      session: CLIENT_ORDER_MAX + 5,
      hiddenMs: CLIENT_LISTEN_MS_MAX * 2,
    });
    const listens = log.take();
    expect(listens[0]).toMatchObject({
      sn: CLIENT_ORDER_MAX,
      hm: CLIENT_LISTEN_MS_MAX,
    });
    expect(ClientListenSchema.safeParse(summaryWith(listens)).success).toBe(
      true,
    );
  });

  it("ae 는 센 듣기(dn)와 함께만, 목록 안 값만 옮긴다", () => {
    const aeOf = ({ ae, ...tv }: Record<string, unknown>) => {
      const log = createListenLog();
      buttonListen(log);
      log.record({
        at: 3300,
        kind: "voice-note",
        tv: tv as IosVoiceNote,
        ae: ae as IosAudioState,
      });
      return log.take()[0]?.tv;
    };
    expect(aeOf({ p: "ai", dn: 1, ae: "interrupted" })).toEqual({
      p: "ai",
      dn: 1,
      ae: "interrupted",
    });
    expect(aeOf({ p: "ai", dn: 1, ae: SAID })).toEqual({ p: "ai", dn: 1 });
    expect(aeOf({ p: "ai", ae: "running" })).toBeUndefined();
  });
});

describe("음성 접점에서 온 판별 칸(가짜 Web Speech)", () => {
  const heard: RecognitionRun = {
    events: [
      { at: 20, type: "start" },
      { at: 90, type: "audiostart" },
      {
        at: 900,
        type: "result",
        results: [{ transcript: SAID, isFinal: true }],
      },
    ],
    onStop: [{ at: 40, type: "end" }],
  };
  const open = (recognitions: RecognitionRun[]) => {
    installDevice({ device: IPAD, recognitions });
    const log = createListenLog();
    return {
      log,
      port: createBrowserSpeech({ settings: speech, onTrace: log.record }),
    };
  };

  it("화면을 옮겨 접점을 새로 만들면 fn 은 1 부터, sn 은 이어진다", async () => {
    const first = open([heard, heard]);
    for (let i = 0; i < 2; i += 1) {
      first.port.listen(RULE);
      await wait(6000);
    }
    const before = first.log.take();
    expect(before.map((e) => e.fn)).toEqual([1, 2]);
    const second = open([heard]);
    second.port.listen(RULE);
    await wait(6000);
    const [after] = second.log.take();
    expect(after?.fn).toBe(1);
    expect(after?.sn).toBe((before[1]?.sn ?? 0) + 1);
    expect(after).toMatchObject({ os: 20, be: 40 });
  });

  it("앞 객체의 end 가 오지 않은 채 새로 열면 ov 가 참이다", async () => {
    const { log, port } = open([
      { ...heard, onStop: [], onAbort: [] },
      heard,
      heard,
    ]);
    port.listen(RULE);
    await wait(25_000);
    port.listen(RULE);
    await wait(6000);
    port.listen(RULE);
    await wait(6000);
    const listens = log.take();
    expect(listens[1]).toHaveProperty("ov", true);
    expect(listens[2]).not.toHaveProperty("ov");
  });

  it("start 가 던지면 세션으로 세지 않는다", async () => {
    const { log, port } = open([
      heard,
      { events: [], startThrows: true },
      heard,
    ]);
    for (let i = 0; i < 3; i += 1) {
      port.listen(RULE);
      await wait(6000);
    }
    const [a, b, c] = log.take();
    expect(b).not.toHaveProperty("sn");
    expect(c?.sn).toBe((a?.sn ?? 0) + 1);
  });

  it("쪽이 가려져 있던 길이를 다음 듣기에 한 번만 적는다(듣는 도중에 가려진 것 포함)", async () => {
    const { log, port } = open([heard, heard, heard]);
    port.listen(RULE);
    await wait(500);
    hidePage();
    await wait(3000);
    showPage();
    await wait(200);
    hidePage();
    await wait(1000);
    showPage();
    for (let i = 0; i < 2; i += 1) {
      port.listen(RULE);
      await wait(6000);
    }
    expect(log.take().map((e) => e.hm)).toEqual([undefined, 4000, undefined]);
  });

  it("버리는 듣기가 연 세션도 sn 에 든다", async () => {
    const { log, port } = open([heard, heard, heard]);
    port.listen(RULE);
    await wait(6000);
    port.openDiscard?.({});
    await wait(1000);
    port.listen(RULE);
    await wait(6000);
    const [a, b] = log.take();
    expect([a?.fn, b?.fn]).toEqual([1, 2]);
    expect(b?.sn).toBe((a?.sn ?? 0) + 2);
  });

  it("못 들은 듣기가 끝난 때의 소리 출력 상태가 tv.ae 로 남는다", async () => {
    const chain = scopeChain({
      recognitions: [
        {
          events: [
            { at: 20, type: "start" },
            { at: 60, type: "audiostart" },
          ],
          onStop: [{ at: 30, type: "end" }],
        },
      ],
    });
    chain.gate.unlockFromGesture();
    await wait(200);
    const handle = chain.gate.listen(RULE);
    await wait(3500);
    handle.press();
    await wait(500);
    const log = createListenLog();
    for (const e of chain.trace) log.record(e);
    expect(log.take()[0]?.tv).toMatchObject({ dn: 1, ae: "running" });
  });
});

describe("아이 차례의 시간 묶음(tm)", () => {
  /** 차례 하나를 잰 뒤 다음 듣기에 실린 묶음. */
  function timed(run: (log: ListenLog) => void) {
    const log = createListenLog();
    run(log);
    buttonListen(log, 99, 100_000);
    return log.take().at(-1)?.tm;
  }

  it("단추로 끝낸 차례: 기준은 누른 때이고 구간마다 그 뒤의 ms 다", () => {
    const tm = timed((log) => {
      buttonListen(log);
      log.take();
      log.turnSent({
        id: ID,
        confirmFrom: 3210,
        confirmTo: 6210,
        confirmEnd: "timer",
      });
      log.turnAt("s", 6230);
      log.turnAt("r", 7500);
      log.turnAt("g", 7560);
      log.turnAt("a", 8000);
    });
    expect(tm).toEqual({
      v: 1,
      id: ID,
      by: "button",
      // 마지막으로 글이 바뀐 때는 2600 이다(2900 의 같은 글은 바뀐 것이 아님)
      lr: 400,
      e: 200,
      c0: 210,
      c1: 3210,
      ch: "timer",
      s: 3230,
      r: 4500,
      g: 4560,
      a: 5000,
    });
    expect(TurnTimeSchema.safeParse(tm).success).toBe(true);
  });

  it("자동으로 멈춘 차례: 기준은 마지막 객체를 멈춘 때이고, 말끝 대기는 lr 에 드러난다", () => {
    for (const by of ["silence", "cap", "stall-after-stop"] as const) {
      const tm = timed((log) => {
        listen(
          log,
          1,
          0,
          [
            [0, "start"],
            [900, "result", "I like"],
            [1000, "stop"],
            [1100, "end"],
            [1100, "start"],
            [2000, "result", SAID],
            [3500, "stop"],
            [3560, "result", `${SAID}.`],
            [3600, "end"],
          ],
          3600,
          heardAs(by),
        );
        log.take();
        log.turnSent({ id: ID, confirmEnd: "skip" });
      });
      // 멈춘 뒤에 온 마지막 글(3560)은 말이 바뀐 때로 치지 않는다
      expect(tm).toEqual({ v: 1, id: ID, by, lr: 1500, e: 100, ch: "skip" });
    }
  });

  it("브라우저가 끝낸 차례는 끝난 때가 기준이고, 글이 온 적이 없으면 lr 을 비운다", () => {
    const tm = timed((log) => {
      listen(log, 1, 0, [[0, "start"]], 2500, heardAs("browser"));
      log.take();
      log.turnSent({ id: ID });
      log.turnAt("r", 4000);
    });
    expect(tm).toEqual({ v: 1, id: ID, by: "browser", e: 0, r: 1500 });
  });

  it("'잘 모르겠어요'는 누른 때가 기준이고 듣기 쪽 칸이 없다", () => {
    const tm = timed((log) => {
      buttonListen(log);
      log.take();
      log.turnSent({ id: ID, dontKnowAt: 9000 });
      log.turnAt("s", 9010);
      log.turnAt("r", 10_000);
    });
    expect(tm).toEqual({ v: 1, id: ID, by: "dont_know", s: 10, r: 1000 });
  });

  it("아이가 누르거나 쪽이 가려지거나 다음 듣기가 열리면 그 뒤의 글 · 소리를 적지 않는다", () => {
    const closers: ((log: ListenLog) => void)[] = [
      (log) => log.turnClose(),
      (log) => log.record({ at: 5000, kind: "page-hidden" }),
      (log) =>
        log.record({ at: 5000, kind: "listen-begin", listen: 2, rule: RULE }),
    ];
    for (const close of closers) {
      const tm = timed((log) => {
        buttonListen(log);
        log.take();
        log.turnSent({ id: ID });
        log.turnAt("s", 3300);
        log.turnAt("r", 4000);
        close(log);
        log.turnAt("g", 5100);
        log.turnAt("a", 5200);
      });
      expect(tm).toMatchObject({ s: 300, r: 1000 });
      expect(tm).not.toHaveProperty("g");
      expect(tm).not.toHaveProperty("a");
    }
  });

  it("첫 줄을 받기 전의 글 · 소리는 앞 차례의 것이라 적지 않고, 처음 것만 남긴다", () => {
    const tm = timed((log) => {
      buttonListen(log);
      log.take();
      log.turnSent({ id: ID });
      log.turnAt("a", 3100);
      log.turnAt("g", 3150);
      log.turnAt("s", 3300);
      log.turnAt("r", 4000);
      log.turnAt("r", 4100);
      log.turnAt("a", 4200);
      log.turnAt("a", 9000);
    });
    expect(tm).toMatchObject({ s: 300, r: 1000, a: 1200 });
    expect(tm).not.toHaveProperty("g");
  });

  it("첫 줄 전에 끊겨 다시 보냈으면 마지막 부름을 적고, 첫 줄 뒤면 묶음을 버린다", () => {
    expect(
      timed((log) => {
        buttonListen(log);
        log.take();
        log.turnSent({ id: ID });
        log.turnAt("s", 3300);
        log.turnAt("s", 5300);
        log.turnAt("r", 6000);
      }),
    ).toMatchObject({ s: 2300, r: 3000 });
    expect(
      timed((log) => {
        buttonListen(log);
        log.take();
        log.turnSent({ id: ID });
        log.turnAt("s", 3300);
        log.turnAt("r", 4000);
        log.turnAt("s", 6000);
        log.turnAt("r", 7000);
      }),
    ).toBeUndefined();
  });

  it("쉬었다 다시 보낸 차례는 버린다", () => {
    expect(
      timed((log) => {
        buttonListen(log);
        log.take();
        log.turnSent({ id: ID });
        log.turnAt("s", 3300);
        log.turnDrop(ID);
        log.turnAt("r", 900_000);
      }),
    ).toBeUndefined();
  });

  it("다음 기록의 마지막 듣기에 한 번만 실리고, 듣기가 없던 기록이면 그다음까지 들고 있는다", () => {
    const log = createListenLog();
    buttonListen(log, 1, 0);
    expect(log.take()[0]).not.toHaveProperty("tm");
    log.turnSent({ id: ID });
    log.turnAt("r", 5000);
    // '잘 모르겠어요'만 누른 다음 차례 — 실을 듣기가 없다
    expect(log.take()).toEqual([]);
    log.turnSent({ id: NEXT_ID, dontKnowAt: 20_000 });
    log.turnAt("r", 21_000);
    buttonListen(log, 2, 30_000);
    buttonListen(log, 3, 40_000);
    buttonListen(log, 4, 50_000);
    const listens = log.take();
    expect(listens.map((e) => e.tm?.id)).toEqual([undefined, ID, NEXT_ID]);
    expect(listens[1]?.tm).toMatchObject({ by: "button", r: 2000 });
    expect(listens[2]?.tm).toMatchObject({ by: "dont_know", r: 1000 });
    buttonListen(log, 5, 60_000);
    expect(log.take()[0]).not.toHaveProperty("tm");
  });

  it("끝난 듣기가 없으면 재지 않는다", () => {
    const log = createListenLog();
    log.turnSent({ id: ID });
    log.turnAt("r", 100);
    buttonListen(log, 1, 1000);
    expect(log.take()[0]).not.toHaveProperty("tm");
  });
});

describe("기록의 꼴", () => {
  /** 모든 칸을 채운 새 듣기 하나. */
  const full = (): ClientListenEntry => {
    const log = createListenLog();
    buttonListen(log, 1, 0);
    log.take();
    log.turnSent({
      id: ID,
      confirmFrom: 3210,
      confirmTo: 6210,
      confirmEnd: "timer",
    });
    log.turnAt("s", 6230);
    log.turnAt("r", 7500);
    log.turnAt("g", 7560);
    log.turnAt("a", 8000);
    log.scene();
    listen(
      log,
      2,
      20_000,
      [
        [20_000, "start"],
        [20_030, "onstart"],
        [20_060, "audiostart"],
        [22_600, "result", SAID],
        [23_000, "button"],
        [23_000, "stop"],
        [23_180, "end"],
      ],
      23_200,
      heardAs("button"),
      { session: 41, overlap: true, hiddenMs: 4500 },
    );
    log.record({
      at: 23_201,
      kind: "voice-note",
      tv: { p: "ai", dn: 1, dr: "recover" },
      ae: "running",
    });
    return log.take()[0] as ClientListenEntry;
  };

  it("새 칸이 모두 든 요약이 서버 꼴을 지나고, 인식 글이 들지 않는다", () => {
    const entry = full();
    for (const cell of ["fn", "sn", "sc", "hm", "os", "ov", "be", "tm"])
      expect(entry).toHaveProperty(cell);
    const parsed = ClientListenSchema.parse(summaryWith([entry]));
    expect(parsed.listens[0]).toEqual(entry);
    expect(JSON.stringify(parsed)).not.toMatch(/like|soccer/i);
  });

  it("이 칸이 없던 옛 기록도 그대로 읽힌다", () => {
    const old: ClientListenEntry = {
      o: "result",
      by: "button",
      d: 3200,
      snd: true,
      hid: false,
      tv: { p: "ai", dn: 1 },
    };
    expect(ClientListenSchema.parse(summaryWith([old])).listens).toEqual([old]);
  });

  it("목록 밖 값과 글이 섞인 칸은 받지 않는다", () => {
    const entry = full();
    for (const bad of [
      { ...entry, sc: false },
      { ...entry, fn: 0 },
      { ...entry, tm: { ...entry.tm, text: SAID } },
      { ...entry, tm: { ...entry.tm, id: SAID } },
      { ...entry, tm: { ...entry.tm, ch: SAID } },
      { ...entry, tm: { ...entry.tm, v: 2 } },
    ])
      expect(
        ClientListenSchema.safeParse(
          summaryWith([bad as unknown as ClientListenEntry]),
        ).success,
      ).toBe(false);
  });

  it("새로 열기 직전에 두는 저장소가 판별 칸을 옮긴다(tm 은 두지 않음)", () => {
    const items = new Map<string, string>();
    const store: ListenStashStore = {
      getItem: (k) => items.get(k) ?? null,
      setItem: (k, v) => {
        items.set(k, v);
      },
      removeItem: (k) => {
        items.delete(k);
      },
    };
    const now = Date.parse("2026-12-24T13:00:00.000Z");
    const entry = full();
    stashListens("s-1", [entry], { store, now });
    const [out] = takeStashedListens("s-1", { store, now });
    const { fn, sn, sc, hm, os, ov, be } = entry;
    expect(out).toMatchObject({ fn, sn, sc, hm, os, ov, be, tv: entry.tv });
    expect(out).not.toHaveProperty("tm");
  });

  it("말하기 시도의 글자 상한을 넘으면 오래된 듣기부터 빠지고 시도는 그대로다", () => {
    const input = { v: 1, kind: "own-repeat", heard: [SAID] };
    const out = withListenSummary(
      input,
      summaryWith(Array.from({ length: CLIENT_LISTENS_MAX }, () => full())),
    );
    expect(out).toMatchObject(input);
    expect(out.clientListen?.listens.length).toBeGreaterThan(0);
  });
});

describe("회화 요청 본문의 상한", () => {
  const body = (n: number, text = SAID) => ({
    clientAttemptId: ID,
    input: { mode: "speech", text },
    clientListen: summaryWith(
      Array.from({ length: n }, (_, i) => ({
        o: "error:no-speech",
        d: i,
        snd: false,
        hid: false,
        fn: i + 1,
        sn: 100 + i,
        os: 1234,
        be: 1234,
      })),
    ),
  });
  const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));

  it("상한은 서버의 두 입구와 같다", () => {
    for (const route of ["turn", "ko-help"])
      expect(
        readFileSync(`src/app/api/talk/${route}/route.ts`, "utf8"),
      ).toContain(`const BODY_MAX_CHARS = ${TALK_REQUEST_BODY_MAX};`);
  });

  it("넘지 않으면 그대로이고, 넘으면 오래된 듣기만 빼서 맞춘다(아이 말은 그대로)", () => {
    const small = body(3);
    expect(fitTalkRequestBody(small)).toBe(small);
    const korean = "가".repeat(500);
    const big = body(CLIENT_LISTENS_MAX * 3, korean);
    expect(bytes(big).length).toBeGreaterThan(TALK_REQUEST_BODY_MAX);
    const out = fitTalkRequestBody(big);
    expect(bytes(out).length).toBeLessThanOrEqual(TALK_REQUEST_BODY_MAX);
    expect(out.input.text).toBe(korean);
    expect(out.clientListen.listens.at(-1)).toEqual(
      big.clientListen.listens.at(-1),
    );
    expect(out.clientListen.listens.length).toBeGreaterThan(0);
  });

  it("듣기를 다 빼도 넘으면 아이 말을 건드리지 않고 그대로 둔다", () => {
    const long = body(2, "a".repeat(TALK_REQUEST_BODY_MAX));
    const out = fitTalkRequestBody(long);
    expect(out.clientListen.listens).toEqual([]);
    expect(out.input).toEqual(long.input);
  });
});
