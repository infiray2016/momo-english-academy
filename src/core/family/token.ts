// 접근 쿠키 v2 — 어느 가족의 몇 번째 코드로 들어왔는지를 담는다(다른 가족 spec 설계 3, 13절 C366).
// 순수 함수다. proxy 에서도 부르므로 Web Crypto 만 쓰고 server-only 를 두지 않는다. 시각 · 난수는 인자로 받는다.
// 쿠키에는 가족 id 와 세대만 넣는다. 별명 · 아이 이름 · 코드는 넣지 않는다(NFR-3).
import {
  fromBase64Url,
  toBase64Url,
  verifyAccessToken,
} from "@/core/access-token";
import { FIRST_CODE_GENERATION, HOME_FAMILY_ID } from "@/core/family/home";

export const FAMILY_TOKEN_VERSION = "v2";
/** HKDF info. ACCESS_CODE_HASH 하나에서 용도마다 다른 열쇠를 뽑는다(v1 쿠키 · IP 해시 · 부모 세션의 용도와도 다르다). */
export const FAMILY_KEY_INFO = {
  cookie: "momo/access-cookie/v2",
  code: "momo/family-code/v1",
  recovery: "momo/family-recovery/v1",
  setup: "momo/family-setup-device/v1",
} as const;
type FamilyKeyInfo = (typeof FAMILY_KEY_INFO)[keyof typeof FAMILY_KEY_INFO];

/** 쿠키가 말하는 가족. 지금 세대인지, 멈추지 않았는지는 가족 줄을 읽는 쪽이 본다(state.ts). */
export type FamilyPass = { familyId: string; generation: number };

const MS_PER_SECOND = 1000;
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const FAMILY_ID = new RegExp(`^${UUID}$`);
/** v2.<만료 초>.<가족 id>.<세대>.<난수>.<서명>. 첫 묶음이 서명한 몸통이다. */
const TOKEN = new RegExp(
  `^(${FAMILY_TOKEN_VERSION}\\.(\\d+)\\.(${UUID})\\.([1-9]\\d*)\\.[A-Za-z0-9_-]+)\\.([A-Za-z0-9_-]+)$`,
);

const encoder = new TextEncoder();
const keyCache = new Map<string, Promise<CryptoKey>>();

// access-token.ts 의 hmacKey 와 같은 방법이다(그 함수는 내보내지 않는다).
function hmacKey(keyMaterial: string, info: FamilyKeyInfo): Promise<CryptoKey> {
  if (!keyMaterial) throw new RangeError("열쇠 재료가 비었습니다");
  const cacheKey = `${info}\u0000${keyMaterial}`;
  let key = keyCache.get(cacheKey);
  if (!key) {
    key = (async () => {
      const base = await crypto.subtle.importKey(
        "raw",
        encoder.encode(keyMaterial),
        "HKDF",
        false,
        ["deriveKey"],
      );
      return crypto.subtle.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: new Uint8Array(0),
          info: encoder.encode(info),
        },
        base,
        { name: "HMAC", hash: "SHA-256", length: 256 },
        false,
        ["sign", "verify"],
      );
    })();
    keyCache.set(cacheKey, key);
  }
  return key;
}

/** base64url(HMAC-SHA256). 쿠키의 서명과 코드의 찾기값(code.ts)이 쓴다. */
export async function familyHmac(
  text: string,
  keyMaterial: string,
  info: FamilyKeyInfo,
): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(keyMaterial, info),
    encoder.encode(text),
  );
  return toBase64Url(new Uint8Array(signature));
}

/** v2 쿠키 값. 가족 id 나 세대의 꼴이 틀리면 만들지 않고 RangeError 를 던진다. */
export async function issueFamilyToken({
  keyMaterial,
  familyId,
  generation,
  now,
  ttlSeconds,
  nonce,
}: FamilyPass & {
  keyMaterial: string;
  now: Date;
  ttlSeconds: number;
  nonce: Uint8Array;
}): Promise<string> {
  if (!FAMILY_ID.test(familyId))
    throw new RangeError("가족 id 의 꼴이 틀렸습니다");
  if (!Number.isSafeInteger(generation) || generation < FIRST_CODE_GENERATION)
    throw new RangeError("코드 세대의 꼴이 틀렸습니다");
  const body = [
    FAMILY_TOKEN_VERSION,
    Math.floor(now.getTime() / MS_PER_SECOND) + ttlSeconds,
    familyId,
    generation,
    toBase64Url(nonce),
  ].join(".");
  return `${body}.${await familyHmac(body, keyMaterial, FAMILY_KEY_INFO.cookie)}`;
}

/**
 * 쿠키를 읽는다. 서명이 맞고 만료되지 않았으면 가족과 세대, 아니면 null. v1 쿠키는 우리 집의 첫 세대로 읽어, 우리 집 기기가 코드를 다시
 * 넣지 않게 한다. 서명 비교는 crypto.subtle.verify(상수 시간)다.
 */
export async function readFamilyToken(
  token: string | null | undefined,
  { keyMaterial, now }: { keyMaterial: string | null; now: Date },
): Promise<FamilyPass | null> {
  if (!token || !keyMaterial) return null;
  const match = TOKEN.exec(token);
  if (!match) {
    return (await verifyAccessToken(token, { keyMaterial, now }))
      ? { familyId: HOME_FAMILY_ID, generation: FIRST_CODE_GENERATION }
      : null;
  }
  const [, body, expires, familyId, generationText, signatureText] = match;
  if (Number(expires) <= Math.floor(now.getTime() / MS_PER_SECOND)) return null;
  const generation = Number(generationText);
  if (!Number.isSafeInteger(generation)) return null;
  const signature = fromBase64Url(signatureText);
  if (!signature) return null;
  const valid = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(keyMaterial, FAMILY_KEY_INFO.cookie),
    signature,
    encoder.encode(body),
  );
  return valid ? { familyId, generation } : null;
}
