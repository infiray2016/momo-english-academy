// 마이크 점검 쪽 'S 라운드'(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-s — 혼자 도는 점검). 한 번 누른 뒤 누름 없이 도는 것 · 소리가 없으면
// 기다리는 것 · 무음 상태 알아채기와 앞 열 번 · 되살림 차례 · 새로 불러온 뒤 잇기 · 모든 길에서 마이크 놓기 · 들은 글이 기록에 없는 것을 덮는다.
// 가짜 인식 · 가짜 읽기 · 가짜 마이크 · 가짜 시계로 돌린다(실제 무음 상태는 요청자 iPad 에서만 생긴다).
import { createHash } from "node:crypto";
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
  sErrorText,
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
  type SAiSound,
  type SArm,
  type SOptions,
  type SPort,
  type SPortTurn,
  SRunner,
  type SRunnerDeps,
  type SView,
  sDeviceGroupOf,
  sOptionsOf,
  sSavedOf,
} from "../../src/app/dev/mic-probe/s-round";
import {
  runnerDeps,
  SSection,
  watchBrowser,
} from "../../src/app/dev/mic-probe/s-section";
import type { RoundRecognition } from "../../src/app/dev/mic-probe/w-round";
import { testSettingValues } from "../fixtures/settings";

vi.mock("client-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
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

/**
 * 듣기 하나가 어떻게 끝나는가: 들림 · 소리 알림만(결과 없음) · 무음(audiostart 만) · start 알림만 · 아무 알림 없음 · 마이크 거절.
 */
type Mode = "heard" | "soundonly" | "silent" | "started" | "mute" | "denied";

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
  /** 있으면 읽기가 시작한 뒤 이 오류로 끝난다. */
  readError: string | null = null;
  /** 오디오 세션 · 입력 장치의 갈래. */
  session: ReturnType<SRunnerDeps["audioSession"]> = null;
  inputs: Awaited<ReturnType<SRunnerDeps["devices"]>>["groups"] = ["builtin"];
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
  holds = 0;
  /** 있으면 접점이 차례 뒤에 버림을 열어 두고, leave 뒤 이만큼 지나야 닫는다(그동안 마이크 하나가 열려 있다). */
  lingerMs = 0;
  /** 접점의 차례가 끝나지 않는다. */
  portStuck = false;
  unlocks = 0;
  awake: boolean[] = [];
  ports = new Map<SArm, FakeTurnPort>();
  withPorts = true;
  /** 문서 하나의 셈: 새로 불러오면 새것으로 바꾸고, 다른 화면에 갔다 오면 그대로 둔다. */
  doc = { sessions: 0, directs: 0 };
  hops: string[] = [];
  canHop = true;
  /** 거짓이면 직접 입력이 마이크를 받지 못한다(열린 적이 없다). */
  micGiven = true;
  unlockedWith: unknown[] = [];
  /** 기기 음성을 건드린 수. */
  deviceVoice = 0;
  // AI 음성의 가짜 소리: 깨기를 바라면 voiceWakes, 누름으로만 깨면 voiceNeedsPress
  voiceState: string | null = null;
  voiceWakes = true;
  voiceNeedsPress = false;
  voicePlays = 0;
  voiceClosed = 0;
  voiceChanged = new Set<(state: string) => void>();
  setVoice(state: string) {
    this.voiceState = state;
    for (const fn of this.voiceChanged) fn(state);
  }
  sound: SAiSound = {
    wake: () => {
      this.voiceState = this.voiceWakes ? "running" : "suspended";
    },
    ready: (done) => {
      if (this.voiceState !== "running") {
        const wakes = this.voiceWakes && !this.voiceNeedsPress;
        this.voiceState = wakes ? "running" : "suspended";
        const id = this.later(() => done(wakes, 40), 40);
        return () => this.cancelLater(id);
      }
      const id = this.later(() => done(true, 0), 0);
      return () => this.cancelLater(id);
    },
    state: () => this.voiceState,
    play: ({ start, done }) => {
      this.voicePlays += 1;
      const from = this.voiceState;
      const startAt = this.now + 10;
      const ids = [
        this.later(() => start?.(), 10),
        this.later(
          () =>
            done({
              ...{ startAt, endAt: this.now, how: "ended" },
              ...{ flowMs: 800, from },
            }),
          810,
        ),
      ];
      return () => ids.forEach(this.cancelLater);
    },
    watch: (fn) => {
      this.voiceChanged.add(fn);
      return () => this.voiceChanged.delete(fn);
    },
    output: () => expect.unreachable("러너는 소리 출력을 직접 쓰지 않는다"),
    close: () => {
      this.voiceClosed += 1;
    },
  };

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
        at(10, () => rec.onstart?.());
        if (mode === "started") return;
        at(20, () => rec.onaudiostart?.());
        if (mode === "heard" || mode === "soundonly") {
          at(200, () => rec.onsoundstart?.());
          at(210, () => rec.onspeechstart?.());
        }
        if (mode === "heard") {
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
      onstart: null,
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
      aiGapMs: 1_000,
      ai: this.sound,
      doc: this.doc,
      output: () => this.voiceState,
      hop: (state) => {
        if (!this.canHop) return false;
        this.hops.push(state);
        this.saved = state;
        return true;
      },
      createRecognition: this.recognition,
      speech: () => ({
        state: () => ({ speaking: false, pending: false }),
        cancel: () => {
          this.deviceVoice += 1;
        },
        speak: (options, on) => {
          this.deviceVoice += 1;
          this.spoken.push(options.text);
          if (!this.readable) return;
          this.later(() => on.start("기본"), 10);
          const { readError } = this;
          this.later(
            () => (readError === null ? on.end() : on.error(readError)),
            800,
          );
        },
      }),
      direct: (echo, on) => {
        this.directs += 1;
        if (!this.micGiven) {
          const id = this.later(
            () => on.done({ ...measureOf(null), readyState: null }),
            1_000,
          );
          return () => this.cancelLater(id);
        }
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
        this.holds += 1;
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
      unlock: (which) => {
        this.unlockedWith.push(which);
        if (which.ai) this.sound.wake();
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
      audioSession: () => this.session,
      devices: async () => ({
        ...{ count: this.inputs.length, groups: this.inputs, error: null },
      }),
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
    const mode = this.world.mode(this.world.starts);
    const heard = mode === "heard" || mode === "soundonly";
    const result = mode === "heard";
    this.discard?.();
    this.discard = null;
    const close = this.world.open();
    const startAt = this.world.now;
    if (this.world.portStuck) return close;
    const id = this.world.later(() => {
      close();
      if (this.world.lingerMs > 0) this.discard = this.world.open();
      done({
        read: { ok: true, err: null, endAt: startAt - 30 },
        over: false,
        failed: null,
        listens: [
          {
            startAt,
            endAt: this.world.now,
            startMs: 10,
            asMs: 20,
            soundMs: heard ? 200 : null,
            speechMs: heard ? 210 : null,
            resultMs: result ? 600 : null,
            len: result ? 14 : 0,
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
  device: "builtin",
  error: peak === null ? "permission-wait" : null,
});
async function settle() {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}
const MINUTE = 60_000;
const ONLY_GA: Partial<SOptions> = { arms: ["ga"], src: "out" };

describe("S 라운드 — 주소의 물음표 값", () => {
  it("없으면 30분쯤 도는 기본값이고, 갈래 다섯을 모두 돈다", () => {
    expect(sOptionsOf("")).toEqual({
      arms: ["no", "ga", "na", "da", "ra"],
      size: 10,
      minutes: 30,
      holdMs: 3_500,
      shortMs: 300,
      longMs: 4_000,
      src: "auto",
      direct: true,
      fresh: 0,
      hop: 0,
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
      direct: true,
      fresh: 0,
      hop: 0,
    });
    // AI 음성 갈래와 첫 듣기의 되풀이는 주소 값으로 줄 때만 돈다
    expect(sOptionsOf("?arms=ma,ba&fresh=5&hop=999")).toMatchObject({
      ...{ arms: ["ma", "ba"], fresh: 5, hop: 20 },
    });
    expect(sOptionsOf("?arms=xx&n=abc&min=99999&src=zz")).toMatchObject({
      arms: ["no", "ga", "na", "da", "ra"],
      size: 10,
      minutes: 240,
      src: "auto",
    });
  });
});

describe("S 라운드 — 한 번 누른 뒤 혼자 돈다", () => {
  it("누름 하나로 갈래 다섯을 묶음씩 돌며 정한 시간까지 되풀이하고, 요약을 보낸 뒤 끝난다", async () => {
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
    expect(lines.slice(2, 17).map((l) => l.where)).toEqual([
      ...["no", "no", "no"],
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

  it("무음이 한 번도 없는 기본 판은 보내는 줄의 차례 · 수와 듣기 줄의 값이 세 상태를 가르기 전과 같다", async () => {
    const world = new World();
    world.runner({ minutes: 5 }).start();
    await world.run(10 * MINUTE, () => world.view?.step === "done");
    const OLD_KEYS =
      "n,where,i,t,gap,read,src,as,sound,speech,result,len,err,by,open,dur,heard,pre,start,readErr,readGap,shown";
    const [keys] = world.parts("lines").map((b) => String(b.keys));
    expect(keys?.startsWith(OLD_KEYS)).toBe(true);
    const width = OLD_KEYS.split(",").length;
    const rows = world
      .parts("lines")
      .flatMap((b) => b.lines as unknown[][])
      .map((row) => row.slice(0, width));
    // 고치기 전 코드(8422608)로 같은 판을 돌려 뽑은 값이다
    expect(world.bodies.map((b) => b.part)).toEqual([
      ...["begin", "devices", "devices", "gate"],
      ...Array.from({ length: 7 }, () => "lines"),
      "end",
    ]);
    expect([rows.length, world.starts, world.directs]).toEqual([61, 61, 1]);
    expect([world.spoken.length, world.now]).toEqual([20, 310_520]);
    expect(
      createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
    ).toBe("8c37d8a70fdcad5d1b20666b89867e280f08211736207def029782d488f3ff80");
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
    expect(arms).toEqual(new Set(["gate", "no", "ga", "ra"]));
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

describe("S 라운드 — 결과를 거꾸로 읽지 않는다", () => {
  /** 직접 입력을 연 바로 뒤의 듣기만 못 듣는 기기. */
  function clashing(world: World) {
    let seen = 0;
    world.mode = () => {
      const after = world.directs > seen;
      seen = world.directs;
      return after ? "silent" : "heard";
    };
  }

  it("소리 알림만 오고 결과가 끝내 없으면 갈래마다 '결과 없음'으로 세어 끝 요약과 화면에 보이고, 못 들음에는 넣지 않는다", async () => {
    const world = new World();
    world.mode = () => "soundonly";
    world.runner({ src: "out" }).start();
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    const end = world.parts("end")[0] ?? expect.unreachable();
    expect(end).toMatchObject({ end: "done", states: 0 });
    const arms = end.arms as Record<string, number[]>;
    expect(Object.keys(arms)).toEqual(["no", "ga", "na", "da", "ra"]);
    let empty = 0;
    for (const [tried, silent, other, noResult] of Object.values(arms)) {
      expect(tried).toBeGreaterThan(20);
      expect([silent, other, noResult]).toEqual([0, 0, tried]);
      empty += tried ?? 0;
    }
    expect(world.view?.empty).toBe(empty);
    const last = world.views.filter((v) => v.step === "loop").at(-1);
    expect(sStatusText(last ?? expect.unreachable())).toMatch(
      /못 들음 0번 · 결과 없음 \d{2,}번/,
    );
    expect(sStatusText(world.view as SView)).toContain(
      `못 들음 0번, 결과 없음 ${arms.ga?.[0]}번`,
    );
  });

  it("직접 입력 뒤의 듣기만 못 듣는 것이 이어서 두 번이면 까닭을 적고 직접 입력 없이 본 되풀이를 시작한다", async () => {
    const world = new World();
    clashing(world);
    world.runner().start();
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    const gates = world.parts("gate");
    expect(gates.map((b) => [b.heard, b.pass])).toEqual([
      [[true, false], false],
      [[true, false], false],
      [[true, true], true],
    ]);
    expect(gates[1]?.direct).toMatchObject({ level: "sound" });
    expect(gates[2]?.direct).toBeNull();
    expect(world.parts("note")).toMatchObject([
      { note: "direct-clash", gates: 2 },
    ]);
    // 소리 재기에서 둘, 판의 끝에 한 번 더
    expect(world.directs).toBe(3);
    expect(world.parts("last")).toMatchObject([
      { heard: [true, false], direct: { level: "sound" } },
    ]);
    expect(world.parts("begin")[0]).toMatchObject({ direct: "on" });
    expect(world.parts("end")[0]).toMatchObject({
      ...{ end: "done", direct: "clash", states: 0 },
    });
    expect(sStatusText(world.view as SView)).toContain(S_TEXT.directClash);
  });

  it("한 번뿐이거나 직접 입력에도 소리가 없으면 충돌로 보지 않는다", async () => {
    const once = new World();
    once.mode = (n) => (n === 2 ? "silent" : "heard");
    once.runner({ ...ONLY_GA, minutes: 1 }).start();
    await once.run(5 * MINUTE, () => once.view?.step === "done");
    expect(once.parts("gate").map((b) => b.pass)).toEqual([false, true]);
    expect(once.parts("end")[0]).toMatchObject({ direct: "on" });

    const quiet = new World();
    clashing(quiet);
    quiet.peak = () => 0.0001;
    quiet.runner(ONLY_GA).start();
    await quiet.run(MINUTE);
    expect(quiet.parts("gate").length).toBeGreaterThan(3);
    expect(quiet.parts("note")).toEqual([]);
  });

  it("충돌로 끈 뒤 무음 상태가 되어도 직접 입력을 열지 않고, 소리를 재지 않았다고 적으며, 새로 불러온 뒤에도 끈 채다", async () => {
    const world = new World();
    clashing(world);
    const clash = world.mode;
    world.mode = (n) => (n >= 12 ? "silent" : clash(n));
    world.runner({ ...ONLY_GA, minutes: 12 }).start();
    await world.run(30 * MINUTE, () => world.reloads.length > 0);
    expect(world.parts("state")[0]).toMatchObject({
      ...{ alive: false, direct: "clash", span: 1 },
    });
    expect(world.parts("input")).toEqual([]);
    const rungs = Object.fromEntries(
      world.parts("rung").map((b) => [b.rung, [b.did, b.heard]]),
    );
    expect(rungs).toMatchObject({ direct: [false, []], hold: [false, []] });
    expect([world.directs, world.holds]).toEqual([2, 0]);
    const after = new World();
    after.now = world.now;
    after.runner({}, world.reloads[0]).resume();
    await after.run(20 * MINUTE, () => after.view?.step === "done");
    expect(after.parts("resume")[0]).toMatchObject({ direct: "clash" });
    expect(after.parts("end")[0]).toMatchObject({
      ...{ direct: "clash", states: 1, sure: 0, unmeasured: 1 },
    });
    // 되살림에서는 열지 않고, 판의 끝에 한 번 잰다
    expect([after.directs, after.holds]).toEqual([1, 0]);
    expect(after.parts("last")).toHaveLength(1);
    expect(sStatusText(after.view as SView)).toContain("재지 않은 무음 1번");
  });

  it("direct=0 이면 처음부터 끝까지 직접 입력을 한 번도 열지 않는다(못 살려 지켜보는 동안도)", async () => {
    expect(sOptionsOf("?direct=0").direct).toBe(false);
    expect(sOptionsOf("?direct=1").direct).toBe(true);
    const world = new World();
    world.canReload = false;
    deadFrom(world, 10, () => false);
    world.runner({ ...ONLY_GA, direct: false }).start();
    await world.run(90 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("begin")[0]).toMatchObject({ direct: "off" });
    expect(world.parts("gate")).toMatchObject([{ direct: null, pass: true }]);
    expect(world.parts("dead")).toMatchObject([{ sure: null, direct: "off" }]);
    expect(world.parts("watch").length).toBeGreaterThan(5);
    expect(world.parts("end")[0]).toMatchObject({
      ...{ end: "dead", direct: "off", sure: 0, unmeasured: 1 },
    });
    expect([world.directs, world.holds]).toEqual([0, 0]);
    expect(world.maxOpenMics).toBe(1);
  });

  it("직접 입력을 끈 판에서 끝내 못 들으면 소리가 없었다고 하지 않는다", async () => {
    const world = new World();
    world.mode = () => "silent";
    world.runner({ direct: false }).start();
    await world.run(60 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("end")).toMatchObject([
      { end: "unheard", direct: "off" },
    ]);
    expect(world.directs).toBe(0);
    expect(world.parts("self")[0]).toMatchObject({ on: null, off: null });
  });

  it("갈래 no 는 읽지 않고 곧바로 들으며, 읽지 못한 듣기로 세지 않는다", async () => {
    const world = new World();
    world.runner({ arms: ["no"], src: "out", minutes: 2 }).start();
    await world.run(5 * MINUTE, () => world.view?.step === "done");
    expect(world.spoken).toEqual([]);
    const lines = world.lines().filter((l) => l.where === "no");
    expect(lines.length).toBeGreaterThan(10);
    expect(lines[0]).toMatchObject({
      ...{ read: null, readErr: null, readGap: null, by: "cap" },
    });
    expect(world.parts("end")[0]).toMatchObject({
      arms: { no: [lines.length, 0, 0, 0] },
      unread: {},
    });
  });
});

describe("S 라운드 — 기기 꼴마다 끝 요약이 실제와 맞는다", () => {
  /**
   * 새로 불러오면 새 문서(World)로 이어 끝까지 돈다. 문서마다의 상태(연 직접 입력 수)는 새것이다. 다른 화면에 갔다 오면 러너만 새것이고 문서의 셈과 소리
   * 출력은 이어진다.
   */
  async function play(
    device: (doc: World) => void,
    options: Partial<SOptions> = { src: "out" },
  ) {
    const docs: World[] = [];
    let saved: string | undefined;
    for (;;) {
      const doc = new World();
      const old = docs.at(-1);
      doc.now = old?.now ?? 0;
      if (old !== undefined && old.hops.length > 0) {
        doc.doc = old.doc;
        doc.voiceState = old.voiceState;
      }
      device(doc);
      docs.push(doc);
      const runner = doc.runner(options, saved);
      if (saved === undefined) runner.start();
      else runner.resume();
      const over = () =>
        doc.view?.step === "done" || doc.reloads.length + doc.hops.length > 0;
      await doc.run(200 * MINUTE, over);
      expect(over()).toBe(true);
      saved = doc.reloads[0] ?? doc.hops[0];
      if (doc.hops.length > 0) {
        runner.leave();
        await settle();
        // 물러난 러너는 끝 줄을 보내지 않고, 이어 갈 상태도 지우지 않는다
        expect(doc.parts("end")).toEqual([]);
        expect([doc.saved, doc.openMics]).toEqual([doc.hops[0], 0]);
      }
      if (saved === undefined) break;
    }
    const last = docs.at(-1) ?? expect.unreachable();
    const parts = (part: string) => docs.flatMap((doc) => doc.parts(part));
    return {
      docs,
      parts,
      end: last.parts("end")[0] ?? expect.unreachable(),
      text: sStatusText(last.view as SView),
      directs: docs.map((doc) => doc.directs),
      lines: docs.flatMap((doc) => doc.lines()),
      notes: parts("note").map((b) => b.note),
    };
  }
  const opened = (doc: World) => doc.directs + doc.holds > 0;

  it("(다) 직접 입력이 그 문서의 인식을 계속 죽이면 끄고 곧바로 새로 불러오며, 저절로 난 무음이나 살린 방법으로 세지 않는다", async () => {
    const got = await play((doc) => {
      doc.mode = () => (opened(doc) ? "silent" : "heard");
    });
    expect(got.parts("gate").map((b) => [b.heard, b.got])).toEqual([
      [
        [true, false],
        [true, false],
      ],
      [
        [false, false],
        [false, false],
      ],
    ]);
    expect(got.parts("note")).toMatchObject([
      { note: "direct-clash", stays: true },
    ]);
    expect(got.parts("rung")).toMatchObject([{ rung: "reload", alive: true }]);
    expect(got.directs).toEqual([2, 1]);
    expect(got.end).toMatchObject({
      ...{ end: "done", direct: "clash", states: 0, sure: 0, unmeasured: 0 },
      ...{ rungs: {}, reloads: 1 },
      list: [{ where: "gate", made: true, back: "reload" }],
    });
    expect(got.text).toContain(S_TEXT.directClash);
    expect(got.text).not.toContain("다시 들림");
    expect(got.text).not.toContain("진단 뒤에 들림");
  });

  it("(다b) 직접 입력 뒤로 소리 알림만 오고 결과가 없어도 같다", async () => {
    const got = await play((doc) => {
      doc.mode = () => (opened(doc) ? "soundonly" : "heard");
    });
    expect(got.parts("gate").map((b) => [b.heard, b.got, b.pass])).toEqual([
      [[true, true], [true, false], false],
      [[true, true], [false, false], false],
    ]);
    expect(got.directs).toEqual([2, 1]);
    expect(got.end).toMatchObject({ end: "done", direct: "clash", states: 0 });
    const arms = Object.values(got.end.arms as Record<string, number[]>);
    expect(arms.every(([, , , empty]) => empty === 0)).toBe(true);
  });

  it("(나2) 직접 입력이 뒤 10초를 막아도 같다", async () => {
    const got = await play((doc) => {
      let seen = 0;
      let until = 0;
      doc.mode = () => {
        if (doc.directs > seen) until = doc.now + 10_000;
        seen = doc.directs;
        return doc.now < until ? "silent" : "heard";
      };
    });
    expect(got.notes).toEqual(["direct-clash"]);
    expect(got.end).toMatchObject({
      ...{ end: "done", direct: "clash", states: 0, rungs: {} },
    });
  });

  it("(다c) 충돌로 끈 뒤 진짜 무음이 나도 직접 입력을 다시 열지 않아, 다시 들린 방법이 바로 적힌다", async () => {
    const got = await play(
      (doc) => {
        let since = Number.POSITIVE_INFINITY;
        doc.mode = (n) => {
          if (opened(doc)) return "silent";
          if (n % 40 === 0) since = n;
          // 이어서 둘 · 확인 하나 · 그냥 다시 열기 둘까지 못 듣고, 새로 만들면 풀린다
          return n >= since && n - since < 5 ? "silent" : "heard";
        };
      },
      { ...ONLY_GA },
    );
    expect(got.directs).toEqual([2, 1]);
    const states = Number(got.end.states);
    expect(states).toBeGreaterThan(3);
    expect(got.end).toMatchObject({
      unmeasured: states,
      rungs: { same: [states, 0], new: [states, states] },
    });
    expect(got.end.rungs).not.toHaveProperty("reload");
  });

  it("새로 불러와도 살지 않으면 직접 입력이 만든 무음이라고 하지 않는다", async () => {
    let listens = 0;
    const got = await play((doc) => {
      doc.mode = () => (++listens > 1 ? "silent" : "heard");
    });
    expect(got.end).toMatchObject({
      ...{ end: "dead", states: 1, rungs: { reload: [1, 0] } },
      list: [{ made: true, back: null }],
    });
  });

  it("소리 재기 도중 가려졌다 돌아와도 직접 입력이 계속 막는 것을 알아챈다", async () => {
    const world = new World();
    world.mode = () => (opened(world) ? "silent" : "heard");
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(MINUTE, () => world.directs === 1);
    await world.run(4_000);
    runner.hide();
    await world.run(5_000);
    runner.show();
    await world.run(2 * MINUTE, () => world.reloads.length > 0);
    expect(world.parts("note").at(-1)).toMatchObject({
      ...{ note: "direct-clash", stays: true },
    });
    expect(world.parts("state")).toEqual([]);
  });

  it("(바2) 앞 듣기 뒤 4초 안에 다시 열 때만 못 듣는 기기는 직접 입력 탓이라는 판정을 거두고 본 되풀이로 간다", async () => {
    const got = await play(
      (doc) => {
        let endAt = Number.NEGATIVE_INFINITY;
        const real = doc.recognition;
        doc.recognition = () => {
          const rec = real();
          const start = rec.start.bind(rec);
          rec.start = () => {
            start();
            const { onend } = rec;
            rec.onend = () => {
              endAt = doc.now;
              onend?.();
            };
          };
          return rec;
        };
        doc.mode = () => (doc.now - endAt < 4_000 ? "silent" : "heard");
      },
      { arms: ["no", "ga"], src: "out" },
    );
    expect(got.notes).toEqual(["direct-clash", "direct-cleared"]);
    expect(got.parts("gate").map((b) => b.heard)).toEqual(
      Array.from({ length: 4 }, () => [true, false]),
    );
    expect(got.parts("state")[0]).toMatchObject({
      ...{ where: "no", how: "silent", direct: "on", span: 1, base: 0.2 },
    });
    expect(got.end).toMatchObject({ direct: "on", arms: { no: [2, 2, 0, 0] } });
    expect(got.text).not.toContain(S_TEXT.directClash);
  });

  it("(사) 하나 걸러 못 듣는 기기도 본 되풀이를 끝까지 돌며, direct=0 판도 소리 재기에 갇히지 않는다", async () => {
    for (const direct of [true, false]) {
      const got = await play(
        (doc) => {
          doc.mode = (n) => (n % 2 === 0 ? "silent" : "heard");
        },
        { ...ONLY_GA, direct },
      );
      expect(got.notes).toEqual(
        direct ? ["direct-clash", "direct-cleared"] : [],
      );
      expect(got.end).toMatchObject({
        ...{ end: "done", minutes: 30, direct: direct ? "on" : "off" },
      });
      const [tried = 0, silent = 0] = (got.end.arms as { ga: number[] }).ga;
      expect(tried).toBeGreaterThan(100);
      expect(Math.abs(silent - tried / 2)).toBeLessThanOrEqual(1);
      expect(got.text).not.toContain(S_TEXT.directClash);
    }
  });

  it("(가2) 다시 열어 소리 알림만 오고 결과가 없으면 다시 들린 방법 옆에 '결과는 없음'을 붙인다", async () => {
    const got = await play((doc) => {
      doc.mode = (n) => (n <= 20 ? "heard" : n <= 23 ? "silent" : "soundonly");
    });
    expect(got.parts("state")[0]).toMatchObject({ alive: false, got: false });
    expect(got.parts("rung")).toMatchObject([
      { rung: "same", heard: [true, true], got: [false, false], alive: true },
    ]);
    expect(got.end).toMatchObject({
      rungs: { same: [1, 1, 1] },
      list: [{ back: "same", got: false }],
    });
    expect(got.text).toContain(
      "이 무음 뒤 직접 입력을 열기 전에 다시 들림: 그냥 다시 열기 1번(결과는 없음 1번)",
    );
  });

  it("확인 듣기와 지켜보기에서 소리 알림만 온 것도 결과가 없었다고 남긴다", async () => {
    const world = new World();
    world.mode = (n) =>
      n === 8 || n === 9 ? "silent" : n === 10 ? "soundonly" : "heard";
    world.runner({ ...ONLY_GA, minutes: 3 }).start();
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("state")).toMatchObject([{ alive: true, got: false }]);
    expect(world.parts("end")[0]).toMatchObject({ falses: 1, falsesEmpty: 1 });
    expect(sStatusText(world.view as SView)).toContain(
      "잘못 본 무음 1번(결과는 없음 1번)",
    );

    const watched = new World();
    watched.canReload = false;
    deadFrom(watched, 10, () => false);
    const dead = watched.mode;
    watched.mode = (n) =>
      watched.parts("dead").length > 0 ? "soundonly" : dead(n);
    watched.runner(ONLY_GA).start();
    await watched.run(60 * MINUTE, () => watched.view?.step === "done");
    expect(watched.parts("watch")).toMatchObject([
      { heard: [true, true], got: [false, false], alive: true },
    ]);
    expect(watched.parts("end")[0]).toMatchObject({
      list: [{ back: "watch", got: false }],
    });
  });

  it("(마3) 말소리가 들린 적 없이 잡음만 큰 판은 바탕값이 비고, 들린 판은 그때의 최댓값이 함께 실린다", async () => {
    const noise = await play((doc) => {
      doc.peak = () => 0.012;
      doc.mode = () => "silent";
    }, {});
    for (const part of ["state", "dead", "end"]) {
      expect(noise.parts(part)[0], part).toMatchObject({ base: null });
    }
    expect(noise.end).toMatchObject({ end: "dead", sure: 1 });
    expect(noise.text).toContain(S_TEXT.neverHeard);

    // 돌다가 말소리가 그치고 잡음만 남음(마4)
    const stopped = await play((doc) => {
      doc.peak = () => (doc.now < 5 * MINUTE ? 0.2 : 0.012);
      doc.mode = () => (doc.now < 5 * MINUTE ? "heard" : "silent");
    });
    for (const part of ["state", "dead", "end"]) {
      expect(stopped.parts(part)[0], part).toMatchObject({ base: 0.2 });
    }
    expect(stopped.parts("input")[0]).toMatchObject({ on: { peak: 0.012 } });
    expect(stopped.text).not.toContain(S_TEXT.neverHeard);
  });

  it("스스로 내는 소리로 돈 판은 읽지 않는 갈래와 견줄 수 없다고 끝 문구에 적는다", async () => {
    const got = await play(
      (doc) => {
        doc.peak = () => 0.0005;
        doc.mode = (n) => (n > 6 ? "heard" : "silent");
      },
      { minutes: 5 },
    );
    expect(got.end).toMatchObject({ end: "done", src: "self" });
    expect(got.text).toContain(S_TEXT.selfCompare);
    const out = await play(() => undefined, { minutes: 1 });
    expect(out.text).not.toContain(S_TEXT.selfCompare);

    // 스스로 내는 소리는 들렸으므로, 못 살리고 끝나도 말소리가 들린 적이 없다고 하지 않는다
    const dead = await play((doc) => {
      doc.peak = () => (doc.starts > 9 ? 0.2 : 0.0005);
      doc.mode = (n) =>
        n > 6 && n < 20 && doc.now < 5 * MINUTE ? "heard" : "silent";
    }, {});
    expect(dead.end).toMatchObject({ end: "dead", src: "self", base: null });
    expect(dead.text).not.toContain(S_TEXT.neverHeard);
  });

  // ---- 무음의 세 상태(브리프 task10-impl-probe2 요구사항 3) ----

  /** 되풀이 듣기 열 번째부터 못 듣고, back 이 참이 되면 다시 듣는다. */
  const deafUntil =
    (back: (doc: World, n: number) => boolean) =>
    (doc: World): void => {
      if (doc.now === 0) {
        doc.mode = (n) => (n >= 12 && !back(doc, n) ? "silent" : "heard");
      }
    };
  const only = { ...ONLY_GA, minutes: 5 };
  const spans = (lines: Record<string, unknown>[]) =>
    lines
      .filter((l) => l.where !== "gate" && l.where !== "ga")
      .map((l) => `${l.where}:${l.span}`);

  it("무음 뒤에는 직접 입력을 열기 전에 같은 객체와 새 객체로 먼저 다시 듣고, 그 줄들에 상태 1 의 표지가 붙는다", async () => {
    // 이어서 둘 · 확인 하나 · 같은 객체 둘까지 못 듣고 새 객체로 들린다
    const got = await play(
      deafUntil((_, n) => n >= 17),
      only,
    );
    expect(got.parts("rung").map((b) => [b.rung, b.span, b.alive])).toEqual([
      ["same", 1, false],
      ["new", 1, true],
    ]);
    expect(spans(got.lines)).toEqual([
      ...["check:1", "r-same:1", "r-same:1", "r-new:1", "r-new:1"],
    ]);
    // 직접 입력은 소리 재기의 한 번뿐이다
    expect([got.directs, got.parts("input")]).toEqual([[1], []]);
    // 다시 본 되풀이로 가면 표지가 없다
    expect(got.lines.at(-1)).toMatchObject({ where: "ga", span: null });
    expect(got.end).toMatchObject({
      again: { before: { new: [1, 0] }, after: {} },
      list: [{ back: "new", sure: null, late: false }],
    });
    expect(got.text).toContain(
      "이 무음 뒤 직접 입력을 열기 전에 다시 들림: 인식 새로 만들기 1번",
    );
    expect(got.text).not.toContain("진단 뒤에 들림");
  });

  it("무음 줄에는 그 문서에서 연 인식 세션 · 직접 입력의 수와 오디오 상태가 실린다", async () => {
    const got = await play((doc) => {
      deafUntil((_, n) => n >= 17)(doc);
      doc.session = { type: "auto", state: "active" };
      doc.voiceState = "interrupted";
    }, only);
    expect(got.parts("state")).toMatchObject([
      {
        ...{ span: 1, doc: { sessions: 13, directs: 1 } },
        ...{ sess: "auto/active", out: "interrupted" },
      },
    ]);
    expect(got.lines[3]).toMatchObject({
      ...{ doc: 4, sess: "auto/active", out: "interrupted", span: null },
    });
  });

  it("직접 입력을 연 뒤에 다시 들린 것은 '진단 뒤에 들림'으로 따로 세고, 연 동안(2)과 닫은 뒤(3)의 표지가 다르다", async () => {
    // 무음 뒤에 직접 입력을 한 번이라도 더 열면 다시 들린다
    const got = await play(
      deafUntil((doc) => doc.directs > 1),
      only,
    );
    expect(got.parts("input")).toMatchObject([
      {
        ...{ k: 1, span: 2, sure: true, on: { level: "sound" } },
        during: { sess: null, out: null },
        after: { sess: null, out: null },
      },
    ]);
    expect(spans(got.lines)).toEqual([
      ...["check:1", "r-same:1", "r-same:1", "r-new:1", "r-new:1"],
      ...["r-direct:3", "r-direct:3"],
    ]);
    expect(got.end).toMatchObject({
      again: { before: {}, after: { direct: [1, 0] } },
      list: [{ back: "direct", sure: true, late: true }],
    });
    expect(got.text).toContain("진단 뒤에 들림: 직접 입력 열었다 닫기 1번");
    expect(got.text).not.toContain("직접 입력을 열기 전에 다시 들림");
  });

  it("직접 입력을 연 채 듣는 줄은 상태 2 이고, 닫은 뒤의 줄부터 상태 3 이다", async () => {
    const got = await play(
      deafUntil((doc) => doc.holds > 0),
      only,
    );
    const rows = spans(got.lines);
    expect(rows.filter((r) => r.startsWith("r-hold"))).toEqual([
      ...["r-hold:2", "r-hold:2"],
    ]);
    expect(got.parts("rung").at(-1)).toMatchObject({ rung: "hold", span: 2 });
    const dead = await play((doc) => {
      deafUntil(() => false)(doc);
      doc.canReload = false;
    }, only);
    const after = spans(dead.lines);
    const from = after.lastIndexOf("r-hold:2") + 1;
    expect(from).toBeGreaterThan(1);
    expect(after.slice(from).every((row) => row.endsWith(":3"))).toBe(true);
  });

  it("마이크를 받지 못해 직접 입력이 열린 적이 없으면 상태 1 에 머문다", async () => {
    const got = await play(
      (doc) => {
        doc.canReload = false;
        doc.micGiven = false;
        doc.mode = (n) => (n >= 12 ? "silent" : "heard");
      },
      { ...only, holdMs: 2_500 },
    );
    const until = spans(got.lines).filter((row) => /check|r-direct/.test(row));
    expect(until.length).toBeGreaterThan(0);
    expect(until.every((row) => row.endsWith(":1"))).toBe(true);
    expect(got.parts("state")[0]).toMatchObject({ doc: { directs: 0 } });
    expect(got.parts("input")[0]).toMatchObject({ span: 1, sure: null });
  });

  it("화면 문구는 다시 들린 까닭을 단정하는 말을 쓰지 않는다", () => {
    const source = readFileSync("src/app/dev/mic-probe/probe-text.ts", "utf8");
    const own = source.slice(source.indexOf("export const S_TEXT"));
    expect(own.length).toBeGreaterThan(1_000);
    expect(own).not.toMatch(/되살|살린|살아났|고쳐|고쳤|원인|합격|불합격|—/);
  });

  // ---- 끝 문구(요구사항 5) ----

  it("(N-1) 직접 입력을 한 번도 재지 못한 판은 모름으로 적고, 들은 적이 있으면 '말소리가 들린 적이 없어서'라고 하지 않는다", async () => {
    const got = await play((doc) => {
      doc.canReload = false;
      doc.peak = () => null;
      deafUntil(() => false)(doc);
    }, only);
    expect(got.parts("input")).toMatchObject([{ sure: null }]);
    expect(got.end).toMatchObject({
      ...{ end: "dead", base: null, sure: 0, unmeasured: 1 },
    });
    expect(got.text).not.toContain(S_TEXT.neverHeard);
    expect(got.text).toContain("재지 않은 무음 1번");
  });

  it("(N-2) 직접 입력을 연 뒤 처음부터 못 들은 판은 저절로 난 무음인지 알 수 없다고 적는다", async () => {
    const got = await play((doc) => {
      // 첫 문서는 첫 듣기에 결과가 없고, 직접 입력을 연 뒤로 아무것도 못 듣는다
      const first = doc.now === 0;
      doc.mode = () =>
        !first ? "heard" : opened(doc) ? "silent" : "soundonly";
    }, only);
    expect(got.parts("state")[0]).toMatchObject({ where: "gate", span: 3 });
    expect(got.end).toMatchObject({ states: 1, gated: 1 });
    expect(got.text).toContain("저절로 난 것인지 알 수 없는 무음 1번");
    expect(got.text).not.toContain("직접 입력을 열기 전에 다시 들림");
    expect(got.text).toContain("진단 뒤에 들림");
  });

  it("(N-3) 직접 입력을 끄고 돈 판은 끝에 듣기 · 직접 입력 · 듣기를 한 번 재고, 그것을 갈래의 셈에 넣지 않는다", async () => {
    const got = await play((doc) => {
      doc.mode = () => (opened(doc) ? "silent" : "heard");
    });
    expect(got.parts("last")).toMatchObject([
      { heard: [true, false], got: [true, false], direct: { level: "sound" } },
    ]);
    expect(got.lines.slice(-2).map((l) => l.where)).toEqual(["last", "last"]);
    expect(Object.keys(got.end.arms as object)).not.toContain("last");
    expect(got.text).toContain(
      "끝에 한 번 더 잰 직접 입력: 소리 있음(앞 듣기 들림, 뒤 듣기 못 들음)",
    );
  });

  // ---- AI 음성 길(요구사항 1) ----

  it("AI 음성 갈래만 도는 판은 기기 음성을 한 번도 건드리지 않고, 소리 끝에서 수업의 틈만큼 뒤에 듣는다", async () => {
    const got = await play(() => undefined, {
      ...{ arms: ["ma", "ba"], src: "out", minutes: 5 },
    });
    const [doc] = got.docs;
    expect(doc?.deviceVoice).toBe(0);
    expect(doc?.unlockedWith).toEqual([{ device: false, ai: true }]);
    const ma = got.lines.filter((l) => l.where === "ma");
    expect(ma.length).toBeGreaterThan(5);
    expect(doc?.voicePlays).toBe(ma.length);
    expect(ma[0]).toMatchObject({
      ...{ read: true, readErr: null, readGap: 1_000, out: "running" },
      ai: {
        ...{ say: -1_800, said: -1_000, how: "ended", flow: 800, wake: 0 },
        ...{ in: false, at: ["running", "running", "running"] },
      },
    });
    expect(got.end).toMatchObject({ end: "done" });
    expect(got.text).toMatch(/AI 음성 뒤 듣기 \d+번 중 들림 \d+번/);
    expect(got.text).toMatch(/AI 음성 직후 첫 마이크: \d+번 중 들림/);
    expect(got.text).toContain("기기 음성 직후 첫 마이크: 없었음");
  });

  it("끝 요약은 기기 음성과 AI 음성의 짝을 나란히 보인다", async () => {
    const got = await play(() => undefined, {
      ...{ arms: ["ba", "ma", "da", "ga"], src: "out", minutes: 6, size: 2 },
    });
    const at = [
      ...["보호 없는 수업", "AI 음성 뒤 듣기", "회화", "AI 음성 회화"],
    ].map((arm) => got.text.indexOf(` · ${arm} `));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("듣는 도중에 바뀐 소리 출력의 상태와 시각이 줄에 남고, 오디오 맥락을 다시 만드는 되살림은 하지 않는다", async () => {
    const got = await play(
      (doc) => {
        doc.canReload = false;
        doc.mode = (n) => {
          if (n === 6) doc.later(() => doc.setVoice("interrupted"), 500);
          if (n === 7) doc.setVoice("running");
          return n >= 12 ? "silent" : "heard";
        };
      },
      { arms: ["ma"], src: "out", minutes: 5 },
    );
    const changed = got.lines.filter((l) => l.ch !== null);
    expect(changed[0]).toMatchObject({
      ...{ ch: [[500, "interrupted"]], out: "interrupted" },
      ai: { at: ["running", "running", "interrupted"] },
    });
    expect(got.docs[0]?.audioRenewed).toBe(0);
    expect(got.parts("rung").find((b) => b.rung === "audio")).toMatchObject({
      did: false,
      heard: [],
    });
  });

  it("소리 출력이 누름 없이 깨지 않으면 적고 누름을 청하며, 아무도 누르지 않으면 AI 음성 갈래만 빼고 이어 간다", async () => {
    const world = new World();
    world.voiceWakes = false;
    world
      .runner({ arms: ["ga", "ma", "ba"], src: "out", minutes: 5, size: 2 })
      .start();
    await world.run(5 * MINUTE, () => world.view?.step === "press");
    expect(world.parts("note").at(-1)).toMatchObject({
      ...{ note: "voice-asleep", state: "suspended", pressed: false },
    });
    expect(sStatusText(world.view as SView)).toContain("눌러");
    await world.run(30 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("note").at(-1)).toMatchObject({
      ...{ note: "voice-off", arms: ["ma", "ba"] },
    });
    const end = world.parts("end")[0] ?? expect.unreachable();
    expect(end).toMatchObject({ end: "done" });
    expect(Object.keys(end.arms as object)).toEqual(["ga"]);
    expect(
      world.lines().filter((l) => l.where === "ga").length,
    ).toBeGreaterThan(10);
  });

  it("누르면 AI 음성 갈래가 이어지고, AI 음성 갈래뿐인데 끝내 깨지 않으면 그 까닭으로 끝난다", async () => {
    const pressed = new World();
    const options: Partial<SOptions> = {
      ...{ arms: ["ma"], src: "out", minutes: 3 },
    };
    pressed.voiceWakes = false;
    const runner = pressed.runner(options);
    runner.start();
    await pressed.run(5 * MINUTE, () => pressed.view?.step === "press");
    pressed.voiceWakes = true;
    runner.press();
    await pressed.run(20 * MINUTE, () => pressed.view?.step === "done");
    expect(pressed.parts("end")[0]).toMatchObject({ end: "done" });
    expect(pressed.voicePlays).toBeGreaterThan(5);

    const none = new World();
    none.voiceWakes = false;
    none.runner(options).start();
    await none.run(60 * MINUTE, () => none.view?.step === "done");
    expect(none.parts("end")[0]).toMatchObject({ end: "no-voice" });
    expect(none.openMics).toBe(0);
  });

  // ---- 고침 1(검토 rev10-probe2) ----

  it("(I-1) 소리 출력이 기다리는 동안 스스로 돌아오면 누름 없이 이어 가고 AI 음성 갈래를 빼지 않는다", async () => {
    for (const arms of [
      ["ga", "ma"],
      ["ma", "ba"],
    ] as SArm[][]) {
      const world = new World();
      world.voiceWakes = false;
      world.runner({ arms, src: "out", minutes: 4, size: 2 }).start();
      await world.run(5 * MINUTE, () => world.view?.step === "press");
      const from = world.now;
      world.later(() => world.setVoice("running"), 5_000);
      const notes = () => world.parts("note").map((b) => b.note);
      await world.run(MINUTE, () => notes().includes("voice-awake"));
      expect(world.now - from).toBeLessThan(6_000);
      expect(world.parts("note").at(-1)).toMatchObject({
        ...{ note: "voice-awake", pressed: false },
      });
      await world.run(20 * MINUTE, () => world.view?.step === "done");
      const end = world.parts("end")[0] ?? expect.unreachable();
      expect(end).toMatchObject({ end: "done", voiceOff: false });
      expect(Object.keys(end.arms as object).sort()).toEqual([...arms].sort());
      // 깨어나기까지 걸린 시간이 그 소리의 줄에 남는다
      const first = world.lines().find((l) => l.where === "ma");
      expect((first?.ai as { wake: number } | undefined)?.wake).toBeGreaterThan(
        5_000,
      );
    }
  });

  it("(I-1) 상태 바뀜 알림이 오지 않아도 AI 음성 갈래를 빼기 바로 앞에서 한 번 더 본다", async () => {
    const world = new World();
    world.voiceWakes = false;
    world
      .runner({ arms: ["ga", "ma"], src: "out", minutes: 4, size: 2 })
      .start();
    await world.run(5 * MINUTE, () => world.view?.step === "press");
    // 알림 없이 상태만 돌아온다
    world.later(() => {
      world.voiceState = "running";
    }, 50_000);
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("end")[0]).toMatchObject({ voiceOff: false });
    expect(world.parts("note").map((b) => b.note)).not.toContain("voice-off");
  });

  it("(I-2) 그 문서에서 직접 입력을 한 번도 열지 않은 채 난 무음을 끝 줄과 문구에 따로 싣는다", async () => {
    const used = await play(
      deafUntil((_, n) => n >= 17),
      only,
    );
    expect(used.end).toMatchObject({
      ...{ states: 1, unopened: 0, unopenedAgain: 0 },
    });
    expect(used.text).toContain(
      "무음 상태 1번(그 문서에서 직접 입력을 이미 연 적이 있는 것 1번, 한 번도 열지 않은 것 0번)",
    );
    const clean = await play(
      (doc) => {
        doc.mode = (n) => (n >= 12 && n < 17 ? "silent" : "heard");
      },
      { ...only, direct: false },
    );
    expect(clean.end).toMatchObject({
      ...{ states: 1, unopened: 1, unopenedAgain: 1 },
      list: [{ back: "new", unopened: true, late: false }],
    });
    expect(clean.text).toContain("한 번도 열지 않은 것 1번)");
    expect(clean.text).toContain(
      "이 무음 뒤 직접 입력을 열기 전에 다시 들림: 인식 새로 만들기 1번(그 가운데 그 문서에서 직접 입력을 한 번도 열지 않은 무음 1번)",
    );
  });

  // ---- 직접 입력을 무음 뒤에만 여는 판(direct=late, 브리프 2026-12-23-AI-수업-구조-재검토/task10-impl-probe3) ----

  const late: Partial<SOptions> = { ...only, direct: "late" };
  /** 자리마다 그때까지 직접 입력을 연 수. */
  const directsBy = (doc: World) => {
    const seen: [part: string, directs: number][] = [];
    const { deps } = doc;
    doc.deps = () => {
      const made = deps.call(doc);
      return {
        ...made,
        send: (body, reply) => {
          seen.push([String(JSON.parse(body).part), doc.directs + doc.holds]);
          made.send(body, reply);
        },
      };
    };
    return seen;
  };

  it("direct=late 는 주소 값으로만 켜지고, 무음이 없는 판은 끝의 last 전까지 직접 입력을 한 번도 열지 않는다", async () => {
    expect(sOptionsOf("?direct=late").direct).toBe("late");
    expect(sOptionsOf("?direct=1").direct).toBe(true);
    let seen: ReturnType<typeof directsBy> = [];
    const got = await play((doc) => {
      seen = directsBy(doc);
    }, late);
    expect(got.parts("begin")).toMatchObject([
      { direct: "late", options: { direct: "late" } },
    ]);
    expect(seen.map(([part]) => part).slice(-2)).toEqual(["last", "end"]);
    expect(
      seen.filter(([part, n]) => n > 0 && !/^(last|end|devices)$/.test(part)),
    ).toEqual(
      // 끝에 모아 둔 줄은 last 바로 앞에 나간다
      [["lines", 1]],
    );
    expect(got.directs).toEqual([1]);
    expect(got.parts("last")).toMatchObject([
      { heard: [true, true], direct: { level: "sound" } },
    ]);
    expect(got.end).toMatchObject({
      ...{ end: "done", direct: "late", states: 0, quiets: 0 },
    });
    expect(got.text).toContain("끝에 한 번 더 잰 직접 입력: 소리 있음");
  });

  it("direct=late: 소리가 있는 무음은 same · new 를 직접 입력 없이 밟고 direct 단에서 처음 열며, 남은 단을 그대로 이어 간다", async () => {
    let seen: ReturnType<typeof directsBy> = [];
    const got = await play((doc) => {
      deafUntil((d) => d.holds > 0)(doc);
      seen = directsBy(doc);
    }, late);
    expect(got.parts("rung").map((b) => [b.rung, b.span, b.did])).toEqual([
      ["same", 1, true],
      ["new", 1, true],
      ["direct", 3, true],
      ["hold", 2, true],
    ]);
    // 처음 연 것은 new 의 줄 뒤, input 의 줄 앞이다
    const before = seen.filter(([part]) => /state|rung|input/.test(part));
    expect(before.slice(0, 4)).toEqual([
      ...[["state", 0] as const, ["rung", 0] as const, ["rung", 0] as const],
      ["input", 2],
    ]);
    expect(got.parts("input")).toMatchObject([
      { k: 1, span: 2, sure: true, on: { level: "sound" } },
    ]);
    expect(got.parts("state")[0]).toMatchObject({
      ...{ span: 1, direct: "late", doc: { directs: 0 } },
    });
    expect(spans(got.lines).slice(0, 9)).toEqual([
      ...["check:1", "r-same:1", "r-same:1", "r-new:1", "r-new:1"],
      ...["r-direct:3", "r-direct:3", "r-hold:2", "r-hold:2"],
    ]);
    expect(got.end).toMatchObject({
      ...{ states: 1, sure: 1, unopened: 1, unopenedAgain: 0, quiets: 0 },
      list: [{ back: "hold", sure: true, late: true, unopened: true }],
    });
    // 되돌아온 본 되풀이에서는 더 열지 않는다: direct 단의 둘과 끝의 하나
    expect([got.directs, got.docs[0]?.holds]).toEqual([[3], 1]);
  });

  it("direct=late: 한 번 연 문서에서 다시 난 무음은 한 번도 열지 않은 무음으로 세지 않는다", async () => {
    const got = await play((doc) => {
      doc.mode = (n) =>
        (n >= 12 && doc.directs === 0) || (n >= 40 && doc.directs < 3)
          ? "silent"
          : "heard";
    }, late);
    expect(got.parts("state").map((b) => b.doc)).toMatchObject([
      { directs: 0 },
      { directs: 2 },
    ]);
    expect(got.end).toMatchObject({ states: 2, unopened: 1 });
  });

  it("direct=late: 직접 입력에도 소리가 없으면 무음으로 세지 않고, 남은 단 없이 소리 재기로 돌아가 소리를 키워 달라고 한다", async () => {
    for (const quiet of [0, 0.004]) {
      const got = await play((doc) => {
        doc.peak = () => quiet;
        // 소리 재기로 돌아온 뒤에 말소리가 돌아온다
        const back = () =>
          doc.views.filter((v) => v.outside === "quiet").length > 3;
        doc.mode = (n) => (n >= 12 && !back() ? "silent" : "heard");
      }, late);
      expect(got.parts("rung").map((b) => b.rung)).toEqual(["same", "new"]);
      expect(got.parts("input")).toMatchObject([{ span: 2, sure: false }]);
      expect(got.docs[0]?.holds).toBe(0);
      const order = got.docs[0]?.bodies.map((b) => b.part) ?? [];
      const next = order
        .slice(order.indexOf("input") + 1)
        .filter((part) => part !== "lines" && part !== "devices");
      expect(next[0]).toBe("gate");
      const texts = got.docs[0]?.views.map(sStatusText) ?? [];
      expect(texts).toContain(S_TEXT.quietOutside);
      // 다시 들려 본 되풀이로 가면 그 글이 사라지고, 끝까지 돈다
      expect(got.docs[0]?.views.at(-1)?.outside).toBeNull();
      expect(got.end).toMatchObject({
        ...{ end: "done", states: 0, sure: 0, unopened: 0, quiets: 1 },
        list: [{ quiet: true, sure: false }],
      });
      expect(got.end.rungs).toEqual({});
      expect(got.end.again).toEqual({ before: {}, after: {} });
      expect(got.docs[0]?.view?.states).toBe(0);
      // 돌아온 소리 재기의 줄은 무음의 줄이 아니다
      const gates = got.lines.filter((l) => l.where === "gate");
      expect(gates.length).toBeGreaterThan(4);
      expect(gates.every((l) => l.span === null)).toBe(true);
      expect(got.text).toContain("무음으로 세지 않은 것 1번");
    }
  });

  it("direct=late: 소리 없음을 안 때 시간이 이미 다 됐으면 소리를 기다리지 않고 끝낸다", async () => {
    const got = await play(
      (doc) => {
        doc.peak = () => 0;
        doc.mode = (n) => (n >= 11 ? "silent" : "heard");
      },
      { ...late, minutes: 1 },
    );
    expect(got.end).toMatchObject({ end: "done", quiets: 1, states: 0 });
    expect(got.parts("last")).toHaveLength(1);
  });

  it("direct=late: 직접 입력을 재지 못한 무음은 소리 없음으로 보지 않는다", async () => {
    const got = await play((doc) => {
      doc.canReload = false;
      doc.peak = () => null;
      deafUntil(() => false)(doc);
    }, late);
    expect(got.end).toMatchObject({
      ...{ end: "dead", states: 1, unmeasured: 1, quiets: 0 },
    });
  });

  it("direct=late: 소리 재기를 끝내 통과하지 못하거나 못 살린 판도 끝에 last 를 한 번 재고, 지켜보는 동안에는 열지 않는다", async () => {
    const never = await play((doc) => {
      doc.mode = () => "silent";
    }, late);
    expect(never.end).toMatchObject({ end: "unheard", direct: "late" });
    expect(never.parts("last")).toMatchObject([
      { heard: [false, false], direct: { level: "sound" } },
    ]);
    expect(never.directs).toEqual([1]);

    let seen: ReturnType<typeof directsBy> = [];
    const dead = await play(
      (doc) => {
        doc.canReload = false;
        deafUntil(() => false)(doc);
        seen = directsBy(doc);
      },
      { ...late, minutes: 30 },
    );
    expect(dead.end).toMatchObject({ end: "dead", states: 1, unopened: 1 });
    expect(dead.parts("last")).toHaveLength(1);
    const watched = seen.filter(([part]) => /dead|watch/.test(part));
    expect(watched.length).toBeGreaterThan(3);
    // direct 단의 둘과 hold 하나뿐이다
    expect(new Set(watched.map(([, n]) => n))).toEqual(new Set([3]));
  });

  it("direct=late: 듣기 둘이 모두 들린 회차가 연달아 두 번이어야 소리 재기를 통과한다", async () => {
    const heard = (rounds: string) => async () => {
      const got = await play((doc) => {
        doc.mode = (n) => (rounds[n - 1] === "x" ? "silent" : "heard");
      }, late);
      return got.parts("gate").map((b) => b.pass);
    };
    expect(await heard("oooo")()).toEqual([false, true]);
    // 한 회차만 둘 다 들리고 다음 회차에 못 들으면 처음부터 센다
    expect(await heard("ooxxoooo")()).toEqual([false, false, false, true]);
    expect(await heard("oooxoooo")()).toEqual([false, false, false, true]);
    // 앞 듣기만 들린 회차가 이어져도 통과하지 않는다(다른 판은 본 되풀이로 간다)
    expect(await heard("oxoxoxoooo")()).toEqual([
      ...[false, false, false, false, true],
    ]);
  });

  it("direct=late: 소리 재기에서 들리다 말다가 이어지면 소리를 조금 키워 달라고 하고, 다른 판에는 보이지 않는다", async () => {
    const texts = async (rounds: string, direct: SOptions["direct"]) => {
      const got = await play(
        (doc) => {
          doc.mode = (n) => (rounds[n - 1] === "x" ? "silent" : "heard");
        },
        { ...late, direct },
      );
      return got.docs.flatMap((doc) => doc.views).map(sStatusText);
    };
    expect(await texts("xoxxoxxx", "late")).toContain(S_TEXT.unsteady);
    // 처음에 없다가 들리기 시작한 것과 한 번 놓친 것은 들리다 말다가 아니다
    expect(await texts("xxxxoooo", "late")).not.toContain(S_TEXT.unsteady);
    expect(await texts("ooxxoooo", "late")).not.toContain(S_TEXT.unsteady);
    for (const direct of [true, false]) {
      expect(await texts("xoxxoxxx", direct)).not.toContain(S_TEXT.unsteady);
    }
    expect(S_TEXT.guide).toContain("보통 말하는 크기로");
  });

  it("direct=late 가 아닌 판의 끝 줄에는 새 칸이 없다", async () => {
    for (const direct of [true, false]) {
      const got = await play(() => undefined, { ...only, direct });
      expect(got.end).not.toHaveProperty("quiets");
      expect(got.parts("last")).toEqual([]);
    }
    // 기본 판은 직접 입력에 소리가 없어도 남은 단을 그대로 밟고 무음으로 센다
    const silent = await play((doc) => {
      doc.canReload = false;
      doc.peak = () => 0;
      deafUntil((d) => d.holds > 0)(doc);
    }, only);
    expect(silent.parts("rung").map((b) => b.rung)).toEqual([
      ...["same", "new", "direct", "hold"],
    ]);
    expect(silent.end).toMatchObject({ states: 1, sure: 0 });
  });

  // ---- 고침 1(검토 task10-rev-probe3) ----

  /** 듣기마다의 꼴을 정한다. x 는 못 들음, 줄이 끝나면 rest 다. */
  const by = (rounds: string, rest: Mode) => (n: number) =>
    n > rounds.length ? rest : rounds[n - 1] === "x" ? "silent" : "heard";

  it("(I-1) direct=late 의 끝 문구는 소리가 있던 무음과 알 수 없는 것을 갈라 적고, 작았던 소리를 무음의 재현이나 되살아남으로 적지 않는다", async () => {
    // 이어서 둘 · 확인을 못 듣고 그냥 다시 열어 들린다. 그 뒤 직접 입력에도 소리가 없다
    const weak = await play((doc) => {
      doc.peak = () => 0;
      doc.mode = by(`${"o".repeat(11)}xxxoo`, "heard");
    }, late);
    expect(weak.end).toMatchObject({
      ...{ states: 1, sure: 0, unmeasured: 1, unopened: 1, quiets: 0 },
      last: { direct: { level: "silent" } },
    });
    expect(weak.text).toContain(
      "소리가 있던 무음 0번 · 소리를 재지 못해 알 수 없는 것 1번 · 재지 못한 것은 말소리가 작았던 것일 수 있어요",
    );
    expect(weak.text).toContain("알 수 없는 것이 다시 들린 때: 그냥 다시 열기");
    expect(weak.text).not.toMatch(
      /무음 상태|한 번도 열지 않은|이 무음 뒤|재지 않은 무음/,
    );

    // 소리 없음으로 세지 않은 것이 있어도 같다
    const quiet = await play((doc) => {
      doc.peak = () => (doc.now < 3 * MINUTE ? 0 : 0.2);
      doc.mode = by(`${"o".repeat(11)}xxxoo${"o".repeat(4)}`, "heard");
      const { mode } = doc;
      doc.mode = (n) =>
        n > 24 && !doc.views.some((v) => v.outside === "quiet")
          ? "silent"
          : mode(n);
    }, late);
    expect(quiet.end).toMatchObject({ unmeasured: 1, quiets: 1 });
    expect(quiet.text).toContain(S_TEXT.maybeFaint);

    // 소리가 있던 무음뿐이면 그 말을 붙이지 않는다
    const sure = await play(
      deafUntil((doc) => doc.holds > 0),
      late,
    );
    expect(sure.text).toContain(
      "소리가 있던 무음 1번 · 소리를 재지 못해 알 수 없는 것 0번",
    );
    expect(sure.text).toContain("진단 뒤에 들림: 직접 입력을 연 채 듣기 1번");
    expect(sure.text).not.toContain(S_TEXT.maybeFaint);
  });

  it("(I-2) direct=late: 곧바로 다시 연 듣기만 못 듣는 기기도 본 되풀이에 이르러 끝까지 돈다", async () => {
    const got = await play(
      (doc) => {
        let lastAt = Number.NEGATIVE_INFINITY;
        doc.mode = () => {
          const soon = doc.now - lastAt < 6_000;
          lastAt = doc.now;
          return soon ? "silent" : "heard";
        };
      },
      { ...late, minutes: 30 },
    );
    expect(got.parts("gate").map((b) => b.pass)).toEqual(
      Array.from({ length: 4 }, () => false),
    );
    expect(got.end).toMatchObject({ end: "done", direct: "late" });
    const [tried = 0] = (got.end.arms as { ga: number[] }).ga;
    expect(tried).toBeGreaterThan(50);
    expect(got.notes).toEqual([]);
    // 이어지지 않으면 보내지 않는다: 셋 뒤에 끊기면 처음부터 센다
    const cut = await play((doc) => {
      doc.mode = by("oxoxoxxxoxoxox", "heard");
    }, late);
    expect(cut.parts("gate")).toHaveLength(9);
  });

  it("(I-3) direct=late: 관문에 여러 번 돌아와도 관문에서 기다린 시간의 합이 상한을 넘으면 끝난다", async () => {
    const got = await play(
      (doc) => {
        doc.peak = () => 0;
        // 관문에 돌아올 때마다 12분을 기다린 뒤 들리고, 본 되풀이로 가면 곧 못 듣는다
        let since: number | null = null;
        doc.mode = () => {
          if (doc.view?.step !== "gate") {
            since = null;
            return "silent";
          }
          since ??= doc.now;
          return doc.now - since < 12 * MINUTE ? "silent" : "heard";
        };
      },
      { ...late, minutes: 30 },
    );
    expect(got.end).toMatchObject({ end: "unheard", quiets: 2 });
    expect(got.parts("last")).toHaveLength(1);
    const minutes = (got.docs[0]?.now ?? 0) / MINUTE;
    expect(minutes).toBeGreaterThan(30);
    expect(minutes).toBeLessThan(36);
  });

  it("(I-3) direct=late: 화면이 가려져 있던 시간은 관문에서 기다린 시간에 넣지 않는다", async () => {
    const world = new World();
    world.mode = () => "silent";
    const runner = world.runner(late);
    runner.start();
    await world.run(5 * MINUTE);
    runner.hide();
    await world.run(60 * MINUTE);
    runner.show();
    await world.run(20 * MINUTE);
    expect(world.view?.step).toBe("gate");
    await world.run(10 * MINUTE, () => world.view?.step === "done");
    expect(world.parts("end")).toMatchObject([{ end: "unheard" }]);
  });

  it("(I-4) direct=late: 시작할 때 마이크 권한이 허용이 아니면 안내를 보이되 판을 막지 않고 직접 입력도 열지 않는다", async () => {
    const start = async (permission: string, direct: SOptions["direct"]) => {
      const world = new World();
      const made = world.deps();
      world.deps = () => ({
        ...made,
        env: () => ({ device: "iPad", micPermission: permission }),
      });
      const runner = world.runner({ ...only, direct });
      runner.start();
      await world.run(MINUTE);
      return { world, runner };
    };
    const { world, runner } = await start("prompt", "late");
    expect(world.view).toMatchObject({ step: "loop", askMic: true });
    expect(world.directs).toBe(0);
    // 도중에 허용으로 바뀌면 거둔다
    runner.permission("granted");
    expect(world.view?.askMic).toBe(false);
    runner.permission("prompt");
    expect(world.view?.askMic).toBe(true);
    expect((await start("granted", "late")).world.view?.askMic).toBe(false);
    for (const direct of [true, false]) {
      const other = await start("prompt", direct);
      other.runner.permission("denied");
      expect(other.world.view?.askMic).toBe(false);
    }
  });

  it("(M-2) direct=late 의 unheard 문구는 끝에 잰 직접 입력과 어긋나지 않는다", async () => {
    const ended = async (
      peak: number | null,
      direct: SOptions["direct"] = "late",
    ) =>
      (
        await play(
          (doc) => {
            doc.peak = () => peak;
            doc.mode = () => "silent";
          },
          { ...only, direct },
        )
      ).text;
    const unknown = "소리가 없었는지 인식이 안 된 것인지는 몰라요";
    for (const peak of [0, 0.004]) {
      const text = await ended(peak);
      expect(text).not.toContain(unknown);
      expect(text).toContain("끝에 재 보니 말소리가 작거나 들리지 않았어요.");
    }
    const sound = await ended(0.2);
    expect(sound).not.toContain(unknown);
    expect(sound).toContain("끝에 재 보니 소리는 들어오고 있었어요.");
    // 재지 못했거나 열지 않는 판은 모르는 그대로다
    expect(await ended(null)).toContain(unknown);
    expect(await ended(0, false)).toContain(unknown);
  });

  it("(I-3) 기기 음성과 AI 음성을 섞은 판은 막지 않고 note 줄 · 끝 줄 · 문구에 적는다", async () => {
    const both = await play(() => undefined, {
      ...{ arms: ["ga", "ma"], src: "out", minutes: 3, size: 2 },
    });
    expect(both.parts("note")[0]).toMatchObject({
      ...{ note: "voice-mixed", arms: ["ga", "ma"] },
    });
    expect(both.end).toMatchObject({ end: "done", mixed: true });
    expect(both.text).toContain(S_TEXT.mixed);
    // 읽지 않는 갈래는 기기 음성이 아니므로 섞인 것이 아니고, 기기 음성을 건드리지도 않는다
    for (const arms of [
      ["ma", "ba"],
      ["no", "ma"],
      ["ga", "da"],
    ] as SArm[][]) {
      const one = await play(() => undefined, {
        ...{ arms, src: "out", minutes: 3, size: 2 },
      });
      expect(one.notes).not.toContain("voice-mixed");
      expect(one.end).toMatchObject({ mixed: false });
      expect(one.text).not.toContain(S_TEXT.mixed);
      if (arms.includes("ma")) expect(one.docs[0]?.deviceVoice).toBe(0);
    }
    expect(S_TEXT.guide).toContain("두 판으로 나눠");
  });

  it("(M-2) 끝에 잰 직접 입력이 가르지 못할 만큼 작으면 '소리 있음'이라고 하지 않는다", async () => {
    const got = await play((doc) => {
      doc.mode = () => (opened(doc) ? "silent" : "heard");
      if (doc.now > 0) doc.peak = () => 0.005;
    });
    expect(got.parts("last")).toMatchObject([{ direct: { level: "faint" } }]);
    expect(got.text).toContain(
      "끝에 한 번 더 잰 직접 입력: 소리가 너무 작아 가르지 못함",
    );
  });

  it("(M-3) 빠진 AI 음성 갈래와 도중에 그만둔 첫 듣기의 되풀이가 끝 줄과 문구에 있다", async () => {
    const got = await play(
      (doc) => {
        doc.voiceWakes = false;
        doc.canHop = false;
      },
      { arms: ["ga", "ma"], src: "out", minutes: 3, size: 2, hop: 4 },
    );
    expect(got.end).toMatchObject({
      voiceOff: true,
      tripsOff: [{ kind: "hop", done: 0, of: 4, why: "not-moved" }],
    });
    expect(got.text).toContain("AI 음성은 소리 출력이 깨지 않아 뺐어요");
    expect(got.text).toContain(
      "화면 전환 직후 첫 마이크는 4번 가운데 0번만 재고 그만둠",
    );
    const whole = await play(() => undefined, { ...only, hop: 2 });
    expect(whole.end).toMatchObject({ voiceOff: false, tripsOff: [] });
    expect(whole.text).not.toContain("그만둠");
  });

  // ---- 첫 듣기의 되풀이와 네 상황(요구사항 2 · 4) ----

  it("fresh=3 이면 쪽을 세 번 새로 불러와 문서마다 첫 듣기를 하나씩 열고, 그 문서들에서는 직접 입력을 열지 않은 채 본 되풀이로 간다", async () => {
    let docs = 0;
    const got = await play(
      (doc) => {
        docs += 1;
        // 새로 불러온 첫 문서의 첫 듣기만 못 듣는다
        const deaf = docs === 2;
        doc.mode = (n) => (deaf && n === 1 ? "silent" : "heard");
      },
      { ...only, fresh: 3 },
    );
    expect(got.docs).toHaveLength(4);
    expect(got.directs).toEqual([1, 0, 0, 0]);
    expect(got.parts("first")).toMatchObject([
      { kind: "fresh", k: 1, of: 3, heard: "silent", got: false, start: 10 },
      { kind: "fresh", k: 2, heard: "heard", got: true, press: false },
      { kind: "fresh", k: 3, as: 20, asked: false },
    ]);
    expect(got.parts("resume")).toMatchObject([
      ...Array.from({ length: 3 }, () => ({ after: "fresh" })),
    ]);
    const lines = got.lines.filter((l) => l.where === "fresh");
    expect(lines.map((l) => l.doc)).toEqual([1, 1, 1]);
    // 못 들어도 무음 확인으로 가지 않는다
    expect(got.parts("state")).toEqual([]);
    expect(got.end).toMatchObject({ firsts: { fresh: [3, 1, 0, 0] } });
    expect(got.text).toContain(
      "수업 시작 첫 마이크: 3번 중 들림 2번, 못 들음 1번, 결과 없음 0번",
    );
    // 본 되풀이는 첫 듣기의 되풀이에 쓴 만큼 늦게 끝난다(시간이 줄지 않는다)
    const plain = await play(() => undefined, only);
    const over = (docs: World[]) => docs.at(-1)?.now ?? 0;
    expect(over(got.docs) - over(plain.docs)).toBeGreaterThan(9_000);
  });

  it("새로 불러온 뒤 마이크에 누름이 필요하면 적고 잠깐 기다린 뒤 본 되풀이로 가고, 누르면 그 자리에서 다시 듣는다", async () => {
    const start = async () => {
      const first = new World();
      first.runner({ ...only, fresh: 2 }).start();
      await first.run(MINUTE, () => first.reloads.length > 0);
      const world = new World();
      world.now = first.now;
      const runner = world.runner({}, first.reloads[0]);
      return { world, runner };
    };
    const left = await start();
    left.world.mode = () => "denied";
    left.runner.resume();
    await left.world.run(
      3 * MINUTE,
      () => left.world.parts("first").length > 0,
    );
    expect(left.world.parts("first")[0]).toMatchObject({
      ...{ press: true, got: false, heard: "other" },
    });
    await settle();
    expect(left.world.parts("note")).toMatchObject([
      { note: "press-needed", kind: "fresh", k: 1 },
      { note: "trip-off", why: "press" },
    ]);
    expect(left.world.reloads).toEqual([]);

    const pressed = await start();
    pressed.world.mode = (n) => (n === 1 ? "denied" : "heard");
    pressed.runner.resume();
    await pressed.world.run(MINUTE, () => pressed.world.view?.step === "press");
    pressed.runner.press();
    await pressed.world.run(MINUTE, () => pressed.world.reloads.length > 0);
    expect(pressed.world.parts("first")).toMatchObject([
      { press: true, got: true, heard: "heard" },
    ]);
  });

  it("hop=2 이면 다른 화면에 두 번 갔다 와 첫 듣기를 하나씩 열고, 문서의 셈은 이어진다", async () => {
    const got = await play(() => undefined, { ...only, hop: 2 });
    expect(got.docs).toHaveLength(3);
    expect(got.docs.map((doc) => doc.hops.length)).toEqual([1, 1, 0]);
    expect(got.parts("first")).toMatchObject([
      { kind: "hop", k: 1, of: 2 },
      { kind: "hop", k: 2, of: 2 },
    ]);
    // 소리 재기의 듣기 둘 뒤로 셋째 · 넷째 인식 세션이다
    const lines = got.lines.filter((l) => l.where === "hop");
    expect(lines.map((l) => l.doc)).toEqual([3, 4]);
    expect(got.end).toMatchObject({
      ...{ end: "done", firsts: { hop: [2, 0, 0, 0] }, reloads: 0 },
    });
    // 물러난 러너는 시간이 지나도 다시 움직이지 않는다
    for (const doc of got.docs.slice(0, 2)) {
      const sent = doc.raw.length;
      await doc.run(MINUTE);
      expect([doc.raw.length, doc.saved]).toEqual([sent, doc.hops[0]]);
    }
    expect(got.text).toContain("화면 전환 직후 첫 마이크: 2번 중 들림 2번");
    expect(got.text).toContain("수업 시작 첫 마이크: 없었음");
    expect(got.text).toContain("사파리에 돌아온 직후 첫 마이크: 없었음");
  });

  it("다른 화면으로 가지 못하면 적고 본 되풀이로 간다", async () => {
    const got = await play(
      (doc) => {
        doc.canHop = false;
      },
      { ...only, hop: 2 },
    );
    expect(got.parts("note")).toMatchObject([
      { note: "trip-off", kind: "hop", why: "not-moved" },
    ]);
    expect(got.end).toMatchObject({ end: "done" });
  });

  it("사파리에 돌아온 직후의 첫 듣기를 가려져 있던 초와 함께 따로 센다", async () => {
    const world = new World();
    const runner = world.runner(only);
    runner.start();
    await world.run(MINUTE);
    runner.hide();
    await world.run(42_000);
    runner.show();
    await world.run(20 * MINUTE, () => world.view?.step === "done");
    const back = world.lines().filter((l) => l.away !== null);
    expect(back).toMatchObject([{ shown: 1, away: 42 }]);
    expect(world.parts("end")[0]).toMatchObject({
      ...{ firsts: { back: [1, 0, 0, 0] }, backs: [42] },
    });
    expect(sStatusText(world.view as SView)).toContain(
      "사파리에 돌아온 직후 첫 마이크: 1번 중 들림 1번, 못 들음 0번, 결과 없음 0번(가려져 있던 시간 42초)",
    );
  });

  it("새 줄과 새 칸에도 들은 글이 없고, 보내는 몸은 상한 안이다", async () => {
    const got = await play(
      deafUntil((doc) => doc.directs > 1),
      { arms: ["ga", "ma", "ba"], src: "out", minutes: 5, fresh: 1, hop: 1 },
    );
    const raw = got.docs.flatMap((doc) => doc.raw);
    expect(raw.length).toBeGreaterThan(10);
    for (const body of raw) {
      expect(body).not.toContain(SECRET);
      expect(fitsLogBody(body)).toBe(true);
    }
  });
});

describe("S 라운드 — 쪽 사건 · 장치 · 권한 · 오류의 기록", () => {
  it("가려짐과 돌아옴을 그 자리에서 줄로 남기고, 돌아온 뒤의 듣기 셋에 표지를 달아 곧바로 보낸다", async () => {
    const world = new World();
    world.session = { type: "auto", state: "active" };
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(MINUTE);
    runner.hide();
    expect(world.bodies.at(-1)).toMatchObject({
      ...{ part: "page", event: "hidden", away: null },
      session: { type: "auto", state: "active" },
    });
    await world.run(20_000);
    world.session = { type: "auto", state: "interrupted" };
    runner.show();
    expect(world.bodies.at(-1)).toMatchObject({
      ...{ part: "page", event: "visible", away: 20 },
      session: { state: "interrupted" },
    });
    const sent = world.parts("lines").length;
    await world.run(MINUTE, () => world.parts("lines").length === sent + 3);
    const rows = world.lines();
    expect(rows.slice(-3).map((l) => l.shown)).toEqual([1, 2, 3]);
    expect(rows.slice(0, -3).every((l) => l.shown === null)).toBe(true);
    await world.run(2 * MINUTE);
    expect(world.lines().filter((l) => l.shown !== null)).toHaveLength(3);
    // 다시 갔다 오면 처음부터 센다
    runner.hide();
    await world.run(5_000);
    runner.show();
    await world.run(30_000);
    expect(world.lines().filter((l) => l.shown === 1)).toHaveLength(2);
  });

  it("쪽을 떠남은 끝 줄 앞에, 되살아난 쪽(persisted)은 끝난 뒤에도 남기고, 오디오 세션이 없으면 비운다", async () => {
    const world = new World();
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(20_000);
    runner.leave(true);
    await settle();
    expect(world.bodies.slice(-3)).toMatchObject([
      { part: "page", event: "pagehide", persisted: true, session: null },
      { part: "lines" },
      { part: "end", end: "left" },
    ]);
    await world.run(7_000);
    runner.pageShow(true);
    expect(world.bodies.at(-1)).toMatchObject({
      ...{ part: "page", event: "pageshow", persisted: true, away: 7 },
    });
    // 끝난 판은 그 밖의 사건을 남기지 않는다
    const count = world.bodies.length;
    runner.hide();
    runner.show();
    runner.pageShow(false);
    runner.permission("denied");
    runner.devicesChanged();
    await settle();
    expect(world.bodies).toHaveLength(count);
  });

  it("스스로 새로 불러오는 동안은 줄을 남기지 않는다(저장한 줄 번호와 겹치지 않게)", async () => {
    const world = new World();
    deadFrom(world, 10, () => false);
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(30 * MINUTE, () => world.reloads.length > 0);
    const count = world.bodies.length;
    runner.leave(false);
    runner.hide();
    runner.devicesChanged();
    runner.permission("prompt");
    await settle();
    expect(world.bodies).toHaveLength(count);
  });

  it("시작할 때 · 직접 입력을 처음 연 뒤 · 장치가 바뀔 때 입력 장치의 수와 갈래를 남기고, 끈 판에서는 직접 입력을 열지 않는다", async () => {
    const world = new World();
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(MINUTE);
    expect(world.parts("devices").map((b) => b.why)).toEqual([
      "begin",
      "direct",
    ]);
    world.inputs = ["builtin", "bluetooth"];
    runner.devicesChanged();
    await settle();
    expect(world.parts("devices").at(-1)).toMatchObject({
      ...{ why: "change", count: 2, groups: ["builtin", "bluetooth"] },
    });
    expect(world.parts("gate")[0]?.direct).toMatchObject({ device: "builtin" });

    const off = new World();
    off.runner({ ...ONLY_GA, direct: false }).start();
    await off.run(MINUTE);
    expect(off.parts("devices").map((b) => b.why)).toEqual(["begin"]);
    expect(off.directs).toBe(0);
  });

  it("장치 이름은 갈래로만 바뀐다", () => {
    const groups = {
      "": "unknown",
      "iPad 마이크": "builtin",
      "MacBook Pro Microphone": "builtin",
      "가나다의 AirPods Pro": "bluetooth",
      "Headset Microphone": "wired",
      "헤드셋 마이크": "wired",
      "EarPods USB-C": "wired",
      "Jabra Headset": "bluetooth",
      "가나다의 물건": "unknown",
    };
    for (const [label, group] of Object.entries(groups)) {
      expect(sDeviceGroupOf(label), label).toBe(group);
    }
  });

  it("인식의 start 알림이 온 때를 줄에 남겨, 시작은 됐는데 소리 받기가 안 열린 것을 가른다", async () => {
    const world = new World();
    world.mode = (n) => (n === 4 ? "started" : n === 5 ? "mute" : "heard");
    world.runner({ ...ONLY_GA, minutes: 2 }).start();
    await world.run(5 * MINUTE, () => world.view?.step === "done");
    const rows = world.lines();
    expect(rows[2]).toMatchObject({ start: 10, as: 20 });
    expect(rows[3]).toMatchObject({ start: 10, as: null, heard: "other" });
    expect(rows[4]).toMatchObject({ start: null, as: null, heard: "other" });
  });

  it("읽기가 끝난 때부터 듣기까지의 ms 와 읽기 오류의 이름을 줄에 남긴다", async () => {
    const world = new World();
    world.runner({ arms: ["ga", "na"], src: "out", size: 2 }).start();
    await world.run(MINUTE);
    const rows = world.lines();
    expect(rows.find((l) => l.where === "ga")).toMatchObject({
      ...{ read: true, readErr: null, readGap: 0 },
    });
    expect(rows.find((l) => l.where === "na")).toMatchObject({
      ...{ read: true, readErr: null, readGap: 30 },
    });
    expect(rows[0]).toMatchObject({ read: null, readGap: null });

    const broken = new World();
    broken.readError = "synthesis-failed";
    broken.runner(ONLY_GA).start();
    await broken.run(MINUTE);
    expect(broken.lines().find((l) => l.where === "ga")).toMatchObject({
      ...{ read: false, readErr: "synthesis-failed", readGap: 0 },
    });

    const mute = new World();
    mute.readable = false;
    mute.runner(ONLY_GA).start();
    await mute.run(2 * MINUTE);
    expect(
      mute
        .lines()
        .filter((l) => l.where === "ga")
        .slice(0, 3)
        .map((l) => [l.readErr, l.readGap]),
    ).toEqual([
      ["no-start", 0],
      ["no-start", 0],
      ["skipped", null],
    ]);
  });

  it("도는 동안 마이크 권한이 바뀐 때를 남긴다", async () => {
    const world = new World();
    const runner = world.runner(ONLY_GA);
    runner.start();
    await world.run(30_000);
    runner.permission("denied");
    expect(world.bodies.at(-1)).toMatchObject({
      ...{ part: "note", note: "mic-permission", state: "denied", t: 30 },
    });
  });

  it("마지막 오류의 이름과 때를 중간 · 끝 줄과 화면 한 줄에 남기고, 새로 불러온 뒤에도 잇는다", async () => {
    const world = new World();
    world.runner({ ...ONLY_GA, minutes: 1 }).start();
    await world.run(5 * MINUTE, () => world.view?.step === "done");
    expect(world.view?.lastError).toBeNull();
    expect(world.parts("end")[0]).toMatchObject({ lastError: null });

    const broken = new World();
    broken.readError = "synthesis-failed";
    broken.runner({ ...ONLY_GA, minutes: 1 }).start();
    await broken.run(5 * MINUTE, () => broken.view?.step === "done");
    const last = broken.parts("end")[0]?.lastError as Record<string, unknown>;
    expect(last).toMatchObject({ code: "synthesis-failed", where: "read" });
    const view = broken.view as SView;
    expect(view.lastError?.at).toBe(1_000_000 + Number(last.t) * 1_000);
    expect(sErrorText(view)).toMatch(
      /^마지막 오류: synthesis-failed \(\d{2}:\d{2}:\d{2}\)$/,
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
    expect(world.lines().some((l) => l.where === "no")).toBe(true);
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
  it("이어서 두 번 못 듣고 직접 입력에는 소리가 있으면 무음 상태로 적고, 바로 앞 열 번을 남긴 뒤 직접 입력 켬 · 끔을 잰다", async () => {
    const world = new World();
    deadFrom(world, 15, () => false);
    world.runner(ONLY_GA).start();
    await world.run(20 * MINUTE, () => world.parts("input").length > 0);
    const state = world.parts("state")[0] ?? expect.unreachable();
    expect(state).toMatchObject({ where: "ga", how: "silent", n: 16 });
    expect(world.parts("input")[0]).toMatchObject({
      sure: true,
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
    await world.run(20 * MINUTE, () => world.parts("input").length > 0);
    expect(world.parts("input")[0]).toMatchObject({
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
        "devices",
        "gate",
        "lines",
        "state",
        "input",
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
    expect(world.view?.summary?.arms.ga).toEqual([expect.any(Number), 2, 0, 0]);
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
    });
    expect(world.parts("input")).toEqual([]);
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
    expect(state).toMatchObject({ where: "na", alive: false });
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

  it("직접 입력을 켬 · 끔 · 다시 켬 가운데 하나라도 소리가 있으면 sure 이고, 한 번도 못 쟀으면 모름이다", async () => {
    for (const [levels, sure, again] of [
      [[0, 0.2], true, null],
      [[0, 0, 0.2], true, { level: "sound" }],
      [[0, 0, 0], false, { level: "silent" }],
      [[null, null, null], null, { level: null }],
    ] as const) {
      const world = new World();
      deadFrom(world, 10, () => false);
      world.peak = () =>
        world.directs === 1 ? 0.2 : (levels[world.directs - 2] ?? null);
      world.runner(ONLY_GA).start();
      await world.run(20 * MINUTE, () => world.parts("input").length > 0);
      const input = world.parts("input")[0] ?? expect.unreachable();
      expect(input.sure).toBe(sure);
      if (again === null) expect(input.again).toBeNull();
      else expect(input.again).toMatchObject(again);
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
      { where: "gate", how: "silent", alive: false, span: 3 },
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
      { sure: null, on: { level: null } },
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
    expect(end.arms).toEqual({ ga: [ga.length - without.length, 2, 0, 0] });
    expect(end.unread).toEqual({ ga: [without.length, 0, 0, 0] });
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
    for (const file of [
      ...[
        "s-round.ts",
        "s-section.tsx",
        "s-keep.ts",
        "d-round.ts",
        "s-sound.ts",
      ],
    ]) {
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
    expect(got).toMatchObject({
      read: { ok: true, err: null, endAt: 800 },
      ...{ over: false, failed: null },
    });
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

  it("(M-5) 소리 출력은 판마다 한 번만 닫아, 끝난 판의 늦은 답이 새 판의 소리 출력을 닫지 않는다", () => {
    const made: { closed: number }[] = [];
    class FakeContext {
      state = "running";
      currentTime = 0;
      destination = {};
      closed = 0;
      constructor() {
        made.push(this);
      }
      resume = async () => undefined;
      close = async () => {
        this.closed += 1;
      };
    }
    Object.assign(window, { AudioContext: FakeContext });
    vi.stubGlobal("fetch", async () => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("navigator", {});
    const first = runnerDeps(host);
    first.unlock({ device: false, ai: true });
    first.close();
    const second = runnerDeps(host);
    second.unlock({ device: false, ai: true });
    first.close();
    expect(made.map((c) => c.closed)).toEqual([1, 0]);
    second.close();
    expect(made.map((c) => c.closed)).toEqual([1, 1]);
  });

  it("쪽 사건 · 장치 바뀜 · 권한 바뀜을 러너에 넘기고, 그만두면 듣지 않는다", async () => {
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const page = new EventTarget();
    const media = new EventTarget();
    const permission = Object.assign(new EventTarget(), { state: "granted" });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", page);
    vi.stubGlobal("navigator", {
      mediaDevices: media,
      permissions: { query: async () => permission },
    });
    const calls: unknown[][] = [];
    const log =
      (name: string) =>
      (...args: unknown[]) =>
        void calls.push([name, ...args]);
    const off = watchBrowser(
      () => ({
        ...{ hide: log("hide"), show: log("show"), leave: log("leave") },
        ...{ pageShow: log("pageShow"), permission: log("permission") },
        devicesChanged: log("devices"),
      }),
      log("visible"),
    );
    await settle();
    const shift = (type: string, persisted: boolean) =>
      page.dispatchEvent(Object.assign(new Event(type), { persisted }));
    const fire = () => {
      doc.hidden = true;
      doc.dispatchEvent(new Event("visibilitychange"));
      doc.hidden = false;
      doc.dispatchEvent(new Event("visibilitychange"));
      shift("pagehide", true);
      shift("pageshow", true);
      media.dispatchEvent(new Event("devicechange"));
      permission.state = "denied";
      permission.dispatchEvent(new Event("change"));
    };
    fire();
    const all = [
      ["hide"],
      ["show"],
      ["visible"],
      ["leave", true],
      ["pageShow", true],
      ["devices"],
      ["permission", "denied"],
    ];
    expect(calls).toEqual(all);
    off();
    fire();
    expect(calls).toEqual(all);
  });

  it("장치 이름의 원문은 보내는 줄에도 기기에 남기는 글에도 없다", async () => {
    const track = {
      ...{ readyState: "live", muted: false, label: "가나다의 AirPods Pro" },
      ...{ getSettings: () => ({}), stop: () => undefined },
    };
    let opened = 0;
    vi.stubGlobal("navigator", {
      audioSession: { type: "auto", state: "active" },
      mediaDevices: {
        getUserMedia: async () => {
          opened += 1;
          return { getTracks: () => [track], getAudioTracks: () => [track] };
        },
        enumerateDevices: async () => [
          { kind: "audioinput", label: "iPad 마이크", deviceId: "비밀번호표" },
          { kind: "audioinput", label: track.label, deviceId: "비밀번호표" },
          { kind: "audiooutput", label: track.label, deviceId: "비밀번호표" },
        ],
      },
    });
    const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    class FakeContext {
      state = "running";
      get currentTime() {
        return performance.now() / 1_000;
      }
      resume = async () => undefined;
      close = async () => undefined;
      createMediaStreamSource = node;
      createAnalyser = () => ({
        ...node(),
        fftSize: 0,
        getFloatTimeDomainData: (array: Float32Array) => array.fill(0.2),
      });
    }
    Object.assign(window, { AudioContext: FakeContext });
    const world = new World();
    const texts: string[] = [];
    const real = runnerDeps(host, {
      wake: () => undefined,
      record: (body) => void texts.push(body),
    });
    expect(await real.devices()).toEqual({
      ...{ count: 2, groups: ["builtin", "bluetooth"], error: null },
    });
    expect(opened).toBe(0);
    expect(real.audioSession()).toEqual({ type: "auto", state: "active" });
    world.later = real.later;
    world.cancelLater = real.cancelLater;
    const runner = new SRunner(
      {
        ...world.deps(),
        ...{ now: real.now, wall: real.wall, direct: real.direct },
        ...{ devices: real.devices, send: real.send },
      },
      (view) => world.views.push(view),
      { ...sOptionsOf(""), ...ONLY_GA },
    );
    runner.start();
    await vi.advanceTimersByTimeAsync(60_000);
    runner.stop();
    await settle();
    const bodies = texts.map((text) => JSON.parse(text));
    expect(bodies.find((b) => b.part === "gate")).toMatchObject({
      direct: { level: "sound", device: "bluetooth" },
    });
    expect(bodies.filter((b) => b.part === "devices")).toMatchObject([
      { why: "begin", groups: ["builtin", "bluetooth"] },
      { why: "direct", groups: ["builtin", "bluetooth"] },
    ]);
    for (const text of [...texts, JSON.stringify(world.views)]) {
      expect(text).not.toContain("zebra");
      expect(text).not.toContain("가나다");
      expect(text).not.toContain("비밀번호표");
    }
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

  it("direct=late 에서 마이크 권한이 허용이 아니면 도는 동안 안내 한 줄이 더 있다", async () => {
    const world = new World();
    world.runner({ ...ONLY_GA, direct: "late" }).start();
    await world.run(30_000);
    const view = world.view as SView;
    const html = (askMic: boolean) =>
      markup({ ...view, askMic }).replaceAll("&#x27;", "'");
    expect(html(true)).toContain(S_TEXT.askMic);
    expect(html(false)).not.toContain(S_TEXT.askMic);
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

  it("오류가 있었으면 도는 동안에도 끝난 뒤에도 마지막 오류와 그 시각을 한 줄로 보인다", async () => {
    const world = new World();
    world.runner(ONLY_GA).start();
    await world.run(30_000);
    const view = world.view as SView;
    expect(markup(view)).not.toContain("mic-round-s-error");
    const failed = { ...view, lastError: { code: "audio-capture", at: 0 } };
    for (const step of ["loop", "press", "done"] as const) {
      const html = markup({ ...failed, step });
      expect(html).toContain('data-testid="mic-round-s-error"');
      expect(html).toContain("마지막 오류: audio-capture (");
    }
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
