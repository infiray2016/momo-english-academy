// '단계 이력' 조각(부모 화면 1차 묶음 라 · spec 설계 2-3). 배치 평가와 부모 조정을 새것부터 보인다. 승급은 단계 평가(P12) 뒤에 같은 줄로 든다.
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { ParentTable } from "@/components/parent/table";
import {
  dayText,
  placeText,
  reasonName,
  PROGRESS_TEXT as TEXT,
} from "@/core/parent/text/progress";
import type { ParentContext } from "@/server/parent/context";
import { type LevelHistoryRow, readLevelHistory } from "@/server/parent/level";
import { AreaChip } from "./today";

export async function LevelHistoryPanel(
  ctx: ParentContext,
): Promise<ReactNode> {
  return (
    <LevelHistoryView rows={await readLevelHistory(ctx)} today={ctx.today} />
  );
}

export function LevelHistoryView({
  rows,
  today,
}: {
  rows: readonly LevelHistoryRow[];
  today: string;
}) {
  return (
    <ParentCard title={TEXT.history}>
      {rows.length === 0 ? (
        <p>{TEXT.noHistory}</p>
      ) : (
        <ParentTable
          caption={TEXT.history}
          head={[TEXT.day, TEXT.area, TEXT.from, TEXT.to, TEXT.reason]}
          stack="plain"
          rows={rows.map((row) => ({
            key: row.id,
            cells: [
              <span key="day" className="whitespace-nowrap">
                {dayText(row.day, today)}
              </span>,
              <AreaChip key="area" area={row.area} />,
              row.from ? placeText(row.from) : TEXT.notStarted,
              placeText(row.to),
              reasonName(row.reason),
            ],
          }))}
        />
      )}
    </ParentCard>
  );
}
