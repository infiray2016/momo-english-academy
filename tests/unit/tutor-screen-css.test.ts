// 수업의 모양이 앱의 다른 화면에 닿지 않는지 본다. 수업의 CSS 는 레이어 밖이라, 가두지 않은 줄 하나가 앱 전체를 이긴다.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(process.cwd(), "src/components/tutor");
const files = readdirSync(DIR, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".css"))
  .map((name) => ({ name, css: readFileSync(join(DIR, name), "utf8") }));

/** 주석과 글자열을 걷은 CSS 의 맨 바깥 규칙(머리 · 몸). */
function rulesOf(css: string): { head: string; body: string }[] {
  const text = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"[^"]*"|'[^']*'/g, '""');
  const rules: { head: string; body: string }[] = [];
  let depth = 0;
  let from = 0;
  let open = 0;
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === "{") {
      if (depth === 0) open = at;
      depth += 1;
    } else if (text[at] === "}") {
      depth -= 1;
      if (depth > 0) continue;
      rules.push({
        head: text.slice(from, open).trim(),
        body: text.slice(open + 1, at),
      });
      from = at + 1;
    }
  }
  expect(depth).toBe(0);
  expect(text.slice(from).trim()).toBe("");
  return rules;
}
const ROOTS = [".tutor-app", ":where(.tutor-app)"];

describe("수업의 모양은 수업의 뿌리 안에만 닿는다", () => {
  it("볼 파일이 있다", () => {
    expect(files.length).toBeGreaterThan(0);
  });
  it.each(files)(
    "$name 의 맨 바깥에는 뿌리와 움직임의 이름뿐이다",
    ({ css }) => {
      for (const { head } of rulesOf(css))
        if (!/^@keyframes tutor-[\w-]+$/.test(head))
          expect(ROOTS).toContain(head);
    },
  );
  it.each(files)(
    "$name 은 문서(:root · html · body)를 바꾸지 않는다",
    ({ css }) => {
      for (const { body } of rulesOf(css))
        expect(body).not.toMatch(
          /(^|[\s,{}>+~(])(:root|html|body)(?![\w-])(?=[^;{}]*\{)/,
        );
    },
  );
  it.each(files)(
    "$name 이 부르는 움직임은 모두 제 이름(tutor-)이다",
    ({ css }) => {
      const made = files.flatMap((f) =>
        [...f.css.matchAll(/@keyframes ([\w-]+)/g)].map(([, name]) => name),
      );
      const used = [
        ...css.matchAll(/animation(?:-name)?:\s*([^;]+);/g),
      ].flatMap(
        ([, value = ""]) =>
          value.match(/[a-z][a-z-]*-[a-z0-9-]+|[a-z]+/g) ?? [],
      );
      const own = used.filter((word) => word.startsWith("tutor-"));
      for (const name of own) expect(made).toContain(name);
      // 접두가 없는 이름을 부르면 앱의 움직임을 부르거나 아무것도 움직이지 않는다
      const short = made.map((name) => name?.replace(/^tutor-/, ""));
      for (const word of used) expect(short).not.toContain(word);
    },
  );
  it("뿌리는 화면을 덮는 제 자리를 갖는다. 문서의 넘침이나 높이에 기대지 않는다", () => {
    const root = files
      .flatMap(({ css }) => rulesOf(css))
      .find(({ head }) => head === ".tutor-app");
    expect(root?.body).toMatch(/position:\s*fixed/);
    expect(root?.body).toMatch(/inset:\s*0/);
    expect(root?.body).toMatch(/overflow:\s*hidden/);
  });
});
