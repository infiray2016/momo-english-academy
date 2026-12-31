// 보관 기간이 지난 원문 지우기의 순수 규칙과 매일 작업의 처리기(정본 5.1). DB 를 지우는 일은 tests/integration/retention.test.ts 가 본다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RECORD_KINDS } from "@/core/parent/records";
import {
  KEPT_ATTEMPT_KINDS,
  RETENTION_MONTHS_MIN,
  RetentionMonthsSchema,
  retentionCutoff,
} from "@/core/retention";
import settingsSeed from "../../seed/settings.json";

class UnauthorizedSignal extends Error {}
vi.mock("next/navigation", () => ({
  unauthorized: () => {
    throw new UnauthorizedSignal("401");
  },
}));
const erase = vi.fn();
vi.mock("@/server/retention", () => ({ eraseOldTexts: () => erase() }));

const { GET } = await import("@/app/api/cron/retention/route");

describe("지우는 기준 시각", () => {
  it("달력의 개월로 거슬러 세고, 그 달에 같은 날이 없으면 마지막 날이다", () => {
    const at = (now: string, months: number) =>
      retentionCutoff(new Date(now), months).toISOString();
    expect(at("2026-10-22T10:00:00.000Z", 12)).toBe("2025-10-22T10:00:00.000Z");
    expect(at("2028-02-29T10:00:00.000Z", 12)).toBe("2027-02-28T10:00:00.000Z");
    expect(at("2026-08-31T10:00:00.000Z", 6)).toBe("2026-02-28T10:00:00.000Z");
    expect(at("2026-01-15T00:00:00.000Z", 14)).toBe("2024-11-15T00:00:00.000Z");
  });

  it("기간은 정해 둔 범위의 정수만 받는다", () => {
    for (const bad of [
      0,
      -12,
      1,
      RETENTION_MONTHS_MIN - 1,
      12.5,
      1e9,
      Number.NaN,
      "12",
      null,
      undefined,
      [12],
    ])
      expect(RetentionMonthsSchema.safeParse(bad).success, String(bad)).toBe(
        false,
      );
    expect(RetentionMonthsSchema.parse(RETENTION_MONTHS_MIN)).toBe(
      RETENTION_MONTHS_MIN,
    );
  });

  it("시드의 설정값을 받는다", () => {
    const row = settingsSeed.settings.find(
      ({ key }) => key === "data.text_retention_months",
    );
    expect(RetentionMonthsSchema.parse(row?.value)).toBe(12);
  });

  it("남기는 시도에 아이의 글이나 답이 드는 갈래가 없다", () => {
    const withText = new Set<string>([...RECORD_KINDS, "thinkout"]);
    expect(KEPT_ATTEMPT_KINDS.filter((kind) => withText.has(kind))).toEqual([]);
  });
});

describe("매일 작업의 처리기", () => {
  const SECRET = "retention-test-secret";
  const call = (authorization?: string) =>
    GET(
      new Request("http://localhost/api/cron/retention", {
        headers: authorization === undefined ? {} : { authorization },
      }),
    );
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", SECRET);
    erase.mockReset().mockResolvedValue({ ok: true, attempts: 3 });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("비밀값이 없거나 다르면 401 이고 아무것도 지우지 않는다", async () => {
    for (const header of [undefined, "", "Bearer ", "Bearer x", SECRET])
      await expect(call(header)).rejects.toBeInstanceOf(UnauthorizedSignal);
    vi.stubEnv("CRON_SECRET", "");
    for (const header of [undefined, "Bearer ", `Bearer ${SECRET}`])
      await expect(call(header)).rejects.toBeInstanceOf(UnauthorizedSignal);
    expect(erase).not.toHaveBeenCalled();
  });

  it("비밀값이 맞으면 한 번 지우고, 지우지 못했으면 500 이다", async () => {
    const done = await call(`Bearer ${SECRET}`);
    expect([done.status, await done.json()]).toEqual([
      200,
      { ok: true, attempts: 3 },
    ]);
    expect(erase).toHaveBeenCalledTimes(1);
    erase.mockResolvedValue({ ok: false, why: "setting" });
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
  });

  it("vercel.json 이 이 주소를 하루에 한 번 부른다", () => {
    const { crons } = JSON.parse(
      readFileSync(join(import.meta.dirname, "../../vercel.json"), "utf8"),
    );
    const mine = crons.filter(
      (c: { path: string }) => c.path === "/api/cron/retention",
    );
    expect(mine).toHaveLength(1);
    // 무료 요금제는 하루 한 번까지다: 분과 시가 수 하나씩이다
    expect(mine[0].schedule).toMatch(/^\d+ \d+ \* \* \*$/);
  });
});
