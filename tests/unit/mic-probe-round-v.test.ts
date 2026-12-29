// 마이크 점검 쪽 'V 라운드'(브리프 2026-12-23-통화-음량/task-impl-vround — 선생님 말이 통화 음량으로 나는지 재기). 차례 짜기 · 판정(가 · 나 · 다) ·
// 쪽을 새로 불러온 뒤 잇는 주소 표시 · 때 맞춤(버림을 닫고 0.3초 뒤 소리 → 1초 뒤 진짜, 끊음 0.8초, playback → auto) · 답 받기 · 기록에
// 들은 글이 남지 않음을 덮는다. 고침 1(task-fix-vround): 잴 수 없었던 회차의 '보류(까닭)' · 전제가 깨진 줄을 세지 않음 · V5 의 견줌 물음 ·
// 마이크 거절 때 멈춤. 러너(v-round.ts)는 가짜 인식 · 가짜 소리 · 가짜 시계로 돌린다(실제 음량은 요청자 iPad 에서만 잰다).
import { describe, expect, it } from "vitest";
import {
  A_SOUND_END_WAIT_MS,
  BUTTON_STRATEGIES,
  copyTextOf,
  END_WAIT_MS,
  fitsLogBody,
  type ProbeEnv,
  type ProbeRecord,
  parseStored,
  recordLogOf,
  rowCells,
  rowOf,
  type VAnswer,
  type VCompare,
} from "../../src/app/dev/mic-probe/probe-log";
import { vVerdictText } from "../../src/app/dev/mic-probe/probe-text";
import {
  V_BOOST_GAIN,
  V_CUT_MS,
  V_SOUND_URL,
  type VPart,
  VRoundRunner,
  type VRoundView,
  type VRow,
  type VSaid,
  type VSilent,
  vAsksSaid,
  vHashOf,
  vLogOf,
  vPlanOf,
  vRowsOf,
  vRunOfHash,
  vVerdictOf,
} from "../../src/app/dev/mic-probe/v-round";
import type {
  RoundRecognition,
  RoundSpeakHandlers,
  RoundSpeakOptions,
} from "../../src/app/dev/mic-probe/w-round";

/** 가짜 시계: 예약을 시각 차례로 돌린다. */
class Clock {
  t = 0;
  private queue: { id: number; at: number; fn: () => void }[] = [];
  private nextId = 1;
  later = (fn: () => void, ms: number): number => {
    const id = this.nextId++;
    this.queue.push({ id, at: this.t + ms, fn });
    return id;
  };
  cancel = (id: number) => {
    this.queue = this.queue.filter((q) => q.id !== id);
  };
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      this.queue.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.queue[0];
      if (next === undefined || next.at > end) break;
      this.queue.shift();
      this.t = next.at;
      next.fn();
    }
    this.t = end;
  }
}

const AS_MS = 100;
const END_MS = 30;
const SOUND_LATENCY_MS = 20;
const SOUND_MS = 2_000;

type Options = {
  part?: VPart;
  /** 진짜 듣기가 들을 글(null 이면 못 듣는다). */
  hears?: (kind: string) => string | null;
  /** 인식이 stop 뒤 end 를 주지 않는다. */
  endNever?: boolean;
  /** n 번째 인식이 연 뒤 이만큼 지나 저절로 끝난다. */
  dropAt?: Record<number, number>;
  openFails?: boolean;
  soundSilent?: boolean;
  noSession?: boolean;
  /** 유형을 바꿔도 그대로다. */
  typeStuck?: boolean;
  /** 그 차례의 인식은 시작 알림(audiostart)이 오지 않는다. */
  opens?: (kind: string) => boolean;
  /** 그 차례의 인식이 마이크 거절(not-allowed)로 끝난다. */
  denies?: (kind: string) => boolean;
};

function harness(options: Options = {}) {
  const clock = new Clock();
  const plan = vPlanOf(options.part ?? "main");
  /** 때 · 한 일(소리 · 마이크 · 유형). */
  const log: { at: number; what: string }[] = [];
  const mark = (what: string) => log.push({ at: clock.t, what });
  const views: (VRoundView | null)[] = [];
  const records: ProbeRecord[] = [];
  const done: { stopped: boolean; failed: string | null }[] = [];
  const spoken: RoundSpeakOptions[] = [];
  let recs = 0;
  let nth = 0;
  let type = "auto";
  let wakes = 0;
  let watching = false;
  let onState: () => void = () => undefined;
  let soundTimers: number[] = [];
  const hushed = () => {
    for (const id of soundTimers) clock.cancel(id);
    soundTimers = [];
  };
  const kindNow = () => plan[runner.currentIndex]?.kind ?? "";
  const createRecognition = (): RoundRecognition => {
    const n = recs++;
    const timers: number[] = [];
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      for (const id of timers) clock.cancel(id);
      mark("mic-end");
      rec.onend?.();
    };
    const rec: RoundRecognition = {
      lang: "",
      continuous: false,
      interimResults: false,
      maxAlternatives: 0,
      onaudiostart: null,
      onsoundstart: null,
      onspeechstart: null,
      onspeechend: null,
      onsoundend: null,
      onaudioend: null,
      onresult: null,
      onerror: null,
      onend: null,
      start: () => {
        mark("mic-start");
        if (options.denies?.(kindNow()) === true) {
          clock.later(() => {
            rec.onerror?.({ error: "not-allowed", message: "" });
            end();
          }, AS_MS);
          return;
        }
        if (options.opens?.(kindNow()) !== false) {
          timers.push(clock.later(() => rec.onaudiostart?.(), AS_MS));
        }
        const drop = options.dropAt?.[n];
        if (drop !== undefined) timers.push(clock.later(end, drop));
        // 화면에 '말해요'가 보인 뒤에만 아이가 말한다
        timers.push(
          clock.later(() => {
            const last = views.at(-1);
            const text = (options.hears ?? (() => "apple"))(kindNow());
            if (last?.kind !== "say" || text === null) return;
            rec.onresult?.({
              resultIndex: 0,
              results: [{ isFinal: true, length: 1, 0: { transcript: text } }],
            });
          }, 1_000),
        );
      },
      stop: () => {
        mark("mic-stop");
        if (options.endNever !== true) clock.later(end, END_MS);
      },
      abort: () => {
        mark("mic-abort");
      },
    };
    return rec;
  };
  let lastEnd: number | null = null;
  const runner: VRoundRunner = new VRoundRunner(
    {
      header: {
        load: 1,
        tabId: "t1",
        tabFirstLoad: true,
        navigationType: "navigate",
      },
      nextNth: () => {
        nth += 1;
        return nth;
      },
      prevEnd: () => ({ at: lastEnd, reason: null, method: null }),
      spokeSinceEnd: () => false,
      markSpoke: () => undefined,
      snapshot: () => ({ webAudioState: null, audioSessionType: type }),
      teacher: null,
    },
    {
      now: () => clock.t,
      later: clock.later,
      cancelLater: clock.cancel,
      createRecognition,
      visibility: () => "visible",
      isoNow: () => "2026-12-23T00:00:00.000Z",
      open: (reply) =>
        reply(options.openFails !== true, options.openFails ? "no" : "running"),
      load: (_url, reply) => {
        clock.later(() => reply(true, ""), 10);
      },
      sound: {
        state: () => ({ speaking: soundTimers.length > 0, pending: false }),
        speak: (o: RoundSpeakOptions, h: RoundSpeakHandlers) => {
          hushed();
          spoken.push(o);
          mark("sound-call");
          if (options.soundSilent === true) return;
          soundTimers = [
            clock.later(() => {
              mark("sound-start");
              h.start("running");
            }, SOUND_LATENCY_MS),
            clock.later(() => {
              soundTimers = [];
              mark("sound-end");
              h.end();
            }, SOUND_LATENCY_MS + SOUND_MS),
          ];
        },
        cancel: () => hushed(),
      },
      cut: () => {
        hushed();
        mark("sound-cut");
        return "stop playing";
      },
      wake: () => {
        wakes += 1;
      },
      output: () => ({
        state: "running",
        time: clock.t / 1000,
        latencyMs: 12,
        rate: 48_000,
      }),
      session: () =>
        options.noSession === true
          ? { type: null, state: null }
          : { type, state: "active" },
      setSessionType: (next) => {
        if (options.noSession === true) return undefined;
        const before = type;
        if (options.typeStuck !== true) type = next;
        mark(`type-${next}`);
        return { before, after: type };
      },
      watchSession: (fn) => {
        onState = fn;
        watching = true;
        return () => {
          watching = false;
        };
      },
    },
    {
      view: (view) => views.push(view),
      finish: (record, endAt) => {
        if (endAt !== null) lastEnd = endAt;
        records.push({ ...record, id: records.length + 1 });
      },
      done: (result) =>
        done.push({ stopped: result.stopped, failed: result.failed }),
    },
    plan,
    "run-v",
  );
  const kind = () => views.at(-1)?.kind ?? null;
  /** 준비 두 걸음을 지난다. */
  const ready = () => {
    clock.advance(3_000);
    runner.ready();
    clock.advance(3_000);
    runner.ready();
  };
  /** 물음이 나올 때까지 시계를 돌린다. */
  const untilAsk = () => {
    for (let i = 0; i < 400 && kind() !== "ask"; i++) clock.advance(100);
    expect(kind()).toBe("ask");
  };
  /** 남은 차례를 모두 돌며 답한다. */
  const rest = (answer: (kind: string) => VAnswer) => {
    for (let i = 0; i < 40 && done.length === 0; i++) {
      untilAsk();
      runner.answer(answer(kindNow()));
      if (kind() === "compare") runner.compare("louder");
      clock.advance(1);
    }
  };
  return {
    clock,
    plan,
    runner,
    log,
    views,
    records,
    done,
    spoken,
    kind,
    ready,
    untilAsk,
    rest,
    typeNow: () => type,
    wakes: () => wakes,
    watching: () => watching,
    changeState: () => onState(),
  };
}

const env: ProbeEnv = {
  userAgent: "UA",
  platform: "MacIntel",
  maxTouchPoints: 5,
  device: "iPad",
  micPermission: "granted",
  visibility: "visible",
  audioSessionType: "auto",
  recognition: "webkitSpeechRecognition",
  tabId: "t1",
  tabFirstLoad: true,
  newTab: false,
  navigationType: "navigate",
  openedAt: "2026-12-23T00:00:00.000Z",
  load: 1,
  webAudioState: null,
};

const row = (over: Partial<VRow> & Pick<VRow, "kind">): VRow => ({
  step: 0,
  rep: 1,
  answer: "quiet",
  result: null,
  apple: null,
  realAs: null,
  micAtSound: false,
  micOffMs: 320,
  latencyMs: null,
  soundType: over.kind === "V4" ? "playback" : "auto",
  compare: null,
  ...over,
});
type Trio<T> = readonly [T, T, T];
const three = <T>(value: T): Trio<T> => [value, value, value];
/** 전제가 맞는 회차의 줄. 적지 않은 답은 '작게'(미디어), 버림 안 소리는 '크게'(통화)다. */
const rowsOf = (input: {
  v1?: VAnswer;
  v2: Trio<VAnswer>;
  v2Real?: Trio<boolean>;
  v3Real?: Trio<boolean>;
  v4: Trio<VAnswer>;
  v4Real?: Trio<boolean>;
  v5?: VCompare | null;
  v6?: VAnswer;
}): VRow[] => {
  const trio = (
    kind: "V2" | "V3" | "V4",
    answers: Trio<VAnswer>,
    real: Trio<boolean> = three(true),
  ) =>
    answers.map((answer, i) =>
      row({ kind, rep: i + 1, answer, result: real[i] ?? false }),
    );
  const inside = { answer: "loud", micAtSound: true, micOffMs: null } as const;
  return [
    row({ ...inside, kind: "V1", answer: input.v1 ?? "loud" }),
    ...trio("V2", input.v2, input.v2Real),
    ...trio("V3", input.v2, input.v3Real),
    ...trio("V4", input.v4, input.v4Real),
    row({ ...inside, kind: "V5" }),
    row({ ...inside, kind: "V5-boost", compare: input.v5 ?? null }),
    row({ kind: "V6-bare", answer: input.v6 ?? "quiet", micOffMs: null }),
    row({ kind: "V6-after", answer: input.v6 ?? "quiet" }),
  ];
};
/** 끝 화면의 두 답(적지 않으면 무음 모드 꺼짐 · 'apple' 은 묻지 않음). */
const verdict = (
  rows: readonly VRow[],
  end: { silent?: VSilent | null; said?: VSaid | null } = {},
) => vVerdictOf(rows, { silent: "off", said: null, ...end });
/** 화면에 보이는 판정 한 줄. */
const lineOf = (result: ReturnType<typeof verdict>) =>
  result === null ? "" : vVerdictText(result);
/** 그 차례의 첫 줄만 바꾼다. */
const patchFirst = (
  rows: readonly VRow[],
  kind: VRow["kind"],
  over: Partial<VRow>,
) => {
  const at = rows.findIndex((r) => r.kind === kind);
  return rows.map((r, i) => (i === at ? { ...r, ...over } : r));
};
const GA = rowsOf({ v2: three("quiet"), v4: three("quiet") });
const NA = rowsOf({ v2: three("loud"), v4: three("quiet") });
const DA = rowsOf({ v2: three("loud"), v4: three("loud") });
/** 모든 차례를 다 잰 '가'. */
const GA_FULL = { path: "ga", cutHeard: 3, cutTried: 3, typeTried: 3 };
/** 그 차례의 줄을 모두 바꾼다. */
const patchAll = (
  rows: readonly VRow[],
  kind: VRow["kind"],
  over: Partial<VRow>,
) => rows.map((r) => (r.kind === kind ? { ...r, ...over } : r));

describe("V 라운드 차례", () => {
  it("준비 둘 → V1 → V2 ×3 → V3 ×3 → V4 ×3 → V5 둘(이득 없음 · 있음)이고, 쪽을 새로 불러온 뒤 V6 둘이며, 번호가 이어진다", () => {
    const main = vPlanOf("main");
    expect(main.map((s) => `${s.kind}·${s.rep}`)).toEqual([
      "ready-low·1",
      "ready-high·1",
      "V1·1",
      "V2·1",
      "V2·2",
      "V2·3",
      "V3·1",
      "V3·2",
      "V3·3",
      "V4·1",
      "V4·2",
      "V4·3",
      "V5·1",
      "V5-boost·1",
    ]);
    const again = vPlanOf("again");
    expect(again.map((s) => s.kind)).toEqual(["V6-bare", "V6-after"]);
    expect([...main, ...again].map((s) => s.step)).toEqual(
      Array.from({ length: 16 }, (_, i) => i),
    );
  });

  it("진짜 듣기는 V2 · V3 · V4 에만, 끊음은 V3 에만, 유형 바꾸기는 V4 에만, 이득은 V5 의 둘째에만 있다", () => {
    const all = [...vPlanOf("main"), ...vPlanOf("again")];
    const kinds = (pick: (s: (typeof all)[number]) => boolean) => [
      ...new Set(all.filter(pick).map((s) => s.kind)),
    ];
    expect(kinds((s) => s.real)).toEqual(["V2", "V3", "V4"]);
    expect(kinds((s) => s.cut)).toEqual(["V3"]);
    expect(kinds((s) => s.playback)).toEqual(["V4"]);
    expect(kinds((s) => s.boost)).toEqual(["V5-boost"]);
    expect(kinds((s) => s.mic === "inside")).toEqual([
      "ready-high",
      "V1",
      "V5",
      "V5-boost",
    ]);
    expect(kinds((s) => s.mic === "none")).toEqual(["ready-low", "V6-bare"]);
  });

  it("전략 단추 목록에는 V 라운드가 없다", () => {
    expect(BUTTON_STRATEGIES).not.toContain("VR");
  });
});

describe("V 라운드 판정", () => {
  it("V2 가 셋 모두 '작게'이고 진짜가 셋 모두 들었으면 '가'이고, V3 에서 진짜가 들은 수를 함께 싣는다", () => {
    expect(verdict(GA)).toEqual(GA_FULL);
    expect(lineOf(verdict(GA))).not.toContain("재지 못");
    const cut = rowsOf({
      v2: three("quiet"),
      v3Real: [true, false, true],
      v4: three("quiet"),
    });
    expect(verdict(cut, { said: "yes" })).toEqual({
      ...GA_FULL,
      cutHeard: 2,
    });
    expect(lineOf(verdict(cut, { said: "yes" }))).toMatch(
      /^판정 가: .*3번 가운데 2번/,
    );
  });

  describe("'가'는 V2 만 보고 정한다(고침 2)", () => {
    it("V4 의 셀 줄이 0 이어도 '가'이고, V4 를 재지 못했음을 다시 하라는 말 없이 덧붙인다", () => {
      const result = verdict(patchAll(GA, "V4", { soundType: "auto" }));
      expect(result).toEqual({ ...GA_FULL, typeTried: 0 });
      expect(lineOf(result)).toMatch(/^판정 가: .*재지 못했지만/);
      expect(lineOf(result)).not.toMatch(/다시|\n/);
      // 하나라도 셌으면 덧붙이지 않는다
      expect(
        lineOf(verdict(patchFirst(GA, "V4", { soundType: "auto" }))),
      ).not.toContain("재지 못");
    });

    it("V4 의 답이 섞여도 '가'다", () => {
      const rows = rowsOf({
        v2: three("quiet"),
        v4: ["quiet", "loud", "none"],
      });
      expect(verdict(rows)).toEqual(GA_FULL);
    });

    it.each(["V3", "V4"] as const)(
      "%s 에 결과 없는 차례가 있고 'apple' 을 말했는지 몰라도 '가'다",
      (kind) => {
        const rows = patchFirst(GA, kind, { result: false });
        expect(vAsksSaid(rows)).toBe(true);
        for (const said of ["yes", "no", "unknown"] as const)
          expect(verdict(rows, { said })).toEqual({
            ...GA_FULL,
            cutHeard: kind === "V3" ? 2 : 3,
          });
      },
    );

    it("V3 의 셀 줄이 0 이면 들은 수 대신 재지 못했다고 보인다", () => {
      const result = verdict(patchAll(GA, "V3", { micOffMs: null }));
      expect(result).toEqual({ ...GA_FULL, cutHeard: 0, cutTried: 0 });
      expect(lineOf(result)).toMatch(/^판정 가: .*재지 못했어요/);
      expect(lineOf(result)).not.toMatch(/0번|다시/);
    });
  });

  describe("기기가 유형 바꾸기를 받지 않은 회차(V4 의 소리가 시작할 때 playback 이 아님)", () => {
    const stuck = (v4: Trio<VAnswer>) =>
      patchAll(rowsOf({ v2: three("loud"), v4 }), "V4", { soundType: "auto" });

    it("V2 가 셋 모두 '크게'이고 그 V4 도 셋 모두 '크게'면 보류하지 않고 '다'이며, 기기가 받지 않았다고 덧붙인다", () => {
      const result = verdict(stuck(three("loud")));
      expect(result).toEqual({ path: "da", compare: null, typeRefused: true });
      expect(lineOf(result)).toMatch(/^판정 다: .*받지 않았어요\.$/);
      expect(lineOf(result)).not.toMatch(/다시/);
    });

    it("그 V4 가 '작게'였거나 섞였으면 까닭을 알 수 없으므로 보류한다", () => {
      const hold = { path: "hold", why: "unmeasured" };
      expect(verdict(stuck(three("quiet")))).toEqual(hold);
      expect(verdict(stuck(["loud", "quiet", "loud"]))).toEqual(hold);
    });

    it("받지 않은 줄이 둘뿐이면(하나는 playback 으로 바뀜) 보류한다", () => {
      const rows = patchFirst(stuck(three("loud")), "V4", {
        soundType: "playback",
      });
      expect(verdict(rows)).toEqual({ path: "hold", why: "unmeasured" });
    });

    it("유형이 바뀐 회차의 '다'에는 그 말을 붙이지 않는다", () => {
      const result = verdict(DA);
      expect(result?.path).toBe("da");
      expect(lineOf(result)).not.toMatch(/받지 않았어요/);
    });
  });

  it("V2 가 셋 모두 '크게'이고 V4 가 셋 모두 '작게'이며 V4 의 진짜가 셋 모두 들었으면 '나'", () => {
    expect(verdict(NA)).toEqual({ path: "na" });
    expect(lineOf(verdict(NA))).toMatch(/^판정 나: /);
  });

  it.each([
    ["둘 다 '크게'이고 '작게'는 V6 에서 들림", DA],
    [
      "V2 는 '작게'인데 말했는데도 진짜 하나가 못 들음",
      rowsOf({
        v2: three("quiet"),
        v2Real: [true, true, false],
        v4: three("quiet"),
      }),
    ],
    ["닫으면 소리가 안 들림", rowsOf({ v2: three("none"), v4: three("none") })],
    [
      "닫으면 진짜가 못 듣고 V4 는 세지 못함",
      patchAll(
        rowsOf({
          v2: three("quiet"),
          v2Real: three(false),
          v4: three("quiet"),
        }),
        "V4",
        { soundType: "auto" },
      ),
    ],
    [
      "말했는데도 V4 진짜 하나가 못 들음",
      rowsOf({
        v2: three("loud"),
        v4: three("quiet"),
        v4Real: [true, false, true],
      }),
    ],
  ])("전제가 모두 맞고 가 · 나가 아니면 '다': %s", (_name, rows) => {
    expect(verdict(rows, { said: "yes" })?.path).toBe("da");
  });

  it("'다'에는 V5 의 견줌 답을 함께 싣고, 버림이 닫힌 채 견준 것이면 싣지 않는다", () => {
    const rows = rowsOf({
      v2: three("loud"),
      v4: three("loud"),
      v5: "louder",
    });
    expect(verdict(rows)).toEqual({ path: "da", compare: "louder" });
    expect(lineOf(verdict(rows))).toMatch(/^판정 다: .*둘째가 더 컸어요/);
    expect(
      verdict(patchFirst(rows, "V5", { micAtSound: false, micOffMs: 90 })),
    ).toEqual({ path: "da", compare: null });
  });

  describe("잴 수 없었던 회차는 보류한다", () => {
    it.each([
      ["on", "silent-on"],
      ["unknown", "silent-unknown"],
    ] as const)("무음 모드 답이 '꺼짐'이 아니다(%s)", (silent, why) => {
      for (const rows of [
        GA,
        NA,
        DA,
        rowsOf({ v2: three("none"), v4: three("quiet") }),
      ])
        expect(verdict(rows, { silent })).toEqual({ path: "hold", why });
    });

    it.each([
      ["V2", rowsOf({ v2: ["quiet", "loud", "quiet"], v4: three("quiet") })],
      ["V4", rowsOf({ v2: three("loud"), v4: ["quiet", "quiet", "none"] })],
    ])("%s 의 세 답이 서로 다르다", (_kind, rows) => {
      expect(verdict(rows)).toEqual({ path: "hold", why: "mixed" });
    });

    it.each(["loud", "none"] as const)(
      "통틀어 '작게'가 한 번도 없다(모두 %s)",
      (answer) => {
        const rows = rowsOf({
          v2: three(answer),
          v4: three(answer),
          v6: answer,
        });
        expect(verdict(rows)).toEqual({ path: "hold", why: "no-quiet" });
      },
    );

    it("진짜에 결과가 없으면 'apple 이라고 말했나요'를 묻고, 말했다고 할 때만 마이크가 못 들은 것으로 센다", () => {
      const rows = rowsOf({
        v2: three("quiet"),
        v2Real: three(false),
        v4: three("quiet"),
      });
      expect(vAsksSaid(rows)).toBe(true);
      expect(verdict(rows, { said: "yes" })?.path).toBe("da");
      for (const said of ["no", "unknown", null] as const)
        expect(verdict(rows, { said })).toEqual({
          path: "hold",
          why: "not-said",
        });
      // V2 가 '크게'면 V4 의 진짜를 본다
      const type = patchFirst(NA, "V4", { result: false });
      expect(verdict(type, { said: "unknown" })).toEqual({
        path: "hold",
        why: "not-said",
      });
      expect(verdict(type, { said: "yes" })?.path).toBe("da");
      expect(vAsksSaid(GA)).toBe(false);
    });

    it.each([
      ["V2 소리 때 마이크가 열려 있음", NA, "V2", { micAtSound: true }],
      ["V2 의 버림이 열린 적이 없음", GA, "V2", { micOffMs: null }],
      ["V4 소리 때 마이크가 열려 있음", NA, "V4", { micAtSound: true }],
      ["V4 의 유형이 playback 이 아님", NA, "V4", { soundType: "auto" }],
      ["V2 의 답이 없음", GA, "V2", { answer: null }],
    ] as const)("셀 줄이 모자라다: %s", (_name, rows, kind, over) => {
      expect(verdict(patchFirst(rows, kind, over))).toEqual({
        path: "hold",
        why: "unmeasured",
      });
    });

    it("V1(버림 안 소리)이 '크게'가 아니거나 그때 마이크가 닫혀 있었다", () => {
      const quiet = rowsOf({
        v1: "quiet",
        v2: three("quiet"),
        v4: three("quiet"),
      });
      const hold = { path: "hold", why: "not-ready" };
      expect(verdict(quiet)).toEqual(hold);
      expect(
        verdict(patchFirst(GA, "V1", { micAtSound: false, micOffMs: 50 })),
      ).toEqual(hold);
    });

    it("보류 줄은 까닭과 다시 할 일을 한 줄로 말하고, 가 · 나 · 다를 말하지 않는다", () => {
      const whys = [
        "silent-on",
        "silent-unknown",
        "unmeasured",
        "not-ready",
        "no-quiet",
        "mixed",
        "not-said",
      ] as const;
      const lines = whys.map((why) => vVerdictText({ path: "hold", why }));
      expect(new Set(lines).size).toBe(whys.length);
      for (const line of lines) {
        expect(line).toMatch(/^판정 보류: .*다시 해 주세요\.$/);
        expect(line).not.toMatch(/판정 [가나다]:|\n/);
      }
    });
  });

  it("앞 몫의 기록을 못 읽었거나 무음 모드를 아직 묻지 않았으면 판정하지 않는다", () => {
    expect(verdict([])).toBeNull();
    expect(verdict(GA.filter((r) => r.kind.startsWith("V6")))).toBeNull();
    expect(verdict(GA, { silent: null })).toBeNull();
  });
});

describe("V 라운드 주소 표시", () => {
  it("쪽을 새로 불러온 뒤 회차 표지를 주소 끝에서 되찾고, 다른 꼴이면 잇지 않는다", () => {
    expect(vHashOf("ab12-cd3")).toBe("#v6-ab12-cd3");
    expect(vRunOfHash(vHashOf("ab12-cd3"))).toBe("ab12-cd3");
    for (const hash of ["", "#v6", "#v6-", "#newtab", "#v6-<b>", "#v6-a b"]) {
      expect(vRunOfHash(hash)).toBeNull();
    }
  });
});

describe("V 라운드 러너", () => {
  it("준비 첫 걸음은 마이크 없이 소리를 되풀이하고, 둘째 걸음은 버림이 열린 뒤에만 소리를 되풀이하며, 단추를 눌러야 넘어간다", () => {
    const h = harness();
    h.runner.start();
    h.clock.advance(6_000);
    expect(h.kind()).toBe("ready-low");
    expect(h.log.some((l) => l.what === "mic-start")).toBe(false);
    expect(h.log.filter((l) => l.what === "sound-start").length).toBe(3);
    h.runner.ready();
    const from = h.clock.t;
    h.clock.advance(6_000);
    expect(h.kind()).toBe("ready-high");
    const after = h.log.filter((l) => l.at >= from).map((l) => l.what);
    expect(after[0]).toBe("mic-start");
    expect(after).toContain("sound-start");
    expect(after).not.toContain("mic-stop");
    h.runner.ready();
    h.clock.advance(500);
    expect(h.log.at(-1)?.what).toBe("mic-end");
    expect(h.records.map((r) => r.v?.kind)).toEqual([
      "ready-low",
      "ready-high",
    ]);
  });

  it("준비 둘째 걸음에서 버림이 저절로 끝나면 소리를 멈추고 다시 연 뒤 이어 간다", () => {
    const h = harness({ dropAt: { 0: 1_000 } });
    h.runner.start();
    h.clock.advance(1_000);
    h.runner.ready();
    h.clock.advance(6_000);
    const what = h.log.map((l) => l.what);
    expect(what.filter((w) => w === "mic-start").length).toBe(2);
    const dropped = h.log.find((l) => l.what === "mic-end")?.at ?? 0;
    const reopened = h.log.findLast((l) => l.what === "mic-start")?.at ?? 0;
    expect(
      h.log.some(
        (l) =>
          l.what === "sound-start" && l.at > dropped && l.at < reopened + AS_MS,
      ),
    ).toBe(false);
    expect(h.kind()).toBe("ready-high");
  });

  it("V2 는 버림이 끝난 0.3초 뒤 소리를 내고, 소리가 끝난 1초 뒤 진짜를 연 다음 묻는다", () => {
    const h = harness();
    h.runner.start();
    h.ready();
    h.untilAsk();
    const from = h.clock.t;
    h.runner.answer("loud");
    h.untilAsk();
    const log = h.log.filter((l) => l.at >= from);
    expect(log.map((l) => l.what)).toEqual([
      "mic-start",
      "mic-stop",
      "mic-end",
      "sound-call",
      "sound-start",
      "sound-end",
      "mic-start",
      "mic-stop",
      "mic-end",
    ]);
    const at = (i: number) => log[i]?.at ?? Number.NaN;
    expect(at(3) - at(2)).toBe(300);
    expect(at(6) - at(5)).toBe(1_000);
    h.runner.answer("quiet");
    const row = vRowsOf(h.records, "run-v").at(-1);
    expect(row).toMatchObject({
      kind: "V2",
      rep: 1,
      answer: "quiet",
      result: true,
      apple: true,
      realAs: AS_MS,
      micAtSound: false,
      micOffMs: 300 + SOUND_LATENCY_MS,
      latencyMs: 12,
    });
  });

  it("V3 은 소리를 0.8초에 끊고 곧바로 진짜를 열고, V4 는 버림이 끝난 뒤 playback, 진짜를 열기 직전 auto 로 바꾼다", () => {
    const h = harness();
    h.runner.start();
    h.ready();
    h.rest((kind) => (kind === "V1" ? "loud" : "quiet"));
    expect(h.done).toEqual([{ stopped: false, failed: null }]);
    const cut = h.log.findIndex((l) => l.what === "sound-cut");
    expect(h.log[cut + 1]).toEqual({
      at: h.log[cut]?.at,
      what: "mic-start",
    });
    expect((h.log[cut]?.at ?? 0) - (h.log[cut - 1]?.at ?? 0)).toBe(V_CUT_MS);
    expect(h.log.filter((l) => l.what === "sound-cut").length).toBe(3);
    const on = h.log.findIndex((l) => l.what === "type-playback");
    expect(h.log.slice(on - 1, on + 6).map((l) => l.what)).toEqual([
      "mic-end",
      "type-playback",
      "sound-call",
      "sound-start",
      "sound-end",
      "type-auto",
      "mic-start",
    ]);
    expect(h.log[on + 5]?.at).toBe(h.log[on + 4]?.at);
    expect(h.log.filter((l) => l.what === "type-playback").length).toBe(3);
    expect(h.typeNow()).toBe("auto");
    expect(h.watching()).toBe(false);
    expect(verdict(vRowsOf(h.records, "run-v"))).toEqual(GA_FULL);
  });

  it("V1 · V5 의 소리는 버림이 열린 동안 나고, 이득은 V5 의 둘째 소리에만 걸린다", () => {
    const h = harness();
    h.runner.start();
    h.ready();
    h.rest(() => "loud");
    const rows = vRowsOf(h.records, "run-v");
    for (const row of rows.filter((r) =>
      ["V1", "V5", "V5-boost"].includes(r.kind),
    ))
      expect(row.micAtSound).toBe(true);
    expect(h.spoken.map((o) => o.boost).filter((b) => b !== undefined)).toEqual(
      [V_BOOST_GAIN],
    );
    expect(h.spoken.at(-1)?.boost).toBe(V_BOOST_GAIN);
    expect(h.spoken.every((o) => o.text === V_SOUND_URL)).toBe(true);
  });

  it("V1 이 '크게'가 아니면 준비를 다시 할지 묻고, 다시 하면 준비 첫 걸음으로, 그대로면 V2 로 간다", () => {
    const h = harness();
    h.runner.start();
    h.ready();
    h.untilAsk();
    h.runner.answer("quiet");
    expect(h.kind()).toBe("redo");
    h.runner.redo(true);
    h.clock.advance(1_500);
    expect(h.kind()).toBe("ready-low");
    h.ready();
    h.untilAsk();
    h.runner.answer("loud");
    const v1 = vRowsOf(h.records, "run-v").filter((r) => r.kind === "V1");
    expect(v1.map((r) => r.answer)).toEqual(["loud"]);

    const g = harness();
    g.runner.start();
    g.ready();
    g.untilAsk();
    g.runner.answer("none");
    g.runner.redo(false);
    g.clock.advance(100);
    expect(g.plan[g.runner.currentIndex]?.kind).toBe("V2");
  });

  it("진짜가 못 들으면 결과 없음으로, 다른 낱말을 들으면 결과 있음 · apple 아님으로 남는다", () => {
    const h = harness({
      hears: (kind) => (kind === "V2" ? null : "april secret"),
    });
    h.runner.start();
    h.ready();
    h.rest((kind) => (kind === "V1" ? "loud" : "quiet"));
    const rows = vRowsOf(h.records, "run-v");
    expect(rows.filter((r) => r.kind === "V2").map((r) => r.result)).toEqual([
      false,
      false,
      false,
    ]);
    expect(rows.find((r) => r.kind === "V3")).toMatchObject({
      result: true,
      apple: false,
    });
  });

  it("인식의 end 가 안 오거나 소리가 시작하지 않아도 상한 뒤 물음까지 간다", () => {
    const h = harness({ part: "again", endNever: true, soundSilent: true });
    h.runner.start();
    h.clock.advance(A_SOUND_END_WAIT_MS + 100);
    expect(h.kind()).toBe("ask");
    h.runner.answer("none");
    h.clock.advance(3_000 + END_WAIT_MS + A_SOUND_END_WAIT_MS + 1_000);
    expect(h.kind()).toBe("ask");
    h.runner.answer("none");
    expect(h.done).toEqual([{ stopped: false, failed: null }]);
  });

  it("V6 은 첫 소리를 마이크 없이 내고, 이어서 버림을 열었다 닫은 뒤 소리를 낸다", () => {
    const h = harness({ part: "again" });
    h.runner.start();
    h.rest(() => "quiet");
    const what = h.log.map((l) => l.what);
    expect(what.indexOf("sound-start")).toBeLessThan(what.indexOf("mic-start"));
    expect(h.records.map((r) => [r.autoStep, r.v?.kind])).toEqual([
      [14, "V6-bare"],
      [15, "V6-after"],
    ]);
  });

  it("버림이 안 닫힌 채 난 소리 · 버림이 안 열린 차례 · playback 으로 안 바뀐 V4 는 판정에 세지 않는다", () => {
    const run = (options: Options, answer: (kind: string) => VAnswer) => {
      const h = harness(options);
      h.runner.start();
      h.ready();
      h.clock.advance(END_WAIT_MS);
      h.rest(answer);
      expect(h.done).toEqual([{ stopped: false, failed: null }]);
      const rows = vRowsOf(h.records, "run-v");
      return { rows, result: verdict(rows, { said: "yes" }) };
    };
    const na = (kind: string): VAnswer => (kind === "V4" ? "quiet" : "loud");
    const hold = { path: "hold", why: "unmeasured" };

    const open = run({ endNever: true }, na);
    expect(open.rows.find((r) => r.kind === "V2")?.micAtSound).toBe(true);
    expect(open.result).toEqual(hold);

    const shut = run({ opens: (kind) => kind !== "V2" }, (kind) =>
      kind === "V1" ? "loud" : "quiet",
    );
    // 연 적이 없으면(시작 알림 없이 end 만) 닫은 뒤의 ms 도 없다
    expect(shut.rows.find((r) => r.kind === "V2")).toMatchObject({
      micAtSound: false,
      micOffMs: null,
    });
    expect(shut.result).toEqual(hold);

    const stuck = run({ typeStuck: true }, na);
    expect(stuck.rows.find((r) => r.kind === "V4")?.soundType).toBe("auto");
    expect(stuck.result).toEqual(hold);

    expect(run({}, na).result).toEqual({ path: "na" });
  });

  it("V5 의 둘째 소리에 답하면 두 소리를 견주는 물음을 한 번만 하고, 답이 기록에 남는다", () => {
    const h = harness();
    h.runner.start();
    h.ready();
    for (let i = 0; i < 40 && h.kind() !== "compare"; i++) {
      h.untilAsk();
      h.runner.compare("broken");
      expect(h.kind()).toBe("ask");
      h.runner.answer("loud");
    }
    expect(h.kind()).toBe("compare");
    expect(h.plan[h.runner.currentIndex]?.kind).toBe("V5-boost");
    expect(h.done).toEqual([]);
    const wakes = h.wakes();
    h.runner.compare("same");
    expect(h.wakes()).toBe(wakes + 1);
    expect(h.done).toEqual([{ stopped: false, failed: null }]);
    expect(h.views.filter((v) => v?.kind === "compare").length).toBe(1);
    const rows = vRowsOf(parseStored(JSON.stringify(h.records)), "run-v");
    expect(rows.filter((r) => r.compare !== null)).toMatchObject([
      { kind: "V5-boost", answer: "loud", compare: "same" },
    ]);
  });

  it.each(["ready-high", "V2"])(
    "마이크를 거절하면(%s) 다시 열지 않고 곧바로 멈춘 뒤 허용 안내를 보인다",
    (kind) => {
      const h = harness({ denies: (k) => k === kind });
      h.runner.start();
      h.clock.advance(1_000);
      h.runner.ready();
      h.clock.advance(1_500);
      if (kind === "V2") {
        h.runner.ready();
        h.untilAsk();
        h.runner.answer("loud");
      }
      h.clock.advance(60_000);
      expect(h.kind()).toBe("denied");
      expect(h.done).toEqual([{ stopped: true, failed: "not-allowed" }]);
      const starts = h.log.filter((l) => l.what === "mic-start").length;
      expect(starts).toBe(kind === "V2" ? 3 : 1);
      expect(
        h.records.at(-1)?.events.some((e) => e.code === "not-allowed"),
      ).toBe(true);
    },
  );

  it("답을 누를 때마다 그 누름 안에서 소리 출력을 깨운다", () => {
    const h = harness({ part: "again" });
    h.runner.start();
    h.untilAsk();
    expect(h.wakes()).toBe(0);
    h.runner.answer("quiet");
    expect(h.wakes()).toBe(1);
    // 물음이 없을 때의 누름은 세지 않는다
    h.runner.answer("quiet");
    expect(h.wakes()).toBe(1);
    h.untilAsk();
    h.runner.answer("quiet");
    expect(h.wakes()).toBe(2);
  });

  it("마이크가 열린 동안 멈추면 그 인식을 abort 한다", () => {
    const h = harness();
    h.runner.start();
    h.clock.advance(1_000);
    h.runner.ready();
    h.clock.advance(2_000);
    expect(h.kind()).toBe("ready-high");
    expect(h.log.some((l) => l.what === "mic-abort")).toBe(false);
    h.runner.stop();
    expect(h.log.at(-1)?.what).toBe("mic-abort");
  });

  it("쪽을 떠나면(dispose) 알림 없이 유형을 auto 로 되돌리고 마이크 · 소리 · 예약을 끊는다", () => {
    const h = harness();
    h.runner.start();
    h.ready();
    for (let i = 0; i < 2_000 && h.typeNow() !== "playback"; i++) {
      if (h.kind() === "ask") h.runner.answer("loud");
      h.clock.advance(100);
    }
    expect(h.typeNow()).toBe("playback");
    const views = h.views.length;
    h.runner.dispose();
    expect(h.typeNow()).toBe("auto");
    const count = h.log.length;
    h.clock.advance(60_000);
    expect(h.log.length).toBe(count);
    expect(h.views.length).toBe(views);
    expect(h.done).toEqual([]);
    expect(h.watching()).toBe(false);

    const g = harness();
    g.runner.start();
    g.clock.advance(1_000);
    g.runner.ready();
    g.clock.advance(2_000);
    g.runner.dispose();
    expect(g.log.at(-1)?.what).toBe("mic-abort");
  });

  it("도중에 멈추면 유형을 auto 로 되돌리고 소리와 마이크를 끊고 멈춤으로 끝낸다", () => {
    const h = harness();
    h.runner.start();
    h.ready();
    for (let i = 0; i < 2_000 && h.typeNow() !== "playback"; i++) {
      if (h.kind() === "ask") h.runner.answer("loud");
      h.clock.advance(100);
    }
    expect(h.typeNow()).toBe("playback");
    h.runner.stop();
    expect(h.typeNow()).toBe("auto");
    expect(h.done).toEqual([{ stopped: true, failed: null }]);
    expect(h.kind()).toBeNull();
    const count = h.log.length;
    h.clock.advance(60_000);
    expect(h.log.length).toBe(count);
    expect(h.watching()).toBe(false);
  });

  it("소리 출력을 못 열면 까닭과 함께 끝낸다", () => {
    const h = harness({ openFails: true });
    h.runner.start();
    expect(h.kind()).toBe("failed");
    expect(h.done).toEqual([{ stopped: true, failed: "open" }]);
  });

  it("audioSession 이 없는 브라우저에서도 끝까지 돌고, 바꾸지 못했음을 남긴다", () => {
    const h = harness({ noSession: true });
    h.runner.start();
    h.ready();
    h.rest(() => "loud");
    expect(h.done).toEqual([{ stopped: false, failed: null }]);
    const v4 = h.records.find((r) => r.v?.kind === "V4");
    expect(
      v4?.events.filter((e) => e.type === "session-type").map((e) => e.code),
    ).toEqual(["unsupported", "unsupported"]);
  });
});

describe("V 라운드 기록", () => {
  it("소리 앞뒤의 출력 값 · 유형 바꿈 앞뒤 · 상태 바뀜 · 답이 남고, 들은 글은 기록에도 서버 로그에도 없다", () => {
    const h = harness({ hears: () => "apple secretword" });
    h.runner.start();
    h.ready();
    h.untilAsk();
    h.changeState();
    h.rest((kind) => (kind === "V1" ? "loud" : "quiet"));
    const v4 = h.records.find((r) => r.v?.kind === "V4");
    if (v4 === undefined) throw new Error("V4 없음");
    const outs = v4.events.filter((e) => e.type === "audio-out");
    expect(outs.map((e) => e.code)).toEqual([
      "step",
      "sound-call",
      "sound-start",
      "sound-end",
      "real",
    ]);
    expect(outs[2]?.out).toEqual({
      state: "running",
      time: expect.any(Number),
      latencyMs: 12,
      rate: 48_000,
      type: "playback",
      session: "active",
    });
    expect(
      v4.events.filter((e) => e.type === "session-type").map((e) => e.code),
    ).toEqual(["auto>playback", "playback>auto"]);
    const v1 = h.records.find((r) => r.v?.kind === "V1");
    expect(v1?.events.some((e) => e.type === "session-state")).toBe(true);
    expect(v1?.v?.answer).toBe("loud");

    const all = [
      JSON.stringify(h.records),
      copyTextOf(h.records, env),
      ...h.records.map((r) => recordLogOf(r, env)),
      vLogOf(h.records, env, {
        autoRun: "run-v",
        part: "again",
        hidden: 0,
        stopped: false,
        failed: null,
        silent: "off",
        said: null,
        osVersion: "27.0.1",
      }),
    ];
    for (const text of all) expect(text).not.toContain("secretword");
    for (const r of h.records) {
      const body = recordLogOf(r, env);
      expect(fitsLogBody(body)).toBe(true);
      expect(JSON.parse(body).truncated).toBeUndefined();
    }
    // 새로 불러온 쪽이 기기 안 기록에서 되읽는다
    const again = parseStored(JSON.stringify(h.records));
    expect(vRowsOf(again, "run-v")).toEqual(vRowsOf(h.records, "run-v"));
    expect(vRowsOf(again, "other")).toEqual([]);
    expect(rowCells(rowOf(v4)).at(-1)).toContain("V4·1");
  });

  it("끝 로그에는 차례마다의 답 · 진짜 결과와 판정 · 두 물음의 답이 있고, 판 번호는 짧게 잘린다", () => {
    const h = harness();
    h.runner.start();
    h.ready();
    h.rest((kind) => (kind === "V1" ? "loud" : "quiet"));
    const body = vLogOf(h.records, env, {
      autoRun: "run-v",
      part: "again",
      hidden: 1,
      stopped: false,
      failed: null,
      silent: "off",
      said: "yes",
      osVersion: ` 27.0.1 ${"9".repeat(50)}`,
    });
    expect(fitsLogBody(body)).toBe(true);
    const parsed = JSON.parse(body);
    expect(parsed).toMatchObject({
      kind: "roundV",
      autoRun: "run-v",
      part: "again",
      hiddenCount: 1,
      verdict: GA_FULL,
      silent: "off",
      said: "yes",
    });
    expect(parsed.osVersion.length).toBeLessThanOrEqual(20);
    expect(parsed.osVersion.startsWith("27.0.1")).toBe(true);
    expect(parsed.steps).toHaveLength(14);
    const keys: string[] = parsed.stepKeys.split(",");
    expect(parsed.steps.at(-1)).toHaveLength(keys.length);
    expect(parsed.steps.at(-1)[keys.indexOf("compare")]).toBe("louder");
  });
});
