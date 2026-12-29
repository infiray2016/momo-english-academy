// '오늘' 조각(부모 화면 1차 묶음 나 · 정본 4절 '오늘 영어로 말한 문장' · '영역별 오늘 한 수업', AC-12f · AC-12h). 영역마다 마지막에 한 수업 한 줄을
// 보이고, 줄을 펼치면 그날 한 수업마다 제목 · 종류 · 상태 · 걸린 시간 · 결과가 있다.
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { AREA_TONE } from "@/components/activities/common";
import { FOCUS_RING, ICON_STROKE } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { Dotted } from "@/components/parent/dotted";
import { ParentTable } from "@/components/parent/table";
import type { AreaActivities } from "@/core/parent/activity";
import {
  areaName,
  dateText,
  durationText,
  kindName,
  others,
  pieces,
  resultText,
  statusName,
  summaryText,
  HOME_TEXT as TEXT,
  titleText,
} from "@/core/parent/text/home";
import type { Area } from "@/core/seed/structure";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import { readToday, type TodayData } from "@/server/parent/today";

export async function TodayPanel(ctx: ParentContext): Promise<ReactNode> {
  return <TodayView data={await readToday(ctx)} />;
}

export function TodayView({ data }: { data: TodayData }) {
  const any = data.areas.some(({ activities }) => activities.length > 0);
  return (
    <ParentCard
      title={TEXT.today}
      right={<span className="text-ink-soft">{dateText(data.day)}</span>}
    >
      {any ? (
        <>
          <Totals>
            <Total name={TEXT.time}>{durationText(data.totals.minutes)}</Total>
            <Total name={TEXT.finished}>{pieces(data.totals.finished)}</Total>
            <Total name={TEXT.spoken}>
              <span data-spoken="">{pieces(data.totals.spoken)}</span>
            </Total>
          </Totals>
          <div className="flex flex-col">
            {data.areas.map((row) => (
              <AreaRow key={row.area} {...row} />
            ))}
          </div>
        </>
      ) : (
        <p>{TEXT.noRecord}</p>
      )}
    </ParentCard>
  );
}

/** 큰 수의 줄('오늘'과 '이번 주'가 같이 쓴다). */
export function Totals({ children }: { children: ReactNode }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4 tabular-nums">{children}</dl>
  );
}

export function Total({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col-reverse gap-1">
      <dt className="text-sm text-ink-soft">{name}</dt>
      <dd className="font-heading text-3xl leading-tight">{children}</dd>
    </div>
  );
}

export function AreaChip({ area }: { area: Area }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-3 py-1 text-ink",
        AREA_TONE[area].className,
      )}
    >
      {areaName(area)}
    </span>
  );
}

const ROW = "flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2";

function AreaRow({ area, activities }: AreaActivities) {
  const last = activities.at(-1);
  if (!last)
    return (
      <div
        data-today-area={area}
        // 펼치는 줄의 표지(size-5 와 gap-1)만큼 들여 영역 칩을 나란히 맞춘다
        className={cn(ROW, "border-t border-ink-off-edge pl-6")}
      >
        <AreaChip area={area} />
        <span className="ml-auto text-ink-soft">{TEXT.notDone}</span>
      </div>
    );
  return (
    <details
      data-today-area={area}
      className="group/area border-t border-ink-off-edge"
    >
      {/* 브라우저의 세모는 두 줄로 접힐 때 줄 가운데로 내려가서, 첫 줄 높이(h-12)에 맞춘 표지를 따로 둔다 */}
      <summary
        className={cn(
          "flex cursor-pointer list-none items-start gap-1 rounded-md [&::-webkit-details-marker]:hidden",
          FOCUS_RING,
        )}
      >
        <span aria-hidden className="flex h-12 shrink-0 items-center">
          <ChevronRight
            className="size-5 group-open/area:rotate-90"
            strokeWidth={ICON_STROKE}
          />
        </span>
        <span className={cn(ROW, "min-w-0 flex-1")}>
          <AreaChip area={area} />
          <span>{titleText(last)}</span>
          {activities.length > 1 ? (
            <span className="text-ink-soft">
              {others(activities.length - 1)}
            </span>
          ) : null}
          <span className="ml-auto text-ink-soft tabular-nums">
            <Dotted text={summaryText(last)} />
          </span>
        </span>
      </summary>
      <div className="pb-4">
        <ParentTable
          caption={areaName(area)}
          head={[TEXT.lesson, TEXT.kind, TEXT.status, TEXT.spent, TEXT.result]}
          rows={activities.map((a) => ({
            key: a.sessionId,
            cells: [
              titleText(a),
              kindName(a.kind),
              statusName(a.status),
              durationText(a.minutes),
              resultText(a.result),
            ],
          }))}
        />
      </div>
    </details>
  );
}
