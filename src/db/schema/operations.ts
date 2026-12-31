// 설정 · 인증 · AI · 알림 · 신고 테이블 8(정본 5절 · 6.1 · 8절, plan-p03a 파일별 값 2 · 3).
// server-only 를 가져오지 않는다. 시각 열에 기본값을 두지 않는다(한 시계, 11절 (4-1)).
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { HOME_FAMILY_ID } from "../../core/family/home";
import {
  aiCallStatusEnum,
  aiPurposeEnum,
  aiRestReasonEnum,
  eventActorEnum,
  lessons,
  levelTestItems,
  parentAuthKindEnum,
  placementItems,
  progressEventKindEnum,
  reportReasonEnum,
  reportSourceEnum,
  reportStatusEnum,
  settingScopeEnum,
} from "./content";
import { families } from "./family";
import { jsonb } from "./jsonb";
import { profiles, sessions } from "./learning";

// 가족 표 둘(families · family_consents)은 family.ts 에 두고 아래 tts 와 같은 까닭으로 다시 내보낸다(다른 가족 plan 가2).
export * from "./family";
// 읽어 주기 AI 음성 표 둘(tts_calls · tts_status)은 tts.ts 에 두고 여기서 다시 내보낸다 — 이 모듈을 읽는 스키마 목록
// (서버 DB · 마이그레이션 생성 · 식별자 대조 · 접근 제어 시험)이 고침 없이 함께 본다(AI 음성 plan 묶음 가).
export * from "./tts";

const tstz = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "date" });
const day = (name: string) => date(name, { mode: "string" });

export const settings = pgTable(
  "settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull(),
    scope: settingScopeEnum("scope").notNull(),
    // 집 전체 키와 프로필 키의 기본 행은 비운다(12절, B5-19)
    profileId: uuid("profile_id").references(() => profiles.id, {
      onDelete: "cascade",
    }),
    value: jsonb("value").notNull(),
    // 설정 판 — settings 전체의 변경 일련번호(5절)
    version: bigint("version", { mode: "number" }).notNull(),
  },
  (t) => [
    unique("settings_key_profile_unique")
      .on(t.key, t.profileId)
      .nullsNotDistinct(),
    check(
      "settings_household_no_profile_check",
      sql`${t.scope} <> 'household' OR ${t.profileId} IS NULL`,
    ),
  ],
).enableRLS();

export const settingsHistory = pgTable("settings_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull(),
  profileId: uuid("profile_id").references(() => profiles.id, {
    onDelete: "cascade",
  }),
  oldValue: jsonb("old_value"),
  newValue: jsonb("new_value").notNull(),
  changedAt: tstz("changed_at").notNull(),
  // 적용 시작 단원
  appliesFrom: text("applies_from"),
  // 값은 P7 이 정한다('시드 적재' 등, C56 (4))
  source: text("source").notNull(),
}).enableRLS();

export const parentAuth = pgTable(
  "parent_auth",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: parentAuthKindEnum("kind").notNull(),
    pinHash: text("pin_hash"),
    // 접근 코드 실패를 세는 IP 행(C56 (3))
    ipHash: text("ip_hash"),
    failedCount: smallint("failed_count").notNull().default(0),
    lockedUntil: tstz("locked_until"),
    updatedAt: tstz("updated_at").notNull(),
    // PIN 의 가족. 접근 코드의 IP 행은 코드를 맞히기 전이라 가족에 속하지 않는다. 옛 앱이 넣는 IP 행은 기본값(우리 집)이 되지만 아무도 읽지 않는다
    familyId: uuid("family_id")
      .default(HOME_FAMILY_ID)
      .references(() => families.id, { onDelete: "cascade" }),
  },
  (t) => [
    unique("parent_auth_ip_hash_unique").on(t.ipHash),
    // 가족마다 PIN 하나(다른 가족 spec 설계 4 의 3)
    uniqueIndex("parent_auth_family_pin_unique")
      .on(t.familyId)
      .where(sql`${t.kind} = 'pin'`),
    // 빈 값끼리는 겹침으로 보지 않으므로 PIN 의 가족은 비울 수 없게 한다
    check(
      "parent_auth_pin_family_check",
      sql`${t.kind} <> 'pin' OR ${t.familyId} IS NOT NULL`,
    ),
    // 앱 전체에 PIN 하나이던 옛 색인. 마이그레이션 B 에서 없앤다
    uniqueIndex("parent_auth_one_pin_unique")
      .on(t.kind)
      .where(sql`${t.kind} = 'pin'`),
    check(
      "parent_auth_kind_columns_check",
      sql`(${t.kind} = 'pin' AND ${t.ipHash} IS NULL) OR (${t.kind} = 'access_ip' AND ${t.ipHash} IS NOT NULL AND ${t.pinHash} IS NULL)`,
    ),
  ],
).enableRLS();

export const aiCalls = pgTable(
  "ai_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // 프로필 삭제 때 비우고 비용 합계는 남긴다(5.1)
    profileId: uuid("profile_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    sessionId: uuid("session_id").references(() => sessions.id, {
      onDelete: "set null",
    }),
    calledAt: tstz("called_at").notNull(),
    // 하루 안전 상한은 학습일로 센다(3.1, C56 (2))
    learningDay: day("learning_day").notNull(),
    purpose: aiPurposeEnum("purpose").notNull(),
    requestedModel: text("requested_model").notNull(),
    answeredModel: text("answered_model"),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheWriteTokens: integer("cache_write_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull(),
    costUsd: numeric("cost_usd", {
      precision: 12,
      scale: 6,
      mode: "string",
    }).notNull(),
    // '단가 없음'(6.1, C56 (2))
    priceMissing: boolean("price_missing").notNull().default(false),
    latencyMs: integer("latency_ms"),
    firstSentenceMs: integer("first_sentence_ms"),
    status: aiCallStatusEnum("status").notNull(),
    // 실패 갈래(값 6 의 errorCode). 성공 · 거절 · 안전 상한은 비우고, 검증 실패는 읽지 못한 까닭을 적는다(2026-11-07 fix r1, 끝맺음 턴은 비움 · 읽었지만 앱이 고친 행은 비움 · 받은 1~3단계 빈 tori_en 막힘은 empty_tori_en_stuck).
    // 값은 `<갈래>` 또는 `<갈래>:<HTTP 상태>` 꼴(timeout · connection · server:529 · same_error:404 …, C63 (3))
    errorCode: text("error_code"),
    // 응답이 실제로 나온 속도(API 의 usage.speed — standard · fast). 빠른 출력을 쓰지 않는 호출과 이 칸이 생기기 전의 행은 비어 있다
    speed: text("speed"),
    // 가족을 지울 때 비우고 비용 합계는 남긴다
    familyId: uuid("family_id")
      .default(HOME_FAMILY_ID)
      .references(() => families.id, { onDelete: "set null" }),
  },
  // 하루 합 질의가 호출마다 학습일로 돈다(C63 (3))
  (t) => [index("ai_calls_learning_day_idx").on(t.learningDay)],
).enableRLS();

export const aiStatus = pgTable(
  "ai_status",
  {
    // 집 전체 한 행(5절)
    id: smallint("id").primaryKey(),
    resting: boolean("resting").notNull(),
    reason: aiRestReasonEnum("reason"),
    startedAt: tstz("started_at"),
    resumesAt: tstz("resumes_at"),
    nextCheckAt: tstz("next_check_at"),
    checkStep: smallint("check_step").notNull().default(0),
    // 쉬는 상태에 들게 한 마지막 실패 호출의 모델(C1)
    checkModel: text("check_model"),
    consecutiveFailures: smallint("consecutive_failures").notNull().default(0),
    // 마지막으로 센 실패 시각(ai.down_failure_gap_seconds · ai.down_failure_window_minutes, C18 보완 1)
    lastFailureAt: tstz("last_failure_at"),
  },
  (t) => [check("ai_status_single_row_check", sql`${t.id} = 1`)],
).enableRLS();

export const progressEvents = pgTable("progress_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  kind: progressEventKindEnum("kind").notNull(),
  target: jsonb("target").notNull(),
  oldValue: jsonb("old_value"),
  newValue: jsonb("new_value"),
  actor: eventActorEnum("actor").notNull(),
  occurredAt: tstz("occurred_at").notNull(),
}).enableRLS();

export const parentAlerts = pgTable("parent_alerts", {
  id: uuid("id").primaryKey().defaultRandom(),
  // 집 전체 알림이면 비운다
  profileId: uuid("profile_id").references(() => profiles.id, {
    onDelete: "cascade",
  }),
  // 4절 알림 목록. 값은 P9 · 1-나가 정한다(C56 (4))
  kind: text("kind").notNull(),
  thresholdKey: text("threshold_key"),
  value: jsonb("value"),
  learningDay: day("learning_day").notNull(),
  createdAt: tstz("created_at").notNull(),
  acknowledgedAt: tstz("acknowledged_at"),
  familyId: uuid("family_id")
    .notNull()
    .default(HOME_FAMILY_ID)
    .references(() => families.id, { onDelete: "cascade" }),
}).enableRLS();

export const seedReports = pgTable("seed_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id").references(() => profiles.id, {
    onDelete: "cascade",
  }),
  lessonId: uuid("lesson_id").references(() => lessons.id, {
    onDelete: "restrict",
  }),
  levelTestItemId: uuid("level_test_item_id").references(
    () => levelTestItems.id,
    { onDelete: "restrict" },
  ),
  placementItemId: uuid("placement_item_id").references(
    () => placementItems.id,
    { onDelete: "restrict" },
  ),
  // 문항 번호, 회화는 '(장, 턴)'
  itemRef: text("item_ref"),
  reporter: reportSourceEnum("reporter").notNull(),
  reason: reportReasonEnum("reason").notNull(),
  memo: text("memo"),
  status: reportStatusEnum("status").notNull(),
  // 확인 사유
  resolutionNote: text("resolution_note"),
  // 정정 판
  correctedVersion: text("corrected_version"),
  reportedAt: tstz("reported_at").notNull(),
}).enableRLS();
