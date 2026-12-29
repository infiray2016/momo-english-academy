// 열린 단계(운영 열기 spec 설계 3 · AC-O3): 영역마다 지금 목록에 보이는 수업이 하나라도 있는 단계. 세는 일은 server/seed/open-levels 가 하고,
// 여기서는 정해진 시작 단계를 열린 단계에 맞춘다. DB · 시계를 가져오지 않는다.
import { type Area, LEVEL_MIN } from "@/core/seed/structure";

/** 영역마다 열린 단계(낮은 것부터). */
export type OpenLevels = Readonly<Record<Area, readonly number[]>>;

/** 그 단계나 바로 아래의 열린 단계. 아래에 없으면 그 단계 그대로다. 쉬운 수업이 없다고 어려운 단계로 올리지 않는다. */
export function openAtOrBelow(level: number, open: readonly number[]): number {
  return open.findLast((l) => l <= level) ?? level;
}

/**
 * 배치 평가의 시작 단계를 열린 단계에 맞춘다. 비어 있으면 아이가 넘은 가장 높은 단계 안에서 바로 위의 열린 단계, 없으면 바로 아래의 열린 단계다.
 * 아이가 넘지 못한 단계로 올리지 않는다.
 */
export function placementStartOf({
  start,
  highest,
  open,
}: {
  start: number;
  /** 넘은 가장 높은 단계(1단계도 못 넘었으면 null). */
  highest: number | null;
  open: readonly number[];
}): number {
  const limit = highest ?? LEVEL_MIN;
  return (
    open.find((l) => l >= start && l <= Math.max(start, limit)) ??
    openAtOrBelow(start, open)
  );
}

/** 준비 범위의 끝: 가장 높은 열린 단계. 열린 단계가 없으면 undefined 다. */
export function highestOpenLevel(open: readonly number[]): number | undefined {
  return open.at(-1);
}
