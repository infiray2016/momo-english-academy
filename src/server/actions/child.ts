"use server";
// 아이 고르기 서버 액션('누가 공부해요?' 화면, 여러 자녀 spec 설계 2, 13절 C356). 첫 문장은 requireAccess() 다(P3b 훑기 시험).
// 쿠키를 쓰므로 Next 가 쪽을 다시 그린다. 고른 뒤 홈을 문서째 새로 여는 화면에서만 부르고, 수업 화면에서는 부르지 않는다.
import { requireAccess } from "@/server/access/guard";
import { dbErrorTag } from "@/server/db/safe-error";
import { readHouseholdChildren } from "@/server/profile";
import { giveChildCookie } from "@/server/profile/child-cookie";

export type ChooseChildOutcome =
  | { ok: true }
  | { ok: false; reason: "unknown" | "unavailable" };

/** 이 기기의 지금 아이를 고른다. 집의 아이 목록에 없는 id 는 거절한다. */
export async function chooseChild(
  childId: unknown,
): Promise<ChooseChildOutcome> {
  await requireAccess();
  try {
    const child = (await readHouseholdChildren()).find(
      ({ id }) => id === childId,
    );
    if (!child) return { ok: false, reason: "unknown" };
    await giveChildCookie(child.id);
    return { ok: true };
  } catch (error) {
    console.error(`아이 고르기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}
