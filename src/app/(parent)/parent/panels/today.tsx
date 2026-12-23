// '오늘' 조각(부모 화면 1차 묶음 나 · 정본 4절 '오늘 영어로 말한 문장' · '영역별 오늘 한 수업', AC-12f · AC-12h). 영역마다 마지막에 한 수업 한 줄을
// 보이고, 줄을 펼치면 그날 한 수업마다 제목 · 종류 · 상태 · 걸린 시간 · 결과가 있다.
import type { ReactNode } from "react";
import { AREA_TONE } from "@/components/activities/common";
import { FOCUS_RING } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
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
        // 펼치는 줄의 세모만큼 들여 영역 칩을 나란히 맞춘다
        className={cn(ROW, "border-t border-ink-off-edge pl-4")}
      >
        <AreaChip area={area} />
        <span className="ml-auto text-ink-soft">{TEXT.notDone}</span>
      </div>
    );
  return (
    <details data-today-area={area} className="border-t border-ink-off-edge">
      {/* 펼침 표지(세모)를 남기려고 summary 는 그대로 두고 안쪽 줄만 나란히 놓는다 */}
      <summary className={cn("cursor-pointer rounded-md", FOCUS_RING)}>
        <span
          className={cn(ROW, "inline-flex w-[calc(100%-1.5rem)] align-middle")}
        >
          <AreaChip area={area} />
          <span>{titleText(last)}</span>
          {activities.length > 1 ? (
            <span className="text-ink-soft">
              {others(activities.length - 1)}
            </span>
          ) : null}
          <span className="ml-auto text-ink-soft tabular-nums">
            {summaryText(last)}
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
