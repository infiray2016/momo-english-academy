// 합성 비용 셈(읽어 주기 AI 음성 plan 묶음 나 · AC-28l 의 비용 몫, spec 설계 8). 무료분 경계 앞뒤 · 계열 둘 · 단가 없는 계열에서 기대값을 낸다.
// 값은 C223 이 확인한 첫 계열 값(100만 자 30달러 · 무료 100만 자)과 지어낸 둘째 계열 값이다.
import { describe, expect, it } from "vitest";
import {
  ttsBillableChars,
  ttsCostOf,
  ttsCostTotal,
  ttsSharedBillableChars,
} from "@/core/tts/cost";

const FIRST = { usdPerMillionChars: 30, freeCharsPerMonth: 1_000_000 };
const SECOND = { usdPerMillionChars: 16, freeCharsPerMonth: 0 };
const MICROS_PER_USD = 1_000_000;
/** 그달에 처음부터 쓴 글자 가운데 첫 계열의 무료분을 넘은 글자. */
const overFree = (chars: number) =>
  ttsBillableChars({
    charsBefore: 0,
    chars,
    freeCharsPerMonth: FIRST.freeCharsPerMonth,
  });

describe("합성 비용", () => {
  it("그달 글자 수가 무료분 안이면 0 이다(경계 바로 앞 · 경계)", () => {
    for (const chars of [0, 999_999, 1_000_000]) {
      expect(
        ttsCostOf({ billableChars: overFree(chars), price: FIRST }),
      ).toEqual({
        kind: "priced",
        micros: 0,
      });
    }
  });

  it("무료분을 넘은 글자만 값을 낸다(경계 바로 뒤 · 100만 자 넘음)", () => {
    expect(
      ttsCostOf({ billableChars: overFree(1_000_001), price: FIRST }),
    ).toEqual({ kind: "priced", micros: 30 });
    expect(
      ttsCostOf({ billableChars: overFree(2_000_000), price: FIRST }),
    ).toEqual({ kind: "priced", micros: 30 * MICROS_PER_USD });
  });

  it("하루 비용은 그날 쓴 글자 가운데 무료분을 넘은 몫이다", () => {
    expect(
      ttsBillableChars({
        charsBefore: 999_000,
        chars: 5_000,
        freeCharsPerMonth: 1_000_000,
      }),
    ).toBe(4_000);
    expect(
      ttsBillableChars({
        charsBefore: 1_200_000,
        chars: 5_000,
        freeCharsPerMonth: 1_000_000,
      }),
    ).toBe(5_000);
    expect(
      ttsBillableChars({
        charsBefore: 10_000,
        chars: 5_000,
        freeCharsPerMonth: 1_000_000,
      }),
    ).toBe(0);
  });

  it("값 행이 없는 계열은 단가 없음이다", () => {
    expect(ttsCostOf({ billableChars: 10, price: null })).toEqual({
      kind: "no_price",
    });
  });

  it("계열 둘의 비용을 더하고 단가 없는 계열 이름을 따로 낸다", () => {
    const total = ttsCostTotal([
      {
        family: "first",
        cost: ttsCostOf({ billableChars: overFree(1_500_000), price: FIRST }),
      },
      {
        family: "second",
        cost: ttsCostOf({ billableChars: 10_000, price: SECOND }),
      },
      {
        family: "third",
        cost: ttsCostOf({ billableChars: 10, price: null }),
      },
      {
        family: "third",
        cost: ttsCostOf({ billableChars: 10, price: null }),
      },
    ]);
    expect(total).toEqual({
      micros: 500_000 * 30 + 10_000 * 16,
      noPriceFamilies: ["third"],
    });
  });
});

describe("모든 집이 나눠 쓰는 무료 글자(C366)", () => {
  const line = (home: string, learningDay: string, chars: number) => ({
    home,
    learningDay,
    chars,
  });
  const shares = (
    lines: ReturnType<typeof line>[],
    free: number,
  ): [string, string, number][] =>
    ttsSharedBillableChars(lines, free).map((l) => [
      l.home,
      l.learningDay,
      l.billableChars,
    ]);

  it("두 집이 저마다 무료분 안이어도 더한 글자가 넘으면 넘은 날에 쓴 만큼 나눠 낸다", () => {
    expect(
      shares(
        [
          line("가", "2026-12-01", 600),
          line("나", "2026-12-02", 300),
          line("가", "2026-12-02", 100),
          line("나", "2026-12-03", 50),
        ],
        800,
      ),
    ).toEqual([
      ["가", "2026-12-01", 0],
      ["나", "2026-12-02", 150],
      ["가", "2026-12-02", 50],
      ["나", "2026-12-03", 50],
    ]);
  });

  it("집이 하나면 전체에서 무료분을 뺀 글자가 모두 그 집의 것이다", () => {
    const lines = [
      line("가", "2026-12-02", 700),
      line("가", "2026-12-01", 500),
    ];
    expect(shares(lines, 800)).toEqual([
      ["가", "2026-12-02", 400],
      ["가", "2026-12-01", 0],
    ]);
  });

  it("나누어떨어지지 않아도 집마다의 몫을 더하면 전체와 같다", () => {
    const lines = [
      line("가", "2026-12-01", 1),
      line("나", "2026-12-01", 1),
      line("다", "2026-12-01", 5),
      line("가", "2026-12-02", 0),
    ];
    for (let free = 0; free <= 8; free += 1) {
      const sum = shares(lines, free).reduce((n, [, , own]) => n + own, 0);
      expect(sum).toBe(Math.max(0, 7 - free));
    }
  });
});
