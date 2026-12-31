// 가족 화면의 글 · 안내와 동의의 글 · 보낼 글의 틀(다른 가족 spec 설계 2 · 5 · 8, 13절 C366).
// 별명은 그림에 있는 지어낸 것이고, 코드는 실행 때 만든다.
import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  FAMILY_CODE_RANDOM_BYTES,
  formatFamilyCode,
  makeFamilyCode,
} from "@/core/family/code";
import {
  CONSENT_CHECKS,
  CONSENT_SECTIONS,
  CONSENT_TEXT,
  CONSENT_VERSION,
  consentConfirmMessage,
  needsConsent,
} from "@/core/family/consent";
import { inviteExpiryOf } from "@/core/family/state";
import {
  FAMILY_SELF_TEXT,
  FAMILY_STATE_NAME,
  FAMILY_TEXT,
  familyInfoText,
  inviteMessage,
  inviteUntilText,
  messageTitle,
  monthDayText,
  newCodeMessage,
  PAUSED_TEXT,
  recoveryMessage,
} from "@/core/family/text";
import { plainWordsHits } from "@/core/parent/plain-words";
import { DOOR_TEXT, TAB_TEXT } from "@/core/parent/text/door";

const TIME_ZONE = "Asia/Seoul";
const NOW = new Date("2026-12-29T02:00:00Z");
const ADDRESS = "https://app.example";
const code = makeFamilyCode(
  new Uint8Array(randomBytes(FAMILY_CODE_RANDOM_BYTES)),
);
const expiresAt = inviteExpiryOf(NOW, 14, TIME_ZONE);

/** 객체 안의 글 모두. */
function stringsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value === null || typeof value !== "object") return [];
  return Object.values(value).flatMap(stringsOf);
}

const MESSAGES = {
  invite: inviteMessage({
    address: ADDRESS,
    code,
    expiresAt,
    timeZone: TIME_ZONE,
  }),
  newCode: newCodeMessage({ address: ADDRESS, code }),
  recovery: recoveryMessage({ code, expiresAt, timeZone: TIME_ZONE }),
  confirm: consentConfirmMessage({ agreedAt: NOW, timeZone: TIME_ZONE }),
};
const CONSENT = [CONSENT_TEXT, CONSENT_SECTIONS, CONSENT_CHECKS];

describe("글 전체", () => {
  it("쓰지 않는 말 · 느낌표 · 물결표 · 이모지 · 엠대시가 없고 빈 글이 없다", () => {
    const all = stringsOf([
      FAMILY_TEXT,
      FAMILY_SELF_TEXT,
      FAMILY_STATE_NAME,
      PAUSED_TEXT,
      CONSENT,
      MESSAGES,
    ]);
    expect(all.length).toBeGreaterThan(50);
    for (const text of all) {
      expect(plainWordsHits(text), text).toEqual([]);
      expect(text).not.toMatch(/\u2014|undefined|null|NaN|\[object/);
      expect(text.trim(), JSON.stringify(text)).toBe(text);
      expect(text).not.toBe("");
    }
  });
});

describe("가족 탭의 글", () => {
  it("상태의 이름은 그림과 같고 기한이 지난 초대를 가른다", () => {
    expect(FAMILY_STATE_NAME).toEqual({
      active: "쓰는 중",
      invited: "초대함",
      invite_expired: "기한 지남",
      paused: "멈춤",
    });
  });

  it("집마다의 한 줄: 쓰는 집은 아이 수와 마지막 쓴 날, 시작 전인 집은 기한", () => {
    const base = {
      children: 1,
      lastUsedAt: new Date("2026-12-28T10:00:00Z"),
      inviteExpiresAt: expiresAt,
      timeZone: TIME_ZONE,
    };
    expect(familyInfoText({ ...base, state: "active" })).toBe(
      "아이 1명 · 마지막 12월 28일",
    );
    expect(familyInfoText({ ...base, state: "paused", children: 2 })).toBe(
      "아이 2명 · 마지막 12월 28일",
    );
    expect(familyInfoText({ ...base, state: "active", lastUsedAt: null })).toBe(
      "아이 1명 · 쓴 날 없음",
    );
    expect(familyInfoText({ ...base, state: "invited" })).toBe(
      "1월 12일까지 시작",
    );
    expect(familyInfoText({ ...base, state: "invite_expired" })).toBe(
      "1월 12일까지였음",
    );
  });

  it("날짜는 그 시간대의 날짜이고, 초대 기한은 쓸 수 있는 마지막 날이다", () => {
    expect(monthDayText(new Date("2026-12-28T15:00:00Z"), TIME_ZONE)).toBe(
      "12월 29일",
    );
    expect(inviteUntilText(expiresAt, TIME_ZONE)).toBe("1월 12일까지");
  });
});

describe("보낼 글", () => {
  it("초대 글은 그림의 차례대로 주소 · 끊어 쓴 코드 · 기한을 담는다", () => {
    expect(messageTitle("구름네")).toBe("구름네에 보낼 글");
    expect(MESSAGES.invite).toBe(
      [
        "모모 잉글리시 아카데미에 초대해요.",
        `1. 아이가 쓸 아이패드의 Safari 에서 이 주소를 열어 주세요.\n${ADDRESS}`,
        `2. 가족 코드를 넣어 주세요.\n${formatFamilyCode(code)}`,
        "1월 12일까지 시작해 주세요. 코드는 다른 집에 알려 주지 마세요.",
      ].join("\n\n"),
    );
  });

  it("주소에는 코드가 들지 않는다", () => {
    for (const message of [MESSAGES.invite, MESSAGES.newCode]) {
      const line = message.split("\n").find((l) => l.startsWith("https://"));
      expect(line).toBe(ADDRESS);
    }
  });

  it("복구 글은 PIN 화면의 이름을 그대로 쓰고 코드와 기한을 담는다", () => {
    expect(MESSAGES.recovery).toContain(formatFamilyCode(code));
    expect(MESSAGES.recovery).toContain(`'${DOOR_TEXT.forgot}'`);
    expect(MESSAGES.recovery).toContain(DOOR_TEXT.recoveryCode);
    expect(MESSAGES.recovery).toContain("1월 13일 00:00까지");
    expect(MESSAGES.recovery).toContain("한 번만");
  });

  it("확인 문자는 동의한 날과 동의한 것 둘을 적고 아이와 부모의 이름을 적지 않는다", () => {
    expect(MESSAGES.confirm).toContain("12월 29일");
    expect(CONSENT_CHECKS).toHaveLength(2);
    for (const { confirmed } of CONSENT_CHECKS)
      expect(MESSAGES.confirm).toContain(confirmed);
  });
});

describe("안내와 동의", () => {
  it("동의한 판이 없거나 지금 판보다 앞이면 다시 동의를 받는다", () => {
    expect(needsConsent(null)).toBe(true);
    expect(needsConsent(CONSENT_VERSION - 1)).toBe(true);
    expect(needsConsent(CONSENT_VERSION)).toBe(false);
  });

  it("안내의 글이 바뀌면 판 번호도 올린다", () => {
    // 이 시험이 실패하면 CONSENT_VERSION 을 1 올리고 아래에 새 판의 값을 적는다
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([CONSENT_SECTIONS, CONSENT_CHECKS]))
      .digest("hex")
      .slice(0, 16);
    expect({ version: CONSENT_VERSION, fingerprint }).toEqual({
      version: 1,
      fingerprint: "c35ca23acf20483b",
    });
  });

  it("칸 일곱이 그림의 차례대로 있고, 부모 화면의 설정에서 지운다고 적는다", () => {
    expect(CONSENT_SECTIONS.map((s) => s.title)).toEqual([
      "선생님",
      "남기는 것",
      "밖으로 보내는 것",
      "볼 수 있는 사람",
      "두는 곳",
      "남기는 기간",
      "지우기",
    ]);
    expect(stringsOf(CONSENT_SECTIONS.at(-1)).join(" ")).toContain(
      `${DOOR_TEXT.screen}의 ${TAB_TEXT.tabs.settings}`,
    );
  });

  it("받는 회사를 모두 적고, 아직 없는 기능(12개월 뒤 지우기 · 사본의 기한)을 약속하지 않는다", () => {
    const text = stringsOf(CONSENT).join("\n");
    for (const name of ["Anthropic", "Google", "Supabase", "Vercel"])
      expect(text).toContain(name);
    expect(text).not.toMatch(/12개월|\d+\s*(개월|주|일) (안|뒤)|GitHub/);
  });
});
