// 열두 단계 모두에서 단계 값이 채워진 안내문이 만들어진다(읽기 수업을 앱으로 AC-R16). 화면까지 보는 이름 검사는 tutor-no-names 가 맡고, 여기에서는 엔진과 안내문의 코드만 본다.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  areaOf,
  contentOf,
  sourceFor,
  systemFor,
} from "../fixtures/tutor/engine/seed-lesson";

describe("어느 단계에서나", () => {
  it.each(Array.from({ length: 12 }, (_, i) => i + 1))(
    "%i단계: 단계 값이 채워진 안내문이 만들어진다",
    (level) => {
      const content = { ...contentOf("six-story"), level, unit: 1 };
      const { cefr, sentenceMaxWords } = areaOf(content);
      const source = sourceFor(content);
      const system = systemFor(source);
      expect(system).toContain(`- 단계: ${level}단계(CEFR ${cefr})`);
      expect(system).toContain(
        `영어 한 문장은 ${sentenceMaxWords}낱말을 넘지 않는다`,
      );
      expect(system + source.startText).not.toMatch(/\{\{|undefined|NaN/);
    },
  );
});

it("엔진과 안내문의 코드에 수업의 이름과 단계의 숫자가 없다", () => {
  const files = ["src/core/tutor/reading", "src/server/tutor/prompts"]
    .map((dir) => join(process.cwd(), dir))
    .flatMap((dir) => readdirSync(dir).map((name) => join(dir, name)));
  const names = (["six-story", "six-fact"] as const)
    .map(contentOf)
    .flatMap(({ id, titleKo, story }) => [id, titleKo, story.title]);
  for (const file of files) {
    const code = readFileSync(file, "utf8");
    expect(code, file).not.toMatch(/\d+\s*단계|level\s*[=!<>]==?\s*\d/);
    for (const name of names)
      expect(code.includes(name), `${file}: ${name}`).toBe(false);
  }
});
