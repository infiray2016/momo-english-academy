import "server-only";
// '영역별 진도' 칸의 자료(부모 화면 1차 spec 설계 2-1): 영역마다 단계 · 단원 · 단원 칸 · 이 단원에서 끝낸 정규 수업과 최소 수업 수. 단원 칸은 수업 목록
// 위 띠와 같은 함수(readBandFacts · unitCellsOf)로 낸다. 단어 숙달과 최근 성적 막대는 학습 평가 체계(P12) 뒤에 켠다.
import { and, eq } from "drizzle-orm";
import { type UnitCell, unitCellsOf } from "@/core/lesson-list/state";
import type { UnitLessons } from "@/core/parent/conditions";
import { AREAS, type Area, UNITS_PER_LEVEL } from "@/core/seed/structure";
import { profileTracks, unitProgress } from "@/db/schema/learning";
import { readBandFacts } from "@/server/lesson-list/band";
import {
  listableLessonsOf,
  shownLessonCount,
} from "@/server/lesson-list/listable";
import { readMinLessons } from "@/server/lesson-list/min-lessons";
import { readTutorList } from "@/server/lesson-list/tutor";
import { readLessonsOfRound, readUnitSpec } from "@/server/seed/read";
import { countUnitLessons } from "./activity";
import type { ParentContext } from "./context";

export type AreaProgress = {
  area: Area;
  /** 시작 전 영역은 null. */
  at: {
    level: number;
    unit: number;
    /** 단원 주제(시드). */
    topic: string | null;
    cells: UnitCell[];
    lessons: UnitLessons;
  } | null;
};

/** 최소 수업 수(수업 목록의 잠긴 다음 단원 줄과 같은 함수)와 지금 목록에 보이는 수업 수, 그 단계에 AI 읽기 수업만 있는가. */
async function lessonCountsAt(
  { db, profileId }: ParentContext,
  round: typeof unitProgress.$inferSelect,
): Promise<Omit<UnitLessons, "done">> {
  const { area, level, unit, startRevision } = round;
  const rows = await readLessonsOfRound(
    { area, level, unit, startRevision },
    { db },
  );
  const cells = listableLessonsOf(area, rows);
  const tutor = await readTutorList(db, { profileId, area, level });
  return {
    min: await readMinLessons({ db, round, cells }),
    available: shownLessonCount(area, rows),
    ...(tutor && !tutor.hasFixed ? { tutorOnly: true } : {}),
  };
}

export async function readProgressCells(
  ctx: ParentContext,
): Promise<AreaProgress[]> {
  const { db, profileId } = ctx;
  const tracks = await db
    .select()
    .from(profileTracks)
    .where(eq(profileTracks.profileId, profileId));
  const out: AreaProgress[] = [];
  for (const area of AREAS) {
    const track = tracks.find((t) => t.area === area);
    const level = track?.level ?? null;
    const unit = track?.unit ?? null;
    if (level === null || unit === null) {
      out.push({ area, at: null });
      continue;
    }
    const rounds = await db
      .select()
      .from(unitProgress)
      .where(
        and(
          eq(unitProgress.profileId, profileId),
          eq(unitProgress.area, area),
          eq(unitProgress.level, level),
        ),
      );
    const current = rounds
      .filter((r) => r.unit === unit)
      .sort((a, b) => b.round - a.round)[0];
    if (!current)
      throw new Error(`지금 단원 회차가 없다: ${area} ${level} ${unit}`);
    const counts = await lessonCountsAt(ctx, current);
    const facts = await readBandFacts({
      db,
      profileId,
      area,
      level,
      unit,
      rounds,
      current,
      minLessons: counts.min,
      available: counts.available,
    });
    const spec = await readUnitSpec(
      { area, level, unit, startRevision: current.startRevision },
      { db },
    );
    out.push({
      area,
      at: {
        level,
        unit,
        topic: spec?.topic ?? null,
        cells: unitCellsOf({
          unit,
          unitsPerLevel: UNITS_PER_LEVEL,
          passedUnits: facts.passedUnits,
        }),
        lessons: {
          done: await countUnitLessons(ctx, current),
          ...counts,
        },
      },
    });
  }
  return out;
}
