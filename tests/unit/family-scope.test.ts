// 가족이 걸린 표를 만지는 문장에 집을 가르는 조건이 빠지면 실패한다(다른 가족 spec 설계 4 의 첫째 방법 · 수용 기준 2, 13절 C366). 훑는 규칙은
// tests/fixtures/family-scope.ts 에 있다. ai_calls 와 tts_calls 는 가족이 비어도 DB 가 받으므로, 넣는 문장이 가족을 빠뜨린 것은 이 시험이 잡는다.
// 일부러 모든 집을 읽는 자리만 ALLOWED 에 까닭과 함께 둔다. 걸리면 목록을 늘리기 전에 코드에 가족 조건을 넣을 수 있는지 먼저 본다.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { describe, expect, expectTypeOf, it } from "vitest";
import * as schema from "@/db/schema/operations";
import type { AiCallOwner } from "@/server/ai/store";
import type { TtsCallInsert } from "@/server/tts/store";
import { FAMILY_TABLES, familyFindings, keyOf } from "../fixtures/family-scope";

const REPO_ROOT = join(import.meta.dirname, "../..");

/** 일부러 모든 집의 줄을 만지는 자리와 까닭. `파일 함수 하는일 표` 마다 꼭 한 곳이다. */
const ALLOWED: Record<string, string> = {
  "src/server/access/attempts.ts countedByIp delete parentAuth":
    "하루 지난 IP 줄을 지운다. 코드를 맞히기 전의 줄이라 가족이 없고 PIN 줄은 kind 로 뺀다",
  "src/server/access/code.ts findFamilyByCode read families":
    "들어올 때 코드의 집을 찾는다. 우리 집과 그 코드의 집만 읽고, 코드가 맞은 집만 돌려준다",
  "src/server/ai/store.ts aiCostsByFamily read aiCalls":
    "비용의 합을 집마다 묶어 센다. 알림은 요청자의 집에만 만들고 '가족' 탭도 요청자의 집에만 보인다",
  "src/server/ai/store.ts dailyCallsByProfile read aiCalls":
    "하루 호출 수를 아이마다 묶어 센다. 알림은 요청자의 집에만 만든다",
  "src/server/ai/store.ts sameErrorCount read aiCalls":
    "'쉬는 중' 판정. 키와 계정이 하나라 모든 집이 함께 쉰다. 수만 센다",
  "src/server/family/admin.ts readFamilies read families":
    "'가족' 탭의 집 목록. 요청자의 집이 아니면 앞에서 null 을 돌려준다",
  "src/server/family/admin.ts readFamilies read familyConsents":
    "'가족' 탭의 집마다 동의한 때. 요청자의 집에만 준다",
  "src/server/family/admin.ts readFamilies read parentAuth":
    "'가족' 탭의 PIN 이 있는 집. 가족 id 만 읽고 요청자의 집에만 준다",
  "src/server/family/admin.ts readFamilies read profiles":
    "'가족' 탭의 집마다 아이 수. 이름과 글은 읽지 않고 요청자의 집에만 준다",
  "src/server/family/erase.ts eraseRows unclear aiCalls":
    "비용 두 표를 차례로 돌며 지울 집의 줄에서 주인 칸만 비운다. 조건은 그 집의 id 다",
  "src/server/family/erase.ts eraseRows unclear ttsCalls":
    "비용 두 표를 차례로 돌며 지울 집의 줄에서 주인 칸만 비운다. 조건은 그 집의 id 다",
  "src/server/family/usage.ts readFamiliesUsage read aiCalls":
    "집마다 마지막으로 쓴 때. 요청자의 집에만 준다",
  "src/server/family/usage.ts readFamiliesUsage read families":
    "비용을 나눌 집의 id. 요청자의 집에만 준다",
  "src/server/family/usage.ts readFamiliesUsage read profiles":
    "집마다의 수업 수. 아이의 이름과 글은 읽지 않고 요청자의 집에만 준다",
  "src/server/parent/alerts.ts readDeviceStatus read aiCalls":
    "AI 가 마지막으로 답한 때 하나. 키가 하나라 모든 집이 함께 본다(spec 설계 4 의 9)",
  "src/server/tts/store.ts readVoiceMonth read ttsCalls":
    "무료 글자를 모든 집이 나눠 쓰므로 집마다 묶어 함께 센다. 화면에는 자기 집의 줄만 준다(ai/usage.ts)",
};

function sourceFiles(path: string): string[] {
  if (statSync(join(REPO_ROOT, path)).isFile())
    return /\.(?:ts|tsx|mts|mjs|js)$/.test(path) ? [path] : [];
  return readdirSync(join(REPO_ROOT, path)).flatMap((name) =>
    sourceFiles(`${path}/${name}`),
  );
}
const texts = new Map<string, string>();
/** 파일의 글. 한 번만 읽는다. */
const textOf = (path: string): string => {
  const text = texts.get(path) ?? readFileSync(join(REPO_ROOT, path), "utf8");
  texts.set(path, text);
  return text;
};
/** 표를 정하는 파일은 문장이 아니라 표의 모양이다. */
const isSchema = (path: string) => path.startsWith("src/db/schema/");

describe("가족이 걸린 표를 만지는 문장", () => {
  it("앱과 개발 도구의 모든 문장이 집을 가르고, 허용한 자리는 하나씩 그대로다", () => {
    const files = [...sourceFiles("src"), ...sourceFiles("scripts")].filter(
      (path) => !isSchema(path),
    );
    expect(files.length).toBeGreaterThan(300);
    const found = files.flatMap((path) => familyFindings(path, textOf(path)));
    expect(
      found
        .filter((one) => !(keyOf(one) in ALLOWED))
        .map((one) => `${one.path}:${one.line} ${one.kind} ${one.table}`),
    ).toEqual([]);
    // 허용한 자리가 늘거나 사라지면 목록을 다시 본다
    expect(found.map(keyOf).sort()).toEqual(Object.keys(ALLOWED).sort());
    // 코드 전체를 읽으므로 다른 시험과 함께 돌 때는 기본 5초를 넘긴다
  }, 60_000);

  it("family_id 칸이 있는 표가 새로 생기면 훑을 표에 들어 있다", () => {
    const withFamily = Object.entries(schema)
      .filter(([, table]) => is(table, PgTable))
      .filter(([, table]) => {
        const columns = Object.keys(getTableColumns(table as PgTable));
        return (
          columns.includes("familyId") ||
          getTableName(table as PgTable) === "families"
        );
      })
      .map(([name]) => name);
    // operations.ts 는 family.ts 와 tts.ts 를 다시 내보내고 profiles 는 learning.ts 에 있다
    expect([...withFamily, "profiles"].sort()).toEqual(
      Object.keys(FAMILY_TABLES).sort(),
    );
  });

  it("가족이 비어도 DB 가 받는 비용 두 표는 넣는 함수의 형이 가족을 꼭 받는다", () => {
    expectTypeOf<TtsCallInsert["familyId"]>().toEqualTypeOf<string>();
    // 아이가 있으면 그 아이의 집으로 적고, 아이가 없으면 집을 꼭 받는다
    expectTypeOf<
      Extract<AiCallOwner, { profileId: null }>["familyId"]
    >().toEqualTypeOf<string>();
    expectTypeOf<{
      profileId: null;
    }>().not.toMatchTypeOf<AiCallOwner>();
  });
});

describe("개발 도구는 요청자의 집만 읽는다", () => {
  /** 아이의 수업과 답이 든 스키마를 가져와 질의하는 스크립트. 표의 이름만 보는 확인 도구(check-ids · check-data-api)는 질의가 없다. */
  const LEARNING = /["'][^"']*db\/schema\/learning["']/;
  const QUERY = /\.(?:from|update|insert|delete|execute)\(\s*\w/;
  it("아이의 기록을 읽는 스크립트는 모두 homeSessionIds 로 좁힌다", () => {
    const readers = sourceFiles("scripts").filter(
      (path) =>
        path !== "scripts/home-family.ts" &&
        LEARNING.test(textOf(path)) &&
        QUERY.test(textOf(path)),
    );
    expect(readers).toEqual([
      "scripts/talk-chat-checks.ts",
      "scripts/talk-chat-compare.ts",
      "scripts/teach-metrics.ts",
    ]);
    for (const path of readers)
      expect(textOf(path), path).toMatch(
        /inArray\((?:sessions\.id|attempts\.sessionId), homeSessionIds\(\w+\)\)/,
      );
  });
});

const IMPORTS = `import { aiCalls, families, familyConsents, parentAlerts, parentAuth, ttsCalls } from "@/db/schema/operations";
import { attempts, profiles, sessions } from "@/db/schema/learning";
`;
const kindsOf = (text: string, path = "src/x.ts") =>
  familyFindings(path, IMPORTS + text).map(
    ({ kind, table }) => `${kind} ${table}`,
  );

describe("일부러 망가뜨린 견본을 잡는다", () => {
  it.each<[string, string, string[]]>([
    [
      "조건 없이 읽기",
      "await db.select().from(parentAlerts);",
      ["read parentAlerts"],
    ],
    [
      "가족이 아닌 조건",
      "await db.select().from(parentAlerts).where(eq(parentAlerts.kind, k));",
      ["read parentAlerts"],
    ],
    [
      "그 집만 뺀 조건",
      "await db.select().from(profiles).where(ne(profiles.familyId, id));",
      ["read profiles"],
    ],
    [
      "둘 가운데 하나만 좁힘",
      "await db.select().from(parentAlerts).where(or(eq(parentAlerts.familyId, id), isNull(parentAlerts.profileId)));",
      ["read parentAlerts"],
    ],
    [
      "칸끼리 견줌",
      "await db.select().from(aiCalls).where(eq(aiCalls.profileId, sessions.profileId));",
      ["read aiCalls"],
    ],
    [
      "정해지지 않은 값",
      "await db.select().from(parentAuth).where(eq(parentAuth.familyId, undefined));",
      ["read parentAuth"],
    ],
    [
      "좁히지 않은 부분 질의",
      "await db.select().from(profiles).where(inArray(profiles.id, db.select({ id: sessions.profileId }).from(sessions)));",
      ["read profiles"],
    ],
    [
      "이름을 붙인 부분 질의",
      "const all = db.select({ id: sessions.id }).from(sessions); await db.select().from(aiCalls).where(inArray(aiCalls.sessionId, all));",
      ["read aiCalls"],
    ],
    [
      "밖에서 받은 조건",
      "async function f(within: SQL) { return db.select().from(aiCalls).where(within); }",
      ["read aiCalls"],
    ],
    [
      "따로 만든 조건이 좁히지 않음",
      "const seen = (k: string) => eq(parentAlerts.kind, k); await db.select().from(parentAlerts).where(seen(k));",
      ["read parentAlerts"],
    ],
    [
      "갈래 하나가 좁히지 않는 함수",
      "function scope(id?: string) { if (!id) return undefined; return eq(parentAlerts.familyId, id); } await db.select().from(parentAlerts).where(scope(id));",
      ["read parentAlerts"],
    ],
    [
      "글로 쓴 조건",
      "await db.select().from(families).where(sql`${" + "families.isHome}`);",
      ["read families"],
    ],
    [
      "글로 쓴 조건의 or",
      "await db.select().from(parentAlerts).where(sql`${" +
        "parentAlerts.familyId} = ${" +
        "id} or true`);",
      ["read parentAlerts"],
    ],
    [
      "이어 읽기에 조건이 없음",
      "await db.select().from(sessions).innerJoin(profiles, eq(profiles.id, sessions.profileId));",
      ["read profiles"],
    ],
    [
      "이어 읽는 조건이 표를 잇지 않음",
      "await db.select().from(sessions).innerJoin(profiles, sql`true`).where(eq(sessions.id, id));",
      ["read profiles"],
    ],
    [
      "나눠 쓴 질의",
      "const q = db.select().from(parentAlerts); await q.where(eq(parentAlerts.familyId, id));",
      ["read parentAlerts"],
    ],
    [
      "조건 없이 고치기",
      "await db.update(parentAuth).set({ failedCount: 0 });",
      ["update parentAuth"],
    ],
    [
      "모든 집의 PIN 고치기",
      'await tx.update(parentAuth).set({ failedCount: 0 }).where(eq(parentAuth.kind, "pin"));',
      ["update parentAuth"],
    ],
    [
      "다른 집으로 옮기기",
      "await tx.update(profiles).set({ familyId }).where(eq(profiles.id, id));",
      ["move profiles"],
    ],
    [
      "이름을 붙인 값으로 옮기기",
      "const next = { familyId: other }; await tx.update(aiCalls).set(next).where(eq(aiCalls.id, id));",
      ["move aiCalls"],
    ],
    [
      "조건 없이 지우기",
      "await db.delete(parentAlerts);",
      ["delete parentAlerts"],
    ],
    [
      "가족 없는 호출 기록",
      "await db.insert(aiCalls).values({ profileId, sessionId, costUsd });",
      ["insert aiCalls"],
    ],
    [
      "가족 없는 합성 기록",
      "await db.insert(ttsCalls).values({ ...row, chars });",
      ["insert ttsCalls"],
    ],
    [
      "받은 줄을 그대로 넣기",
      "async function put(row: Row) { await db.insert(ttsCalls).values(row); }",
      ["insert ttsCalls"],
    ],
    [
      "가족을 비워 넣기",
      "await db.insert(aiCalls).values({ ...row, familyId: undefined });",
      ["insert aiCalls"],
    ],
    [
      "여러 줄 가운데 하나에 가족이 없음",
      "await db.insert(parentAlerts).values([{ familyId, kind }, { kind }]);",
      ["insert parentAlerts"],
    ],
    [
      "만들어 넣는 줄에 가족이 없음",
      "await db.insert(aiCalls).values(rows.map((row) => ({ ...row })));",
      ["insert aiCalls"],
    ],
    [
      "이름을 붙인 줄에 가족이 없음",
      "const row = { kind }; await db.insert(parentAlerts).values(row);",
      ["insert parentAlerts"],
    ],
    ["수 세기", "await db.$count(profiles);", ["read profiles"]],
    [
      "관계 질의",
      "await db.query.parentAlerts.findMany();",
      ["read parentAlerts"],
    ],
    [
      "배열에 담은 표",
      "for (const table of [aiCalls, ttsCalls]) await db.delete(table);",
      ["unclear aiCalls", "unclear ttsCalls"],
    ],
    [
      "다른 이름을 붙인 표",
      "const calls = aiCalls; await db.select().from(calls);",
      ["unclear aiCalls"],
    ],
    [
      "함수에 넘긴 표",
      "await readAll(db, parentAlerts);",
      ["unclear parentAlerts"],
    ],
    [
      "글로 쓴 SQL",
      "await db.execute(sql`select * from ai_calls limit 1`);",
      ["raw aiCalls"],
    ],
    [
      "따옴표를 친 SQL",
      `await client.unsafe('update "parent_auth" set failed_count = 0');`,
      ["raw parentAuth"],
    ],
    [
      "넣는 SQL",
      "await db.execute(sql`insert into tts_calls (chars) values (${" +
        "n})`);",
      ["raw ttsCalls"],
    ],
    [
      "지우는 SQL",
      "await sql`delete from public.parent_alerts`;",
      ["raw parentAlerts"],
    ],
    [
      "자리에 넣은 표",
      "await db.execute(sql`select count(*) from ${" + "profiles}`);",
      ["raw profiles"],
    ],
    [
      "자리에 넣은 표와 다른 조건",
      "sql`(select ${" +
        "profiles.familyId} from ${" +
        "profiles} where ${" +
        "profiles.displayName} = ${" +
        "name})`;",
      ["raw profiles"],
    ],
  ])("%s", (_, text, expected) => {
    expect(kindsOf(text)).toEqual(expected);
  });

  it("다른 이름으로 가져오거나 묶음으로 가져온 표도 잡는다", () => {
    for (const text of [
      'import { aiCalls as calls } from "@/db/schema/operations"; db.select().from(calls);',
      'import * as schema from "@/db/schema/operations"; db.select().from(schema.aiCalls);',
      'import * as schema from "@/db/schema/operations"; const { aiCalls: calls } = schema; db.select().from(calls);',
      'const { aiCalls } = await import("../src/db/schema/operations"); db.select().from(aiCalls);',
    ])
      expect(familyFindings("scripts/x.ts", text).map(keyOf)).toEqual([
        "scripts/x.ts 파일 read aiCalls",
      ]);
  });

  it("집을 가른 문장과 다른 표는 잡지 않는다", () => {
    expect(
      kindsOf(`
const visibleTo = (ctx: Ctx) => and(eq(parentAlerts.familyId, ctx.familyId), or(isNull(parentAlerts.profileId), eq(parentAlerts.profileId, ctx.profileId)));
await db.select().from(parentAlerts).where(visibleTo(ctx));
await db.select().from(profiles).where(and(eq(profiles.id, id), isNull(profiles.teacherKey))).for("update");
await db.select().from(sessions).innerJoin(profiles, eq(profiles.id, sessions.profileId)).where(eq(sessions.id, id));
await db.select().from(aiCalls).where(inArray(aiCalls.sessionId, db.select({ id: sessions.id }).from(sessions).where(eq(sessions.profileId, id))));
await db.update(parentAuth).set({ failedCount }).where(eq(parentAuth.familyId, familyId));
await db.delete(parentAuth).where(eq(parentAuth.id, row.id));
await db.insert(parentAlerts).values({ familyId, kind });
await db.insert(aiCalls).values(rows.map((row) => ({ ...row, familyId })));
await db.insert(parentAuth).values({ kind, familyId: null, ipHash });
await db.insert(families).values({ label });
await db.$count(profiles, eq(profiles.familyId, id));
await db.select().from(attempts);
const kept = Array.from(names);
type Row = typeof aiCalls.$inferInsert;
const text = "아이들은 families 를 모른다";
`),
    ).toEqual([]);
  });
});
