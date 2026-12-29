"use server";
// 부모 화면 '알림 내역' 서버 액션(부모 화면 1차 묶음 사 — 정본 03 '알림 목록' 행, AC-8e). 몸은 server/parent/alerts 다. 다른 아이의 알림 id 는 몸이 거부한다.
import { requireAccess } from "@/server/access/guard";
import {
  type AcknowledgeOutcome,
  acknowledgeAlert,
} from "@/server/parent/alerts";
import { readParentContext } from "@/server/parent/context";
import { requireParent } from "@/server/parent/session";

/** 알림 하나를 확인한다. */
export async function acknowledgeParentAlert(
  input: unknown,
): Promise<AcknowledgeOutcome> {
  await requireAccess();
  await requireParent();
  const ctx = await readParentContext();
  if (!ctx) return { ok: false, reason: "unavailable" };
  return acknowledgeAlert(ctx, input);
}
