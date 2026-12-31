import "server-only";

// 집이 자기 코드를 정한다(다른 가족 spec 설계 2, 13절 C367 ~ C371). 처음 시작할 때와 설정의 '우리 가족' 칸에서 바꿀 때가 함께 쓴다.
// 여기서는 지금 가족만 확인한다. 아이가 바꾸지 못하게 부모인지 보는 일은 부르는 서버 액션이 한다(설정에서는 requireParent()).
// 코드와 찾기값을 로그에 내지 않는다. DB 오류의 글에는 찾기값이 실리므로 이름과 코드만 남긴다.
import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { ACCESS_COOKIE_NAME } from "@/core/access-token";
import { familyCodeLookup, parseFamilyCode } from "@/core/family/code";
import { families } from "@/db/schema/operations";
import {
  type CodeDeps,
  countedByIp,
  type NewCookie,
} from "@/server/access/attempts";
import { isHomeEnvCode } from "@/server/access/code";
import {
  type CurrentFamily,
  currentFamily,
  issueFamilyCookie,
} from "@/server/access/family";
import { accessCookieOptions, clientIp } from "@/server/access/guard";
import { now as clockNow } from "@/server/clock";
import { getDb, type Tx } from "@/server/db";
import { dbErrorTag, isUniqueViolation } from "@/server/db/safe-error";
import { isSecureRequest } from "@/server/parent/session";

/** 화면의 글은 core/family/text 의 OWN_CODE_MESSAGE. */
export type OwnCodeOutcome =
  | { ok: true }
  | {
      ok: false;
      /** invalid 꼴이 틀림 · taken 다른 집이 쓰는 코드(틀린 횟수로 센다) · locked 여러 번 거절되어 잠김 · closed 처음 정하는 화면인데 이미 정했거나 아직 동의하지 않음. */
      reason: "invalid" | "taken" | "locked" | "closed" | "unavailable";
    };

/**
 * 찾기값을 바꾸고 세대를 늘려 그 세대를 준다. 다른 집이 쓰는 코드면 taken, 정할 때가 아니면 closed 이고 아무것도 바꾸지 않는다. isFirst 의 조건을
 * 고치는 문장에 함께 넣어, 이미 정한 코드를 부모 확인 없이 바꾸지 못하게 한다.
 */
async function saveCode(
  tx: Tx,
  familyId: string,
  lookup: string,
  { now, isFirst }: { now: Date; isFirst: boolean },
): Promise<number | "taken" | "closed"> {
  try {
    // 안쪽 거래로 감싸, 겹쳐서 되돌려져도 바깥 거래에서 거절된 횟수를 셀 수 있게 한다
    return await tx.transaction(async (inner) => {
      const [row] = await inner
        .update(families)
        .set({
          codeLookup: lookup,
          codeGeneration: sql`${families.codeGeneration} + 1`,
          ownCodeSetAt: now,
        })
        .where(
          and(
            eq(families.id, familyId),
            isFirst
              ? and(
                  eq(families.isHome, false),
                  eq(families.status, "active"),
                  isNull(families.ownCodeSetAt),
                )
              : undefined,
          ),
        )
        .returning({ generation: families.codeGeneration });
      return row?.generation ?? "closed";
    });
  } catch (error) {
    if (isUniqueViolation(error)) return "taken";
    throw error;
  }
}

/** 자기 코드를 저장하고 새 세대의 쿠키 값을 준다. 앞 코드와 링크, 앞 세대의 쿠키는 모두 통하지 않게 된다. */
async function saveOwnCode(
  { id, isHome }: CurrentFamily,
  typed: string,
  { isFirst, ...deps }: CodeDeps & { isFirst: boolean },
) {
  const code = parseFamilyCode(typed);
  if (!code) return { kind: "invalid" } as const;
  return countedByIp<NewCookie | "closed">(
    deps,
    async (tx, { keyMaterial, cookieSeconds }) => {
      if (!isHome && (await isHomeEnvCode(typed, keyMaterial)))
        return undefined;
      const lookup = await familyCodeLookup(code, keyMaterial);
      const generation = await saveCode(tx, id, lookup, {
        now: deps.now,
        isFirst,
      });
      if (generation === "taken") return undefined;
      if (generation === "closed") return generation;
      const token = await issueFamilyCookie({
        familyId: id,
        generation,
        keyMaterial,
        now: deps.now,
        ttlSeconds: cookieSeconds,
      });
      return { token, maxAgeSeconds: cookieSeconds };
    },
  );
}

/**
 * 지금 가족의 코드를 정하고, 누른 기기에 새 쿠키를 준다. 다른 기기는 다음 요청에서 나간다. 서버 액션 안에서만 부른다(쿠키를 쓴다). isFirst 는 부모
 * 화면 밖에서 처음 정할 때이고, 초대받은 집이 아직 정하지 않았을 때만 받는다.
 */
export async function setOwnCode(
  typed: unknown,
  { isFirst = false }: { isFirst?: boolean } = {},
): Promise<OwnCodeOutcome> {
  const db = getDb();
  const family = await currentFamily({ db });
  if (typeof typed !== "string") return { ok: false, reason: "invalid" };
  try {
    const result = await saveOwnCode(family, typed, {
      ip: clientIp(await headers()),
      now: clockNow(),
      db,
      isFirst,
    });
    switch (result.kind) {
      case "done":
        if (result.value === "closed") return { ok: false, reason: "closed" };
        (await cookies()).set(
          ACCESS_COOKIE_NAME,
          result.value.token,
          accessCookieOptions({
            maxAgeSeconds: result.value.maxAgeSeconds,
            secure: await isSecureRequest(),
          }),
        );
        return { ok: true };
      case "wrong":
        return { ok: false, reason: "taken" };
      case "not_configured":
        return { ok: false, reason: "unavailable" };
      default:
        return { ok: false, reason: result.kind };
    }
  } catch (error) {
    console.error(`가족 코드 정하기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}
