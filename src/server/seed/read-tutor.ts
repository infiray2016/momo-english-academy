import "server-only";
// AI 읽기 수업의 목록 읽기(읽기 수업을 앱으로 spec 물음 1 · 8). 고정 수업의 읽기(read.ts)와 달리 단원 회차의 시작 개정을 보지 않는다.
// 이 수업은 단원의 잠금과 통과에 들지 않으므로, 그 단계의 것을 단원과 관계없이 모두 칸마다 가장 높은 판으로 읽는다.
import { and, eq } from "drizzle-orm";
import { cellKey, TUTOR_KIND, type TutorSeedArea } from "@/core/seed/structure";
import { pickByCell } from "@/core/seed/version-pick";
import { lessons } from "@/db/schema/content";
import { getDb } from "@/server/db";
import type { SeedReadOptions } from "@/server/seed/read";

/** 목록에 보이는 수업 하나. 글과 문항(content)은 크기가 커서 여기에서 읽지 않는다. 수업을 여는 쪽이 id 로 읽는다. */
export type TutorLessonEntry = {
  id: string;
  unit: number;
  lessonNo: number;
  title: string;
  /** 칸 키. 글을 고친 새 판은 id 가 달라도 칸이 같으므로, 같은 수업인지는 이것으로 가른다. */
  cell: string;
  revision: number;
  correction: number;
};

/**
 * 그 단계의 AI 읽기 수업(단원 · 수업 번호의 차례). 하던 수업은 시작할 때의 행(sessions.lesson_id)을 끝까지 쓰므로, 글을 고친 뒤에는 그 행이 이
 * 목록에 없을 수 있다.
 */
export async function readTutorLessons(
  { area, level }: { area: TutorSeedArea; level: number },
  { db = getDb() }: SeedReadOptions = {},
): Promise<TutorLessonEntry[]> {
  const rows = await db
    .select({
      id: lessons.id,
      unit: lessons.unit,
      lessonNo: lessons.lessonNo,
      title: lessons.listTitle,
      revision: lessons.revision,
      correction: lessons.correction,
    })
    .from(lessons)
    .where(
      and(
        eq(lessons.kind, TUTOR_KIND),
        eq(lessons.area, area),
        eq(lessons.level, level),
      ),
    );
  const entries = rows.flatMap(({ unit, ...row }): TutorLessonEntry[] =>
    unit === null
      ? []
      : [
          {
            ...row,
            unit,
            cell: cellKey({
              type: "tutor",
              area,
              level,
              unit,
              no: row.lessonNo,
            }),
          },
        ],
  );
  const latest = pickByCell(entries, (e) => e.cell, Number.POSITIVE_INFINITY);
  return [...latest.values()].sort(
    (a, b) => a.unit - b.unit || a.lessonNo - b.lessonNo,
  );
}
