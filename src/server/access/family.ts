import "server-only";

// 지금 기기에 들어온 가족(다른 가족 spec 설계 3, 13절 C366). 어느 가족인지는 여기서만 정한다.
// 쿠키의 서명과 만료를 본 뒤 가족 줄을 읽는다. DB 를 읽지 못하면 오류를 그대로 던진다 — 문을 열지도, 401 로 코드를 다시 묻지도 않는다.
// 응답 뒤의 일과 명령 스크립트는 쿠키를 읽을 수 없으므로 이 함수를 부르지 않고 가족 id 를 인자로 받는다.
import { eq, max } from "drizzle-orm";
import { cookies } from "next/headers";
import { forbidden, unauthorized } from "next/navigation";
import { cache } from "react";
import {
  ACCESS_COOKIE_NAME,
  accessKeyMaterial,
  issueAccessToken,
} from "@/core/access-token";
import { needsConsent } from "@/core/family/consent";
import { FIRST_CODE_GENERATION, HOME_FAMILY_ID } from "@/core/family/home";
import { familyStateOf, isCurrentGeneration } from "@/core/family/state";
import {
  type FamilyPass,
  issueFamilyToken,
  readFamilyToken,
} from "@/core/family/token";
import { profiles, sessions } from "@/db/schema/learning";
import { families, familyConsents } from "@/db/schema/operations";
import { now } from "@/server/clock";
import { type DbOrTx, getDb } from "@/server/db";

/** 쿠키 토큰 난수 바이트 수(기술 값). */
const NONCE_BYTES = 16;

export type CurrentFamily = {
  id: string;
  /** 요청자의 집인가. */
  isHome: boolean;
  /** 자기 코드를 정해야 하는가. 링크로만 들어온 집과, 새 링크를 받은 집이다. 요청자의 집은 묻지 않는다. */
  needsCode: boolean;
};

/** 접근 확인을 지났다는 표시. 형에만 있고 내보내지 않으므로, 이 파일의 확인을 지나지 않은 값은 AccessFamily 자리에 넣을 수 없다. */
declare const CHECKED: unique symbol;
/** 접근을 확인하며 읽은 지금 가족. 이 형을 받는 함수는 가족을 다시 읽지 않는다. requireAccess() 가 돌려준 값을 그대로 넘긴다. */
export type AccessFamily = CurrentFamily & { readonly [CHECKED]: true };

/** 요청이 말한 세션의 주인. none 세션을 말하지 않았거나 없는 세션 · own 이 집의 세션 · other 다른 집의 세션(부르는 쪽이 거절한다). */
export type FamilySession =
  | { kind: "none" }
  | { kind: "own"; sessionId: string; profileId: string }
  | { kind: "other" };
/** 접근 확인과 함께 읽은 것. request 는 요청에서 읽은 값이다. */
export type SessionAccess<T> = {
  family: AccessFamily;
  session: FamilySession;
  request: T;
};

/** open 쓸 수 있음 · paused 멈춘 집(403) · closed 쿠키가 없거나 무효, 지운 집, 앞 코드로 들어온 기기, 기한이 지난 초대(401). */
export type FamilyAccess =
  | { kind: "open"; family: AccessFamily }
  | { kind: "paused" }
  | { kind: "closed" };

const FAMILY_CELLS = {
  id: families.id,
  isHome: families.isHome,
  status: families.status,
  codeGeneration: families.codeGeneration,
  ownCodeSetAt: families.ownCodeSetAt,
  inviteExpiresAt: families.inviteExpiresAt,
};

/** 가족 줄. 화면을 그리는 동안에는 같은 연결로 한 번만 읽는다(React cache). 서버 액션과 끝점에서는 부를 때마다 읽는다. */
const readFamilyRow = cache(async (db: DbOrTx, id: string) => {
  const [row] = await db
    .select(FAMILY_CELLS)
    .from(families)
    .where(eq(families.id, id));
  return row;
});
type FamilyRow = NonNullable<Awaited<ReturnType<typeof readFamilyRow>>>;

/** 가족 줄과 그 세션의 주인을 한 질의로 읽는다. 세션이 없어도 가족 줄은 온다. */
async function readFamilyAndSession(db: DbOrTx, id: string, sessionId: string) {
  const [row] = await db
    .select({
      ...FAMILY_CELLS,
      profileId: profiles.id,
      sessionFamilyId: profiles.familyId,
    })
    .from(families)
    .leftJoin(sessions, eq(sessions.id, sessionId))
    .leftJoin(profiles, eq(profiles.id, sessions.profileId))
    .where(eq(families.id, id));
  return row;
}

/** 쿠키의 서명과 만료만 본다. 무효면 null 이고 DB 를 열지 않는다. */
async function readPass(at: Date): Promise<FamilyPass | null> {
  return readFamilyToken((await cookies()).get(ACCESS_COOKIE_NAME)?.value, {
    keyMaterial: accessKeyMaterial(process.env),
    now: at,
  });
}

/** 쿠키와 가족 줄로 들어올 수 있는지 정한다. */
function accessOf(
  pass: FamilyPass,
  row: FamilyRow | undefined,
  at: Date,
): FamilyAccess {
  // 세대를 멈춤보다 먼저 본다. 앞 코드로 들어온 기기에는 멈춘 것도 알리지 않는다
  if (!row || !isCurrentGeneration(pass, row)) return { kind: "closed" };
  const state = familyStateOf(row, at);
  if (state === "invite_expired") return { kind: "closed" };
  if (state === "paused") return { kind: "paused" };
  const family: CurrentFamily = {
    id: row.id,
    isHome: row.isHome,
    needsCode: !row.isHome && row.ownCodeSetAt === null,
  };
  return { kind: "open", family: family as AccessFamily };
}

/** 들어올 수 없으면 unauthorized()(401), 멈춘 집이면 forbidden()(403). */
function openFamilyOf(access: FamilyAccess): AccessFamily {
  if (access.kind === "closed") unauthorized();
  if (access.kind === "paused") forbidden();
  return access.family;
}

/** 지금 요청이 어느 가족으로 들어왔는가. 쿠키가 무효면 DB 를 열지 않는다. 거래 안에서는 그 거래를 db 로 넘긴다. */
export async function readFamilyAccess({
  db,
}: {
  db?: DbOrTx;
} = {}): Promise<FamilyAccess> {
  const at = now();
  const pass = await readPass(at);
  if (!pass) return { kind: "closed" };
  return accessOf(pass, await readFamilyRow(db ?? getDb(), pass.familyId), at);
}

/** 지금 가족. 들어오지 않았으면 unauthorized()(401), 멈춘 집이면 forbidden()(403). */
export async function currentFamily(
  options: { db?: DbOrTx } = {},
): Promise<AccessFamily> {
  return openFamilyOf(await readFamilyAccess(options));
}

/**
 * 지금 가족과 요청이 말한 세션의 주인을 DB 왕복 한 번으로 읽는다. 가족의 확인은 currentFamily() 와 같다. read 는 요청에서 세션 id(UUID 로 검증한
 * 값)를 꺼내는 함수이고, 쿠키의 서명을 본 뒤에만 부른다. read 가 무엇을 돌려주어도 가족의 확인은 빠지지 않는다.
 */
export async function currentFamilyWithSession<
  T extends { sessionId?: string },
>(read: () => Promise<T>): Promise<SessionAccess<T>> {
  const at = now();
  const pass = await readPass(at);
  if (!pass) unauthorized();
  const request = await read();
  const { sessionId } = request;
  if (sessionId === undefined) {
    const row = await readFamilyRow(getDb(), pass.familyId);
    const family = openFamilyOf(accessOf(pass, row, at));
    return { family, session: { kind: "none" }, request };
  }
  const row = await readFamilyAndSession(getDb(), pass.familyId, sessionId);
  const family = openFamilyOf(accessOf(pass, row, at));
  const profileId = row?.profileId ?? null;
  // 이미 지운 세션은 말하지 않은 것과 같다
  if (profileId === null) return { family, session: { kind: "none" }, request };
  return {
    family,
    session:
      row?.sessionFamilyId === family.id
        ? { kind: "own", sessionId, profileId }
        : { kind: "other" },
    request,
  };
}

/** 이 가족의 아이를 저장해도 되는가. 초대받은 집은 지금 판의 안내에 동의해야 한다. 우리 집은 묻지 않는다. */
export async function hasFamilyConsent(
  { id, isHome }: Pick<CurrentFamily, "id" | "isHome">,
  { db = getDb() }: { db?: DbOrTx } = {},
): Promise<boolean> {
  if (isHome) return true;
  const [row] = await db
    .select({ version: max(familyConsents.noticeVersion) })
    .from(familyConsents)
    .where(eq(familyConsents.familyId, id));
  return !needsConsent(row?.version ?? null);
}

/**
 * 접근 쿠키에 담을 값. 우리 집의 첫 세대에는 v1 을 주어, 가족을 모르는 앱으로 되돌려도 코드를 다시 묻지 않게 한다. 그 밖에는 v2 다.
 */
export function issueFamilyCookie({
  familyId,
  generation,
  ...rest
}: FamilyPass & {
  keyMaterial: string;
  now: Date;
  ttlSeconds: number;
}): Promise<string> {
  const token = {
    ...rest,
    nonce: crypto.getRandomValues(new Uint8Array(NONCE_BYTES)),
  };
  return familyId === HOME_FAMILY_ID && generation === FIRST_CODE_GENERATION
    ? issueAccessToken(token)
    : issueFamilyToken({ ...token, familyId, generation });
}
