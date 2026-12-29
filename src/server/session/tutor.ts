import "server-only";
// AI 읽기 수업의 시작(읽기 수업을 앱으로 spec 물음 1 · 물음 2 '한 차례가 지나는 길' 0번). startLessonSession 이 수업의 종류를 보고 부른다.
// 고정 수업의 시작과 같은 차례다: 트랙 행 잠금 → 목록 입력을 다시 모아 판정 → 이어 하기 · 확인 · 하던 수업 닫기 → 세션 행.
import { and, eq } from "drizzle-orm";
import { learningDayOf } from "@/core/learning-day";
import { judgeTutorStart, type TutorJudgement } from "@/core/lesson-list/state";
import { TUTOR_KIND } from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import { profileTracks, sessions } from "@/db/schema/learning";
import type { Db, DbOrTx } from "@/server/db";
import { readLessonList } from "@/server/lesson-list";
import { closeTutorLessonsIn, tutorCellOf } from "@/server/lesson-list/tutor";
import { aiRestingToday } from "@/server/session/ai-gate";
import type { StartOutcome } from "@/server/session/start-outcome";
import { readLessonVoice } from "@/server/tts/choice";
import {
  insertTutorLesson,
  prepareTutorLesson,
} from "@/server/tutor/lesson-row";
import { readTutorDay } from "@/server/tutor/settings";

type LessonRow = typeof lessons.$inferSelect;

export async function startTutorLesson(
  db: Db,
  {
    profileId,
    lesson,
    confirmAbort,
    at,
  }: {
    profileId: string;
    lesson: LessonRow;
    confirmAbort: boolean;
    at: Date;
  },
): Promise<StartOutcome> {
  const { area, level } = lesson;
  const cell = tutorCellOf(lesson);
  if (cell === undefined) return { ok: false, reason: "unknown" };
  const judge = async (
    on: DbOrTx,
  ): Promise<TutorJudgement | { ok: false; reason: "not_placed" }> => {
    const list = await readLessonList({ db: on, area, now: at });
    return list.kind === "list"
      ? judgeTutorStart(list.input, { level, cell })
      : { ok: false, reason: "not_placed" };
  };
  const settle = (
    judged: Awaited<ReturnType<typeof judge>>,
    resting: boolean,
  ): StartOutcome | undefined => {
    if (!judged.ok) return judged;
    if (judged.resume) return { ok: true, sessionId: judged.resume };
    if (resting) return { ok: false, reason: "ai_resting" };
    if (judged.abort && !confirmAbort)
      return { ok: false, reason: "needs_confirm" };
    return undefined;
  };

  // 재료를 만드는 일은 잠금을 쥐기 전에 한다. 이어 하기 · 거절 · 확인이면 만들지 않는다
  const seen = await judge(db);
  const resting = await aiRestingToday({ profileId, at }, { db });
  const early = settle(seen, resting);
  if (early || !seen.ok) return early ?? { ok: false, reason: "unknown" };
  const [row] = await db
    .select()
    .from(lessons)
    .where(eq(lessons.id, seen.lessonId));
  if (!row) return { ok: false, reason: "unknown" };
  const start = await prepareTutorLesson(db, { profileId, lesson: row });
  const day = await readTutorDay({ profileId, db });
  const voice = await readLessonVoice({ db, profileId });

  return db.transaction(async (tx): Promise<StartOutcome> => {
    const [track] = await tx
      .select({ id: profileTracks.id })
      .from(profileTracks)
      .where(
        and(
          eq(profileTracks.profileId, profileId),
          eq(profileTracks.area, area),
        ),
      )
      .for("update");
    if (!track) return { ok: false, reason: "not_placed" };
    const judged = await judge(tx);
    const refused = settle(judged, resting);
    if (refused || !judged.ok)
      return refused ?? { ok: false, reason: "unknown" };
    await closeTutorLessonsIn(tx, { profileId, area, why: "left", at });
    if (judged.abort)
      await tx
        .update(sessions)
        .set({
          status: "aborted",
          learningDay: learningDayOf(at, day.timezone, day.dayStartHour),
        })
        .where(
          and(
            eq(sessions.id, judged.abort),
            eq(sessions.status, "in_progress"),
          ),
        );
    const [created] = await tx
      .insert(sessions)
      .values({
        profileId,
        area,
        level,
        unit: row.unit,
        lessonId: row.id,
        kind: TUTOR_KIND,
        status: "in_progress",
        startedAt: at,
        seedRevision: row.revision,
        seedCorrection: row.correction,
        voice,
      })
      .returning({ id: sessions.id });
    if (!created) throw new Error("세션을 넣지 못했다");
    await insertTutorLesson(tx, {
      sessionId: created.id,
      profileId,
      start,
      at,
    });
    return { ok: true, sessionId: created.id };
  });
}
