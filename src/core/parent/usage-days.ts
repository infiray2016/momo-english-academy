// 'AI 사용량' 칸의 일별 비용 막대(목업 판 3): 이번 달 첫날부터 오늘까지 빈 날도 한 칸씩 둔다. DB · 시계를 가져오지 않는다.
import { addDays } from "@/core/parent/week";

/**
 * 막대로 그릴 날과 비용. 달은 호출 시각의 달력 달이고 날은 학습일이라, 1일 새벽의 호출은 앞 달 끝날에 든다. 그런 날이 있으면 그날부터 그린다.
 * 기록이 하나도 없으면 빈 목록이다.
 */
export function costDaysOf({
  byDay,
  monthKey,
  today,
}: {
  /** 기록이 있는 날(이른 날부터). */
  byDay: readonly { learningDay: string; micros: number }[];
  /** 'YYYY-MM' */
  monthKey: string;
  /** 오늘 학습일. */
  today: string;
}): { day: string; micros: number }[] {
  const [first, last] = [byDay[0], byDay.at(-1)];
  if (!first || !last) return [];
  const monthStart = `${monthKey}-01`;
  // 'YYYY-MM-DD' 는 글자 차례가 날짜 차례다
  const from = first.learningDay < monthStart ? first.learningDay : monthStart;
  const to = last.learningDay > today ? last.learningDay : today;
  const microsOf = new Map(byDay.map((d) => [d.learningDay, d.micros]));
  const days: { day: string; micros: number }[] = [];
  for (let day = from; day <= to; day = addDays(day, 1))
    days.push({ day, micros: microsOf.get(day) ?? 0 });
  return days;
}
