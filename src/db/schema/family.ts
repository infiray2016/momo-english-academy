// 가족 표 둘(다른 가족 spec 설계 6, 13절 C366 — 마이그레이션 0016).
// server-only 를 가져오지 않는다. 시각 열에 기본값을 두지 않는다(한 시계, 11절 (4-1)).
// learning · operations · tts 가 이 파일을 가져가므로 여기서는 그 파일들을 가져오지 않는다. operations.ts 가 다시 내보내 스키마 목록이 함께 본다.
import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
// drizzle-kit 이 '@/' 를 풀지 못하므로 상대 경로로 가져온다
import { FIRST_CODE_GENERATION } from "../../core/family/home";

const tstz = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "date" });

/** 가족의 상태(초대함 · 쓰는 중 · 멈춤). */
export const familyStatusEnum = pgEnum("family_status", [
  "invited",
  "active",
  "paused",
]);

export const families = pgTable(
  "families",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // 요청자가 알아볼 이름. 부모의 이름 · 연락처는 담지 않는다
    label: text("label").notNull(),
    status: familyStatusEnum("status").notNull(),
    isHome: boolean("is_home").notNull().default(false),
    // 코드의 HMAC. 비어 있으면 코드로 찾을 수 없다. 요청자의 집은 환경 변수의 코드를 그대로 쓰므로 처음에 비어 있다
    codeLookup: text("code_lookup"),
    // 새 코드를 만들 때마다 1 씩 는다. 쿠키의 세대가 이 값과 다르면 다시 코드를 묻는다
    codeGeneration: integer("code_generation")
      .notNull()
      .default(FIRST_CODE_GENERATION),
    // 집이 자기 코드를 정한 때. 비어 있으면 링크로만 들어온 집이라 자기 코드를 정하게 한다(요청자의 집은 묻지 않는다). 새 링크를 만들면 비운다
    ownCodeSetAt: tstz("own_code_set_at"),
    inviteExpiresAt: tstz("invite_expires_at"),
    // 요청자가 보내는 'PIN 다시 정하기' 링크의 HMAC 과 기한(한 번)
    recoveryLookup: text("recovery_lookup"),
    recoveryExpiresAt: tstz("recovery_expires_at"),
    // 부모가 보관하는 복구 코드의 HMAC(C370). 기한이 없고, 쓰면 새 코드로 바뀐다. 링크를 만들어도 그대로 남게 칸을 나눈다
    keptRecoveryLookup: text("kept_recovery_lookup"),
    createdAt: tstz("created_at").notNull(),
    // 요청자의 집은 시작한 때를 알 수 없어 비어 있다
    startedAt: tstz("started_at"),
    pausedAt: tstz("paused_at"),
  },
  (t) => [
    unique("families_code_lookup_unique").on(t.codeLookup),
    // 요청자의 집은 하나다
    uniqueIndex("families_one_home_unique")
      .on(t.isHome)
      .where(sql`${t.isHome}`),
  ],
).enableRLS();

export const familyConsents = pgTable(
  "family_consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    familyId: uuid("family_id")
      .notNull()
      .references(() => families.id, { onDelete: "cascade" }),
    // 동의한 안내의 판 번호
    noticeVersion: integer("notice_version").notNull(),
    agreedAt: tstz("agreed_at").notNull(),
  },
  // 두 번 눌러도 한 판에 한 줄이다
  (t) => [
    unique("family_consents_family_version_unique").on(
      t.familyId,
      t.noticeVersion,
    ),
  ],
).enableRLS();
