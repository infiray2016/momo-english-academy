import "server-only";

// 가족 접근 코드 해시 · 확인(10절 접근 제어, plan-p03b 파일별 값 2, C55 (5) · C57).
// argon2id 는 @node-rs/argon2 기본값(Argon2id · 19456 KiB · 2회 · 병렬 1 = OWASP 최소 권고)을 쓴다.
// Algorithm 은 const enum 이라 isolatedModules 에서 가져오지 않는다(기본값이 Argon2id 다).
import { hash, verify } from "@node-rs/argon2";
import { eq, or } from "drizzle-orm";
import {
  ACCESS_CODE_MIN_LENGTH,
  decodeAccessCodeHash,
  encodeAccessCodeHash,
  isValidAccessCode,
} from "@/core/access-token";
import {
  familyCodeLookup,
  parseFamilyCode,
  tidyCode,
} from "@/core/family/code";
import { FIRST_CODE_GENERATION } from "@/core/family/home";
import { familyStateOf } from "@/core/family/state";
import { families } from "@/db/schema/operations";
import type { DbOrTx } from "@/server/db";

export {
  ACCESS_CODE_MIN_LENGTH,
  ACCESS_CODE_PATTERN,
  isValidAccessCode,
} from "@/core/access-token";

export class AccessCodeRuleError extends Error {
  constructor() {
    super(
      `접근 코드는 영문 · 숫자 ${ACCESS_CODE_MIN_LENGTH}자 이상이어야 합니다`,
    );
    this.name = "AccessCodeRuleError";
  }
}

export class AccessNotConfiguredError extends Error {
  constructor() {
    super("ACCESS_CODE_HASH 가 없거나 풀리지 않습니다");
    this.name = "AccessNotConfiguredError";
  }
}

/** ACCESS_CODE_HASH 에 넣을 값. 꼴이 어긋나면 AccessCodeRuleError. */
export async function hashAccessCode(code: string): Promise<string> {
  if (!isValidAccessCode(code)) throw new AccessCodeRuleError();
  return encodeAccessCodeHash(await hash(code));
}

/** 코드가 ACCESS_CODE_HASH(키 재료)와 맞으면 true. 키 재료가 풀리지 않으면 AccessNotConfiguredError. */
export async function verifyAccessCode(
  code: string,
  keyMaterial: string | null,
): Promise<boolean> {
  const phc = decodeAccessCodeHash(keyMaterial);
  if (!phc) throw new AccessNotConfiguredError();
  if (!isValidAccessCode(code)) return false;
  return verify(phc, code);
}

/**
 * 직접 정하려는 코드가 우리 집의 환경 변수 코드와 같은가. 그 코드는 큰 글자와 작은 글자를 가르고 해시만 있으므로, 넣은 그대로와 모두 큰 글자 ·
 * 모두 작은 글자인 꼴을 본다. 셋을 모두 확인해 걸리는 시간이 갈리지 않게 한다.
 */
export async function isHomeEnvCode(
  typed: string,
  keyMaterial: string,
): Promise<boolean> {
  const code = tidyCode(typed);
  const matches = await Promise.all(
    [code, code.toUpperCase(), code.toLowerCase()].map((c) =>
      verifyAccessCode(c, keyMaterial),
    ),
  );
  return matches.includes(true);
}

/**
 * 넣은 코드로 들어올 가족(다른 가족 spec 설계 2, 13절 C366). 우리 집은 새 코드를 만들기 전까지 ACCESS_CODE_HASH 의 코드로, 그 밖에는 가족 줄의
 * 찾기값으로 찾는다. 틀린 코드, 거둔 초대, 기한이 지난 초대, 멈춘 집은 모두 undefined 다. 코드가 맞았는지 알 수 없게 까닭을 가르지 않고, 걸리는
 * 시간도 갈리지 않게 어느 때나 같은 일을 한다. byEnvCode 는 환경 변수의 코드로 들어온 것이고, 그때는 집 이름을 묻지 않는다(C367).
 */
export async function findFamilyByCode(
  db: DbOrTx,
  { code, keyMaterial, now }: { code: string; keyMaterial: string; now: Date },
): Promise<
  | { id: string; label: string; codeGeneration: number; byEnvCode: boolean }
  | undefined
> {
  const parsed = parseFamilyCode(code);
  const lookup = parsed && (await familyCodeLookup(parsed, keyMaterial));
  const rows = await db
    .select({
      id: families.id,
      label: families.label,
      isHome: families.isHome,
      status: families.status,
      codeLookup: families.codeLookup,
      codeGeneration: families.codeGeneration,
      inviteExpiresAt: families.inviteExpiresAt,
    })
    .from(families)
    .where(
      or(
        eq(families.isHome, true),
        lookup ? eq(families.codeLookup, lookup) : undefined,
      ),
    );
  const home = rows.find(({ isHome }) => isHome);
  const isHomeCode =
    home?.codeGeneration === FIRST_CODE_GENERATION &&
    (await verifyAccessCode(code, keyMaterial));
  const family = isHomeCode
    ? home
    : rows.find(({ codeLookup }) => lookup && codeLookup === lookup);
  if (!family) return undefined;
  const state = familyStateOf(family, now);
  if (state !== "active" && state !== "invited") return undefined;
  const { id, label, codeGeneration } = family;
  return { id, label, codeGeneration, byEnvCode: isHomeCode };
}
