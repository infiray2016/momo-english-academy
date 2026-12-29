// '단원 통과 조건' 조각(부모 화면 1차 묶음 라 · spec 설계 2-3). 조건 줄은 영역마다 position 조각의 칸 안에 그려 한 덩어리로 읽히게 하고(목업 판 3),
// 조각 자리에는 판정이 아직 꺼져 있다는 안내 한 줄만 둔다. 단어 숙달과 최근 성적은 셀 수 없어 줄을 두지 않는다(P12 뒤).
import type { ReactNode } from "react";
import { AREA_TONE } from "@/components/activities/common";
import type { Condition } from "@/core/parent/conditions";
import {
  conditionName,
  conditionText,
  PROGRESS_TEXT as TEXT,
} from "@/core/parent/text/progress";
import type { Area } from "@/core/seed/structure";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import { type AreaLevel, readLevels } from "@/server/parent/level";

export async function ConditionsPanel(ctx: ParentContext): Promise<ReactNode> {
  return <GateNote areas={await readLevels(ctx)} />;
}

/** 조건을 보이는 영역이 하나라도 있을 때 한 번만 둔다. */
export function GateNote({ areas }: { areas: readonly AreaLevel[] }) {
  if (areas.every(({ at }) => !at?.conditions.length)) return null;
  return (
    <p data-gate-off="" className="px-1 text-base text-ink">
      {TEXT.gateOff}
    </p>
  );
}

const FULL_PERCENT = 100;

export function AreaConditions({
  area,
  conditions,
}: {
  area: Area;
  conditions: readonly Condition[];
}) {
  if (conditions.length === 0) return null;
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {conditions.map((condition) => (
        <div
          key={condition.id}
          data-condition={condition.id}
          className="flex flex-col gap-1.5"
        >
          <div className="flex flex-wrap justify-between gap-x-3">
            <dt>{conditionName(condition.id)}</dt>
            <dd className="tabular-nums">{conditionText(condition)}</dd>
          </div>
          {/* 수업이 모자라 채울 수 없는 조건은 남은 양을 막대로 보이지 않는다 */}
          {condition.onlyLessons === undefined ? (
            <div
              aria-hidden
              className="h-3 overflow-hidden rounded-full border border-ink-off-edge"
            >
              <div
                className={cn("h-full", AREA_TONE[area].className)}
                style={{
                  width: `${Math.min(1, condition.now / condition.min) * FULL_PERCENT}%`,
                }}
              />
            </div>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
