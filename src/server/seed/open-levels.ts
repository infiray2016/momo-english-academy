import "server-only";
// 열린 단계 세기(운영 열기 spec 설계 3 바꿈 1 · AC-O3). 새 설정이나 표를 두지 않고 요청마다 지금 있는 수업에서 센다. 수업이 들어와 켜지면 열린다.
import { and, eq, isNotNull, lte, ne, or } from "drizzle-orm";
import { z } from "zod";
import type { OpenLevels } from "@/core/seed/open-levels";
import {
  AREAS,
  type Area,
  LEVEL_MIN,
  TORI_STORY_KIND,
  TUTOR_KIND,
} from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import { type DbOrTx, getDb } from "@/server/db";
import { isTutorOn, shownLessonCount } from "@/server/lesson-list/listable";
import { readLessonsOfUnit } from "@/server/seed/read";
import { getSettings } from "@/server/settings";

const THROUGH_KEY = "seed.complete_through_level";
/** 단계를 시작하는 단원(3.1). */
const FIRST_UNIT = 1;
/** 가장 높은 판까지 읽는 개정 번호(lessons.revision 은 integer 라 그 가장 큰 값이다). */
const LATEST_REVISION = 2_147_483_647;

type Options = { db?: DbOrTx };

/** 지금 시작하면 그 단원의 목록에 보일 고정 수업이 있는가. 목록과 같은 함수로 읽는다. */
export async function hasUnitLessons(
  at: { area: Area; level: number; unit: number },
  { db = getDb() }: Options = {},
): Promise<boolean> {
  const rows = await readLessonsOfUnit(
    { ...at, startRevision: LATEST_REVISION },
    { db },
  );
  return shownLessonCount(at.area, rows) > 0;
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
  // 수업 행이 있는 자리만 추려서 단계마다 묻지 않는다
  const found = await db
    .selectDistinct({
      area: lessons.area,
      level: lessons.level,
      kind: lessons.kind,
    })
    .from(lessons)
    .where(
      and(
        lte(lessons.level, through),
        ne(lessons.kind, TORI_STORY_KIND),
        isNotNull(lessons.unit),
        or(eq(lessons.unit, FIRST_UNIT), eq(lessons.kind, TUTOR_KIND)),
      ),
    );
  const out = {} as Record<Area, number[]>;
  for (const area of AREAS) {
    const own = found.filter((row) => row.area === area);
    out[area] = [];
    for (const level of [...new Set(own.map((row) => row.level))].sort(
      (a, b) => a - b,
    )) {
      const hasTutor =
        tutorOn &&
        own.some((row) => row.level === level && row.kind === TUTOR_KIND);
      if (
        hasTutor ||
        (await hasUnitLessons({ area, level, unit: FIRST_UNIT }, { db }))
      )
        out[area].push(level);
    }
  }
  return out;
}
