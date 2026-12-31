import "server-only";
// 한 집의 기록을 모두 지운다(다른 가족 spec 설계 6 '지우기' · FR-9, 13절 C366). 요청자의 '가족' 탭과 초대받은 집의 '우리 가족' 칸이 함께 쓴다.
// 되돌릴 수 없으므로 어느 집인지는 가족 줄을 잠근 뒤 여기서 다시 본다. 요청자의 집은 어느 길로도 지우지 않는다. 한 거래라 하나라도 실패하면 모두
// 그대로다. 별명과 이름을 로그에 내지 않는다.
import { eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { isFamilyLabel } from "@/core/family/label";
import { profiles, sessions } from "@/db/schema/learning";
import {
  aiCalls,
  families,
  familyConsents,
  parentAlerts,
  parentAuth,
} from "@/db/schema/operations";
import { ttsCalls } from "@/db/schema/tts";
import type { Db, Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";

export type EraseOutcome =
  | { ok: true }
  | {
      ok: false;
      /** not_found 그런 집이 없음 · home 요청자의 집 · mismatch 넣은 이름이 그 집의 이름과 다름. */
      reason: "not_found" | "home" | "mismatch" | "unavailable";
    };

/** 누가 지우는가. 요청자는 그 집의 이름을 그대로 넣어야 하고, 그 집의 부모는 부르는 쪽이 PIN 을 다시 확인한 뒤다. */
export type EraseConfirm = { by: "home"; label: unknown } | { by: "parent" };

export async function eraseFamily(
  db: Db,
  familyId: unknown,
  confirm: EraseConfirm,
): Promise<EraseOutcome> {
  const id = z.uuid().safeParse(familyId).data;
  if (!id) return { ok: false, reason: "not_found" };
  try {
    return await db.transaction(async (tx) => {
      // 줄을 잠그면 끝날 때까지 이 집의 아이 · PIN · 알림 · 비용 줄이 새로 생기지 못한다(외래 키가 기다린다)
      const [family] = await tx
        .select({ label: families.label, isHome: families.isHome })
        .from(families)
        .where(eq(families.id, id))
        .for("update");
      if (!family) return { ok: false, reason: "not_found" } as const;
      if (family.isHome || id === HOME_FAMILY_ID)
        return { ok: false, reason: "home" } as const;
      if (confirm.by === "home" && !isFamilyLabel(confirm.label, family.label))
        return { ok: false, reason: "mismatch" } as const;
      await eraseRows(tx, id);
      return { ok: true } as const;
    });
  } catch (error) {
    console.error(`가족 지우기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * 아이를 지우면 딸린 기록(수업 · 답 · 대화 · 진도 · 별 · 아이별 설정과 그 바뀐 기록 · 신고)이 외래 키로 함께 지워진다. 비용 두 표는 줄을 남기고 누구의
 * 것인지만 비운다. 글이 없는 표라 합만 남는다.
 */
async function eraseRows(tx: Tx, familyId: string): Promise<void> {
  const children = await tx
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.familyId, familyId))
    .for("update");
  const childIds = children.map((child) => child.id);
  const lessons = tx
    .select({ id: sessions.id })
    .from(sessions)
    .where(inArray(sessions.profileId, childIds));
  for (const table of [aiCalls, ttsCalls])
    await tx
      .update(table)
      .set({ familyId: null, profileId: null, sessionId: null })
      .where(
        or(
          eq(table.familyId, familyId),
          inArray(table.profileId, childIds),
          inArray(table.sessionId, lessons),
        ),
      );
  if (childIds.length > 0)
    await tx.delete(profiles).where(inArray(profiles.id, childIds));
  await tx.delete(parentAuth).where(eq(parentAuth.familyId, familyId));
  await tx.delete(parentAlerts).where(eq(parentAlerts.familyId, familyId));
  await tx.delete(familyConsents).where(eq(familyConsents.familyId, familyId));
  await tx.delete(families).where(eq(families.id, familyId));
}
