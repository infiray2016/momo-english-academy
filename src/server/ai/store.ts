import "server-only";
// AI 호출 기록 · 단가표 읽기 · 하루 사용량 · 같은 오류 세기 · 알림 한 번(6.1 · 5절 · C17 · C56 (2) · C63 (3), plan-p09a 파일별 값 8).
// 시각은 부르는 쪽이 한 시계 값으로 넘긴다. 질의 SQL 안에 now() 를 쓰지 않는다(P3a 검토 메모).
// 프롬프트 · 응답 본문은 저장하지 않는다(5절 · AC-8c).
import {
  and,
  count,
  eq,
  inArray,
  isNull,
  like,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { AiPurpose } from "@/core/ai/combo";
import { ModelCapabilitiesSchema } from "@/core/ai/combo";
import {
  type PriceBook,
  type PriceRowLike,
  priceBookOf,
  sumToMicros,
} from "@/core/ai/cost";
import { costAlertKeyOf } from "@/core/ai/cost-alert";
import {
  LEAD_NARROW_RECORD_TAG,
  LEAD_RECORD_TAG,
  TALK_CHAT_RECORD_TAG,
} from "@/core/conversation/lead-call-tags";
import { modelPrices } from "@/db/schema/content";
import { profiles } from "@/db/schema/learning";
import { aiCalls, parentAlerts } from "@/db/schema/operations";
import type { Db } from "@/server/db";

/** 같은 오류 갈래의 error_code 머리(값 6). LIKE 의 '_' 는 한 글자 와일드카드라 백슬래시로 이스케이프해 글자 그대로 맞춘다(검토 M-5). */
const SAME_ERROR_CODE_PATTERN = "same\\_error:%";
/**
 * 새 회화 엔진의 표지(lead · lead.narrow — '<표지>:<갈래>')를 앞에 단 같은 오류 행도 같은 갈래로 센다(13절 C241 보완 · 검토 rev-s1 I-4). 표지는
 * 방식별로 셀 몫이라 갈래의 열쇠에 섞지 않는다. 그 밖의 표지(질문 다시 쓰기 question_retry)를 단 행은 지금처럼 세지 않는다(지금 엔진의 셈 그대로).
 * 이야기 방식 대화 호출의 표지(chat)도 같다(spec '회화 대화 구조 R' 설계 2 — 지금 엔진의 실패와 같은 오류로 세어 알림이 그대로 걸림, 묶음 S0).
 */
const LEAD_SAME_ERROR_CODE_PATTERNS = [
  LEAD_RECORD_TAG,
  LEAD_NARROW_RECORD_TAG,
  TALK_CHAT_RECORD_TAG,
].map((tag) => `${tag}:${SAME_ERROR_CODE_PATTERN}`);

/** 같은 오류로 세는 error_code 꼴 전부(표지 없는 꼴 + 표지를 단 꼴, LIKE 글). */
export const SAME_ERROR_CODE_PATTERNS: readonly string[] = [
  SAME_ERROR_CODE_PATTERN,
  ...LEAD_SAME_ERROR_CODE_PATTERNS,
];

/**
 * ai.down_after_failures 셈(같은 오류 알림 · 1-나의 이어진 실패 수) 밖의 목적: 기록 전용 평가 호출(talk_chat_eval)은 실패를 넣지 않고, 성공이 다른
 * 목적(대화 호출)의 셈을 끊지도 않는다(spec '회화 대화 구조 R' 설계 8-2 · M-9 · 우려 8, 묶음 S0). 셈은 목적별이라 그 목적의 셈만 늘 0 이다.
 */
const DOWN_COUNT_EXCLUDED_PURPOSES: readonly AiPurpose[] = ["talk_chat_eval"];

/**
 * 이 목적의 호출이 ai.down_after_failures 셈에 드는가(목적 판단 — 실패 갈래 판단 core/ai/failure 의 countsTowardDown 과 다른 함수, 검토 rev-chat-s0 M-2).
 * 평가 호출은 같은 오류 알림도 세지 않는다(spec 8-2 '셈 밖'을 넓게 읽음 — 평가 호출의 설정 오류는 켜기 전 관문이 비교 기록의 판정 없음 수와 까닭으로 본다).
 */
export function purposeCountsTowardDown(purpose: AiPurpose): boolean {
  return !DOWN_COUNT_EXCLUDED_PURPOSES.includes(purpose);
}

export type AiCallStatus = (typeof aiCalls.$inferInsert)["status"];

/**
 * 어느 집의 호출인가. 아이가 있으면 그 아이의 집으로 적고, 아이가 없으면 집을 꼭 받는다. ai_calls 는 가족이 비어도 넣어지므로 형으로 막는다(13절 C366).
 */
export type AiCallOwner =
  | { profileId: string; familyId?: undefined }
  | { profileId: null; familyId: string };

/** ai_calls 한 행(6.1 · C56 (2) · C63 (3) 의 열). costUsd 는 소수 여섯 자리 글, errorCode 는 값 6. */
export type AiCallRow = AiCallOwner & AiCallFacts;
export type AiCallFacts = {
  sessionId: string | null;
  calledAt: Date;
  learningDay: string;
  purpose: AiPurpose;
  requestedModel: string;
  answeredModel: string | null;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  costUsd: string;
  priceMissing: boolean;
  latencyMs: number | null;
  firstSentenceMs?: number | null;
  status: AiCallStatus;
  errorCode: string | null;
  /** 응답이 실제로 나온 속도(usage.speed). 빠른 출력을 쓰지 않는 호출은 넣지 않는다. */
  speed?: string | null;
};

/** 시도 하나 = 한 행. 넣은 행의 id 를 돌려준다. */
export async function insertAiCall(db: Db, row: AiCallRow): Promise<string> {
  const [inserted] = await db
    .insert(aiCalls)
    .values({
      profileId: row.profileId,
      // 회화 한 차례에 질의를 더하지 않게 넣는 문장 안에서 아이의 집을 읽는다
      familyId:
        row.profileId === null
          ? row.familyId
          : sql`(select ${profiles.familyId} from ${profiles} where ${profiles.id} = ${row.profileId})`,
      sessionId: row.sessionId,
      calledAt: row.calledAt,
      learningDay: row.learningDay,
      purpose: row.purpose,
      requestedModel: row.requestedModel,
      answeredModel: row.answeredModel,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      cacheWriteTokens: row.cacheWriteTokens,
      cacheReadTokens: row.cacheReadTokens,
      costUsd: row.costUsd,
      priceMissing: row.priceMissing,
      latencyMs: row.latencyMs,
      firstSentenceMs: row.firstSentenceMs ?? null,
      status: row.status,
      errorCode: row.errorCode,
      speed: row.speed ?? null,
    })
    .returning({ id: aiCalls.id });
  if (!inserted) throw new Error("ai_calls 행을 넣지 못했다");
  return inserted.id;
}

/**
 * model_prices 줄을 모두 읽고(여남은 줄) capabilities 를 규격으로 검증해 그날 쓰는 단가표를 만든다.
 * 조합 칸이 어긋난 모델은 그 모델의 줄을 모두 빼고 서버 경고를 남긴다. 날짜 고르기는 priceBookOf 하나다(SQL 에 두지 않는다).
 * onDay 는 호출의 학습일(위험 7).
 */
export async function loadPriceBook(db: Db, onDay: string): Promise<PriceBook> {
  const rows = await db
    .select({
      model: modelPrices.model,
      effectiveFrom: modelPrices.effectiveFrom,
      inputUsd: modelPrices.inputUsdPerMtok,
      outputUsd: modelPrices.outputUsdPerMtok,
      cacheWriteUsd: modelPrices.cacheWriteUsdPerMtok,
      cacheReadUsd: modelPrices.cacheReadUsdPerMtok,
      capabilities: modelPrices.capabilities,
    })
    .from(modelPrices);

  const broken = new Set<string>();
  const valid: PriceRowLike[] = [];
  for (const { capabilities, ...row } of rows) {
    const caps = ModelCapabilitiesSchema.safeParse(capabilities);
    if (!caps.success) {
      broken.add(row.model);
      continue;
    }
    valid.push({ ...row, caps: caps.data });
  }
  for (const model of broken) {
    console.warn(
      `[ai] model_prices 의 조합 칸이 규격에 맞지 않아 그 모델 줄을 뺀다: ${model}`,
    );
  }
  return priceBookOf(
    valid.filter((row) => !broken.has(row.model)),
    onDay,
  );
}

/** 그 학습일에 그 아이가 AI 를 부른 수. 확인 호출과 막힌 호출(safety_cap — 부른 것이 아니다)은 세지 않는다. */
export async function dailyCallsOf(
  db: Db,
  { profileId, learningDay }: { profileId: string; learningDay: string },
): Promise<number> {
  const [row] = await db
    .select({ calls: count() })
    .from(aiCalls)
    .where(and(eq(aiCalls.profileId, profileId), countedOn(learningDay)));
  return row?.calls ?? 0;
}

/** 그 학습일에 AI 를 부른 아이마다의 호출 수(dailyCallsOf 와 같은 셈)와 그 아이의 집. */
export async function dailyCallsByProfile(
  db: Db,
  learningDay: string,
): Promise<{ familyId: string; profileId: string; calls: number }[]> {
  const rows = await db
    .select({
      familyId: aiCalls.familyId,
      profileId: aiCalls.profileId,
      calls: count(),
    })
    .from(aiCalls)
    .where(countedOn(learningDay))
    .groupBy(aiCalls.familyId, aiCalls.profileId);
  // 지운 아이와 지운 집의 줄은 빠진다
  return rows.flatMap(({ familyId, profileId, calls }) =>
    familyId === null || profileId === null
      ? []
      : [{ familyId, profileId, calls }],
  );
}

const countedOn = (learningDay: string) =>
  and(
    eq(aiCalls.learningDay, learningDay),
    ne(aiCalls.purpose, "probe"),
    ne(aiCalls.status, "safety_cap"),
  );

/** 호출 시각이 그 달력 달(app.timezone)인 행(C63 (1) — 학습일이 아니라 호출 시각의 달). month 는 monthKeyOf 의 값이다. */
export function calledInMonth(month: string, timeZone: string): SQL {
  // 학습일은 달력 날짜와 같거나 하루 앞이라, 학습일 색인으로 먼저 좁힌다
  return sql`(${aiCalls.learningDay} >= (${`${month}-01`}::date - 1) and to_char(${aiCalls.calledAt} at time zone ${timeZone}, 'YYYY-MM') = ${month})`;
}

/** 집마다의 Claude 비용(마이크로달러, 확인 호출 제외). 지운 집들의 비용은 familyId 가 null 인 한 줄이다. */
export type FamilyAiCost = {
  familyId: string | null;
  dayMicros: number;
  monthMicros: number;
};

/** 그 학습일과 달력 달의 비용을 집마다 한 질의로 더한다. */
export async function aiCostsByFamily(
  db: Db,
  {
    learningDay,
    month,
    timeZone,
  }: { learningDay: string; month: string; timeZone: string },
): Promise<FamilyAiCost[]> {
  const onDay = eq(aiCalls.learningDay, learningDay);
  const inMonth = calledInMonth(month, timeZone);
  const costWhen = (when: SQL) =>
    sql<string | null>`(sum(${aiCalls.costUsd}) filter (where ${when}))::text`;
  const rows = await db
    .select({
      familyId: aiCalls.familyId,
      day: costWhen(onDay),
      month: costWhen(inMonth),
    })
    .from(aiCalls)
    .where(and(ne(aiCalls.purpose, "probe"), or(onDay, inMonth)))
    .groupBy(aiCalls.familyId);
  return rows.map((row) => ({
    familyId: row.familyId,
    dayMicros: sumToMicros(row.day),
    monthMicros: sumToMicros(row.month),
  }));
}

/** 같은 목적 · 학습일의 '다시 보내도 같은 오류' 행 수(C17). */
export async function sameErrorCount(
  db: Db,
  { purpose, learningDay }: { purpose: AiPurpose; learningDay: string },
): Promise<number> {
  if (!purposeCountsTowardDown(purpose)) return 0;
  const [row] = await db
    .select({ n: count() })
    .from(aiCalls)
    .where(
      and(
        eq(aiCalls.purpose, purpose),
        eq(aiCalls.learningDay, learningDay),
        eq(aiCalls.status, "error"),
        or(
          like(aiCalls.errorCode, SAME_ERROR_CODE_PATTERN),
          ...LEAD_SAME_ERROR_CODE_PATTERNS.map((pattern) =>
            like(aiCalls.errorCode, pattern),
          ),
        ),
      ),
    );
  return row?.n ?? 0;
}

/** 하루 호출 수 알림 기준(아이마다 다른 값). 나머지 기준은 모두 집 전체 값이다. */
export const DAILY_CALL_ALERT_KEY = "ai.daily_call_alert";
export const dailyCallAlertSchema = z.int().min(1);

export type AlertOnce = {
  /** 알림을 받는 집. */
  familyId: string;
  kind: string;
  /** 집 전체 알림이면 null. */
  profileId: string | null;
  thresholdKey: string | null;
  /** 같은 알림이 앞 버전에서 가졌을 수 있는 기준 키(alertsNotMade 만 본다). */
  formerKeys?: readonly string[];
  learningDay: string;
  /** 없거나 null 이면 SQL NULL 로 둔다(JSON null 을 뜻으로 쓰지 않는다, P3a 메모). */
  value?: unknown;
  createdAt: Date;
  /** day: (집, 종류, 프로필, 기준 키, 학습일)마다 한 번. key: (집, 종류, 프로필, 기준 키)마다 한 번(달은 기준 키에 넣는다). */
  once: "day" | "key";
};

/**
 * 아직 만들지 않은 알림만 남긴다(createAlertOnce 와 같은 '같은 행' 판정을 읽기 한 번으로 한다). 부르는 일이 잦은 곳이 이미 있는 알림마다 잠금
 * 거래를 열지 않게 먼저 거른다. 겹쳐 만들지 않는 일은 여전히 createAlertOnce 가 지킨다. 앞 버전의 기준 키로 남은 행은 지금 꼴로 읽어 견준다(행은 고치지
 * 않는다).
 */
export async function alertsNotMade(
  db: Db,
  alerts: readonly AlertOnce[],
): Promise<AlertOnce[]> {
  if (alerts.length === 0) return [];
  const keys = alerts.flatMap((a) => [
    ...(a.thresholdKey === null ? [] : [a.thresholdKey]),
    ...(a.formerKeys ?? []),
  ]);
  const rows = await db
    .select({
      familyId: parentAlerts.familyId,
      kind: parentAlerts.kind,
      profileId: parentAlerts.profileId,
      thresholdKey: parentAlerts.thresholdKey,
      value: parentAlerts.value,
      learningDay: parentAlerts.learningDay,
    })
    .from(parentAlerts)
    .where(
      and(
        inArray(parentAlerts.familyId, [
          ...new Set(alerts.map((a) => a.familyId)),
        ]),
        inArray(parentAlerts.kind, [...new Set(alerts.map((a) => a.kind))]),
        or(
          inArray(parentAlerts.thresholdKey, keys),
          isNull(parentAlerts.thresholdKey),
        ),
      ),
    );
  const made = rows.map((row) => ({
    ...row,
    thresholdKey: costAlertKeyOf(row.thresholdKey, row.value),
  }));
  return alerts.filter(
    (a) =>
      !made.some(
        (m) =>
          m.familyId === a.familyId &&
          m.kind === a.kind &&
          m.profileId === a.profileId &&
          m.thresholdKey === a.thresholdKey &&
          (a.once === "key" || m.learningDay === a.learningDay),
      ),
  );
}

/**
 * 알림을 한 번만 만든다. 한 트랜잭션에서 (집 · 종류 · 프로필 · 기준 키) 자문 잠금을 잡고, 같은 행이 없을 때만 넣는다.
 * 넣었으면 true. 하루에 한 번이면 day, 달마다 한 번이면 key 로 쓴다(비용 알림은 cost-watch.ts).
 */
export async function createAlertOnce(
  db: Db,
  {
    familyId,
    kind,
    profileId,
    thresholdKey,
    learningDay,
    value,
    createdAt,
    once,
  }: AlertOnce,
): Promise<boolean> {
  const lockKey = JSON.stringify([familyId, kind, profileId, thresholdKey]);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey}))`);
    const [existing] = await tx
      .select({ id: parentAlerts.id })
      .from(parentAlerts)
      .where(
        and(
          eq(parentAlerts.familyId, familyId),
          eq(parentAlerts.kind, kind),
          profileId === null
            ? isNull(parentAlerts.profileId)
            : eq(parentAlerts.profileId, profileId),
          thresholdKey === null
            ? isNull(parentAlerts.thresholdKey)
            : eq(parentAlerts.thresholdKey, thresholdKey),
          once === "day"
            ? eq(parentAlerts.learningDay, learningDay)
            : undefined,
        ),
      )
      .limit(1);
    if (existing) return false;
    await tx.insert(parentAlerts).values({
      familyId,
      kind,
      profileId,
      thresholdKey,
      learningDay,
      createdAt,
      ...(value === undefined || value === null ? {} : { value }),
    });
    return true;
  });
}
