"use server";
// 부모 화면 문 서버 액션(정본 03 PIN 문단, 부모 화면 1차 spec 설계 1). 문을 여닫는 셋에는 둘째 문장 requireParent() 를 두지 않는다
// (tests/unit/access-gate.test.ts 의 허용 목록). PIN 바꾸기와 그 밖의 부모 액션은 requireAccess() 다음에 requireParent() 를 부른다.
// PIN 과 복구 코드를 로그에 내지 않는다. DB 오류 글에는 해시가 실릴 수 있어 이름과 코드만 남긴다.
import { redirect, unstable_rethrow } from "next/navigation";
import type { DoorOutcome } from "@/core/parent/door";
import { requireAccess } from "@/server/access/guard";
import { now } from "@/server/clock";
import { dbErrorTag } from "@/server/db/safe-error";
import {
  changePin,
  openWithPin,
  type RecoveryCodeResult,
  resetPinWithCode,
} from "@/server/parent/pin";
import {
  closeParentSession,
  forgetParentChild,
  giveParentCookie,
  requireParent,
} from "@/server/parent/session";

const HOME_PATH = "/";

/** PIN 이 맞으면 부모 세션 쿠키를 준다. */
export async function openParentDoor(pin: unknown): Promise<DoorOutcome> {
  await requireAccess();
  try {
    const result = await openWithPin(pin, { now: now() });
    if (!result.ok) return result;
    await giveParentCookie(result.token);
    await forgetParentChild();
    return { ok: true };
  } catch (error) {
    // 그사이 코드가 바뀌거나 집이 멈춘 401 · 403 신호는 실패가 아니다
    unstable_rethrow(error);
    console.error(`부모 화면 열기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

/** 복구 코드가 맞으면 PIN 을 바꾸고, 새 보관용 복구 코드를 한 번 돌려준다(C370). 새 PIN 으로 여는 것은 따로 한다. */
export async function resetParentPin(input: {
  code: unknown;
  newPin: unknown;
}): Promise<RecoveryCodeResult> {
  await requireAccess();
  try {
    return await resetPinWithCode(
      { code: input?.code, newPin: input?.newPin },
      { now: now() },
    );
  } catch (error) {
    // 그사이 코드가 바뀌거나 집이 멈춘 401 · 403 신호는 실패가 아니다
    unstable_rethrow(error);
    console.error(`부모 PIN 다시 정하기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

/** 지금 PIN 이 맞으면 새 PIN 으로 바꾼다. 이 기기에는 새 쿠키를 주어 화면이 닫히지 않고, 다른 기기의 부모 화면은 닫힌다. */
export async function changeParentPin(input: {
  pin: unknown;
  newPin: unknown;
}): Promise<DoorOutcome> {
  await requireAccess();
  await requireParent();
  try {
    const result = await changePin(
      { pin: input?.pin, newPin: input?.newPin },
      { now: now() },
    );
    if (!result.ok) return result;
    await giveParentCookie(result.token);
    return { ok: true };
  } catch (error) {
    // 그사이 코드가 바뀌거나 집이 멈춘 401 · 403 신호는 실패가 아니다
    unstable_rethrow(error);
    console.error(`부모 PIN 바꾸기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

/** '아이 화면으로': 부모 세션을 닫고 골라 보던 아이를 잊은 뒤 홈으로 간다. 이 기기의 지금 아이는 그대로다. */
export async function closeParentDoor(): Promise<void> {
  await requireAccess();
  await closeParentSession();
  redirect(HOME_PATH);
}
