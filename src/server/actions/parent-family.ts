"use server";
// '가족' 탭과 '우리 가족' 칸의 서버 액션(다른 가족 spec 설계 2 · 5 · 6, 13절 C366 ~ C370). 몸은 server/family/{admin,erase} 다.
// 요청자의 집만 쓰는 액션은 셋째 문장이 requireHomeFamily() 다. 다른 집의 부모가 부르면 없는 주소로 답하고 아무것도 바꾸지 않는다.
// 링크 · PIN · 집 이름을 로그에 내지 않는다.
import { cookies, headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { ACCESS_COOKIE_NAME } from "@/core/access-token";
import type { DoorOutcome } from "@/core/parent/door";
import { currentFamily } from "@/server/access/family";
import { requireAccess } from "@/server/access/guard";
import { now } from "@/server/clock";
import { getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { linkAddress } from "@/server/family/address";
import {
  createInvite,
  type FamilyChange,
  type FamilyLink,
  makePinLink,
  renameFamily,
  renewLink,
  requireHomeFamily,
  revokeInvite,
  setFamilyPaused,
} from "@/server/family/admin";
import { type EraseOutcome, eraseFamily } from "@/server/family/erase";
import { forgetPinDevice } from "@/server/family/setup";
import { openWithPin } from "@/server/parent/pin";
import { closeParentSession, requireParent } from "@/server/parent/session";
import { clearChildCookie } from "@/server/profile/child-cookie";

const deps = () => ({ db: getDb(), now: now() });

/** 링크를 만드는 몸을 부른다. 운영 배포가 아니면 지금 연 앱의 주소를 쓴다. 서버 액션 요청에는 늘 Origin 이 있고 Next 가 Host 와 견준다. */
async function withAddress(
  make: (
    deps: Parameters<typeof createInvite>[0],
  ) => ReturnType<typeof createInvite>,
): Promise<FamilyLink> {
  const address = linkAddress((await headers()).get("origin"), process.env);
  if (!address) return { ok: false, reason: "unavailable" };
  return make({ ...deps(), address });
}

/** 다른 집을 초대한다. 링크가 든 보낼 글을 한 번 돌려준다. */
export async function inviteFamily(label: unknown): Promise<FamilyLink> {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return withAddress((d) => createInvite(d, label));
}

/** 들어오는 링크를 새로 만든다. 앞 링크와 코드는 통하지 않는다. */
export async function renewFamilyLink(familyId: unknown): Promise<FamilyLink> {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return withAddress((d) => renewLink(d, familyId));
}

/** 그 집의 PIN 을 다시 정하는 링크를 만든다. */
export async function makeFamilyPinLink(
  familyId: unknown,
): Promise<FamilyLink> {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return withAddress((d) => makePinLink(d, familyId));
}

export async function revokeFamilyInvite(
  familyId: unknown,
): Promise<FamilyChange> {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return revokeInvite(deps(), familyId);
}

export async function pauseFamily(familyId: unknown): Promise<FamilyChange> {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return setFamilyPaused(deps(), familyId, true);
}

export async function resumeFamily(familyId: unknown): Promise<FamilyChange> {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return setFamilyPaused(deps(), familyId, false);
}

export async function saveFamilyLabel(
  familyId: unknown,
  label: unknown,
): Promise<FamilyChange> {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return renameFamily(deps(), familyId, label);
}

/** 요청자가 다른 집의 기록을 모두 지운다. 그 집의 이름을 그대로 넣어야 한다. 되돌릴 수 없다. */
export async function eraseOtherFamily(
  familyId: unknown,
  label: unknown,
): Promise<EraseOutcome> {
  await requireAccess();
  await requireParent();
  await requireHomeFamily();
  return eraseFamily(getDb(), familyId, { by: "home", label });
}

/**
 * 초대받은 집의 부모가 자기 집의 기록을 모두 지운다. PIN 을 다시 확인하고, 틀리면 PIN 화면과 같은 셈에 든다. screenFamilyId 는 화면이 그려진 집이다. 그사이 이
 * 기기가 다른 집으로 들어왔으면 지우지 않는다. 지우면 이 기기의 쿠키도 지운다. 되돌릴 수 없다.
 */
export async function eraseOwnFamily(
  pin: unknown,
  screenFamilyId: unknown,
): Promise<DoorOutcome> {
  await requireAccess();
  await requireParent();
  try {
    const family = await currentFamily();
    if (family.isHome || family.id !== screenFamilyId)
      return { ok: false, reason: "unavailable" };
    const opened = await openWithPin(pin, { now: now() });
    if (!opened.ok) return opened;
    const erased = await eraseFamily(getDb(), family.id, { by: "parent" });
    if (!erased.ok) return { ok: false, reason: "unavailable" };
  } catch (error) {
    // 그사이 쿠키가 무효가 된 401 신호는 실패가 아니다
    unstable_rethrow(error);
    console.error(`우리 가족 지우기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
  await closeParentSession();
  await clearChildCookie();
  await forgetPinDevice();
  (await cookies()).delete({ name: ACCESS_COOKIE_NAME, path: "/" });
  return { ok: true };
}
