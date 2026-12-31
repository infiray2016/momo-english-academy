// 가족의 상태 · 코드 세대 · 복구 코드 기한의 순수 판정(다른 가족 spec 설계 2 · 3 · 10, 13절 C366).
import { describe, expect, it } from "vitest";
import { FIRST_CODE_GENERATION } from "@/core/family/home";
import {
  type FamilyRow,
  familyStateOf,
  inviteExpiryOf,
  isCurrentGeneration,
  isRecoveryOpen,
  recoveryExpiryOf,
} from "@/core/family/state";

const NOW = new Date("2026-12-29T02:00:00Z");
const TIME_ZONE = "Asia/Seoul";
const later = new Date(NOW.getTime() + 1);
const earlier = new Date(NOW.getTime() - 1);

const row = (over: Partial<FamilyRow>): FamilyRow => ({
  status: "active",
  inviteExpiresAt: null,
  ...over,
});

describe("가족의 상태", () => {
  it("쓰는 중과 멈춤은 초대 기한과 관계없다", () => {
    for (const inviteExpiresAt of [null, earlier, later]) {
      expect(familyStateOf(row({ inviteExpiresAt }), NOW)).toBe("active");
      expect(
        familyStateOf(row({ status: "paused", inviteExpiresAt }), NOW),
      ).toBe("paused");
    }
  });

  it("초대함은 기한 앞까지이고, 기한이 된 순간부터 기한 지남이다", () => {
    const invited = (inviteExpiresAt: Date | null) =>
      familyStateOf(row({ status: "invited", inviteExpiresAt }), NOW);
    expect(invited(later)).toBe("invited");
    expect(invited(NOW)).toBe("invite_expired");
    expect(invited(earlier)).toBe("invite_expired");
  });

  it("기한이 적히지 않은 초대는 열지 않는다", () => {
    expect(familyStateOf(row({ status: "invited" }), NOW)).toBe(
      "invite_expired",
    );
  });
});

describe("초대 기한", () => {
  it("만든 날에 날 수를 더한 날의 끝까지다(그 시간대)", () => {
    // 한국 12월 29일 11시 + 14일 → 1월 12일이 끝나는 순간
    expect(inviteExpiryOf(NOW, 14, TIME_ZONE)).toEqual(
      new Date("2027-01-12T15:00:00Z"),
    );
    // 한국 날짜로는 30일 0시 30분이다
    expect(
      inviteExpiryOf(new Date("2026-12-29T15:30:00Z"), 14, TIME_ZONE),
    ).toEqual(new Date("2027-01-13T15:00:00Z"));
    expect(inviteExpiryOf(NOW, 1, "America/New_York")).toEqual(
      new Date("2026-12-30T05:00:00Z"),
    );
  });
});

describe("코드 세대", () => {
  it("쿠키의 세대가 지금 세대와 같을 때만 맞다", () => {
    const next = FIRST_CODE_GENERATION + 1;
    const pass = (generation: number) => ({ generation });
    const family = (codeGeneration: number) => ({ codeGeneration });
    expect(isCurrentGeneration(pass(next), family(next))).toBe(true);
    expect(isCurrentGeneration(pass(next), family(next + 1))).toBe(false);
    expect(isCurrentGeneration(pass(next + 1), family(next))).toBe(false);
  });
});

describe("복구 코드의 기한", () => {
  it("만든 때부터 정한 시간 동안이고, 기한이 된 순간부터 쓸 수 없다", () => {
    const recoveryExpiresAt = recoveryExpiryOf(NOW, 24);
    expect(recoveryExpiresAt).toEqual(new Date("2026-12-30T02:00:00Z"));
    const recovery = { recoveryLookup: "x", recoveryExpiresAt };
    expect(isRecoveryOpen(recovery, NOW)).toBe(true);
    expect(
      isRecoveryOpen(recovery, new Date(recoveryExpiresAt.getTime() - 1)),
    ).toBe(true);
    expect(isRecoveryOpen(recovery, recoveryExpiresAt)).toBe(false);
  });

  it("찾기값이나 기한이 비면(쓴 뒤 · 만들지 않음) 쓸 수 없다", () => {
    for (const recovery of [
      { recoveryLookup: null, recoveryExpiresAt: later },
      { recoveryLookup: "", recoveryExpiresAt: later },
      { recoveryLookup: "x", recoveryExpiresAt: null },
      { recoveryLookup: null, recoveryExpiresAt: null },
    ]) {
      expect(isRecoveryOpen(recovery, NOW)).toBe(false);
    }
  });
});
