// 형제와 겹치는지 보는 규칙(여러 자녀 spec 설계 5, 13절 C356). 고르는 화면이 이름과 아바타 색으로 아이를 구별하므로 같은 한글 이름과 다른 아이가 쓰는
// 아바타는 받지 않는다. 화면과 저장이 같은 함수로 본다. 순수 모듈이다.
import type { AvatarId } from "@/core/profile/start";

export type Sibling = { name: string; avatar: AvatarId };

/** 눈으로 구별되지 않는 차이(풀어 쓴 한글 · 빈칸 · 대소문자)를 없앤 이름. */
function plainName(name: string): string {
  return name.normalize("NFC").replace(/\s+/g, "").toLowerCase();
}

export function hasSameName(
  name: string,
  siblings: readonly Pick<Sibling, "name">[],
): boolean {
  return siblings.some((s) => plainName(s.name) === plainName(name));
}

export function clashOf(
  child: Sibling,
  siblings: readonly Sibling[],
): "same_name" | "avatar_taken" | undefined {
  if (hasSameName(child.name, siblings)) return "same_name";
  return siblings.some((s) => s.avatar === child.avatar)
    ? "avatar_taken"
    : undefined;
}
