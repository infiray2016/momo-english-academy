"use server";
// 부모 화면 '단계 변경' 서버 액션(부모 화면 1차 묶음 라 — 정본 03 '영역별 단계 바꾸기' 행, AC-12b · AC-12f). 몸은 server/parent/level 이다.
import type { OtherChildRefusal } from "@/core/profile/current-child";
import { requireAccess } from "@/server/access/guard";
import { readScreenContext } from "@/server/parent/context";
import { changeLevel, type LevelChangeOutcome } from "@/server/parent/level";
import { requireParent } from "@/server/parent/session";

/** 영역 하나의 단계를 바꾼다. screenChildId 는 화면이 그려진 아이이고, 지금 보는 아이와 다르면 바꾸지 않는다. */
export async function changeParentLevel(
  input: unknown,
  screenChildId: unknown,
): Promise<LevelChangeOutcome | OtherChildRefusal> {
  await requireAccess();
  await requireParent();
  const screen = await readScreenContext(screenChildId);
  return screen.ok ? changeLevel(screen.ctx, input) : screen;
}
