"use server";
// 부모 화면 '대화 기록' · '회화 선생님' 서버 액션(부모 화면 1차 묶음 마 — 정본 03, AC-16c · AC-28q · AC-P7). 몸은 server/parent/{talk-log,teacher} 다.
// 어느 아이인지는 서버의 문맥이 정하고, 다른 아이의 대화 id 는 몸이 거부한다.
import { requireAccess } from "@/server/access/guard";
import { readParentContext } from "@/server/parent/context";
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
): Promise<TalkEraseOutcome> {
  await requireAccess();
  await requireParent();
  const ctx = await readParentContext();
  if (!ctx) return { ok: false, reason: "unavailable" };
  return eraseTalk(ctx, input);
}

/** 회화 선생님을 바꾼다. 다음에 여는 회화부터다. */
export async function changeParentTeacher(
  input: unknown,
): Promise<ParentTeacherOutcome> {
  await requireAccess();
  await requireParent();
  const ctx = await readParentContext();
  if (!ctx) return { ok: false, reason: "unavailable" };
  return changeTeacher(ctx, input);
}

/** 선생님이 부르는 이름을 고치거나 비운다. */
export async function saveParentCallName(
  input: unknown,
): Promise<CallNameOutcome> {
  await requireAccess();
  await requireParent();
  const ctx = await readParentContext();
  if (!ctx) return { ok: false, reason: "unavailable" };
  return saveCallName(ctx, input);
}
