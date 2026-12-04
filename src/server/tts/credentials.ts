import "server-only";
// Google 인증 값 읽기 · 접근 토큰(읽어 주기 AI 음성 spec 설계 9 · plan 정한 것 6 · '서버 인증 값', 13절 C224 보완 · C228 · C255).
// 인증 값은 서버 환경 변수 GOOGLE_TTS_CREDENTIALS(서비스 계정 JSON 키 파일 내용 그대로) 하나에서만 읽는다. 새 꾸러미 없이 개인 키로
// JWT(RS256, node:crypto)를 서명해 접근 토큰을 받고, 인스턴스 메모리에 수명 동안 둔다.
// 인증 값 · 토큰 · 서명 글은 답 · 기록 · 함수 로그 · 오류 글 어디에도 내지 않는다(오류는 갈래 이름만, AC-28k · AC-N32).
import { createHash, createSign } from "node:crypto";
import { z } from "zod";

/** 인증 값 환경 변수 이름(plan '서버 인증 값'). */
export const GOOGLE_TTS_CREDENTIALS_ENV = "GOOGLE_TTS_CREDENTIALS";
/** 가짜 Google 주소 환경 변수 이름(통합 · e2e). VERCEL_ENV 가 없을 때만 읽는다. */
export const GOOGLE_TTS_BASE_URL_ENV = "GOOGLE_TTS_BASE_URL";

/** text:synthesize 에 필요한 OAuth 범위(Google 규약 값 — 참조 쪽의 범위 하나). */
const OAUTH_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
/** JWT 주장의 수명(초). Google 이 받는 가장 긴 값이다(Google 규약 값). */
const ASSERTION_LIFETIME_SECONDS = 3600;
/** 토큰이 끝나기 이만큼 앞에서 새로 받는다(ms). Google 인증 꾸러미의 기본 갱신 여유와 같다(Google 규약 값). */
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;
const MS_PER_SECOND = 1000;

export type TtsEnv = Readonly<Record<string, string | undefined>>;

/** 서비스 계정 키에서 쓰는 칸 셋. 나머지 칸은 읽지 않는다. */
export type TtsCredentials = Readonly<{
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}>;

const ServiceAccountSchema = z.object({
  client_email: z.string().min(1),
  private_key: z.string().min(1),
  token_uri: z.url({ protocol: /^https?$/ }),
});

/**
 * 환경 변수에서 인증 값을 읽는다. 없거나 비었거나 JSON · 칸이 틀리면 null 이다(끝점은 '쉬는 중'으로 답하고 수업은 기기 음성으로 간다).
 * 까닭은 돌려주지 않는다(값 조각이 오류 글에 섞이지 않게).
 */
export function readTtsCredentials(env: TtsEnv): TtsCredentials | null {
  const raw = env[GOOGLE_TTS_CREDENTIALS_ENV]?.trim();
  if (!raw) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = ServiceAccountSchema.safeParse(json);
  if (!parsed.success) return null;
  return {
    clientEmail: parsed.data.client_email,
    privateKey: parsed.data.private_key,
    tokenUri: parsed.data.token_uri,
  };
}

/** 가짜 Google 주소(배포 밖에서만). 배포(VERCEL_ENV 있음)에서는 늘 없음이다(`src/server/ai/client.ts` 와 같은 꼴). */
export function fakeGoogleBaseOf(env: TtsEnv): string | undefined {
  if (env.VERCEL_ENV) return undefined;
  const base = env[GOOGLE_TTS_BASE_URL_ENV]?.trim();
  return base ? base.replace(/\/+$/, "") : undefined;
}

/** 토큰을 받는 주소: 가짜 Google 이 있으면 그 '/token', 아니면 키 파일의 token_uri. */
export function tokenUrlOf(creds: TtsCredentials, env: TtsEnv): string {
  const fake = fakeGoogleBaseOf(env);
  return fake === undefined ? creds.tokenUri : `${fake}/token`;
}

const base64url = (input: string | Buffer) =>
  Buffer.from(input).toString("base64url");

/** 서명한 JWT 주장(RS256). 개인 키가 틀리면 던진다(부르는 쪽이 'account' 갈래로 가른다). */
export function signedAssertion(
  creds: TtsCredentials,
  { audience, nowMs }: { audience: string; nowMs: number },
): string {
  const iat = Math.floor(nowMs / MS_PER_SECOND);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: OAUTH_SCOPE,
      aud: audience,
      iat,
      exp: iat + ASSERTION_LIFETIME_SECONDS,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${base64url(signer.sign(creds.privateKey))}`;
}

/** 토큰 받기 실패의 갈래(합성 실패 갈래와 같은 이름 — 'AI 음성 쉬는 중' 셈이 같은 규칙으로 본다). */
export type TokenFailure =
  | "timeout"
  | "connection"
  | "server"
  | "limit"
  | "account";

export type TokenResult =
  | { ok: true; token: string; fresh: boolean }
  | { ok: false; failure: TokenFailure };

const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});

type TokenCache = { signature: string; token: string; expiresAtMs: number };
let tokenCache: TokenCache | undefined;

/** 시험이 인스턴스 메모리를 비울 때 쓴다. */
export function resetTtsTokenCache(): void {
  tokenCache = undefined;
}

/** 캐시 열쇠: 키 · 주소가 바뀌면 새 토큰을 받는다. 키 내용은 해시로만 둔다. */
function signatureOf(creds: TtsCredentials, tokenUrl: string): string {
  return createHash("sha256")
    .update(JSON.stringify([creds.clientEmail, creds.privateKey, tokenUrl]))
    .digest("hex");
}

const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR_MIN = 500;

function failureOfStatus(status: number): TokenFailure {
  if (status === HTTP_TOO_MANY) return "limit";
  if (status >= HTTP_SERVER_ERROR_MIN) return "server";
  // 400(invalid_grant 등) · 401 · 403: 키 · 계정 쪽 문제다
  return "account";
}

/**
 * 접근 토큰. 인스턴스 메모리에 있고 갱신 여유 밖이면 그것을, 아니면 새로 받는다(fresh 참). 실패는 갈래만 돌려준다.
 * timeoutMs 는 부르는 쪽이 설정값(tts.timeout_ms)에서 넘긴다.
 */
export async function accessTokenOf(
  creds: TtsCredentials,
  {
    env,
    fetch,
    nowMs,
    timeoutMs,
  }: {
    env: TtsEnv;
    fetch: typeof globalThis.fetch;
    nowMs: number;
    timeoutMs: number;
  },
): Promise<TokenResult> {
  const tokenUrl = tokenUrlOf(creds, env);
  const signature = signatureOf(creds, tokenUrl);
  if (
    tokenCache &&
    tokenCache.signature === signature &&
    nowMs < tokenCache.expiresAtMs - TOKEN_REFRESH_MARGIN_MS
  ) {
    return { ok: true, token: tokenCache.token, fresh: false };
  }
  let assertion: string;
  try {
    assertion = signedAssertion(creds, { audience: creds.tokenUri, nowMs });
  } catch {
    return { ok: false, failure: "account" };
  }
  let response: Response;
  try {
    response = await fetch(tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    return {
      ok: false,
      failure:
        error instanceof Error && error.name === "TimeoutError"
          ? "timeout"
          : "connection",
    };
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: false, failure: failureOfStatus(response.status) };
  }
  let parsed: z.infer<typeof TokenResponseSchema>;
  try {
    parsed = TokenResponseSchema.parse(await response.json());
  } catch {
    return { ok: false, failure: "server" };
  }
  tokenCache = {
    signature,
    token: parsed.access_token,
    expiresAtMs: nowMs + parsed.expires_in * MS_PER_SECOND,
  };
  return { ok: true, token: parsed.access_token, fresh: true };
}
