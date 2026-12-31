// 가족 코드와 PIN 복구 코드(다른 가족 spec 설계 2 · 6, 13절 C366). 순수 함수다. 난수 바이트는 인자로 받는다.
// 코드는 만든 때 한 번만 보이고 데이터베이스에는 찾기값(HMAC)만 둔다. 코드를 로그와 오류 글에 내지 않는다.
// 우리 집이 쓰던 접근 코드(ACCESS_CODE_HASH)는 꼴이 다르고 큰 글자와 작은 글자를 가르므로 여기서 다듬지 않는다.
import { FAMILY_KEY_INFO, familyHmac } from "@/core/family/token";

/** 헷갈리는 글자(0 · O · 1 · I · L)를 뺀 글자 31개. */
export const FAMILY_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
/** 31개에서 12자(약 59비트). 보안 고정 규칙이라 설정값이 아니다. */
export const FAMILY_CODE_LENGTH = 12;
/** 코드 하나에 넘길 난수 바이트 수. 버려지는 바이트(256개 가운데 8개)가 있어도 남을 만큼이다. */
export const FAMILY_CODE_RANDOM_BYTES = 64;

const GROUP = /.{4}(?=.)/g;
/** 빈칸 · 줄표 · 눈에 보이지 않는 글자. */
const SEPARATORS = /[\s\p{Pd}\p{Cf}\u2212]/gu;
const CODE = new RegExp(`^[${FAMILY_CODE_ALPHABET}]{${FAMILY_CODE_LENGTH}}$`);
/** 이 값부터의 바이트는 버린다. 남기면 앞쪽 글자가 더 자주 나온다. */
const FAIR_LIMIT = 256 - (256 % FAMILY_CODE_ALPHABET.length);

/** 다듬어진 코드(큰 글자 12자, 줄표 없음). 가족 코드와 복구 코드가 같은 꼴이다. */
export type FamilyCode = string & { readonly __familyCode: true };

/** 난수 바이트로 코드를 만든다. 쓸 수 있는 바이트가 모자라면 RangeError. */
export function makeFamilyCode(randomBytes: Uint8Array): FamilyCode {
  const chars = [...randomBytes]
    .filter((byte) => byte < FAIR_LIMIT)
    .slice(0, FAMILY_CODE_LENGTH)
    .map((byte) => FAMILY_CODE_ALPHABET[byte % FAMILY_CODE_ALPHABET.length]);
  if (chars.length < FAMILY_CODE_LENGTH)
    throw new RangeError("코드를 만들 난수 바이트가 모자랍니다");
  return chars.join("") as FamilyCode;
}

/** 넣은 글을 다듬는다. 작은 글자 · 전각 글자 · 빈칸 · 줄표를 맞춰 주고, 코드의 꼴이 아니면 null. */
export function parseFamilyCode(typed: string): FamilyCode | null {
  const code = typed.normalize("NFKC").replace(SEPARATORS, "").toUpperCase();
  return CODE.test(code) ? (code as FamilyCode) : null;
}

/** 네 자씩 끊은 꼴. */
export const formatFamilyCode = (code: FamilyCode) =>
  code.replace(GROUP, "$&-");

/** 가족 코드의 찾기값. keyMaterial 은 accessKeyMaterial(env)의 값이다. */
export const familyCodeLookup = (code: FamilyCode, keyMaterial: string) =>
  familyHmac(code, keyMaterial, FAMILY_KEY_INFO.code);

/** PIN 복구 코드의 찾기값. 가족 코드의 찾기값과 용도가 달라 서로 바꿔 쓸 수 없다. */
export const recoveryCodeLookup = (code: FamilyCode, keyMaterial: string) =>
  familyHmac(code, keyMaterial, FAMILY_KEY_INFO.recovery);
