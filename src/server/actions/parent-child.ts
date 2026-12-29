"use server";
// 부모 화면의 아이 서버 액션(여러 자녀 spec 설계 6 · 8, 13절 C356 — AC-K8 · AC-K9): 볼 아이 바꾸기와 아이 정보 고치기. 이름은 쿠키와 로그에 넣지 않는다.
import { requireAccess } from "@/server/access/guard";
import { type EditChildOutcome, editChild } from "@/server/parent/child-info";
import { giveParentChildCookie, requireParent } from "@/server/parent/session";
import { readHouseholdChildren } from "@/server/profile";

/** 볼 아이를 바꾼다(아이 단추 줄의 form). 이 기기의 지금 아이는 바꾸지 않는다. 집의 아이가 아닌 id 는 적지 않는다. */
export async function viewParentChild(form: FormData): Promise<void> {
  await requireAccess();
  await requireParent();
  const children = await readHouseholdChildren();
  const child = children.find(({ id }) => id === form.get("childId"));
  if (child) await giveParentChildCookie(child.id);
}

/** 한글 이름 · 영어 이름 · 아바타를 고친다. 고칠 아이는 입력이 정하므로 지금 보는 아이와 견주지 않는다. */
export async function editParentChild(
  input: unknown,
): Promise<EditChildOutcome> {
  await requireAccess();
  await requireParent();
  return editChild(input);
}
