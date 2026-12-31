// 통합 시험의 기본 기기: 우리 집의 접근 쿠키(v1)만 있는 기기(13절 C366). 집의 아이를 읽는 함수는 모두 지금 요청의 쿠키로 가족을 정하는데, 시험에는
// 요청이 없다. 시험 파일이 next/headers 를 스스로 바꾸면 그쪽이 앞선다. vitest.config.ts 의 setupFiles 가 시험 파일마다 먼저 돌린다.
// 서버 모듈을 가져오지 않는다 — 여기서 먼저 불러온 모듈은 시험 파일의 vi.mock 이 닿지 않는다.
import { randomBytes } from "node:crypto";
import { vi } from "vitest";
import { ACCESS_COOKIE_NAME, issueAccessToken } from "@/core/access-token";

/** 시험이 시계를 어디에 두어도 만료되지 않게 넉넉히 준다(기술 값). */
const TTL_SECONDS = 10 * 365 * 86_400;
const NONCE_BYTES = 16;

process.env.ACCESS_CODE_HASH ||= randomBytes(24).toString("base64url");

/** 우리 집 기기의 cookies(). next/headers 를 스스로 바꾸는 시험도 쓴다. */
export async function homeCookies() {
  const value = await issueAccessToken({
    // 시험이 값을 비우면 서명할 열쇠가 없으므로 아무 값으로 만든다(통하지 않는 쿠키가 된다)
    keyMaterial: process.env.ACCESS_CODE_HASH || "none",
    now: new Date(),
    ttlSeconds: TTL_SECONDS,
    nonce: new Uint8Array(randomBytes(NONCE_BYTES)),
  });
  return {
    get: (name: string) =>
      name === ACCESS_COOKIE_NAME ? { name, value } : undefined,
  };
}

vi.mock("next/headers", () => ({
  cookies: homeCookies,
  headers: async () => new Headers(),
}));
