// 초대받은 집의 '기기와 알림' 칸(다른 가족 spec 설계 5, 13절 C366): 쉬는 까닭과 계정 안내, 알림 기준이 보이지 않는다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DevicesView } from "@/app/(parent)/parent/panels/devices";
import { FAMILY_SELF_TEXT } from "@/core/family/text";
import { speechSettingsFrom } from "@/core/speech/listen";
import type { DeviceStatus } from "@/server/parent/alerts";
import { TEST_SETTINGS } from "../fixtures/settings";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {} }),
}));

const SPEECH = speechSettingsFrom(
  (key) => TEST_SETTINGS[key as keyof typeof TEST_SETTINGS]?.value,
);
const NEXT = new Date("2026-12-31T04:00:00Z");
const REASONS = ["console_limit", "connection", "account"] as const;
const LIMITS = { monthlyCost: 25, dailyCalls: 150 };
const html = (
  over: Partial<DeviceStatus>,
  limits: typeof LIMITS | null = null,
) =>
  renderToStaticMarkup(
    createElement(DevicesView, {
      status: {
        timeZone: "Asia/Seoul",
        speech: SPEECH,
        discardMode: "ios",
        lastMicAlert: null,
        ai: null,
        aiAnsweredAt: null,
        voice: { state: "ok" },
        ...over,
      },
      limits,
    }),
  );
const ACCOUNT_WORDS = /콘솔|계정|Billing|결제|한도|달러|\/parent\/usage/;

describe("초대받은 집의 '기기와 알림' 칸", () => {
  it.each(REASONS)(
    "AI 가 쉬면(%s) 돌보는 사람이 확인한다고만 알린다",
    (reason) => {
      const ai = {
        reason,
        resumesAt: null,
        nextCheckAt: NEXT,
      } as DeviceStatus["ai"];
      const guest = html({ ai });
      expect(guest).toContain(FAMILY_SELF_TEXT.aiRest);
      expect(guest).not.toMatch(ACCOUNT_WORDS);
      // 요청자의 집에는 까닭이 그대로 보인다
      const home = html({ ai }, LIMITS);
      expect(home).not.toContain(FAMILY_SELF_TEXT.aiRest);
      expect(home).toMatch(ACCOUNT_WORDS);
    },
  );

  it("목소리가 쉬어도 같다", () => {
    const voice = {
      state: "rest",
      reason: "account",
      resumesAt: null,
      nextCheckAt: NEXT,
    } as DeviceStatus["voice"];
    expect(html({ voice })).toContain(FAMILY_SELF_TEXT.aiRest);
    expect(html({ voice })).not.toMatch(ACCOUNT_WORDS);
  });

  it("쉬지 않을 때는 알림 기준만 없다", () => {
    expect(html({})).not.toContain("data-guest-rest");
    expect(html({})).not.toContain('data-device="monthlyCost"');
    expect(html({}, LIMITS)).toContain('data-device="monthlyCost"');
  });
});
