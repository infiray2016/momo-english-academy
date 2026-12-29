// 그 단계가 된 까닭 · 단계 이력 · 아이 홈 안내의 판정(부모 화면 1차 묶음 라 — 정본 03 '영역별 단계 바꾸기' 행 · 3.2 끝 문단, AC-12b · AC-12f).
// progress_events 를 읽는 순수 함수다. DB · 시계를 가져오지 않는다.
import { z } from "zod";
import {
  ALPHABET_UNIT,
  AREAS,
  type Area,
  isAlphabetUnit,
} from "@/core/seed/structure";

/** 부모가 부모 화면에서 단계를 바꾼 사건의 까닭 값(progress_events target.source). 첫 실행 · 배치 · 프리뷰 단원 옮기기와 가른다. */
export const LEVEL_CHANGE_SOURCE = "parent_change";
/** 부모가 단계를 바꾸면 시작하는 단원(정본 03 '그 단계 단원 1에서 다시 시작'). */
const LEVEL_CHANGE_UNIT = 1;

/**
 * 단계를 다시 정한 영역이 시작하는 단원. 단원 1이되, 알파벳 · 소리 단원을 마치지 않은 아이(alphabetOpen)의 읽기 · 쓰기 1단계는 그 단원이다(정본 02-1).
 */
export const changeUnitOf = (
  area: Area,
  level: number,
  alphabetOpen: boolean,
): number =>
  alphabetOpen && isAlphabetUnit(area, level, ALPHABET_UNIT.unit)
    ? ALPHABET_UNIT.unit
    : LEVEL_CHANGE_UNIT;

/** 단계가 된 까닭 다섯(정본 03). */
export type LevelReason =
  | "placement"
  | "level_test"
  | "parent"
  | "not_passed"
  | "first_run";

export type LevelPlace = { level: number; unit: number };
export type LevelEvent = {
  id: string;
  /** progress_events.kind. */
  kind: string;
  area: Area;
  source: string | null;
  /** 배치 전이었으면 null. */
  from: LevelPlace | null;
  to: LevelPlace;
  at: Date;
};

const PlaceSchema = z.object({ level: z.number(), unit: z.number() });
const TargetSchema = z.object({
  area: z.enum(AREAS),
  source: z.string().optional(),
});

/** 사건 행 → 영역의 자리가 정해진 사건. 자리를 바꾸지 않는 사건(다시 계산 등)은 undefined. */
export function levelEventOf(row: {
  id: string;
  kind: string;
  target: unknown;
  oldValue: unknown;
  newValue: unknown;
  occurredAt: Date;
}): LevelEvent | undefined {
  const target = TargetSchema.safeParse(row.target);
  const to = PlaceSchema.safeParse(row.newValue);
  if (!target.success || !to.success) return undefined;
  const from = PlaceSchema.safeParse(row.oldValue);
  return {
    id: row.id,
    kind: row.kind,
    area: target.data.area,
    source: target.data.source ?? null,
    from: from.success ? from.data : null,
    to: to.data,
    at: row.occurredAt,
  };
}

/** 이른 것부터. */
const byTime = (a: LevelEvent, b: LevelEvent) =>
  a.at.getTime() - b.at.getTime();

/**
 * 사건의 까닭. 회화의 시작이 말하기 단계를 따라 정해진 때(speaking_start)는 까닭 다섯에 없으므로, 같은 때에 정해진 말하기의 까닭을 쓴다.
 * 아는 값이 아니면 null 이고 화면은 까닭을 비운다.
 */
export function reasonOf(
  event: LevelEvent,
  events: readonly LevelEvent[],
): LevelReason | null {
  if (event.kind === "promoted_without_pass") return "not_passed";
  switch (event.source) {
    case "placement":
      return "placement";
    case "first_run":
    case "first_run_alphabet":
      return "first_run";
    case "speaking_start": {
      const speaking = events.find(
        (e) => e.area === "speaking" && e.at.getTime() === event.at.getTime(),
      );
      return speaking ? reasonOf(speaking, events) : null;
    }
  }
  if (event.kind === "parent_adjustment") return "parent";
  // 앱이 단계를 올리는 일은 단계 평가 통과뿐이다(3.2)
  if (event.kind === "auto_judgement" && changesLevel(event))
    return "level_test";
  return null;
}

const changesLevel = (e: LevelEvent) => e.from?.level !== e.to.level;

/** 지금 단계가 된 사건: 그 단계로 바뀐 가장 늦은 것(같은 단계 안에서 단원만 옮긴 것은 아니다). */
export function levelSinceOf(
  events: readonly LevelEvent[],
  area: Area,
  level: number,
): LevelEvent | undefined {
  return events
    .filter((e) => e.area === area && e.to.level === level && changesLevel(e))
    .sort(byTime)
    .at(-1);
}

/** 단계 이력: 단계가 바뀐 것과 부모가 정한 것을 새것부터. 단계 안에서 단원을 통과한 것은 들지 않는다. */
export function levelHistoryOf(events: readonly LevelEvent[]): LevelEvent[] {
  return events
    .filter((e) => changesLevel(e) || e.kind === "parent_adjustment")
    .sort((a, b) => byTime(b, a));
}

export type LevelNotice = { area: Area; to: "up" | "down"; level: number };

/**
 * 아이가 아직 보지 않은 단계 변경 안내 하나(가장 먼저 바뀐 영역). 영역마다 마지막으로 본 뒤의 변경을 묶어 처음 단계와 지금 단계를 견준다.
 * 올렸다가 되돌린 것처럼 단계가 그대로면 안내하지 않는다.
 */
export function levelNoticeOf(
  events: readonly LevelEvent[],
  seenAt: Partial<Record<Area, Date>>,
): LevelNotice | null {
  const unseen = events
    .filter(
      (e) =>
        e.source === LEVEL_CHANGE_SOURCE &&
        e.at.getTime() >
          (seenAt[e.area]?.getTime() ?? Number.NEGATIVE_INFINITY),
    )
    .sort(byTime);
  for (const area of new Set(unseen.map((e) => e.area))) {
    const mine = unseen.filter((e) => e.area === area);
    const from = mine.at(0)?.from?.level;
    const level = mine.at(-1)?.to.level;
    if (from === undefined || level === undefined || from === level) continue;
    return { area, to: level > from ? "up" : "down", level };
  }
  return null;
}
