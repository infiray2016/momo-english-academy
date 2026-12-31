// '기록 모두 지우기'(다른 가족 spec 설계 5 · 6 그림 10, 13절 C366). '우리 가족' 칸에 든다. 초대받은 집에만 있고 요청자의 집에는 보이지 않는다.
import type { ReactNode } from "react";
import { HOME_FAMILY_ID } from "@/core/family/home";
import type { ParentContext } from "@/server/parent/context";
import { FamilyEraseForm } from "../family/erase-form";

/** 컴포넌트로 쓰지 않고 바로 부른다(DB 연결이 든 문맥을 속성으로 넘기지 않게 — tabs.tsx). */
export function familyErase({
  familyId,
}: Pick<ParentContext, "familyId">): ReactNode {
  return familyId === HOME_FAMILY_ID ? null : (
    <FamilyEraseForm familyId={familyId} />
  );
}
