// 합성 비용 셈(읽어 주기 AI 음성 plan 묶음 나 · AC-28l 의 비용 몫, spec 설계 8). 무료분 경계 앞뒤 · 계열 둘 · 단가 없는 계열에서 기대값을 낸다.
// 값은 C223 이 확인한 첫 계열 값(100만 자 30달러 · 무료 100만 자)과 지어낸 둘째 계열 값이다.
import { describe, expect, it } from "vitest";
import { ttsBillableChars, ttsCostOf, ttsCostTotal } from "@/core/tts/cost";

const FIRST = { usdPerMillionChars: 30, freeCharsPerMonth: 1_000_000 };
const SECOND = { usdPerMillionChars: 16, freeCharsPerMonth: 0 };
const MICROS_PER_USD = 1_000_000;

describe("합성 비용", () => {
  it("그달 글자 수가 무료분 안이면 0 이다(경계 바로 앞 · 경계)", () => {
    for (const chars of [0, 999_999, 1_000_000]) {
      expect(ttsCostOf({ charsBefore: 0, chars, price: FIRST })).toEqual({
        kind: "priced",
        micros: 0,
      });
    }
  });

  it("무료분을 넘은 글자만 값을 낸다(경계 바로 뒤 · 100만 자 넘음)", () => {
    expect(
      ttsCostOf({ charsBefore: 0, chars: 1_000_001, price: FIRST }),
    ).toEqual({ kind: "priced", micros: 30 });
    expect(
      ttsCostOf({ charsBefore: 0, chars: 2_000_000, price: FIRST }),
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
    expect(
      ttsCostOf({ charsBefore: 999_000, chars: 5_000, price: FIRST }),
    ).toEqual({ kind: "priced", micros: 4_000 * 30 });
  });

  it("값 행이 없는 계열은 단가 없음이다", () => {
    expect(ttsCostOf({ charsBefore: 0, chars: 10, price: null })).toEqual({
      kind: "no_price",
    });
  });

  it("계열 둘의 비용을 더하고 단가 없는 계열 이름을 따로 낸다", () => {
    const total = ttsCostTotal([
      {
        family: "first",
        cost: ttsCostOf({ charsBefore: 0, chars: 1_500_000, price: FIRST }),
      },
      {
        family: "second",
        cost: ttsCostOf({ charsBefore: 0, chars: 10_000, price: SECOND }),
      },
      {
        family: "third",
        cost: ttsCostOf({ charsBefore: 0, chars: 10, price: null }),
      },
      {
        family: "third",
        cost: ttsCostOf({ charsBefore: 10, chars: 10, price: null }),
      },
    ]);
    expect(total).toEqual({
      micros: 500_000 * 30 + 10_000 * 16,
      noPriceFamilies: ["third"],
    });
  });
});
