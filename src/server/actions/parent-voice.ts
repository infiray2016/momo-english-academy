"use server";
// 설정 탭의 '목소리' 칸 서버 액션(13절 C362). 몸은 server/parent/voice 다.
// 화면이 그려진 아이(screenChildId)가 지금 보는 아이와 다르면 아무것도 바꾸지 않는다(AC-K8).
import type { OtherChildRefusal } from "@/core/profile/current-child";
import { requireAccess } from "@/server/access/guard";
import { readScreenContext } from "@/server/parent/context";
import { requireParent } from "@/server/parent/session";
import type { ChangeSettingsOutcome } from "@/server/parent/settings";
import { changeVoiceSettings } from "@/server/parent/voice";

/** 선생님 목소리와 말 빠르기를 바꾼다. 다음에 여는 수업부터다. */
export async function changeParentVoice(
  input: unknown,
  screenChildId: unknown,
): Promise<ChangeSettingsOutcome | OtherChildRefusal> {
  await requireAccess();
  await requireParent();
  const screen = await readScreenContext(screenChildId);
  return screen.ok ? changeVoiceSettings(screen.ctx, input) : screen;
}
