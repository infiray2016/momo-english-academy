"use server";
// 설정 탭의 '읽기 수업' · 알림 기준 서버 액션(13절 C287 · C333 · C343). 몸은 server/parent/settings 다.
// 화면이 그려진 아이(screenChildId)가 지금 보는 아이와 다르면 둘 다 아무것도 바꾸지 않는다(AC-K8).
import type { OtherChildRefusal } from "@/core/profile/current-child";
import { requireAccess } from "@/server/access/guard";
import { readScreenContext } from "@/server/parent/context";
import { requireParent } from "@/server/parent/session";
import {
  type ChangeSettingsOutcome,
  changeAlertLimit,
  changeReadingSettings,
} from "@/server/parent/settings";

/** 읽기 수업의 확인 문제 수와 문제 더 풀기를 바꾼다. 다음에 여는 수업부터다. */
export async function changeParentReading(
  input: unknown,
  screenChildId: unknown,
): Promise<ChangeSettingsOutcome | OtherChildRefusal> {
  await requireAccess();
  await requireParent();
  const screen = await readScreenContext(screenChildId);
  return screen.ok ? changeReadingSettings(screen.ctx, input) : screen;
}

/** 비용이나 호출 수의 알림 기준을 바꾼다. */
export async function changeParentAlertLimit(
  input: unknown,
  screenChildId: unknown,
): Promise<ChangeSettingsOutcome | OtherChildRefusal> {
  await requireAccess();
  await requireParent();
  const screen = await readScreenContext(screenChildId);
  return screen.ok ? changeAlertLimit(screen.ctx, input) : screen;
}
