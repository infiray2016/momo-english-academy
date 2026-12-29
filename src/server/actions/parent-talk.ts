"use server";
// 부모 화면 '대화 기록' · '회화 선생님' 서버 액션(부모 화면 1차 묶음 마 — 정본 03, AC-16c · AC-28q · AC-P7). 몸은 server/parent/{talk-log,teacher} 다.
// 화면이 그려진 아이(screenChildId)가 지금 보는 아이와 다르면 셋 다 아무것도 바꾸지 않는다(AC-K8). 다른 아이의 대화 id 는 몸이 거부한다.
import type { OtherChildRefusal } from "@/core/profile/current-child";
import { requireAccess } from "@/server/access/guard";
import { readScreenContext } from "@/server/parent/context";
import { requireParent } from "@/server/parent/session";
import { eraseTalk, type TalkEraseOutcome } from "@/server/parent/talk-log";
import {
  type CallNameOutcome,
  changeTeacher,
  type ParentTeacherOutcome,
  saveCallName,
} from "@/server/parent/teacher";

/** 대화 하나를 지운다. 되돌릴 수 없다. */
export async function eraseParentTalk(
  input: unknown,
  screenChildId: unknown,
): Promise<TalkEraseOutcome | OtherChildRefusal> {
  await requireAccess();
  await requireParent();
  const screen = await readScreenContext(screenChildId);
  return screen.ok ? eraseTalk(screen.ctx, input) : screen;
}

/** 회화 선생님을 바꾼다. 다음에 여는 회화부터다. */
export async function changeParentTeacher(
  input: unknown,
  screenChildId: unknown,
): Promise<ParentTeacherOutcome | OtherChildRefusal> {
  await requireAccess();
  await requireParent();
  const screen = await readScreenContext(screenChildId);
  return screen.ok ? changeTeacher(screen.ctx, input) : screen;
}

/** 선생님이 부르는 이름을 고치거나 비운다. */
export async function saveParentCallName(
  input: unknown,
  screenChildId: unknown,
): Promise<CallNameOutcome | OtherChildRefusal> {
  await requireAccess();
  await requireParent();
  const screen = await readScreenContext(screenChildId);
  return screen.ok ? saveCallName(screen.ctx, input) : screen;
}
