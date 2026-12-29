// 단원 통과 조건 가운데 지금 셀 수 있는 둘(부모 화면 1차 묶음 라 — 정본 3.2 · spec 설계 2-3): 정규 수업 수(회화는 끝낸 대화)와 학습일.
// 단어 숙달과 최근 성적은 단원 통과 판정(P12)이 생긴 뒤에 더한다. DB · 시계를 가져오지 않는다.
import { lessonsShort, type SessionKind } from "@/core/lesson-list/state";
import type { Area } from "@/core/seed/structure";

export type Condition = {
  id: "lessons" | "talks" | "days";
  now: number;
  min: number;
  met: boolean;
  /** 단원에 있는 수업이 최소 수업 수보다 적을 때 그 수. 지금은 채울 수 없는 조건이다. */
  onlyLessons?: number;
};

/** 이 단원에서 끝낸 수업 수 · 최소 수업 수 · 지금 있는 수업 수. */
export type UnitLessons = {
  done: number;
  min: number;
  available: number;
  /** 그 단계에 고정 수업이 하나도 없고 AI 읽기 수업만 있다. */
  tutorOnly?: true;
};

const row = (
  id: Condition["id"],
  { done, min }: { done: number; min: number },
): Condition => ({ id, now: done, min, met: done >= min });

/** 이 단원에서 끝낸 수업 수의 조건(회화는 끝낸 대화). 최소 수업 수는 그보다 빨리 통과할 수 없다는 수다(3.2).
 * AI 읽기 수업만 있는 단계에서는 셀 정규 수업이 없으므로 null 이고, 줄을 보이지 않는다. */
export const lessonCondition = (
  area: Area,
  lessons: UnitLessons,
): Condition | null =>
  lessons.tutorOnly
    ? null
    : {
        ...row(area === "talk" ? "talks" : "lessons", lessons),
        ...(lessonsShort(lessons) ? { onlyLessons: lessons.available } : {}),
      };

export function conditionsOf({
  area,
  lessons,
  days,
}: {
  area: Area;
  lessons: UnitLessons;
  days: { done: number; min: number };
}): Condition[] {
  const lesson = lessonCondition(area, lessons);
  // 셀 정규 수업이 없으면 학습일도 오르지 않는다(AI 읽기 수업은 단원 통과에 세지 않음)
  return lesson ? [lesson, row("days", days)] : [];
}

/** 단원 학습일로 세는 세션(12절 unit.min_days). 수업 목록의 잠긴 다음 단원(core/lesson-list unitGateOf)과 같은 목록이고, 단위 시험이 둘을 견준다. */
const DAY_KINDS: ReadonlySet<SessionKind> = new Set([
  "regular",
  "remedial",
  "practice",
  "retry",
]);

/** 이 회차에서 끝낸 서로 다른 학습일 수. 넘기는 세션은 그 단원에서 끝낸 것이다. */
export function unitDaysOf(
  sessions: readonly {
    kind: SessionKind;
    completedAt: Date | null;
    learningDay: string | null;
  }[],
  roundStartedAt: Date,
): number {
  return new Set(
    sessions
      .filter(
        (s) =>
          DAY_KINDS.has(s.kind) &&
          s.completedAt !== null &&
          s.completedAt >= roundStartedAt,
      )
      .flatMap((s) => s.learningDay ?? []),
  ).size;
}
