"use server";
// 부모 화면 '단계 변경' 서버 액션(부모 화면 1차 묶음 라 — 정본 03 '영역별 단계 바꾸기' 행, AC-12b · AC-12f). 몸은 server/parent/level 이다.
import { requireAccess } from "@/server/access/guard";
import { readParentContext } from "@/server/parent/context";
import { changeLevel, type LevelChangeOutcome } from "@/server/parent/level";
import { requireParent } from "@/server/parent/session";

/** 영역 하나의 단계를 바꾼다. 어느 아이인지는 서버의 문맥이 정한다. */
export async function changeParentLevel(
  input: unknown,
): Promise<LevelChangeOutcome> {
  await requireAccess();
  await requireParent();
  const ctx = await readParentContext();
  if (!ctx) return { ok: false, reason: "unavailable" };
  return changeLevel(ctx, input);
}
