import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { E2E_DIR, PARTS, shardArgs, specFiles } from "../../scripts/e2e-shard";

describe("화면 시험 나누기", () => {
  const files = specFiles(process.cwd());
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const count = Number(
    /e2e-shard\.ts \$\{\{ matrix\.shard \}\} (\d+)/.exec(ci)?.[1],
  );

  it("모든 시험 파일이 한 묶음에 꼭 한 번 들어가고, 긴 파일은 몫이 빠짐없이 있으며, 빈 묶음이 없다", () => {
    const groups = shardArgs(files, count);
    expect(groups).toHaveLength(count);
    expect(groups.every((g) => g.length > 0)).toBe(true);
    const wanted = files.flatMap((file) => {
      const parts = PARTS[file];
      const name = `${E2E_DIR}/${file}`;
      return parts === undefined
        ? [name]
        : Array.from(
            { length: parts },
            (_, i) => `--fully-parallel --shard=${i + 1}/${parts} ${name}`,
          );
    });
    const given = groups.flatMap((g) =>
      g[0]?.startsWith("--") ? [g.join(" ")] : g,
    );
    expect(given.sort()).toEqual(wanted.sort());
    // 나누는 파일의 이름이 바뀌면 여기서 걸린다
    expect(Object.keys(PARTS).filter((f) => !files.includes(f))).toEqual([]);
  });

  it("CI 의 묶음 번호가 1 부터 나눈 수까지 빠짐없이 있다", () => {
    const listed = /shard: \[([\d, ]+)\]/.exec(ci)?.[1]?.split(",").map(Number);
    expect(listed).toEqual(Array.from({ length: count }, (_, i) => i + 1));
  });
});
