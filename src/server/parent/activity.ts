import "server-only";
// 부모 화면이 학습 기록을 읽는 한 곳(부모 화면 1차 plan '접점' readActivity). sessions · attempts · talk_turns 는 이 파일에서만 읽고, 다른 조각과
// 글은 여기서 낸 꼴만 쓴다. 기록의 저장 꼴이 바뀌면 이 파일의 안쪽만 고친다. 셈은 순수 함수(core/parent/activity)가 한다.
// 시각은 문맥(ctx.now · ctx.today)과 기록에서만 오고 질의 SQL 안에 now() 를 쓰지 않는다.
import {
  and,
  asc,
  count,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  max,
  ne,
  or,
  type SQL,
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
import { isTopicLesson } from "@/core/parent/topic";
import type { Area } from "@/core/seed/structure";
import { NEW_LESSON_KINDS } from "@/core/today/done";
import { lessons } from "@/db/schema/content";
import { attempts, sessions, talkTurns } from "@/db/schema/learning";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";
import type { ParentContext } from "./context";

/** 학습일 하나가 걸치는 순간의 넉넉한 테두리(어느 시간대 · 하루 시작 시각이어도 든다). 정확한 날은 읽은 뒤에 가른다. */
const DAYS_BEFORE = 1;
const DAYS_AFTER = 3;
const utcDay = (day: string, shift: number): Date => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + shift);
  return at;
};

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
    .where(
      and(
        inArray(attempts.sessionId, ids),
        // 회화의 표지 행(끝맺음 기록 · 입구와 비교 표지)은 아이가 한 일이 아니다. 홈 진입 정리가 나중 시각으로 넣기도 한다
        // (server/conversation closeIdleTalks). 표지는 모두 이 번호를 쓴다(core/conversation/lead-turn-core LEAD_OPEN_ACTIVITY_NO 도 같은 값)
        ne(attempts.activityNo, TALK_CLOSING_ACTIVITY_NO),
      ),
    );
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
  return rows
    .map(
      (row): SessionRecord => ({
        ...row,
        attempts: attemptsOf.get(row.sessionId) ?? [],
        turns: turnsOf.get(row.sessionId) ?? [],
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
        ),
      ),
    ),
  );
  return rows.filter((a) => a.day >= fromDay && a.day <= toDay);
}

/** 끝낸 새 수업이 없을 때 기록을 찾기 시작하는 날(모든 기록보다 앞선 날). */
const BEFORE_ALL_RECORDS = "1970-01-01";

/**
 * 새 수업(복습 · 다시 하기 · 평가 제외)을 한 가장 늦은 학습일(오늘까지). 한 번도 없으면 null. 끝낸 수업의 가장 늦은 날부터 오늘까지를 readActivity 로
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
        inArray(sessions.kind, [...NEW_LESSON_KINDS]),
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
): Promise<{ area: Area; content: unknown }[]> {
  if (sessionIds.length === 0) return [];
  const rows = await db
    .select({
      id: sessions.id,
      area: sessions.area,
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
