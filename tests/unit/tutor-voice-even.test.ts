// 쉼이 낀 영어 소리를 가려내고 다시 받는 것(13절 C327). 소리는 만든 표본이고, 청하는 길과 푸는 길을 넣어 준다.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  evenFetcherOf,
  pauseMarksOf,
  pausesOf,
  strayPauseMsOf,
} from "@/components/tutor/voice/voice-even";
import type { Part } from "@/components/tutor/voice/voice-parts";

const RATE = 24_000;
/** 말(양수)과 조용한 바탕(음수)의 길이(ms)를 이어 붙인 표본. */
const soundOf = (...spans: number[]) => {
  const samples: number[] = [];
  for (const span of spans)
    for (let i = 0; i < (Math.abs(span) / 1000) * RATE; i += 1)
      samples.push(
        (span > 0 ? 0.2 : 0.003) * Math.sin((2 * Math.PI * 300 * i) / RATE),
      );
  return { samples: Float32Array.from(samples), rate: RATE };
};
const strayOf = (text: string, ...spans: number[]) =>
  strayPauseMsOf(soundOf(...spans), text);

describe("쉼 찾기", () => {
  it("말의 시작과 끝 사이에서 250ms 이상 낮은 구간만 센다", () => {
    expect(pausesOf(soundOf(-600, 400, -240, 400, -900))).toEqual([]);
    expect(pausesOf(soundOf(-600, 400, -250, 400, -930, 300, -400))).toEqual([
      250, 930,
    ]);
  });
  it("앞뒤에서 한 번 튄 소리는 말의 시작이나 끝이 아니다", () => {
    expect(pausesOf(soundOf(10, -400, 500, -400, 10, -100))).toEqual([]);
  });
  it("말이 없는 소리이면 null 이다", () => {
    expect(pausesOf(soundOf(-800))).toBeNull();
    expect(strayOf("He runs.", -800)).toBeNull();
    expect(pausesOf({ samples: new Float32Array(0), rate: RATE })).toBeNull();
  });
});

describe("문장 부호가 설명하는 쉼", () => {
  it("뒤에 말이 이어지는 부호만 세고, 이어 쓴 부호는 하나로 센다", () => {
    for (const [text, count] of [
      ["He wakes up early.", 0],
      ["Every morning, he wakes up.", 1],
      ["Milk, bread, and an egg.", 2],
      ["I run. I eat! Do you?", 2],
      ["Look: a cat; a dog - and me — too.", 4],
      ['"Wait..." he said. "What?!" I asked.', 3],
      ["It is 7:30 a.m.", 0],
      ["A well-known cat", 0],
    ] as const)
      expect([text, pauseMarksOf(text)]).toEqual([text, count]);
  });
  it("쉼이 없거나 부호가 설명하는 쉼뿐이면 0 이다", () => {
    expect(strayOf("He eats an egg.", 900)).toBe(0);
    expect(strayOf("Every morning, he runs.", 400, -500, 400)).toBe(0);
  });
  it("설명되지 않는 쉼은 길이를 더하고, 부호가 있으면 긴 것부터 뺀다", () => {
    expect(strayOf("He wakes up early.", 400, -930, 400)).toBe(930);
    expect(strayOf("He wakes up early.", 300, -300, 300, -270, 300)).toBe(570);
    expect(strayOf("Today, he runs.", 300, -270, 300, -600, 300)).toBe(270);
  });
});

describe("말 빠르기에 맞춘 쉼(13절 C362)", () => {
  const paused = soundOf(400, -270, 400);
  it("느리게 읽은 소리는 270ms 를 쉼으로 보지 않고, '보통'은 지금처럼 본다", () => {
    expect(pausesOf(paused)).toEqual([270]);
    expect(pausesOf(paused, 1)).toEqual([270]);
    expect(pausesOf(paused, 0.85)).toEqual([]);
    expect(pausesOf(soundOf(400, -300, 400), 0.85)).toEqual([300]);
    expect(pausesOf(soundOf(400, -230, 400), 1.15)).toEqual([230]);
  });
  it.each([
    [0.85, 1],
    [1, 3],
  ])("배수 %d 에서 270ms 쉼이 낀 소리를 %d번 청한다", async (factor, times) => {
    let asked = 0;
    const fetchSound = evenFetcherOf(
      async () => {
        asked += 1;
        return okOf();
      },
      8000,
      async () => paused,
      undefined,
      () => factor,
    );
    await fetchSound(en, new AbortController());
    expect(asked).toBe(times);
  });
});

const EVEN = [900];
const FAILED = { ok: false, failure: "error" } as const;
const okOf = (size = 8) =>
  ({ ok: true, bytes: new ArrayBuffer(size) }) as const;
/** 끊을 때까지 오지 않는다. */
const untilCut = (signal: AbortSignal) =>
  new Promise<{ ok: false; failure: "aborted" }>((done) =>
    signal.addEventListener("abort", () =>
      done({ ok: false, failure: "aborted" }),
    ),
  );
const en: Part = { text: "He wakes up early.", lang: "en" };
/** 첫째 · 둘째 · 셋째로 받을 소리. null 은 받지 못한 것, "bad" 는 풀지 못하는 것, "never" 는 끊을 때까지 오지 않는 것이다. */
type Given = number[] | null | "bad" | "never";
function kitOf(...given: Given[]) {
  const asked: number[] = [];
  const bytes = given.map(() => new ArrayBuffer(8));
  let decodes = 0;
  const fetchSound = evenFetcherOf(
    async (_, signal) => {
      const take = asked.push(asked.length + 1);
      const one = given[take - 1] ?? null;
      if (one === "never") return untilCut(signal);
      const got = one && bytes[take - 1];
      return got ? { ok: true, bytes: got } : FAILED;
    },
    8000,
    async (got) => {
      decodes += 1;
      const one = given[bytes.indexOf(got)];
      if (!Array.isArray(one)) throw new Error("decode");
      return soundOf(...one);
    },
  );
  const cut = new AbortController();
  return {
    asked,
    cut,
    decodes: () => decodes,
    /** 몇 번째 소리를 골랐는가까지 함께 준다. */
    get: async (part = en) => {
      const got = await fetchSound(part, cut);
      if (!got) return null;
      const { bytes: chosen, ...about } = got;
      return { take: bytes.indexOf(chosen) + 1, ...about };
    },
  };
}

describe("다시 받아 고르기", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("첫 소리가 고르면 다시 받지 않는다", async () => {
    const kit = kitOf(EVEN);
    expect(await kit.get()).toEqual({ take: 1, retakes: 0, isPaused: false });
    expect(kit.asked).toEqual([1]);
    expect(kit.decodes()).toBe(1);
  });
  it("고른 소리가 나오면 그것을 쓰고 더 받지 않는다", async () => {
    const kit = kitOf([400, -930, 400], EVEN, EVEN);
    expect(await kit.get()).toEqual({ take: 2, retakes: 1, isPaused: false });
    expect(kit.asked).toEqual([1, 2]);
    expect(kit.decodes()).toBe(2);
  });
  it("셋 다 쉼이 끼었으면 쉼의 합이 가장 작은 것을, 같으면 먼저 받은 것을 쓴다", async () => {
    const [long, short] = [
      [400, -930, 400],
      [400, -300, 400],
    ];
    const paused = { retakes: 2, isPaused: true };
    const get = (...given: Given[]) => kitOf(...given).get();
    expect(await get(long, long, short)).toEqual({ take: 3, ...paused });
    expect(await get(long, short, short)).toEqual({ take: 2, ...paused });
    expect(await get(long, long, long)).toEqual({ take: 1, ...paused });
  });
  it("다시 받기가 실패하거나 풀리지 않거나 말이 없으면 이미 가진 것에서 고른다", async () => {
    const long = [400, -930, 400];
    const short = [400, -300, 400];
    const isPaused = true;
    const get = (...given: Given[]) => kitOf(...given).get();
    expect(await get(long, null)).toEqual({ take: 1, retakes: 0, isPaused });
    expect(await get(long, "bad")).toEqual({ take: 1, retakes: 1, isPaused });
    expect(await get(long, [-800])).toEqual({ take: 1, retakes: 1, isPaused });
    expect(await get(long, short, null)).toEqual({
      take: 2,
      retakes: 1,
      isPaused,
    });
  });
  it("첫 소리를 풀지 못했거나 말이 없으면(가짜 소리) 받은 그대로 내고 다시 받지 않는다", async () => {
    for (const first of ["bad", [-300]] as const) {
      const kit = kitOf(first as Given, EVEN);
      expect(await kit.get()).toEqual({ take: 1, retakes: 0, isPaused: false });
      expect(kit.asked).toEqual([1]);
    }
  });
  it("한국어 소리는 쉼이 있어도 다시 받지 않는다", async () => {
    const kit = kitOf([400, -930, 400], EVEN);
    expect(await kit.get({ text: "형이 일어나요.", lang: "ko" })).toEqual({
      take: 1,
      retakes: 0,
      isPaused: false,
    });
    expect(kit.asked).toEqual([1]);
  });
  it("다시 받기가 늦으면 기다리다 말고 첫 소리를 낸다", async () => {
    vi.useFakeTimers();
    const kit = kitOf([400, -930, 400], "never", EVEN);
    const got = kit.get();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await got).toEqual({ take: 1, retakes: 0, isPaused: true });
    expect(kit.asked).toEqual([1, 2]);
    // 첫 소리의 요청까지 끊으면 재생기가 받지 못한 것으로 본다
    expect(kit.cut.signal.aborted).toBe(false);
  });
  it("읽기가 끊기면 나가 있는 다시 받기도 끊는다", async () => {
    const kit = kitOf([400, -930, 400], "never", EVEN);
    const got = kit.get();
    await vi.waitFor(() => expect(kit.asked).toEqual([1, 2]));
    kit.cut.abort();
    await got;
    expect(kit.asked).toEqual([1, 2]);
  });
  it("첫 소리를 푸는 사이에 읽기가 끊기면 다시 받지 않는다", async () => {
    const asked: number[] = [];
    const cut = new AbortController();
    const fetchSound = evenFetcherOf(
      async () => {
        asked.push(asked.length + 1);
        return okOf();
      },
      8000,
      async () => {
        cut.abort();
        return soundOf(400, -930, 400);
      },
    );
    expect(await fetchSound(en, cut)).toBeNull();
    expect(asked).toEqual([1]);
  });
  it("다시 받기에 쓰는 시간은 둘째와 셋째를 합쳐 3초까지다", async () => {
    vi.useFakeTimers();
    const asked: number[] = [];
    const fetchSound = evenFetcherOf(
      async (_, signal) => {
        const take = asked.push(asked.length + 1);
        if (take === 1) return okOf();
        // 둘째는 2초 뒤에 쉼이 낀 채로 오고, 셋째는 끊을 때까지 오지 않는다
        if (take === 2)
          return new Promise((done) => setTimeout(() => done(okOf()), 2000));
        return untilCut(signal);
      },
      8000,
      async () => soundOf(400, -930, 400),
    );
    let isDone = false;
    const got = fetchSound(en, new AbortController()).finally(() => {
      isDone = true;
    });
    await vi.advanceTimersByTimeAsync(2999);
    expect(asked).toEqual([1, 2, 3]);
    expect(isDone).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await got).toMatchObject({ retakes: 1, isPaused: true });
  });
  it("고른 소리에도 맨 앞 줄이기를 하고, 말 안은 자르지 않는다", async () => {
    let take = 0;
    const fetchSound = evenFetcherOf(
      async () => {
        take += 1;
        return okOf(take);
      },
      8000,
      async ({ byteLength }) =>
        byteLength === 1
          ? soundOf(400, -930, 400)
          : soundOf(-600, 400, -200, 400, -300),
    );
    const got = await fetchSound(en, new AbortController());
    // 말 앞의 120ms 만 남기고, 말의 시작부터 끝까지는 그대로다
    const ms = 120 + 400 + 200 + 400 + 300;
    expect(got?.bytes.byteLength).toBe(44 + (ms / 1000) * RATE * 2);
  });
});
