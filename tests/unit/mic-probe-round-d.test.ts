// 마이크 점검 쪽 'D 라운드'(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-d — 직접 입력). 소리 있음 · 무음 가르기 · 결과표 네 줄의 판정과 보류 ·
// 다음에 할 일 · 직접 입력 재기(3초 뒤 마이크를 끄고 모두 풂, 숫자만) · 듣기 러너(단추로 끊는 듣기 · 끊지 않는 듣기)를 덮는다.
// 가짜 인식 · 가짜 읽기 · 가짜 마이크 · 가짜 시계로 돌린다(실제 무음 상태는 요청자 iPad 에서만 본다).
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  D_CUT_MAX,
  D_DIRECT_MS,
  D_NATURAL_TIMES,
  D_REST_MS,
  D_SILENT_MIN_MS,
  type DDirect,
  type DEcho,
  type DEntry,
  type DListen,
  type DMeasure,
  type DMeterDeps,
  DRunner,
  type DView,
  type DWay,
  dEntryLogOf,
  dHoldsOf,
  dLevelOf,
  dListenHeardOf,
  dNaturalOf,
  dNextOf,
  dRoundLogOf,
  dRoundsOf,
  dSilentNow,
  dStuckOf,
  openDirect,
} from "../../src/app/dev/mic-probe/d-round";
import { DSection } from "../../src/app/dev/mic-probe/d-section";
import {
  fitsLogBody,
  type ProbeEnv,
} from "../../src/app/dev/mic-probe/probe-log";
import {
  D_STUCK_STEPS,
  D_TEXT,
  dEntryText,
  dNaturalText,
  dNextText,
  dVerdictText,
} from "../../src/app/dev/mic-probe/probe-text";
import type {
  RoundRecognition,
  RoundSpeakHandlers,
} from "../../src/app/dev/mic-probe/w-round";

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

const measure = (peak: number, more: Partial<DMeasure> = {}): DMeasure => ({
  peak,
  avg: peak / 4,
  frames: 60,
  applied: null,
  readyState: "live",
  muted: false,
  ctx: "running",
  error: null,
  ...more,
});
const direct = (
  echo: DEcho,
  heard: DDirect["heard"],
  more: Partial<DDirect> = {},
): DDirect => ({
  kind: "direct",
  echo,
  heard,
  said: heard === "silent" ? "yes" : null,
  sinceListenMs: 5_000,
  hidden: false,
  ...measure(heard === "sound" ? 0.2 : heard === "faint" ? 0.005 : 0),
  applied: echo === "on",
  ...more,
});
const listen = (
  way: DWay,
  heard: DListen["heard"],
  more: Partial<DListen> = {},
): DListen => ({
  kind: "listen",
  way,
  heard,
  said: heard === "silent" ? "yes" : null,
  asMs: 12,
  soundMs: heard === "heard" ? 700 : null,
  resultMs: heard === "heard" ? 900 : null,
  openMs: 3_000,
  by: way === "natural" ? "self" : "button",
  error: null,
  read: true,
  sinceListenMs: 5_000,
  hidden: false,
  events: [],
  ...more,
});
const BASE: DEntry[] = [direct("on", "sound"), direct("off", "sound")];
const SILENT = listen("cut", "silent");
const HEARD = listen("cut", "heard");
/** 무음 상태: 소리 없는 듣기가 두 번 이어짐. */
const SILENCE: DEntry[] = [SILENT, SILENT];
const NO_NOTES = { on: [], off: [], appliedUnknown: false };
const round = (
  on: "sound" | "silent",
  off: "sound" | "silent",
  once: "heard" | "silent" = "silent",
): DEntry[] => [
  ...SILENCE,
  direct("on", on),
  direct("off", off),
  listen("once", once),
];
const verdictOf = (entries: readonly DEntry[]) =>
  dRoundsOf(entries).at(-1)?.verdict;

describe("D 라운드 — 소리 있음 · 무음 가르기", () => {
  it("직접 입력: 최댓값으로 소리 있음 · 너무 작음 · 무음을 가른다", () => {
    expect(dLevelOf(0)).toBe("silent");
    expect(dLevelOf(0.0001)).toBe("silent");
    expect(dLevelOf(0.005)).toBe("faint");
    expect(dLevelOf(0.01)).toBe("sound");
    expect(dLevelOf(0.6)).toBe("sound");
  });

  it("듣기: 시작 알림 뒤 2초 넘게 열려 있었는데 말소리 알림도 결과도 없으면 무음이고, 짧은 듣기 · 다른 오류 · 시작 알림이 없는 듣기는 가르지 않는다", () => {
    const quiet = {
      asMs: 10,
      soundMs: null,
      resultMs: null,
      openMs: D_SILENT_MIN_MS,
      error: null,
      way: "cut",
      by: "button",
    } as const;
    expect(dListenHeardOf(quiet)).toBe("silent");
    expect(dListenHeardOf({ ...quiet, error: "no-speech" })).toBe("silent");
    expect(dListenHeardOf({ ...quiet, openMs: D_SILENT_MIN_MS - 1 })).toBe(
      "other",
    );
    expect(dListenHeardOf({ ...quiet, asMs: null })).toBe("other");
    expect(dListenHeardOf({ ...quiet, error: "network" })).toBe("other");
    expect(dListenHeardOf({ ...quiet, soundMs: 500 })).toBe("heard");
    expect(dListenHeardOf({ ...quiet, resultMs: 500, openMs: 600 })).toBe(
      "heard",
    );
  });
  it("듣기: 단추로 끊은 뒤 끝 알림이 오지 않으면(cut · once 의 missing) 무음으로 세지 않는다. 끊지 않는 듣기와 이미 들린 것은 그대로다", () => {
    const quiet = {
      asMs: 10,
      soundMs: null,
      resultMs: null,
      openMs: 5_000,
      error: null,
      by: "missing",
    } as const;
    expect(dListenHeardOf({ ...quiet, way: "cut" })).toBe("other");
    expect(dListenHeardOf({ ...quiet, way: "once" })).toBe("other");
    expect(dListenHeardOf({ ...quiet, way: "natural" })).toBe("silent");
    expect(dListenHeardOf({ ...quiet, way: "cut", soundMs: 300 })).toBe(
      "heard",
    );
  });
});

describe("D 라운드 — 판정(결과표 네 줄)", () => {
  it("켬 · 끔 모두 소리 있음이고 인식은 그대로 무음이면 가", () => {
    expect(verdictOf([...BASE, ...round("sound", "sound")])).toEqual({
      path: "ga",
    });
  });
  it("켬은 무음, 끔은 소리 있음이면 나", () => {
    expect(verdictOf([...BASE, ...round("silent", "sound")])).toEqual({
      path: "na",
    });
  });
  it("모두 무음이면 다", () => {
    expect(verdictOf([...BASE, ...round("silent", "silent")])).toEqual({
      path: "da",
    });
  });
  it("표에 없는 짝(켬은 소리 있음, 끔은 무음)은 보류다", () => {
    expect(verdictOf([...BASE, ...round("sound", "silent")])).toEqual({
      path: "hold",
      why: "odd",
    });
  });
  it("셋째에서 인식이 되살아났으면 켬 · 끔이 무엇이든 라다", () => {
    for (const on of ["sound", "silent"] as const) {
      for (const off of ["sound", "silent"] as const) {
        expect(verdictOf([...BASE, ...round(on, off, "heard")])).toEqual({
          path: "ra",
          on,
          off,
        });
      }
    }
  });
  it("되살아난 셋째가 앞 듣기에서 45초 넘게 지난 뒤였으면 라가 아니라 보류다", () => {
    const verdictAfter = (sinceListenMs: number | null) =>
      verdictOf([
        ...BASE,
        ...round("silent", "sound").slice(0, -1),
        listen("once", "heard", { sinceListenMs }),
      ]);
    const rested = { path: "hold", why: "rested" };
    expect(verdictAfter(D_REST_MS - 1)).toMatchObject({ path: "ra" });
    expect(verdictAfter(D_REST_MS)).toEqual(rested);
    expect(verdictAfter(120_000)).toEqual(rested);
    // 얼마나 쉬었는지 모르면 라로 말하지 않는다
    expect(verdictAfter(null)).toEqual(rested);
  });
  it("쉼은 마지막으로 확인한 무음부터 잰다: 사이에 가를 수 없는 듣기가 끼어도 오래 쉰 것은 보류다", () => {
    const upTo = [...BASE, ...round("silent", "sound").slice(0, -1)];
    for (const more of [
      { heard: "other", said: null },
      { heard: "silent", said: "no" },
      { heard: "heard", said: null, hidden: true },
    ] as const) {
      expect(
        verdictOf([
          ...upTo,
          listen("once", more.heard, { ...more, sinceListenMs: 40_000 }),
          listen("once", "heard", { sinceListenMs: 6_000 }),
        ]),
      ).toEqual({ path: "hold", why: "rested" });
    }
  });
  it("오래 쉬었어도 셋째가 그대로 무음이면 무음이 이어진 것이라 판정한다", () => {
    expect(
      verdictOf([
        ...BASE,
        ...round("silent", "sound").slice(0, -1),
        listen("once", "silent", { sinceListenMs: 120_000 }),
      ]),
    ).toEqual({ path: "na" });
  });
  it("소리가 들어온 직접 입력을 오래 쉰 뒤에 쟀으면 가 · 나가 아니라 보류고, 무음뿐인 다는 그대로다", () => {
    const verdictAfter = (
      on: "sound" | "silent",
      off: "sound" | "silent",
      onMs: number | null,
      offMs: number | null,
    ) =>
      verdictOf([
        ...BASE,
        ...SILENCE,
        direct("on", on, { sinceListenMs: onMs }),
        direct("off", off, { sinceListenMs: offMs }),
        listen("once", "silent"),
      ]);
    const late = { path: "hold", why: "rested-direct" };
    const edge = D_REST_MS - 1;
    expect(verdictAfter("sound", "sound", edge, edge)).toEqual({ path: "ga" });
    expect(verdictAfter("silent", "sound", edge, edge)).toEqual({ path: "na" });
    expect(verdictAfter("sound", "sound", 60_000, 66_000)).toEqual(late);
    // 둘 가운데 하나만 늦어도 가 · 나를 말하지 않는다
    expect(verdictAfter("sound", "sound", edge, D_REST_MS)).toEqual(late);
    expect(verdictAfter("silent", "sound", edge, D_REST_MS)).toEqual(late);
    // 얼마나 쉬었는지 모르면 오래 쉰 것으로 본다
    expect(verdictAfter("silent", "sound", 5_000, null)).toEqual(late);
    expect(verdictAfter("silent", "silent", 60_000, 66_000)).toEqual({
      path: "da",
    });
  });
  it("직접 입력 앞의 쉼도 마지막으로 확인한 무음부터 잰다: 세지 않는 듣기가 끼어도 보류고, 무음을 다시 확인하면 새로 잰다", () => {
    const unsaid = listen("cut", "silent", {
      said: "no",
      sinceListenMs: 40_000,
    });
    const steps = round("silent", "sound").slice(SILENCE.length);
    expect(verdictOf([...BASE, ...SILENCE, unsaid, ...steps])).toEqual({
      path: "hold",
      why: "rested-direct",
    });
    expect(verdictOf([...BASE, ...SILENCE, unsaid, SILENT, ...steps])).toEqual({
      path: "na",
    });
  });
  it("앞 판에서 오래 쉰 것은 다음 판의 판정에 넘어가지 않는다", () => {
    const late = { sinceListenMs: 60_000 };
    expect(
      dRoundsOf([
        ...BASE,
        ...SILENCE,
        direct("on", "sound", late),
        direct("off", "sound", late),
        listen("once", "silent"),
        SILENT,
        direct("off", "sound"),
        direct("on", "sound"),
        listen("once", "silent"),
      ]).map((r) => r.verdict),
    ).toEqual([{ path: "hold", why: "rested-direct" }, { path: "ga" }]);
  });
  it("무음 한 번으로는 견주기를 시작하지 않고, 사이에 들린 듣기가 있으면 처음부터 센다", () => {
    const steps = round("sound", "sound").slice(SILENCE.length);
    expect(dRoundsOf([...BASE, SILENT, ...steps])).toEqual([]);
    expect(dRoundsOf([...BASE, SILENT, HEARD, SILENT, ...steps])).toEqual([]);
    expect(
      verdictOf([
        ...BASE,
        SILENT,
        listen("cut", "silent", { said: "no" }),
        SILENT,
        ...steps,
      ]),
    ).toEqual({ path: "ga" });
  });
  it("셋을 다 하기 전에는 판정이 없다", () => {
    const all = [...BASE, ...round("sound", "sound")];
    for (let n = 0; n < all.length; n++) {
      expect(dRoundsOf(all.slice(0, n))).toEqual([]);
    }
  });
  it("바탕값이 없거나 하나뿐이면, 또는 무음이 생긴 뒤에 쟀으면 보류다", () => {
    const hold = { path: "hold", why: "no-base" };
    const steps = round("sound", "sound");
    expect(verdictOf(steps)).toEqual(hold);
    expect(verdictOf([direct("on", "sound"), ...steps])).toEqual(hold);
    expect(verdictOf([SILENT, HEARD, ...BASE, ...steps])).toEqual(hold);
  });
  it("바탕값에서 이미 소리가 없었으면 보류다", () => {
    expect(
      verdictOf([
        direct("on", "silent"),
        direct("off", "sound"),
        ...round("silent", "sound"),
      ]),
    ).toEqual({ path: "hold", why: "base-silent" });
  });
  it("반향 제거가 시킨 대로 바뀌지 않았으면 보류다", () => {
    expect(
      verdictOf([
        ...BASE,
        ...SILENCE,
        direct("on", "silent"),
        direct("off", "silent", { applied: true }),
        listen("once", "silent"),
      ]),
    ).toEqual({ path: "hold", why: "not-applied" });
  });
  it("차례가 섞이면 보류다", () => {
    const on = direct("on", "sound");
    const off = direct("off", "sound");
    const once = listen("once", "silent");
    const natural = listen("natural", "silent");
    for (const steps of [
      [once],
      [on, on],
      [on, once],
      [on, natural],
      [on, off, on],
      [on, off, natural],
      [on, SILENT],
      [on, off, HEARD],
    ]) {
      expect(dRoundsOf([...BASE, ...SILENCE, ...steps])[0]?.verdict).toEqual({
        path: "hold",
        why: "mixed",
      });
    }
  });
  it("말하지 않은 무음 · 너무 작은 소리 · 못 잰 것 · 화면을 떠난 것은 세지 않고, 다시 한 것으로 잇는다", () => {
    expect(
      verdictOf([
        ...BASE,
        listen("cut", "silent", { said: "no" }),
        ...SILENCE,
        direct("on", "silent", { said: "no" }),
        direct("on", "faint"),
        direct("on", null, { error: "AbortError" }),
        direct("on", "silent", { hidden: true }),
        direct("on", "silent"),
        direct("off", "sound"),
        listen("once", "other"),
        listen("once", "silent", { said: "no" }),
        listen("once", "silent"),
      ]),
    ).toEqual({ path: "na" });
  });
  it("차례를 바꾼 둘째 판(끔 → 켬)도 같은 표로 판정하고 판마다 차례를 남긴다", () => {
    const rounds = dRoundsOf([
      ...BASE,
      ...round("silent", "sound"),
      HEARD,
      ...SILENCE,
      direct("off", "sound"),
      direct("on", "sound"),
      listen("once", "silent"),
    ]);
    expect(rounds.map((r) => [r.first, r.verdict])).toEqual([
      ["on", { path: "na" }],
      ["off", { path: "ga" }],
    ]);
  });
  it("판정 줄은 '판정 …' 으로 시작하고 보류는 다시 할 일을 말한다", () => {
    const textOf = (verdict: Parameters<typeof dVerdictText>[0]) =>
      dVerdictText(verdict, NO_NOTES);
    expect(textOf({ path: "ga" })).toMatch(/^판정 가: /);
    expect(textOf({ path: "na" })).toMatch(/^판정 나: /);
    expect(textOf({ path: "da" })).toMatch(/^판정 다: /);
    const ra = textOf({ path: "ra", on: "silent", off: "sound" });
    expect(ra).toMatch(/^판정 라: .*켬 무음.*끔 소리 있음/);
    expect(ra).toContain("저절로 풀렸을 수도 있어요");
    for (const why of [
      "no-base",
      "base-silent",
      "not-applied",
      "mixed",
      "odd",
      "rested",
      "rested-direct",
    ] as const) {
      expect(textOf({ path: "hold", why })).toMatch(/^판정 보류: /);
      expect(textOf({ path: "hold", why })).not.toContain("덧붙임");
    }
    expect(textOf({ path: "hold", why: "rested" })).toContain(
      "오래 쉬어서 저절로 풀렸을 수 있어요",
    );
    const late = textOf({ path: "hold", why: "rested-direct" });
    expect(late).toContain(
      "직접 입력을 재기 전에 오래 쉬어서, 무음이 풀린 뒤에 잰 것일 수 있어요",
    );
    expect(late).not.toContain("다시 들렸");
  });
  it("트랙이 끝났거나 음소거된 채 잰 판은 버리지 않고 판정 줄과 roundD 기록에 붙인다", () => {
    const entries = [
      ...BASE,
      ...SILENCE,
      direct("on", "silent", { readyState: "ended", muted: true }),
      direct("off", "silent", { muted: true }),
      listen("once", "silent"),
    ];
    const last = dRoundsOf(entries).at(-1);
    expect(last?.verdict).toEqual({ path: "da" });
    expect(last?.notes).toEqual({
      on: ["ended", "muted"],
      off: ["muted"],
      appliedUnknown: false,
    });
    const line = last && dVerdictText(last.verdict, last.notes);
    expect(line).toMatch(/^판정 다: .*켬은 트랙이 끝남 · 음소거.*끔은 음소거/);
    expect(JSON.parse(dRoundLogOf(entries, env)).rounds[0].notes).toEqual(
      last?.notes,
    );
  });
  it("반향 제거가 실제로 걸렸는지 하나라도 모르면 판정 줄에 '실제 적용은 모름'을 붙인다", () => {
    const steps = round("silent", "sound");
    expect(dRoundsOf([...BASE, ...steps]).at(-1)?.notes).toEqual(NO_NOTES);
    for (const entries of [
      [direct("on", "sound", { applied: null }), BASE[1] as DEntry, ...steps],
      [
        ...BASE,
        ...SILENCE,
        direct("on", "silent"),
        direct("off", "sound", { applied: null }),
        listen("once", "silent"),
      ],
    ]) {
      const last = dRoundsOf(entries).at(-1);
      expect(last?.verdict).toEqual({ path: "na" });
      expect(last && dVerdictText(last.verdict, last.notes)).toMatch(
        /^판정 나: .*실제 적용은 모름/,
      );
    }
  });
});

describe("D 라운드 — 다음에 할 일", () => {
  const stepsOf = (entries: readonly DEntry[]) =>
    entries.map((_, i) => dNextOf(entries.slice(0, i + 1)));

  it("바탕값 켬 → 끔 → 무음 만들기 → 켬 → 끔 → 인식 한 번 → 무음 만들기 → 끔 → 켬 → 인식 한 번 → 끊지 않는 듣기 → 새 탭 차례로 이끈다", () => {
    expect(dNextOf([])).toEqual({ step: "base", echo: "on" });
    expect(
      stepsOf([
        direct("on", "sound"),
        direct("off", "sound"),
        HEARD,
        SILENT,
        SILENT,
        direct("on", "silent"),
        direct("off", "sound"),
        listen("once", "silent"),
        SILENT,
        direct("off", "sound"),
        direct("on", "silent"),
        listen("once", "silent"),
        listen("natural", "silent"),
      ]),
    ).toEqual([
      { step: "base", echo: "off" },
      { step: "make" },
      { step: "make" },
      { step: "make" },
      { step: "compare", echo: "on" },
      { step: "compare", echo: "off" },
      { step: "once" },
      { step: "make" },
      { step: "compare", echo: "off" },
      { step: "compare", echo: "on" },
      { step: "once" },
      { step: "natural" },
      { step: "fresh" },
    ]);
  });
  it("세지 않는 것 뒤에는 같은 일을 다시 시킨다", () => {
    expect(dNextOf([direct("on", "faint")])).toEqual({
      step: "base",
      echo: "on",
    });
    expect(
      dNextOf([...BASE, ...SILENCE, direct("on", "silent", { said: "no" })]),
    ).toEqual({ step: "compare", echo: "on" });
  });
  it("차례가 섞이면 무음 만들기부터 같은 차례를 다시 시킨다", () => {
    const mixed = [...BASE, ...SILENCE, direct("on", "sound"), HEARD];
    expect(dNextOf(mixed)).toEqual({ step: "make" });
    expect(dNextOf([...mixed, ...SILENCE])).toEqual({
      step: "compare",
      echo: "on",
    });
  });
  it("바탕값에 소리가 없거나 바탕값 없이 무음이 되면 새 탭을 권한다", () => {
    expect(dNextOf([direct("on", "silent")])).toEqual({ step: "new-tab" });
    expect(dNextOf([SILENT])).toEqual({ step: "new-tab" });
    expect(dNextOf(round("sound", "sound"))).toEqual({ step: "new-tab" });
  });
  it("첫째 판에서 인식이 되살아났으면 무음부터 다시 만들고, 둘째 판에서 되살아났으면 무음 상태에서만 뜻이 있는 끊지 않는 듣기를 건너뛴다", () => {
    const first = [...BASE, ...round("sound", "sound", "heard")];
    expect(dNextOf(first)).toEqual({ step: "make" });
    expect(
      dNextOf([
        ...first,
        ...SILENCE,
        direct("off", "sound"),
        direct("on", "sound"),
        listen("once", "heard"),
      ]),
    ).toEqual({ step: "fresh" });
  });
  it("못 잰 것 · 너무 작은 소리 · 가를 수 없는 듣기가 세 번 이어지면 같은 단추를 더 시키지 않고 그 줄을 알려 달라고 끝낸다", () => {
    const faint = direct("on", "faint");
    const failed = direct("on", null, { error: "clock-suspended" });
    const at = [...BASE, ...SILENCE];
    expect(dNextOf([...at, faint, failed])).toEqual({
      step: "compare",
      echo: "on",
    });
    const next = dNextOf([...at, faint, failed, failed]);
    expect(next).toEqual({ step: "report", last: failed });
    expect(dNextText(next)).toContain("이 줄을 그대로 알려 주세요");
    expect(dNextText(next)).toContain("clock-suspended");
    expect(dNextOf([faint, faint, faint])).toMatchObject({ step: "report" });
    const missing = listen("once", "other", { by: "missing" });
    expect(
      dNextOf([
        ...at,
        direct("on", "sound"),
        direct("off", "sound"),
        missing,
        missing,
        missing,
      ]),
    ).toMatchObject({ step: "report" });
  });
  it("사이에 제대로 잰 것이 있으면 세 번을 처음부터 세고, 화면을 떠난 것 · 멈춘 것 · 마이크를 거절한 것은 세지 않는다", () => {
    const faint = direct("on", "faint");
    const base = { step: "base", echo: "on" };
    expect(
      dNextOf([faint, faint, direct("on", "silent", { said: "no" }), faint]),
    ).toEqual(base);
    expect(
      dNextOf([
        faint,
        faint,
        direct("on", null, { error: "left", hidden: true }),
        direct("on", null, { error: "NotAllowedError" }),
        listen("cut", "other", { by: "user" }),
        listen("cut", "other", { error: "not-allowed", by: "self" }),
      ]),
    ).toEqual(base);
  });
  it("끊지 않는 듣기가 끝나지 않았을 때의 안내는 여태 한 것에 맞춘다(판정이 나왔음 · 그것만 하던 탭 · 그 밖)", () => {
    const stuck = listen("natural", "silent", { by: "missing" });
    expect(dStuckOf([...BASE, ...round("silent", "sound"), stuck])).toBe(
      "judged",
    );
    expect(dStuckOf([listen("natural", "heard"), stuck])).toBe("alone");
    expect(dStuckOf([...BASE, stuck])).toBe("early");
    expect(dStuckOf([...BASE, ...SILENCE, stuck])).toBe("early");
  });
  it("열두 번 모두 들리면 그만해도 된다고 알린다", () => {
    const heard = Array.from({ length: D_CUT_MAX }, () => HEARD);
    expect(dNextOf([...BASE, ...heard.slice(1)])).toEqual({ step: "make" });
    expect(dNextOf([...BASE, ...heard])).toEqual({ step: "no-silence" });
    // 한 번씩만 못 들은 것은 무음 상태가 아니다. 마지막이 무음이면 한 번 더 본다
    expect(dNextOf([...BASE, SILENT, ...heard])).toEqual({
      step: "no-silence",
    });
    expect(dNextOf([...BASE, ...heard, SILENT])).toEqual({ step: "make" });
  });
  it("새 탭에서 끊지 않는 듣기만 하면 다섯 번까지 이끌고 끝낸다", () => {
    const natural = listen("natural", "heard");
    expect(dNextOf([natural])).toEqual({ step: "natural" });
    expect(
      dNextOf(Array.from({ length: D_NATURAL_TIMES }, () => natural)),
    ).toEqual({ step: "done" });
  });
});

describe("D 라운드 — 끊지 않는 듣기 셈 · 한 줄 글 · 기록", () => {
  it("무음 상태에서 한 것과 아닌 것을 따로 센다", () => {
    const heard = listen("natural", "heard");
    const silent = listen("natural", "silent");
    expect(dNaturalOf([heard, silent])).toEqual({
      fresh: { tried: 2, heard: 1 },
      silent: { tried: 0, heard: 0 },
    });
    const inSilence = dNaturalOf([...BASE, ...SILENCE, silent, heard, heard]);
    expect(inSilence).toEqual({
      fresh: { tried: 0, heard: 0 },
      silent: { tried: 3, heard: 2 },
    });
    expect(dNaturalText(inSilence)).toContain("3번 가운데 2번");
    expect(dNaturalText(dNaturalOf([]))).toBeNull();
    // 무음 한 번 뒤에 시작한 것은 어느 쪽인지 몰라 세지 않는다
    expect(dNaturalText(dNaturalOf([...BASE, SILENT, heard]))).toBeNull();
  });
  it("센 듣기가 두 번 이어서 무음이면 무음 상태다", () => {
    expect(dSilentNow([HEARD, SILENT])).toBe(false);
    expect(dSilentNow([HEARD, ...SILENCE])).toBe(true);
    expect(dSilentNow([...SILENCE, direct("on", "sound")])).toBe(true);
    expect(dSilentNow([...SILENCE, HEARD])).toBe(false);
    expect(dSilentNow([SILENT, HEARD, SILENT])).toBe(false);
    expect(dSilentNow([listen("cut", "silent", { said: "no" })])).toBe(false);
  });
  it("직접 입력 줄에는 숫자 · 판정 · 트랙 상태를, 듣기 줄에는 시작 알림 · 말소리 · 결과 · 끝난 까닭을 보인다", () => {
    const line = dEntryText(
      direct("off", "silent", { peak: 0.0004, muted: true }),
    );
    for (const part of ["끔", "0.0004", "무음", "live", "음소거 예"]) {
      expect(line).toContain(part);
    }
    const silent = dEntryText(SILENT);
    for (const part of ["12ms", "말소리 없음", "결과 없음", "단추"]) {
      expect(silent).toContain(part);
    }
    expect(silent).toMatch(/무음$/);
    expect(dEntryText(listen("cut", "silent", { said: "no" }))).toContain(
      "말하지 않아서 세지 않아요",
    );
  });
  it("기록은 상한 안이고 숫자와 상태만 담는다", () => {
    const entries = [...BASE, ...round("silent", "sound")];
    const body = JSON.parse(dEntryLogOf(entries[0] as DEntry, 1, env));
    expect(body).toMatchObject({
      kind: "roundD-entry",
      n: 1,
      entry: { kind: "direct", echo: "on", heard: "sound", applied: true },
      env: { device: "iPad", tabId: "t1" },
    });
    const log = dRoundLogOf(entries, env);
    expect(JSON.parse(log)).toMatchObject({
      kind: "roundD",
      rounds: [{ first: "on", verdict: { path: "na" } }],
    });
    const many = Array.from({ length: 60 }, () => round("silent", "sound"));
    expect(fitsLogBody(dRoundLogOf([...BASE, ...many.flat()], env))).toBe(true);
  });
});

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
  get pending() {
    return this.queue.length;
  }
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
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

type MeterOptions = {
  level?: number;
  /** 처리기가 깨어나지 않는다. */
  asleep?: boolean;
  /** 재는 동안 처리기 시계가 멈춘다. */
  frozen?: boolean;
  rejects?: string;
  applied?: unknown;
  muted?: boolean;
  /** 트랙의 설정을 읽으면 던진다. */
  settingsThrow?: boolean;
};
function meterHarness(options: MeterOptions = {}) {
  const clock = new Clock();
  const asked: unknown[] = [];
  const calls = { stopped: 0, closed: 0, resumed: 0, disconnected: 0, live: 0 };
  let frozenAt: number | null = null;
  const track = {
    readyState: "live",
    muted: options.muted ?? false,
    label: "가나다의 AirPods",
    getSettings: () => {
      if (options.settingsThrow === true) throw new Error("settings");
      return { echoCancellation: options.applied };
    },
    stop: () => {
      calls.stopped += 1;
      track.readyState = "ended";
    },
  };
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const node = () => ({
    connect: () => undefined,
    disconnect: () => {
      calls.disconnected += 1;
    },
  });
  const deps: DMeterDeps = {
    now: () => clock.t,
    later: clock.later,
    cancelLater: clock.cancel,
    getUserMedia: async (constraints) => {
      asked.push(constraints);
      await gate;
      if (options.rejects !== undefined) {
        throw Object.assign(new Error("no"), { name: options.rejects });
      }
      return { getAudioTracks: () => [track], getTracks: () => [track] };
    },
    createContext: () => ({
      get state() {
        return options.asleep === true ? "suspended" : "running";
      },
      get currentTime() {
        return (frozenAt ?? clock.t) / 1000;
      },
      resume: async () => {
        calls.resumed += 1;
      },
      close: async () => {
        calls.closed += 1;
      },
      createMediaStreamSource: node,
      createAnalyser: () => ({
        ...node(),
        fftSize: 0,
        getFloatTimeDomainData: (array) => {
          array.fill(0);
          array[3] = -(options.level ?? 0);
        },
      }),
    }),
  };
  const done: DMeasure[] = [];
  const start = (echo: DEcho) =>
    openDirect(echo, deps, {
      live: () => {
        calls.live += 1;
        if (options.frozen === true) frozenAt = clock.t;
      },
      done: (m) => done.push(m),
    });
  return { clock, asked, calls, done, start, release, deps };
}

describe("D 라운드 — 직접 입력 재기", () => {
  it("누름 안에서 마이크를 청하고 처리기를 깨운 뒤, 3초 동안 최댓값과 평균을 재고 마이크 · 이음 · 처리기를 모두 푼다", async () => {
    const h = meterHarness({ level: 0.3, applied: false });
    h.start("off");
    expect(h.asked).toEqual([{ audio: { echoCancellation: false } }]);
    expect(h.calls.resumed).toBe(1);
    h.release();
    await flush();
    h.clock.advance(200);
    expect(h.calls.live).toBe(1);
    h.clock.advance(D_DIRECT_MS - 500);
    expect(h.done).toEqual([]);
    h.clock.advance(1_000);
    expect(h.done).toHaveLength(1);
    const m = h.done[0];
    expect(m?.peak).toBeCloseTo(0.3, 3);
    expect(m?.avg).toBeGreaterThan(0);
    expect(m?.avg).toBeLessThan(0.3);
    expect(m).toMatchObject({
      applied: false,
      readyState: "live",
      muted: false,
      ctx: "running",
      error: null,
    });
    expect(h.calls).toMatchObject({ stopped: 1, closed: 1, disconnected: 2 });
    expect(h.clock.pending).toBe(0);
  });
  it("마이크 이름은 갈래로 바꾸는 함수를 준 때만 갈래로 남기고, 원문은 남기지 않는다", async () => {
    const measured = async (groupOf?: (label: string) => string) => {
      const h = meterHarness({ level: 0.3 });
      if (groupOf !== undefined) h.deps.groupOf = groupOf;
      h.start("on");
      h.release();
      await flush();
      h.clock.advance(5_000);
      return h.done[0] ?? expect.unreachable();
    };
    expect(await measured()).not.toHaveProperty("device");
    const seen: string[] = [];
    const m = await measured((label) => {
      seen.push(label);
      return "bluetooth";
    });
    expect(seen).toEqual(["가나다의 AirPods"]);
    expect(m.device).toBe("bluetooth");
    expect(JSON.stringify(m)).not.toContain("가나다");
  });
  it("켬은 echoCancellation 을 켜서 청하고, 재는 동안 음소거된 적이 있으면 남긴다", async () => {
    const h = meterHarness({ muted: true, applied: true });
    h.start("on");
    h.release();
    await flush();
    h.clock.advance(5_000);
    expect(h.asked).toEqual([{ audio: { echoCancellation: true } }]);
    expect(h.done[0]).toMatchObject({ peak: 0, muted: true, applied: true });
  });
  it("처리기가 깨어나지 않거나 재는 동안 멈추면 무음이 아니라 '못 잼'이다", async () => {
    for (const options of [{ asleep: true }, { frozen: true }]) {
      const h = meterHarness(options);
      h.start("on");
      h.release();
      await flush();
      h.clock.advance(20_000);
      expect(h.done).toHaveLength(1);
      expect(h.done[0]?.error).toMatch(/^clock-/);
      expect(h.done[0]?.peak).toBeNull();
      expect(h.calls).toMatchObject({ stopped: 1, closed: 1 });
    }
  });
  it("마이크를 못 열면 오류 이름을 남기고 처리기를 닫는다", async () => {
    const h = meterHarness({ rejects: "NotAllowedError" });
    h.start("on");
    h.release();
    await flush();
    expect(h.done[0]).toMatchObject({ error: "NotAllowedError", peak: null });
    expect(h.calls.closed).toBe(1);
    expect(h.clock.pending).toBe(0);
  });
  it("트랙의 설정을 읽다 던져도 마이크와 처리기를 놓고, 실제 적용은 모름으로 답한다", async () => {
    const h = meterHarness({ level: 0.3, settingsThrow: true });
    h.start("on");
    h.release();
    await flush();
    h.clock.advance(5_000);
    expect(h.calls).toMatchObject({ stopped: 1, closed: 1, disconnected: 2 });
    expect(h.done[0]).toMatchObject({ applied: null, error: null });
  });
  it("그만두면 답하지 않고, 그 뒤에 열린 마이크도 곧바로 끈다", async () => {
    const h = meterHarness();
    const cancel = h.start("on");
    cancel();
    h.release();
    await flush();
    h.clock.advance(10_000);
    expect(h.done).toEqual([]);
    expect(h.calls).toMatchObject({ stopped: 1, closed: 1, live: 0 });
  });
  it("녹음 API · 기기 안 저장소를 쓰지 않는다", () => {
    for (const file of ["d-round.ts", "d-section.tsx"]) {
      const code = readFileSync(`src/app/dev/mic-probe/${file}`, "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join("\n");
      expect(code).not.toMatch(
        /MediaRecorder|createScriptProcessor|AudioWorklet|localStorage|sessionStorage|indexedDB|Blob/,
      );
    }
  });
});

type ListenOptions = {
  /** n 번째 인식이 듣는가(기본은 들음). */
  hears?: (n: number) => boolean;
  /** 끊지 않는 듣기가 스스로 끝나지 않는다. */
  neverEnds?: boolean;
  denies?: boolean;
  /** stop 을 불러도 끝 알림이 오지 않는다. */
  noEndAfterStop?: boolean;
  /** 읽기가 아무 알림도 주지 않는다. */
  mute?: boolean;
};
function runnerHarness(options: ListenOptions = {}) {
  const clock = new Clock();
  const log: string[] = [];
  const views: (DView | null)[] = [];
  const entries: DEntry[] = [];
  const recs: RoundRecognition[] = [];
  const meters: {
    echo: DEcho;
    on: { live(): void; done(m: DMeasure): void };
  }[] = [];
  let cancelled = 0;
  const createRecognition = (): RoundRecognition => {
    const n = recs.length;
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      log.push("end");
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
        log.push(`start ${rec.continuous ? "continuous" : "single"}`);
        if (options.denies === true) {
          clock.later(() => {
            rec.onerror?.({ error: "not-allowed" });
            end();
          }, 10);
          return;
        }
        clock.later(() => rec.onaudiostart?.(), 10);
        const heard = options.hears?.(n) !== false;
        if (heard) {
          clock.later(() => rec.onspeechstart?.(), 500);
          clock.later(
            () =>
              rec.onresult?.({
                resultIndex: 0,
                results: [
                  { isFinal: true, length: 1, 0: { transcript: "apple" } },
                ],
              }),
            900,
          );
        }
        if (!rec.continuous && options.neverEnds !== true) {
          clock.later(end, heard ? 1_500 : 5_000);
        }
      },
      stop: () => {
        log.push("stop");
        if (options.noEndAfterStop !== true) clock.later(end, 30);
      },
      abort: () => {
        log.push("abort");
      },
    };
    recs.push(rec);
    return rec;
  };
  const runner = new DRunner(
    {
      now: () => clock.t,
      later: clock.later,
      cancelLater: clock.cancel,
      createRecognition,
      speech: () => ({
        state: () => ({ speaking: false, pending: false }),
        cancel: () => {
          log.push("speech-cancel");
        },
        speak: (_options: { text: string }, h: RoundSpeakHandlers) => {
          log.push("read");
          if (options.mute === true) return;
          clock.later(() => h.start("기본"), 10);
          clock.later(() => h.end(), 800);
        },
      }),
      direct: (echo, on) => {
        meters.push({ echo, on });
        return () => {
          cancelled += 1;
        };
      },
    },
    { view: (v) => views.push(v), entry: (e) => entries.push(e) },
  );
  const kind = () => views.at(-1)?.kind ?? null;
  /** 단추로 끊는 듣기 하나: 읽기 → 말하기 → (2초 뒤) 다 말했어요. */
  const once = () => {
    clock.advance(2_500);
    expect(kind()).toBe("tap");
    runner.speak();
    clock.advance(D_SILENT_MIN_MS + 100);
    expect(views.at(-1)).toEqual({ kind: "say", canStop: true });
    runner.finish();
    clock.advance(100);
  };
  return {
    clock,
    log,
    views,
    entries,
    runner,
    kind,
    once,
    recs,
    meters,
    cancelled: () => cancelled,
  };
}

describe("D 라운드 — 러너", () => {
  it("무음 만들기: 읽기 → 말하기 누름 안에서 start → 단추로 stop 을 되풀이하고, 말했는데 소리 없이 끝난 듣기가 두 번 이어지면 멈춘다", () => {
    const h = runnerHarness({ hears: (n) => n < 2 });
    h.runner.listen("cut");
    h.once();
    expect(h.entries).toHaveLength(1);
    expect(h.entries[0]).toMatchObject({
      way: "cut",
      heard: "heard",
      by: "button",
      asMs: 10,
      soundMs: 500,
      read: true,
    });
    expect(h.log.filter((x) => x !== "speech-cancel")).toEqual([
      "read",
      "start continuous",
      "stop",
      "end",
    ]);
    h.once();
    h.once();
    // 소리 없이 끝났다: 말했는지 묻고, 답하기 전에는 남기지 않는다
    expect(h.kind()).toBe("said");
    expect(h.entries).toHaveLength(2);
    h.runner.said("yes");
    expect(h.entries).toHaveLength(3);
    expect(h.entries[2]).toMatchObject({ heard: "silent", said: "yes" });
    // 한 번으로는 무음 상태가 아니다: 저절로 한 번 더 듣는다
    h.once();
    h.runner.said("yes");
    expect(dSilentNow(h.entries)).toBe(true);
    expect(h.kind()).toBeNull();
    h.clock.advance(20_000);
    expect(h.recs).toHaveLength(4);
    expect(h.log).not.toContain("abort");
  });
  it("말하지 않았다고 답하면 무음으로 세지 않고 이어서 되풀이한다", () => {
    const h = runnerHarness({ hears: () => false });
    h.runner.listen("cut");
    h.once();
    h.runner.said("no");
    expect(dSilentNow(h.entries)).toBe(false);
    h.once();
    expect(h.recs).toHaveLength(2);
  });
  it("멈췄다 다시 시작해도 이어진 무음으로 센다", () => {
    const h = runnerHarness({ hears: () => false });
    h.runner.listen("cut");
    h.once();
    h.runner.said("yes");
    h.runner.stop();
    expect(h.kind()).toBeNull();
    h.runner.listen("cut");
    h.once();
    h.runner.said("yes");
    expect(h.kind()).toBeNull();
    expect(dSilentNow(h.entries)).toBe(true);
  });
  it("끝 알림이 오지 않는 듣기는 무음으로 묻지 않고, 세 번 이어지면 되풀이를 그친다", () => {
    const h = runnerHarness({ hears: () => false, noEndAfterStop: true });
    h.runner.listen("cut");
    for (let i = 0; i < 3; i++) {
      h.clock.advance(2_500);
      h.runner.speak();
      h.clock.advance(D_SILENT_MIN_MS + 100);
      h.runner.finish();
      h.clock.advance(3_100);
      expect(h.entries[i]).toMatchObject({ by: "missing", heard: "other" });
    }
    h.clock.advance(20_000);
    expect(h.kind()).toBeNull();
    expect(h.recs).toHaveLength(3);
    expect(dNextOf(h.entries)).toMatchObject({ step: "report" });
  });
  it("'다 말했어요'는 시작 알림 뒤 2초가 지나야 누를 수 있고, 누르지 않으면 상한에서 stop 으로 끝낸다", () => {
    const h = runnerHarness();
    h.runner.listen("once");
    h.clock.advance(2_500);
    h.runner.speak();
    h.clock.advance(1_000);
    expect(h.views.at(-1)).toEqual({ kind: "say", canStop: false });
    h.runner.finish();
    expect(h.log).not.toContain("stop");
    h.clock.advance(20_000);
    expect(h.entries).toHaveLength(1);
    expect(h.entries[0]).toMatchObject({ way: "once", by: "cap" });
    expect(h.kind()).toBeNull();
  });
  it("끊지 않는 듣기: continuous=false 로 다섯 번 열고 stop · abort · 읽기 취소를 부르지 않는다", () => {
    const h = runnerHarness({ hears: (n) => n !== 1 });
    h.runner.listen("natural");
    for (let i = 0; i < 40; i++) {
      h.clock.advance(1_000);
      if (h.kind() === "said") h.runner.said("yes");
    }
    expect(h.entries.map((e) => e.heard)).toEqual([
      "heard",
      "silent",
      "heard",
      "heard",
      "heard",
    ]);
    expect(h.entries[0]).toMatchObject({ way: "natural", by: "self" });
    expect(h.log.filter((x) => x.startsWith("start"))).toEqual(
      Array(D_NATURAL_TIMES).fill("start single"),
    );
    for (const never of ["stop", "abort", "speech-cancel"]) {
      expect(h.log).not.toContain(never);
    }
  });
  it("끊지 않는 듣기에서 멈추기를 누르거나 쪽을 떠나도 듣기를 끊지 않는다", () => {
    const h = runnerHarness();
    h.runner.listen("natural");
    h.clock.advance(1_000);
    h.runner.stop();
    expect(h.kind()).toBe("ending");
    h.clock.advance(20_000);
    expect(h.entries).toHaveLength(1);
    expect(h.kind()).toBeNull();
    h.runner.listen("natural");
    h.clock.advance(1_000);
    h.runner.dispose();
    expect(h.log).not.toContain("stop");
    expect(h.log).not.toContain("abort");
  });
  it("끊지 않는 듣기가 스스로 끝나지 않으면 끊지 않은 채 남기고 되풀이를 그친다", () => {
    const h = runnerHarness({ hears: () => false, neverEnds: true });
    h.runner.listen("natural");
    h.clock.advance(40_000);
    expect(h.kind()).toBe("said");
    h.runner.said("yes");
    expect(h.entries[0]).toMatchObject({ by: "missing", heard: "silent" });
    expect(h.kind()).toBe("stuck");
    h.clock.advance(20_000);
    expect(h.recs).toHaveLength(1);
    expect(h.log).not.toContain("abort");
  });
  it("끊지 않는 듣기가 끝나지 않은 탭에서는 늦게 끝나더라도 D 의 어떤 것도 새로 시작하지 않는다", () => {
    for (const answer of ["yes", "no", "stop"] as const) {
      const h = runnerHarness({ hears: () => false, neverEnds: true });
      h.runner.listen("natural");
      h.clock.advance(40_000);
      if (answer === "stop") h.runner.stop();
      else h.runner.said(answer);
      expect(h.kind()).toBe("stuck");
      const before = [...h.log];
      const startAll = () => {
        for (const way of ["cut", "once", "natural"] as const) {
          h.runner.listen(way);
          h.clock.advance(3_000);
          h.runner.speak();
        }
        h.runner.direct("on");
        h.runner.direct("off");
      };
      startAll();
      h.recs[0]?.onend?.();
      startAll();
      expect(h.log).toEqual(before);
      expect(h.meters).toEqual([]);
      expect(h.kind()).toBe("stuck");
      expect(dHoldsOf(h.views.at(-1) ?? null)).toBe(true);
    }
  });
  it("다른 라운드는 D 가 도는 동안과 끝나지 않은 듣기가 있는 동안 막힌다", () => {
    expect(dHoldsOf(null)).toBe(false);
    expect(dHoldsOf({ kind: "denied" })).toBe(false);
    expect(dHoldsOf({ kind: "wait" })).toBe(true);
    expect(dHoldsOf({ kind: "stuck" })).toBe(true);
  });
  it("읽기가 알림을 주지 않아도 상한 뒤 이어 가고 그 사실을 남긴다", () => {
    const h = runnerHarness({ mute: true });
    h.runner.listen("once");
    h.clock.advance(10_000);
    h.runner.speak();
    h.clock.advance(3_000);
    h.runner.finish();
    h.clock.advance(100);
    expect(h.entries[0]).toMatchObject({ read: false });
  });
  it("마이크를 거절하면 되풀이하지 않고 허용해 달라고 보인다", () => {
    const h = runnerHarness({ denies: true });
    h.runner.listen("cut");
    h.clock.advance(2_500);
    h.runner.speak();
    h.clock.advance(20_000);
    expect(h.kind()).toBe("denied");
    expect(h.recs).toHaveLength(1);
  });
  it("직접 입력: 누름 안에서 곧바로 열고, 무음이면 말했는지 묻고, 소리가 있으면 바로 남긴다", () => {
    const h = runnerHarness();
    h.runner.direct("on");
    expect(h.meters).toHaveLength(1);
    h.meters[0]?.on.live();
    expect(h.views.at(-1)).toEqual({ kind: "say", canStop: null });
    h.meters[0]?.on.done(measure(0.3));
    expect(h.entries[0]).toMatchObject({ heard: "sound", said: null });
    expect(h.kind()).toBeNull();
    h.runner.direct("off");
    h.meters[1]?.on.done(measure(0));
    expect(h.kind()).toBe("said");
    h.runner.said("yes");
    expect(h.entries[1]).toMatchObject({
      echo: "off",
      heard: "silent",
      said: "yes",
    });
    h.runner.direct("on");
    h.meters[2]?.on.done(measure(0, { peak: null, error: "clock-suspended" }));
    expect(h.entries[2]).toMatchObject({ heard: null, said: null });
    h.runner.direct("on");
    h.meters[3]?.on.done(measure(0, { peak: null, error: "NotAllowedError" }));
    expect(h.kind()).toBe("denied");
  });
  it("하나가 도는 동안 다른 것을 시작하지 않고, 멈추면 재던 마이크를 끈다", () => {
    const h = runnerHarness();
    h.runner.direct("on");
    h.runner.direct("off");
    h.runner.listen("cut");
    expect(h.meters).toHaveLength(1);
    expect(h.log).toEqual([]);
    h.runner.stop();
    expect(h.cancelled()).toBe(1);
    expect(h.kind()).toBeNull();
    expect(h.entries).toEqual([]);
  });
  it("도는 동안 화면을 떠났으면 그 줄에 남기고, 앞 듣기가 끝난 뒤 지난 시간을 적는다", () => {
    const h = runnerHarness();
    h.runner.listen("once");
    h.once();
    h.clock.advance(4_000);
    h.runner.direct("on");
    h.meters[0]?.on.live();
    h.runner.hide();
    // 재던 마이크를 곧바로 놓고, 세지 않는 줄로 남긴다
    expect(h.cancelled()).toBe(1);
    expect(h.kind()).toBeNull();
    h.meters[0]?.on.done(measure(0.3));
    expect(h.entries).toHaveLength(2);
    expect(h.entries[1]).toMatchObject({ hidden: true, heard: null });
    expect(h.entries[1]?.sinceListenMs).toBeGreaterThanOrEqual(4_000);
    expect(dRoundsOf(h.entries)).toEqual([]);
  });
});

describe("D 라운드 — 화면", () => {
  const screen = (entries: DEntry[], view: DView | null = null) =>
    renderToStaticMarkup(
      createElement(DSection, {
        round: {
          entries,
          view,
          holds: dHoldsOf(view),
          runner: { current: null },
        },
        ready: true,
        canListen: true,
      }),
    );
  const buttons = (html: string) => html.split("<button").length - 1;

  it("견주는 동안에는 '무음 상태예요'를 보이고, 탭을 닫으라거나 끝났다는 화면에는 보이지 않는다", () => {
    const one = [...BASE, ...round("silent", "sound")];
    expect(screen([...BASE, ...SILENCE])).toContain(D_TEXT.silentNow);
    const both = [
      ...one,
      SILENT,
      direct("off", "sound"),
      direct("on", "silent"),
      listen("once", "silent"),
    ];
    // 두 판 뒤의 끊지 않는 듣기까지는 이어서 하고, 첫째 판 뒤에는 무음부터 다시 확인한다
    expect(dNextOf(both).step).toBe("natural");
    expect(screen(both)).toContain(D_TEXT.silentNow);
    expect(dNextOf(one).step).toBe("make");
    expect(screen(one)).not.toContain(D_TEXT.silentNow);
    const failed = direct("on", null, { error: "clock-suspended" });
    for (const [entries, step] of [
      [[...both, listen("natural", "silent")], "fresh"],
      [round("sound", "sound"), "new-tab"],
      [Array(D_NATURAL_TIMES).fill(listen("natural", "silent")), "done"],
      [[...BASE, ...SILENCE, failed, failed, failed], "report"],
    ] as const) {
      expect(dNextOf(entries).step).toBe(step);
      expect(dSilentNow(entries)).toBe(true);
      const html = screen([...entries]);
      expect(html).not.toContain(D_TEXT.silentNow);
      expect(html).not.toContain("mic-round-d-go");
    }
  });
  it("첫 안내는 걸리는 시간을 5 ~ 10분으로 말한다", () => {
    expect(screen([])).toContain("5 ~ 10분 걸려요");
  });
  it("끊지 않는 듣기가 끝나지 않으면 단추 없이 판정 줄과 안내 하나만 보인다", () => {
    const html = screen(
      [
        ...BASE,
        ...round("silent", "sound"),
        listen("natural", "silent", { by: "missing" }),
      ],
      { kind: "stuck" },
    );
    expect(buttons(html)).toBe(0);
    expect(html).toContain("판정 나: ");
    expect(html).toContain(D_TEXT.stuck);
    for (const line of D_STUCK_STEPS.judged) {
      expect(html).toContain(line.replaceAll("'", "&#x27;"));
    }
    expect(html).not.toContain(D_TEXT.silentNow);
    expect(html).not.toContain("mic-round-d-next");
    expect(D_STUCK_STEPS.judged[0]).toContain("판정 줄");
  });
  it("쪽 본체는 D 가 막는 동안(끝나지 않은 듣기 포함) 다른 라운드의 화면을 모두 감춘다", () => {
    const code = readFileSync("src/app/dev/mic-probe/mic-probe.tsx", "utf8");
    expect(code).not.toContain("dRound.busy");
    expect(code.match(/!dRound\.holds &&/g)).toHaveLength(4);
    expect(code).toMatch(/roundVRunning \|\|\s+dRound\.holds;/);
  });
});
