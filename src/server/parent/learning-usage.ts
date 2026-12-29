import "server-only";
// '학습 시간' 칸의 자료(부모 화면 1차 spec 설계 5 '학습 사용량'). 이번 주와 지난주를 readActivity 로 한 번에 읽는다.
import {
  type LearningWeek,
  learningWeekOf,
} from "@/core/parent/learning-usage";
import { addDays, weekRangeOf } from "@/core/parent/week";
import { readActivity } from "./activity";
import type { ParentContext } from "./context";

export type LearningUsage = {
  thisWeek: LearningWeek;
  lastWeek: LearningWeek;
};

export async function readLearningUsage(
  ctx: ParentContext,
): Promise<LearningUsage> {
  const { today } = ctx;
  const { fromDay, toDay } = weekRangeOf(today);
  /** 지난주 일요일. */
  const lastSunday = addDays(fromDay, -1);
  const activities = await readActivity(ctx, {
    fromDay: weekRangeOf(lastSunday).fromDay,
    toDay,
  });
  return {
    thisWeek: learningWeekOf(today, today, activities),
    lastWeek: learningWeekOf(today, lastSunday, activities),
  };
}
