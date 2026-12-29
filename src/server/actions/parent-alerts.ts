"use server";
// 부모 화면 '알림 내역' 서버 액션(부모 화면 1차 묶음 사 — 정본 03 '알림 목록' 행, AC-8e). 몸은 server/parent/alerts 다. 다른 아이의 알림 id 는 몸이 거부한다.
import type { OtherChildRefusal } from "@/core/profile/current-child";
import { requireAccess } from "@/server/access/guard";
import {
  type AcknowledgeOutcome,
  acknowledgeAlert,
} from "@/server/parent/alerts";
import { readScreenContext } from "@/server/parent/context";
import { requireParent } from "@/server/parent/session";

/** 알림 하나를 확인한다. 화면이 그려진 아이(screenChildId)가 지금 보는 아이와 다르면 바꾸지 않는다(AC-K8). */
export async function acknowledgeParentAlert(
  input: unknown,
  screenChildId: unknown,
): Promise<AcknowledgeOutcome | OtherChildRefusal> {
  await requireAccess();
  await requireParent();
  const screen = await readScreenContext(screenChildId);
  return screen.ok ? acknowledgeAlert(screen.ctx, input) : screen;
}
