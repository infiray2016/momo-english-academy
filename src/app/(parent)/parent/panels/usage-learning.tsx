// '학습 시간' 조각(부모 화면 1차 묶음 바 · spec 설계 5 '학습 사용량', AC-P2 · AC-P3, 13절 C278 · C284). 한 주의 시간을 요일 · 영역 · 시간대로 보인다.
// 막대는 그림일 뿐이고 값은 모두 글로 있다. 쉰 날에는 색을 쓰지 않는다. 이번 주와 지난주를 함께 그려 두고 고른 쪽만 보인다(스크립트 없음).
import type { ReactNode } from "react";
import { FOCUS_RING } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { ParentTable } from "@/components/parent/table";
import type { LearningWeek, LessonCounts } from "@/core/parent/learning-usage";
import { durationText, rangeText, weekdayText } from "@/core/parent/text/home";
import {
  hoursText,
  hourText,
  lessonCount,
  USAGE_LEARNING_TEXT as TEXT,
} from "@/core/parent/text/usage-learning";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import {
  type LearningUsage,
  readLearningUsage,
} from "@/server/parent/learning-usage";
import { AreaChip, Total, Totals } from "./today";

/** 요일 막대의 가장 긴 길이(rem). */
const DAY_BAR_REM = 7;
/** 비율 → 퍼센트(단위 바꿈, 설정값이 아니다). */
const PERCENT = 100;

export async function UsageLearningPanel(
  ctx: ParentContext,
): Promise<ReactNode> {
  return <UsageLearningView data={await readLearningUsage(ctx)} />;
}

export function UsageLearningView({ data }: { data: LearningUsage }) {
  const { thisWeek, lastWeek } = data;
  return (
    <div className="group/week flex flex-col gap-4">
      <fieldset className="flex flex-wrap gap-x-6">
        <legend className="sr-only">{TEXT.period}</legend>
        <WeekPick value="this" name={TEXT.thisWeek} />
        <WeekPick value="last" name={TEXT.lastWeek} />
      </fieldset>
      <div
        data-week="this"
        className="flex flex-col gap-6 group-has-[[value=last]:checked]/week:hidden"
      >
        <WeekCards week={thisWeek} />
      </div>
      <div
        data-week="last"
        className="hidden flex-col gap-6 group-has-[[value=last]:checked]/week:flex"
      >
        <WeekCards week={lastWeek} />
      </div>
    </div>
  );
}

function WeekPick({ value, name }: { value: "this" | "last"; name: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-lg">
      <input
        type="radio"
        name="learning-week"
        value={value}
        defaultChecked={value === "this"}
        className={cn("size-5 rounded-full accent-ink", FOCUS_RING)}
      />
      {name}
    </label>
  );
}

function WeekCards({ week }: { week: LearningWeek }) {
  const range = (
    <span className="text-ink-soft">{rangeText(week.fromDay, week.toDay)}</span>
  );
  if (!week.any)
    return (
      <ParentCard title={TEXT.time} right={range}>
        <p>{TEXT.noRecord}</p>
      </ParentCard>
    );
  return (
    <>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ParentCard title={TEXT.time} right={range} className="min-w-0">
          <Totals>
            <Total name={TEXT.sum}>
              <span data-week-minutes="">{durationText(week.minutes)}</span>
            </Total>
            {week.dayAverage === null ? null : (
              <Total name={TEXT.dayAverage}>
                {durationText(week.dayAverage)}
              </Total>
            )}
            {week.lessonAverage === null ? null : (
              <Total name={TEXT.lessonAverage}>
                {durationText(week.lessonAverage)}
              </Total>
            )}
          </Totals>
          <DayBars days={week.days} />
        </ParentCard>
        <ParentCard title={TEXT.byArea} right={range} className="min-w-0">
          <ParentTable
            caption={TEXT.byArea}
            head={[
              TEXT.area,
              TEXT.spent,
              TEXT.started,
              TEXT.finished,
              TEXT.aborted,
            ]}
            rows={[
              ...week.areas.map((row) => ({
                key: row.area,
                cells: [
                  <AreaChip key="area" area={row.area} />,
                  ...valueCells(row.minutes, row),
                ],
              })),
              {
                key: "sum",
                cells: [TEXT.sum, ...valueCells(week.minutes, week.total)],
              },
            ]}
          />
          <p className="text-ink-soft">{TEXT.basis}</p>
          {week.placement ? (
            <p className="text-ink-soft">{TEXT.placementBasis}</p>
          ) : null}
        </ParentCard>
      </div>
      {week.mainHours === null ? null : (
        <ParentCard
          title={TEXT.byHour}
          right={
            <span className="text-ink-soft tabular-nums">
              {TEXT.mainHours} · {hoursText(week.mainHours)}
            </span>
          }
        >
          <HourBars hours={week.hours} />
        </ParentCard>
      )}
    </>
  );
}

const valueCells = (minutes: number, counts: LessonCounts): ReactNode[] => [
  <span key="minutes" className="whitespace-nowrap">
    {durationText(minutes)}
  </span>,
  lessonCount(counts.started),
  lessonCount(counts.finished),
  lessonCount(counts.aborted),
];

const longest = (parts: readonly { minutes: number | null }[]) =>
  Math.max(0, ...parts.map((p) => p.minutes ?? 0));
const shareOf = (minutes: number, most: number) =>
  most === 0 ? 0 : minutes / most;

/** 요일 막대. 읽어 주는 차례는 요일 다음에 값이고, 보이는 차례는 아래에서 위로다. */
function DayBars({ days }: { days: LearningWeek["days"] }) {
  const most = longest(days);
  return (
    <ol data-day-bars="" className="grid grid-cols-7 gap-1 sm:gap-2">
      {days.map(({ day, ahead, minutes }) => (
        <li
          key={day}
          className="flex flex-col-reverse items-center gap-1 text-center text-sm tabular-nums"
        >
          <span>{weekdayText(day)}</span>
          <span
            data-bar=""
            aria-hidden="true"
            className={cn(
              "w-full rounded-t-md",
              minutes === null
                ? "h-1 bg-ink-off-edge"
                : "min-h-1 border-2 border-ink bg-kraft",
            )}
            style={
              minutes === null
                ? undefined
                : { height: `${shareOf(minutes, most) * DAY_BAR_REM}rem` }
            }
          />
          {minutes === null ? (
            ahead ? null : (
              <span className="sr-only">{TEXT.noRecord}</span>
            )
          ) : (
            <span className="break-keep">{durationText(minutes)}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** 시간대 막대. 공부한 시간대만 이른 시부터 한 줄씩이다. */
function HourBars({ hours }: { hours: LearningWeek["hours"] }) {
  const most = longest(hours);
  return (
    <ol data-hour-bars="" className="flex flex-col gap-2 tabular-nums">
      {hours.map(({ hour, minutes }) => (
        <li key={hour} className="flex items-center gap-3">
          <span className="w-12 shrink-0 text-right">{hourText(hour)}</span>
          <span className="min-w-0 flex-1">
            <span
              data-bar=""
              aria-hidden="true"
              className="block h-5 min-w-1 rounded-r-md border-2 border-ink bg-kraft"
              style={{ width: `${shareOf(minutes, most) * PERCENT}%` }}
            />
          </span>
          <span className="w-24 shrink-0">{durationText(minutes)}</span>
        </li>
      ))}
    </ol>
  );
}
