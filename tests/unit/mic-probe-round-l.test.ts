// 마이크 점검 쪽 '긴 듣기'(브리프 2026-12-31-마이크/brief-listen-long)의 듣는 쪽: 읽을 글의 꼴 · 세는 함수 · 칸의 박자 · 방식마다의 듣기 규칙 · 러너.
// 러너는 수업의 음성 접점(createBrowserSpeech)을 그대로 쓰고, 인식기만 가짜다. 가짜 인식기는 '방 안의 말소리'를 열려 있는 동안만 받아 적는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserSpeech } from "@/lib/speech/browser";
import settingsSeed from "../../seed/settings.json";
import {
  L_PASSAGES,
  L_WAYS,
  type LCount,
  type LPassageKey,
  type LTally,
  lCountOf,
  lEndedOf,
  lShownOf,
  lSummaryOf,
  lWordsOf,
} from "../../src/app/dev/mic-probe/l-count";
import {
  L_ENDS_MAX,
  L_LISTEN_MS,
  L_REST_MS,
  L_SLOT_MS,
  L_SPEAK_AT_MS,
  L_SPEAK_LAST_MS,
  type LEnd,
  type LEndKinds,
  LRunner,
  type LRunnerDeps,
  type LView,
  lFitted,
  lNextSlot,
  lRuleOf,
  lSettingsFrom,
  lSlotAt,
  lSlotOf,
  lSpeechOf,
  lTimesOf,
} from "../../src/app/dev/mic-probe/l-round";
import {
  fitsLogBody,
  LOG_BODY_MAX_CHARS,
  redactLogBody,
} from "../../src/app/dev/mic-probe/probe-log";
import { L_COLUMNS, lCellsOf } from "../../src/app/dev/mic-probe/probe-text";
import type { RoundRecognition } from "../../src/app/dev/mic-probe/w-round";
import { testSettingValues } from "../fixtures/settings";

vi.mock("client-only", () => ({}));

const values = testSettingValues();
const speech = lSettingsFrom((key) => values[key]);
const passages = Object.entries(L_PASSAGES);

describe("읽을 글", () => {
  it.each(passages)(
    "%s: because 여섯 · Don't 넷 · She/He 둘 넘게, 문장의 끝 낱말은 글에 한 번만 나온다",
    (_key, sentences) => {
      const words = lWordsOf(sentences.join(" "));
      const starts = (pattern: RegExp) =>
        sentences.filter((s) => pattern.test(s)).length;
      expect(words.filter((w) => w === "because")).toHaveLength(6);
      expect(starts(/^Don't /)).toBe(4);
      expect(starts(/^(She|He) /)).toBeGreaterThan(2);
      for (const sentence of sentences) {
        const last = lWordsOf(sentence).at(-1);
        expect(
          words.filter((w) => w === last),
          sentence,
        ).toHaveLength(1);
      }
    },
  );
});

describe("세는 함수", () => {
  const sentences = [
    "Don't run, because it is wet.",
    "She likes the garden.",
    "Don't go home.",
  ];

  it("다 적혔으면 모두 맞고, Don't 의 세 꼴을 같은 것으로 센다", () => {
    for (const dont of ["don't", "don\u2019t", "do not", "dont"]) {
      const count = lCountOf(
        sentences,
        `${dont} run because it is wet she likes the garden ${dont} go home`,
      );
      expect(count).toEqual({
        words: { said: 13, wrote: 13 },
        sentences: { said: 3, wrote: 3 },
        because: { said: 1, wrote: 1, inWritten: 1, only: 0, near: 0 },
        dont: { said: 2, wrote: 2, inWritten: 2, only: 0, near: 0 },
        firsts: { said: 3, wrote: 3, inWritten: 3, only: 0, near: 0 },
        missedFirsts: [],
      });
    }
  });

  it("문장은 적혔는데 because · Don't · 첫 낱말만 빠진 것을 그 자리에서 센다", () => {
    const count = lCountOf(
      sentences,
      "run cause it is wet likes the garden don't go home",
    );
    expect(count.words).toEqual({ said: 13, wrote: 10 });
    expect(count.sentences).toEqual({ said: 3, wrote: 3 });
    expect(count.because).toEqual({
      said: 1,
      wrote: 0,
      inWritten: 1,
      only: 1,
      near: 0,
    });
    expect(count.dont).toEqual({
      said: 2,
      wrote: 1,
      inWritten: 2,
      only: 1,
      near: 0,
    });
    expect(count.firsts).toEqual({
      said: 3,
      wrote: 1,
      inWritten: 3,
      only: 2,
      near: 0,
    });
    expect(count.missedFirsts).toEqual([1, 2]);
  });

  it("문장째 놓친 것은 '만 빠짐'에 들지 않는다", () => {
    const count = lCountOf(sentences, "she likes the garden go home");
    expect(count.sentences).toEqual({ said: 3, wrote: 2 });
    expect(count.because).toEqual({
      said: 1,
      wrote: 0,
      inWritten: 0,
      only: 0,
      near: 0,
    });
    expect(count.dont).toEqual({
      said: 2,
      wrote: 0,
      inWritten: 1,
      only: 1,
      near: 0,
    });
  });

  it("이웃 낱말과 함께 빠진 것은 그 낱말만 빠진 것과 따로 센다", () => {
    const line = ["She likes tea because the big cup is warm."];
    const missedOf = (heard: string) => {
      const { because, firsts } = lCountOf(line, heard);
      return [because.only, because.near, firsts.only, firsts.near];
    };
    expect(missedOf("she likes tea the big cup is warm")).toEqual([1, 0, 0, 0]);
    expect(missedOf("she likes tea cup is warm")).toEqual([0, 1, 0, 0]);
    expect(missedOf("she likes the big cup is warm")).toEqual([0, 1, 0, 0]);
    // 첫 낱말은 뒤 낱말만 본다
    expect(missedOf("likes tea because the big cup is warm")).toEqual([
      0, 0, 1, 0,
    ]);
    expect(missedOf("tea because the big cup is warm")).toEqual([0, 0, 0, 1]);
    // 끝 낱말은 앞 낱말만 본다
    const last = (heard: string) =>
      lCountOf(["We stay home when it rains because"], heard).because;
    expect(last("we stay home when it rains")).toMatchObject({
      only: 1,
      near: 0,
    });
    expect(last("we stay home when it")).toMatchObject({ only: 0, near: 1 });
  });

  it("아무것도 안 적혔으면 적힌 수가 모두 0 이다", () => {
    const count = lCountOf(sentences, "");
    expect(count.words).toEqual({ said: 13, wrote: 0 });
    expect(count.sentences.wrote).toBe(0);
    expect(count.missedFirsts).toEqual([1, 2, 3]);
  });

  it("글이 되풀이되거나 차례가 바뀌거나 because 가 넘쳐도 수가 부풀지 않는다", () => {
    const passage = L_PASSAGES.a;
    const whole = passage.join(" ");
    expect(lCountOf(passage, `${whole} ${whole}`)).toEqual(
      lCountOf(passage, whole),
    );
    const { because, sentences: written } = lCountOf(
      passage,
      "because ".repeat(8),
    );
    expect(because).toMatchObject({ said: 6, wrote: 6, inWritten: 0 });
    expect(written.wrote).toBe(0);
    const turned = lCountOf(passage, [...passage].reverse().join(" "));
    expect(turned.words.wrote).toBeLessThan(turned.words.said / 2);
  });

  it("끝 낱말이 적힌 문장까지 끝난 것으로 보고, 잘못 적힌 문장은 다음 문장과 함께 지난다", () => {
    expect(lEndedOf(sentences, "don't run because it is", 0)).toBe(0);
    expect(lEndedOf(sentences, "don't run because it is wet", 0)).toBe(1);
    expect(lEndedOf(sentences, "it is west she likes the garden", 0)).toBe(2);
    expect(lEndedOf(sentences, "wet", 1)).toBe(1);
  });

  it("보낼 글에는 읽은 글과 차례가 맞은 낱말만 남기고, 끝점의 글 가리기에도 그대로 남는다", () => {
    const shown = lShownOf(
      sentences,
      "Don't run, 민수야 the dinner is wet cause she is home",
    );
    expect(shown).toBe("dont run * * * is wet cause she * home");
    expect(redactLogBody({ wrote: shown })).toEqual({ wrote: shown });
  });

  it("표는 버린 판과 통째로 놓친 판을 낱말의 합에서 빼고 따로 센다", () => {
    const tally = (over: Partial<LTally>): LTally => ({
      way: "na",
      drop: null,
      none: false,
      cut: false,
      count: lCountOf(sentences, "don't run it is wet"),
      lastMs: 60_000,
      opens: 5,
      selfEnds: 1,
      errors: {},
      ...over,
    });
    const na = lSummaryOf([
      tally({}),
      tally({
        none: true,
        cut: true,
        count: lCountOf(sentences, ""),
        lastMs: null,
        errors: { "no-speech": 2 },
      }),
      tally({ drop: "hidden", cut: true }),
      tally({ way: "ga" }),
    ])[1];
    expect(na).toMatchObject({
      way: "na",
      plates: 2,
      dropped: 1,
      none: 1,
      cut: 1,
      words: { said: 13, wrote: 5 },
      because: { said: 1, wrote: 0, inWritten: 1, only: 1, near: 0 },
      lastMs: 60_000,
      opens: 10,
      errors: { "no-speech": 2 },
    });
    if (na === undefined) throw new Error("표가 없다");
    const cells = lCellsOf(na);
    expect(cells).toHaveLength(L_COLUMNS.length);
    const cellOf = (name: (typeof L_COLUMNS)[number]) =>
      cells[L_COLUMNS.indexOf(name)];
    expect(cellOf("통째로 놓침")).toBe("2번에 1번");
    expect(cellOf("도중에 끝남")).toBe("1/2");
    expect(cellOf("because 만 빠짐")).toBe("1/1");
    expect(cellOf("새로 엶")).toBe("8");
  });
});

describe("칸의 박자", () => {
  it("두 기기의 시계가 2초 어긋나도 말이 듣는 창 안에서 시작하고 끝난다", () => {
    const skew = 2_000;
    expect(L_SPEAK_AT_MS - skew).toBeGreaterThan(0);
    // 마지막 문장은 5초 안에 끝난다
    expect(L_SPEAK_LAST_MS + 5_000 + skew).toBeLessThan(L_LISTEN_MS);
    expect(L_SLOT_MS - L_LISTEN_MS).toBeGreaterThanOrEqual(L_REST_MS);
  });

  it("칸 번호로 방식과 글이 정해지고, 여섯 칸에 짝이 한 번씩 나온다", () => {
    const slots = Array.from({ length: 6 }, (_, i) => lSlotAt(1_000 + i));
    expect(new Set(slots.map((s) => `${s.way}${s.passage}`)).size).toBe(6);
    expect(
      slots
        .slice(0, 3)
        .map((s) => s.way)
        .sort(),
    ).toEqual([...L_WAYS].sort());
    const { startAt } = lSlotAt(1_000);
    expect(lSlotOf(startAt).no).toBe(1_000);
    expect(lSlotOf(startAt + L_SLOT_MS - 1).no).toBe(1_000);
    expect(lNextSlot(startAt).no).toBe(1_000);
    expect(lNextSlot(startAt + 1).no).toBe(1_001);
  });

  it("주소의 ln 으로 방식마다의 판 수를 정한다", () => {
    expect(["", "?ln=2", "?ln=0", "?ln=x", "?ln=999"].map(lTimesOf)).toEqual([
      10, 2, 1, 10, 30,
    ]);
  });
});

describe("방식마다의 듣기 규칙", () => {
  it("가는 끊지 않고, 나는 수업의 긴 답처럼 끊고, 다는 한 문장 답의 규칙이다", () => {
    expect(lRuleOf("ga", speech, L_LISTEN_MS)).toMatchObject({
      capMs: L_LISTEN_MS,
      chunkMs: L_LISTEN_MS,
    });
    expect(lSpeechOf("ga", speech).maxListenMs).toBe(L_LISTEN_MS);
    const na = lRuleOf("na", speech, L_LISTEN_MS);
    expect(na).toMatchObject({
      capMs: L_LISTEN_MS,
      chunkMs: speech.maxListenMs,
    });
    expect(na.endSilenceMs).toBeUndefined();
    expect(lRuleOf("da", speech, L_LISTEN_MS)).toMatchObject({
      capMs: speech.maxListenMs,
      endSilenceMs: speech.endSilenceMs["4-6"],
    });
    expect(lRuleOf("da", speech, 3_000).capMs).toBe(3_000);
  });

  it("수업의 듣기 고침(C378)을 정본 시드에서 함께 읽는다", () => {
    const seed = new Map<string, unknown>(
      settingsSeed.settings.map((row) => [row.key, row.value]),
    );
    const settings = lSettingsFrom((key) => seed.get(key));
    for (const way of L_WAYS) {
      expect(lRuleOf(way, settings, L_LISTEN_MS).firm, way).toEqual({
        endWaitMs: settings.watchdogExtraMs,
        openWaitMs: seed.get("tts.ios_open_wait_ms"),
      });
    }
  });
});

// ---- 러너 ----

/** 방 안의 말소리: 낱말과 그 낱말이 끝나는 때(벽시계 ms). */
let air: { at: number; word: string }[] = [];
/** 새로 연 인식기가 소리를 받기 시작하기까지. */
let warmMs = 0;
let deaf = false;
let denied = false;
/** 멈추라고 해도 끝 알림을 주지 않는가. */
let stuck = false;
/** 새로 연 인식기가 이만큼 뒤에 스스로 끝나는가. */
let diesMs: number | null = null;
/** 여는 호출이 곧바로 던지는가. */
let throws = false;
let opened: FakeRecognition[] = [];

class FakeRecognition {
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onaudiostart: (() => void) | null = null;
  onsoundstart: (() => void) | null = null;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string; message: string }) => void) | null = null;
  onend: (() => void) | null = null;
  on = false;
  private words: string[] = [];
  private ids: ReturnType<typeof setTimeout>[] = [];

  start() {
    if (throws) throw new Error("InvalidStateError");
    opened.push(this);
    this.on = true;
    if (denied) {
      this.at(10, () => {
        this.onerror?.({ error: "not-allowed", message: "" });
        this.end();
      });
      return;
    }
    if (diesMs !== null) this.at(diesMs, () => this.end());
    this.at(warmMs, () => {
      this.onaudiostart?.();
      if (deaf) return;
      const from = Date.now();
      for (const { at, word } of air) {
        if (at < from) continue;
        this.at(at - from, () => {
          this.words.push(word);
          this.onresult?.({
            resultIndex: 0,
            results: [
              Object.assign([{ transcript: this.words.join(" ") }], {
                isFinal: false,
              }),
            ],
          });
        });
      }
    });
  }
  stop() {
    if (stuck) return;
    this.at(50, () => this.end());
  }
  abort() {
    this.end();
  }
  private at(ms: number, fn: () => void) {
    this.ids.push(setTimeout(() => this.on && fn(), ms));
  }
  private end() {
    if (!this.on) return;
    this.on = false;
    for (const id of this.ids) clearTimeout(id);
    this.onend?.();
  }
}

const WORD_MS = 420;
const GAP_MS = 800;
/** 칸 하나에서 둘째 기기가 읽는 소리. */
function speakSlot(no: number, skewMs = 0) {
  const { startAt, passage } = lSlotAt(no);
  let at = startAt + L_SPEAK_AT_MS + skewMs;
  for (const sentence of L_PASSAGES[passage]) {
    for (const word of sentence.replace(/[.,]/g, "").split(" ")) {
      at += WORD_MS;
      air.push({ at, word });
    }
    at += GAP_MS;
  }
}

type Line = Record<string, unknown> & {
  part: string;
  seq: number;
  resent?: number;
};
let visible = true;
/** 기록 끝점이 답하는가. */
let replies = true;
function setup(times = 1) {
  const views: LView[] = [];
  const sent: Line[] = [];
  let kept: readonly string[] = [];
  const awake: boolean[] = [];
  const deps: LRunnerDeps = {
    now: () => performance.now(),
    later: (fn, ms) => setTimeout(fn, ms) as unknown as number,
    cancelLater: (id) => clearTimeout(id),
    wall: () => Date.now(),
    times,
    speech,
    createRecognition: () =>
      new FakeRecognition() as unknown as RoundRecognition,
    open: (settings, onTrace) => createBrowserSpeech({ settings, onTrace }),
    visible: () => visible,
    awake: (on) => awake.push(on),
    env: () => null,
    send: (body, reply) => {
      sent.push(JSON.parse(body));
      if (replies) setTimeout(() => reply(true), 5);
    },
    keep: (lines) => {
      kept = lines;
    },
  };
  const runner = new LRunner(deps, (view) => views.push(view));
  return {
    runner,
    awake,
    sent,
    kept: () => kept,
    view: () => views.at(-1),
    plates: () =>
      sent.filter((line) => line.part === "plate" && line.resent === undefined),
  };
}

const START = lSlotAt(5_000_001).startAt + 1_000;
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("러너", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    air = [];
    warmMs = 100;
    deaf = false;
    denied = false;
    stuck = false;
    diesMs = null;
    throws = false;
    visible = true;
    replies = true;
    opened = [];
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("document", {
      hidden: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
    vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("한 번 누르면 세 방식을 혼자 돌고, 판마다의 수와 끝의 표를 보낸 뒤 모든 줄을 한 번 더 보낸다", async () => {
    for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i);
    const t = setup();
    t.runner.start();
    await run(1_000);
    expect(t.view()).toMatchObject({ step: "wait", played: 0, total: 3 });
    await run(4 * L_SLOT_MS + 30_000);

    const plates = t.plates();
    expect(plates.map((p) => p.way).sort()).toEqual([...L_WAYS].sort());
    const of = (way: string) => plates.find((p) => p.way === way);
    // 하나를 열어 두면 다 적힌다. 이어 붙이는 두 방식은 새로 여는 틈의 낱말을 놓칠 수 있다
    expect(of("ga")).toMatchObject({
      opens: 1,
      selfEnds: 0,
      none: false,
      drop: null,
      errors: {},
      count: { because: { said: 6, wrote: 6 }, dont: { said: 4, wrote: 4 } },
    });
    expect(of("ga")?.count).toMatchObject({ missedFirsts: [] });
    expect(of("na")).toMatchObject({ opens: 5, selfEnds: 0, none: false });
    expect(of("da")).toMatchObject({ opens: 10, none: false, drop: null });
    const last = of("ga")?.lastMs as number;
    expect(last).toBeGreaterThan(40_000);
    expect(last).toBeLessThan(L_SPEAK_LAST_MS + 5_000);

    expect(t.view()).toMatchObject({ step: "done", played: 3 });
    expect(t.view()?.summary.map((s) => s.plates)).toEqual([1, 1, 1]);
    const first = t.sent.filter((line) => line.resent === undefined);
    expect(first.map((line) => line.part)).toEqual([
      "begin",
      "plate",
      "plate",
      "plate",
      "end",
    ]);
    expect(first.map((line) => line.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(t.sent.slice(5)).toEqual(
      first.map((line) => ({ ...line, resent: 1 })),
    );
    expect(t.kept()).toHaveLength(5);
    expect([t.awake.at(0), t.awake.at(-1)]).toEqual([true, false]);
    expect(opened.some((r) => r.on)).toBe(false);
  });

  it.each([-2_000, 2_000])(
    "말하는 쪽의 시계가 %i ms 어긋나도 하나를 열어 둔 판은 다 적힌다",
    async (skew) => {
      for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i, skew);
      const t = setup();
      t.runner.start();
      await run(4 * L_SLOT_MS + 30_000);
      const count = t.plates().find((p) => p.way === "ga")?.count as LCount;
      expect(count.words.wrote).toBe(count.words.said);
    },
  );

  it("듣기마다의 끝을 적고, 창이 다 가기 앞에 끝난 판을 가른다", async () => {
    for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i);
    const t = setup();
    t.runner.start();
    await run(4 * L_SLOT_MS + 30_000);
    const of = (way: string) => t.plates().find((p) => p.way === way);
    expect(of("ga")).toMatchObject({
      cut: false,
      ends: [{ how: "result:cap", joins: 0 }],
    });
    expect(of("na")).toMatchObject({
      cut: false,
      ends: [{ how: "result:cap", joins: 4 }],
    });
    const da = of("da")?.ends as LEnd[];
    expect(da.map((end) => end.how)).toEqual(Array(10).fill("result:button"));
    expect(of("da")?.endKinds).toEqual({
      "result:button": { times: 10, firstAt: da[0]?.at, lastAt: da[9]?.at },
    });
    expect(of("da")?.cut).toBe(false);
  });

  it("글 없이 스스로 끝난 듣기는 다시 열되 '도중에 끝남'으로 드러난다", async () => {
    diesMs = 2_000;
    for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i);
    const t = setup();
    t.runner.start();
    await run(4 * L_SLOT_MS + 30_000);
    const na = t.plates().find((p) => p.way === "na");
    expect(na?.cut).toBe(true);
    const ends = na?.ends as LEnd[];
    expect(ends[0]?.how).toBe("no-result");
    expect(t.view()?.summary.map((s) => s.cut)).toEqual([1, 1, 0]);
  });

  it("끝 알림이 오지 않으면 문장마다 여는 방식은 수업처럼 누른 뒤 3초에 끝내고 다시 연다", async () => {
    stuck = true;
    for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i);
    const t = setup();
    t.runner.start();
    await run(4 * L_SLOT_MS + 30_000);
    const da = t.plates().find((p) => p.way === "da");
    const ends = da?.ends as LEnd[];
    expect(ends[0]?.how).toBe("result:stall-after-stop");
    const passage = da?.passage as LPassageKey;
    const [first = ""] = L_PASSAGES[passage];
    const pressedAt = L_SPEAK_AT_MS + first.split(" ").length * WORD_MS;
    expect((ends[0]?.at ?? 0) - pressedAt).toBeLessThan(
      speech.watchdogExtraMs + 100,
    );
  });

  it("알림 없이 잠들었다 깬 판은 두 시계가 어긋나므로 버린다", async () => {
    for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i);
    const t = setup();
    t.runner.start();
    await run(L_SLOT_MS - 1_000 + 20_000);
    vi.setSystemTime(Date.now() + 10_000);
    await run(80_000);
    expect(t.plates().map((p) => p.drop)).toEqual(["late"]);
  });

  it("여는 즉시 실패가 이어져도 판의 줄은 끝점의 상한 아래이고, 끝 갈래의 수가 남는다", async () => {
    const t = setup();
    t.runner.start();
    await run(1_000);
    throws = true;
    await run(4 * L_SLOT_MS + 30_000);
    expect(t.plates()).toHaveLength(3);
    for (const plate of t.plates()) {
      const kinds = plate.endKinds as LEndKinds;
      expect(kinds["error:start-failed"]?.times).toBeGreaterThan(100);
      expect(plate.ends).toHaveLength(L_ENDS_MAX);
      expect(plate.none).toBe(true);
      expect(plate.dropped).toBeUndefined();
    }
    // 다시 보내는 줄까지
    for (const line of t.sent) {
      expect(fitsLogBody(JSON.stringify(line))).toBe(true);
    }
  });

  it("어떤 줄이든 상한을 넘으면 긴 칸부터 버리고, 세어 둔 수는 남긴다", () => {
    const long = "가".repeat(LOG_BODY_MAX_CHARS);
    const count = lCountOf(L_PASSAGES.a, "");
    const base = { part: "plate", count, none: true };
    const cases: [Record<string, unknown>, string[] | undefined][] = [
      [{ ...base, wrote: "she" }, undefined],
      [{ ...base, wrote: long }, ["wrote"]],
      [{ ...base, wrote: "she", ends: [long] }, ["wrote", "ends"]],
      [
        { ...base, wrote: long, ends: [long], endKinds: { [long]: 1 } },
        ["wrote", "ends", "endKinds"],
      ],
      [
        {
          ...base,
          wrote: long,
          endKinds: { [long]: 1 },
          errors: { [long]: 1 },
        },
        ["wrote", "endKinds", "errors"],
      ],
    ];
    for (const [row, dropped] of cases) {
      const body = lFitted(row);
      const line = JSON.parse(body);
      expect(line).toMatchObject(base);
      expect(line.dropped).toEqual(dropped);
      expect(fitsLogBody(JSON.stringify({ ...line, resent: 1 }))).toBe(true);
    }
  });

  it("새로 여는 틈이 길면 그 방식의 첫 낱말이 빠진 것으로 드러난다", async () => {
    warmMs = 1_500;
    for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i);
    const t = setup();
    t.runner.start();
    await run(4 * L_SLOT_MS + 60_000);
    const missed = (way: string) => {
      const count = t.plates().find((p) => p.way === way)?.count;
      return (count as LCount).missedFirsts.length;
    };
    expect(missed("ga")).toBe(0);
    expect(missed("da")).toBeGreaterThan(3);
  });

  it("소리를 받지 못하면 통째로 놓친 판으로 적는다", async () => {
    deaf = true;
    for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i);
    const t = setup();
    t.runner.start();
    await run(4 * L_SLOT_MS + 60_000);
    expect(t.plates().map((p) => [p.none, p.firstMs, p.wrote])).toEqual(
      Array(3).fill([true, null, ""]),
    );
    expect(t.view()?.summary.map((s) => s.none)).toEqual([1, 1, 1]);
  });

  it("화면이 가려지면 그 판을 버리고 까닭을 적은 뒤 다음 칸을 이어 간다", async () => {
    for (let i = 0; i < 6; i += 1) speakSlot(5_000_001 + i);
    const t = setup();
    t.runner.start();
    await run(L_SLOT_MS - 1_000 + 20_000);
    expect(t.view()?.step).toBe("listen");
    visible = false;
    t.runner.hide();
    await run(10);
    expect(t.plates().map((p) => p.drop)).toEqual(["hidden"]);
    await run(L_SLOT_MS);
    expect(t.plates().map((p) => p.drop)).toEqual(["hidden", "hidden"]);
    visible = true;
    t.runner.shown();
    await run(2 * L_SLOT_MS);
    expect(t.plates().map((p) => p.drop)).toEqual(["hidden", "hidden", null]);
    expect(t.view()?.step).toBe("done");
  });

  it("'그만하기'는 도는 판을 버리고 표와 기록을 남긴다", async () => {
    speakSlot(5_000_002);
    const t = setup();
    t.runner.start();
    await run(L_SLOT_MS - 1_000 + 20_000);
    t.runner.stop();
    await run(5_000);
    expect(t.plates().map((p) => p.drop)).toEqual(["stopped"]);
    expect(t.view()).toMatchObject({ step: "done", played: 1 });
    expect(opened.some((r) => r.on)).toBe(false);
    await run(3 * L_SLOT_MS);
    expect(t.plates()).toHaveLength(1);
  });

  it("기록 끝점이 끝내 답하지 않아도 끝난다", async () => {
    replies = false;
    const t = setup();
    t.runner.start();
    await run(1_000);
    t.runner.stop();
    await run(60_000);
    expect(t.view()?.step).toBe("done");
    expect(t.awake.at(-1)).toBe(false);
  });

  it("마이크를 거절하면 까닭을 보이고 돌지 않는다", async () => {
    denied = true;
    const t = setup();
    t.runner.start();
    await run(1_000);
    expect(t.view()).toMatchObject({ step: "denied", error: "not-allowed" });
    await run(2 * L_SLOT_MS);
    expect(t.plates()).toEqual([]);
    expect(t.awake.at(-1)).toBe(false);
  });
});
