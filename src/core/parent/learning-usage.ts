// 학습 사용량의 셈(부모 화면 1차 spec 설계 5 '학습 사용량', 13절 C278 · C284). 한 주의 시간을 요일 · 영역 · 시간대로 나누고 시작 · 완료 · 중단을 센다.
// 시간과 끝낸 수업은 학습 현황 탭과 같은 함수(totalsOf)에서 나온다. 쉰 날은 세지 않고 표시만 비운다.
import {
  type Activity,
  type AreaActivities,
  byArea,
  isFinished,
  totalsOf,
} from "@/core/parent/activity";
import { addDays, weekRangeOf } from "@/core/parent/week";

const DAYS_PER_WEEK = 7;
/** '주로 하는 시간대'의 길이(시간). 가장 많이 한 이어진 두 시간이다(목업 판 3 '16 – 18시' — 화면 꼴 상수). */
const MAIN_HOURS = 2;

export type LessonCounts = {
  /** 첫 활동을 넘긴 수업(isStarted). 배치 평가는 세지 않는다. */
  started: number;
  finished: number;
  /** 중단한 수업과, 부모가 단계를 바꿔 이어 할 수 없게 된(보관) 수업. */
  aborted: number;
};
/** to 는 끝나는 시각이라 그 시는 들지 않는다. */
export type HourRange = { from: number; to: number };
export type LearningWeek = {
  fromDay: string;
  toDay: string;
  /** 그 주에 기록이 하나라도 있는가. */
  any: boolean;
  minutes: number;
  /** 공부한 날 하루의 평균. 공부한 날이 없으면 null. */
  dayAverage: number | null;
  /** 완료한 수업 하나의 평균. 완료한 수업이 없으면 null. */
  lessonAverage: number | null;
  /** 월요일부터 일요일까지. 기록이 없는 날의 minutes 는 null 이다. */
  days: { day: string; ahead: boolean; minutes: number | null }[];
  areas: (LessonCounts & Pick<AreaActivities, "area"> & { minutes: number })[];
  total: LessonCounts;
  /** 공부한 시간대만, 이른 시부터. */
  hours: { hour: number; minutes: number }[];
  mainHours: HourRange | null;
  /** 배치 평가가 든 주인가(시간에는 들고 수업 수에는 들지 않는다). */
  placement: boolean;
};

/**
 * 첫 활동을 넘긴 수업인가. 첫 활동에서 홈으로 나가면 세션 행이 지워지지만, 앱을 그냥 닫으면 기록이 없는 행이 남았다가 나중에 중단이 된다.
 */
const isStarted = (a: Activity) => isFinished(a) || a.minutes > 0;
const STOPPED: ReadonlySet<Activity["status"]> = new Set([
  "aborted",
  "archived",
]);

const minutesOf = (activities: readonly Activity[]) =>
  totalsOf(activities).minutes;
const average = (sum: number, n: number) => (n === 0 ? null : sum / n);

function countsOf(activities: readonly Activity[]): LessonCounts {
  const lessons = activities.filter((a) => a.kind !== "placement");
  return {
    started: lessons.length,
    finished: totalsOf(lessons).finished,
    aborted: lessons.filter((a) => STOPPED.has(a.status)).length,
  };
}

/** 가장 많이 한 이어진 두 시간(같으면 이른 쪽). 앞이나 뒤의 빈 시간은 떼어 낸다. */
function mainHoursOf(hours: LearningWeek["hours"]): HourRange | null {
  let best: { range: HourRange; minutes: number } | null = null;
  for (const { hour: from } of hours) {
    const inside = hours.filter(
      ({ hour }) => hour >= from && hour < from + MAIN_HOURS,
    );
    const minutes = inside.reduce((n, h) => n + h.minutes, 0);
    if (best === null || minutes > best.minutes)
      best = {
        range: { from, to: (inside.at(-1)?.hour ?? from) + 1 },
        minutes,
      };
  }
  return best?.range ?? null;
}

/** day 가 든 주의 학습 사용량. activities 가운데 그 주 밖의 것은 세지 않는다. */
export function learningWeekOf(
  today: string,
  day: string,
  activities: readonly Activity[],
): LearningWeek {
  const { fromDay, toDay } = weekRangeOf(day);
  const mine = activities.filter(
    (a) => a.day >= fromDay && a.day <= toDay && isStarted(a),
  );
  const minutes = minutesOf(mine);
  const days = Array.from({ length: DAYS_PER_WEEK }, (_, i) => {
    const date = addDays(fromDay, i);
    const own = mine.filter((a) => a.day === date);
    return {
      day: date,
      ahead: date > today,
      minutes: own.length === 0 ? null : minutesOf(own),
    };
  });
  const finished = mine.filter((a) => isFinished(a) && a.kind !== "placement");
  const byHour = new Map<number, number>();
  for (const a of mine)
    for (const [hour, spent] of a.minutesByHour.entries())
      if (spent > 0) byHour.set(hour, (byHour.get(hour) ?? 0) + spent);
  const hours = [...byHour]
    .map(([hour, spent]) => ({ hour, minutes: spent }))
    .sort((a, b) => a.hour - b.hour);
  return {
    fromDay,
    toDay,
    any: mine.length > 0,
    minutes,
    dayAverage: average(
      minutes,
      days.filter((d) => d.minutes !== null && d.minutes > 0).length,
    ),
    lessonAverage: average(minutesOf(finished), finished.length),
    days,
    areas: byArea(mine).map(({ area, activities: own }) => ({
      area,
      minutes: minutesOf(own),
      ...countsOf(own),
    })),
    total: countsOf(mine),
    hours,
    mainHours: mainHoursOf(hours),
    placement: mine.some((a) => a.kind === "placement"),
  };
}
