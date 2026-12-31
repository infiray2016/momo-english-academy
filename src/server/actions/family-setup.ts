"use server";
// 초대받은 집이 처음 시작할 때의 서버 액션(다른 가족 spec 설계 2 · 8, 13절 C366 ~ C371). 모든 함수의 첫 문장은 requireAccess() 다.
// 부모 화면을 열기 전이라 requireParent() 를 부르지 않는다. 대신 아직 하지 않은 일만 받는다: 이미 정한 PIN 과 코드는 여기서 바꿀 수 없고,
// 아이가 있는 집의 동의는 부모 화면에서만 받는다(actions/parent-family-self.ts).
import { requireAccess } from "@/server/access/guard";
import { type OwnCodeOutcome, setOwnCode } from "@/server/access/own-code";
import {
  agreeToNotice,
  type ConsentOutcome,
  createFirstPin,
  type FirstPinOutcome,
  forgetPinDevice,
  isPinDevice,
  remakeRecoveryCode,
} from "@/server/family/setup";
import type { RecoveryCodeResult } from "@/server/parent/pin";
import { hasHouseholdProfile } from "@/server/profile";

/** 처음 시작하며 안내에 동의한다. */
export async function agreeAtSetup(input: unknown): Promise<ConsentOutcome> {
  await requireAccess();
  if (await hasHouseholdProfile()) return { ok: false, reason: "stale" };
  return agreeToNotice(input);
}

/** PIN 을 처음 만든다. 답에 보관용 복구 코드가 한 번 담긴다. */
export async function makeFirstPin(pin: unknown): Promise<FirstPinOutcome> {
  await requireAccess();
  return createFirstPin(pin);
}

/** closed PIN 을 만든 기기가 아니거나 처음 시작을 마쳤다. PIN 을 확인하지 않고 거절하므로 틀린 횟수도 세지 않는다. */
export type RemakeOutcome =
  | RecoveryCodeResult
  | { ok: false; reason: "closed" };

/** 복구 코드를 적지 못한 집이 PIN 을 넣고 새로 만든다. PIN 을 만든 그 기기에서, 자기 코드를 정하기 전에만 된다. */
export async function remakeRecoveryAtSetup(
  pin: unknown,
): Promise<RemakeOutcome> {
  const family = await requireAccess();
  if ((await hasHouseholdProfile()) || !(await isPinDevice(family)))
    return { ok: false, reason: "closed" };
  return remakeRecoveryCode(pin);
}

/** 자기 코드를 처음 정하거나, 요청자가 새 링크를 만들어 준 뒤 다시 정한다. */
export async function chooseFirstCode(typed: unknown): Promise<OwnCodeOutcome> {
  await requireAccess();
  const outcome = await setOwnCode(typed, { isFirst: true });
  if (outcome.ok) await forgetPinDevice();
  return outcome;
}
