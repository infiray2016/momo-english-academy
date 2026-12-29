import "server-only";
// 부모 화면이 학습 기록을 읽는 한 곳(부모 화면 1차 plan '접점' readActivity). sessions · attempts · talk_turns 는 이 파일에서만 읽고, 다른 조각과
// 글은 여기서 낸 꼴만 쓴다. 기록의 저장 꼴이 바뀌면 이 파일의 안쪽만 고친다. 셈은 순수 함수(core/parent/activity)가 한다.
// 시각은 문맥(ctx.now · ctx.today)과 기록에서만 오고 질의 SQL 안에 now() 를 쓰지 않는다.
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  max,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { TALK_CLOSING_ACTIVITY_NO } from "@/core/conversation/attempt";
import { learningDayOf } from "@/core/learning-day";
import {
  type Activity,
  activityOf,
  lastRecordAt,
  type SessionRecord,
} from "@/core/parent/activity";
import { unitDaysOf } from "@/core/parent/conditions";
import type { ReadingRecord } from "@/core/parent/reading-record";
import { RECORD_KINDS } from "@/core/parent/records";
import { isTopicLesson, TOPIC_KINDS } from "@/core/parent/topic";
import { type Area, TUTOR_KIND } from "@/core/seed/structure";
import { parseAttemptInput } from "@/core/session/attempt";
import { type FeedbackValue, feedbackStateOf } from "@/core/writing/feedback";
import { lessons } from "@/db/schema/content";
import {
  attempts,
  sessions,
  talkTurns,
  tutorLessons,
  tutorTurns,
} from "@/db/schema/learning";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";
import { rewriteSourceOf } from "@/server/writing/status";
import type { ParentContext } from "./context";

/** 학습일 하나가 걸치는 순간의 넉넉한 테두리(어느 시간대 · 하루 시작 시각이어도 든다). 정확한 날은 읽은 뒤에 가른다. */
const DAYS_BEFORE = 1;
const DAYS_AFTER = 3;
const utcDay = (day: string, shift: number): Date => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + shift);
  return at;
};

/**
 * 회화의 표지 행(끝맺음 기록 · 입구와 비교 표지)이 아닌 시도. 표지는 아이가 한 일이 아니고 홈 진입 정리가 나중 시각으로 넣기도 한다
 * (server/conversation closeIdleTalks). 표지는 모두 이 번호를 쓴다(core/conversation/lead-turn-core LEAD_OPEN_ACTIVITY_NO 도 같은 값).
 */
const notMark = ne(attempts.activityNo, TALK_CLOSING_ACTIVITY_NO);

/**
 * 아이가 한 AI 읽기 수업의 차례. 수업을 닫으며 적은 차례(답을 받지 못한 까닭이 있고 닫은 때와 시각이 같음)는 뺀다: 하루 지나 저절로 닫힌 수업에서는 아이가 없던
 * 때이고, 넣으면 하지 않은 날에 '중단'이 뜬다.
 */
const atChildTime = or(
  isNull(tutorLessons.closedAt),
  ne(tutorTurns.createdAt, tutorLessons.closedAt),
  isNull(tutorTurns.noReply),
);
const childTutorTurns = (db: ParentContext["db"], where: SQL | undefined) =>
  db
    .select({ sessionId: tutorTurns.sessionId, at: tutorTurns.createdAt })
    .from(tutorTurns)
    .innerJoin(tutorLessons, eq(tutorLessons.sessionId, tutorTurns.sessionId))
    .where(and(where, atChildTime));

/** 조건에 맞는 세션을 기록과 함께 읽어 마지막 기록이 이른 것부터 낸다. */
async function readSessions(
  { db, profileId }: ParentContext,
  where: SQL | undefined,
): Promise<Activity[]> {
  const rows = await db
    .select({
      sessionId: sessions.id,
      area: sessions.area,
      kind: sessions.kind,
      status: sessions.status,
      score: sessions.score,
      englishSentences: sessions.englishSentences,
      startedAt: sessions.startedAt,
      completedAt: sessions.completedAt,
      learningDay: sessions.learningDay,
      title: lessons.listTitle,
    })
    .from(sessions)
    .leftJoin(lessons, eq(sessions.lessonId, lessons.id))
    .where(and(eq(sessions.profileId, profileId), where))
    .orderBy(asc(sessions.startedAt));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.sessionId);
  const tried = await db
    .select({
      sessionId: attempts.sessionId,
      activityNo: attempts.activityNo,
      input: attempts.input,
      aiFeedback: attempts.aiFeedback,
      score: attempts.score,
      at: attempts.attemptedAt,
    })
    .from(attempts)
    .where(and(inArray(attempts.sessionId, ids), notMark));
  const turns = await db
    .select({
      sessionId: talkTurns.sessionId,
      speaker: talkTurns.speaker,
      segment: talkTurns.segment,
      inputMode: talkTurns.inputMode,
      stuckPhrase: talkTurns.stuckPhrase,
      askAgain: talkTurns.askAgain,
      at: talkTurns.recordedAt,
    })
    .from(talkTurns)
    .where(inArray(talkTurns.sessionId, ids));
  const tutorIds = rows
    .filter((r) => r.kind === TUTOR_KIND)
    .map((r) => r.sessionId);
  const tutored =
    tutorIds.length === 0
      ? []
      : await childTutorTurns(db, inArray(tutorTurns.sessionId, tutorIds));
  const s = await getSettings(
    {
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
      "parent.activity_gap_cap_minutes": z.number().positive(),
    },
    { db, profileId },
  );
  const timeZone = s["app.timezone"];
  const rules = {
    dayOf: (at: Date) => learningDayOf(at, timeZone, s["app.day_start_hour"]),
    capMinutes: s["parent.activity_gap_cap_minutes"],
    timeZone,
  };
  const attemptsOf = Map.groupBy(tried, (t) => t.sessionId);
  const turnsOf = Map.groupBy(turns, (t) => t.sessionId);
  const tutorTurnsOf = Map.groupBy(tutored, (t) => t.sessionId);
  return rows
    .map(
      (row): SessionRecord => ({
        ...row,
        attempts: attemptsOf.get(row.sessionId) ?? [],
        turns: turnsOf.get(row.sessionId) ?? [],
        tutorTurns: tutorTurnsOf.get(row.sessionId) ?? [],
      }),
    )
    .sort((a, b) => lastRecordAt(a).getTime() - lastRecordAt(b).getTime())
    .map((record) => activityOf(record, rules));
}

/**
 * 그 학습일들(두 끝을 넣음)의 세션. 진행 중 · 중단 · 보관 · 평가도 든다. 마지막 기록이 이른 것부터라 끝이 마지막에 한 것이다. 날 · 시간 · 말한 문장의
 * 규칙은 spec 설계 2 '공통 규칙'이다.
 */
export async function readActivity(
  ctx: ParentContext,
  { fromDay, toDay }: { fromDay: string; toDay: string },
): Promise<Activity[]> {
  const { db } = ctx;
  const from = utcDay(fromDay, -DAYS_BEFORE);
  const rows = await readSessions(
    ctx,
    or(
      and(
        eq(sessions.status, "completed"),
        gte(sessions.learningDay, fromDay),
        lte(sessions.learningDay, toDay),
      ),
      // 끝내지 않은 세션의 날은 마지막 기록의 날이라 learning_day 로 고르지 않는다
      and(
        or(ne(sessions.status, "completed"), isNull(sessions.learningDay)),
        lt(sessions.startedAt, utcDay(toDay, DAYS_AFTER)),
        or(
          gte(sessions.startedAt, from),
          exists(
            db
              .select({ id: attempts.id })
              .from(attempts)
              .where(
                and(
                  eq(attempts.sessionId, sessions.id),
                  gte(attempts.attemptedAt, from),
                ),
              ),
          ),
          exists(
            db
              .select({ id: talkTurns.id })
              .from(talkTurns)
              .where(
                and(
                  eq(talkTurns.sessionId, sessions.id),
                  gte(talkTurns.recordedAt, from),
                ),
              ),
          ),
          exists(
            childTutorTurns(
              db,
              and(
                eq(tutorTurns.sessionId, sessions.id),
                gte(tutorTurns.createdAt, from),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  return rows.filter((a) => a.day >= fromDay && a.day <= toDay);
}

/** 끝낸 새 수업이 없을 때 기록을 찾기 시작하는 날(모든 기록보다 앞선 날). */
const BEFORE_ALL_RECORDS = "1970-01-01";

/**
 * 대화 거리가 나오는 수업(복습 · 다시 하기 · 평가 제외)을 한 가장 늦은 학습일(오늘까지). 한 번도 없으면 null. 끝낸 수업의 가장 늦은 날부터 오늘까지를 readActivity 로
 * 읽어, 그 뒤에 하다가 둔 수업의 날도 같은 규칙으로 견준다.
 */
export async function readLastNewLessonDay(
  ctx: ParentContext,
): Promise<string | null> {
  const [finished] = await ctx.db
    .select({ day: max(sessions.learningDay) })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, ctx.profileId),
        eq(sessions.status, "completed"),
        inArray(sessions.kind, [...TOPIC_KINDS]),
      ),
    );
  const days = (
    await readActivity(ctx, {
      fromDay: finished?.day ?? BEFORE_ALL_RECORDS,
      toDay: ctx.today,
    })
  )
    .filter(isTopicLesson)
    .map((a) => a.day);
  return days.sort().at(-1) ?? null;
}

/** 세션들이 쓴 수업의 시드 내용(넘긴 차례대로). 수업이 없는 세션은 빠진다. */
export async function readLessonContents(
  { db, profileId }: ParentContext,
  sessionIds: readonly string[],
): Promise<{ area: Area; kind: Activity["kind"]; content: unknown }[]> {
  if (sessionIds.length === 0) return [];
  const rows = await db
    .select({
      id: sessions.id,
      area: sessions.area,
      kind: sessions.kind,
      content: lessons.content,
    })
    .from(sessions)
    .innerJoin(lessons, eq(sessions.lessonId, lessons.id))
    .where(
      and(
        eq(sessions.profileId, profileId),
        inArray(sessions.id, [...sessionIds]),
      ),
    );
  return sessionIds.flatMap((id) => rows.filter((r) => r.id === id));
}

/**
 * 단원 회차에서 끝낸 정규 수업 수. 수업 목록이 잠긴 다음 단원을 셀 때와 같은 규칙이다(core/lesson-list unitGateOf — 회차를 시작한 뒤 끝낸 정규 세션,
 * 쓰기 6단계부터는 첫 세션이 수업 하나).
 */
export async function countUnitLessons(
  { db, profileId }: ParentContext,
  round: { area: Area; level: number; unit: number; startedAt: Date },
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.area, round.area),
        eq(sessions.level, round.level),
        eq(sessions.unit, round.unit),
        eq(sessions.kind, "regular"),
        eq(sessions.status, "completed"),
        or(isNull(sessions.writingPart), ne(sessions.writingPart, "rewrite")),
        gte(sessions.completedAt, round.startedAt),
      ),
    );
  return row?.n ?? 0;
}

/** 단원 회차에서 공부한 학습일 수. 세는 수업 종류는 수업 목록의 잠긴 단원 셈과 같다(core/parent/conditions unitDaysOf). */
export async function countUnitDays(
  { db, profileId }: ParentContext,
  round: { area: Area; level: number; unit: number; startedAt: Date },
): Promise<number> {
  const finished = await db
    .select({
      kind: sessions.kind,
      completedAt: sessions.completedAt,
      learningDay: sessions.learningDay,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.area, round.area),
        eq(sessions.level, round.level),
        eq(sessions.unit, round.unit),
        eq(sessions.status, "completed"),
      ),
    );
  return unitDaysOf(finished, round.startedAt);
}

/** 하던 수업이 있는 영역. 끝나지 않은 쓰기 첫 글은 그 수업을 다시 열면 채워지므로(server/session restoreDraftInto) 넣지 않는다. */
export async function readGoingAreas({
  db,
  profileId,
}: ParentContext): Promise<Area[]> {
  const rows = await db
    .select({ area: sessions.area })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.status, "in_progress"),
        or(isNull(sessions.writingPart), ne(sessions.writingPart, "draft")),
      ),
    );
  return rows.map((row) => row.area);
}

/**
 * 그 쓰기 단계에 첨삭을 기다리거나 아직 보지 않은 첫 글이 있는가. 첨삭은 둘째 세션을 열 때 보므로 첫 글을 낸 뒤 그 수업의 둘째 세션을 연 적이 있으면
 * 본 것이고, 첨삭을 하지 못한 글은 기다리는 것이 아니다.
 */
export async function hasUnseenFeedback(
  { db, profileId }: ParentContext,
  level: number,
): Promise<boolean> {
  const parts = await db
    .select({
      id: sessions.id,
      lessonId: sessions.lessonId,
      part: sessions.writingPart,
      status: sessions.status,
      startedAt: sessions.startedAt,
      completedAt: sessions.completedAt,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.area, "writing"),
        eq(sessions.level, level),
        isNotNull(sessions.writingPart),
      ),
    );
  const unopened = parts.filter(
    ({ part, status, lessonId, completedAt }) =>
      part === "draft" &&
      status === "completed" &&
      completedAt !== null &&
      !parts.some(
        (p) =>
          p.part === "rewrite" &&
          p.lessonId === lessonId &&
          p.startedAt >= completedAt,
      ),
  );
  if (unopened.length === 0) return false;
  const tried = await db
    .select({ input: attempts.input, aiFeedback: attempts.aiFeedback })
    .from(attempts)
    .where(
      inArray(
        attempts.sessionId,
        unopened.map((p) => p.id),
      ),
    );
  return tried.some(({ input, aiFeedback }) => {
    const parsed = parseAttemptInput(input);
    return (
      parsed?.kind === "draft" &&
      parsed.step === "final" &&
      feedbackStateOf(aiFeedback)?.state !== "failed"
    );
  });
}

/** 원문이 남은 이 아이의 대화 수. 원문을 모두 지운 대화는 세지 않는다(차례 행은 남는다). */
export async function countKeptTalks({
  db,
  profileId,
}: ParentContext): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.area, "talk"),
        exists(
          db
            .select({ id: talkTurns.id })
            .from(talkTurns)
            .where(
              and(
                eq(talkTurns.sessionId, sessions.id),
                isNotNull(talkTurns.text),
              ),
            ),
        ),
      ),
    );
  return row?.n ?? 0;
}

/** 아이의 글이 든 시도(지운 원문은 입력이 비어 있다). */
const recordAttempt = and(
  notMark,
  or(
    isNull(attempts.input),
    inArray(sql`${attempts.input}->>'kind'`, [...RECORD_KINDS]),
  ),
);

export type RecordRow = {
  activity: Activity;
  level: number | null;
  /** 쓰기 수업의 시드 내용(카드 답은 문항을 알아야 잇는다). 다른 영역은 null. */
  writingContent: unknown;
  /** 이른 것부터. */
  attempts: { id: string; activityNo: number; input: unknown; at: Date }[];
  /** 회화의 차례(이른 것부터). */
  turns: { speaker: "tori" | "child"; text: string | null }[];
  /** AI 읽기 수업의 기록. 다른 수업은 null. */
  reading: ReadingRecord | null;
};

/**
 * AI 읽기 수업들의 기록을 한 번에 읽는다. 끝 종이에서는 활동의 목록만 꺼낸다. 선생님의 말은 전체 보기(isFull)에서만 읽고, 수업 파일(content)은
 * 커서 전체 보기이거나 끝 종이가 없어 차례에서 세어야 할 때만 읽는다.
 */
async function readReadingRecords(
  { db }: ParentContext,
  sessionIds: readonly string[],
  { isFull }: { isFull: boolean },
): Promise<Map<string, ReadingRecord>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await db
    .select({
      sessionId: tutorLessons.sessionId,
      closedItems: sql<unknown>`${tutorLessons.recap}->'recap'->'items'`,
      peeks: tutorLessons.peeks,
      content: isFull
        ? lessons.content
        : sql<unknown>`case when ${tutorLessons.recap} is null then ${lessons.content} end`,
    })
    .from(tutorLessons)
    .innerJoin(lessons, eq(tutorLessons.lessonId, lessons.id))
    .where(inArray(tutorLessons.sessionId, [...sessionIds]));
  const turns = await db
    .select({
      sessionId: tutorTurns.sessionId,
      turnNo: tutorTurns.turnNo,
      inputKind: tutorTurns.inputKind,
      deskKind: tutorTurns.deskKind,
      materialId: tutorTurns.materialId,
      input: tutorTurns.input,
      desk: sql<unknown>`${tutorTurns.output}->'desk'`,
      say: isFull
        ? sql<unknown>`${tutorTurns.output}->'say'`
        : sql<unknown>`null`,
      result: tutorTurns.result,
    })
    .from(tutorTurns)
    .where(inArray(tutorTurns.sessionId, [...sessionIds]))
    .orderBy(asc(tutorTurns.turnNo));
  const turnsOf = Map.groupBy(turns, (t) => t.sessionId);
  return new Map(
    rows.map(({ sessionId, ...row }) => [
      sessionId,
      { ...row, turns: turnsOf.get(sessionId) ?? [] },
    ]),
  );
}

/**
 * 아이의 글이 있는 수업(배치 평가 제외)을 마지막 기록이 새것부터 limit 개. 마지막 기록의 시각은 core/parent/activity lastRecordAt 과 같은 규칙이고,
 * 시도와 회화 · AI 읽기 수업의 차례를 세션마다 한 번에 묶어 잇는다(수업마다 다시 훑지 않게).
 */
export async function readRecordRows(
  ctx: ParentContext,
  limit: number,
): Promise<RecordRow[]> {
  const { db, profileId } = ctx;
  const mine = db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.profileId, profileId));
  const tried = db
    .select({
      sessionId: attempts.sessionId,
      lastAt: max(attempts.attemptedAt).as("tried_last_at"),
      any: sql<boolean>`bool_or(${recordAttempt})`.as("tried_any"),
    })
    .from(attempts)
    .where(and(inArray(attempts.sessionId, mine), notMark))
    .groupBy(attempts.sessionId)
    .as("tried");
  const talked = db
    .select({
      sessionId: talkTurns.sessionId,
      lastAt: max(talkTurns.recordedAt).as("talked_last_at"),
      any: sql<boolean>`bool_or(${eq(talkTurns.speaker, "child")})`.as(
        "talked_any",
      ),
    })
    .from(talkTurns)
    .where(inArray(talkTurns.sessionId, mine))
    .groupBy(talkTurns.sessionId)
    .as("talked");
  const tutored = db
    .select({
      sessionId: tutorTurns.sessionId,
      lastAt:
        sql`max(${tutorTurns.createdAt}) filter (where ${atChildTime})`.as(
          "tutored_last_at",
        ),
    })
    .from(tutorTurns)
    .innerJoin(tutorLessons, eq(tutorLessons.sessionId, tutorTurns.sessionId))
    .where(inArray(tutorTurns.sessionId, mine))
    .groupBy(tutorTurns.sessionId)
    .as("tutored");
  const places = await db
    .select({
      id: sessions.id,
      level: lessons.level,
      writingContent: sql<unknown>`case when ${sessions.area} = 'writing' then ${lessons.content} end`,
    })
    .from(sessions)
    .leftJoin(lessons, eq(sessions.lessonId, lessons.id))
    .leftJoin(tried, eq(tried.sessionId, sessions.id))
    .leftJoin(talked, eq(talked.sessionId, sessions.id))
    .leftJoin(tutored, eq(tutored.sessionId, sessions.id))
    .where(
      and(
        eq(sessions.profileId, profileId),
        ne(sessions.kind, "placement"),
        sql`case when ${sessions.area} = 'talk' then ${talked.any} else ${tried.any} or ${isNotNull(tutored.sessionId)} end`,
      ),
    )
    .orderBy(
      desc(
        sql`greatest(${sessions.startedAt}, ${tried.lastAt}, ${talked.lastAt}, ${tutored.lastAt})`,
      ),
      desc(sessions.startedAt),
    )
    .limit(limit);
  if (places.length === 0) return [];
  const ids = places.map((p) => p.id);
  const activities = await readSessions(ctx, inArray(sessions.id, ids));
  const rows = await db
    .select({
      id: attempts.id,
      sessionId: attempts.sessionId,
      activityNo: attempts.activityNo,
      input: attempts.input,
      at: attempts.attemptedAt,
    })
    .from(attempts)
    .where(and(inArray(attempts.sessionId, ids), recordAttempt))
    .orderBy(asc(attempts.attemptedAt));
  const turns = await db
    .select({
      sessionId: talkTurns.sessionId,
      speaker: talkTurns.speaker,
      text: talkTurns.text,
    })
    .from(talkTurns)
    .where(inArray(talkTurns.sessionId, ids))
    .orderBy(asc(talkTurns.turnNo));
  const readings = await readReadingRecords(
    ctx,
    activities.filter((a) => a.kind === TUTOR_KIND).map((a) => a.sessionId),
    { isFull: false },
  );
  return places.flatMap(({ id, level, writingContent }): RecordRow[] => {
    const activity = activities.find((a) => a.sessionId === id);
    return activity
      ? [
          {
            activity,
            level,
            writingContent,
            attempts: rows.filter((r) => r.sessionId === id),
            turns: turns.filter((t) => t.sessionId === id),
            reading: readings.get(id) ?? null,
          },
        ]
      : [];
  });
}

/** AI 읽기 수업 하나의 기록 모두. 이 아이의 것이 아니거나, 없거나, 다른 수업이거나, 아이가 한 것이 없으면 undefined 다. */
export async function readReadingSession(
  ctx: ParentContext,
  sessionId: string,
): Promise<{ activity: Activity; record: ReadingRecord } | undefined> {
  if (!z.uuid().safeParse(sessionId).success) return undefined;
  const [activity] = await readSessions(
    ctx,
    and(eq(sessions.id, sessionId), eq(sessions.kind, TUTOR_KIND)),
  );
  if (!activity) return undefined;
  const record = (
    await readReadingRecords(ctx, [sessionId], { isFull: true })
  ).get(sessionId);
  return record && record.turns.length > 0 ? { activity, record } : undefined;
}

export type RecordSession = {
  activity: Activity;
  session: typeof sessions.$inferSelect;
  lesson: typeof lessons.$inferSelect | null;
  attempts: {
    activityNo: number;
    input: unknown;
    aiFeedback: unknown;
    at: Date;
  }[];
  /** 고쳐 쓰는 세션이면 그 첨삭(첫 세션의 초고에 저장돼 있다). */
  source: FeedbackValue | undefined;
  /** 이 첨삭을 보고 고쳐 쓴 글을 냈는가. */
  rewritten: boolean;
};

/** 고쳐 쓴 글(끝 시도)이 있는 세션인가. */
const hasRewrite = (rows: readonly { input: unknown }[]) =>
  rows.some(({ input }) => {
    const parsed = parseAttemptInput(input);
    return parsed?.kind === "rewrite" && parsed.step === "final";
  });

/** 이 초고의 첨삭을 보고 고쳐 쓴 글이 있는가. 고쳐 쓰는 세션이 어느 초고에 기대는지는 아이 화면과 같은 함수가 정한다. */
async function isRewritten(
  { db, profileId }: ParentContext,
  draft: typeof sessions.$inferSelect,
): Promise<boolean> {
  const { lessonId, completedAt } = draft;
  if (draft.writingPart !== "draft" || !lessonId || !completedAt) return false;
  const later = await db
    .select({ id: sessions.id, startedAt: sessions.startedAt })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.lessonId, lessonId),
        eq(sessions.writingPart, "rewrite"),
        gte(sessions.startedAt, completedAt),
      ),
    );
  for (const { id, startedAt } of later) {
    const source = await rewriteSourceOf(db, {
      profileId,
      lessonId,
      before: startedAt,
    });
    if (source?.draftSessionId !== draft.id) continue;
    const rows = await db
      .select({ input: attempts.input })
      .from(attempts)
      .where(eq(attempts.sessionId, id));
    if (hasRewrite(rows)) return true;
  }
  return false;
}

/** 그 시도가 든 수업의 기록 모두. 이 아이의 것이 아니거나, 없거나, 회화 · 배치 평가이거나, 아이의 글이 든 시도가 아니면 undefined 다. */
export async function readRecordSession(
  ctx: ParentContext,
  attemptId: string,
): Promise<RecordSession | undefined> {
  if (!z.uuid().safeParse(attemptId).success) return undefined;
  const { db, profileId } = ctx;
  const [row] = await db
    .select({ session: sessions, lesson: lessons })
    .from(attempts)
    .innerJoin(sessions, eq(attempts.sessionId, sessions.id))
    .leftJoin(lessons, eq(sessions.lessonId, lessons.id))
    .where(
      and(
        eq(attempts.id, attemptId),
        eq(sessions.profileId, profileId),
        ne(sessions.kind, "placement"),
        ne(sessions.area, "talk"),
        recordAttempt,
      ),
    );
  if (!row) return undefined;
  const { session, lesson } = row;
  const [activity] = await readSessions(ctx, eq(sessions.id, session.id));
  if (!activity) return undefined;
  const rows = await db
    .select({
      activityNo: attempts.activityNo,
      input: attempts.input,
      aiFeedback: attempts.aiFeedback,
      at: attempts.attemptedAt,
    })
    .from(attempts)
    .where(and(eq(attempts.sessionId, session.id), recordAttempt));
  const isRewrite = session.writingPart === "rewrite";
  const source =
    isRewrite && session.lessonId
      ? await rewriteSourceOf(db, {
          profileId,
          lessonId: session.lessonId,
          before: session.startedAt,
        })
      : undefined;
  return {
    activity,
    session,
    lesson,
    attempts: rows,
    source: source?.value,
    rewritten: isRewrite ? hasRewrite(rows) : await isRewritten(ctx, session),
  };
}
