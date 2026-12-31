// 초대받은 집이 처음 시작하는 차례와 그 화면의 글(다른 가족 spec 설계 2 · 8, 13절 C366 ~ C371).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/actions/family-setup", () => ({
  agreeAtSetup: async () => {},
  chooseFirstCode: async () => {},
  makeFirstPin: async () => {},
  remakeRecoveryAtSetup: async () => {},
}));

import { WelcomeFlow } from "@/app/(setup)/welcome/welcome-flow";
import { ConsentNotice } from "@/components/family/consent-form";
import {
  CONSENT_CHECKS,
  CONSENT_SECTIONS,
  CONSENT_TEXT,
  NOTICE_RETENTION_MONTHS,
} from "@/core/family/consent";
import { setupStepOf } from "@/core/family/setup";
import { SELF_TEXT, SETUP_TEXT } from "@/core/family/setup-text";
import { plainWordsHits } from "@/core/parent/plain-words";
import {
  AVATARS,
  checkFirstRunInput,
  checkGuestFirstRunInput,
  TOPIC_BUNDLES,
} from "@/core/profile/start";
import { allOpenTo } from "../fixtures/open-levels";

describe("처음 시작의 차례", () => {
  const guest = {
    isHome: false,
    isAgreed: false,
    hasPin: false,
    needsCode: true,
  };

  it("안내와 동의 → PIN → 자기 코드 → 아이 만들기", () => {
    expect(setupStepOf(guest)).toBe("consent");
    expect(setupStepOf({ ...guest, isAgreed: true })).toBe("pin");
    expect(setupStepOf({ ...guest, isAgreed: true, hasPin: true })).toBe(
      "code",
    );
    expect(
      setupStepOf({
        ...guest,
        isAgreed: true,
        hasPin: true,
        needsCode: false,
      }),
    ).toBe("child");
  });

  it("동의가 없으면 PIN 과 코드를 정했어도 안내부터다(안내의 판이 오른 때)", () => {
    expect(setupStepOf({ ...guest, hasPin: true, needsCode: false })).toBe(
      "consent",
    );
  });

  it("요청자의 집은 묻지 않고 바로 첫 실행이다", () => {
    expect(setupStepOf({ ...guest, isHome: true })).toBe("child");
  });
});

describe("초대받은 집의 첫 실행 입력", () => {
  const open = allOpenTo(3);
  const input = {
    displayName: "하나",
    englishName: "Hana",
    avatar: AVATARS[0].id,
    topicBundle: TOPIC_BUNDLES[0].id,
    alphabetUnknown: false,
    startLevels: { reading: 2 },
    mic: { result: "not_checked" },
  };

  it("PIN 없이 받고, PIN 이 들어 있으면 받지 않는다. 우리 집의 첫 실행은 PIN 이 있어야 한다", () => {
    expect(checkGuestFirstRunInput(input, { open }).ok).toBe(true);
    const withPin = { ...input, pin: "135790" };
    expect(checkGuestFirstRunInput(withPin, { open }).ok).toBe(false);
    expect(checkFirstRunInput(withPin, { open }).ok).toBe(true);
    expect(checkFirstRunInput(input, { open }).ok).toBe(false);
  });

  it("시작 단계의 규칙은 우리 집과 같다", () => {
    for (const over of [
      { startLevels: { reading: 4 } },
      { alphabetUnknown: true },
    ])
      expect(checkGuestFirstRunInput({ ...input, ...over }, { open }).ok).toBe(
        false,
      );
  });
});

describe("화면의 글", () => {
  const stringsOf = (value: unknown): string[] => {
    if (typeof value === "string") return [value];
    if (typeof value === "function") return [value("15:42")];
    if (value === null || typeof value !== "object") return [];
    return Object.values(value).flatMap(stringsOf);
  };

  it("쓰지 않는 말 · 느낌표 · 물결표 · 이모지 · 엠대시가 없다", () => {
    const all = stringsOf([SETUP_TEXT, SELF_TEXT]);
    expect(all.length).toBeGreaterThan(40);
    for (const text of all) {
      expect(plainWordsHits(text), text).toEqual([]);
      expect(text).not.toMatch(/\u2014|undefined|NaN|\[object/);
    }
  });

  it("안내에 적은 보관 기간은 앱이 실제로 글을 지우는 기간(data.text_retention_months)과 같다", () => {
    const { settings } = JSON.parse(
      readFileSync(join(process.cwd(), "seed/settings.json"), "utf8"),
    ) as { settings: { key: string; value: unknown }[] };
    expect(
      settings.find(({ key }) => key === "data.text_retention_months")?.value,
    ).toBe(NOTICE_RETENTION_MONTHS);
  });
});

describe("요청자의 집에서 보는 안내", () => {
  it("그 집에 없는 '지우기'만 빠지고 나머지는 같다", () => {
    const of = (isHome: boolean) =>
      renderToStaticMarkup(createElement(ConsentNotice, { isHome }));
    for (const { title, lines } of CONSENT_SECTIONS) {
      expect(of(false)).toContain(lines[0]?.text);
      if (title === "지우기") expect(of(true)).not.toContain(lines[0]?.text);
      else expect(of(true)).toContain(lines[0]?.text);
    }
  });
});

describe("처음 그린 화면", () => {
  const html = (
    start: "consent" | "pin" | "recovery-check" | "own-code",
    canRemake = false,
  ) => renderToStaticMarkup(createElement(WelcomeFlow, { start, canRemake }));

  it("안내의 모든 줄과 칸 둘이 보이고, 두 칸에 표시하기 전에는 단추가 눌리지 않는다", () => {
    const shown = html("consent");
    for (const { title, lines } of CONSENT_SECTIONS)
      for (const text of [title, ...lines.map((line) => line.text)])
        expect(shown).toContain(text);
    for (const { label } of CONSENT_CHECKS) expect(shown).toContain(label);
    expect(shown).toContain(CONSENT_TEXT.needBoth);
    expect(shown.match(/type="checkbox"/g)).toHaveLength(2);
    expect(shown).toMatch(
      new RegExp(`<button[^>]*disabled=""[^>]*>${CONSENT_TEXT.start}<`),
    );
  });

  it("자기 코드 칸은 글자가 보이고, 맞히기 어려운 코드를 권하는 말과 쓰는 때를 적는다", () => {
    const shown = html("own-code");
    expect(shown).toContain('type="text"');
    expect(shown).toContain(SETUP_TEXT.codeHint);
    expect(shown).toContain(SETUP_TEXT.codeBody);
    // 새 링크로 다시 들어온 집은 복구 코드를 방금 보지 않았다
    expect(shown).not.toContain(SETUP_TEXT.codeNotRecovery);
  });

  it("복구 코드를 적기 전에 닫은 집에는 다시 만드는 길을 보인다", () => {
    const shown = html("recovery-check", true);
    expect(shown).toContain(SETUP_TEXT.remake);
    expect(shown).toContain(SETUP_TEXT.noted);
  });

  it("PIN 을 만들지 않은 기기에는 다시 만드는 칸 대신 설정에서 만들라고 알린다", () => {
    const shown = html("recovery-check");
    expect(shown).toContain(SETUP_TEXT.checkElsewhere);
    expect(shown).not.toContain(SETUP_TEXT.remake);
    expect(shown).not.toContain("<input");
  });
});
