// 집의 아이를 읽는 곳은 src/server/profile/index.ts 하나다(여러 자녀 spec NFR-3 · 설계 9 (2), AC-12). 그 밖의 파일이 profiles 표를 그 표의 id 로
// 조건을 걸지 않고 읽으면 아이가 둘인 집에서 아무 아이나 읽으므로 막는다. 한 줄로 이어 쓰지 않은 질의는 따라가지 못해 위반으로 센다(닫힌 쪽).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const REPO_ROOT = join(import.meta.dirname, "../..");
const HOUSEHOLD_FILE = "src/server/profile/index.ts";
const TABLE = "profiles";
/** 글로 쓴 SQL 의 `from profiles`(표 이름 또는 `${profiles}` 자리). */
const RAW_READ = /\b(?:from|join)\s+(?:"?profiles"?\b|\$\{[^}]*\bprofiles\})/i;

function sourceFiles(path: string): string[] {
  if (statSync(join(REPO_ROOT, path)).isFile())
    return /\.tsx?$/.test(path) ? [path] : [];
  return readdirSync(join(REPO_ROOT, path)).flatMap((name) =>
    sourceFiles(`${path}/${name}`),
  );
}

/** 이 파일에서 profiles 표를 부르는 이름들(다른 이름으로 가져온 것 포함). */
function tableNames(source: ts.SourceFile): Set<string> {
  const names = new Set([TABLE]);
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const { name, propertyName } of bindings.elements)
      if (propertyName?.text === TABLE) names.add(name.text);
  }
  return names;
}

/** 조건 없이 profiles 를 읽는 곳(`경로:줄`). */
function unscopedReads(path: string, text: string): string[] {
  const source = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const names = tableNames(source);
  const isTable = (node: ts.Node | undefined): boolean =>
    node !== undefined &&
    ((ts.isIdentifier(node) && names.has(node.text)) ||
      (ts.isPropertyAccessExpression(node) && node.name.text === TABLE));
  const found: string[] = [];
  const report = (node: ts.Node) => {
    const { line } = source.getLineAndCharacterOfPosition(
      node.getStart(source),
    );
    found.push(`${path}:${line + 1}`);
  };
  /** `.from(profiles)` 뒤에 이어진 부르기 가운데 profiles.id 를 보는 where 가 있는가. */
  const scopedAfter = (from: ts.CallExpression): boolean => {
    let node: ts.Node = from;
    while (
      ts.isPropertyAccessExpression(node.parent) &&
      ts.isCallExpression(node.parent.parent) &&
      node.parent.parent.expression === node.parent
    ) {
      const call: ts.CallExpression = node.parent.parent;
      if (
        node.parent.name.text === "where" &&
        [...names].some((name) =>
          new RegExp(`\\b${name}\\.id\\b`).test(
            call.arguments.map((a) => a.getText(source)).join(),
          ),
        )
      )
        return true;
      node = call;
    }
    return false;
  };
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "from" &&
      isTable(node.arguments[0]) &&
      !scopedAfter(node)
    )
      report(node.expression.name);
    // db.query.profiles.findFirst() 꼴
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === TABLE &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "query"
    )
      report(node.name);
    if (
      (ts.isTemplateLiteral(node) || ts.isStringLiteral(node)) &&
      RAW_READ.test(node.getText(source))
    )
      report(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("집의 아이를 읽는 곳은 하나다(AC-12)", () => {
  it("src/server/profile/index.ts 밖에서 조건 없이 profiles 를 읽는 코드가 없다", () => {
    const files = sourceFiles("src");
    expect(files).toContain(HOUSEHOLD_FILE);
    expect(
      files
        .filter((path) => path !== HOUSEHOLD_FILE)
        .flatMap((path) =>
          unscopedReads(path, readFileSync(join(REPO_ROOT, path), "utf8")),
        ),
    ).toEqual([]);
  });

  it.each([
    ["첫 줄", "await db.select().from(profiles).limit(1);"],
    ["조건 없음", "await db.select({ id: profiles.id }).from(profiles);"],
    [
      "id 가 아닌 조건",
      "await db.select().from(profiles).where(eq(profiles.displayName, n));",
    ],
    [
      "다른 이름",
      'import { profiles as kids } from "@/db/schema/learning"; db.select().from(kids).limit(1);',
    ],
    ["묶음 이름", "db.select().from(schema.profiles).limit(1);"],
    [
      "나눠 쓴 질의",
      "const q = db.select().from(profiles); q.where(eq(profiles.id, id));",
    ],
    ["관계 질의", "await db.query.profiles.findFirst();"],
    ["글로 쓴 SQL", "await db.execute(sql`select * from profiles limit 1`);"],
    [
      "자리에 넣은 SQL",
      "await db.execute(sql`select id from ${" + "profiles} limit 1`);",
    ],
  ])("견본: %s 을 잡는다", (_, text) => {
    expect(unscopedReads("src/x.ts", text)).toHaveLength(1);
  });

  it("견본: 아이 id 로 조건을 건 읽기 · 고치기와 다른 표는 잡지 않는다", () => {
    const text = `
await db.select().from(profiles).where(eq(profiles.id, id)).for("update");
await db.select().from(profiles).where(and(eq(profiles.id, id), isNull(profiles.teacherKey)));
await db.update(profiles).set({ teacherKey }).where(eq(profiles.id, id));
await db.select().from(profileTracks);
`;
    expect(unscopedReads("src/x.ts", text)).toEqual([]);
  });
});
