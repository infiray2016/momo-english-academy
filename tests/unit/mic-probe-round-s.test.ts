// 마이크 점검 쪽 'S 라운드'(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-s — 혼자 도는 점검). 한 번 누른 뒤 누름 없이 도는 것 · 소리가 없으면
// 기다리는 것 · 무음 상태 알아채기와 앞 열 번 · 되살림 차례 · 새로 불러온 뒤 잇기 · 모든 길에서 마이크 놓기 · 들은 글이 기록에 없는 것을 덮는다.
// 가짜 인식 · 가짜 읽기 · 가짜 마이크 · 가짜 시계로 돌린다(실제 무음 상태는 요청자 iPad 에서만 생긴다).
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  discardSessionFrom,
  discardSettingsFrom,
} from "@/core/speech/discard-settings";
import { type ListenOutcome, speechSettingsFrom } from "@/core/speech/listen";
import type {
  DiscardCallbacks,
  ListenCallbacks,
  SpeakOutcome,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import type { DMeasure } from "../../src/app/dev/mic-probe/d-round";
import { fitsLogBody } from "../../src/app/dev/mic-probe/probe-log";
import {
  S_TEXT,
  sStatusText,
  sSummaryText,
} from "../../src/app/dev/mic-probe/probe-text";
import { SKeeper, sKeepOptionsOf } from "../../src/app/dev/mic-probe/s-keep";
import {
  chatPort,
  lessonPort,
  openHold,
  S_RUNGS,
  S_SAVE_FRESH_MS,
  type SArm,
  type SOptions,
  type SPort,
  type SPortTurn,
  SRunner,
  type SRunnerDeps,
  type SView,
  sOptionsOf,
  sSavedOf,
} from "../../src/app/dev/mic-probe/s-round";
import { runnerDeps, SSection } from "../../src/app/dev/mic-probe/s-section";
import type { RoundRecognition } from "../../src/app/dev/mic-probe/w-round";
import { testSettingValues } from "../fixtures/settings";

vi.mock("client-only", () => ({}));
/** 화면 몫이 만드는 음성 접점을 시험의 가짜로 바꾼다. */
const browser = vi.hoisted(() => ({
  create: (_onTrace: unknown): unknown => null,
}));
vi.mock("@/lib/speech/browser", () => ({
  createBrowserSpeech: ({ onTrace }: { onTrace: unknown }) =>
    browser.create(onTrace),
}));

/** 가짜 인식이 듣는 글. 기록 어디에도 나오면 안 된다. */
const SECRET = "zebra crossing";

/** 듣기 하나가 어떻게 끝나는가: 들림 · 무음(audiostart 만) · 아무 알림 없음 · 마이크 거절. */
type Mode = "heard" | "silent" | "mute" | "denied";

class World {
  now = 0;
  private id = 0;
  private timers = new Map<number, { at: number; fn: () => void }>();
  /** 지금 듣기의 꼴. 듣기마다 부른다. */
  mode: (listen: number) => Mode = () => "heard";
  /** 직접 입력에 들어오는 소리 크기. */
  peak: (echo: "on" | "off") => number | null = () => 0.2;
  /** 기기 음성을 읽으면 시작 알림이 오는가. */
  readable = true;
  starts = 0;
  openMics = 0;
  maxOpenMics = 0;
  continuous: boolean[] = [];
  objects: number[] = [];
  aborts = 0;
  spoken: string[] = [];
  bodies: Record<string, unknown>[] = [];
  raw: string[] = [];
  sendOk = true;
  views: SView[] = [];
  reloads: string[] = [];
  canReload = true;
  /** 저장 열쇠에 남은 글(새로 불러온 쪽이 혼자 이어 갈 근거). */
  saved: string | null = null;
  audioRenewed = 0;
  audioRuns = true;
  directs = 0;
  /** 있으면 접점이 차례 뒤에 버림을 열어 두고, leave 뒤 이만큼 지나야 닫는다(그동안 마이크 하나가 열려 있다). */
  lingerMs = 0;
  /** 접점의 차례가 끝나지 않는다. */
  portStuck = false;
  unlocks = 0;
  awake: boolean[] = [];
  ports = new Map<SArm, FakeTurnPort>();
  withPorts = true;

  later = (fn: () => void, ms: number) => {
    this.id += 1;
    this.timers.set(this.id, { at: this.now + ms, fn });
    return this.id;
  };
  cancelLater = (id: number) => {
    this.timers.delete(id);
  };
  /** 시계를 ms 만큼 돌린다. until 이 참이면 멈춘다. */
  async run(ms: number, until: () => boolean = () => false) {
    const end = this.now + ms;
    await settle();
    while (!until()) {
      const next = [...this.timers].sort(
        ([a, x], [b, y]) => x.at - y.at || a - b,
      )[0];
      if (next === undefined || next[1].at > end) {
        this.now = end;
        return;
      }
      this.timers.delete(next[0]);
      this.now = next[1].at;
      next[1].fn();
      await settle();
    }
  }
  open() {
    this.openMics += 1;
    this.maxOpenMics = Math.max(this.maxOpenMics, this.openMics);
    let open = true;
    return () => {
      if (open) this.openMics -= 1;
      open = false;
    };
  }

  recognition = (): RoundRecognition => {
    const world = this;
    const object = world.id++ * 1000;
    let run = 0;
    let close = () => {};
    let mode: Mode = "heard";
    const rec: RoundRecognition = {
      lang: "",
      continuous: false,
      interimResults: false,
      maxAlternatives: 1,
      start() {
        world.starts += 1;
        world.objects.push(object);
        world.continuous.push(rec.continuous);
        mode = world.mode(world.starts);
        run += 1;
        const mine = run;
        const at = (ms: number, fn: () => void) =>
          world.later(() => {
            if (run === mine) fn();
          }, ms);
        const finish = () => {
          run += 1;
          close();
          rec.onend?.();
        };
        if (mode === "denied") {
          at(5, () => {
            rec.onerror?.({ error: "not-allowed" });
            finish();
          });
          return;
        }
        close = world.open();
        if (mode === "mute") return;
        at(20, () => rec.onaudiostart?.());
        if (mode === "heard") {
          at(200, () => rec.onsoundstart?.());
          at(210, () => rec.onspeechstart?.());
          at(600, () =>
            rec.onresult?.({
              resultIndex: 0,
              results: [
                { isFinal: true, length: 1, 0: { transcript: SECRET } },
              ],
            } as never),
          );
        }
        if (!rec.continuous) at(mode === "heard" ? 1_500 : 6_000, finish);
      },
      stop() {
        if (mode === "mute") return;
        const mine = run;
        world.later(() => {
          if (run !== mine) return;
          run += 1;
          close();
          rec.onend?.();
        }, 100);
      },
      abort() {
        world.aborts += 1;
        run += 1;
        close();
      },
      onaudiostart: null,
      onsoundstart: null,
      onspeechstart: null,
      onspeechend: null,
      onsoundend: null,
      onaudioend: null,
      onresult: null,
      onerror: null,
      onend: null,
    };
    return rec;
  };

  deps(): SRunnerDeps {
    return {
      now: () => this.now,
      later: this.later,
      cancelLater: this.cancelLater,
      wall: () => 1_000_000 + this.now,
      rate: 0.85,
      createRecognition: this.recognition,
      speech: () => ({
        state: () => ({ speaking: false, pending: false }),
        cancel: () => undefined,
        speak: (options, on) => {
          this.spoken.push(options.text);
          if (!this.readable) return;
          this.later(() => on.start("기본"), 10);
          this.later(() => on.end(), 800);
        },
      }),
      direct: (echo, on) => {
        this.directs += 1;
        const close = this.open();
        const live = this.later(() => on.live(), 10);
        const done = this.later(() => {
          close();
          on.done(measureOf(this.peak(echo)));
        }, 3_000);
        return () => {
          this.cancelLater(live);
          this.cancelLater(done);
          close();
        };
      },
      hold: (done) => {
        const close = this.open();
        const level = (on: Parameters<SRunnerDeps["direct"]>[1]) => {
          const live = this.later(() => on.live(), 10);
          const end = this.later(() => on.done(measureOf(0.3)), 3_000);
          return () => {
            this.cancelLater(live);
            this.cancelLater(end);
          };
        };
        const id = this.later(() => done({ release: close, level }), 50);
        return () => {
          this.cancelLater(id);
          close();
        };
      },
      renewAudio: (done) => {
        this.audioRenewed += 1;
        const id = this.later(() => done(this.audioRuns), 300);
        return () => this.cancelLater(id);
      },
      port: (arm) => {
        if (!this.withPorts) return null;
        const port = new FakeTurnPort(this);
        this.ports.set(arm, port);
        return port;
      },
      unlock: () => {
        this.unlocks += 1;
      },
      awake: (on) => {
        this.awake.push(on);
      },
      reload: (state) => {
        if (!this.canReload) return false;
        this.reloads.push(state);
        this.saved = state;
        return true;
      },
      forget: () => {
        this.saved = null;
      },
      env: () => ({ device: "iPad" }),
      send: (body, reply) => {
        this.raw.push(body);
        this.bodies.push(JSON.parse(body));
        reply(this.sendOk);
      },
    };
  }
  runner(options: Partial<SOptions> = {}, saved?: string) {
    return new SRunner(
      this.deps(),
      (view) => this.views.push(view),
      saved === undefined
        ? { ...sOptionsOf(""), ...options }
        : (sSavedOf(saved, 0) ?? expect.unreachable("저장한 상태를 못 읽음")),
    );
  }
  get view() {
    return this.views.at(-1);
  }
  parts(part: string) {
    return this.bodies.filter((b) => b.part === part);
  }
  /** 보낸 듣기 줄(칸 이름을 붙여). */
  lines(): Record<string, unknown>[] {
    return this.parts("lines").flatMap((b) => {
      const keys = String(b.keys).split(",");
      return (b.lines as unknown[][]).map((row) =>
        Object.fromEntries(keys.map((key, i) => [key, row[i]])),
      );
    });
  }
}

/** 갈래 나 · 다의 접점 가짜: 읽고 듣기 하나를 연다. */
class FakeTurnPort implements SPort {
  turns = 0;
  left = 0;
  disposed = false;
  unlocked = 0;
  /** 차례 뒤에 열어 둔 버림의 닫기. */
  private discard: (() => void) | null = null;
  constructor(private readonly world: World) {}
  unlock() {
    this.unlocked += 1;
  }
  turn(_input: SPortTurn, done: Parameters<SPort["turn"]>[1]) {
    this.turns += 1;
    this.world.starts += 1;
    const heard = this.world.mode(this.world.starts) === "heard";
    this.discard?.();
    this.discard = null;
    const close = this.world.open();
    const startAt = this.world.now;
    if (this.world.portStuck) return close;
    const id = this.world.later(() => {
      close();
      if (this.world.lingerMs > 0) this.discard = this.world.open();
      done({
        read: true,
        over: false,
        failed: null,
        listens: [
          {
            startAt,
            endAt: this.world.now,
            asMs: 20,
            soundMs: heard ? 200 : null,
            speechMs: heard ? 210 : null,
            resultMs: heard ? 600 : null,
            len: heard ? 14 : 0,
            error: null,
            by: "button",
            openMs: 3_500,
            durMs: 4_000,
            heard: heard ? "heard" : "silent",
            pre: [15],
          },
        ],
      });
    }, 4_000);
    return () => {
      this.world.cancelLater(id);
      close();
    };
  }
  leave(done: () => void) {
    this.left += 1;
    if (this.discard === null) {
      done();
      return;
    }
    this.world.later(() => {
      this.discard?.();
      this.discard = null;
      done();
    }, this.world.lingerMs);
  }
  dispose() {
    this.disposed = true;
    this.discard?.();
    this.discard = null;
  }
}

const measureOf = (peak: number | null): DMeasure => ({
  peak,
  avg: peak === null ? null : peak / 4,
  frames: 60,
  applied: true,
  readyState: "live",
  muted: false,
  ctx: "running",
  error: peak === null ? "permission-wait" : null,
});
async function settle() {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}
const MINUTE = 60_000;
const ONLY_GA: Partial<SOptions> = { arms: ["ga"], src: "out" };

describe("S 라운드 — 주소의 물음표 값", () => {
  it("없으면 30분쯤 도는 기본값이고, 갈래 넷을 모두 돈다", () => {
    expect(sOptionsOf("")).toEqual({
      arms: ["ga", "na", "da", "ra"],
      size: 10,
      minutes: 30,
      holdMs: 3_500,
      shortMs: 300,
      longMs: 4_000,
      src: "auto",
    });
  });
  it("값을 바꿀 수 있고, 모르는 갈래 · 너무 크거나 작은 값 · 글은 받지 않는다", () => {
    expect(
      sOptionsOf(
        "?arms=ra,ga,xx,ga&n=3&min=5&hold=100&short=0&long=9000&src=self",
      ),
    ).toEqual({
      arms: ["ra", "ga"],
      size: 3,
      minutes: 5,
      holdMs: 2_500,
      shortMs: 0,
      longMs: 9_000,
      src: "self",
    });
    expect(sOptionsOf("?arms=xx&n=abc&min=99999&src=zz")).toMatchObject({
      arms: ["ga", "na", "da", "ra"],
      size: 10,
      minutes: 240,
      src: "auto",
    });
  });
});

describe("S 라운드 — 한 번 누른 뒤 혼자 돈다", () => {
  it("누름 하나로 갈래 넷을 묶음씩 돌며 정한 시간까지 되풀이하고, 요약을 보낸 뒤 끝난다", async () => {
    const world = new World();
    const runner = world.runner({ size: 3, minutes: 5 });
    runner.start();
    // 첫 인식은 누름과 같은 호출 안에서 연다
    expect(world.starts).toBe(1);
    expect(world.unlocks).toBe(1);
    await world.run(10 * MINUTE, () => world.view?.step === "done");
    expect(world.unlocks).toBe(1);
    const lines = world.lines();
    expect(lines.filter((l) => l.where !== "gate").length).toBeGreaterThan(30);
    expect(lines.slice(2, 14).map((l) => l.where)).toEqual([
      ...["ga", "ga", "ga", "na", "na", "na"],
      ...["da", "da", "da", "ra", "ra", "ra"],
    ]);
    // 틈은 짧게 · 길게 섞인다
    const gaps = lines
      .filter((l) => l.where === "ga")
      .map((l) => Number(l.gap));
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(3_000);
    const end = world.parts("end");
    expect(end).toHaveLength(1);
    expect(end[0]).toMatchObject({ end: "done", states: 0 });
    const counted = Object.values(
      end[0]?.arms as Record<string, number[]>,
    ).reduce((sum, [tried]) => sum + (tried ?? 0), 0);
    expect(counted).toBe(lines.filter((l) => l.where !== "gate").length);
    expect(world.view?.summary).toMatchObject({ end: "done", states: 0 });
    expect(world.openMics).toBe(0);
    expect(world.maxOpenMics).toBe(1);
    expect(world.awake).toEqual([true, false]);
  });

  it("앞 판의 기록이 남아 있어도 같은 누름 안에서 시작하고, 그것을 보내든 못 보내든 새 판은 똑같이 돈다", async () => {
    const start = async (old: boolean, ok: boolean) => {
      const world = new World();
      const oldBody = (seq: number, part: string) =>
        JSON.stringify({ kind: "roundS", part, run: "old", seq });
      let stored: string | null = null;
      const deps = world.deps();
      const post = deps.send;
      const send: SRunnerDeps["send"] = (body, reply) =>
        post(body, (sent) => reply(body.includes("resent") ? ok : sent));
      const keeper = new SKeeper({
        ...deps,
        options: () => sKeepOptionsOf("?keepn=0"),
        store: {
          read: () => stored,
          write: (raw) => {
            stored = raw;
            return true;
          },
          clear: () => {
            stored = null;
          },
        },
        send,
        awake: () => expect.unreachable("화면 켜 두기에 닿음"),
        shown: () => undefined,
        together: () => undefined,
      });
      keeper.open(true);
      if (old) {
        for (const [i, part] of ["begin", "lines", "end"].entries()) {
          keeper.record(oldBody(i + 1, part));
        }
      }
      const runner = new SRunner(
        {
          ...deps,
          send: (body, reply) => {
            keeper.record(body);
            send(body, reply);
          },
        },
        (view) => world.views.push(view),
        { ...sOptionsOf(""), ...ONLY_GA, minutes: 3 },
      );
      runner.start();
      expect([world.unlocks, world.starts]).toEqual([1, 1]);
      expect(world.bodies.map((b) => b.part)).toEqual(["begin"]);
      await world.run(10 * MINUTE, () => world.view?.step === "done");
      return {
        resent: world.bodies.filter((b) => "resent" in b),
        own: world.bodies.filter((b) => !("resent" in b)),
        ...{ awake: world.awake, starts: world.starts, views: world.views },
      };
    };
    const alone = await start(false, true);
    expect(alone.resent).toEqual([]);
    for (const ok of [true, false]) {
      const both = await start(true, ok);
      expect(both.resent.map((b) => [b.run, b.part])).toEqual([
        ["old", "resent"],
        ["old", "begin"],
        ["old", "lines"],
        ["old", "end"],
        ["old", "resent"],
      ]);
      expect({ ...both, resent: [] }).toEqual(alone);
    }
  });

  it("줄은 열 번쯤마다 묶어 상한 안으로 보내고, 줄마다 갈래 · 번째 · 시간 · 알림 · 끝난 꼴 · 길이가 있다", async () => {
    const world = new World();
    world.runner({ ...ONLY_GA, minutes: 3 }).start();
    await world.run(5 * MINUTE, () => world.view?.step === "done");
    const sizes = world
      .parts("lines")
      .map((b) => (b.lines as unknown[]).length);
    expect(Math.max(...sizes)).toBe(10);
    expect(world.raw.every(fitsLogBody)).toBe(true);
    expect(world.lines().at(2)).toMatchObject({
      n: 3,
      where: "ga",
      i: 1,
      read: true,
      src: "out",
      as: 20,
      sound: 200,
      speech: 210,
      result: 600,
      len: SECRET.length,
      err: null,
      by: "cap",
      heard: "heard",
    });
  });

  it("인식이 들은 글은 보낸 기록 · 화면 · 저장하는 진행 상태 어디에도 없다", async () => {
    const world = new World();
    world.mode = (n) => (n < 8 ? "heard" : "silent");
    world.runner(ONLY_GA).start();
    await world.run(20 * MINUTE, () => world.reloads.length > 0);
    expect(world.reloads).toHaveLength(1);
    const all = [...world.raw, ...world.reloads, JSON.stringify(world.views)];
    for (const text of all) expect(text).not.toContain("zebra");
  });

  it("갈래 라(끊지 않는 듣기)는 continuous 를 끄고 stop · abort 를 부르지 않는다", async () => {
    const world = new World();
    world.runner({ arms: ["ra"], src: "out", minutes: 1 }).start();
    await world.run(3 * MINUTE, () => world.view?.step === "done");
    expect(world.continuous.slice(2).every((c) => !c)).toBe(true);
    const lines = world.lines().filter((l) => l.where === "ra");
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.every((l) => l.by === "self")).toBe(true);
    expect(world.aborts).toBe(0);
  });

  it("수업 접점을 쓸 수 없으면 그 갈래를 비워 두고 까닭을 남기며 나머지를 돈다", async () => {
    const world = new World();
    world.withPorts = false;
    world.runner({ size: 2, minutes: 2 }).start();
    await world.run(5 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("note").map((b) => [b.note, b.arm])).toEqual([
      ["no-port", "na"],
      ["no-port", "da"],
    ]);
    const arms = new Set(world.lines().map((l) => l.where));
    expect(arms).toEqual(new Set(["gate", "ga", "ra"]));
  });

  it("보내기가 실패해도 멈추지 않고, 다음 묶음에 실패 수를 싣는다", async () => {
    const world = new World();
    world.sendOk = false;
    world.runner({ ...ONLY_GA, minutes: 3 }).start();
    await world.run(5 * MINUTE, () => world.view?.step === "done");
    expect(world.view?.step).toBe("done");
    expect(world.bodies.map((b) => b.failed)).toEqual(
      world.bodies.map((_, i) => i),
    );
  });
});

describe("S 라운드 — 소리가 들리는지 먼저 잰다", () => {
  it("소리가 없으면 안내를 보이고 기다리며 본 되풀이로 가지 않고, 소리가 들어오면 스스로 시작한다", async () => {
    const world = new World();
    world.mode = () => "silent";
    world.peak = () => 0.0001;
    world.runner().start();
    await world.run(5 * MINUTE);
    expect(world.view).toMatchObject({ step: "gate", selfOff: true });
    expect(sStatusText(world.view as SView)).toContain(S_TEXT.playOutside);
    world.mode = () => "heard";
    world.peak = () => 0.2;
    await world.run(MINUTE);
    expect(world.view?.step).toBe("loop");
    expect(world.lines().some((l) => l.where === "ga")).toBe(true);
    expect(world.parts("state")).toHaveLength(0);
  });

  it("바깥 소리가 없을 때 스스로 내는 소리를 세 번 재고, 들리면 그것을 쓰고 기록에 적는다", async () => {
    const world = new World();
    world.peak = () => 0.0001;
    // 스스로 읽는 동안만 들린다
    world.mode = () => "silent";
    const runner = world.runner({ arms: ["ga"], minutes: 2 });
    runner.start();
    await world.run(5 * MINUTE, () => world.view?.step === "self");
    world.mode = () => "heard";
    await world.run(MINUTE, () => world.view?.step === "loop");
    expect(world.parts("self")[0]).toMatchObject({
      heard: 3,
      tried: 3,
      use: true,
    });
    await world.run(5 * MINUTE, () => world.view?.step === "done");
    const loop = world.lines().filter((l) => l.where === "ga");
    expect(loop.length).toBeGreaterThan(3);
    expect(loop.every((l) => l.src === "self")).toBe(true);
  });

  it("스스로 내는 소리가 안 들리면 쓰지 않는다고 기록에 적는다", async () => {
    const world = new World();
    world.mode = () => "silent";
    world.peak = () => 0.0001;
    world.runner().start();
    await world.run(3 * MINUTE);
    expect(world.parts("self")).toMatchObject([
      { heard: 0, tried: 3, use: false },
    ]);
  });

  it("인식은 듣는데 직접 입력을 못 쟀으면(허락을 늦게 누름) 두 번까지 더 재고, 그래도 못 재면 그대로 시작한다", async () => {
    const world = new World();
    let measured = 0;
    world.peak = () => (++measured === 1 ? null : 0.2);
    world.runner(ONLY_GA).start();
    await world.run(MINUTE, () => world.view?.step === "loop");
    expect(world.parts("gate").map((b) => b.pass)).toEqual([false, true]);

    const never = new World();
    never.peak = () => null;
    never.runner(ONLY_GA).start();
    await never.run(2 * MINUTE, () => never.view?.step === "loop");
    expect(never.parts("gate").map((b) => b.pass)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("마이크 직접 입력이 거절되면 소리를 틀어 달라는 글 대신 마이크 허용이 필요하다고 보이고, 허용되면 되돌린다", async () => {
    for (const code of ["NotAllowedError", "SecurityError"]) {
      const world = new World();
      world.mode = () => "silent";
      let refused = true;
      const deps = world.deps();
      const open = deps.direct;
      deps.direct = (echo, on) =>
        open(echo, {
          ...on,
          done: (m) =>
            on.done(refused ? { ...measureOf(null), error: code } : m),
        });
      world.peak = () => 0;
      new SRunner(deps, (view) => world.views.push(view), {
        ...sOptionsOf(""),
        ...ONLY_GA,
      }).start();
      await world.run(MINUTE);
      const text = () => sStatusText(world.view as SView);
      expect(world.view?.step).toBe("gate");
      expect(text()).toBe(S_TEXT.allowMic);
      refused = false;
      await world.run(MINUTE);
      expect(text()).toBe(S_TEXT.playOutside);
    }
  });

  it("끝내 소리가 없으면 30분 뒤 까닭을 적고 끝내며 마이크를 놓는다", async () => {
    const world = new World();
    world.mode = () => "silent";
    world.peak = () => 0.0001;
    world.runner().start();
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("end")).toMatchObject([{ end: "no-sound" }]);
    expect(world.openMics).toBe(0);
  });

  it("기다린 시간은 되풀이하는 시간에서 뺀다", async () => {
    const world = new World();
    world.mode = () => "silent";
    world.peak = () => 0.0001;
    world.runner({ ...ONLY_GA, minutes: 2 }).start();
    await world.run(10 * MINUTE);
    world.mode = () => "heard";
    await world.run(MINUTE);
    expect(world.view?.step).toBe("loop");
  });
});

/** 문턱을 지난 뒤 n 번째 듣기부터 무음 상태가 되고, 살리는 방법(rung)을 쓰면 풀리는 세상. */
function deadFrom(world: World, first: number, revive: () => boolean) {
  world.mode = (n) => (n >= first && !revive() ? "silent" : "heard");
}

describe("S 라운드 — 무음 상태를 알아채고 되살린다", () => {
  it("이어서 두 번 못 듣고 직접 입력에는 소리가 있으면 무음 상태로 적고, 바로 앞 열 번과 직접 입력 켬 · 끔을 남긴다", async () => {
    const world = new World();
    deadFrom(world, 15, () => false);
    world.runner(ONLY_GA).start();
    await world.run(20 * MINUTE, () => world.parts("state").length > 0);
    const state = world.parts("state")[0] ?? expect.unreachable();
    expect(state).toMatchObject({
      where: "ga",
      how: "silent",
      sure: true,
      n: 16,
      on: { level: "sound", peak: 0.2 },
      off: { level: "sound", peak: 0.2 },
    });
    const before = state.before as unknown[][];
    expect(before).toHaveLength(10);
    expect(before.map((row) => row[0])).toEqual([
      5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    ]);
    expect((state.missed as unknown[][]).map((row) => row[0])).toEqual([
      15, 16,
    ]);
  });

  it("직접 입력도 조용하면 소리가 끊긴 것일 수 있다고(sure 거짓) 적는다", async () => {
    const world = new World();
    deadFrom(world, 10, () => false);
    world.peak = () => (world.starts >= 10 ? 0 : 0.2);
    world.runner(ONLY_GA).start();
    await world.run(20 * MINUTE, () => world.parts("state").length > 0);
    expect(world.parts("state")[0]).toMatchObject({
      sure: false,
      on: { level: "silent" },
      off: { level: "silent" },
    });
  });

  it("도는 판의 줄에는 resent · resentAt 칸이 없다(다시 보낸 줄의 표지라 겹치면 원래 값을 덮는다)", async () => {
    const world = new World();
    deadFrom(world, 6, () => false);
    world.runner({ ...ONLY_GA, minutes: 20 }).start();
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    expect(new Set(world.bodies.map((b) => b.part))).toEqual(
      new Set([
        "begin",
        "gate",
        "lines",
        "state",
        "rung",
        "dead",
        "watch",
        "end",
      ]),
    );
    expect(
      world.bodies.filter((b) => "resent" in b || "resentAt" in b),
    ).toEqual([]);
  });

  it("한 번 못 들은 것은 무음 상태로 보지 않는다", async () => {
    const world = new World();
    world.mode = (n) => (n % 5 === 0 ? "silent" : "heard");
    world.runner({ ...ONLY_GA, minutes: 3 }).start();
    await world.run(5 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("state")).toHaveLength(0);
  });

  it("수업 코드 갈래는 수업이 스스로 되살릴 기회를 주려고 세 번 이어져야 무음 상태로 본다", async () => {
    const world = new World();
    deadFrom(world, 5, () => false);
    world.runner({ arms: ["na"], src: "out" }).start();
    await world.run(20 * MINUTE, () => world.parts("state").length > 0);
    expect(world.parts("state")[0]).toMatchObject({ where: "na", n: 7 });
  });

  it("시작 알림조차 없는 듣기가 세 번 이어져도 멈추지 않고 같은 길로 간다", async () => {
    const world = new World();
    world.mode = (n) => (n >= 6 ? "mute" : "heard");
    world.runner(ONLY_GA).start();
    await world.run(20 * MINUTE, () => world.parts("state").length > 0);
    expect(world.parts("state")[0]).toMatchObject({ how: "other", n: 8 });
    expect(world.openMics).toBeLessThanOrEqual(1);
  });

  it("되살림을 정한 차례로 하나씩, 시도마다 듣기 두 번으로 재고 마지막에 쪽을 새로 불러온다", async () => {
    const world = new World();
    deadFrom(world, 10, () => false);
    world.runner(ONLY_GA).start();
    await world.run(30 * MINUTE, () => world.reloads.length > 0);
    expect(S_RUNGS).toEqual([
      "same",
      "new",
      "direct",
      "hold",
      "natural",
      "audio",
      "rest45",
      "rest90",
      "reload",
    ]);
    const rungs = world.parts("rung");
    expect(rungs.map((b) => b.rung)).toEqual(S_RUNGS.slice(0, -1));
    expect(rungs.every((b) => b.alive === false)).toBe(true);
    expect(rungs.map((b) => b.heard)).toEqual(rungs.map(() => [false, false]));
    // same 은 같은 객체를 다시 열고, new 는 객체를 새로 만든다
    const start = world.objects.length - 8 * 2;
    const [a, b, c, d] = world.objects.slice(start, start + 4);
    expect(a).toBe(b);
    // same 바로 앞은 확인 듣기(새 객체)이고, 다시 여는 것은 무음이 된 그 객체다
    const [dead, check] = world.objects.slice(start - 2, start);
    expect(a).toBe(dead);
    expect(check).not.toBe(dead);
    expect(new Set([a, c, d]).size).toBe(3);
    expect(world.audioRenewed).toBe(1);
    // 새로 불러오기 전에 마이크를 모두 놓는다
    expect(world.openMics).toBe(0);
  });

  it("마이크를 연 채 듣는 되살림에서만 마이크와 인식이 함께 열리고, 끝나면 둘 다 닫힌다", async () => {
    const world = new World();
    deadFrom(world, 6, () => world.maxOpenMics > 1);
    world.runner(ONLY_GA).start();
    await world.run(20 * MINUTE, () => world.parts("rung").length === 4);
    expect(world.parts("rung").at(-1)).toMatchObject({
      rung: "hold",
      alive: true,
    });
    expect(world.maxOpenMics).toBe(2);
    expect(world.openMics).toBeLessThanOrEqual(1);
  });

  it("살아나면 그 방법을 적고, 같은 갈래를 처음부터 한 번 더 돈 뒤 다음 갈래로 간다", async () => {
    const world = new World();
    deadFrom(world, 5, () => world.audioRenewed > 0);
    world
      .runner({ arms: ["ga", "ra"], size: 4, src: "out", minutes: 8 })
      .start();
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    const rungs = world.parts("rung");
    expect(rungs.at(-1)).toMatchObject({ rung: "audio", alive: true });
    const loop = world
      .lines()
      .filter((l) => l.where === "ga" || l.where === "ra");
    // 셋째 · 넷째가 못 들음(그 뒤 되살림) → 가를 1번부터 네 번 → 라
    expect(loop.slice(0, 9).map((l) => `${l.where}${l.i}`)).toEqual([
      ...["ga1", "ga2", "ga3", "ga4"],
      ...["ga1", "ga2", "ga3", "ga4", "ra1"],
    ]);
    expect(world.parts("end")[0]).toMatchObject({
      states: 1,
      sure: 1,
      list: [{ where: "ga", back: "audio" }],
      rungs: { same: [1, 0], audio: [1, 1] },
    });
    expect(world.view?.summary?.arms.ga).toEqual([expect.any(Number), 2, 0]);
  });

  it("확인 듣기(새 객체, 직접 입력을 열기 전)가 들리면 거짓 무음으로 적고, 되살림 없이 같은 묶음을 이어 돈다", async () => {
    const world = new World();
    world.mode = (n) => (n === 8 || n === 9 ? "silent" : "heard");
    world.runner({ ...ONLY_GA, minutes: 3 }).start();
    await world.run(20 * MINUTE, () => world.parts("state").length > 0);
    // 직접 입력은 소리 재기에서 연 한 번뿐이다
    expect(world.directs).toBe(1);
    expect(world.objects[9]).not.toBe(world.objects[8]);
    const state = world.parts("state")[0] ?? expect.unreachable();
    expect(state).toMatchObject({
      ...{ where: "ga", how: "silent", n: 9, alive: true },
      ...{ sure: null, on: null, off: null, again: null },
    });
    expect((state.missed as unknown[][]).map((row) => row[0])).toEqual([8, 9]);
    expect((state.before as unknown[][]).at(-1)?.[0]).toBe(7);
    const heardAt = String(state.keys).split(",").indexOf("heard");
    expect((state.check as unknown[])[heardAt]).toBe("heard");
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("rung")).toHaveLength(0);
    expect(
      world
        .lines()
        .slice(8, 11)
        .map((l) => `${l.where}${l.i}`),
    ).toEqual(["ga7", "check1", "ga8"]);
    const end = world.parts("end")[0] ?? expect.unreachable();
    expect(end).toMatchObject({
      ...{ end: "done", states: 0, falses: 1 },
      list: [{ where: "ga", n: 9, sure: null, back: "check" }],
    });
    expect(world.view?.states).toBe(0);
  });

  it("묶음의 끝에서 거짓 무음이 나면 다음 갈래로 간다", async () => {
    const world = new World();
    world.mode = (n) => (n === 5 || n === 6 ? "silent" : "heard");
    world
      .runner({ arms: ["ga", "ra"], size: 4, src: "out", minutes: 3 })
      .start();
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    expect(
      world
        .lines()
        .slice(2, 9)
        .map((l) => `${l.where}${l.i}`),
    ).toEqual(["ga1", "ga2", "ga3", "ga4", "check1", "ra1", "ra2"]);
  });

  it("확인 듣기는 갈래와 상관없이 보호 없는 꼴로 기본 시간만큼 열고, 접점의 버림이 다 닫힌 뒤에 연다", async () => {
    const world = new World();
    world.lingerMs = 700;
    deadFrom(world, 5, () => false);
    world.runner({ arms: ["na"], src: "out", holdMs: 2_500 }).start();
    await world.run(20 * MINUTE, () => world.parts("state").length > 0);
    const state = world.parts("state")[0] ?? expect.unreachable();
    expect(state).toMatchObject({ where: "na", alive: false, sure: true });
    const keys = String(state.keys).split(",");
    const check = Object.fromEntries(
      keys.map((key, i) => [key, (state.check as unknown[])[i]]),
    );
    expect(check).toMatchObject({
      ...{ where: "check", by: "cap", open: 3_500, pre: [], heard: "silent" },
    });
    // 접점의 차례가 아니다(들린 둘과 못 들은 셋뿐)
    expect(world.ports.get("na")?.turns).toBe(5);
    expect(world.maxOpenMics).toBe(1);
  });

  it("직접 입력을 켬 · 끔 · 다시 켬 가운데 하나라도 소리가 있으면 sure 다", async () => {
    for (const [levels, sure, again] of [
      [[0, 0.2], true, null],
      [[0, 0, 0.2], true, { level: "sound" }],
      [[0, 0, 0], false, { level: "silent" }],
      [[null, null, null], false, { level: null }],
    ] as const) {
      const world = new World();
      deadFrom(world, 10, () => false);
      world.peak = () =>
        world.directs === 1 ? 0.2 : (levels[world.directs - 2] ?? null);
      world.runner(ONLY_GA).start();
      await world.run(20 * MINUTE, () => world.parts("state").length > 0);
      const state = world.parts("state")[0] ?? expect.unreachable();
      expect(state.sure).toBe(sure);
      if (again === null) expect(state.again).toBeNull();
      else expect(state.again).toMatchObject(again);
    }
  });

  it("되살림은 둘째 듣기가 들려야 산 것이다(한 번 들리고 도로 무음이면 다음 방법으로)", async () => {
    const world = new World();
    let trial = 0;
    // same: 들림 · 무음, new: 무음 · 들림
    const after = [true, false, false, true];
    world.mode = (n) => {
      if (n < 10) return "heard";
      if (world.parts("state").length === 0) return "silent";
      trial += 1;
      return (after[trial - 1] ?? true) ? "heard" : "silent";
    };
    world.runner(ONLY_GA).start();
    await world.run(20 * MINUTE, () => world.parts("rung").length === 2);
    expect(world.parts("rung")).toMatchObject([
      { rung: "same", heard: [true, false], alive: false },
      { rung: "new", heard: [false, true], alive: true },
    ]);
  });

  it("직접 입력을 여는 두 되살림은 잰 소리 크기를 싣고, 나머지는 비운다", async () => {
    const world = new World();
    deadFrom(world, 10, () => false);
    world.runner(ONLY_GA).start();
    await world.run(30 * MINUTE, () => world.reloads.length > 0);
    const levels = Object.fromEntries(
      world.parts("rung").map((b) => [b.rung, b.level]),
    );
    expect(levels).toMatchObject({
      ...{ same: null, new: null, natural: null, audio: null, rest45: null },
      direct: { level: "sound", peak: 0.2 },
      hold: { level: "sound", peak: 0.3 },
    });
  });

  it("same 은 무음이 된 그 길로 다시 듣는다: 직접 연 갈래는 그 객체, 접점 갈래는 그 접점이고 무엇으로 들었는지 적는다", async () => {
    const viaOf = async (arm: SArm) => {
      const world = new World();
      world.lingerMs = 700;
      deadFrom(world, 6, () => false);
      world.runner({ arms: [arm], src: "out" }).start();
      await world.run(20 * MINUTE, () => world.parts("rung").length === 2);
      const rungs = world.parts("rung").map((b) => [b.rung, b.via]);
      expect(rungs[1]).toEqual(["new", "new"]);
      expect(world.maxOpenMics).toBe(1);
      return { world, via: rungs[0]?.[1] };
    };
    expect((await viaOf("ga")).via).toBe("rec");
    expect((await viaOf("ra")).via).toBe("rec");
    for (const arm of ["na", "da"] as const) {
      const { world, via } = await viaOf(arm);
      expect(via).toBe("port");
      const loop = world.lines().filter((l) => l.where === arm).length;
      expect(world.ports.get(arm)?.turns).toBe(loop + 2);
      const same = world.lines().filter((l) => l.where === "r-same");
      expect(same.map((l) => l.by)).toEqual(["button", "button"]);
    }
  });

  it("해 보지 못한 되살림에서 들린 것은 그 방법이 살린 것으로 세지 않는다", async () => {
    const world = new World();
    world.audioRuns = false;
    deadFrom(world, 6, () => world.audioRenewed > 0);
    world.runner({ ...ONLY_GA, minutes: 6 }).start();
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("rung").at(-1)).toMatchObject({
      ...{ rung: "audio", did: false, alive: true },
    });
    const end = world.parts("end")[0] ?? expect.unreachable();
    expect((end.rungs as Record<string, unknown>).audio).toEqual([0, 0]);
    expect(end.list).toMatchObject([{ back: "unknown" }]);
  });

  it("처음부터 직접 입력에만 소리가 있으면 다섯 번 뒤 무음 상태로 보고 되살림으로 가며, 소리를 틀어 달라고 하지 않는다", async () => {
    const world = new World();
    world.mode = () => "silent";
    world.runner(ONLY_GA).start();
    await world.run(10 * MINUTE, () => world.parts("gate").length === 1);
    const from = world.views.length;
    await world.run(10 * MINUTE, () => world.parts("rung").length > 0);
    expect(world.parts("gate")).toHaveLength(5);
    expect(world.parts("state")).toMatchObject([
      { where: "gate", how: "silent", alive: false, sure: true },
    ]);
    for (const view of world.views.slice(from + 1)) {
      expect(sStatusText(view)).not.toContain(S_TEXT.playOutside);
    }
  });
});

describe("S 라운드 — 끝내 살아나지 않을 때", () => {
  /** 되살림을 다 하고도 못 살린 세상(새로 불러오기는 일어나지 않는다). */
  async function untilDead(
    revive: (world: World) => boolean = () => false,
    minutes = 30,
  ) {
    const world = new World();
    world.canReload = false;
    deadFrom(world, 10, () => revive(world));
    const runner = world.runner({ ...ONLY_GA, minutes });
    runner.start();
    await world.run(30 * MINUTE, () => world.parts("rung").length === 9);
    return { world, runner, from: world.views.length };
  }

  it("직접 입력에 소리가 있으면 '살아나지 않았어요'를 보이고, 2분마다 한 번 들어 보다가 dead 로 끝낸다", async () => {
    const { world, from } = await untilDead();
    await world.run(MINUTE);
    expect(world.view?.step).toBe("dead");
    const text = sStatusText(world.view as SView);
    expect(text).toContain("마이크 인식이 살아나지 않았어요.");
    expect(text).toContain("기록은 보냈어요.");
    expect(world.parts("dead")).toMatchObject([
      { k: 1, sure: true, on: { level: "sound" } },
    ]);
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    for (const view of world.views.slice(from)) {
      expect(sStatusText(view)).not.toContain(S_TEXT.playOutside);
    }
    const watch = world.parts("watch");
    expect(watch.length).toBeGreaterThan(8);
    expect(watch.map((b) => b.w)).toEqual(watch.map((_, i) => i + 1));
    for (const b of watch) {
      expect(b).toMatchObject({ k: 1, heard: [false], alive: false });
      expect(b).toMatchObject({ sure: true, on: { level: "sound" } });
    }
    const gaps = watch
      .slice(1, -1)
      .map((b, i) => Number(b.after) - Number(watch[i]?.after));
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(120);
      expect(gap).toBeLessThan(140);
    }
    expect(world.lines().filter((l) => l.where === "watch")).toHaveLength(
      watch.length,
    );
    const end = world.parts("end")[0] ?? expect.unreachable();
    expect(end).toMatchObject({
      ...{ end: "dead", states: 1, sure: 1, minutes: 30 },
      list: [{ back: null }],
    });
    const summary = sSummaryText(world.view?.summary ?? expect.unreachable());
    expect(summary).toContain("마이크 인식이 살아나지 않았어요.");
    expect(summary).toContain("기록은 보냈어요.");
    expect(world.openMics).toBe(0);
    expect(world.raw.every(fitsLogBody)).toBe(true);
  });

  it("보내지 못한 기록이 있으면 '기록은 보냈어요'라고 하지 않는다", async () => {
    const { world } = await untilDead();
    world.sendOk = false;
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    const dead = world.views.filter((v) => v.step === "dead").at(-1) as SView;
    expect(sStatusText(dead)).not.toContain("기록은 보냈어요");
    const summary = world.view?.summary ?? expect.unreachable();
    expect(sSummaryText({ ...summary, failed: 2 })).toContain("실패 2번");
    expect(sSummaryText({ ...summary, failed: 2 })).not.toContain(
      "기록은 보냈어요",
    );
  });

  it("지켜보는 동안 저절로 살아나면(이어서 두 번 들림) watch 로 적고 본 되풀이로 돌아간다", async () => {
    let at = Number.POSITIVE_INFINITY;
    const { world } = await untilDead((w) => w.now >= at);
    at = world.now + 5 * MINUTE;
    await world.run(10 * MINUTE, () => world.view?.step === "loop");
    expect(world.parts("watch").map((b) => b.alive)).toEqual([
      false,
      false,
      true,
    ]);
    expect(world.parts("watch").at(-1)).toMatchObject({
      heard: [true, true],
      on: null,
    });
    expect(Number(world.parts("watch").at(-1)?.after)).toBeGreaterThan(300);
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("end")[0]).toMatchObject({
      end: "done",
      list: [{ back: "watch" }],
    });
  });

  it("지켜보는 동안 한 번만 들리고 도로 무음이면 살아난 것이 아니다", async () => {
    const { world } = await untilDead();
    let listens = 0;
    world.mode = () => (++listens === 1 ? "heard" : "silent");
    await world.run(3 * MINUTE, () => world.parts("watch").length > 0);
    expect(world.parts("watch")[0]).toMatchObject({
      heard: [true, false],
      alive: false,
    });
    await world.run(10_000);
    expect(world.view?.step).toBe("dead");
  });

  it("직접 입력에도 소리가 없을 때만 소리를 틀어 달라고 하고, 소리가 돌아왔는데 인식만 죽었으면 곧바로 지켜보기로 돌아온다", async () => {
    const { world } = await untilDead();
    world.peak = () => 0;
    await world.run(MINUTE);
    expect(world.parts("dead")).toMatchObject([{ sure: false }]);
    expect(world.view?.step).toBe("gate");
    expect(sStatusText(world.view as SView)).toContain(S_TEXT.playOutside);
    world.peak = () => 0.2;
    await world.run(MINUTE);
    expect(world.view?.step).toBe("dead");
    // 지켜보는 동안 소리가 끊겨도 같다
    world.peak = () => 0;
    await world.run(3 * MINUTE);
    expect(world.parts("watch").at(-1)).toMatchObject({ sure: false });
    expect(world.view?.step).toBe("gate");
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("end")).toMatchObject([{ end: "no-sound" }]);
  });

  it("직접 입력을 잴 수 없었으면 소리가 없다고 보지 않는다(소리를 틀어 달라고 하지 않고 지켜본다)", async () => {
    const { world, from } = await untilDead();
    world.peak = () => null;
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("dead")).toMatchObject([
      { sure: false, on: { level: null } },
    ]);
    expect(world.parts("watch").length).toBeGreaterThan(5);
    expect(world.parts("end")).toMatchObject([{ end: "dead" }]);
    for (const view of world.views.slice(from)) {
      expect(sStatusText(view)).not.toContain(S_TEXT.playOutside);
    }
  });

  it("되살림이 끝났을 때 시간이 이미 다 됐으면 소리를 틀어 달라고 하지 않고 까닭을 갈라 끝낸다", async () => {
    for (const [peak, end] of [
      [0.2, "dead"],
      [0, "no-sound"],
    ] as const) {
      const { world, from } = await untilDead(() => false, 2);
      world.peak = () => peak;
      await world.run(MINUTE, () => world.view?.step === "done");
      expect(world.parts("end")).toMatchObject([{ end }]);
      for (const view of world.views.slice(from)) {
        expect(sStatusText(view)).not.toContain(S_TEXT.playOutside);
      }
    }
  });

  it("지켜보는 동안 가려지거나 멈춰도 마이크를 놓고, 다시 보이면 이어서 지켜본다", async () => {
    const { world, runner } = await untilDead();
    await world.run(3 * MINUTE);
    const watched = world.parts("watch").length;
    runner.hide();
    await settle();
    expect(world.openMics).toBe(0);
    expect(world.parts("mid").at(-1)).toMatchObject({ at: "dead" });
    runner.show();
    await world.run(3 * MINUTE);
    expect(world.parts("dead")).toHaveLength(1);
    expect(world.parts("watch").length).toBeGreaterThan(watched);
    runner.stop();
    await settle();
    expect(world.parts("end")).toMatchObject([{ end: "stop" }]);
    expect(world.openMics).toBe(0);
  });
});

describe("S 라운드 — 상한", () => {
  it("마이크가 거절된 채 30분이 지나면 no-mic 으로 끝내고, 그동안 30초마다 다시 해 본다", async () => {
    const world = new World();
    world.mode = () => "denied";
    world.runner(ONLY_GA).start();
    await world.run(29 * MINUTE);
    expect(world.view?.step).toBe("press");
    await world.run(3 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("end")).toMatchObject([{ end: "no-mic", minutes: 0 }]);
    expect(world.starts).toBeGreaterThan(55);
    expect(world.starts).toBeLessThan(65);
  });

  it("거절된 동안 기다린 시간은 한 번만 뺀다(지난 시간이 음수가 되지 않는다)", async () => {
    const world = new World();
    world.mode = () => "denied";
    world.runner({ ...ONLY_GA, minutes: 3 }).start();
    await world.run(10 * MINUTE);
    world.mode = () => "heard";
    await world.run(MINUTE, () => world.view?.step === "loop");
    const from = world.now;
    expect(world.view?.minutes).toBe(0);
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    expect(world.views.every((v) => v.minutes >= 0)).toBe(true);
    expect(world.now - from).toBeGreaterThan(2.9 * MINUTE);
    expect(world.now - from).toBeLessThan(3.3 * MINUTE);
    expect(world.parts("end")[0]).toMatchObject({ end: "done", minutes: 3 });
  });

  it("접점의 차례가 90초 안에 끝나지 않으면 접점을 닫고 새로 만들어 이어 간다", async () => {
    const world = new World();
    world.runner({ arms: ["na"], src: "out" }).start();
    await world.run(MINUTE, () => world.view?.step === "loop");
    const first = world.ports.get("na");
    world.portStuck = true;
    await world.run(80_000);
    expect(world.parts("note")).toHaveLength(0);
    await world.run(15_000, () => world.parts("note").length > 0);
    world.portStuck = false;
    expect(world.parts("note")).toMatchObject([
      { note: "turn-cap", arm: "na" },
    ]);
    expect(first?.disposed).toBe(true);
    await world.run(MINUTE);
    expect(world.ports.get("na")).not.toBe(first);
    expect(world.lines().some((l) => l.where === "na")).toBe(true);
  });

  it("끊지 않는 듣기가 30초 안에 끝나지 않으면 그때만 닫고 끝 알림 없음으로 적는다", async () => {
    const world = new World();
    world.mode = (n) => (n === 3 ? "mute" : "heard");
    world.runner({ arms: ["ra"], src: "out", minutes: 2 }).start();
    await world.run(10 * MINUTE, () => world.view?.step === "done");
    const lines = world.lines().filter((l) => l.where === "ra");
    expect(lines[0]).toMatchObject({ by: "missing", dur: 30_000 });
    expect(world.aborts).toBe(1);
    expect(world.maxOpenMics).toBe(1);
  });
});

describe("S 라운드 — 쪽을 새로 불러온 뒤", () => {
  async function untilReload() {
    const before = new World();
    deadFrom(before, 10, () => false);
    before.runner({ ...ONLY_GA, minutes: 12 }).start();
    await before.run(30 * MINUTE, () => before.reloads.length > 0);
    return before;
  }

  it("저장한 상태로 누름 없이 이어 가고, 번호 · 셈 · 차례가 이어진다", async () => {
    const before = await untilReload();
    const after = new World();
    after.now = before.now;
    after.runner({}, before.reloads[0]).resume();
    await after.run(20 * MINUTE, () => after.view?.step === "done");
    expect(after.unlocks).toBe(0);
    expect(after.parts("resume")).toHaveLength(1);
    expect(after.parts("rung")[0]).toMatchObject({
      rung: "reload",
      alive: true,
    });
    const last = Number(before.lines().at(-1)?.n);
    expect(after.lines()[0]?.n).toBe(last + 1);
    expect(after.bodies[0]?.run).toBe(before.bodies[0]?.run);
    expect(Number(after.bodies[0]?.seq)).toBeGreaterThan(
      Number(before.bodies.at(-1)?.seq),
    );
    expect(after.parts("end")[0]).toMatchObject({
      states: 1,
      list: [{ back: "reload" }],
      rungs: { reload: [1, 1], rest90: [1, 0] },
    });
  });

  it("누름이 다시 필요하면 안내를 보이고 그 사실을 적은 뒤, 누르면 이어 간다", async () => {
    const before = await untilReload();
    const after = new World();
    after.mode = () => (after.unlocks > 0 ? "heard" : "denied");
    const runner = after.runner({}, before.reloads[0]);
    runner.resume();
    await after.run(10_000);
    expect(after.view?.step).toBe("press");
    expect(sStatusText(after.view as SView)).toBe(S_TEXT.pressHere);
    expect(after.parts("note")).toMatchObject([
      { note: "press-needed", why: "mic" },
    ]);
    runner.press();
    await after.run(MINUTE);
    expect(after.parts("rung")[0]).toMatchObject({
      rung: "reload",
      alive: true,
    });
    expect(after.view?.step).toBe("loop");
  });

  it("읽기만 막히면 누름을 청하면서도 읽기 없이 이어 간다", async () => {
    const before = await untilReload();
    const after = new World();
    after.readable = false;
    const runner = after.runner({}, before.reloads[0]);
    runner.resume();
    await after.run(2 * MINUTE);
    expect(after.view).toMatchObject({ step: "loop", readBlocked: true });
    expect(after.parts("note")).toMatchObject([
      { note: "press-needed", why: "read" },
    ]);
    after.readable = true;
    runner.press();
    await after.run(2 * MINUTE);
    expect(after.view?.readBlocked).toBe(false);
    expect(after.lines().at(-1)?.read).toBe(true);
  });

  it("새로 불러올 수 없으면 그것을 적고 되돌아간다(멈추지 않는다)", async () => {
    const world = new World();
    world.canReload = false;
    deadFrom(world, 10, () => world.parts("rung").length >= 9);
    world.runner(ONLY_GA).start();
    await world.run(30 * MINUTE, () => world.parts("rung").length >= 9);
    expect(world.parts("rung").at(-1)).toMatchObject({
      rung: "reload",
      did: false,
      alive: false,
    });
    await world.run(3 * MINUTE);
    expect(world.view?.step).toBe("loop");
  });

  it("읽기 없이 돈 듣기는 갈래의 수에 섞지 않고 따로 센다", async () => {
    const before = await untilReload();
    const after = new World();
    after.now = before.now;
    after.readable = false;
    after.runner({}, before.reloads[0]).resume();
    await after.run(20 * MINUTE, () => after.view?.step === "done");
    const all = [...before.lines(), ...after.lines()];
    const ga = all.filter((l) => l.where === "ga");
    const without = ga.filter((l) => l.read === false);
    expect(without.length).toBeGreaterThan(5);
    const end = after.parts("end")[0] ?? expect.unreachable();
    expect(end.arms).toEqual({ ga: [ga.length - without.length, 2, 0] });
    expect(end.unread).toEqual({ ga: [without.length, 0, 0] });
    const text = sSummaryText(after.view?.summary ?? expect.unreachable());
    expect(text).toContain(`읽기 없이 ${without.length}번`);
  });

  it("새로 불러오기를 부른 때만 저장 글이 남고, 스스로 떠나는 것은 떠남으로 끝내지 않는다", async () => {
    const world = new World();
    deadFrom(world, 10, () => false);
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(30 * MINUTE, () => world.reloads.length > 0);
    runner.hide();
    runner.leave();
    await settle();
    expect(world.saved).not.toBeNull();
    expect(world.parts("end")).toHaveLength(0);
    expect(world.view?.step).toBe("recover");
  });

  it("새로 불러오는 도중 '멈춤'을 누르거나 새로 불러오기가 일어나지 않으면 저장 글을 지운다", async () => {
    const stopped = new World();
    deadFrom(stopped, 10, () => false);
    const runner = stopped.runner(ONLY_GA);
    runner.start();
    await stopped.run(30 * MINUTE, () => stopped.reloads.length > 0);
    runner.stop();
    await settle();
    expect(stopped.parts("end")).toMatchObject([{ end: "stop" }]);
    expect(stopped.saved).toBeNull();

    const kept = new World();
    deadFrom(kept, 10, () => false);
    kept.runner(ONLY_GA).start();
    await kept.run(30 * MINUTE, () => kept.reloads.length > 0);
    await kept.run(14_000);
    expect(kept.saved).not.toBeNull();
    await kept.run(2_000);
    expect(kept.saved).toBeNull();
    expect(kept.parts("rung").at(-1)).toMatchObject({
      rung: "reload",
      did: false,
    });
  });

  it("오래되었거나 꼴이 다른 저장 글은 쓰지 않는다", async () => {
    const saved = (await untilReload()).reloads[0] ?? "";
    expect(sSavedOf(saved, 0)).not.toBeNull();
    expect(sSavedOf(saved, S_SAVE_FRESH_MS + 1)).toBeNull();
    expect(sSavedOf("{", 0)).toBeNull();
    expect(sSavedOf('{"v":0}', 0)).toBeNull();
    expect(sSavedOf(null, 0)).toBeNull();
  });
});

describe("S 라운드 — 모든 길에서 마이크를 놓는다", () => {
  it("언제 멈춰도 마이크가 남지 않고, 요약을 보내고 끝난다", async () => {
    for (let at = 0; at < 100_000; at += 1_370) {
      const world = new World();
      deadFrom(world, 5, () => false);
      const runner = world.runner({ size: 2, minutes: 2 });
      runner.start();
      await world.run(at);
      runner.stop();
      await settle();
      expect(world.openMics, `${at}ms 에 멈춤`).toBe(0);
      expect(world.view?.step).toBe("done");
      expect(world.parts("end")).toMatchObject([{ end: "stop" }]);
      const starts = world.starts;
      await world.run(5 * MINUTE);
      expect(world.starts).toBe(starts);
      expect(world.openMics).toBe(0);
      expect([...world.ports.values()].every((p) => p.disposed)).toBe(true);
    }
  });

  it("쪽을 떠나면 마이크를 놓고 떠남으로 끝낸다", async () => {
    const world = new World();
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(20_000);
    runner.leave();
    await settle();
    expect(world.openMics).toBe(0);
    expect(world.parts("end")).toMatchObject([{ end: "left" }]);
  });

  it("화면이 가려지면 마이크를 놓고 쉬었다가, 다시 보이면 누름 없이 이어 간다", async () => {
    const world = new World();
    const runner = world.runner({ ...ONLY_GA, minutes: 3 });
    runner.start();
    await world.run(30_000);
    runner.hide();
    await settle();
    expect(world.openMics).toBe(0);
    expect(world.view?.step).toBe("paused");
    const starts = world.starts;
    await world.run(10 * MINUTE);
    expect(world.starts).toBe(starts);
    runner.show();
    await world.run(30_000);
    expect(world.starts).toBeGreaterThan(starts);
    expect(world.view?.step).toBe("loop");
    // 화면 꺼짐 막기는 가려지면 풀리므로 다시 건다
    expect(world.awake).toEqual([true, true]);
    runner.hide();
    runner.stop();
    await settle();
    expect(world.view?.step).toBe("done");
  });

  it("화면이 가려지면 모은 줄과 중간 요약을 곧바로 보낸다", async () => {
    const world = new World();
    world.mode = (n) => (n === 6 || n === 7 ? "silent" : "heard");
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(5 * MINUTE, () => world.view?.listens === 13);
    expect(world.lines().length).toBeLessThan(13);
    runner.hide();
    await settle();
    expect(world.lines().map((l) => l.n)).toEqual(
      Array.from({ length: 13 }, (_, i) => i + 1),
    );
    expect(world.parts("mid")).toMatchObject([
      { at: "loop", listens: 13, falses: 1, list: [{ back: "check" }] },
    ]);
    expect(world.parts("end")).toHaveLength(0);
  });

  it("안에서 오류가 나도 마이크를 놓고 까닭을 적는다", async () => {
    const world = new World();
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(20_000);
    world.recognition = () => {
      throw new TypeError("고장");
    };
    // deps 는 처음 것을 쓰므로 읽기 쪽을 고장 낸다
    world.spoken.push = () => {
      throw new TypeError("고장");
    };
    await world.run(MINUTE, () => world.view?.step === "done");
    expect(world.parts("end")).toMatchObject([
      { end: "error", error: "TypeError" },
    ]);
    expect(world.openMics).toBe(0);
  });

  it("마이크를 연 채 두기: 허락이 늦게 와도 그만둔 뒤면 곧바로 끈다", async () => {
    let stopped = 0;
    let grant: (stream: unknown) => void = () => {};
    const stream = { getTracks: () => [{ stop: () => (stopped += 1) }] };
    const world = new World();
    const got: unknown[] = [];
    const cancel = openHold(
      {
        now: () => world.now,
        later: world.later,
        cancelLater: world.cancelLater,
        getUserMedia: () =>
          new Promise((resolve) => {
            grant = resolve as typeof grant;
          }),
        createContext: null,
      } as Parameters<typeof openHold>[0],
      (release) => got.push(release),
    );
    cancel();
    grant(stream);
    await settle();
    expect(stopped).toBe(1);
    expect(got).toEqual([]);
  });

  it("마이크를 연 채 두기: 크기는 사본으로 재서, 재고 난 뒤에도 연 마이크는 그대로고 놓을 때 꺼진다", async () => {
    const stops = { own: 0, copy: 0 };
    const world = new World();
    const streamOf = (key: "own" | "copy") => {
      const track = {
        ...{ readyState: "live", muted: false },
        getSettings: () => ({ echoCancellation: true }),
        stop: () => {
          stops[key] += 1;
        },
      };
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    };
    let asked = 0;
    const got: Parameters<Parameters<typeof openHold>[1]>[0][] = [];
    openHold(
      {
        now: () => world.now,
        later: world.later,
        cancelLater: world.cancelLater,
        getUserMedia: async () => {
          asked += 1;
          return { ...streamOf("own"), clone: () => streamOf("copy") };
        },
        createContext: () => ({
          state: "running",
          get currentTime() {
            return world.now / 1_000;
          },
          resume: async () => undefined,
          close: async () => undefined,
          createMediaStreamSource: () => ({
            connect: () => undefined,
            disconnect: () => undefined,
          }),
          createAnalyser: () => ({
            fftSize: 0,
            disconnect: () => undefined,
            getFloatTimeDomainData: (array) => array.fill(0.25),
          }),
        }),
      },
      (held) => got.push(held),
    );
    await settle();
    const held = got[0] ?? expect.unreachable();
    const measures: DMeasure[] = [];
    held.level({ live: () => undefined, done: (m) => measures.push(m) });
    await world.run(10_000);
    expect(measures).toMatchObject([{ peak: 0.25, error: null }]);
    expect(stops).toEqual({ own: 0, copy: 1 });
    held.release();
    expect(stops).toEqual({ own: 1, copy: 1 });
    expect(asked).toBe(1);
  });

  it("소스에 녹음(MediaRecorder)이 없다", () => {
    for (const file of ["s-round.ts", "s-section.tsx", "s-keep.ts"]) {
      const text = readFileSync(`src/app/dev/mic-probe/${file}`, "utf8");
      expect(text).not.toMatch(/new\s+MediaRecorder/);
    }
  });
});

// ---- 수업 코드를 그대로 부르는 접점 ----

const values = testSettingValues();
const read = (key: string) => values[key];
const speech = speechSettingsFrom(read);
const discard = discardSettingsFrom(read);

/** 음성 접점의 가짜: 듣기마다 들리는가를 정한다. iPad 로 보이게 해 층과 띠 감지가 켜진다. */
class FakeSpeech implements SpeechPort {
  listens = 0;
  discards = 0;
  openDiscards = 0;
  spoken: { text: string; inDiscard: boolean }[] = [];
  disposed = false;
  constructor(
    private readonly hears: (n: number) => boolean,
    private readonly trace: (entry: SpeechTraceEntry) => void,
  ) {}
  device() {
    return {
      verdict: "ok" as const,
      listed: true,
      synthesis: true,
      name: "iPad Safari 27.0",
    };
  }
  unlockFromGesture() {}
  cancelSpeaking() {}
  speak(text: string, options?: { onStart?: () => void }) {
    this.spoken.push({ text, inDiscard: this.openDiscards > 0 });
    options?.onStart?.();
    return new Promise<SpeakOutcome>((resolve) => {
      setTimeout(() => resolve({ kind: "ended", heard: "played" }), 800);
    });
  }
  listen(rule: Parameters<SpeechPort["listen"]>[0], on?: ListenCallbacks) {
    this.listens += 1;
    const listen = this.listens;
    const hears = this.hears(listen);
    const at = () => performance.now();
    const event = (type: "audiostart" | "soundstart" | "speechstart") =>
      this.trace({
        at: at(),
        kind: "recognizer-event",
        listen,
        recognizer: 1,
        event: { type },
      });
    this.trace({ at: at(), kind: "listen-begin", listen, rule });
    this.trace({
      at: at(),
      kind: "recognizer-call",
      listen,
      recognizer: 1,
      call: "start",
    });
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
      event("audiostart");
      on?.audio?.();
      if (!hears) {
        setTimeout(
          () => finish({ kind: "deaf", audiostartMs: 8, retries: 0 }),
          speech.deafSilenceMs,
        );
        return;
      }
      event("soundstart");
      on?.sound?.();
      this.trace({
        at: at(),
        kind: "recognizer-event",
        listen,
        recognizer: 1,
        event: {
          type: "result",
          results: [{ transcript: SECRET, isFinal: true }],
        },
      });
    }, 8);
    return {
      press: () => {
        this.trace({ at: at(), kind: "button", listen });
        finish({
          kind: "result",
          text: SECRET,
          pieces: [SECRET],
          endedBy: "button",
          restarts: 0,
          watchdogRestarts: 0,
        });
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
  openDiscard(on: DiscardCallbacks) {
    this.discards += 1;
    this.openDiscards += 1;
    const id = this.discards;
    this.trace({
      at: performance.now(),
      kind: "discard-call",
      discard: id,
      call: "start",
    });
    setTimeout(() => {
      this.trace({
        at: performance.now(),
        kind: "discard-event",
        discard: id,
        event: { type: "audiostart" },
      });
      on.audio?.();
    }, 9);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      this.openDiscards -= 1;
      this.trace({
        at: performance.now(),
        kind: "discard-event",
        discard: id,
        event: { type: "end" },
      });
      on.end?.();
    };
    return { stop: () => setTimeout(end, 50), abort: end };
  }
  synthState() {
    return { speaking: false, pending: false };
  }
  dispose() {
    this.disposed = true;
  }
}

describe("S 라운드 — 고친 수업 코드와 회화 층을 그대로 부른다", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const timers = {
    now: () => performance.now(),
    later: (fn: () => void, ms: number) =>
      setTimeout(fn, ms) as unknown as number,
    cancelLater: (id: number) => clearTimeout(id),
  };
  function make(
    kind: "lesson" | "chat",
    hears: (n: number) => boolean = () => true,
  ) {
    let fake: FakeSpeech | undefined;
    const parts = {
      ...timers,
      create: (onTrace: (entry: SpeechTraceEntry) => void) => {
        fake = new FakeSpeech(hears, onTrace);
        return fake;
      },
      speech,
      discard,
      rate: 0.85,
    };
    const port =
      kind === "lesson"
        ? lessonPort({
            ...parts,
            discardWhen: discardSessionFrom(read),
            page: { silent: false },
          })
        : chatPort(parts);
    if (port === null || fake === undefined) throw new Error("접점 없음");
    port.unlock();
    return { port, fake };
  }
  const turnOf = async (port: SPort, ms = 60_000) => {
    const got: Parameters<Parameters<SPort["turn"]>[1]>[0][] = [];
    port.turn({ text: "Please say one word.", holdMs: 3_500 }, (r) =>
      got.push(r),
    );
    await vi.advanceTimersByTimeAsync(ms);
    expect(got).toHaveLength(1);
    return got[0] ?? expect.unreachable();
  };

  it("갈래 나: 수업 접점으로 읽고 곧바로 듣고 정한 시간 뒤 단추로 끝내며, 들은 글은 길이만 남긴다", async () => {
    const { port, fake } = make("lesson");
    const got = await turnOf(port);
    expect(got).toMatchObject({ read: true, over: false, failed: null });
    expect(got.listens).toHaveLength(1);
    expect(got.listens[0]).toMatchObject({
      asMs: 8,
      soundMs: 8,
      resultMs: 8,
      len: SECRET.length,
      by: "button",
      heard: "heard",
      pre: [],
    });
    expect(JSON.stringify(got)).not.toContain("zebra");
    // 멀쩡한 동안은 층이 쉰다(after_silence)
    expect(fake.discards).toBe(0);
  });

  it("갈래 나: 못 들으면 수업의 되살림(버림 층)이 켜지고, 세 번 이어지면 over 로 알린다", async () => {
    const { port, fake } = make("lesson", () => false);
    const got = await turnOf(port);
    expect(got.over).toBe(true);
    expect(got.listens.map((l) => [l.by, l.heard])).toEqual([
      ["deaf", "silent"],
      ["deaf", "silent"],
      ["deaf", "silent"],
    ]);
    expect(fake.discards).toBeGreaterThan(0);
    expect(got.listens.some((l) => l.pre.length > 0)).toBe(true);
  });

  it("갈래 다: 읽기 앞에 버림을 열고 그 안에서 읽은 뒤 진짜 듣기로 잇는다", async () => {
    const { port, fake } = make("chat");
    await turnOf(port, 5_500);
    const second = await turnOf(port);
    expect(fake.spoken.at(-1)?.inDiscard).toBe(true);
    expect(second.listens[0]).toMatchObject({ by: "button", heard: "heard" });
    expect(second.listens[0]?.pre).toEqual([9]);
  });

  it("떠남: 열린 버림이 닫힌 뒤에 알리고, 도는 차례를 그만두면 답하지 않는다", async () => {
    const { port, fake } = make("chat");
    await turnOf(port);
    const got: unknown[] = [];
    const cancel = port.turn({ text: "Hi.", holdMs: 3_500 }, (r) =>
      got.push(r),
    );
    await vi.advanceTimersByTimeAsync(200);
    cancel();
    let left = false;
    port.leave(() => {
      left = true;
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(left).toBe(true);
    expect(fake.openDiscards).toBe(0);
    expect(got).toEqual([]);
    port.dispose();
    expect(fake.disposed).toBe(true);
  });
});

describe("S 라운드 — 브라우저 잇기", () => {
  const stored = new Map<string, string>();
  let reloads = 0;
  let full = false;
  beforeEach(() => {
    vi.useFakeTimers();
    stored.clear();
    reloads = 0;
    full = false;
    vi.stubGlobal("window", {
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: number) => clearTimeout(id),
      location: {
        reload: () => {
          reloads += 1;
        },
      },
      sessionStorage: {
        setItem: (key: string, value: string) => {
          if (full) throw new Error("가득 참");
          stored.set(key, value);
        },
        removeItem: (key: string) => stored.delete(key),
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const host = () => ({
    createRecognition: () => null,
    speech: () => null,
    env: () => null,
    send: () => undefined,
  });

  it("'시작'마다 갈래 나의 쪽 상태가 새것이라, 앞 판이 무음으로 끝났어도 버림 층이 쉬는 채 시작한다", async () => {
    const fakes: FakeSpeech[] = [];
    let hears = false;
    browser.create = (onTrace) => {
      const fake = new FakeSpeech(
        () => hears,
        onTrace as (entry: SpeechTraceEntry) => void,
      );
      fakes.push(fake);
      return fake;
    };
    const turn = async (port: SPort | null) => {
      port?.unlock();
      const done = vi.fn();
      port?.turn({ text: "Hi.", holdMs: 3_500 }, done);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(done).toHaveBeenCalledTimes(1);
    };
    const first = runnerDeps(host).port("na");
    await turn(first);
    expect(fakes[0]?.discards).toBeGreaterThan(0);
    first?.dispose();
    hears = true;
    await turn(runnerDeps(host).port("na"));
    expect(fakes[1]?.listens).toBe(1);
    expect(fakes[1]?.discards).toBe(0);
  });

  it("저장 열쇠는 새로 불러오기를 부를 때만 쓰고 forget 이 지우며, 저장할 수 없으면 새로 불러오지 않는다", () => {
    const deps = runnerDeps(host);
    expect(deps.reload("{}")).toBe(true);
    expect([...stored.keys()]).toEqual(["momo.mic-probe.s-round"]);
    expect(reloads).toBe(1);
    deps.forget();
    expect(stored.size).toBe(0);
    full = true;
    expect(deps.reload("{}")).toBe(false);
    expect(reloads).toBe(1);
  });
});

describe("S 라운드 — 화면", () => {
  const idle = {
    view: null,
    again: null as number | null,
    together: false,
    holds: false,
    start: () => undefined,
    stop: () => undefined,
    press: () => undefined,
  };
  const markup = (view: SView | null, again: number | null = null) =>
    renderToStaticMarkup(
      createElement(SSection, {
        round: {
          ...idle,
          view,
          again,
          holds: view !== null && view.step !== "done",
        },
        ready: true,
        canListen: true,
      }),
    );

  it("쉬는 동안은 시작 단추 하나와 짧은 안내만 있다", () => {
    const html = markup(null);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain(S_TEXT.start);
    expect(html.replaceAll("&#x27;", "'")).toContain(S_TEXT.guide);
  });

  it("도는 동안은 상태 한 줄과 멈춤이 있고, 누름이 필요하면 누를 단추가 더 있다", async () => {
    const world = new World();
    world.runner(ONLY_GA).start();
    await world.run(30_000);
    const view = world.view as SView;
    expect(markup(view).match(/<button/g)).toHaveLength(1);
    expect(markup(view)).toContain(S_TEXT.stop);
    const press = markup({ ...view, step: "press" });
    expect(press.match(/<button/g)).toHaveLength(2);
    expect(press).toContain(S_TEXT.pressHere);
  });

  it("끝나면 듣기 수 · 못 들은 수 · 무음 횟수 · 살린 방법을 한 줄로 보인다", async () => {
    const world = new World();
    deadFrom(world, 6, () => world.audioRenewed > 0);
    world.runner({ ...ONLY_GA, minutes: 6 }).start();
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    const summary = world.view?.summary ?? expect.unreachable();
    const text = sSummaryText(summary);
    expect(text).toContain("무음 상태 1번");
    expect(text).toContain("오디오 맥락 다시 만들기 1번");
    expect(markup(world.view as SView)).toContain(text);
  });

  it("지난 기록을 다시 보냈으면 쉬는 동안 몇 줄인지 한 줄로 보이고, 도는 동안은 보이지 않는다", async () => {
    expect(markup(null)).not.toContain("mic-round-s-again");
    const html = markup(null, 12);
    expect(html).toContain('data-testid="mic-round-s-again"');
    expect(html).toContain("지난 점검 기록을 다시 보냈어요(12줄)");
    const world = new World();
    world.runner(ONLY_GA).start();
    await world.run(30_000);
    expect(markup(world.view as SView, 12)).not.toContain("mic-round-s-again");
  });

  it("앞 판의 기록을 뒤에서 보내는 동안은 상태 한 줄 아래에 그 한 줄이 더 있다", async () => {
    const world = new World();
    world.runner(ONLY_GA).start();
    await world.run(30_000);
    const view = world.view as SView;
    const html = (holds: boolean, together: boolean) =>
      renderToStaticMarkup(
        createElement(SSection, {
          round: { ...idle, view, holds, together },
          ready: true,
          canListen: true,
        }),
      );
    expect(html(true, true)).toContain(S_TEXT.sendTogether);
    expect(html(true, true)).toContain(sStatusText(view));
    expect(html(true, false)).not.toContain(S_TEXT.sendTogether);
  });

  it("화면 글은 해요체이고 엠대시 · 한자가 없다", () => {
    const text = JSON.stringify(S_TEXT);
    expect(text).not.toMatch(/[—\u4e00-\u9fff]/);
    expect(text).not.toMatch(/니다[."]/);
  });
});
