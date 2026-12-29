import "server-only";
// 열린 단계 세기(운영 열기 spec 설계 3 바꿈 1 · AC-O3). 새 설정이나 표를 두지 않고 요청마다 지금 있는 수업에서 센다. 수업이 들어와 켜지면 열린다.
// 단계마다 묻지 않고 후보 행을 한 번에 읽은 뒤, 수업 목록과 같은 판 고르기(read.ts)와 같은 셈(shownLessonCount)으로 센다.
import { and, eq, isNotNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { OpenLevels } from "@/core/seed/open-levels";
import { AREAS, type Area, LEVEL_MIN, TUTOR_KIND } from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import type { unitProgress } from "@/db/schema/learning";
import { type DbOrTx, getDb } from "@/server/db";
import { isTutorOn, shownLessonCount } from "@/server/lesson-list/listable";
import {
  fixedLessonWhere,
  pickRoundRows,
  pickUnitRows,
  unitLessonsWhere,
} from "@/server/seed/read";
import { getSettings } from "@/server/settings";

const THROUGH_KEY = "seed.complete_through_level";
/** 단계를 시작하는 단원(3.1). */
const FIRST_UNIT = 1;
/** 가장 높은 판까지 읽는 개정 번호(lessons.revision 은 integer 라 그 가장 큰 값이다). */
const LATEST_REVISION = 2_147_483_647;

type Options = { db?: DbOrTx };

/** 세는 데 드는 열. 수업 내용은 카드의 꼴을 보는 회화만 읽는다(다른 영역은 null). */
const CANDIDATE = {
  area: lessons.area,
  level: lessons.level,
  kind: lessons.kind,
  lessonNo: lessons.lessonNo,
  topicVariant: lessons.topicVariant,
  revision: lessons.revision,
  correction: lessons.correction,
  content:
    sql<unknown>`case when ${lessons.area} = 'talk' then ${lessons.content} end`.mapWith(
      lessons.content,
    ),
};

/** AI 읽기 수업 행. 단원이 없는 행은 목록에 놓이지 않는다. */
const tutorWhere = and(eq(lessons.kind, TUTOR_KIND), isNotNull(lessons.unit));

/** 지금 시작하면 그 단원의 목록에 보일 고정 수업이 있는가. */
export async function hasUnitLessons(
  at: { area: Area; level: number; unit: number },
  { db = getDb() }: Options = {},
): Promise<boolean> {
  const rows = await db
    .select(CANDIDATE)
    .from(lessons)
    .where(unitLessonsWhere(at));
  return shownLessonCount(at.area, pickUnitRows(rows, LATEST_REVISION)) > 0;
}

/**
 * 영역마다 열린 단계: 단원 1 에 고정 수업이 보이거나, lesson.tutor_mode 가 켜져 있고 AI 읽기 수업이 어느 단원에라도 있는 단계(13절 C359).
 * seed.complete_through_level 을 넘는 단계는 수업 시작이 거절되므로(judgeLessonStart 의 beyond_seed) 열린 단계가 아니다.
 */
export async function readOpenLevels({
  db = getDb(),
  profileId,
}: Options & { profileId?: string } = {}): Promise<OpenLevels> {
  const { [THROUGH_KEY]: through } = await getSettings(
    { [THROUGH_KEY]: z.int().min(LEVEL_MIN) },
    { db },
  );
  const tutorOn = await isTutorOn(db, profileId);
  const rows = await db
    .select(CANDIDATE)
    .from(lessons)
    .where(
      and(
        lte(lessons.level, through),
        or(and(eq(lessons.unit, FIRST_UNIT), fixedLessonWhere), tutorWhere),
      ),
    );
  const isOpen = (area: Area, level: number): boolean => {
    const own = rows.filter((row) => row.area === area && row.level === level);
    const fixed = own.filter((row) => row.kind !== TUTOR_KIND);
    return (
      (tutorOn && fixed.length < own.length) ||
      shownLessonCount(area, pickUnitRows(fixed, LATEST_REVISION)) > 0
    );
  };
  const levels = [...new Set(rows.map((row) => row.level))].sort(
    (a, b) => a - b,
  );
  const out = {} as Record<Area, number[]>;
  for (const area of AREAS)
    out[area] = levels.filter((level) => isOpen(area, level));
  return out;
}

/**
 * 지금 단계 · 단원에 보일 수업이 하나도 없는 영역(홈 카드). 단원 회차가 여는 판으로 세므로 수업 목록과 같고, AI 읽기 수업은 단원과 관계없이 센다.
 * 넘긴 회차(영역마다 하나)를 한 번에 읽는다.
 */
export async function readEmptyAreas(
  rounds: readonly Pick<
    typeof unitProgress.$inferSelect,
    "area" | "level" | "unit" | "startRevision"
  >[],
  { db = getDb(), profileId }: Options & { profileId: string },
): Promise<ReadonlySet<Area>> {
  if (rounds.length === 0) return new Set();
  const rows = await db
    .select(CANDIDATE)
    .from(lessons)
    .where(
      or(
        ...rounds.flatMap((round) => [
          unitLessonsWhere(round),
          and(
            tutorWhere,
            eq(lessons.area, round.area),
            eq(lessons.level, round.level),
          ),
        ]),
      ),
    );
  const isTutor = (row: { kind: string }) => row.kind === TUTOR_KIND;
  const noFixed = rounds.filter(({ area, startRevision }) => {
    const fixed = rows.filter((row) => row.area === area && !isTutor(row));
    return shownLessonCount(area, pickRoundRows(fixed, startRevision)) === 0;
  });
  const hasTutor = ({ area }: { area: Area }) =>
    rows.some((row) => row.area === area && isTutor(row));
  // 스위치는 답이 달라질 때만 읽는다
  const tutorOn = noFixed.some(hasTutor) && (await isTutorOn(db, profileId));
  return new Set(
    noFixed
      .filter((round) => !(tutorOn && hasTutor(round)))
      .map((round) => round.area),
  );
}
