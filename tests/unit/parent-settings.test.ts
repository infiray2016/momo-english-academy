// 설정 탭에서 부모가 고르는 값(13절 C287 · C333 · C343): 받는 값의 판정과 글, '읽기 수업' 칸의 그림. 저장은 tests/integration/parent-settings 가 본다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ReadingForm } from "@/app/(parent)/parent/settings/reading-form";
import {
  ALERT_LIMITS,
  alertLimitOf,
  CHECK_COUNT_KEY,
  EXTRA_PRACTICE_KEY,
  isAlertLimit,
} from "@/core/parent/settings";
import {
  alertLimitRange,
  alertLimitText,
  SETTINGS_TEXT,
} from "@/core/parent/text/settings";
import { TEST_SETTINGS } from "../fixtures/settings";

vi.mock("next/navigation", () => ({
  unstable_rethrow: () => {},
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("@/server/actions/parent-settings", () => ({
  changeParentReading: async () => ({ ok: false, reason: "unavailable" }),
}));

const { monthlyCost, dailyCalls } = ALERT_LIMITS;

describe("알림 기준으로 받는 값", () => {
  it.each([
    ["25", 25],
    [" 12.5 ", 12.5],
    ["0.29", 0.29],
    ["1,000", 1000],
    [String(monthlyCost.min), monthlyCost.min],
    [String(monthlyCost.max), monthlyCost.max],
    ["0", null],
    ["-5", null],
    ["12.345", null],
    [String(monthlyCost.max + 1), null],
    ["1,00", null],
    ["1e3", null],
    ["25달러", null],
    ["", null],
  ])("한 달 비용 '%s' → %s", (text, value) => {
    expect(alertLimitOf("monthlyCost", text)).toBe(value);
  });

  it.each([
    ["150", 150],
    [String(dailyCalls.min), dailyCalls.min],
    [String(dailyCalls.max), dailyCalls.max],
    ["0", null],
    ["1.5", null],
    [String(dailyCalls.max + 1), null],
  ])("하루 호출 '%s' → %s", (text, value) => {
    expect(alertLimitOf("dailyCalls", text)).toBe(value);
  });

  it("서버가 받는 수의 판정도 같고, 수가 아닌 값은 받지 않는다", () => {
    expect(isAlertLimit("dailyCalls", 150)).toBe(true);
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0, 1.5])
      expect(isAlertLimit("dailyCalls", value), String(value)).toBe(false);
  });

  it("키와 범위(집 전체 · 아이별)는 설정값 표의 것과 같고, 시드의 기본값은 받는 값이다", () => {
    for (const kind of ["monthlyCost", "dailyCalls"] as const) {
      const { key, scope } = ALERT_LIMITS[kind];
      const row = (
        TEST_SETTINGS as Record<string, { scope: string; value: unknown }>
      )[key];
      expect(row?.scope, key).toBe(scope);
      expect(isAlertLimit(kind, Number(row?.value)), key).toBe(true);
    }
    for (const key of [CHECK_COUNT_KEY, EXTRA_PRACTICE_KEY] as const)
      expect(TEST_SETTINGS[key].scope).toBe("profile");
  });
});

describe("알림 기준의 글", () => {
  it("지금 기준은 단위와 함께 적고, 아이가 둘 이상이면 누구의 값인지 붙인다", () => {
    expect(alertLimitText("monthlyCost", 25, false)).toBe("월 25달러");
    expect(alertLimitText("monthlyCost", 12.5, true)).toBe(
      "집 전체 · 월 12.5달러",
    );
    expect(alertLimitText("dailyCalls", 1500, false)).toBe("1,500회");
    expect(alertLimitText("dailyCalls", 150, true)).toBe("이 아이 · 150회");
  });

  it("받지 않는 값의 안내에 받는 범위가 있다", () => {
    expect(alertLimitRange("monthlyCost")).toBe(
      "0.01달러부터 10,000달러까지 입력 · 소수 2자리까지",
    );
    expect(alertLimitRange("dailyCalls")).toBe(
      "1회부터 10,000회까지 입력 · 소수 없이",
    );
  });
});

describe("'읽기 수업' 칸(C333)", () => {
  const html = renderToStaticMarkup(
    createElement(ReadingForm, {
      settings: { checkCount: 5, extraPractice: false },
    }),
  );
  /** 단추 이름 → 눌린 상태. */
  const pressed = Object.fromEntries(
    [...html.matchAll(/aria-pressed="(\w+)"[^>]*>([^<]+)</g)].map((m) => [
      m[2],
      m[1],
    ]),
  );

  it("3문제 · 5문제 · 7문제와 켬 · 끔 가운데 저장된 값이 눌려 있다", () => {
    expect(pressed).toEqual({
      "3문제": "false",
      "5문제": "true",
      "7문제": "false",
      켬: "false",
      끔: "true",
    });
  });

  it("어느 수업에 언제부터 적용되는지 적고, 단추의 이름에 칸 이름이 들며, 고르기 전에는 누를 수 없다", () => {
    expect(html).toContain(SETTINGS_TEXT.readingNote);
    expect(html).toMatch(
      /<button[^>]*aria-label="읽기 수업 변경"[^>]*disabled=""[^>]*>변경</,
    );
  });
});
