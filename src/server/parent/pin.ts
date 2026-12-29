import "server-only";
// 부모 PIN 확인 · 잠금 · 복구 코드(정본 03 PIN 문단 · AC-12a, 부모 화면 1차 spec 설계 1 · AC-P1).
// 셈은 parent_auth 의 pin 행 하나이고 집 전체에 하나다. 그 행을 잠근 채 확인하므로 함께 온 시도는 차례로 세어진다(attempts.ts 와 같은 꼴).
// PIN · 복구 코드 · 해시를 로그와 오류 글에 내지 않는다. 시각은 부르는 쪽이 한 시계 값으로 넘긴다.
import { hash, verify } from "@node-rs/argon2";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { decodeAccessCodeHash } from "@/core/access-token";
import {
  activeLockOf,
  CLEAR_LOCK,
  clockLabel,
  type DoorFailure,
  doorFailureOf,
  lockAfterFailure,
  type PinLock,
  recoveryBlockedOf,
} from "@/core/parent/door";
import { isPin } from "@/core/profile/start";
import { parentAuth } from "@/db/schema/operations";
import { verifyAccessCode } from "@/server/access/code";
import { type Db, getDb, type Tx } from "@/server/db";
import { appTimezoneSchema, getSettings } from "@/server/settings";
import { issueParentToken } from "./session";

/** 복구 코드 해시를 두는 서버 환경 변수. 값의 꼴은 ACCESS_CODE_HASH 와 같다(`pnpm access:hash` 로 만든다). */
export const RECOVERY_HASH_ENV = "PARENT_RECOVERY_CODE_HASH";

type Env = Readonly<Record<string, string | undefined>>;
type DoorDeps = { now: Date; db?: Db; env?: Env };

const positiveInt = z.number().int().positive();
const SETTING_SCHEMAS = {
  "app.timezone": appTimezoneSchema,
  "parent.pin_max_attempts": positiveInt,
  "parent.lock_minutes": positiveInt,
  "parent.session_minutes": positiveInt,
};

/** 복구 코드 해시. 없거나 풀리지 않으면 null 이고, 그때는 복구 길이 없다. */
function recoveryHashOf(env: Env): string | null {
  const value = env[RECOVERY_HASH_ENV]?.trim();
  return value && decodeAccessCodeHash(value) ? value : null;
}

type PinRow = PinLock & { id: string; pinHash: string };

async function lockPinRow(tx: Tx): Promise<PinRow | undefined> {
  const [row] = await tx
    .select({
      id: parentAuth.id,
      pinHash: parentAuth.pinHash,
      failedCount: parentAuth.failedCount,
      lockedUntil: parentAuth.lockedUntil,
    })
    .from(parentAuth)
    .where(eq(parentAuth.kind, "pin"))
    .for("update");
  return row?.pinHash ? { ...row, pinHash: row.pinHash } : undefined;
}

const readDoorSettings = (db: Db) => getSettings(SETTING_SCHEMAS, { db });
type DoorSettings = Awaited<ReturnType<typeof readDoorSettings>>;

/** 틀린 시도를 세고 화면에 보일 까닭을 돌려준다. */
async function recordFailure(
  tx: Tx,
  row: PinRow,
  now: Date,
  settings: DoorSettings,
): Promise<DoorFailure> {
  const lockMinutes = settings["parent.lock_minutes"];
  const failed = lockAfterFailure(row, now, {
    maxAttempts: settings["parent.pin_max_attempts"],
    lockMinutes,
  });
  await tx
    .update(parentAuth)
    .set({ ...failed.lock, updatedAt: now })
    .where(eq(parentAuth.id, row.id));
  return doorFailureOf(failed, {
    lockMinutes,
    timeZone: settings["app.timezone"],
  });
}

/** PIN 을 확인한다. 잠겨 있으면 보지 않고, 틀리면 센다. 문을 열 때와 PIN 을 바꿀 때가 같은 셈을 쓴다. */
async function checkPin(
  tx: Tx,
  pin: string,
  now: Date,
  settings: DoorSettings,
): Promise<{ ok: true; row: PinRow } | ({ ok: false } & DoorFailure)> {
  const row = await lockPinRow(tx);
  if (!row) return { ok: false, reason: "unavailable" };
  const lockedUntil = activeLockOf(row, now);
  if (lockedUntil) {
    return {
      ok: false,
      reason: "locked",
      until: clockLabel(lockedUntil, settings["app.timezone"]),
    };
  }
  if (!(await verify(row.pinHash, pin))) {
    return { ok: false, ...(await recordFailure(tx, row, now, settings)) };
  }
  return { ok: true, row };
}

export type OpenResult =
  | { ok: true; token: string }
  | ({ ok: false } & DoorFailure);

/** PIN 을 확인하고 부모 세션 토큰을 준다. 잠겨 있으면 PIN 을 보지 않는다. */
export async function openWithPin(
  pin: unknown,
  { now, db = getDb(), env = process.env }: DoorDeps,
): Promise<OpenResult> {
  if (typeof pin !== "string" || !isPin(pin))
    return { ok: false, reason: "invalid" };
  const settings = await readDoorSettings(db);
  return db.transaction(async (tx) => {
    const checked = await checkPin(tx, pin, now, settings);
    if (!checked.ok) return checked;
    const { row } = checked;
    const token = await issueParentToken({
      pinHash: row.pinHash,
      sessionMinutes: settings["parent.session_minutes"],
      now,
      env,
    });
    if (!token) return { ok: false, reason: "unavailable" } as const;
    await tx
      .update(parentAuth)
      .set({ ...CLEAR_LOCK, updatedAt: now })
      .where(eq(parentAuth.id, row.id));
    return { ok: true, token } as const;
  });
}

/**
 * 지금 PIN 이 맞으면 새 PIN 으로 바꾸고, 새 PIN 의 부모 세션 토큰을 준다. PIN 이 바뀌면 앞서 연 세션이 모두 무효라 바꾼 기기도 새 토큰이 있어야
 * 한다. 새 PIN 의 꼴을 먼저 보아, 꼴이 틀린 요청은 지금 PIN 을 확인하지도 세지도 않는다.
 */
export async function changePin(
  { pin, newPin }: { pin: unknown; newPin: unknown },
  { now, db = getDb(), env = process.env }: DoorDeps,
): Promise<OpenResult> {
  if (typeof newPin !== "string" || !isPin(newPin))
    return { ok: false, reason: "invalid" };
  if (typeof pin !== "string" || !isPin(pin))
    return { ok: false, reason: "invalid" };
  const settings = await readDoorSettings(db);
  return db.transaction(async (tx) => {
    const checked = await checkPin(tx, pin, now, settings);
    if (!checked.ok) return checked;
    const pinHash = await hash(newPin);
    const token = await issueParentToken({
      pinHash,
      sessionMinutes: settings["parent.session_minutes"],
      now,
      env,
    });
    if (!token) return { ok: false, reason: "unavailable" } as const;
    await tx
      .update(parentAuth)
      .set({ ...CLEAR_LOCK, pinHash, updatedAt: now })
      .where(eq(parentAuth.id, checked.row.id));
    return { ok: true, token } as const;
  });
}

/**
 * 복구 코드가 맞으면 PIN 을 바꾸고 잠금을 푼다. 잠긴 동안에도 받는다(잠금을 푸는 길이므로). 틀리면 PIN 실패와 같은 셈에 든다.
 * 다만 잠긴 동안에는 잠금 한 번에 parent.pin_max_attempts 번까지만 받고, 다 쓰면 풀릴 때까지 확인하지 않는다(행도 고치지 않는다).
 * 새 PIN 의 꼴은 복구 코드보다 먼저 보아, 꼴이 틀린 요청으로는 복구 코드가 맞는지 알 수 없다.
 */
export async function resetPinWithCode(
  { code, newPin }: { code: unknown; newPin: unknown },
  { now, db = getDb(), env = process.env }: DoorDeps,
): Promise<{ ok: true } | ({ ok: false } & DoorFailure)> {
  const recoveryHash = recoveryHashOf(env);
  if (!recoveryHash) return { ok: false, reason: "unavailable" };
  if (typeof newPin !== "string" || !isPin(newPin))
    return { ok: false, reason: "invalid" };
  const typed = typeof code === "string" ? code.trim() : "";
  const settings = await readDoorSettings(db);
  return db.transaction(async (tx) => {
    const row = await lockPinRow(tx);
    if (!row) return { ok: false, reason: "unavailable" } as const;
    const blockedUntil = recoveryBlockedOf(row, now, {
      maxAttempts: settings["parent.pin_max_attempts"],
    });
    if (blockedUntil) {
      return {
        ok: false,
        reason: "locked",
        until: clockLabel(blockedUntil, settings["app.timezone"]),
      } as const;
    }
    if (!(await verifyAccessCode(typed, recoveryHash))) {
      return {
        ok: false,
        ...(await recordFailure(tx, row, now, settings)),
      } as const;
    }
    await tx
      .update(parentAuth)
      .set({ ...CLEAR_LOCK, pinHash: await hash(newPin), updatedAt: now })
      .where(eq(parentAuth.id, row.id));
    return { ok: true } as const;
  });
}

export type DoorView = {
  /** 복구 코드가 준비되어 있는가. */
  recovery: boolean;
  /** 지금 잠겨 있으면 풀리는 시각의 글. */
  lockedUntil: string | null;
  /** parent.session_minutes */
  sessionMinutes: number;
};

/** PIN 화면을 처음 그릴 때의 상태. */
export async function readDoorView({
  now,
  db = getDb(),
  env = process.env,
}: DoorDeps): Promise<DoorView> {
  const settings = await readDoorSettings(db);
  const [row] = await db
    .select({
      failedCount: parentAuth.failedCount,
      lockedUntil: parentAuth.lockedUntil,
    })
    .from(parentAuth)
    .where(eq(parentAuth.kind, "pin"));
  const lockedUntil = row ? activeLockOf(row, now) : null;
  return {
    recovery: recoveryHashOf(env) !== null,
    lockedUntil: lockedUntil
      ? clockLabel(lockedUntil, settings["app.timezone"])
      : null,
    sessionMinutes: settings["parent.session_minutes"],
  };
}
