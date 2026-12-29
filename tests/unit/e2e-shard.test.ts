import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shardFiles, specFiles } from "../../scripts/e2e-shard";

describe("화면 시험 나누기", () => {
  const files = specFiles(process.cwd());
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const count = Number(
    /e2e-shard\.ts \$\{\{ matrix\.shard \}\} (\d+)/.exec(ci)?.[1],
  );

  it("모든 시험 파일이 한 묶음에 꼭 한 번 들어가고 빈 묶음이 없다", () => {
    const groups = shardFiles(files, count);
    expect(groups.flat().sort()).toEqual(files);
    expect(groups.every((g) => g.length > 0)).toBe(true);
  });

  it("CI 의 묶음 번호가 1 부터 나눈 수까지 빠짐없이 있다", () => {
    const listed = /shard: \[([\d, ]+)\]/.exec(ci)?.[1]?.split(",").map(Number);
    expect(listed).toEqual(Array.from({ length: count }, (_, i) => i + 1));
  });
});
