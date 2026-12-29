// 마이크 점검 쪽 'S 라운드' 기록을 기기에 남기고 스스로 다시 보내기(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-keep). 배포 로그가 1시간만 남아도
// 점검을 다시 돌리지 않게 한다. 저장의 꼴 · 상한 · 다시 보낼지의 판단 · 다시 보내는 줄의 꼴 · 화면 켜 두기 · 도는 판과 섞이지 않음을 덮는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  S_KEPT_LIFE_MS,
  S_KEPT_MAX_CHARS,
  S_STALL_MS,
  S_TRY_MS,
  SKeeper,
  type SKeepOptions,
  type SKept,
  sKeepOptionsOf,
  sKeptOf,
  sKeptWith,
  sResendAt,
  sResentLineOf,
} from "../../src/app/dev/mic-probe/s-keep";
import {
  keepStore,
  runnerDeps,
  wakeKeeper,
} from "../../src/app/dev/mic-probe/s-section";

vi.mock("client-only", () => ({}));

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const T0 = 1_800_000_000_000;

type Body = Record<string, unknown>;
const bodyOf = (seq: number, part: string, more: Body = {}, run = "r1") =>
  JSON.stringify({ kind: "roundS", part, run, seq, t: seq * 10, ...more });
const keptOf = (parts: string[], max?: number, pad = 0) =>
  parts.reduce<SKept | null>(
    (kept, part, i) =>
      sKeptWith(
        kept,
        bodyOf(i + 1, part, pad > 0 ? { pad: "x".repeat(pad) } : {}),
        T0 + i * 1_000,
        max,
      ),
    null,
  ) ?? expect.unreachable();
const partsOf = (kept: SKept | null) => kept?.rows.map((row) => row.part);

async function settle() {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}

/** 쪽 하나(또는 여럿)와 기기 저장소의 가짜. */
class World {
  now = T0;
  private id = 0;
  private timers = new Map<number, { at: number; fn: () => void }>();
  /** 기기 저장소에 남은 글. */
  stored: string | null = null;
  /** 저장소가 받는 글의 상한(0 이면 아무것도 못 씀). */
  room = Number.POSITIVE_INFINITY;
  options: SKeepOptions = { everyMs: 25 * MINUTE, times: 2 };
  sent: Body[] = [];
  sentTimes: number[] = [];
  reply: (n: number) => boolean | null = () => true;
  awake: boolean[] = [];
  shown: (number | null)[] = [];
  together: boolean[] = [];

  page() {
    return new SKeeper({
      later: (fn, ms) => {
        this.id += 1;
        this.timers.set(this.id, { at: this.now + ms, fn });
        return this.id;
      },
      cancelLater: (id) => {
        this.timers.delete(id);
      },
      wall: () => this.now,
      options: () => this.options,
      store: {
        read: () => this.stored,
        write: (raw) => {
          if (raw.length > this.room) return false;
          this.stored = raw;
          return true;
        },
        clear: () => {
          this.stored = null;
        },
      },
      send: (body, reply) => {
        this.sent.push(JSON.parse(body));
        this.sentTimes.push(this.now);
        const ok = this.reply(this.sent.length);
        if (ok !== null) reply(ok);
      },
      awake: (on) => this.awake.push(on),
      shown: (count) => this.shown.push(count),
      together: (on) => this.together.push(on),
    });
  }
  async run(ms: number) {
    const end = this.now + ms;
    await settle();
    for (;;) {
      const next = [...this.timers].sort(
        ([a, x], [b, y]) => x.at - y.at || a - b,
      )[0];
      if (next === undefined || next[1].at > end) break;
      this.timers.delete(next[0]);
      this.now = next[1].at;
      next[1].fn();
      await settle();
    }
    this.now = end;
  }
  get kept() {
    return sKeptOf(this.stored);
  }
  /** 다시 보낸 판의 처음 · 끝 줄. */
  edges() {
    return this.sent.filter((b) => b.part === "resent");
  }
}
/** 한 판을 끝까지 남긴다. */
function finished(world: World, page = world.page()) {
  page.open(true);
  page.record(bodyOf(1, "begin"));
  page.record(bodyOf(2, "lines"));
  page.record(bodyOf(3, "end"));
  return page;
}

describe("S 라운드 기록 — 주소의 물음표 값", () => {
  it("keep 은 분(처음 값 25, 0 이면 끔), keepn 은 횟수(처음 값 2)다", () => {
    expect(sKeepOptionsOf("")).toEqual({ everyMs: 25 * MINUTE, times: 2 });
    expect(sKeepOptionsOf("?keep=0&keepn=0")).toEqual({ everyMs: 0, times: 0 });
    expect(sKeepOptionsOf("?keep=0.01&keepn=5")).toEqual({
      everyMs: 600,
      times: 5,
    });
    expect(sKeepOptionsOf("?keep=abc&keepn=")).toEqual(sKeepOptionsOf(""));
    expect(sKeepOptionsOf("?keep=-3&keepn=1.4")).toEqual({
      everyMs: 0,
      times: 1,
    });
  });
});

describe("S 라운드 기록 — 기기에 남김", () => {
  it("보내는 줄을 차례대로 덧붙이고, 끝 줄이 오면 끝난 판으로 적는다", () => {
    const kept = keptOf(["begin", "gate", "lines"]);
    expect(partsOf(kept)).toEqual(["begin", "gate", "lines"]);
    expect(kept).toMatchObject({ run: "r1", ended: false, resent: 0 });
    expect(kept.lastAt).toBe(T0 + 2_000);
    const end = sKeptWith(kept, bodyOf(4, "end"), T0 + 9_000);
    expect(end).toMatchObject({ ended: true, lastAt: T0 + 9_000 });
  });

  it("마지막 판 하나만 둔다: 새 판이 시작되면 앞 판을 지우고, 쪽을 새로 불러와 잇는 판은 이어 적는다", () => {
    const kept = keptOf(["begin", "lines"]);
    expect(partsOf(sKeptWith(kept, bodyOf(3, "resume"), T0))).toHaveLength(3);
    const next = sKeptWith(kept, bodyOf(1, "begin", {}, "r2"), T0);
    expect(next).toMatchObject({ run: "r2", rows: [{ run: "r2" }] });
  });

  it("끝난 판에 쪽 사건 줄이 더 와도 끝난 판이다", () => {
    expect(keptOf(["begin", "end", "page"])).toMatchObject({
      ...{ ended: true, run: "r1" },
    });
  });

  it("상한을 넘으면 lines 의 오래된 것부터 버리고, 처음과 끝 줄은 남기며, 버린 수를 적는다", () => {
    const parts = ["begin", "gate", "lines", "state", "lines", "rung", "end"];
    const kept = (max: number) => keptOf(parts, max, 1_000);
    expect(kept(1e9).dropped).toBe(0);
    expect(partsOf(kept(7_200))).toEqual([
      "begin",
      "gate",
      "state",
      "lines",
      "rung",
      "end",
    ]);
    expect(kept(7_200).dropped).toBe(1);
    expect(partsOf(kept(5_000))).toEqual(["begin", "state", "rung", "end"]);
    expect(partsOf(kept(3_000))).toEqual(["begin", "end"]);
    expect(kept(3_000).dropped).toBe(5);
  });

  it("상한의 처음 값은 사파리 저장소 한도(약 260만 글자)보다 넉넉히 작다", () => {
    expect(S_KEPT_MAX_CHARS).toBeLessThanOrEqual(500_000);
  });

  it("꼴이 다른 저장 글은 없는 것으로 보고, S 라운드가 아닌 몸은 남기지 않는다", () => {
    for (const raw of [null, "", "{", "[]", '{"v":1}', '{"v":0,"rows":[]}']) {
      expect(sKeptOf(raw)).toBeNull();
    }
    const kept = keptOf(["begin", "end"]);
    expect(sKeptOf(JSON.stringify(kept))).toEqual(kept);
    expect(sKeptWith(null, '{"kind":"roundD","part":"x"}', T0)).toBeNull();
    expect(sKeptWith(kept, "글", T0)).toBe(kept);
  });

  it("저장소가 비좁으면 더 줄여 담고, 아예 못 쓰면 쪽이 열려 있는 동안만 들고 다시 보낸다", async () => {
    const tight = new World();
    tight.room = 150_000;
    const page = tight.page();
    page.open(true);
    page.record(bodyOf(1, "begin"));
    for (let i = 2; i < 40; i += 1) {
      page.record(bodyOf(i, "lines", { pad: "x".repeat(7_000) }));
    }
    page.record(bodyOf(40, "end"));
    expect(partsOf(tight.kept)?.[0]).toBe("begin");
    expect(partsOf(tight.kept)?.at(-1)).toBe("end");
    expect(tight.kept?.dropped).toBeGreaterThan(0);

    const none = new World();
    none.room = 0;
    finished(none);
    expect(none.stored).toBeNull();
    await none.run(26 * MINUTE);
    expect(none.edges()).toMatchObject([{ count: 3 }, { sent: 3, failed: 0 }]);
  });
});

describe("S 라운드 기록 — 다시 보낼 때인가", () => {
  const every = 25 * MINUTE;
  it("끝난 판은 마지막으로 보낸 지 keep 분 뒤, 멈춘 판은 10분 넘게 새 줄이 없을 때부터다", () => {
    const kept = { ...keptOf(["begin", "end"]), lastAt: T0 };
    expect(sResendAt(kept, every)).toBe(T0 + every);
    expect(sResendAt({ ...kept, sentAt: T0 + DAY }, every)).toBe(
      T0 + DAY + every,
    );
    expect(sResendAt(kept, 1_000)).toBe(T0 + 1_000);
    expect(sResendAt({ ...kept, ended: false }, 1_000)).toBe(T0 + S_STALL_MS);
    expect(S_STALL_MS).toBe(10 * MINUTE);
  });
  it("다시 보내다 만 판은 잠깐 뒤 다시 보낼 수 있다(다른 탭과 겹치지 않을 만큼만 기다림)", () => {
    const kept = { ...keptOf(["begin", "end"]), lastAt: T0, resent: 1 };
    const triedAt = T0 + DAY;
    expect(sResendAt({ ...kept, triedAt }, every)).toBe(triedAt + S_TRY_MS);
  });
});

describe("S 라운드 기록 — 다시 보내는 줄", () => {
  it("원래 줄에 resent 와 다시 보낸 때만 더한다", () => {
    const row = JSON.parse(bodyOf(7, "state", { sure: true, again: null }));
    expect(sResentLineOf(row, 2, T0)).toEqual({
      ...row,
      resent: 2,
      resentAt: new Date(T0).toISOString(),
    });
  });

  it("처음과 끝에 한 줄씩 두고, 사이를 두며 차례대로 보낸다", async () => {
    const world = new World();
    finished(world);
    await world.run(25 * MINUTE - 1_000);
    expect(world.sent).toEqual([]);
    await world.run(30_000);
    expect(world.sent.map((b) => [b.part, b.seq, b.resent])).toEqual([
      ["resent", undefined, 1],
      ["begin", 1, 1],
      ["lines", 2, 1],
      ["end", 3, 1],
      ["resent", undefined, 1],
    ]);
    expect(world.sent[2]).toMatchObject({ run: "r1", t: 20 });
    expect(world.edges()).toMatchObject([
      { kind: "roundS", run: "r1", edge: "start", count: 3, ended: true },
      { edge: "end", count: 3, sent: 3, failed: 0, dropped: 0 },
    ]);
    const gaps = world.sentTimes
      .slice(1)
      .map((at, i) => at - (world.sentTimes[i] ?? 0));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(100);
    expect(world.shown.at(-1)).toBe(3);
  });

  it("못 보낸 줄이 있거나 답이 없어도 끝까지 가고 실패를 세며, 그 판은 보낸 것으로 치지 않는다", async () => {
    const world = new World();
    world.reply = (n) => (n === 3 ? false : n === 4 ? null : true);
    finished(world);
    await world.run(27 * MINUTE);
    expect(world.edges().at(-1)).toMatchObject({ sent: 1, failed: 2 });
    expect(world.kept).toMatchObject({ resent: 1, sentAt: null });
    expect(world.shown.at(-1)).toBe(1);
  });

  it("처음부터 하나도 안 가면 몇 줄 만에 그만두고 화면에 알리지 않는다", async () => {
    const world = new World();
    world.reply = () => false;
    const page = world.page();
    page.open(true);
    for (let i = 1; i < 60; i += 1) {
      page.record(bodyOf(i, i === 1 ? "begin" : i === 59 ? "end" : "note"));
    }
    await world.run(26 * MINUTE);
    expect(world.sent.length).toBeLessThan(10);
    expect(world.edges().at(-1)).toMatchObject({ sent: 0, failed: 59 });
    expect(world.shown.filter((n) => n !== null)).toEqual([]);
  });
});

describe("S 라운드 기록 — 쪽이 열려 있는 동안", () => {
  it("keep 분마다 keepn 번까지 다시 보내고, 그동안만 화면을 켜 둔다", async () => {
    const world = new World();
    const page = world.page();
    page.open(true);
    expect(world.awake).toEqual([]);
    page.record(bodyOf(1, "begin"));
    expect(world.awake).toEqual([true]);
    page.record(bodyOf(2, "end"));
    await world.run(26 * MINUTE);
    expect(world.edges()).toHaveLength(2);
    expect(world.awake).toEqual([true]);
    await world.run(5 * 60 * MINUTE);
    expect(world.edges().map((b) => b.resent)).toEqual([1, 1, 2, 2]);
    expect(world.awake).toEqual([true, false]);
  });

  it("keep=0 이면 남기기만 하고 다시 보내지 않으며 화면도 켜 두지 않는다. keepn=0 이면 저절로는 보내지 않는다", async () => {
    for (const options of [
      { everyMs: 0, times: 2 },
      { everyMs: MINUTE, times: 0 },
    ]) {
      const world = new World();
      world.options = options;
      const page = finished(world);
      await world.run(3 * 60 * MINUTE);
      expect(partsOf(world.kept)).toHaveLength(3);
      expect(world.sent).toEqual([]);
      expect(world.awake).not.toContain(true);
      page.show();
      await world.run(MINUTE);
      expect(world.edges()).toHaveLength(options.everyMs === 0 ? 0 : 2);
    }
  });

  it("가려졌다 다시 보이면 화면 켜 두기를 다시 걸고, 때가 지났으면 곧바로 한 번 보낸다", async () => {
    const world = new World();
    const page = finished(world);
    page.show();
    expect(world.awake).toEqual([true, true]);
    await world.run(MINUTE);
    expect(world.sent).toEqual([]);
    // 가려진 동안 타이머가 멈춘 것처럼 시계만 간다
    world.now += 40 * MINUTE;
    page.show();
    page.show();
    await world.run(MINUTE);
    expect(world.edges()).toHaveLength(2);
  });

  it("마지막 다시 보내기를 하는 도중에 가려졌다 보여도 다 보낼 때까지 화면 켜 두기를 놓지 않는다", async () => {
    const world = new World();
    world.options = { everyMs: 25 * MINUTE, times: 1 };
    const page = finished(world);
    await world.run(25 * MINUTE);
    expect(world.edges()).toHaveLength(1);
    page.show();
    expect(world.awake).not.toContain(false);
    await world.run(MINUTE);
    expect(world.edges()).toHaveLength(2);
    expect(world.awake.at(-1)).toBe(false);
  });

  it("망이 끊겨 못 보낸 판도 저절로는 keep 분 간격을 지켜 다시 보낸다", async () => {
    const world = new World();
    world.reply = () => false;
    finished(world);
    await world.run(49 * MINUTE);
    expect(world.edges()).toHaveLength(2);
    world.reply = () => true;
    await world.run(3 * MINUTE);
    expect(world.edges().at(-1)).toMatchObject({ resent: 2, sent: 3 });
  });

  it("도는 동안에는 오래 가려졌다 보여도 보내지 않는다", async () => {
    const world = new World();
    const page = world.page();
    page.open(true);
    page.record(bodyOf(1, "begin"));
    world.now += 3 * 60 * MINUTE;
    page.show();
    await world.run(MINUTE);
    expect(world.sent).toEqual([]);
  });

  it("쪽을 떠나며 닫으면 타이머와 화면 켜 두기를 놓고, 닫힌 뒤 온 끝 줄도 남긴다", async () => {
    const world = new World();
    const page = world.page();
    page.open(true);
    page.record(bodyOf(1, "begin"));
    page.close();
    page.record(bodyOf(2, "end"));
    await world.run(3 * 60 * MINUTE);
    expect(world.sent).toEqual([]);
    expect(world.awake.at(-1)).toBe(false);
    expect(world.kept?.ended).toBe(true);
  });
});

describe("S 라운드 기록 — 쪽을 새로 열 때", () => {
  it("끝난 판이 있고 keep 분이 지났으면 한 번 보내고, 곧바로 또 열면 보내지 않는다", async () => {
    const world = new World();
    finished(world).close();
    world.now += 24 * MINUTE;
    world.page().open(true);
    await settle();
    expect(world.sent).toEqual([]);
    const later = new World();
    finished(later).close();
    later.now += 26 * MINUTE;
    const page = later.page();
    page.open(true);
    await later.run(10_000);
    expect(later.edges()).toHaveLength(2);
    expect(later.kept?.sentAt).toBeGreaterThan(T0);
    page.close();
    later.page().open(true);
    await later.run(MINUTE);
    expect(later.edges()).toHaveLength(2);
  });

  it("끝 줄 없이 멈춘 판도 보내고, 처음 줄에 끝나지 않은 판이라고 적는다", async () => {
    const world = new World();
    const page = world.page();
    page.open(true);
    page.record(bodyOf(1, "begin"));
    page.close();
    world.now += 30 * MINUTE;
    world.page().open(true);
    await world.run(MINUTE);
    expect(world.edges()[0]).toMatchObject({ edge: "start", ended: false });
  });

  it("새로 불러와 잇는 판이 있으면 여는 때 보지 않고, 이어진 판의 끝 뒤에 보낸다", async () => {
    const world = new World();
    world.options = { everyMs: 1_000, times: 1 };
    const page = world.page();
    page.open(true);
    page.record(bodyOf(1, "begin"));
    page.close();
    world.now += 11 * MINUTE;
    const next = world.page();
    next.open(false);
    await world.run(500);
    next.record(bodyOf(2, "resume"));
    await world.run(MINUTE);
    expect(world.sent).toEqual([]);
    next.record(bodyOf(3, "end"));
    await world.run(MINUTE);
    expect(world.edges()[0]).toMatchObject({ count: 3, ended: true });
  });

  it("보내다 만 채 닫히면 다음에 열 때 처음부터 다시 보내고 번호가 이어진다", async () => {
    const world = new World();
    finished(world).close();
    world.now += 30 * MINUTE;
    const page = world.page();
    page.open(true);
    await settle();
    page.close();
    await world.run(S_TRY_MS);
    world.page().open(true);
    await world.run(MINUTE);
    expect(world.edges().map((b) => [b.edge, b.resent])).toEqual([
      ["start", 1],
      ["start", 2],
      ["end", 2],
    ]);
  });

  it("일곱 날이 지난 판은 보내지 않고 지운다", async () => {
    expect(S_KEPT_LIFE_MS).toBe(7 * DAY);
    const world = new World();
    finished(world).close();
    world.now += 7 * DAY;
    world.page().open(true);
    await world.run(MINUTE);
    expect(world.sent).toEqual([]);
    expect(world.stored).toBeNull();
  });
});

describe("S 라운드 기록 — 앞 판이 남은 채 새 판을 시작할 때", () => {
  const begin = bodyOf(1, "begin", {}, "r2");
  const old = (world: World) => world.sent.filter((b) => b.run === "r1");

  it("누름 안에서는 아무것도 보내지 않고, 저장소는 새 판이 쓰며, 앞 판은 뒤에서 resent 로 보낸다", async () => {
    const world = new World();
    const page = finished(world);
    page.record(begin);
    expect(world.sent).toEqual([]);
    expect(world.together).toEqual([true]);
    expect(world.kept).toMatchObject({ run: "r2", rows: [{ part: "begin" }] });
    page.record(bodyOf(2, "gate", {}, "r2"));
    await world.run(MINUTE);
    expect(world.sent.map((b) => [b.run, b.part, b.resent])).toEqual([
      ["r1", "resent", 1],
      ["r1", "begin", 1],
      ["r1", "lines", 1],
      ["r1", "end", 1],
      ["r1", "resent", 1],
    ]);
    expect(world.together).toEqual([true, false]);
    // 새 판의 기록과 화면 켜 두기는 그대로다
    expect(world.kept).toMatchObject({ run: "r2", resent: 0, sentAt: null });
    expect(world.kept?.rows).toHaveLength(2);
    expect(world.awake).not.toContain(false);
    page.record(bodyOf(3, "end", {}, "r2"));
    await world.run(26 * MINUTE);
    expect(world.edges().at(-1)).toMatchObject({ run: "r2", sent: 3 });
  });

  it("쪽을 열며 보내던 중이면 그것을 그만두고 다음 번호로 처음부터 다시 보낸다", async () => {
    const world = new World();
    finished(world).close();
    world.now += 30 * MINUTE;
    const page = world.page();
    page.open(true);
    await world.run(300);
    page.record(begin);
    await world.run(MINUTE);
    expect(world.edges().map((b) => [b.edge, b.resent])).toEqual([
      ["start", 1],
      ["start", 2],
      ["end", 2],
    ]);
  });

  it("앞 판을 못 보내도 새 판의 기록은 이어지고, 앞 판은 다시 해 보지 않는다", async () => {
    const world = new World();
    world.reply = () => false;
    const page = finished(world);
    page.record(begin);
    await world.run(MINUTE);
    page.record(bodyOf(2, "gate", {}, "r2"));
    await world.run(3 * 60 * MINUTE);
    expect(world.edges()).toHaveLength(2);
    expect(world.together.at(-1)).toBe(false);
    expect(world.kept?.rows).toHaveLength(2);
  });

  it("보낼 것이 없거나, 다 보낸 지 keep 분이 안 됐거나, keep=0 이거나, 일곱 날이 지났으면 보내지 않는다", async () => {
    const empty = new World();
    const sent = new World();
    const off = new World();
    off.options = { everyMs: 0, times: 2 };
    const late = new World();
    const pages = [empty.page(), finished(sent), finished(off), finished(late)];
    pages[0]?.open(true);
    await sent.run(26 * MINUTE);
    expect(sent.edges()).toHaveLength(2);
    late.now += S_KEPT_LIFE_MS;
    for (const page of pages) page.record(begin);
    for (const world of [empty, sent, off, late]) {
      await world.run(MINUTE);
      expect(world.together).toEqual([]);
      expect(old(world)).toHaveLength(world === sent ? 5 : 0);
    }
  });

  it("앞 판을 보내는 사이 새 판을 멈추고 또 시작해도 두 판이 모두 나간다", async () => {
    const world = new World();
    const page = finished(world);
    page.record(begin);
    page.record(bodyOf(2, "end", {}, "r2"));
    page.record(bodyOf(1, "begin", {}, "r3"));
    await world.run(MINUTE);
    const ends = world.edges().filter((b) => b.edge === "end");
    expect(ends.map((b) => [b.run, b.sent]).sort()).toEqual([
      ["r1", 3],
      ["r2", 2],
    ]);
    expect(world.together).toEqual([true, true, false]);
  });

  it("쪽을 떠나면 앞 판 보내기도 그만둔다", async () => {
    const world = new World();
    const page = finished(world);
    page.record(begin);
    page.close();
    await world.run(MINUTE);
    expect(world.sent).toEqual([]);
  });
});

describe("S 라운드 기록 — 브라우저 잇기", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("저장소가 던져도(개인 정보 보호 모드) 읽기는 없음, 쓰기는 거짓이고 던지지 않는다", () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("SecurityError");
      },
    });
    const store = keepStore();
    expect(store.read()).toBeNull();
    expect(store.write("{}")).toBe(false);
    expect(() => store.clear()).not.toThrow();
  });

  it("러너가 보내는 줄은 서버로 보내기 전에 기기에 남기고, 남기다 던져도 보낸다", () => {
    vi.stubGlobal("window", {});
    const order: string[] = [];
    const deps = runnerDeps(
      () => ({
        createRecognition: () => null,
        speech: () => null,
        env: () => null,
        send: () => order.push("보냄"),
      }),
      {
        wake: () => undefined,
        record: () => {
          order.push("남김");
          throw new Error("가득 참");
        },
      },
    );
    deps.send("{}", () => undefined);
    expect(order).toEqual(["남김", "보냄"]);
  });

  describe("화면 켜 두기", () => {
    let requests = 0;
    let released = 0;
    beforeEach(() => {
      requests = 0;
      released = 0;
      vi.stubGlobal("navigator", {
        wakeLock: {
          request: async () => {
            requests += 1;
            return {
              release: async () => {
                released += 1;
              },
            };
          },
        },
      });
    });
    it("점검이 놓아도 다시 보내기가 잡고 있으면 풀지 않고, 둘 다 놓으면 푼다", async () => {
      const wake = wakeKeeper();
      wake("run", true);
      wake("keep", true);
      await settle();
      expect(requests).toBe(1);
      wake("run", false);
      await settle();
      expect(released).toBe(0);
      wake("keep", false);
      await settle();
      expect(released).toBe(1);
    });
    it("다시 보내기가 잡은 채 점검이 시작하면(시작 누름) 새로 건다", async () => {
      const wake = wakeKeeper();
      wake("keep", true);
      await settle();
      wake("run", true);
      await settle();
      expect([requests, released]).toEqual([2, 1]);
    });
    it("같은 쪽이 다시 부르면(가려졌다 보임) 새로 건다", async () => {
      const wake = wakeKeeper();
      wake("keep", true);
      await settle();
      wake("keep", true);
      await settle();
      expect([requests, released]).toEqual([2, 1]);
    });
  });
});
