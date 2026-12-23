import "server-only";
// '영역별 진도' 칸의 자료(부모 화면 1차 spec 설계 2-1): 영역마다 단계 · 단원 · 단원 칸 · 이 단원에서 끝낸 정규 수업과 최소 수업 수. 단원 칸은 수업 목록
// 위 띠와 같은 함수(readBandFacts · unitCellsOf)로 낸다. 단어 숙달과 최근 성적 막대는 학습 평가 체계(P12) 뒤에 켠다.
import { and, eq } from "drizzle-orm";
import {
  minLessonsOf,
  type UnitCell,
  unitCellsOf,
  WRITING_FRAME_FROM,
} from "@/core/lesson-list/state";
import { AREAS, type Area, UNITS_PER_LEVEL } from "@/core/seed/structure";
import { profileTracks, unitProgress } from "@/db/schema/learning";
import { listableLessonsOf } from "@/server/lesson-list";
import { readBandFacts } from "@/server/lesson-list/band";
import {
  readLessonsOfUnit,
  readLevelSpec,
  readUnitSpec,
} from "@/server/seed/read";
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
    lessons: { done: number; min: number };
  } | null;
};

type Round = typeof unitProgress.$inferSelect;
const MIN_LESSONS_KEY = "unit.min_lessons";

/** 최소 수업 수(수업 목록의 잠긴 다음 단원과 같은 규칙 — core/lesson-list minLessonsOf). */
async function readMinLessons(
  { db }: ParentContext,
  { area, level, unit, startRevision, settingsSnapshot }: Round,
): Promise<number> {
  const rows = await readLessonsOfUnit(
    { area, level, unit, startRevision },
    { db },
  );
  // 주제 변형은 같은 칸(종류 · 번호) 하나다
  const assigned = new Set(
    listableLessonsOf(area, rows)
      .filter((r) => r.kind === "assigned" || r.kind === "alphabet")
      .map((r) => `${r.kind}:${r.lessonNo}`),
  );
  const snapshot = (settingsSnapshot as Record<string, unknown> | null)?.[
    MIN_LESSONS_KEY
  ];
  if (typeof snapshot !== "number")
    throw new Error(`단원 복사본에 ${MIN_LESSONS_KEY} 가 없다`);
  const spec =
    area === "writing" && level >= WRITING_FRAME_FROM
      ? await readLevelSpec({ area, level, startRevision }, { db })
      : undefined;
  const frame = (spec?.spec as { frame?: { minLessons?: unknown } } | undefined)
    ?.frame?.minLessons;
  return minLessonsOf({
    area,
    level,
    assignedCount: assigned.size,
    snapshotMinLessons: snapshot,
    ...(typeof frame === "number" ? { frameMinLessons: frame } : {}),
  });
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
    const min = await readMinLessons(ctx, current);
    const facts = await readBandFacts({
      db,
      profileId,
      area,
      level,
      unit,
      rounds,
      current,
      minLessons: min,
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
        lessons: { done: await countUnitLessons(ctx, current), min },
      },
    });
  }
  return out;
}
