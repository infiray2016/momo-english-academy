// 마이크 점검 쪽 '긴 듣기'의 말해 주는 화면(브리프 2026-12-31-마이크/brief-listen-long): 칸의 박자에 맞춰 문장마다 읽는지, 소리를 받지 못했거나 늦게 깬 칸을
// 읽지 않고 까닭을 적는지를 덮는다. 소리는 가짜이고 합성 요청이 나가지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TtsPlayResult } from "@/lib/tts/web-audio";
import { L_PASSAGES } from "../../src/app/dev/mic-probe/l-count";
import {
  L_SLOT_MS,
  L_SPEAK_AT_MS,
  L_SPEAK_LAST_MS,
  lSlotAt,
} from "../../src/app/dev/mic-probe/l-round";
import {
  L_GAPS_MS,
  L_PAST_MAX,
  type LPast,
  type LSayView,
  LSpeaker,
} from "../../src/app/dev/mic-probe/l-sound";

import { fitsLogBody } from "../../src/app/dev/mic-probe/probe-log";

type Line = Record<string, unknown> & { part: string };

let soundMs = 4_000;
let result: TtsPlayResult = "ended";
let broken: ReadonlySet<string> = new Set();

function setup() {
  const views: LSayView[] = [];
  const sent: Line[] = [];
  const loads: string[] = [];
  /** 재생을 시작한 때(벽시계). */
  const plays: number[] = [];
  const wakes: string[] = [];
  const speaker = new LSpeaker(
    {
      now: () => performance.now(),
      later: (fn, ms) => setTimeout(fn, ms) as unknown as number,
      cancelLater: (id) => clearTimeout(id),
      wall: () => Date.now(),
      load: async (text) => {
        loads.push(text);
        return broken.has(text) ? null : new ArrayBuffer(text.length);
      },
      output: {
        wake: (from) => wakes.push(from ?? "gesture"),
        play: () => {
          plays.push(Date.now());
          return {
            result: new Promise((resolve) =>
              setTimeout(() => resolve(result), soundMs),
            ),
            stop: () => undefined,
          };
        },
      },
      startTimeoutMs: 1_000,
      endExtraMs: 5_000,
      awake: () => undefined,
      env: () => null,
      send: (body) => sent.push(JSON.parse(body)),
    },
    (view) => views.push(view),
  );
  return {
    speaker,
    loads,
    plays,
    wakes,
    sent,
    said: () => sent.filter((line) => line.part === "said"),
    view: () => views.at(-1),
  };
}

const SLOT = 5_000_000;
const { startAt } = lSlotAt(SLOT);
const all = Object.values(L_PASSAGES).flat();
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(startAt + 60_000);
  soundMs = 4_000;
  result = "ended";
  broken = new Set();
});
afterEach(() => vi.useRealTimers());

describe("말해 주는 화면", () => {
  it("문장마다 소리를 한 번 받아 두고, 다음 칸부터 칸마다 4초 뒤에 문장 사이를 쉬며 읽는다", async () => {
    const t = setup();
    t.speaker.start();
    expect(t.wakes).toEqual(["gesture"]);
    await run(60_000);
    expect(t.loads).toEqual(all);
    expect(t.view()).toMatchObject({ step: "wait", played: 0 });
    await run(2 * L_SLOT_MS);
    expect(t.loads).toHaveLength(all.length);

    const next = lSlotAt(SLOT + 1);
    const count = L_PASSAGES[next.passage].length;
    expect(t.plays[0]).toBe(next.startAt + L_SPEAK_AT_MS);
    expect((t.plays[1] ?? 0) - (t.plays[0] ?? 0)).toBe(4_000 + L_GAPS_MS[0]);
    expect((t.plays[2] ?? 0) - (t.plays[1] ?? 0)).toBe(4_000 + L_GAPS_MS[1]);
    expect(t.plays[count]).toBe(lSlotAt(SLOT + 2).startAt + L_SPEAK_AT_MS);
    const said = t.said()[0];
    expect(said).toMatchObject({
      slot: SLOT + 1,
      way: next.way,
      passage: next.passage,
      silent: null,
      failed: [],
    });
    expect(said?.lines).toHaveLength(count);
    // 읽은 글은 보내지 않는다
    expect(JSON.stringify(t.sent)).not.toContain("because");
  });

  it("칸이 4초 지나기 앞에 준비되면 그 칸부터 읽는다", async () => {
    vi.setSystemTime(startAt + 1_000);
    const t = setup();
    t.speaker.start();
    await run(10_000);
    expect(t.plays[0]).toBe(startAt + L_SPEAK_AT_MS);
  });

  it("듣는 창을 넘길 문장은 읽지 않는다", async () => {
    soundMs = 9_000;
    const t = setup();
    t.speaker.start();
    await run(60_000 + L_SLOT_MS);
    const lines = t.said()[0]?.lines as [number, number][];
    expect(lines.length).toBeLessThan(10);
    for (const [from] of lines)
      expect(from).toBeLessThanOrEqual(L_SPEAK_LAST_MS);
  });

  it("받지 못한 소리가 있는 글은 읽지 않고 까닭을 적은 뒤, 쉬는 동안 다시 받아 이어 간다", async () => {
    const passage = lSlotAt(SLOT + 1).passage;
    broken = new Set([L_PASSAGES[passage][3] ?? ""]);
    const t = setup();
    t.speaker.start();
    await run(60_000 + L_SPEAK_AT_MS - 100);
    broken = new Set();
    await run(10_000);
    expect(t.said()[0]).toMatchObject({ silent: "no-sound", lines: [] });
    expect(t.view()).toMatchObject({ step: "wait", trouble: true });
    await run(3 * L_SLOT_MS);
    expect(
      t
        .said()
        .slice(1)
        .map((line) => line.silent),
    ).toEqual([null, null]);
    expect(t.view()?.trouble).toBe(false);
  });

  it("소리를 하나도 받지 못하면 멈추고 알린다", async () => {
    broken = new Set(all);
    const t = setup();
    t.speaker.start();
    await run(10_000);
    expect(t.view()?.step).toBe("failed");
    expect(t.loads).toHaveLength(3);
    await run(3 * L_SLOT_MS);
    expect(t.plays).toEqual([]);
  });

  it("소리가 나지 않은 문장은 까닭으로 적고 화면에 알린다", async () => {
    result = "start";
    soundMs = 1_000;
    const t = setup();
    t.speaker.start();
    await run(60_000 + L_SLOT_MS - 1_000);
    expect(t.said()[0]).toMatchObject({
      lines: [],
      failed: Array(10).fill("start"),
    });
    expect(t.view()?.trouble).toBe(true);
  });

  it("늦게 깬 칸은 읽지 않는다", async () => {
    const t = setup();
    t.speaker.start();
    await run(1_000);
    // 잠들었다 깬 기기: 타이머는 그대로인데 벽시계만 지났다
    vi.setSystemTime(Date.now() + 30_000);
    await run(L_SLOT_MS);
    expect(t.said()[0]).toMatchObject({ silent: "late", lines: [] });
  });

  it("멈출 때까지 계속 읽는다", async () => {
    const t = setup();
    t.speaker.start();
    await run(60_000 + 40 * L_SLOT_MS);
    expect(t.said()).toHaveLength(40);
    // 마지막 줄 하나에 지난 칸이 모두 있다
    expect(t.said().at(-1)?.past).toEqual(
      t.said().map((line) => [line.slot, 10]),
    );
    expect(t.view()?.step).toBe("wait");
  });

  it("지난 칸의 요약에 읽지 않은 칸의 까닭을 적고, 아무리 오래 돌아도 줄이 끝점의 상한 아래다", async () => {
    const passage = lSlotAt(SLOT + 1).passage;
    broken = new Set([L_PASSAGES[passage][3] ?? ""]);
    const t = setup();
    t.speaker.start();
    await run(60_000 + (L_PAST_MAX + 20) * L_SLOT_MS);
    const past = t.said().at(-1)?.past as LPast[];
    expect(past).toHaveLength(L_PAST_MAX);
    // 한 벌은 소리가 없어 늘 까닭이 적힌다
    expect(new Set(past.map(([, said]) => said))).toEqual(
      new Set([10, "no-sound"]),
    );
    for (const line of t.sent) {
      expect(fitsLogBody(JSON.stringify(line))).toBe(true);
      expect(line.dropped).toBeUndefined();
    }
  });

  it("'그만하기' 뒤에는 읽지 않는다", async () => {
    const t = setup();
    t.speaker.start();
    await run(60_000 + L_SPEAK_AT_MS + 1_000);
    expect(t.plays).toHaveLength(1);
    t.speaker.stop();
    await run(3 * L_SLOT_MS);
    expect(t.plays).toHaveLength(1);
    expect(t.view()?.step).toBe("done");
    expect(t.sent.at(-1)).toMatchObject({ part: "end", why: "stopped" });
  });
});
