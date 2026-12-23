import "server-only";
// '오늘' 칸의 자료(부모 화면 1차 spec 설계 2-1 · 정본 4절 '오늘 영어로 말한 문장' · '영역별 오늘 한 수업', AC-12f · AC-12h).
import {
  type ActivityTotals,
  type AreaActivities,
  byArea,
  totalsOf,
} from "@/core/parent/activity";
import { readActivity } from "./activity";
import type { ParentContext } from "./context";

export type TodayData = {
  day: string;
  totals: ActivityTotals;
  areas: AreaActivities[];
};

export async function readToday(ctx: ParentContext): Promise<TodayData> {
  const activities = await readActivity(ctx, {
    fromDay: ctx.today,
    toDay: ctx.today,
  });
  return {
    day: ctx.today,
    totals: totalsOf(activities),
    areas: byArea(activities),
  };
}
