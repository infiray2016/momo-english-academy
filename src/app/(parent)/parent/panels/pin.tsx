// '부모 PIN' 조각(정본 03 PIN 문단, AC-P1 · AC-K11). PIN 은 집에 하나라 보는 아이와 관계없다. '아이 정보' 칸 바로 아래에 둔다(C360).
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { DOOR_TEXT } from "@/core/parent/text/door";
import type { ParentContext } from "@/server/parent/context";
import { PinChangeForm } from "../settings/pin-change-form";

export async function PinPanel(_ctx: ParentContext): Promise<ReactNode> {
  return (
    <ParentCard title={DOOR_TEXT.parentPin}>
      <PinChangeForm />
    </ParentCard>
  );
}
