"use server";
// 아이 더하기 서버 액션(여러 자녀 spec 설계 5, 13절 C356). 첫 문장은 requireAccess(), 둘째 문장은 requireParent() 다(tests/unit/access-gate.test.ts).
import { requireAccess } from "@/server/access/guard";
import { type AddChildOutcome, addChild } from "@/server/parent/children";
import { requireParent } from "@/server/parent/session";

/** childId 는 화면이 처음 열릴 때 만든 값이다. 같은 값으로 다시 불러도 아이는 한 명이다. */
export async function addChildToHousehold(
  childId: unknown,
  input: unknown,
): Promise<AddChildOutcome> {
  await requireAccess();
  await requireParent();
  return addChild(childId, input);
}
