// 부모 화면 문의 순수 규칙: PIN 과 복구 코드가 함께 쓰는 실패 셈과 잠금(AC-12a · AC-P1). 숫자는 TEST_SETTINGS 에서 읽는다.
import { describe, expect, it } from "vitest";
import {
  activeLockOf,
  CLEAR_LOCK,
  clockLabel,
  doorFailureOf,
  lockAfterFailure,
  type PinLock,
  recoveryBlockedOf,
} from "@/core/parent/door";
import { doorMessage } from "@/core/parent/text/door";
import { TEST_SETTINGS } from "../fixtures/settings";

const RULES = {
  maxAttempts: TEST_SETTINGS["parent.pin_max_attempts"].value,
  lockMinutes: TEST_SETTINGS["parent.lock_minutes"].value,
};
const MS_PER_MINUTE = 60_000;
const BASE = new Date("2026-12-23T06:27:00Z");
const at = (minutes: number) =>
  new Date(BASE.getTime() + minutes * MS_PER_MINUTE);

/** 같은 시각에 이어서 n 번 틀린 뒤의 셈. */
function failTimes(n: number, from: PinLock = CLEAR_LOCK, now = BASE) {
  let result: ReturnType<typeof lockAfterFailure> = {
    lock: from,
    remaining: RULES.maxAttempts,
  };
  for (let i = 0; i < n; i += 1)
    result = lockAfterFailure(result.lock, now, RULES);
  return result;
}

describe("PIN 실패 셈과 잠금", () => {
  it("AC-12a 허용 횟수에 닿기 전에는 잠기지 않고 남은 횟수가 줄며, 닿으면 설정한 시간 동안 잠긴다", () => {
    const before = failTimes(RULES.maxAttempts - 1);
    expect(before.remaining).toBe(1);
    expect(before.lock).toEqual({
      failedCount: RULES.maxAttempts - 1,
      lockedUntil: null,
    });
    const { lock, remaining } = failTimes(RULES.maxAttempts);
    expect(remaining).toBe(0);
    expect(lock).toEqual({
      failedCount: 0,
      lockedUntil: at(RULES.lockMinutes),
    });
    expect(activeLockOf(lock, at(RULES.lockMinutes - 1))).toEqual(
      at(RULES.lockMinutes),
    );
    expect(activeLockOf(lock, at(RULES.lockMinutes))).toBeNull();
  });

  it("AC-12a 잠금이 풀린 뒤의 첫 실패는 1부터 센다", () => {
    const stale: PinLock = {
      failedCount: RULES.maxAttempts - 1,
      lockedUntil: at(0),
    };
    expect(lockAfterFailure(stale, at(1), RULES)).toEqual({
      lock: { failedCount: 1, lockedUntil: null },
      remaining: RULES.maxAttempts - 1,
    });
  });

  it("잠긴 동안 틀린 복구 코드(AC-P1): 풀리는 시각을 그대로 두고 세며, 허용 횟수에 닿으면 그때부터 다시 잠긴다", () => {
    const { lock } = failTimes(RULES.maxAttempts);
    const once = lockAfterFailure(lock, at(1), RULES);
    expect(once.lock).toEqual({
      failedCount: 1,
      lockedUntil: at(RULES.lockMinutes),
    });
    expect(failTimes(RULES.maxAttempts, lock, at(1)).lock.lockedUntil).toEqual(
      at(1 + RULES.lockMinutes),
    );
  });

  it("잠긴 동안 틀린 복구 코드의 답(AC-P1): 새로 잠긴 때만 '잠김'이고, 그 밖에는 불일치와 남은 횟수를 알린다", () => {
    const answer = {
      lockMinutes: RULES.lockMinutes,
      timeZone: TEST_SETTINGS["app.timezone"].value,
    };
    const { lock } = failTimes(RULES.maxAttempts);
    const once = doorFailureOf(lockAfterFailure(lock, at(1), RULES), answer);
    expect(once).toEqual({
      reason: "wrong",
      remaining: RULES.maxAttempts - 1,
      lockMinutes: RULES.lockMinutes,
    });
    expect(doorMessage(once, "복구 코드")).toBe(
      `복구 코드 불일치 · ${RULES.maxAttempts - 1}번 더 틀리면 ${RULES.lockMinutes}분 잠김`,
    );
    expect(
      doorFailureOf(failTimes(RULES.maxAttempts, lock, at(1)), answer),
    ).toEqual({
      reason: "locked",
      until: clockLabel(at(1 + RULES.lockMinutes), answer.timeZone),
    });
  });

  it("잠긴 동안 복구 코드는 허용 횟수까지만 받는다(AC-P1): 셈이 한도에 묶이고 풀리는 시각까지 막힌다", () => {
    const { lock } = failTimes(RULES.maxAttempts);
    expect(recoveryBlockedOf(lock, at(1), RULES)).toBeNull();
    const before = failTimes(RULES.maxAttempts - 1, lock, at(1));
    expect(before.remaining).toBe(1);
    expect(recoveryBlockedOf(before.lock, at(1), RULES)).toBeNull();

    const used = lockAfterFailure(before.lock, at(1), RULES);
    const until = at(1 + RULES.lockMinutes);
    expect(used).toEqual({
      lock: { failedCount: RULES.maxAttempts, lockedUntil: until },
      remaining: 0,
    });
    expect(recoveryBlockedOf(used.lock, at(1), RULES)).toEqual(until);
    expect(recoveryBlockedOf(used.lock, at(RULES.lockMinutes), RULES)).toEqual(
      until,
    );
    expect(recoveryBlockedOf(used.lock, until, RULES)).toBeNull();
    expect(lockAfterFailure(used.lock, until, RULES)).toEqual({
      lock: { failedCount: 1, lockedUntil: null },
      remaining: RULES.maxAttempts - 1,
    });
  });

  it("풀리는 시각은 앱 시간대의 24시간 꼴이다", () => {
    expect(clockLabel(BASE, TEST_SETTINGS["app.timezone"].value)).toBe("15:27");
    expect(clockLabel(new Date("2026-12-23T15:05:00Z"), "Asia/Seoul")).toBe(
      "00:05",
    );
  });
});
