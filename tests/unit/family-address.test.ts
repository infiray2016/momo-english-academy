// 보낼 링크의 주소(다른 가족 spec 설계 2): 운영 배포에서만 정식 주소로 고정한다. 주소는 지어낸 값이다.
import { describe, expect, it } from "vitest";
import { linkAddress } from "@/server/family/address";

const OPENED = "https://academy-git-main.example";
const OFFICIAL = "academy.example";

describe("링크의 주소", () => {
  it("운영 배포에서는 어느 주소로 열었든 정식 주소다", () => {
    const env = {
      VERCEL_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: OFFICIAL,
    };
    for (const origin of [OPENED, null])
      expect(linkAddress(origin, env)).toBe("https://academy.example");
  });

  it("프리뷰 · 로컬이거나 정식 주소의 값이 없으면 지금 연 주소다", () => {
    for (const env of [
      // Vercel 은 프리뷰에도 정식 주소를 넣어 준다
      { VERCEL_ENV: "preview", VERCEL_PROJECT_PRODUCTION_URL: OFFICIAL },
      { VERCEL_ENV: "production" },
      { VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: " " },
      {},
    ])
      expect(linkAddress(OPENED, env)).toBe(OPENED);
    expect(linkAddress(null, {})).toBeNull();
  });
});
