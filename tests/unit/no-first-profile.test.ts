// 집의 아이를 읽는 곳은 src/server/profile/index.ts 하나다(여러 자녀 spec NFR-3 · 설계 9 (2), AC-K12). 그 밖의 파일이 profiles 표를 그 표의 id 로
// 조건을 걸지 않고 읽으면 아이가 둘인 집에서 아무 아이나 읽으므로 막는다. 조건은 eq · inArray 만 받는다(ne · isNotNull 은 좁히지 못한다). 다른 표에
// 이어 읽는 것(innerJoin 등)은 모두 세고, 괜찮은 자리는 까닭과 함께 JOINS_ALLOWED 에 둔다. 한 줄로 이어 쓰지 않은 질의는 따라가지 못해 위반으로 센다(닫힌 쪽).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const REPO_ROOT = join(import.meta.dirname, "../..");
const HOUSEHOLD_FILE = "src/server/profile/index.ts";
const TABLE = "profiles";
/** profiles 를 이어 읽어도 되는 파일과 까닭. 파일마다 한 곳만 된다. */
const JOINS_ALLOWED: Record<string, string> = {
  "src/server/access/family.ts":
    "요청이 말한 세션 하나의 주인만 잇는다. 그 아이의 집이 지금 가족이 아니면 아이의 id 를 돌려주지 않는다(13절 C366)",
  "src/server/ai/store.ts":
    "호출 기록을 넣는 문장이 그 아이의 id 로 좁혀 그 아이의 집을 읽는다(13절 C366)",
  "src/server/alerts/voice-note.ts":
    "앞 표(sessions)를 받은 세션 id 로 좁히고, 그 아이가 지금 가족의 아이일 때만 남긴다(13절 C366)",
  "src/server/family/admin.ts":
    "집마다의 아이 수만 집으로 묶어 센다. 이름과 글은 읽지 않고 요청자의 집에만 준다(13절 C366)",
  "src/server/family/erase.ts":
    "지울 집의 아이들을 그 집의 id 로 읽는다. 요청자의 집은 앞에서 거절한다(13절 C366)",
  "src/server/family/usage.ts":
    "집마다의 수업 수를 집으로 묶어 센다. 아이의 이름과 글은 읽지 않고 요청자의 집에만 준다(13절 C366)",
  "src/server/home/notice.ts":
    "앞 표(progress_events)를 받은 아이 id 로 좁히고 그 행의 아이에 잇는다",
  "src/server/writing/composition.ts":
    "앞 표(attempts)를 받은 시도 id 로 좁히고 그 시도의 아이에 잇는다. 알림을 받을 집을 읽는다(13절 C366)",
};
/** id 를 정해진 값으로 좁히는 조건. */
const NARROWING = new Set(["eq", "inArray"]);
const JOIN = /^(?:inner|left|right|full|cross)Join(?:Lateral)?$/;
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
  const isTableId = (node: ts.Node | undefined): boolean =>
    node !== undefined &&
    ts.isPropertyAccessExpression(node) &&
    node.name.text === "id" &&
    isTable(node.expression);
  /** eq · inArray 로 profiles.id 를 좁히는 조건인가. and 는 그 가운데 하나면 된다. or · not · 글로 쓴 SQL 은 받지 않는다. */
  const narrows = (node: ts.Node | undefined): boolean => {
    if (!node || !ts.isCallExpression(node)) return false;
    if (!ts.isIdentifier(node.expression)) return false;
    const name = node.expression.text;
    if (name === "and") return node.arguments.some(narrows);
    return NARROWING.has(name) && isTableId(node.arguments[0]);
  };
  /** `.from(profiles)` 뒤에 이어진 부르기 가운데 profiles.id 를 좁히는 where 가 있는가. */
  const scopedAfter = (from: ts.CallExpression): boolean => {
    let node: ts.Node = from;
    while (
      ts.isPropertyAccessExpression(node.parent) &&
      ts.isCallExpression(node.parent.parent) &&
      node.parent.parent.expression === node.parent
    ) {
      const call: ts.CallExpression = node.parent.parent;
      if (node.parent.name.text === "where" && narrows(call.arguments[0]))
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
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      JOIN.test(node.expression.name.text) &&
      isTable(node.arguments[0])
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

describe("집의 아이를 읽는 곳은 하나다(AC-K12)", () => {
  it("src/server/profile/index.ts 밖에서 조건 없이 profiles 를 읽는 코드가 없다", () => {
    const files = sourceFiles("src");
    expect(files).toContain(HOUSEHOLD_FILE);
    const reads = files
      .filter((path) => path !== HOUSEHOLD_FILE)
      .flatMap((path) =>
        unscopedReads(path, readFileSync(join(REPO_ROOT, path), "utf8")),
      );
    const isAllowed = (read: string) =>
      Object.keys(JOINS_ALLOWED).some((path) => read.startsWith(`${path}:`));
    expect(reads.filter((read) => !isAllowed(read))).toEqual([]);
    // 허용한 파일마다 꼭 한 곳이다(더 늘거나 사라지면 목록을 다시 본다)
    expect(
      reads.filter(isAllowed).map((read) => read.replace(/:\d+$/, "")),
    ).toEqual(Object.keys(JOINS_ALLOWED));
  });

  it.each([
    ["첫 줄", "await db.select().from(profiles).limit(1);"],
    ["조건 없음", "await db.select({ id: profiles.id }).from(profiles);"],
    [
      "id 가 아닌 조건",
      "await db.select().from(profiles).where(eq(profiles.displayName, n));",
    ],
    [
      "그 아이만 뺀 조건",
      "await db.select().from(profiles).where(ne(profiles.id, id));",
    ],
    [
      "비지 않은 id",
      "await db.select().from(profiles).where(isNotNull(profiles.id));",
    ],
    [
      "둘 가운데 하나",
      "await db.select().from(profiles).where(or(eq(profiles.id, id), isNull(profiles.teacherKey)));",
    ],
    [
      "아닌 것",
      "await db.select().from(profiles).where(not(eq(profiles.id, id)));",
    ],
    [
      "이어 읽기",
      "await db.select().from(sessions).innerJoin(profiles, eq(profiles.id, sessions.profileId));",
    ],
    [
      "왼쪽 이어 읽기",
      "await db.select().from(sessions).leftJoin(schema.profiles, eq(schema.profiles.id, sessions.profileId));",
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
await db.select().from(profiles).where(inArray(profiles.id, ids));
await db.select().from(profiles).innerJoin(sessions, eq(sessions.profileId, profiles.id)).where(eq(profiles.id, id));
await db.update(profiles).set({ teacherKey }).where(eq(profiles.id, id));
await db.select().from(profileTracks);
`;
    expect(unscopedReads("src/x.ts", text)).toEqual([]);
  });
});
