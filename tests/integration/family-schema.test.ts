// 가족 표 둘과 family_id 칸 다섯(다른 가족 spec 설계 6 · , 13절 C366 — 마이그레이션 0016).
// 마이그레이션 0015 까지의 DB 에 우리 집의 자료를 넣고 0016 을 넣은 뒤 견준다. 옛 앱의 저장은 family_id 를 모르는 SQL 로 흉내 낸다.
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres, { type Sql, type TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FIRST_CODE_GENERATION, HOME_FAMILY_ID } from "@/core/family/home";
import { supabaseDefaultPrivilegeSql } from "../../scripts/pg-local";
import { createTestDatabase, type TestDatabase } from "./test-db";

const DRIZZLE = join(process.cwd(), "drizzle");
/** 가족 마이그레이션(A)의 차례. 뒤에 다른 마이그레이션이 생겨도 이 시험은 여기까지만 넣는다. */
const FAMILY_IDX = 16;
const FAMILY_TABLES = [
  "profiles",
  "parent_auth",
  "parent_alerts",
  "ai_calls",
  "tts_calls",
];
const NEW_TABLES = ["families", "family_consents"];
const OTHER_FAMILY = "00000000-0000-4000-8000-0000000000f2";
const PROFILE_A = "00000000-0000-4000-8000-0000000000a1";
const PROFILE_B = "00000000-0000-4000-8000-0000000000a2";
const OTHER_PROFILE = "00000000-0000-4000-8000-0000000000a3";
const AT = "2026-12-29T00:00:00Z";
const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
/** 외래 키의 거절. 지우기를 막는 키(RESTRICT)는 Postgres 18 부터 23001 로 답한다. */
const FOREIGN_KEY_VIOLATIONS = ["23503", "23001"];

type Runner = Sql | TransactionSql;
type Journal = { entries: { idx: number; tag: string }[] };

let testDb: TestDatabase;
let client: Sql;
let folders: string;
let before: Record<string, string[]>;
let filesBefore: Record<string, string>;

/** 저장소의 마이그레이션을 정한 차례까지만 담은 폴더. */
function migrationsThrough(idx: number): string {
  const folder = join(folders, `through-${idx}`);
  mkdirSync(join(folder, "meta"), { recursive: true });
  const journal = JSON.parse(
    readFileSync(join(DRIZZLE, "meta/_journal.json"), "utf8"),
  ) as Journal;
  const entries = journal.entries.filter((e) => e.idx <= idx);
  for (const { tag } of entries)
    copyFileSync(join(DRIZZLE, `${tag}.sql`), join(folder, `${tag}.sql`));
  writeFileSync(
    join(folder, "meta/_journal.json"),
    JSON.stringify({ ...journal, entries }),
  );
  return folder;
}

// 아래 넷은 옛 앱의 저장이다. family_id 를 적지 않는다
async function insertOldProfile(sql: Runner, id: string): Promise<void> {
  await sql.unsafe(
    `INSERT INTO profiles (id, display_name, english_name, avatar, topic_bundle, alphabet_start)
     VALUES ('${id}', '시험 아이', 'Tester', 'fox', 'animals', false)`,
  );
}
async function insertOldAuth(
  sql: Runner,
  kind: "pin" | "access_ip",
  value: string,
): Promise<void> {
  await sql.unsafe(
    kind === "pin"
      ? `INSERT INTO parent_auth (kind, pin_hash, updated_at) VALUES ('pin', '${value}', '${AT}')`
      : `INSERT INTO parent_auth (kind, ip_hash, updated_at) VALUES ('access_ip', '${value}', '${AT}')
         ON CONFLICT (ip_hash) DO NOTHING`,
  );
}
async function insertOldAlert(
  sql: Runner,
  profileId: string | null,
): Promise<void> {
  const profile = profileId === null ? "NULL" : `'${profileId}'`;
  await sql.unsafe(
    `INSERT INTO parent_alerts (profile_id, kind, learning_day, created_at)
     VALUES (${profile}, 'schema_probe', '2026-12-29', '${AT}')`,
  );
}
async function insertOldCalls(
  sql: Runner,
  profileId: string | null,
): Promise<void> {
  const profile = profileId === null ? "NULL" : `'${profileId}'`;
  await sql.unsafe(
    `INSERT INTO ai_calls (profile_id, called_at, learning_day, purpose, requested_model, input_tokens, output_tokens,
       cache_write_tokens, cache_read_tokens, cost_usd, status)
     VALUES (${profile}, '${AT}', '2026-12-29', 'talk_turn', 'fake-model', 10, 5, 0, 0, 0.25, 'success')`,
  );
  await sql.unsafe(
    `INSERT INTO tts_calls (profile_id, called_at, learning_day, use, text_kind, family, voice, lang, rate, encoding, chars, result)
     VALUES (${profile}, '${AT}', '2026-12-29', 'teacher_en', 'made', 'fake_voice', 'en-US-Fake-a', 'en-US', 1.00, 'mp3', 12, 'ok')`,
  );
}

async function insertFamily(sql: Runner, id: string): Promise<void> {
  await sql.unsafe(
    `INSERT INTO families (id, label, status, created_at) VALUES ('${id}', '시험 집', 'active', '${AT}')`,
  );
}

async function tableNames(): Promise<string[]> {
  const rows = await client<{ name: string }[]>`
    SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;
  return rows.map((r) => r.name);
}

/** 표마다 줄 전체를 글로 읽는다. 새 칸 family_id 는 뺀다. */
async function contents(
  names: readonly string[],
): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const name of names) {
    const rows = await client.unsafe<{ row: string }[]>(
      `SELECT (to_jsonb(t) - 'family_id')::text AS row FROM public."${name}" t ORDER BY 1`,
    );
    out[name] = rows.map((r) => r.row);
  }
  return out;
}

/** 표의 자료 파일 번호. 표를 새로 쓰면 바뀐다. */
async function dataFiles(): Promise<Record<string, string>> {
  const rows = await client<{ name: string; file: string }[]>`
    SELECT relname AS name, relfilenode::text AS file FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relname = ANY(${FAMILY_TABLES})`;
  return Object.fromEntries(rows.map((r) => [r.name, r.file]));
}

async function count(sql: Runner, from: string): Promise<number> {
  const [row] = await sql.unsafe<{ n: number }[]>(
    `SELECT count(*)::int AS n FROM ${from}`,
  );
  return row?.n ?? -1;
}

/** 거래 안에서 해 보고 되돌린다. 시험끼리 자료가 섞이지 않게 한다. */
async function rolledBack(
  run: (tx: TransactionSql) => Promise<void>,
): Promise<void> {
  const undo = new Error("되돌림");
  await client
    .begin(async (tx) => {
      await run(tx);
      throw undo;
    })
    .catch((error: unknown) => {
      if (error !== undo) throw error;
    });
}

/** 거절된 까닭(오류 코드와 제약 이름). 거절되지 않으면 null. */
async function rejection(
  tx: TransactionSql,
  run: (sp: TransactionSql) => Promise<unknown>,
): Promise<{ code?: string; constraint?: string } | null> {
  try {
    await tx.savepoint((sp) => run(sp));
    return null;
  } catch (error) {
    const err = error as { code?: string; constraint_name?: string };
    return { code: err.code, constraint: err.constraint_name };
  }
}

beforeAll(async () => {
  folders = mkdtempSync(join(tmpdir(), "momo-family-schema-"));
  testDb = await createTestDatabase();
  client = postgres(testDb.url, { max: 1, prepare: false, onnotice: () => {} });
  // 본 DB 는 마이그레이션을 모두 넣은 것이므로 비우고 0015 까지만 다시 넣는다
  await client.unsafe("DROP SCHEMA public CASCADE");
  await client.unsafe("DROP SCHEMA drizzle CASCADE");
  await client.unsafe("CREATE SCHEMA public");
  for (const statement of supabaseDefaultPrivilegeSql())
    await client.unsafe(statement);
  await migrate(drizzle({ client }), {
    migrationsFolder: migrationsThrough(FAMILY_IDX - 1),
  });

  await insertOldProfile(client, PROFILE_A);
  await insertOldProfile(client, PROFILE_B);
  await insertOldAuth(client, "pin", "home-pin");
  await insertOldAuth(client, "access_ip", "ip-before");
  await insertOldAlert(client, null);
  await insertOldAlert(client, PROFILE_A);
  await insertOldCalls(client, null);
  await insertOldCalls(client, PROFILE_A);
  await client.unsafe(
    `INSERT INTO sessions (profile_id, area, kind, status, started_at)
     VALUES ('${PROFILE_A}', 'reading', 'regular', 'in_progress', '${AT}')`,
  );
  await client.unsafe(
    `INSERT INTO settings (key, scope, value, version) VALUES ('schema.family_probe', 'household', '1', 1)`,
  );
  before = await contents(await tableNames());
  filesBefore = await dataFiles();

  await migrate(drizzle({ client }), {
    migrationsFolder: migrationsThrough(FAMILY_IDX),
  });
}, 60_000);

afterAll(async () => {
  await client?.end({ timeout: 1 });
  await testDb?.drop();
  if (folders) rmSync(folders, { recursive: true, force: true });
});

describe("마이그레이션 A 의 앞뒤", () => {
  it("새 표 둘만 늘고, 표마다 줄 수와 내용이 그대로다", async () => {
    const names = await tableNames();
    expect(names).toEqual([...Object.keys(before), ...NEW_TABLES].sort());
    expect(await contents(Object.keys(before))).toEqual(before);
    // 견줄 줄이 실제로 있었다
    for (const table of FAMILY_TABLES)
      expect(before[table], table).toHaveLength(2);
  });

  it("가족 칸이 있는 다섯 표의 줄은 모두 우리 집이다", async () => {
    for (const table of FAMILY_TABLES)
      expect(
        await count(client, `${table} WHERE family_id = '${HOME_FAMILY_ID}'`),
        table,
      ).toBe(2);
  });

  it("우리 집은 한 줄이고 코드의 찾기값과 자기 코드를 정한 때가 비어 있다", async () => {
    const rows = await client`
      SELECT id, label, status, is_home, code_lookup, code_generation, own_code_set_at, created_at IS NOT NULL AS made FROM families`;
    expect([...rows]).toEqual([
      {
        id: HOME_FAMILY_ID,
        label: "우리 집",
        status: "active",
        is_home: true,
        code_lookup: null,
        code_generation: FIRST_CODE_GENERATION,
        own_code_set_at: null,
        made: true,
      },
    ]);
  });

  it("기록을 고치거나 지우는 문장이 없고, 넣는 문장은 우리 집 한 줄뿐이다", () => {
    const journal = JSON.parse(
      readFileSync(join(DRIZZLE, "meta/_journal.json"), "utf8"),
    ) as Journal;
    const tag = journal.entries.find((e) => e.idx === FAMILY_IDX)?.tag;
    const statements = readFileSync(join(DRIZZLE, `${tag}.sql`), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.replace(/^\s*--.*$/gm, "").trim());
    expect(
      statements.filter((s) => /^(UPDATE|DELETE|DROP|TRUNCATE)\b/i.test(s)),
    ).toEqual([]);
    expect(statements.filter((s) => /^INSERT\b/i.test(s))).toEqual([
      expect.stringMatching(/^INSERT INTO "families" /),
    ]);
  });

  it("칸을 더하면서 표를 새로 쓰지 않는다(자료 파일이 그대로다)", async () => {
    expect(Object.keys(filesBefore).sort()).toEqual([...FAMILY_TABLES].sort());
    expect(await dataFiles()).toEqual(filesBefore);
  });
});

describe("옛 앱의 저장(family_id 를 적지 않음)", () => {
  it("아이 · 알림 · 비용 · 접근 코드의 IP 줄이 저장되고 우리 집이 된다", async () => {
    await rolledBack(async (tx) => {
      await insertOldProfile(tx, OTHER_PROFILE);
      await insertOldAlert(tx, OTHER_PROFILE);
      await insertOldCalls(tx, OTHER_PROFILE);
      await insertOldAuth(tx, "access_ip", "ip-after");
      await insertOldAuth(tx, "access_ip", "ip-after");
      for (const table of FAMILY_TABLES)
        expect(
          await count(tx, `${table} WHERE family_id = '${HOME_FAMILY_ID}'`),
          table,
        ).toBe(3);
    });
  });

  it("PIN 을 지우고 새로 넣어도 저장된다", async () => {
    await rolledBack(async (tx) => {
      await tx.unsafe("DELETE FROM parent_auth WHERE kind = 'pin'");
      await insertOldAuth(tx, "pin", "home-pin-2");
      expect(
        await count(
          tx,
          `parent_auth WHERE kind = 'pin' AND family_id = '${HOME_FAMILY_ID}'`,
        ),
      ).toBe(1);
    });
  });
});

describe("가족마다 PIN 하나", () => {
  const pinFor = (sql: Runner, family: string) =>
    sql.unsafe(
      `INSERT INTO parent_auth (kind, pin_hash, updated_at, family_id) VALUES ('pin', 'h', '${AT}', ${family})`,
    );

  it("한 가족에 PIN 을 둘 넣으면 거절하고, 다른 가족의 PIN 은 받는다", async () => {
    await rolledBack(async (tx) => {
      await insertFamily(tx, OTHER_FAMILY);
      // 앱 전체에 PIN 하나이던 옛 색인은 마이그레이션 B 까지 남는다
      expect(
        await rejection(tx, (sp) => pinFor(sp, `'${OTHER_FAMILY}'`)),
      ).toEqual({
        code: UNIQUE_VIOLATION,
        constraint: "parent_auth_one_pin_unique",
      });
      // 옛 색인을 없앤 뒤에는 새 색인이 가족마다 하나를 지킨다
      await tx.unsafe("DROP INDEX parent_auth_one_pin_unique");
      await pinFor(tx, `'${OTHER_FAMILY}'`);
      for (const family of [OTHER_FAMILY, HOME_FAMILY_ID])
        expect(await rejection(tx, (sp) => pinFor(sp, `'${family}'`))).toEqual({
          code: UNIQUE_VIOLATION,
          constraint: "parent_auth_family_pin_unique",
        });
    });
  });

  it("가족이 없는 PIN 은 거절하고, 가족이 없는 IP 줄은 받는다", async () => {
    await rolledBack(async (tx) => {
      expect(await rejection(tx, (sp) => pinFor(sp, "NULL"))).toEqual({
        code: CHECK_VIOLATION,
        constraint: "parent_auth_pin_family_check",
      });
      await tx.unsafe(
        `INSERT INTO parent_auth (kind, ip_hash, updated_at, family_id) VALUES ('access_ip', 'ip-none', '${AT}', NULL)`,
      );
    });
  });
});

describe("가족 표의 제약", () => {
  it("요청자의 집은 하나뿐이고, 코드의 찾기값은 비어 있거나 하나뿐이다", async () => {
    await rolledBack(async (tx) => {
      const family = (columns: string, values: string) => (sp: Runner) =>
        sp.unsafe(
          `INSERT INTO families (label, status, created_at, ${columns}) VALUES ('시험 집', 'invited', '${AT}', ${values})`,
        );
      expect(await rejection(tx, family("is_home", "true"))).toEqual({
        code: UNIQUE_VIOLATION,
        constraint: "families_one_home_unique",
      });
      await family("code_lookup", "NULL")(tx);
      await family("code_lookup", "NULL")(tx);
      await family("code_lookup", "'lookup-a'")(tx);
      // 링크의 값과 보관용 코드를 함께 둘 수 있다(C370)
      await family(
        "recovery_lookup, recovery_expires_at, kept_recovery_lookup",
        `'lookup-b', '${AT}', 'lookup-c'`,
      )(tx);
      expect(await rejection(tx, family("code_lookup", "'lookup-a'"))).toEqual({
        code: UNIQUE_VIOLATION,
        constraint: "families_code_lookup_unique",
      });
    });
  });

  it("없는 가족의 아이는 넣을 수 없다", async () => {
    await rolledBack(async (tx) => {
      const result = await rejection(tx, (sp) =>
        sp.unsafe(
          `INSERT INTO profiles (display_name, english_name, avatar, topic_bundle, alphabet_start, family_id)
           VALUES ('시험 아이', 'Tester', 'fox', 'animals', false, '${OTHER_FAMILY}')`,
        ),
      );
      expect(FOREIGN_KEY_VIOLATIONS).toContain(result?.code);
    });
  });
});

describe("가족 지우기", () => {
  it("아이가 남아 있으면 거절하고, 아이를 지운 뒤에는 PIN · 알림 · 동의가 함께 지워지며 비용 줄은 가족만 비고 남는다", async () => {
    await rolledBack(async (tx) => {
      await tx.unsafe("DROP INDEX parent_auth_one_pin_unique");
      await insertFamily(tx, OTHER_FAMILY);
      await insertOldProfile(tx, OTHER_PROFILE);
      await insertOldAlert(tx, OTHER_PROFILE);
      await insertOldCalls(tx, OTHER_PROFILE);
      await tx.unsafe(
        `UPDATE profiles SET family_id = '${OTHER_FAMILY}' WHERE id = '${OTHER_PROFILE}'`,
      );
      for (const table of ["parent_alerts", "ai_calls", "tts_calls"])
        await tx.unsafe(
          `UPDATE ${table} SET family_id = '${OTHER_FAMILY}' WHERE profile_id = '${OTHER_PROFILE}'`,
        );
      // 아이가 적히지 않은 알림도 가족을 따라 지운다
      await tx.unsafe(
        `INSERT INTO parent_alerts (kind, learning_day, created_at, family_id)
         VALUES ('schema_probe', '2026-12-29', '${AT}', '${OTHER_FAMILY}')`,
      );
      await tx.unsafe(
        `INSERT INTO parent_auth (kind, pin_hash, updated_at, family_id) VALUES ('pin', 'h', '${AT}', '${OTHER_FAMILY}')`,
      );
      await tx.unsafe(
        `INSERT INTO family_consents (family_id, notice_version, agreed_at) VALUES ('${OTHER_FAMILY}', 1, '${AT}')`,
      );

      const drop = (sp: Runner) =>
        sp.unsafe(`DELETE FROM families WHERE id = '${OTHER_FAMILY}'`);
      expect(FOREIGN_KEY_VIOLATIONS).toContain(
        (await rejection(tx, drop))?.code,
      );
      await tx.unsafe(
        `DELETE FROM profiles WHERE family_id = '${OTHER_FAMILY}'`,
      );
      await drop(tx);

      for (const table of [
        "families",
        "family_consents",
        "parent_auth",
        "parent_alerts",
      ]) {
        const column = table === "families" ? "id" : "family_id";
        expect(
          await count(tx, `${table} WHERE ${column} = '${OTHER_FAMILY}'`),
          table,
        ).toBe(0);
      }
      for (const table of ["ai_calls", "tts_calls"]) {
        expect(await count(tx, table), table).toBe(3);
        expect(
          await count(
            tx,
            `${table} WHERE family_id IS NULL AND profile_id IS NULL`,
          ),
          table,
        ).toBe(1);
      }
      const [cost] = await tx.unsafe<{ sum: string }[]>(
        "SELECT sum(cost_usd)::text AS sum FROM ai_calls",
      );
      expect(cost?.sum).toBe("0.750000");
      // 우리 집의 줄은 그대로다
      for (const table of ["profiles", "parent_auth", "parent_alerts"])
        expect(
          await count(tx, `${table} WHERE family_id = '${HOME_FAMILY_ID}'`),
          table,
        ).toBe(2);
    });
  });
});
