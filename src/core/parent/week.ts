// 이번 주(부모 화면 1차 spec 설계 2-1 '이번 주' 칸 · 정본 3.5 · 2절 S-1). 주는 월요일에 시작한다. 연속 일수는 두지 않는다(13절 C284).
import {
  type Activity,
  type ActivityTotals,
  isFinished,
  totalsOf,
} from "@/core/parent/activity";
import type { Area } from "@/core/seed/structure";
import { weekStartOf } from "@/core/today/done";

const DAYS_PER_WEEK = 7;
/** 하루에 한 영역 수의 표시 기준(2절 S-1 '하루 두 영역 이상' — 정본의 정의라 설정값이 아니다). */
const MULTI_AREAS = 2;

/** 'YYYY-MM-DD' 의 글자 수(설정값이 아니다). */
const DAY_TEXT_LENGTH = 10;

/** 학습일('YYYY-MM-DD')에 날 수를 더한다. */
export function addDays(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, DAY_TEXT_LENGTH);
}

/** 그 날이 든 주의 첫날(월)과 끝날(일). */
export function weekRangeOf(day: string): { fromDay: string; toDay: string } {
  const fromDay = weekStartOf(day);
  return { fromDay, toDay: addDays(fromDay, DAYS_PER_WEEK - 1) };
}

export type WeekDay = {
  day: string;
  /** 아직 오지 않은 날. */
  ahead: boolean;
  /** 그날 세션을 하나 이상 끝낸 영역. */
  areas: ReadonlySet<Area>;
  /** 두 영역 이상 한 날(S-1). */
  multi: boolean;
};
export type WeekSummary = {
  fromDay: string;
  toDay: string;
  /** 월요일부터 일요일까지. */
  days: WeekDay[];
  /** 학습일: 세션을 하나 이상 끝낸 날의 수(3.5). */
  studyDays: number;
  totals: ActivityTotals;
  /** 이번 주 기록이 하나라도 있는가. */
  any: boolean;
};

/** 그 주의 요약. activities 가운데 그 주 밖의 것은 세지 않는다. */
export function weekOf(
  today: string,
  activities: readonly Activity[],
): WeekSummary {
  const { fromDay, toDay } = weekRangeOf(today);
  const mine = activities.filter((a) => a.day >= fromDay && a.day <= toDay);
  const days = Array.from({ length: DAYS_PER_WEEK }, (_, i): WeekDay => {
    const day = addDays(fromDay, i);
    const areas = new Set(
      mine.filter((a) => a.day === day && isFinished(a)).map((a) => a.area),
    );
    return { day, ahead: day > today, areas, multi: areas.size >= MULTI_AREAS };
  });
  return {
    fromDay,
    toDay,
    days,
    studyDays: days.filter((d) => d.areas.size > 0).length,
    totals: totalsOf(mine),
    any: mine.length > 0,
  };
}
