// 수업은 파일만 넣으면 열린다(읽기 수업을 앱으로 FR-11 · AC-R16). 엔진 · 안내문 · 화면의 코드에 수업의 이름이나 단계의 숫자를 적으면 여기서 걸린다.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { PackJson } from "@/core/tutor/reading/material";

const CODE = [
  "src/core/tutor",
  "src/server/tutor",
  "src/components/tutor",
  "src/app/api/tutor",
  "src/server/lesson-list/tutor.ts",
];
const LESSONS = ["seed/tutor", "tests/fixtures/tutor/reading"];

const filesIn = (path: string): string[] =>
  statSync(path).isDirectory()
    ? readdirSync(path).flatMap((name) => filesIn(join(path, name)))
    : [path];
const code = CODE.flatMap(filesIn).map((path) => ({
  path,
  text: readFileSync(path, "utf8"),
}));
const packs = LESSONS.flatMap(filesIn)
  .filter((path) => path.endsWith(".json"))
  .map((path) => JSON.parse(readFileSync(path, "utf8")) as PackJson);

/** 코드에서 이 꼴이 나온 자리. 'src/…:줄 찾은 글' */
const placesOf = (pattern: RegExp) =>
  code.flatMap(({ path, text }) =>
    text
      .split("\n")
      .flatMap((line, i) =>
        (line.match(pattern) ?? []).map((hit) => `${path}:${i + 1} ${hit}`),
      ),
  );

it("AC-R16 엔진 · 안내문 · 화면의 코드에 수업의 이름이 없다", () => {
  const names = packs.flatMap((p) => [
    p.id,
    p.titleKo,
    p.story.title,
    ...p.newStories.map((n) => n.story.title),
  ]);
  // 폴더가 옮겨져 아무것도 보지 않게 되면 알린다
  expect(code.length).toBeGreaterThan(50);
  expect(packs.length).toBeGreaterThanOrEqual(3);
  expect(names.every((name) => name.length > 3)).toBe(true);
  const found = code.flatMap(({ path, text }) =>
    names.filter((name) => text.includes(name)).map((name) => [path, name]),
  );
  expect(found).toEqual([]);
});

it("AC-R16 엔진 · 안내문 · 화면의 코드에 단계의 숫자가 없다", () => {
  expect(placesOf(/\d+\s?단계/g)).toEqual([]);
  expect(placesOf(/\blevel\b\s*(?:[=!]==?|[<>]=?|:)\s*["'`]?\d+/gi)).toEqual(
    [],
  );
  // 단계 값은 단계 규격(seed/level-specs.json)에서 온다
  expect(placesOf(/\b(?:Pre-A1|A1|A2|B1)\b/g)).toEqual([]);
});
