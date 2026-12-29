import { describe, expect, it } from "vitest";
import { poolUrlOf } from "@/db/pool-url";

const HOST = "aws-1-ap-northeast-2.pooler.supabase.com";

describe("데이터베이스 접속 통로", () => {
  it("풀러의 세션 통로는 트랜잭션 통로로 바꾸고 나머지는 그대로 둔다", () => {
    expect(
      poolUrlOf(`postgresql://postgres.ref:a%40b%2F@${HOST}:5432/postgres?x=1`),
    ).toBe(`postgresql://postgres.ref:a%40b%2F@${HOST}:6543/postgres?x=1`);
    expect(poolUrlOf(`postgres://postgres.ref:pw@${HOST}/postgres`)).toBe(
      `postgres://postgres.ref:pw@${HOST}:6543/postgres`,
    );
  });

  it("이미 트랜잭션 통로이거나 풀러가 아니거나 읽을 수 없으면 바꾸지 않는다", () => {
    for (const url of [
      `postgresql://postgres.ref:pw@${HOST}:6543/postgres`,
      "postgres://postgres@127.0.0.1:5432/postgres",
      "postgres://postgres:pw@db.ref.supabase.co:5432/postgres",
      "",
      "접속 문자열이 아님",
    ])
      expect(poolUrlOf(url)).toBe(url);
  });
});
