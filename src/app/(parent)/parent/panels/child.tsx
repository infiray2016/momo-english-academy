// '부모 PIN' 조각(목업 판 3 '아이 정보'의 '부모 PIN' 줄 · 정본 03 PIN 문단, AC-P1). 부르는 이름은 '회화 선생님' 칸에 있어 여기에는 PIN 만 둔다.
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { DOOR_TEXT } from "@/core/parent/text/door";
import type { ParentContext } from "@/server/parent/context";
import { PinChangeForm } from "../settings/pin-change-form";

export async function ChildPanel(_ctx: ParentContext): Promise<ReactNode> {
  return (
    <ParentCard title={DOOR_TEXT.parentPin}>
      <PinChangeForm />
    </ParentCard>
  );
}
