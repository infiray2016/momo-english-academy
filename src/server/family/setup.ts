import "server-only";

// 초대받은 집의 처음 시작(다른 가족 spec 설계 2 · 8, 13절 C366 ~ C371): 지금 차례, 안내와 동의의 저장, PIN 만들기. 자기 코드는 access/own-code.ts,
// 아이는 profile/index.ts 가 저장한다. 어느 가족인지는 지금 요청의 접근 쿠키가 정한다.
// PIN 과 복구 코드를 로그에 내지 않는다. 복구 코드는 만든 응답에 한 번만 담고 DB 에는 찾기값만 둔다.
import { timingSafeEqual } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { and, desc, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { accessKeyMaterial } from "@/core/access-token";
import { CONSENT_VERSION, needsConsent } from "@/core/family/consent";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { SETUP_PATH, type SetupStep, setupStepOf } from "@/core/family/setup";
import { FAMILY_KEY_INFO, familyHmac } from "@/core/family/token";
import { isPin } from "@/core/profile/start";
import { families, familyConsents, parentAuth } from "@/db/schema/operations";
import {
  type CurrentFamily,
  currentFamily,
  hasFamilyConsent,
} from "@/server/access/family";
import { now as clockNow } from "@/server/clock";
import { type Db, type DbOrTx, getDb } from "@/server/db";
import { dbErrorTag, isUniqueViolation } from "@/server/db/safe-error";
import {
  makeRecoveryCode,
  type RecoveryCodeResult,
  renewRecoveryCode,
} from "@/server/parent/pin";
import { isSecureRequest } from "@/server/parent/session";
import { getSetting } from "@/server/settings";

type Deps = { db?: Db; now?: () => Date };

/** 그 가족이 지금 할 차례. 아이가 있는지는 보지 않는다. */
export async function readSetupStep(
  family: CurrentFamily,
  { db = getDb() }: { db?: DbOrTx } = {},
): Promise<SetupStep> {
  if (family.isHome) return "child";
  const isAgreed = await hasFamilyConsent(family, { db });
  const [pin] = await db
    .select({ id: parentAuth.id })
    .from(parentAuth)
    .where(and(eq(parentAuth.kind, "pin"), eq(parentAuth.familyId, family.id)));
  return setupStepOf({ ...family, isAgreed, hasPin: pin !== undefined });
}

// ── 안내와 동의 ──

/** 두 칸에 모두 표시한 것만 받는다. version 은 화면이 보인 안내의 판이다. */
const ConsentSchema = z.strictObject({
  version: z.int(),
  guardian: z.literal(true),
  abroad: z.literal(true),
});
export type ConsentInput = z.input<typeof ConsentSchema>;

export type ConsentOutcome =
  | { ok: true; next: SetupStep }
  /** stale 화면이 보인 안내가 지금 판이 아니다(다시 열어 새 안내를 읽는다). */
  | { ok: false; reason: "invalid" | "stale" | "unavailable" };

/**
 * 안내에 동의한 것을 남긴다. 초대받은 집은 이때 '쓰는 중'이 되고 시작한 때가 적힌다. 셋은 한 거래다. 두 번 눌러도 한 판에 한 줄이고, 시작한 때와 처음
 * 동의한 때는 바뀌지 않는다. 부모인지 보는 일은 부르는 서버 액션이 한다.
 */
export async function agreeToNotice(
  raw: unknown,
  { db = getDb(), now = clockNow }: Deps = {},
): Promise<ConsentOutcome> {
  const family = await currentFamily({ db });
  const parsed = ConsentSchema.safeParse(raw);
  // 요청자의 집에는 동의를 묻지 않는다
  if (!parsed.success || family.isHome) return { ok: false, reason: "invalid" };
  if (parsed.data.version !== CONSENT_VERSION)
    return { ok: false, reason: "stale" };
  const at = now();
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(familyConsents)
        .values({
          familyId: family.id,
          noticeVersion: CONSENT_VERSION,
          agreedAt: at,
        })
        .onConflictDoNothing();
      await tx
        .update(families)
        .set({
          status: "active",
          startedAt: sql`coalesce(${families.startedAt}, ${at.toISOString()}::timestamptz)`,
        })
        .where(and(eq(families.id, family.id), eq(families.status, "invited")));
    });
    return { ok: true, next: await readSetupStep(family, { db }) };
  } catch (error) {
    console.error(`안내 동의 저장 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

export type NoticeView = {
  /** 요청자의 집에는 동의를 묻지 않는다. */
  isHome: boolean;
  /** 지금 판에 동의해야 하는가. */
  needsConsent: boolean;
  /** 가장 최근에 동의한 때. */
  agreedAt: Date | null;
};

/** 부모 화면에서 안내를 다시 볼 때의 값. familyId 가 없으면 지금 요청의 가족이다. */
export async function readNoticeView({
  db = getDb(),
  familyId,
}: {
  db?: DbOrTx;
  familyId?: string;
} = {}): Promise<NoticeView> {
  const id = familyId ?? (await currentFamily({ db })).id;
  const isHome = id === HOME_FAMILY_ID;
  if (isHome) return { isHome, needsConsent: false, agreedAt: null };
  const [row] = await db
    .select({
      version: familyConsents.noticeVersion,
      agreedAt: familyConsents.agreedAt,
    })
    .from(familyConsents)
    .where(eq(familyConsents.familyId, id))
    .orderBy(desc(familyConsents.noticeVersion))
    .limit(1);
  return {
    isHome,
    needsConsent: needsConsent(row?.version ?? null),
    agreedAt: row?.agreedAt ?? null,
  };
}

// ── PIN ──

export type FirstPinOutcome =
  /** recoveryCode 는 보관용 복구 코드다. 지금 한 번만 보일 수 있다. */
  | { ok: true; recoveryCode: string }
  /** closed 지금 할 차례가 아니다(동의하지 않았거나 PIN 이 이미 있다). 화면을 다시 열면 지금 차례가 나온다. */
  | { ok: false; reason: "invalid" | "closed" | "unavailable" };

/** 초대받은 집의 PIN 을 처음 만들고 보관용 복구 코드를 준다. 둘은 한 거래다. 두 기기가 함께 눌러도 PIN 은 하나다. */
export async function createFirstPin(
  pin: unknown,
  { db = getDb(), now = clockNow }: Deps = {},
): Promise<FirstPinOutcome> {
  const family = await currentFamily({ db });
  if (typeof pin !== "string" || !isPin(pin))
    return { ok: false, reason: "invalid" };
  try {
    if ((await readSetupStep(family, { db })) !== "pin")
      return { ok: false, reason: "closed" };
    const pinHash = await hash(pin);
    const recoveryCode = await db.transaction(async (tx) => {
      await tx.insert(parentAuth).values({
        kind: "pin",
        familyId: family.id,
        pinHash,
        failedCount: 0,
        updatedAt: now(),
      });
      const code = await makeRecoveryCode(tx, family.id);
      if (!code) throw new Error("복구 코드를 만들 수 없습니다");
      return code;
    });
    await rememberPinDevice(family.id, pinHash, { db });
    return { ok: true, recoveryCode };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "closed" };
    console.error(`처음 PIN 저장 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

// ── PIN 을 만든 기기 ──

/**
 * 처음 시작에서 PIN 을 만든 기기의 표지. 같은 초대 링크로 들어온 다른 기기에서 복구 코드를 새로 만들지 못하게 한다. 값은 가족과 그 PIN 의 서명이라
 * 지어낼 수 없고, PIN 을 다시 정하면 통하지 않는다. 처음 시작 화면의 주소에만 붙는다.
 */
export const SETUP_COOKIE_NAME = "momo_setup";
const SECONDS_PER_DAY = 86_400;

async function pinDeviceMark(
  familyId: string,
  pinHash: string,
): Promise<string | null> {
  const keyMaterial = accessKeyMaterial(process.env);
  if (!keyMaterial) return null;
  return familyHmac(
    `${familyId}.${pinHash}`,
    keyMaterial,
    FAMILY_KEY_INFO.setup,
  );
}

/** 표지를 남기지 못해도 PIN 은 이미 만들어졌으므로 실패로 두지 않는다. 그 기기는 설정에서 복구 코드를 새로 만들 수 있다. */
async function rememberPinDevice(
  familyId: string,
  pinHash: string,
  { db }: { db: Db },
): Promise<void> {
  try {
    const mark = await pinDeviceMark(familyId, pinHash);
    if (!mark) return;
    const days = await getSetting(
      "access.cookie_days",
      z.number().int().positive(),
      { db },
    );
    (await cookies()).set(SETUP_COOKIE_NAME, mark, {
      httpOnly: true,
      sameSite: "strict",
      path: SETUP_PATH,
      maxAge: days * SECONDS_PER_DAY,
      secure: await isSecureRequest(),
    });
  } catch (error) {
    console.error(`처음 시작 기기 표지 실패(${dbErrorTag(error)})`);
  }
}

/** 처음 시작을 마쳤거나 집의 기록을 지웠다. 표지를 지운다. */
export async function forgetPinDevice(): Promise<void> {
  (await cookies()).delete({ name: SETUP_COOKIE_NAME, path: SETUP_PATH });
}

/** 이 기기가 PIN 을 만들었고, 아직 자기 코드를 정하기 전인가. 아이가 있는지는 부르는 쪽이 본다. */
export async function isPinDevice(
  family: CurrentFamily,
  { db = getDb() }: { db?: DbOrTx } = {},
): Promise<boolean> {
  const given = (await cookies()).get(SETUP_COOKIE_NAME)?.value;
  if (!given || (await readSetupStep(family, { db })) !== "code") return false;
  const [row] = await db
    .select({ pinHash: parentAuth.pinHash })
    .from(parentAuth)
    .where(and(eq(parentAuth.kind, "pin"), eq(parentAuth.familyId, family.id)));
  const mark = row?.pinHash
    ? await pinDeviceMark(family.id, row.pinHash)
    : null;
  if (!mark) return false;
  const [a, b] = [Buffer.from(given), Buffer.from(mark)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 복구 코드를 새로 만든다. PIN 이 맞아야 하고, 틀리면 PIN 화면과 같은 셈에 든다. 어디에서 불러도 되는지는 부르는 서버 액션이 본다. */
export async function remakeRecoveryCode(
  pin: unknown,
  { db = getDb(), now = clockNow }: Deps = {},
): Promise<RecoveryCodeResult> {
  try {
    return await renewRecoveryCode(pin, { db, now: now() });
  } catch (error) {
    // 그사이 코드가 바뀌거나 집이 멈춘 401 · 403 신호는 실패가 아니다
    unstable_rethrow(error);
    console.error(`복구 코드 만들기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}
