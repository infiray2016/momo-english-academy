// 이번 주(부모 화면 1차 묶음 나 — 정본 3.5 · 2절 S-1, AC-6d 의 함수 몫). 연속 일수는 두지 않는다(13절 C284).
import { describe, expect, it } from "vitest";
import type { Activity } from "@/core/parent/activity";
import { addDays, weekOf, weekRangeOf } from "@/core/parent/week";

const TODAY = "2026-12-23"; // 수요일
const MONDAY = "2026-12-21";
const activity = (over: Partial<Activity> = {}): Activity => ({
  sessionId: "s",
  area: "reading",
  kind: "regular",
  status: "completed",
  day: TODAY,
  minutes: 10,
  minutesByHour: [],
  spoken: 0,
  result: null,
  title: "형의 아침",
  ...over,
});

describe("이번 주", () => {
  it("주는 월요일에 시작하고, 일요일은 그 주의 끝날이다", () => {
    const week = { fromDay: MONDAY, toDay: "2026-12-27" };
    expect(weekRangeOf(TODAY)).toEqual(week);
    expect(weekRangeOf(MONDAY)).toEqual(week);
    expect(weekRangeOf("2026-12-27")).toEqual(week);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("학습일은 하나 이상 끝낸 서로 다른 날의 수이고, 다른 주의 기록은 세지 않는다", () => {
    const week = weekOf(TODAY, [
      activity({ day: MONDAY }),
      activity({ day: MONDAY, area: "talk", spoken: 7 }),
      activity(),
      activity({ day: addDays(MONDAY, -1) }),
    ]);
    expect(week.studyDays).toBe(2);
    expect(week.totals).toEqual({ minutes: 30, finished: 3, spoken: 7 });
    expect(week.days.map((d) => [...d.areas])).toEqual([
      ["reading", "talk"],
      [],
      ["reading"],
      [],
      [],
      [],
      [],
    ]);
  });

  it("AC-6d 중단한 회화만 한 날은 학습일로 세지 않고, 참여 완료한 회화는 센다", () => {
    const talk = (status: Activity["status"]) =>
      weekOf(TODAY, [activity({ area: "talk", status })]);
    expect(talk("aborted").studyDays).toBe(0);
    expect(talk("aborted").any).toBe(true);
    expect(talk("completed").studyDays).toBe(1);
  });

  it("두 영역 이상 한 날을 가리고(S-1), 아직 오지 않은 날을 구분한다", () => {
    const { days } = weekOf(TODAY, [
      activity(),
      activity({ area: "writing" }),
      activity({ day: MONDAY }),
      activity({ day: MONDAY, area: "talk", status: "aborted" }),
    ]);
    expect(days.map((d) => d.multi)).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(days.map((d) => d.ahead)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });
});
