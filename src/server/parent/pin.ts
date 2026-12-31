import "server-only";
// 부모 PIN 확인 · 잠금 · 다시 정하기(정본 03 PIN 문단 · AC-12a, 부모 화면 1차 spec 설계 1 · AC-P1, 다른 가족 spec 설계 2 의 C370).
// 셈은 parent_auth 의 pin 행 하나이고 가족마다 하나다(13절 C366). 그 행을 잠근 채 확인하므로 함께 온 시도는 차례로 세어진다(attempts.ts 와 같은 꼴).
// 어느 가족인지는 지금 요청의 접근 쿠키가 정한다(server/access/family). 부르는 쪽은 넘기지 않는다.
// PIN · 복구 코드 · 해시를 로그와 오류 글에 내지 않는다. 시각은 부르는 쪽이 한 시계 값으로 넘긴다.
import { hash, verify } from "@node-rs/argon2";
import { and, eq, gt, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { accessKeyMaterial, decodeAccessCodeHash } from "@/core/access-token";
import {
  FAMILY_CODE_RANDOM_BYTES,
  formatFamilyCode,
  makeFamilyCode,
  parseFamilyCode,
  recoveryCodeLookup,
} from "@/core/family/code";
import { isRecoveryOpen } from "@/core/family/state";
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
import { families, parentAuth } from "@/db/schema/operations";
import { verifyAccessCode } from "@/server/access/code";
import { type CurrentFamily, currentFamily } from "@/server/access/family";
import { type Db, type DbOrTx, getDb, type Tx } from "@/server/db";
import { appTimezoneSchema, getSettings } from "@/server/settings";
import { issueParentToken } from "./session";

/** 우리 집에만 통하는 복구 코드의 해시를 두는 서버 환경 변수. 보관용 코드까지 잃었을 때 쓴다. 값의 꼴은 ACCESS_CODE_HASH 와 같다(`pnpm access:hash` 로 만든다). */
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

/** 이 가족이 PIN 을 다시 정할 길이 지금 있는가: 보관용 코드, 요청자가 보낸 링크, 우리 집의 환경 변수 코드. */
async function hasRecovery(
  db: DbOrTx,
  { id, isHome }: CurrentFamily,
  { now, env }: { now: Date; env: Env },
): Promise<boolean> {
  if (isHome && recoveryHashOf(env) !== null) return true;
  const [row] = await db
    .select({
      recoveryLookup: families.recoveryLookup,
      recoveryExpiresAt: families.recoveryExpiresAt,
      keptRecoveryLookup: families.keptRecoveryLookup,
    })
    .from(families)
    .where(eq(families.id, id));
  return (
    row !== undefined &&
    (row.keptRecoveryLookup !== null || isRecoveryOpen(row, now))
  );
}

/** 새 보관용 코드와 그 찾기값. 접근 코드의 열쇠 재료가 없으면 null. */
async function newKeptCode(env: Env) {
  const keyMaterial = accessKeyMaterial(env);
  if (!keyMaterial) return null;
  const code = makeFamilyCode(
    crypto.getRandomValues(new Uint8Array(FAMILY_CODE_RANDOM_BYTES)),
  );
  return {
    /** 부모에게 한 번 보일 꼴. */
    shown: formatFamilyCode(code),
    lookup: await recoveryCodeLookup(code, keyMaterial),
  };
}

/**
 * 넣은 값이 맞으면 새 보관용 코드로 바꾸고 참을 준다. 맞는지 보기와 버리기가 한 문장이라, 두 기기가 같은 값을 함께 넣어도 한 번만 맞는다. 어느
 * 값으로 다시 정하든 앞 보관용 코드와 보내 둔 링크는 함께 버린다. 환경 변수의 코드는 서버가 버릴 수 없어 그대로 남는다.
 */
async function takeRecovery(
  tx: Tx,
  { id, isHome }: CurrentFamily,
  typed: string,
  newLookup: string,
  { now, env }: { now: Date; env: Env },
): Promise<boolean> {
  const envHash = isHome ? recoveryHashOf(env) : null;
  const byEnv = envHash !== null && (await verifyAccessCode(typed, envHash));
  let matches: SQL | undefined;
  if (!byEnv) {
    const code = parseFamilyCode(typed);
    const keyMaterial = accessKeyMaterial(env);
    if (!code || !keyMaterial) return false;
    const lookup = await recoveryCodeLookup(code, keyMaterial);
    matches = or(
      eq(families.keptRecoveryLookup, lookup),
      and(
        eq(families.recoveryLookup, lookup),
        gt(families.recoveryExpiresAt, now),
      ),
    );
  }
  const used = await tx
    .update(families)
    .set({
      keptRecoveryLookup: newLookup,
      recoveryLookup: null,
      recoveryExpiresAt: null,
    })
    .where(and(eq(families.id, id), matches))
    .returning({ id: families.id });
  return used.length > 0;
}

const isPinOf = (familyId: string) =>
  and(eq(parentAuth.kind, "pin"), eq(parentAuth.familyId, familyId));

type PinRow = PinLock & { id: string; pinHash: string };

async function lockPinRow(
  tx: Tx,
  familyId: string,
): Promise<PinRow | undefined> {
  const [row] = await tx
    .select({
      id: parentAuth.id,
      pinHash: parentAuth.pinHash,
      failedCount: parentAuth.failedCount,
      lockedUntil: parentAuth.lockedUntil,
    })
    .from(parentAuth)
    .where(isPinOf(familyId))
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
  familyId: string,
  pin: string,
  now: Date,
  settings: DoorSettings,
): Promise<{ ok: true; row: PinRow } | ({ ok: false } & DoorFailure)> {
  const row = await lockPinRow(tx, familyId);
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
  const family = await currentFamily({ db });
  return db.transaction(async (tx) => {
    const checked = await checkPin(tx, family.id, pin, now, settings);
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
  const family = await currentFamily({ db });
  return db.transaction(async (tx) => {
    const checked = await checkPin(tx, family.id, pin, now, settings);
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

export type RecoveryCodeResult =
  /** recoveryCode 는 새 보관용 코드다. 지금 한 번만 보일 수 있고 DB 에는 찾기값만 있다. */
  { ok: true; recoveryCode: string } | ({ ok: false } & DoorFailure);

/**
 * 보관용 복구 코드 · 요청자가 보낸 링크의 값 · 우리 집의 환경 변수 코드 가운데 하나가 맞으면 PIN 을 바꾸고 잠금을 풀고 새 보관용 코드를 준다(C370).
 * PIN 이 바뀌므로 앞서 연 부모 화면은 모두 닫힌다. 잠긴 동안에도 받는다(잠금을 푸는 길이므로). 틀리면 PIN 실패와 같은 셈에 든다.
 * 다만 잠긴 동안에는 잠금 한 번에 parent.pin_max_attempts 번까지만 받고, 다 쓰면 풀릴 때까지 확인하지 않는다(행도 고치지 않는다).
 * 새 PIN 의 꼴은 복구 코드보다 먼저 보아, 꼴이 틀린 요청으로는 복구 코드가 맞는지 알 수 없다.
 */
export async function resetPinWithCode(
  { code, newPin }: { code: unknown; newPin: unknown },
  { now, db = getDb(), env = process.env }: DoorDeps,
): Promise<RecoveryCodeResult> {
  const family = await currentFamily({ db });
  if (!(await hasRecovery(db, family, { now, env })))
    return { ok: false, reason: "unavailable" };
  if (typeof newPin !== "string" || !isPin(newPin))
    return { ok: false, reason: "invalid" };
  const typed = typeof code === "string" ? code.trim() : "";
  const settings = await readDoorSettings(db);
  const kept = await newKeptCode(env);
  if (!kept) return { ok: false, reason: "unavailable" };
  return db.transaction(async (tx) => {
    const row = await lockPinRow(tx, family.id);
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
    if (!(await takeRecovery(tx, family, typed, kept.lookup, { now, env }))) {
      return {
        ok: false,
        ...(await recordFailure(tx, row, now, settings)),
      } as const;
    }
    await tx
      .update(parentAuth)
      .set({ ...CLEAR_LOCK, pinHash: await hash(newPin), updatedAt: now })
      .where(eq(parentAuth.id, row.id));
    return { ok: true, recoveryCode: kept.shown } as const;
  });
}

/**
 * 보관용 복구 코드를 만들어 저장하고 보일 꼴을 준다. 앞 코드는 통하지 않게 된다. PIN 을 처음 만드는 거래 안에서 부른다. PIN 이 이미 있는 집은
 * renewRecoveryCode 로 PIN 을 거친다. 열쇠 재료가 없으면 null 이고 아무것도 저장하지 않는다.
 */
export async function makeRecoveryCode(
  tx: Tx,
  familyId: string,
  { env = process.env }: { env?: Env } = {},
): Promise<string | null> {
  const kept = await newKeptCode(env);
  if (!kept) return null;
  await tx
    .update(families)
    .set({ keptRecoveryLookup: kept.lookup })
    .where(eq(families.id, familyId));
  return kept.shown;
}

/** 설정에서 보관용 복구 코드를 새로 만든다. 지금 PIN 이 맞아야 하고, 틀리면 PIN 화면과 같은 셈에 든다. */
export async function renewRecoveryCode(
  pin: unknown,
  { now, db = getDb(), env = process.env }: DoorDeps,
): Promise<RecoveryCodeResult> {
  if (typeof pin !== "string" || !isPin(pin))
    return { ok: false, reason: "invalid" };
  const settings = await readDoorSettings(db);
  const family = await currentFamily({ db });
  return db.transaction(async (tx) => {
    const checked = await checkPin(tx, family.id, pin, now, settings);
    if (!checked.ok) return checked;
    const recoveryCode = await makeRecoveryCode(tx, family.id, { env });
    if (!recoveryCode) return { ok: false, reason: "unavailable" } as const;
    await tx
      .update(parentAuth)
      .set({ ...CLEAR_LOCK, updatedAt: now })
      .where(eq(parentAuth.id, checked.row.id));
    return { ok: true, recoveryCode } as const;
  });
}

/** 그 가족이 보관용 복구 코드를 만들었는가. 아직이면 부모 화면이 한 줄로 알린다. familyId 가 없으면 지금 요청의 가족이다. */
export async function hasRecoveryCode({
  db = getDb(),
  familyId,
}: {
  db?: DbOrTx;
  familyId?: string;
} = {}): Promise<boolean> {
  const id = familyId ?? (await currentFamily({ db })).id;
  const [row] = await db
    .select({ lookup: families.keptRecoveryLookup })
    .from(families)
    .where(eq(families.id, id));
  return Boolean(row?.lookup);
}

/** 지금 가족에게 PIN 을 다시 정할 길이 있는가. 부모 화면이 열려 있을 때는 문의 상태 가운데 이것만 쓴다. */
export async function canResetPin({
  now,
  db = getDb(),
  env = process.env,
}: DoorDeps): Promise<boolean> {
  return hasRecovery(db, await currentFamily({ db }), { now, env });
}

export type DoorView = {
  /** PIN 을 다시 정할 길(보관용 코드 · 링크 · 우리 집의 환경 변수 코드)이 있는가. */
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
  const family = await currentFamily({ db });
  const [row] = await db
    .select({
      failedCount: parentAuth.failedCount,
      lockedUntil: parentAuth.lockedUntil,
    })
    .from(parentAuth)
    .where(isPinOf(family.id));
  const lockedUntil = row ? activeLockOf(row, now) : null;
  return {
    recovery: await hasRecovery(db, family, { now, env }),
    lockedUntil: lockedUntil
      ? clockLabel(lockedUntil, settings["app.timezone"])
      : null,
    sessionMinutes: settings["parent.session_minutes"],
  };
}
