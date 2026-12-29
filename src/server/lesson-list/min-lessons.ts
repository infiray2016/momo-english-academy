import "server-only";
// 단원 회차의 최소 수업 수(3.2 · plan-p10b 정할 것 ㅇ): 수업 목록의 잠긴 다음 단원 줄과 부모 화면 '영역별 진도'가 함께 부르는 한 곳이다.
// 셈은 순수 함수 minLessonsOf 가 하고, 여기서는 그 재료(배정 칸 수 · 회차 복사본 · 쓰기 6단계부터의 단계 규격 frame)를 모은다.
import {
  type LessonCellView,
  minLessonsOf,
  WRITING_FRAME_FROM,
} from "@/core/lesson-list/state";
import type { unitProgress } from "@/db/schema/learning";
import type { DbOrTx } from "@/server/db";
import { type LessonRow, readLevelSpec } from "@/server/seed/read";

const MIN_LESSONS_KEY = "unit.min_lessons";

/** 단원 회차가 굳힌 설정 복사본의 숫자 하나. 없으면 던진다. */
export function snapshotNumber(snapshot: unknown, key: string): number {
  const value = (snapshot as Record<string, unknown> | null)?.[key];
  if (typeof value !== "number")
    throw new Error(`단원 복사본에 ${key} 가 없다`);
  return value;
}

/**
 * 그 회차의 최소 수업 수. cells 는 그 단원의 목록 칸 후보(listableLessonsOf 를 지난 것)이고, 주제 변형은 같은 칸(종류 · 번호) 하나로 센다.
 * 시작한 뒤에 더한 수업까지 세면 하던 아이의 조건이 오르므로 시작 개정 이하의 칸만 센다(운영 열기 FR-O10).
 */
export async function readMinLessons({
  db,
  round: { area, level, startRevision, settingsSnapshot },
  cells,
}: {
  db: DbOrTx;
  round: Pick<
    typeof unitProgress.$inferSelect,
    "area" | "level" | "startRevision" | "settingsSnapshot"
  >;
  cells: readonly Pick<
    LessonRow | LessonCellView,
    "kind" | "lessonNo" | "revision"
  >[];
}): Promise<number> {
  const assigned = new Set(
    cells
      .filter(
        (c) =>
          (c.kind === "assigned" || c.kind === "alphabet") &&
          c.revision <= startRevision,
      )
      .map((c) => `${c.kind}:${c.lessonNo}`),
  );
  const spec =
    area === "writing" && level >= WRITING_FRAME_FROM
      ? await readLevelSpec({ area, level, startRevision }, { db })
      : undefined;
  const frameMin = (
    spec?.spec as { frame?: { minLessons?: unknown } } | undefined
  )?.frame?.minLessons;
  return minLessonsOf({
    area,
    level,
    assignedCount: assigned.size,
    snapshotMinLessons: snapshotNumber(settingsSnapshot, MIN_LESSONS_KEY),
    ...(typeof frameMin === "number" ? { frameMinLessons: frameMin } : {}),
  });
}
