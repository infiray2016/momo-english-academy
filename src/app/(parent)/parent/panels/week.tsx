// '이번 주' 조각(부모 화면 1차 묶음 나 · spec 설계 2-1 · 정본 2절 S-1). 월요일부터 일요일까지 영역마다 끝낸 날을 점으로 보인다. 연속 일수는 두지 않고,
// 하지 않은 날은 흐린 빈 점, 아직 오지 않은 날은 빈 칸이다(13절 C284).
import type { ReactNode } from "react";
import { AREA_TONE } from "@/components/activities/common";
import { ParentCard } from "@/components/parent/card";
import { ParentTable } from "@/components/parent/table";
import {
  areaName,
  days,
  durationText,
  pieces,
  rangeText,
  HOME_TEXT as TEXT,
  weekdayText,
} from "@/core/parent/text/home";
import type { WeekSummary } from "@/core/parent/week";
import { AREAS } from "@/core/seed/structure";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import { readWeek } from "@/server/parent/week";
import { Total, Totals } from "./today";

export async function WeekPanel(ctx: ParentContext): Promise<ReactNode> {
  return <WeekView week={await readWeek(ctx)} />;
}

export function WeekView({ week }: { week: WeekSummary }) {
  return (
    <ParentCard
      title={TEXT.week}
      right={
        <span className="text-ink-soft">
          {rangeText(week.fromDay, week.toDay)}
        </span>
      }
    >
      {week.any ? (
        <>
          <Totals>
            <Total name={TEXT.studyDays}>{days(week.studyDays)}</Total>
            <Total name={TEXT.finished}>{pieces(week.totals.finished)}</Total>
            <Total name={TEXT.time}>{durationText(week.totals.minutes)}</Total>
          </Totals>
          <ParentTable
            caption={TEXT.week}
            head={[TEXT.area, ...week.days.map((d) => weekdayText(d.day))]}
            rows={[
              ...AREAS.map((area) => ({
                key: area,
                cells: [
                  <span key="name" className="whitespace-nowrap">
                    {areaName(area)}
                  </span>,
                  ...week.days.map((d) =>
                    d.ahead ? null : (
                      <Dot
                        key={d.day}
                        tone={
                          d.areas.has(area) ? AREA_TONE[area].className : null
                        }
                      />
                    ),
                  ),
                ],
              })),
              {
                key: "multi",
                cells: [
                  // 폭 390 에서 요일 칸이 밀리지 않게 두 줄로 접는다
                  <span key="name" className="block text-balance break-keep">
                    {TEXT.multi}
                  </span>,
                  ...week.days.map((d) =>
                    d.multi ? <Dot key={d.day} tone="bg-ink" /> : null,
                  ),
                ],
              },
            ]}
          />
        </>
      ) : (
        <p>{TEXT.noRecord}</p>
      )}
    </ParentCard>
  );
}

/** 요일 점. tone 이 없으면 하지 않은 날이다. */
function Dot({ tone }: { tone: string | null }) {
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "inline-block rounded-full align-middle",
          tone === null
            ? "size-3 border border-ink-off-edge"
            : cn("size-4 border-2 border-ink", tone),
        )}
      />
      <span className="sr-only">{tone === null ? TEXT.didNot : TEXT.did}</span>
    </>
  );
}
