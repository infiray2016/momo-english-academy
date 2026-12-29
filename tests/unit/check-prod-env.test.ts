import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  allAnswered,
  checkProdEnv,
  migrationCountOf,
  missingKeys,
  PROD_CHECKS,
  type ProdCheck,
  settingKeysOf,
} from "../../scripts/check-prod-env";

const SECRET = "postgres://user:very-secret@host/db";
const PROD = { VERCEL_ENV: "production", DATABASE_URL: SECRET };
const yes: ProdCheck = { name: "가", run: () => true };
const no: ProdCheck = { name: "나", run: async () => false };
const throws: ProdCheck = {
  name: "다",
  run: () => {
    throw new Error(`닿지 않음 ${SECRET}`);
  },
};

describe("운영 빌드 확인(scripts/check-prod-env.ts)", () => {
  it("운영 배포가 아니면 아무것도 부르지 않고 0 으로 끝난다", async () => {
    let calls = 0;
    const counted: ProdCheck = {
      name: "셈",
      run: () => {
        calls += 1;
        return false;
      },
    };
    for (const VERCEL_ENV of [undefined, "preview", "development"])
      expect(await checkProdEnv({ VERCEL_ENV }, [counted])).toEqual({
        code: 0,
        lines: [],
      });
    expect(calls).toBe(0);
  });

  it("모두 예면 0, 하나라도 아니요거나 던지면 1 이고 값과 오류 원문을 적지 않는다", async () => {
    expect(await checkProdEnv(PROD, [yes])).toEqual({
      code: 0,
      lines: ["운영 확인: 가 예"],
    });
    const failed = await checkProdEnv(PROD, [yes, no, throws]);
    expect(failed.code).toBe(1);
    expect(failed.lines).toEqual([
      "운영 확인: 가 예",
      "운영 확인: 나 아니요",
      "운영 확인: 다 아니요",
    ]);
    expect(failed.lines.join("\n")).not.toContain("secret");
  });

  it("한 번 실패해도 다시 해서 되면 예다", async () => {
    let n = 0;
    const flaky: ProdCheck = {
      name: "라",
      run: () => {
        n += 1;
        return n > 1;
      },
    };
    expect((await checkProdEnv(PROD, [flaky])).code).toBe(0);
  });

  it("값이 하나도 없으면 바깥을 부르지 않는 넷이 모두 아니요다", async () => {
    const result = await checkProdEnv({ VERCEL_ENV: "production" });
    expect(result.code).toBe(1);
    expect(result.lines.filter((l) => l.endsWith("아니요"))).toHaveLength(
      PROD_CHECKS.length - 1,
    );
  });

  it("시각 당기기가 들어 있으면 아니요다", async () => {
    const shift = PROD_CHECKS.filter((c) => c.name.startsWith("시각"));
    const env = { VERCEL_ENV: "production", CLOCK_SHIFT_DAYS: "3" };
    expect((await checkProdEnv(env, shift)).code).toBe(1);
  });

  it("마이그레이션 수는 drizzle 폴더의 파일 수와 같다", () => {
    expect(migrationCountOf(".")).toBe(
      readdirSync("drizzle").filter((f) => f.endsWith(".sql")).length,
    );
  });

  it("시드의 설정 키가 DB 에 하나라도 없으면 그 키를 돌려준다(12-29 첫 배포 전에 19개가 빠져 있었다)", () => {
    const needed = settingKeysOf(".");
    expect(needed).toContain("ai.down_failure_gap_seconds");
    expect(new Set(needed).size).toBe(needed.length);
    expect(missingKeys(needed, [...needed, "더.있는.키"])).toEqual([]);
    expect(missingKeys(["가", "나", "다"], ["나"])).toEqual(["가", "다"]);
  });

  it("답이 오지 않는 질의가 하나라도 있으면 정한 시간 뒤에 거짓이다", async () => {
    const done = Promise.resolve(1);
    const never = new Promise<never>(() => {});
    expect(await allAnswered([done, done], 50)).toBe(true);
    expect(await allAnswered([done, never], 50)).toBe(false);
    expect(await allAnswered([done, Promise.reject(new Error("x"))], 50)).toBe(
      false,
    );
  });

  it("한꺼번에 보낸 질의를 확인 목록에 두고, 주소가 없으면 아니요다", async () => {
    const burst = PROD_CHECKS.find((c) => c.name === "한꺼번에 보낸 질의");
    expect(await burst?.run({})).toBe(false);
  });
});
