"use server";
// 부모 화면 문 서버 액션(정본 03 PIN 문단, 부모 화면 1차 spec 설계 1). 문을 여닫는 셋에는 둘째 문장 requireParent() 를 두지 않는다
// (tests/unit/access-gate.test.ts 의 허용 목록). PIN 바꾸기와 그 밖의 부모 액션은 requireAccess() 다음에 requireParent() 를 부른다.
// PIN 과 복구 코드를 로그에 내지 않는다. DB 오류 글에는 해시가 실릴 수 있어 이름과 코드만 남긴다.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { DoorOutcome } from "@/core/parent/door";
import { requireAccess } from "@/server/access/guard";
import { now } from "@/server/clock";
import { dbErrorTag } from "@/server/db/safe-error";
import { changePin, openWithPin, resetPinWithCode } from "@/server/parent/pin";
import {
  PARENT_COOKIE_NAME,
  PARENT_PATH,
  parentCookieOptions,
  requireParent,
} from "@/server/parent/session";

const HOME_PATH = "/";
const HTTP_ORIGIN = "http://";

/** http 로 연 때(로컬 · 시험)만 Secure 를 끈다. 서버 액션 요청에는 늘 Origin 이 있다. */
async function isSecureRequest(): Promise<boolean> {
  return !(await headers()).get("origin")?.startsWith(HTTP_ORIGIN);
}

async function giveParentCookie(token: string): Promise<void> {
  (await cookies()).set(
    PARENT_COOKIE_NAME,
    token,
    parentCookieOptions({ secure: await isSecureRequest() }),
  );
}

/** PIN 이 맞으면 부모 세션 쿠키를 준다. */
export async function openParentDoor(pin: unknown): Promise<DoorOutcome> {
  await requireAccess();
  try {
    const result = await openWithPin(pin, { now: now() });
    if (!result.ok) return result;
    await giveParentCookie(result.token);
    return { ok: true };
  } catch (error) {
    console.error(`부모 화면 열기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

/** 복구 코드가 맞으면 PIN 을 바꾼다. 새 PIN 으로 여는 것은 따로 한다. */
export async function resetParentPin(input: {
  code: unknown;
  newPin: unknown;
}): Promise<DoorOutcome> {
  await requireAccess();
  try {
    return await resetPinWithCode(
      { code: input?.code, newPin: input?.newPin },
      { now: now() },
    );
  } catch (error) {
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
    console.error(`부모 PIN 바꾸기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

/** '아이 화면으로': 부모 세션 쿠키를 지우고 홈으로 간다. */
export async function closeParentDoor(): Promise<void> {
  await requireAccess();
  (await cookies()).delete({ name: PARENT_COOKIE_NAME, path: PARENT_PATH });
  redirect(HOME_PATH);
}
