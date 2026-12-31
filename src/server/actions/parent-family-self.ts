"use server";
// 부모 화면의 '우리 가족' 칸과 안내의 서버 액션(다른 가족 spec 설계 2 · 5 · 8, 13절 C367 ~ C371). 첫 문장은 requireAccess(), 둘째 문장은
// requireParent() 다(tests/unit/access-gate.test.ts). screenFamilyId 는 화면이 그려진 집이다. 그사이 이 기기가 다른 집으로 들어왔으면 바꾸지 않는다.
import { requireAccess } from "@/server/access/guard";
import { type OwnCodeOutcome, setOwnCode } from "@/server/access/own-code";
import {
  agreeToNotice,
  type ConsentOutcome,
  remakeRecoveryCode,
} from "@/server/family/setup";
import type { RecoveryCodeResult } from "@/server/parent/pin";
import { requireParent } from "@/server/parent/session";

/** 바뀐 안내에 다시 동의한다. 다른 집의 화면이면 stale 로 답해 지금 집의 안내를 다시 열게 한다. */
export async function agreeAsParent(
  input: unknown,
  screenFamilyId: unknown,
): Promise<ConsentOutcome> {
  const { id } = await requireAccess();
  await requireParent();
  if (id !== screenFamilyId) return { ok: false, reason: "stale" };
  return agreeToNotice(input);
}

/** 자기 코드를 바꾼다. 누른 기기는 남고 다른 기기는 모두 나간다. */
export async function changeOwnCode(
  typed: unknown,
  screenFamilyId: unknown,
): Promise<OwnCodeOutcome> {
  const { id } = await requireAccess();
  await requireParent();
  if (id !== screenFamilyId) return { ok: false, reason: "unavailable" };
  return setOwnCode(typed);
}

/** 보관용 복구 코드를 새로 만든다. 부모 화면이 열려 있어도 PIN 을 다시 확인한다. */
export async function renewRecoveryAsParent(
  pin: unknown,
  screenFamilyId: unknown,
): Promise<RecoveryCodeResult> {
  const { id } = await requireAccess();
  await requireParent();
  if (id !== screenFamilyId) return { ok: false, reason: "unavailable" };
  return remakeRecoveryCode(pin);
}
