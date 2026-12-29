// AI 읽기 수업의 표 둘 · 열거 값 셋 · ai_calls.speed · 마이그레이션 0014(읽기 수업을 앱으로 spec 'DB 에 더하는 것' 1 ~ 7번).
// 지금 배포된 앱이 같은 DB 를 쓰므로(13절 C354) 더하는 문장만 있어야 한다. DB 에 닿지 않는다(적용은 통합 시험).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  aiPurposeEnum,
  lessonKindEnum,
  sessionKindEnum,
} from "@/db/schema/content";
import { tutorLessons, tutorTurns } from "@/db/schema/learning";
import { aiCalls } from "@/db/schema/operations";

const DRIZZLE = join(process.cwd(), "drizzle");
const MIGRATION = "0014_tutor_lessons";
const TIME = "timestamp with time zone";

/** spec 의 칸 표: [열, SQL 꼴, 비울 수 있는가]. */
const LESSON_COLUMNS: readonly [string, string, boolean][] = [
  ["session_id", "uuid", false],
  ["profile_id", "uuid", false],
  ["lesson_id", "uuid", false],
  ["phase", "text", false],
  ["turn_no", "smallint", false],
  ["round_no", "smallint", false],
  ["round_token", "uuid", true],
  ["round_started_at", TIME, true],
  ["last_attempt_id", "text", true],
  ["check_base", "smallint", false],
  ["allow_more", "boolean", false],
  ["speed", "text", false],
  ["prompt_key", "text", false],
  ["engine_version", "text", false],
  ["state", "json", true],
  ["peeks", "jsonb", false],
  ["recap", "jsonb", true],
  ["base_done_at", TIME, true],
  ["closed_at", TIME, true],
  ["updated_at", TIME, false],
];
const TURN_COLUMNS: readonly [string, string, boolean][] = [
  ["id", "uuid", false],
  ["session_id", "uuid", false],
  ["profile_id", "uuid", false],
  ["turn_no", "smallint", false],
  ["client_attempt_id", "text", false],
  ["segment", "text", false],
  ["input_kind", "text", false],
  ["desk_kind", "text", false],
  ["material_id", "text", true],
  ["sentence_id", "text", true],
  ["batch_no", "smallint", true],
  ["input", "jsonb", true],
  ["output", "jsonb", true],
  ["no_reply", "text", true],
  ["check_kind", "text", true],
  ["result", "text", true],
  ["helped", "boolean", true],
  ["timing", "jsonb", true],
  ["created_at", TIME, false],
];
const columnsOf = (table: PgTable) =>
  Object.values(getTableColumns(table)).map((c) => [
    c.name,
    c.getSQLType(),
    !c.notNull,
  ]);
const refsOf = (table: PgTable) =>
  getTableConfig(table).foreignKeys.map((fk) => {
    const ref = fk.reference();
    return [
      ref.columns.map((c) => c.name).join(),
      getTableName(ref.foreignTable),
      fk.onDelete,
    ];
  });

describe("AI 읽기 수업의 표", () => {
  it("칸은 spec 표 그대로다", () => {
    expect(columnsOf(tutorLessons)).toEqual(LESSON_COLUMNS);
    expect(columnsOf(tutorTurns)).toEqual(TURN_COLUMNS);
  });

  it("세션이나 아이를 지우면 함께 지우고, 하던 수업의 글은 지우지 못한다", () => {
    expect(refsOf(tutorLessons)).toEqual([
      ["session_id", "sessions", "cascade"],
      ["profile_id", "profiles", "cascade"],
      ["lesson_id", "lessons", "restrict"],
    ]);
    expect(refsOf(tutorTurns)).toEqual([
      ["session_id", "sessions", "cascade"],
      ["profile_id", "profiles", "cascade"],
    ]);
  });

  it("두 표 모두 RLS 를 켠다", () => {
    expect(getTableConfig(tutorLessons).enableRLS).toBe(true);
    expect(getTableConfig(tutorTurns).enableRLS).toBe(true);
  });

  it("ai_calls.speed 는 비울 수 있는 글이다(앞서 쌓인 행에는 없다)", () => {
    const { speed } = getTableColumns(aiCalls);
    expect([speed.getSQLType(), speed.notNull, speed.hasDefault]).toEqual([
      "text",
      false,
      false,
    ]);
  });

  it("새 열거 값은 세 열거형의 끝에 있다", () => {
    expect(lessonKindEnum.enumValues.at(-1)).toBe("tutor");
    expect(sessionKindEnum.enumValues.at(-1)).toBe("tutor");
    expect(aiPurposeEnum.enumValues.at(-1)).toBe("reading_tutor");
  });
});

describe("마이그레이션 0014(더하기만)", () => {
  const sql = readFileSync(join(DRIZZLE, `${MIGRATION}.sql`), "utf8");
  const statements = sql
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  const enumValues = statements.slice(0, 3);
  const fk = (table: string, column: string, target: string, rule: string) =>
    `ALTER TABLE "${table}" ADD CONSTRAINT "${table}_${column}_${target}_id_fk" FOREIGN KEY ("${column}") REFERENCES "public"."${target}"("id") ON DELETE ${rule} ON UPDATE no action;`;

  it("든 문장은 spec 표의 1 ~ 7번뿐이고, 있던 것을 바꾸거나 지우는 문장이 없다", () => {
    expect(
      statements.map((s) =>
        s.startsWith("CREATE TABLE") ? s.split("(")[0]?.trim() : s,
      ),
    ).toEqual([
      `ALTER TYPE "public"."ai_purpose" ADD VALUE 'reading_tutor';`,
      `ALTER TYPE "public"."lesson_kind" ADD VALUE 'tutor';`,
      `ALTER TYPE "public"."session_kind" ADD VALUE 'tutor';`,
      `CREATE TABLE "tutor_lessons"`,
      `ALTER TABLE "tutor_lessons" ENABLE ROW LEVEL SECURITY;`,
      `CREATE TABLE "tutor_turns"`,
      `ALTER TABLE "tutor_turns" ENABLE ROW LEVEL SECURITY;`,
      `ALTER TABLE "ai_calls" ADD COLUMN "speed" text;`,
      fk("tutor_lessons", "session_id", "sessions", "cascade"),
      fk("tutor_lessons", "profile_id", "profiles", "cascade"),
      fk("tutor_lessons", "lesson_id", "lessons", "restrict"),
      fk("tutor_turns", "session_id", "sessions", "cascade"),
      fk("tutor_turns", "profile_id", "profiles", "cascade"),
      `CREATE UNIQUE INDEX "tutor_turns_session_turn_unique" ON "tutor_turns" USING btree ("session_id","turn_no");`,
      `CREATE UNIQUE INDEX "tutor_turns_client_attempt_id_unique" ON "tutor_turns" USING btree ("client_attempt_id");`,
      `CREATE INDEX "tutor_turns_profile_created_idx" ON "tutor_turns" USING btree ("profile_id","created_at");`,
    ]);
  });

  it("새 열거 값을 같은 마이그레이션 안에서 쓰지 않는다(한 거래 안에서는 쓸 수 없다)", () => {
    expect(statements.filter((s) => /'(tutor|reading_tutor)'/.test(s))).toEqual(
      enumValues,
    );
  });

  it("journal 의 열다섯째 줄이고 스냅숏이 0013 에서 이어 표 34개를 담는다", () => {
    const read = (file: string) =>
      JSON.parse(readFileSync(join(DRIZZLE, "meta", file), "utf8"));
    const journal = read("_journal.json") as {
      entries: { idx: number; tag: string }[];
    };
    expect(journal.entries.find((e) => e.tag === MIGRATION)?.idx).toBe(14);
    const [snap, prev] = [
      read("0014_snapshot.json"),
      read("0013_snapshot.json"),
    ];
    expect(snap.prevId).toBe(prev.id);
    const added = Object.keys(snap.tables).filter((t) => !(t in prev.tables));
    expect(added.sort()).toEqual([
      "public.tutor_lessons",
      "public.tutor_turns",
    ]);
    expect(Object.keys(snap.tables)).toHaveLength(34);
    for (const table of added)
      expect(snap.tables[table].isRLSEnabled, table).toBe(true);
  });
});
