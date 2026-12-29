// 시험용 시드는 1단계뿐이다. 다른 단계에서 시작하거나 단계를 바꾸는 시험은 그 단계에 수업이 있어야 하므로(운영 열기 spec 설계 3), 1단계 단원 1 의
// 배정 수업 1 을 그 단계로 베껴 연다. 내용은 1단계의 것이라 수업을 여는 시험에는 쓰지 않는다.
import { and, eq, inArray } from "drizzle-orm";
import type { Area } from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import type { Db } from "@/server/db";

/** 그 영역의 단계들을 연다. 이미 수업이 있는 단계에는 부르지 않는다. 되돌리는 함수를 돌려준다. */
export async function openLevels(
  db: Db,
  area: Area,
  levels: readonly number[],
): Promise<() => Promise<void>> {
  const [first] = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.area, area),
        eq(lessons.level, 1),
        eq(lessons.unit, 1),
        eq(lessons.kind, "assigned"),
        eq(lessons.lessonNo, 1),
      ),
    )
    .limit(1);
  if (!first) throw new Error(`베낄 수업 없음(${area})`);
  const { id: _id, ...row } = first;
  const made = await db
    .insert(lessons)
    .values(levels.map((level) => ({ ...row, level })))
    .returning({ id: lessons.id });
  return async () => {
    await db.delete(lessons).where(
      inArray(
        lessons.id,
        made.map(({ id }) => id),
      ),
    );
  };
}

/** 그 영역 · 단계의 수업을 모두 치운다. 되돌리는 함수를 돌려준다. */
export async function closeLevel(
  db: Db,
  area: Area,
  level: number,
): Promise<() => Promise<void>> {
  const rows = await db
    .delete(lessons)
    .where(and(eq(lessons.area, area), eq(lessons.level, level)))
    .returning();
  return async () => {
    await db.insert(lessons).values(rows);
  };
}
