import "server-only";
// '이번 주' 칸의 자료(부모 화면 1차 spec 설계 2-1). 주는 월요일에 시작한다(3.5).
import { type WeekSummary, weekOf, weekRangeOf } from "@/core/parent/week";
import { readActivity } from "./activity";
import type { ParentContext } from "./context";

export async function readWeek(ctx: ParentContext): Promise<WeekSummary> {
  return weekOf(ctx.today, await readActivity(ctx, weekRangeOf(ctx.today)));
}
