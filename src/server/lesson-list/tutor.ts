import "server-only";
// 수업 목록 · 수업 시작 · 홈이 AI 읽기 수업(sessions.kind tutor)에 대해 함께 쓰는 자리(읽기 수업을 앱으로 spec 물음 1 · 물음 4 의 표).
// 수업의 상태 행을 닫는 일은 closeTutorLesson 하나가 하고, 이 파일은 닫을 수업을 고른다.
import { and, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import type { ListInput } from "@/core/lesson-list/state";
import {
  type Area,
  cellKey,
  LESSON_KINDS,
  TUTOR_AREAS,
  TUTOR_KIND,
  type TutorSeedArea,
} from "@/core/seed/structure";
import { firstFinishesOf } from "@/core/today/done";
import { lessons } from "@/db/schema/content";
import { sessions, tutorLessons } from "@/db/schema/learning";
import type { DbOrTx, Tx } from "@/server/db";
import { readTutorLessons } from "@/server/seed/read-tutor";
import { getSettings, SettingMissingError } from "@/server/settings";
import { closeTutorLesson } from "@/server/tutor/lesson-row";

/** AI 읽기 수업을 이끄는 선생님. 아이가 고른 회화 선생님과 관계없이 한 사람이다(server/tutor/source 의 이름과 같다). */
export const TUTOR_TEACHER_NAME = "미나";
const MODE_KEY = "lesson.tutor_mode";

const isTutorArea = (area: Area): area is TutorSeedArea =>
  (TUTOR_AREAS as readonly Area[]).includes(area);

/** AI 읽기 수업을 목록에 보이고 여는가. 설정이 아직 없는 DB 에서는 꺼진 것으로 본다(고정 수업의 목록이 이 설정 때문에 멈추지 않게). */
async function isTutorOn(db: DbOrTx, profileId: string): Promise<boolean> {
  try {
    const { [MODE_KEY]: mode } = await getSettings(
      { [MODE_KEY]: z.enum(["on", "off"]) },
      { db, profileId },
    );
    return mode === "on";
  } catch (error) {
    if (error instanceof SettingMissingError) return false;
    throw error;
  }
}

/** 그 단계의 어느 단원에라도 고정 수업이 있는가(목록에 놓는 종류 · 변형이 있는 행). */
async function hasFixedLesson(
  db: DbOrTx,
  { area, level }: { area: Area; level: number },
): Promise<boolean> {
  const [row] = await db
    .select({ id: lessons.id })
    .from(lessons)
    .where(
      and(
        eq(lessons.area, area),
        eq(lessons.level, level),
        inArray(lessons.kind, [...LESSON_KINDS]),
        isNotNull(lessons.unit),
        isNotNull(lessons.topicVariant),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** 수업 목록에 놓을 그 단계의 AI 읽기 수업. 스위치가 꺼져 있거나 그 단계에 없으면 undefined 다. */
export async function readTutorList(
  db: DbOrTx,
  { profileId, area, level }: { profileId: string; area: Area; level: number },
): Promise<ListInput["tutor"]> {
  if (!isTutorArea(area) || !(await isTutorOn(db, profileId))) return undefined;
  const found = await readTutorLessons({ area, level }, { db });
  if (found.length === 0) return undefined;
  return {
    lessons: found.map(({ cell, id, title }) => ({
      cell,
      lessonId: id,
      title,
    })),
    hasFixed: await hasFixedLesson(db, { area, level }),
  };
}

/** AI 읽기 수업 행의 칸 키(readTutorLessons 의 cell 과 같다). 그 종류가 아니면 undefined 다. */
export function tutorCellOf({
  area,
  level,
  unit,
  kind,
  lessonNo,
}: Pick<
  typeof lessons.$inferSelect,
  "area" | "level" | "unit" | "kind" | "lessonNo"
>): string | undefined {
  return kind === TUTOR_KIND && unit !== null && isTutorArea(area)
    ? cellKey({ type: "tutor", area, level, unit, no: lessonNo })
    : undefined;
}

/** 이 아이가 저마다의 AI 읽기 수업을 처음 끝낸 세션들의 id. */
export async function readFirstTutorFinishes(
  db: DbOrTx,
  profileId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({
      id: sessions.id,
      completedAt: sessions.completedAt,
      lesson: lessons,
    })
    .from(sessions)
    .innerJoin(lessons, eq(sessions.lessonId, lessons.id))
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.kind, TUTOR_KIND),
        eq(sessions.status, "completed"),
      ),
    );
  return firstFinishesOf(
    rows.flatMap(({ id, completedAt, lesson }) => {
      const cell = tutorCellOf(lesson);
      return cell && completedAt ? [{ id, cell, completedAt }] : [];
    }),
  );
}

// ── 닫기 ──

/** 아직 닫히지 않은 AI 읽기 수업의 세션 id. 기본 수업을 맺은 뒤(완료) 추가 연습을 하던 것도 든다. */
async function readOpenTutorSessions(
  db: DbOrTx,
  {
    profileId,
    area,
    startedBefore,
  }: { profileId: string; area?: Area; startedBefore?: Date },
): Promise<string[]> {
  const rows = await db
    .select({ id: sessions.id })
    .from(tutorLessons)
    .innerJoin(sessions, eq(sessions.id, tutorLessons.sessionId))
    .where(
      and(
        eq(tutorLessons.profileId, profileId),
        isNull(tutorLessons.closedAt),
        ...(area ? [eq(sessions.area, area)] : []),
        ...(startedBefore ? [lt(sessions.startedAt, startedBefore)] : []),
      ),
    );
  return rows.map((row) => row.id);
}

/** 그 영역에서 열려 있는 AI 읽기 수업을 닫는다(다른 수업을 시작한 때 left · 부모가 단계를 바꾼 때 moved). 세션의 상태는 부르는 쪽이 바꾼다. */
export async function closeTutorLessonsIn(
  tx: Tx,
  {
    profileId,
    area,
    why,
    at,
  }: { profileId: string; area: Area; why: "left" | "moved"; at: Date },
): Promise<void> {
  if (!isTutorArea(area)) return;
  for (const sessionId of await readOpenTutorSessions(tx, { profileId, area }))
    await closeTutorLesson(tx, { sessionId, why, at });
}

/** 오래 멈춘 AI 읽기 수업을 닫는다. 맺지 못한 것은 중단이 되고, 맺은 것은 완료로 남는다. 중단으로 바꾼 수를 돌려준다. */
export async function closeStaleTutorLessons(
  db: DbOrTx,
  {
    profileId,
    startedBefore,
    learningDay,
    at,
  }: { profileId: string; startedBefore: Date; learningDay: string; at: Date },
): Promise<number> {
  const open = await readOpenTutorSessions(db, { profileId, startedBefore });
  if (open.length === 0) return 0;
  return db.transaction(async (tx) => {
    for (const sessionId of open)
      await closeTutorLesson(tx, { sessionId, why: "stale", at });
    const aborted = await tx
      .update(sessions)
      .set({ status: "aborted", learningDay })
      .where(
        and(inArray(sessions.id, open), eq(sessions.status, "in_progress")),
      )
      .returning({ id: sessions.id });
    return aborted.length;
  });
}
