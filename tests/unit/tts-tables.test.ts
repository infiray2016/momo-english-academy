// 표 tts_calls · tts_status · 열거형 넷 · 마이그레이션 0011(읽어 주기 AI 음성 켜는 판 1 묶음 가 — plan '새 설정 키 · 마이그레이션' · 접점 아 ·
// 5절 · 13절 C229 (5) · C255). tts_calls 에는 보낸 글 · 받은 소리 칸이 없다(AC-28m). 앞 마이그레이션 0010 의 꼴(표 · RLS 켜기 · 참조)을 따른다.
// DB 에 닿지 않는다(적용 · RLS 실측은 CI 통합 시험 rls-grants 와 컨트롤러의 적용).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { families } from "@/db/schema/family";
import { profiles, sessions } from "@/db/schema/learning";
import * as operations from "@/db/schema/operations";
import {
  ttsCalls,
  ttsRestReasonEnum,
  ttsResultEnum,
  ttsStatus,
  ttsTextKindEnum,
  ttsUseEnum,
} from "@/db/schema/tts";
import { schemaTableNames } from "../../scripts/check-data-api";

const DRIZZLE = join(process.cwd(), "drizzle");
const MIGRATION = "0011_tts";
const PREV = "0010";

/** plan '새 설정 키 · 마이그레이션' 의 tts_calls 칸 표: [열, SQL 꼴, 비울 수 있는가]. */
const CALL_COLUMNS: readonly [string, string, boolean][] = [
  ["id", "uuid", false],
  ["profile_id", "uuid", true],
  ["session_id", "uuid", true],
  ["called_at", "timestamp with time zone", false],
  ["learning_day", "date", false],
  ["use", "tts_use", false],
  ["text_kind", "tts_text_kind", false],
  ["family", "text", false],
  ["voice", "text", false],
  ["lang", "text", false],
  ["rate", "numeric(4, 2)", false],
  ["encoding", "text", false],
  ["chars", "integer", false],
  ["cache_key", "text", true],
  ["google_ms", "integer", true],
  ["prep_ms", "integer", true],
  ["token_fresh", "boolean", true],
  ["result", "tts_result", false],
  ["error_code", "text", true],
  // 가족 칸(다른 가족 plan 가2, 마이그레이션 0016)
  ["family_id", "uuid", true],
];

/** tts_status 칸 표(ai_status 와 같은 꼴, 집 전체 한 행). */
const STATUS_COLUMNS: readonly [string, string, boolean][] = [
  ["id", "smallint", false],
  ["resting", "boolean", false],
  ["reason", "tts_rest_reason", true],
  ["started_at", "timestamp with time zone", true],
  ["resumes_at", "timestamp with time zone", true],
  ["next_check_at", "timestamp with time zone", true],
  ["check_step", "smallint", false],
  ["failures", "smallint", false],
  ["last_failure_at", "timestamp with time zone", true],
];

const columnsOf = (table: typeof ttsCalls | typeof ttsStatus) =>
  Object.values(getTableColumns(table)).map((c) => [
    c.name,
    c.getSQLType(),
    !c.notNull,
  ]);

describe("표 tts_calls · tts_status(plan 접점 아 · 5절)", () => {
  it("AC-28m tts_calls 의 칸은 plan 표 그대로이고 글 · 소리를 담을 칸(text · jsonb · bytea 의 글 칸)이 없다", () => {
    expect(getTableName(ttsCalls)).toBe("tts_calls");
    expect(columnsOf(ttsCalls)).toEqual(CALL_COLUMNS);
    const names = CALL_COLUMNS.map(([name]) => name);
    for (const name of ["text", "audio", "body", "content", "sentence"])
      expect(names).not.toContain(name);
    expect(
      CALL_COLUMNS.filter(([, type]) => type === "jsonb" || type === "bytea"),
    ).toEqual([]);
  });

  it("AC-28l tts_calls 는 프로필 · 세션 · 가족을 지울 때 그 칸만 비우고(행과 글자 수 합은 남음) 학습일 색인을 두며 RLS 를 켠다", () => {
    const config = getTableConfig(ttsCalls);
    const refs = config.foreignKeys.map((fk) => {
      const ref = fk.reference();
      return [
        ref.columns.map((c) => c.name),
        getTableName(ref.foreignTable),
        fk.onDelete,
      ];
    });
    expect(refs).toEqual([
      [["profile_id"], getTableName(profiles), "set null"],
      [["session_id"], getTableName(sessions), "set null"],
      [["family_id"], getTableName(families), "set null"],
    ]);
    expect(
      config.indexes.map((i) => [
        i.config.name,
        i.config.columns.map((c) => ("name" in c ? c.name : "")),
      ]),
    ).toEqual([["tts_calls_learning_day_idx", ["learning_day"]]]);
    expect(config.enableRLS).toBe(true);
  });

  it("AC-28j tts_status 는 ai_status 꼴의 한 행 표(id = 1 확인 제약)이고 RLS 를 켠다", () => {
    expect(getTableName(ttsStatus)).toBe("tts_status");
    expect(columnsOf(ttsStatus)).toEqual(STATUS_COLUMNS);
    const config = getTableConfig(ttsStatus);
    expect(config.checks.map((c) => c.name)).toEqual([
      "tts_status_single_row_check",
    ]);
    expect(config.enableRLS).toBe(true);
  });

  it("AC-28l 열거형 넷은 plan 의 값 그대로다(쓰임 · 글의 갈래 · 결과 · 쉬는 까닭)", () => {
    expect([ttsUseEnum.enumName, [...ttsUseEnum.enumValues]]).toEqual([
      "tts_use",
      ["teacher_en", "teacher_ko", "material", "probe"],
    ]);
    expect([ttsTextKindEnum.enumName, [...ttsTextKindEnum.enumValues]]).toEqual(
      ["tts_text_kind", ["fixed", "named", "made"]],
    );
    expect([ttsResultEnum.enumName, [...ttsResultEnum.enumValues]]).toEqual([
      "tts_result",
      ["ok", "timeout", "error", "limit", "resting"],
    ]);
    expect([
      ttsRestReasonEnum.enumName,
      [...ttsRestReasonEnum.enumValues],
    ]).toEqual(["tts_rest_reason", ["safety_chars", "outage", "account"]]);
  });

  it("AC-N32 operations 가 두 표를 다시 내보내 스키마의 테이블 목록(Data API 확인 · RLS 시험 · 식별자 대조가 읽는 것)에 든다", () => {
    expect(operations.ttsCalls).toBe(ttsCalls);
    expect(operations.ttsStatus).toBe(ttsStatus);
    expect(schemaTableNames()).toEqual(
      expect.arrayContaining(["tts_calls", "tts_status"]),
    );
  });
});

describe("마이그레이션 0011(더하기만)", () => {
  const sql = readFileSync(join(DRIZZLE, `${MIGRATION}.sql`), "utf8");
  const statements = sql
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter((s) => s !== "");

  it("AC-N32 든 것은 새 열거형 넷 · 표 둘 · 표마다 RLS 켜기 · 참조 둘 · 학습일 색인이고 지우거나 바꾸는 문장이 없다", () => {
    const heads = statements.map((s) => s.split("(")[0]?.trim());
    expect(heads).toEqual([
      `CREATE TYPE "public"."tts_rest_reason" AS ENUM`,
      `CREATE TYPE "public"."tts_result" AS ENUM`,
      `CREATE TYPE "public"."tts_text_kind" AS ENUM`,
      `CREATE TYPE "public"."tts_use" AS ENUM`,
      `CREATE TABLE "tts_calls"`,
      `ALTER TABLE "tts_calls" ENABLE ROW LEVEL SECURITY;`,
      `CREATE TABLE "tts_status"`,
      `ALTER TABLE "tts_status" ENABLE ROW LEVEL SECURITY;`,
      `ALTER TABLE "tts_calls" ADD CONSTRAINT "tts_calls_profile_id_profiles_id_fk" FOREIGN KEY`,
      `ALTER TABLE "tts_calls" ADD CONSTRAINT "tts_calls_session_id_sessions_id_fk" FOREIGN KEY`,
      `CREATE INDEX "tts_calls_learning_day_idx" ON "tts_calls" USING btree`,
    ]);
    for (const s of statements) {
      expect(s).toMatch(/^(CREATE|ALTER) (TYPE|TABLE|INDEX) "/);
      expect(s).not.toMatch(
        /\b(DROP|RENAME|INSERT|DELETE FROM|SET DATA TYPE|SET NOT NULL|GRANT)\b/,
      );
    }
  });

  it("AC-N32 0011 은 journal 의 열두째 줄이고 스냅숏이 0010 에서 이어 두 표를 RLS 켬으로 담는다", () => {
    const journal = JSON.parse(
      readFileSync(join(DRIZZLE, "meta/_journal.json"), "utf8"),
    ) as { entries: { idx: number; tag: string; breakpoints: boolean }[] };
    expect(journal.entries.find((e) => e.tag === MIGRATION)).toMatchObject({
      idx: 11,
      breakpoints: true,
    });
    const snap = JSON.parse(
      readFileSync(join(DRIZZLE, "meta/0011_snapshot.json"), "utf8"),
    ) as {
      prevId: string;
      tables: Record<string, { isRLSEnabled: boolean }>;
    };
    const prev = JSON.parse(
      readFileSync(join(DRIZZLE, `meta/${PREV}_snapshot.json`), "utf8"),
    ) as { id: string };
    expect(snap.prevId).toBe(prev.id);
    expect(snap.tables["public.tts_calls"]?.isRLSEnabled).toBe(true);
    expect(snap.tables["public.tts_status"]?.isRLSEnabled).toBe(true);
  });
});
