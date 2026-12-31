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
import {
  FAMILY_LABEL_MAX,
  familyLabelOf,
  isFamilyLabel,
} from "@/core/family/label";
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
  newLinkMessage,
  OWN_CODE_MESSAGE,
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
    label: "구름네",
    address: ADDRESS,
    code,
    expiresAt,
    timeZone: TIME_ZONE,
  }),
  newLink: newLinkMessage({ address: ADDRESS, code }),
  recovery: recoveryMessage({
    address: ADDRESS,
    code,
    expiresAt,
    timeZone: TIME_ZONE,
  }),
  confirm: consentConfirmMessage({ agreedAt: NOW, timeZone: TIME_ZONE }),
};
const CONSENT = [CONSENT_TEXT, CONSENT_SECTIONS, CONSENT_CHECKS];

describe("글 전체", () => {
  it("쓰지 않는 말 · 느낌표 · 물결표 · 이모지 · 엠대시가 없고 빈 글이 없다", () => {
    const all = stringsOf([
      FAMILY_TEXT,
      FAMILY_SELF_TEXT,
      FAMILY_STATE_NAME,
      OWN_CODE_MESSAGE,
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
      lastUsedDay: "2026-12-28",
      inviteExpiresAt: expiresAt,
      timeZone: TIME_ZONE,
    };
    expect(familyInfoText({ ...base, state: "active" })).toBe(
      "아이 1명 · 마지막 12월 28일",
    );
    expect(familyInfoText({ ...base, state: "paused", children: 2 })).toBe(
      "아이 2명 · 마지막 12월 28일",
    );
    expect(
      familyInfoText({ ...base, state: "active", lastUsedDay: null }),
    ).toBe("아이 1명 · 쓴 날 없음");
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

describe("집 이름", () => {
  it("빈칸과 한글의 꼴을 모으고, 비었거나 너무 긴 이름은 받지 않는다", () => {
    expect(familyLabelOf("  구름네   집 ")).toBe("구름네 집");
    expect(familyLabelOf("구름네".normalize("NFD"))).toBe("구름네");
    expect(familyLabelOf("가".repeat(FAMILY_LABEL_MAX))).not.toBeNull();
    for (const typed of [
      "",
      " \n ",
      "가".repeat(FAMILY_LABEL_MAX + 1),
      null,
      3,
    ])
      expect(familyLabelOf(typed)).toBeNull();
  });

  it("지우기 앞의 확인은 같은 이름에만 통한다", () => {
    expect(isFamilyLabel(" 구름네 ", "구름네")).toBe(true);
    for (const typed of ["구름", "구름네집", "", undefined])
      expect(isFamilyLabel(typed, "구름네")).toBe(false);
    expect(isFamilyLabel("", "")).toBe(false);
  });
});

describe("보낼 글", () => {
  it("초대 글은 링크와 기한을 담는다", () => {
    expect(messageTitle("구름네")).toBe("구름네에 보낼 글");
    expect(MESSAGES.invite).toBe(
      [
        "모모 잉글리시 아카데미에 초대해요.",
        `아이가 쓸 기기에서 이 링크를 열어 주세요.\n${ADDRESS}/join#${code}`,
        "'구름네'라는 이름이 보이면 '네'를 눌러 주세요.",
        "1월 12일까지 시작해 주세요. 링크는 다른 집에 알려 주지 마세요.",
      ].join("\n\n"),
    );
    expect(
      inviteMessage({
        label: "우리 동",
        address: ADDRESS,
        code,
        expiresAt,
        timeZone: TIME_ZONE,
      }),
    ).toContain("'우리 동'이라는 이름이 보이면");
  });

  it("코드는 링크의 # 뒤에만 있고 따로 적지 않는다", () => {
    for (const message of [
      MESSAGES.invite,
      MESSAGES.newLink,
      MESSAGES.recovery,
    ]) {
      const [link, ...rest] = message
        .split("\n")
        .filter((l) => l.startsWith("https://"));
      expect(rest).toEqual([]);
      expect(new URL(link ?? "").hash).toBe(`#${code}`);
      expect(message.split(code)).toHaveLength(2);
      expect(message).not.toContain(formatFamilyCode(code));
    }
  });

  it("PIN 을 다시 정하는 글은 부모 화면의 링크와 기한을 담는다", () => {
    expect(MESSAGES.recovery).toContain(`${ADDRESS}/parent#${code}`);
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
      fingerprint: "c18383da3c9cc981",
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

  it("초대한 분에게 늘 보이는 것과 나라 밖으로 나가는 말소리를 적는다(C372)", () => {
    const seen = stringsOf(
      CONSENT_SECTIONS.find((s) => s.title === "볼 수 있는 사람"),
    ).join(" ");
    for (const shown of ["아이 수", "마지막으로 쓴 날", "수업 수", "비용"])
      expect(seen).toContain(shown);
    const [, abroad] = CONSENT_CHECKS;
    for (const text of [abroad.label, abroad.confirmed])
      expect(text).toContain("글과 말소리를 나라 밖의 회사");
  });

  it("받는 회사를 모두 적고, 아직 없는 기능(사본을 지우는 기한)을 약속하지 않는다", () => {
    const text = stringsOf(CONSENT).join("\n");
    for (const name of ["Anthropic", "Google", "Apple", "Supabase", "Vercel"])
      expect(text).toContain(name);
    expect(text).toContain("12개월이 지나면 지워요");
    expect(text).not.toMatch(/\d+\s*(개월|주|일) (안|뒤)|GitHub/);
  });
});
