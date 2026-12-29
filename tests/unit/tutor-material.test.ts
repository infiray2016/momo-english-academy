// 읽기 수업의 재료 규격(core/tutor/reading/material). 기준 버전의 두 수업 파일을 글자 그대로 둔 것(tests/fixtures/tutor/baseline)으로 본다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  faultsOf,
  type PackJson,
  packItemsOf,
  readPack,
} from "@/core/tutor/reading/material";

/** 규격이 새로 요구하는 칸. 기준 버전의 파일에는 없다. */
const ADDED = { askIn: "en", revision: 1, correction: 0 } as const;
const baseline = (name: string) => ({
  ...(JSON.parse(
    readFileSync(
      join(process.cwd(), "tests/fixtures/tutor/baseline", `${name}.json`),
      "utf8",
    ),
  ) as Record<string, unknown>),
  ...ADDED,
});
/** jsonb 가 하는 것처럼 열쇠의 차례를 바꾼다(짧은 열쇠 먼저, 같으면 글자 차례). */
const reordered = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(reordered);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
      .map(([key, v]) => [key, reordered(v)]),
  );
};
const story = () => readPack(baseline("six-story"));
const firstCheck = (pack: PackJson) => {
  const item = pack.checks[0];
  if (!item) throw new Error("읽기 확인 문항이 없다");
  return item;
};

describe("읽기 수업의 재료 규격", () => {
  it.each(["six-story", "six-fact"])(
    "기준 버전의 수업 파일 %s 가 새 칸만 채우면 통과하고, 다른 칸은 하나도 버려지지 않는다",
    (name) => {
      const raw = baseline(name);
      const pack = readPack(raw);
      expect(pack).toMatchObject(raw);
      expect(faultsOf(pack)).toEqual([]);
    },
  );

  it.each(["six-story", "six-fact"])(
    "%s: 열쇠의 차례가 바뀐 재료를 읽어도 같은 글이 된다(lessons.content 는 jsonb 다)",
    (name) => {
      const raw = baseline(name);
      const mixed = reordered(raw);
      expect(JSON.stringify(mixed)).not.toBe(JSON.stringify(raw));
      expect(JSON.stringify(readPack(mixed))).toBe(
        JSON.stringify(readPack(raw)),
      );
    },
  );

  it.each(["askIn", "revision", "correction"])("%s 이 없으면 던진다", (key) => {
    const { [key]: _, ...rest } = baseline("six-story") as Record<
      string,
      unknown
    >;
    expect(() => readPack(rest)).toThrow(key);
  });

  it("영어로 묻는 수업은 읽기 확인 · 더 풀기 · 새 글의 문항마다 영어 물음이 있어야 한다", () => {
    const pack = story();
    const places = [pack.checks, pack.more, pack.newStories[0]?.items ?? []];
    for (const items of places) {
      const item = items[0];
      if (!item) throw new Error("문항이 없다");
      const askEn = item.askEn;
      delete item.askEn;
      expect(() => readPack(pack)).toThrow(item.id);
      item.askEn = askEn;
    }
    expect(() => readPack(pack)).not.toThrow();
  });

  it("우리말로 묻는 수업은 영어 물음이 없어도 된다", () => {
    const pack = story();
    pack.askIn = "ko";
    for (const item of packItemsOf(pack)) delete item.askEn;
    expect(readPack(pack).checks[0]).not.toHaveProperty("askEn");
  });

  it("새 글은 하나나 둘이다", () => {
    const pack = story();
    expect(pack.newStories).toHaveLength(2);
    expect(() =>
      readPack({ ...pack, newStories: pack.newStories.slice(0, 1) }),
    ).not.toThrow();
    expect(() => readPack({ ...pack, newStories: [] })).toThrow("newStories");
  });

  it("꼴은 맞지만 틀린 수업이 되는 재료를 잡는다", () => {
    const wrong = (change: (pack: PackJson) => void) => {
      const pack = story();
      change(pack);
      return faultsOf(pack).join("\n");
    };
    expect(
      wrong((p) => {
        firstCheck(p).id = p.checks[1]?.id ?? "";
      }),
    ).toContain("id 가 겹친다");
    expect(
      wrong((p) => {
        firstCheck(p).answerLines = ["없는-문장"];
      }),
    ).toContain("답이 든 문장이 글에 없다");
    expect(wrong((p) => p.story.paragraphs.pop())).toContain(
      "문단의 문장이 글의 문장과 다르다",
    );
    expect(
      wrong((p) => {
        const item = p.checks.find((i) => i.kind === "choose");
        if (item?.kind === "choose") item.answer = "보기에 없는 답";
      }),
    ).toContain("답이 보기에 없다");
    expect(
      wrong((p) => {
        const line = p.story.sentences[0];
        if (line) line.chunks = [["another line", "다른 줄"]];
      }),
    ).toContain("끊어 읽기를 이으면 문장과 다르다");
    expect(
      wrong((p) => {
        const item = packItemsOf(p).find((i) => i.kind === "find");
        if (item) item.answerLines = [];
      }),
    ).toContain("답 문장이 하나가 아니다");
  });

  it("틀린 수업이 되는 재료는 읽을 때 던진다", () => {
    const pack = story();
    pack.story.paragraphs.pop();
    expect(() => readPack(pack)).toThrow(pack.id);
  });
});
