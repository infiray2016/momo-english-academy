// 못 들은 듣기를 그 자리에서 서버로 보내는 길(13절 C378): 인식 글 없이 끝난 듣기만, 새로 고침 · '홈' · 되살림에서도 빠짐없이, 어느 문서의 언제 것인지 알 수
// 있게 보낸다. 다음 기록에 실리는 몫은 그대로이고 아이가 말한 글은 어디에도 없다. 시각(ms)은 장면을 적은 자료이고 설계 숫자가 아니다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ClientListenEntry,
  ClientListenEntrySchema,
  ClientListenSchema,
  LISTEN_PAGE_TAG_PATTERN,
} from "@/core/conversation/client-listen";
import type { EndRule } from "@/core/speech/listen";
import type { RecognitionRun } from "@/core/speech/script";
import {
  type UnheardNote,
  UnheardNoteSchema,
  VoiceNoteSchema,
} from "@/core/tts/voice-note";
import { createBrowserSpeech } from "@/lib/speech/browser";
import { createListenLog } from "@/lib/speech/listen-log";
import { listenPage } from "@/lib/speech/listen-page";
import {
  createUnheardSender,
  UNHEARD_KEPT_MAX,
  UNHEARD_STORE_KEY,
} from "@/lib/speech/unheard-send";
import { watchUnheard } from "@/lib/speech/unheard-watch";
import {
  cleanupDevice,
  hidePage,
  IPAD,
  installDevice,
  scopeChain,
  speech,
} from "./tts-device-harness";

// 브라우저 묶음에만 있는 표지 꾸러미(음성 접점이 가져온다)
vi.mock("client-only", () => ({}));

const S = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const BR = "iPad Safari 27.0";
const SAID = "I like soccer";
const RULE: EndRule = { endSilenceMs: 1500, capMs: 15_000, chunkMs: 15_000 };
const NOW = Date.parse("2026-12-31T07:36:12.000Z");
const PAGE = { tag: "0a1b2c3d", wall: (at: number) => NOW + Math.round(at) };
const DAY_MS = 86_400_000;

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const heard: RecognitionRun = {
  events: [
    { at: 20, type: "start" },
    { at: 60, type: "audiostart" },
    { at: 900, type: "result", results: [{ transcript: SAID, isFinal: true }] },
  ],
  onStop: [{ at: 40, type: "end" }],
};
const quiet: RecognitionRun = {
  events: [
    { at: 20, type: "start" },
    { at: 60, type: "audiostart" },
  ],
  onStop: [{ at: 30, type: "end" }],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});
afterEach(() => cleanupDevice());

/** 실제 음성 접점 하나에 기록과 그 자리에서 넘기는 몫을 단다. */
function open(recognitions: RecognitionRun[]) {
  installDevice({ device: IPAD, recognitions });
  const log = createListenLog({ page: PAGE });
  const sent: ClientListenEntry[] = [];
  const watch = watchUnheard(log, (e) => sent.push(e));
  const port = createBrowserSpeech({ settings: speech, onTrace: watch.record });
  return { log, sent, watch, port };
}

describe("못 들은 듣기를 끝난 그 자리에서 넘긴다", () => {
  it("인식 글 없이 끝난 듣기만 한 번씩 넘기고, 다음 기록에는 들은 것과 함께 지금처럼 모두 실린다", async () => {
    const { log, sent, port } = open([quiet, heard, quiet]);
    const first = port.listen(RULE);
    await wait(4000);
    first.press();
    await wait(100);
    expect(sent.map((e) => [e.o, e.by, e.fn])).toEqual([
      ["no-result", "button", 1],
    ]);
    port.listen(RULE);
    await wait(6000);
    expect(sent).toHaveLength(1);
    const third = port.listen({ ...RULE, lang: "ko-KR" });
    await wait(3000);
    third.press();
    await wait(100);
    expect(sent.map((e) => e.fn)).toEqual([1, 3]);
    const all = log.take();
    expect(all.map((e) => e.fn)).toEqual([1, 2, 3]);
    expect([all[0], all[2]]).toEqual(sent);
    expect(JSON.stringify([sent, all])).not.toMatch(/like|soccer/i);
  });

  it("듣기마다 문서 표지와 연 시각이 있고, 한국어 듣기에는 언어가 있다", async () => {
    const { sent, port } = open([quiet, quiet]);
    for (const rule of [RULE, { ...RULE, lang: "ko-KR" }]) {
      const handle = port.listen(rule);
      await wait(3000);
      handle.press();
      await wait(100);
    }
    expect(sent.map((e) => [e.dt, e.lg])).toEqual([
      [PAGE.tag, undefined],
      [PAGE.tag, "ko-KR"],
    ]);
    expect((sent[1]?.at ?? 0) - (sent[0]?.at ?? 0)).toBe(3100);
  });

  it("듣는 도중 새로 고침 · 탭 닫기(쪽이 숨음)면 다음 차례를 기다리지 않고 그 안에서 넘긴다", async () => {
    const { sent, port } = open([quiet]);
    port.listen(RULE);
    await wait(2500);
    hidePage();
    expect(sent.map((e) => [e.o, e.d])).toEqual([["interrupted:hidden", 2500]]);
  });

  it("방금 끝난 듣기의 몫이 아직 남은 채 쪽이 숨어도 넘긴다", async () => {
    const { sent, port } = open([quiet]);
    const handle = port.listen(RULE);
    let atHide: number | undefined;
    void handle.outcome.then(() => {
      hidePage();
      atHide = sent.length;
    });
    await wait(3000);
    handle.press();
    await wait(100);
    expect(atHide).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it("'홈' · 다른 수업으로 떠나 접점을 닫으면 끊긴 듣기까지 넘긴다", async () => {
    const { sent, port, watch } = open([quiet]);
    port.listen(RULE);
    await wait(2500);
    port.dispose();
    watch.flush();
    expect(sent.map((e) => e.o)).toEqual(["interrupted:leave"]);
    await wait(1000);
    expect(sent).toHaveLength(1);
  });

  it("회화의 못 들은 듣기에는 이어진 수 · 되살림 단계 · 소리 출력 상태 · 앞 버림이 함께 있다", async () => {
    const chain = scopeChain({ keep: true, recognitions: [quiet] });
    chain.gate.unlockFromGesture();
    await wait(200);
    for (let i = 0; i < 2; i += 1) {
      const handle = chain.gate.listen(RULE);
      await wait(6000);
      handle.press();
      await wait(1000);
    }
    const log = createListenLog({ page: PAGE });
    const sent: ClientListenEntry[] = [];
    const watch = watchUnheard(log, (e) => sent.push(e));
    for (const e of chain.trace) watch.record(e);
    await wait(1);
    expect(sent.map((e) => [e.tv?.dn, e.tv?.dr, e.tv?.ac, e.tv?.ae])).toEqual([
      [1, undefined, "running", "running"],
      [2, "recover", "running", "running"],
    ]);
    for (const l of sent)
      expect(
        UnheardNoteSchema.safeParse({ s: S, did: "unheard", br: BR, l })
          .success,
      ).toBe(true);
  });

  it("중간 글이 온 뒤 '홈' · 쪽 숨김 · 오류로 끊긴 듣기는 들은 것이라 넘기지 않고, 빈 글만 왔으면 넘긴다", async () => {
    const says = (transcript: string): RecognitionRun => ({
      events: [
        { at: 60, type: "audiostart" },
        {
          at: 900,
          type: "result",
          results: [{ transcript, isFinal: false }],
        },
      ],
      onStop: [{ at: 40, type: "end" }],
    });
    const cut = {
      hidden: () => hidePage(),
      leave: (o: ReturnType<typeof open>) => o.port.dispose(),
    };
    for (const end of Object.values(cut))
      for (const [text, n] of [
        [SAID, 0],
        [" ", 1],
      ] as const) {
        const o = open([says(text)]);
        o.port.listen(RULE);
        await wait(1200);
        end(o);
        o.watch.flush();
        expect(o.sent).toHaveLength(n);
        // 다음 기록에는 지금처럼 실린다
        expect(o.log.take()).toHaveLength(1);
        cleanupDevice();
        vi.useFakeTimers({
          toFake: ["setTimeout", "clearTimeout", "performance"],
        });
      }
    const failed = open([
      {
        events: [
          ...says(SAID).events,
          { at: 1000, type: "error", error: "network" },
          { at: 1010, type: "end" },
        ],
      },
    ]);
    failed.port.listen(RULE);
    await wait(3000);
    expect(failed.log.take().map((e) => e.o)).toEqual(["error:network"]);
    expect(failed.sent).toEqual([]);
  });

  it("문서 표지는 같은 문서에서 같고, 시각은 기기 시계다", () => {
    const a = listenPage();
    expect(a.tag).toMatch(LISTEN_PAGE_TAG_PATTERN);
    expect(listenPage().tag).toBe(a.tag);
    expect(Math.abs(a.wall(performance.now()) - Date.now())).toBeLessThan(50);
  });
});

/**
 * 앱이 실제로 만드는 요약 하나(선생님 말 → 단추로 끝낸 무음 → 못 들은 듣기의 셈). 손으로 적은 자료는 칸의 차례가 규격과 같아, 저장소를 거치며
 * 차례가 바뀌는 것을 보지 못한다(검토 I-1).
 */
function entry(at = NOW, lang?: string): ClientListenEntry {
  const log = createListenLog({ page: { ...PAGE, wall: () => at } });
  const one = { listen: 1, recognizer: 1 };
  log.record({ at: 100, kind: "speak", text: "Hi there", voice: undefined });
  log.record({ at: 150, kind: "speak-event", type: "start" });
  log.record({ at: 1200, kind: "speak-event", type: "end" });
  log.record({
    at: 1990,
    kind: "voice-note",
    tv: { p: "ai", ac: "running", ck: true },
  });
  const rule = lang === undefined ? RULE : { ...RULE, lang };
  log.record({ at: 2000, kind: "listen-begin", listen: 1, rule });
  log.record({ at: 2001, kind: "recognizer-call", ...one, call: "start" });
  log.record({
    at: 2020,
    kind: "recognizer-event",
    ...one,
    event: { type: "audiostart" },
  });
  log.record({ at: 6000, kind: "button", listen: 1 });
  log.record({ at: 6001, kind: "recognizer-call", ...one, call: "stop" });
  log.record({
    at: 6051,
    kind: "listen-done",
    listen: 1,
    outcome: { kind: "no-result" },
  });
  log.record({
    at: 6052,
    kind: "voice-note",
    tv: { p: "ai", dn: 1 },
    ae: "running",
  });
  const [made] = log.takeUnheard();
  if (!made) throw new Error("못 들은 듣기가 없다");
  return made;
}

/** 기기 저장소와 서버의 답을 손으로 정한 보내는 함수. */
function setup(answers: (number | "offline")[] = [], items = new Map()) {
  const posted: UnheardNote[] = [];
  let at = NOW;
  const make = (sessionId = S) =>
    createUnheardSender({
      sessionId,
      browser: BR,
      now: () => at,
      store: {
        getItem: (k) => items.get(k) ?? null,
        setItem: (k, v) => {
          items.set(k, v);
        },
      },
      post: async (note) => {
        posted.push(note);
        const status = answers.shift() ?? 204;
        if (status === "offline") throw new TypeError("offline");
        return { ok: status < 300, status };
      },
    });
  const kept = () =>
    JSON.parse(items.get(UNHEARD_STORE_KEY) ?? "[]") as UnheardNote[];
  return {
    posted,
    make,
    kept,
    items,
    later: (ms: number) => {
      at += ms;
    },
  };
}

describe("보내기와 남겨 두기", () => {
  it("보내기 전에 기기에 두고, 서버가 받으면 지운다. 앞 차례의 시간 묶음은 싣지 않는다", async () => {
    const { posted, make, kept } = setup();
    const tm = { v: 1, id: S, by: "button" } as const;
    make().send({ ...entry(), tm });
    expect(kept()).toEqual([{ s: S, did: "unheard", br: BR, l: entry() }]);
    expect(posted).toEqual(kept());
    expect(UnheardNoteSchema.safeParse(posted[0]).success).toBe(true);
    await wait(0);
    expect(kept()).toEqual([]);
  });

  it("저장소를 거치며 칸의 차례가 바뀌어도 듣기 하나를 한 번만 보낸다(회화 · 한국어 듣기)", async () => {
    for (const lang of [undefined, "ko-KR"]) {
      const made = entry(NOW, lang);
      // 이 자료가 그 어긋남을 실제로 지님
      expect(Object.keys(ClientListenEntrySchema.parse(made))).not.toEqual(
        Object.keys(made),
      );
      const { posted, make, kept } = setup();
      make().send(made);
      await make().resend();
      await wait(0);
      await make().resend();
      expect(posted).toHaveLength(1);
      expect(kept()).toEqual([]);
    }
  });

  it("같은 때에 연 듣기라도 수업이나 차례가 다르면 따로 보낸다", async () => {
    const { posted, make } = setup();
    make().send(entry());
    make().send({ ...entry(), fn: 2 });
    make(S2).send(entry());
    await wait(0);
    expect(posted.map((n) => [n.s, n.l.fn])).toEqual([
      [S, 1],
      [S, 2],
      [S2, 1],
    ]);
  });

  it("연결이 없거나 서버가 잠깐 답하지 못하면 남겨 두었다가, 다른 수업을 열 때 처음 수업의 것으로 다시 보낸다", async () => {
    const { posted, make, kept } = setup(["offline", 503]);
    const first = make();
    first.send(entry(NOW));
    await wait(0);
    first.send(entry(NOW + 5000));
    await wait(0);
    expect(kept()).toHaveLength(2);
    await make(S2).resend();
    expect(kept()).toEqual([]);
    expect(posted.slice(2).map((n) => [n.s, n.l.at])).toEqual([
      [S, NOW],
      [S, NOW + 5000],
    ]);
  });

  it("새것이 닿으면 남아 있던 것도 이어 보내고, 다시 막히면 거기서 멈춘다", async () => {
    const { posted, make, kept } = setup(["offline", "offline", 204, 503]);
    const sender = make();
    for (const at of [1, 2, 3]) {
      sender.send(entry(NOW + at));
      await wait(0);
    }
    expect(posted.map((n) => (n.l.at ?? 0) - NOW)).toEqual([1, 2, 3, 1]);
    expect(kept().map((n) => (n.l.at ?? 0) - NOW)).toEqual([1, 2]);
  });

  it("옛 서버로 되돌려 받지 않는 답(400 · 413)이면 지운다: 화면을 열 때마다 되풀이하지 않는다", async () => {
    const { posted, make, kept } = setup([400, 413]);
    const sender = make();
    sender.send(entry(NOW));
    sender.send(entry(NOW + 1));
    await wait(0);
    expect(kept()).toEqual([]);
    await sender.resend();
    expect(posted).toHaveLength(2);
  });

  it("보내는 중인 것은 새 화면이 또 보내지 않는다", async () => {
    const { posted, make } = setup();
    make().send(entry());
    await make().resend();
    await wait(0);
    expect(posted).toHaveLength(1);
  });

  it("수와 기한을 넘은 것 · 꼴이 다른 것은 버리고, 저장소가 던져도 보낸다", async () => {
    const { make, kept, items, later, posted } = setup(
      Array.from({ length: UNHEARD_KEPT_MAX + 5 }, () => "offline" as const),
    );
    const sender = make();
    for (let i = 0; i < UNHEARD_KEPT_MAX + 5; i += 1) {
      sender.send(entry(NOW + i));
      await wait(0);
    }
    expect(kept()).toHaveLength(UNHEARD_KEPT_MAX);
    expect(kept()[0]?.l.at).toBe(NOW + 5);
    posted.length = 0;
    later(8 * DAY_MS);
    await make().resend();
    expect(posted).toEqual([]);
    for (const bad of ["{", "null", '{"a":1}', JSON.stringify([{ s: S }, 3])]) {
      items.set(UNHEARD_STORE_KEY, bad);
      await make().resend();
    }
    expect(posted).toEqual([]);
    const boom = () => {
      throw new Error("저장소 막힘");
    };
    const post = vi.fn(async () => ({ ok: true, status: 204 }));
    const broken = createUnheardSender({
      sessionId: S,
      browser: BR,
      post,
      store: { getItem: boom, setItem: boom },
    });
    expect(() => broken.send(entry())).not.toThrow();
    await wait(0);
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("규격", () => {
  const note = { s: S, did: "unheard", br: BR, l: entry() };
  it("글 · 이름 칸, 시간 묶음, 꼴이 다른 표지 · 시각은 받지 않는다", () => {
    expect(UnheardNoteSchema.parse(note)).toEqual(note);
    for (const bad of [
      { ...note, text: SAID },
      { ...note, l: { ...entry(), text: SAID } },
      { ...note, l: { ...entry(), dt: SAID } },
      { ...note, l: { ...entry(), at: SAID } },
      { ...note, l: { ...entry(), tm: { v: 1, id: S } } },
      { ...note, s: "s-1" },
    ])
      expect(UnheardNoteSchema.safeParse(bad).success).toBe(false);
    // 화면의 일을 알리는 앞의 규격은 그대로다
    expect(VoiceNoteSchema.safeParse(note).success).toBe(false);
  });

  it("앞뒤 판이 섞여도 요약이 저장을 막지 않는다: 옛 기록은 그대로 읽히고, 새 칸을 모르는 앞 판은 요약만 비운다", () => {
    const { dt: _dt, at: _at, ...old } = entry();
    expect(ClientListenEntrySchema.parse(old)).toEqual(old);
    const summary = { br: BR, r3d: false, listens: [entry()], mf: 0 };
    expect(ClientListenSchema.parse(summary)).toEqual(summary);
    const before = ClientListenSchema.extend({
      listens: ClientListenEntrySchema.omit({ dt: true, at: true })
        .array()
        .max(20),
    });
    expect(before.safeParse(summary).success).toBe(false);
    expect(before.optional().catch(undefined).safeParse(summary)).toMatchObject(
      { success: true, data: undefined },
    );
  });
});
