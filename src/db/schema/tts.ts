// 읽어 주기 AI 음성 테이블 2(정본 5절 tts_calls · tts_status · 7절 'AI 음성' · 8절 'AI 음성 쉬는 중', 13절 C229 (5) · C255 · plan 접점 아).
// server-only 를 가져오지 않는다. 시각 열에 기본값을 두지 않는다(한 시계, 11절 (4-1)).
// tts_calls 에는 보낸 글과 받은 소리를 담는 칸이 없다(AC-28m — 글 없는 메타데이터만). operations.ts 가 다시 내보내 스키마 목록 · 마이그레이션 생성이 함께 본다.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { HOME_FAMILY_ID } from "../../core/family/home";
import { families } from "./family";
import { profiles, sessions } from "./learning";

const tstz = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "date" });
const day = (name: string) => date(name, { mode: "string" });

/** 합성의 쓰임(선생님 영어 · 선생님 한국어 줄 · 글 자료 · 확인 호출). */
export const ttsUseEnum = pgEnum("tts_use", [
  "teacher_en",
  "teacher_ko",
  "material",
  "probe",
]);
/** 글의 갈래(고정 글 · 호칭 든 고정 글 · 그때 만든 글). */
export const ttsTextKindEnum = pgEnum("tts_text_kind", [
  "fixed",
  "named",
  "made",
]);
/** 합성 호출의 결과(성공 · 타임아웃 · 오류 · 한도 · 쉬는 중). */
export const ttsResultEnum = pgEnum("tts_result", [
  "ok",
  "timeout",
  "error",
  "limit",
  "resting",
]);
/** 'AI 음성 쉬는 중'의 까닭(하루 글자 수 안전 상한 · 연결 장애 · 계정 확인 필요). */
export const ttsRestReasonEnum = pgEnum("tts_rest_reason", [
  "safety_chars",
  "outage",
  "account",
]);

export const ttsCalls = pgTable(
  "tts_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // 프로필 · 세션 삭제 때 비우고 글자 수 합계는 남긴다(5.1, ai_calls 와 같은 꼴)
    profileId: uuid("profile_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    sessionId: uuid("session_id").references(() => sessions.id, {
      onDelete: "set null",
    }),
    calledAt: tstz("called_at").notNull(),
    // 하루 글자 수 안전 상한은 학습일로 센다(8절)
    learningDay: day("learning_day").notNull(),
    use: ttsUseEnum("use").notNull(),
    textKind: ttsTextKindEnum("text_kind").notNull(),
    family: text("family").notNull(),
    voice: text("voice").notNull(),
    lang: text("lang").notNull(),
    // 소수 둘째 자리로 맞춘 빠르기(plan 정한 것 5 — 캐시 열쇠 · 허용 집합과 같은 자리 수)
    rate: numeric("rate", { precision: 4, scale: 2, mode: "string" }).notNull(),
    encoding: text("encoding").notNull(),
    // Google 로 보낸 글의 길이(글 자체는 남기지 않는다)
    chars: integer("chars").notNull(),
    // 고정 글만, 나머지(호칭 든 글 · 그때 만든 글)는 비운다
    cacheKey: text("cache_key"),
    // Google 호출 시간 · 서버 안 준비 시간(ms). 부르지 않은 행(쉬는 중 · 한도)은 Google 시간을 비운다
    googleMs: integer("google_ms"),
    prepMs: integer("prep_ms"),
    // 접근 토큰을 새로 받았는지. 토큰을 쓰지 않은 행은 비운다
    tokenFresh: boolean("token_fresh"),
    result: ttsResultEnum("result").notNull(),
    // 실패 갈래 이름만(오류 글 · 받은 본문은 남기지 않는다). 성공은 비운다
    errorCode: text("error_code"),
    // 가족을 지울 때 비우고 글자 수 합계는 남긴다. 위의 family 는 목소리의 갈래이고 이것과 다르다
    familyId: uuid("family_id")
      .default(HOME_FAMILY_ID)
      .references(() => families.id, { onDelete: "set null" }),
  },
  // 하루 글자 수 합 질의가 학습일로 돈다
  (t) => [index("tts_calls_learning_day_idx").on(t.learningDay)],
).enableRLS();

export const ttsStatus = pgTable(
  "tts_status",
  {
    // 집 전체 한 행(5절, ai_status 와 같은 꼴)
    id: smallint("id").primaryKey(),
    resting: boolean("resting").notNull(),
    reason: ttsRestReasonEnum("reason"),
    startedAt: tstz("started_at"),
    // 안전 상한일 때 풀리는 때(다음 학습일 시작)
    resumesAt: tstz("resumes_at"),
    // 장애 · 계정일 때 다음 확인 호출 시각
    nextCheckAt: tstz("next_check_at"),
    checkStep: smallint("check_step").notNull().default(0),
    // 마지막 성공 뒤 서로 다른 때로 센 실패 수 · 마지막으로 센 실패 시각(tts.down_failure_gap_seconds, C229 (5))
    failures: smallint("failures").notNull().default(0),
    lastFailureAt: tstz("last_failure_at"),
  },
  (t) => [check("tts_status_single_row_check", sql`${t.id} = 1`)],
).enableRLS();
