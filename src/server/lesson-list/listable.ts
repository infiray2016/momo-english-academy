import "server-only";
// 수업 목록에 보이는 수업을 고르는 규칙. 목록 · 부모 화면의 수업 수 · 열린 단계(server/seed/open-levels)가 함께 써서 '열렸다고 한 단계에 보이는
// 수업이 있다'. server/profile 이 열린 단계를 읽으므로 이 파일은 server/profile 을 가져오지 않는다(순환).
import { z } from "zod";
import { talkCardKindOf } from "@/core/seed/schema/talk";
import type { Area } from "@/core/seed/structure";
import type { DbOrTx } from "@/server/db";
import type { LessonRow } from "@/server/seed/read";
import { getSettings, SettingMissingError } from "@/server/settings";

const TUTOR_MODE_KEY = "lesson.tutor_mode";

/**
 * 목록 칸 후보가 되는 수업 행(순수 — 회화 plan 정한 것 2): 회화는 새 꼴 카드(C189) 수업만이다. 옛 꼴 카드(개발 DB 의 앞 개정 — 1단계 회화)는
 * 둘째 프리뷰의 talk-1 둘째 판까지 열지 않는다(위험 14). 다른 영역은 그대로.
 */
export function listableLessonsOf<R extends Pick<LessonRow, "content">>(
  area: Area,
  rows: readonly R[],
): R[] {
  if (area !== "talk") return [...rows];
  return rows.filter(
    (row) =>
      talkCardKindOf((row.content as { card?: unknown } | null)?.card) ===
      "new",
  );
}

/** 단원을 열면 바로 보이는 수업의 수(순수). 보강은 발급된 때에만 보이므로 세지 않고, 주제 변형은 같은 칸(종류 · 번호) 하나로 센다. */
export function shownLessonCount(
  area: Area,
  rows: readonly Pick<LessonRow, "content" | "kind" | "lessonNo">[],
): number {
  return new Set(
    listableLessonsOf(area, rows)
      .filter((row) => row.kind !== "remedial")
      .map((row) => `${row.kind}:${row.lessonNo}`),
  ).size;
}

/** AI 읽기 수업을 목록에 보이고 여는가. 설정이 아직 없는 DB 에서는 꺼진 것으로 본다(고정 수업의 목록이 이 설정 때문에 멈추지 않게). */
export async function isTutorOn(
  db: DbOrTx,
  profileId?: string,
): Promise<boolean> {
  try {
    const { [TUTOR_MODE_KEY]: mode } = await getSettings(
      { [TUTOR_MODE_KEY]: z.enum(["on", "off"]) },
      { db, profileId },
    );
    return mode === "on";
  } catch (error) {
    if (error instanceof SettingMissingError) return false;
    throw error;
  }
}
