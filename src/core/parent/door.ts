// 부모 화면 문의 순수 규칙(정본 03 PIN 문단 · AC-12a, 부모 화면 1차 spec 설계 1).
// PIN 실패와 복구 코드 실패는 집 전체 하나의 셈(parent_auth 의 pin 행)에 함께 든다. 시각과 설정값은 인자로 받는다.

export type PinLock = { failedCount: number; lockedUntil: Date | null };
export type PinLockRules = {
  /** parent.pin_max_attempts */
  maxAttempts: number;
  /** parent.lock_minutes */
  lockMinutes: number;
};

/** 맞았을 때 · PIN 을 다시 정했을 때의 셈. */
export const CLEAR_LOCK: PinLock = { failedCount: 0, lockedUntil: null };

const MS_PER_MINUTE = 60 * 1000;

/** 지금 잠겨 있으면 풀리는 시각, 아니면 null. */
export function activeLockOf(lock: PinLock, now: Date): Date | null {
  return lock.lockedUntil && lock.lockedUntil.getTime() > now.getTime()
    ? lock.lockedUntil
    : null;
}

/**
 * 틀린 뒤의 셈과 남은 횟수. 지난 잠금이 풀렸으면 0부터 센다. 허용 횟수에 닿으면 지금부터 lockMinutes 동안 잠그고 셈을 0으로 돌린다.
 * 잠긴 동안에 틀린 복구 코드도 세며, 그 셈이 허용 횟수에 닿기 전에는 풀리는 시각을 그대로 둔다. 닿으면 다시 잠그되 셈을 허용 횟수에 묶어,
 * 그 잠금이 풀릴 때까지 복구 코드를 더 받지 않게 한다(recoveryBlockedOf).
 */
export function lockAfterFailure(
  lock: PinLock,
  now: Date,
  { maxAttempts, lockMinutes }: PinLockRules,
): { lock: PinLock; remaining: number } {
  const active = activeLockOf(lock, now);
  const lockExpired = lock.lockedUntil !== null && active === null;
  const failedCount = (lockExpired ? 0 : lock.failedCount) + 1;
  if (failedCount >= maxAttempts) {
    return {
      lock: {
        failedCount: active ? maxAttempts : 0,
        lockedUntil: new Date(now.getTime() + lockMinutes * MS_PER_MINUTE),
      },
      remaining: 0,
    };
  }
  return {
    lock: { failedCount, lockedUntil: active },
    remaining: maxAttempts - failedCount,
  };
}

/** 잠긴 동안 받을 복구 코드 횟수(잠금 한 번에 maxAttempts)를 다 썼으면 풀리는 시각, 아니면 null. */
export function recoveryBlockedOf(
  lock: PinLock,
  now: Date,
  { maxAttempts }: Pick<PinLockRules, "maxAttempts">,
): Date | null {
  return lock.failedCount >= maxAttempts ? activeLockOf(lock, now) : null;
}

/** 문이 열리지 않은 까닭. 화면이 글로 바꾼다(text/door.ts doorMessage). */
export type DoorFailure =
  | { reason: "wrong"; remaining: number; lockMinutes: number }
  /** until 은 app.timezone 의 시각 글(예: 15:42). */
  | { reason: "locked"; until: string }
  | { reason: "invalid" }
  | { reason: "unavailable" };

/**
 * 틀린 뒤의 답. 이번 실패로 새로 잠긴 때(남은 횟수 0)만 잠김이다. 앞선 잠금이 남아 있는 동안 틀린 복구 코드는 틀렸다고 알린다.
 */
export function doorFailureOf(
  { lock, remaining }: ReturnType<typeof lockAfterFailure>,
  { lockMinutes, timeZone }: { lockMinutes: number; timeZone: string },
): DoorFailure {
  return remaining === 0 && lock.lockedUntil
    ? { reason: "locked", until: clockLabel(lock.lockedUntil, timeZone) }
    : { reason: "wrong", remaining, lockMinutes };
}

/** 문 서버 액션의 답. */
export type DoorOutcome = { ok: true } | ({ ok: false } & DoorFailure);

/** 풀리는 시각의 글(그 시간대의 24시간 꼴, 예: 15:42). */
export function clockLabel(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);
}
