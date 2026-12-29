// 'AI 사용량' 일별 비용 막대의 날(화면 검토 고침 · AC-P11): 첫날부터 오늘까지 빈 날도 두고, 달 첫날 새벽의 앞 달 학습일도 빠뜨리지 않는다.
import { describe, expect, it } from "vitest";
import { costDaysOf } from "@/core/parent/usage-days";

const day = (learningDay: string, micros: number) => ({ learningDay, micros });

describe("일별 비용의 날", () => {
  it("AI 사용량(AC-P11): 1일부터 오늘까지 빈 날은 0 으로 채운다", () => {
    expect(
      costDaysOf({
        byDay: [day("2026-12-02", 5)],
        monthKey: "2026-12",
        today: "2026-12-03",
      }),
    ).toEqual([
      { day: "2026-12-01", micros: 0 },
      { day: "2026-12-02", micros: 5 },
      { day: "2026-12-03", micros: 0 },
    ]);
  });

  it("AI 사용량(AC-P11): 1일 새벽의 호출은 앞 달 끝날에 든 채로 보인다", () => {
    const byDay = [day("2026-11-30", 7)];
    const month = { byDay, monthKey: "2026-12" };
    // 새벽 4시 전이라 오늘 학습일도 앞 달 끝날이다
    expect(costDaysOf({ ...month, today: "2026-11-30" })).toEqual([
      { day: "2026-11-30", micros: 7 },
    ]);
    expect(
      costDaysOf({ ...month, today: "2026-12-01" }).map((d) => d.day),
    ).toEqual(["2026-11-30", "2026-12-01"]);
  });

  it("AI 사용량(AC-P4): 기록이 없으면 빈 목록이다", () => {
    expect(
      costDaysOf({ byDay: [], monthKey: "2026-12", today: "2026-12-28" }),
    ).toEqual([]);
  });
});
