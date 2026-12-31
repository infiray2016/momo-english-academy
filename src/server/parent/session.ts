import "server-only";
// 부모 세션(정본 03 PIN 문단 · 10절, 부모 화면 1차 spec 설계 1 · AC-12a · AC-P1).
// 쿠키는 httpOnly 이고 /parent 경로에만 붙는다. 서명 열쇠는 ACCESS_CODE_HASH 와 지금 PIN 해시를 함께 써서, PIN 을 다시 정하면 다른
// 기기에 열린 부모 세션도 무효가 된다. 세션 시간은 연 때부터 세고 쓰는 동안 늘어나지 않는다(토큰 안의 만료 시각).
// 부모 쪽과 부모 서버 액션은 첫 문장 requireAccess(), 둘째 문장 requireParent() 다(tests/unit/access-gate.test.ts 가 훑는다).
import { and, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  accessKeyMaterial,
  issueAccessToken,
  PARENT_SESSION_KEY_INFO,
  verifyAccessToken,
} from "@/core/access-token";
import { parentAuth } from "@/db/schema/operations";
import { currentFamily } from "@/server/access/family";
import { now as clockNow } from "@/server/clock";
import { type DbOrTx, getDb } from "@/server/db";

export const PARENT_COOKIE_NAME = "momo_parent";
/** 부모 화면에서 골라 보는 아이의 id(여러 자녀 spec 설계 6, 13절 C356). 아이 화면의 지금 아이(momo_child)와 따로다. 이름은 넣지 않는다. */
export const PARENT_CHILD_COOKIE_NAME = "momo_parent_child";
/** 부모 화면의 첫 주소. PIN 화면도 이곳이고 부모 쿠키의 경로다. */
export const PARENT_PATH = "/parent";

const HTTP_ORIGIN = "http://";
const SECONDS_PER_MINUTE = 60;
/** 토큰 난수 바이트 수(기술 값, 접근 쿠키와 같음). */
const NONCE_BYTES = 16;
/** 만료를 보지 않고 서명만 확인할 때 넘기는 시각(모든 만료 시각보다 앞선다). */
const BEFORE_ANY_EXPIRY = new Date(0);

type Env = Readonly<Record<string, string | undefined>>;

/** open 열림 · expired 세션 시간이 지남 · closed 세션 없음(PIN 이 바뀐 것 포함) · no_pin 첫 실행 전. */
export type ParentSessionState = "open" | "expired" | "closed" | "no_pin";

/** 접근 코드 해시와 PIN 해시를 함께 묶은 열쇠 재료. 둘 가운데 하나만 바뀌어도 앞 세션이 무효다. */
function sessionKeyMaterial(env: Env, pinHash: string): string | null {
  const access = accessKeyMaterial(env);
  return access ? `${access}\u0000${pinHash}` : null;
}

/** 부모 세션 토큰. ACCESS_CODE_HASH 가 없으면 null(닫힌 쪽). */
export async function issueParentToken({
  pinHash,
  sessionMinutes,
  now,
  env = process.env,
}: {
  pinHash: string;
  sessionMinutes: number;
  now: Date;
  env?: Env;
}): Promise<string | null> {
  const keyMaterial = sessionKeyMaterial(env, pinHash);
  if (!keyMaterial) return null;
  return issueAccessToken({
    keyMaterial,
    now,
    ttlSeconds: sessionMinutes * SECONDS_PER_MINUTE,
    nonce: crypto.getRandomValues(new Uint8Array(NONCE_BYTES)),
    info: PARENT_SESSION_KEY_INFO,
  });
}

/** 토큰을 그 가족의 지금 PIN 해시와 시각으로 판정한다. 열쇠에 PIN 해시가 들어가므로 다른 가족의 부모 쿠키는 통하지 않는다. */
export async function parentSessionOf(
  token: string | undefined,
  {
    familyId,
    now,
    db = getDb(),
    env = process.env,
  }: { familyId: string; now: Date; db?: DbOrTx; env?: Env },
): Promise<ParentSessionState> {
  const [row] = await db
    .select({ pinHash: parentAuth.pinHash })
    .from(parentAuth)
    .where(and(eq(parentAuth.kind, "pin"), eq(parentAuth.familyId, familyId)));
  if (!row?.pinHash) return "no_pin";
  const signed = {
    keyMaterial: sessionKeyMaterial(env, row.pinHash),
    info: PARENT_SESSION_KEY_INFO,
  };
  if (await verifyAccessToken(token, { ...signed, now })) return "open";
  return (await verifyAccessToken(token, { ...signed, now: BEFORE_ANY_EXPIRY }))
    ? "expired"
    : "closed";
}

/** 지금 요청의 부모 세션. */
export async function readParentSession(): Promise<ParentSessionState> {
  const store = await cookies();
  return parentSessionOf(store.get(PARENT_COOKIE_NAME)?.value, {
    familyId: (await currentFamily()).id,
    now: clockNow(),
  });
}

/** 부모 세션이 열려 있지 않으면 뒤 문장을 돌리지 않고 PIN 화면으로 보낸다. */
export async function requireParent(): Promise<void> {
  if ((await readParentSession()) !== "open") redirect(PARENT_PATH);
}

/**
 * 부모 쿠키 속성. 유효 시간은 토큰 안의 만료 시각이 정하고 서버가 판정한다. 쿠키에는 maxAge 를 두지 않아 브라우저를 닫으면 사라지고,
 * 시간이 지난 토큰은 남아 PIN 화면이 '시간이 지나 닫힘'을 알릴 수 있다.
 */
export function parentCookieOptions({ secure }: { secure: boolean }) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    path: PARENT_PATH,
    secure,
  };
}

/** http 로 연 때(로컬 · 시험)만 Secure 를 끈다. 서버 액션 요청에는 늘 Origin 이 있다. */
export async function isSecureRequest(): Promise<boolean> {
  return !(await headers()).get("origin")?.startsWith(HTTP_ORIGIN);
}

async function giveCookie(name: string, value: string): Promise<void> {
  (await cookies()).set(
    name,
    value,
    parentCookieOptions({ secure: await isSecureRequest() }),
  );
}

export const giveParentCookie = (token: string) =>
  giveCookie(PARENT_COOKIE_NAME, token);

/** 부모 화면에서 볼 아이를 적는다. 부르는 쪽이 집의 아이인지 먼저 확인한다. */
export const giveParentChildCookie = (childId: string) =>
  giveCookie(PARENT_CHILD_COOKIE_NAME, childId);

export async function readParentChildId(): Promise<string | undefined> {
  return (await cookies()).get(PARENT_CHILD_COOKIE_NAME)?.value;
}

/** 골라 보던 아이를 잊는다(PIN 을 새로 넣은 때 — 처음에는 이 기기의 지금 아이가 보인다). */
export async function forgetParentChild(): Promise<void> {
  const store = await cookies();
  if (store.get(PARENT_CHILD_COOKIE_NAME))
    store.delete({ name: PARENT_CHILD_COOKIE_NAME, path: PARENT_PATH });
}

/** 부모 화면을 닫는다: 부모 세션을 지우고 골라 보던 아이를 잊는다. */
export async function closeParentSession(): Promise<void> {
  const store = await cookies();
  for (const name of [PARENT_COOKIE_NAME, PARENT_CHILD_COOKIE_NAME])
    store.delete({ name, path: PARENT_PATH });
}
