// AI 읽기 수업 파일(seed/tutor/reading/<단계>/<단원>-<수업 번호>.json)의 규격. 꼴은 엔진과 함께 쓰는 재료의 규격(core/tutor/reading/material) 그대로다.
// 재료의 규격은 모르는 칸을 조용히 버린다. 선택 칸(chunks · revealsKo · askEn …)의 이름을 잘못 적으면 그 글이 없는 채로 수업이 되므로, 파일을 읽을 때에는 버려지는 칸도 오류로 본다.
import { type PackJson, PackSchema } from "@/core/tutor/reading/material";

export type TutorLesson = PackJson;
export type TutorFileIssue = {
  path: readonly PropertyKey[];
  message: string;
};
export type ParsedTutorLesson =
  | { ok: true; lesson: TutorLesson }
  | { ok: false; issues: TutorFileIssue[] };

/** 원래 글에는 있으나 규격을 지난 뒤 사라진 칸. */
function droppedKeys(
  raw: unknown,
  parsed: unknown,
  path: readonly PropertyKey[] = [],
): TutorFileIssue[] {
  if (
    typeof raw !== "object" ||
    raw === null ||
    typeof parsed !== "object" ||
    parsed === null
  )
    return [];
  return Object.entries(raw).flatMap(([key, value]) =>
    key in parsed
      ? droppedKeys(value, (parsed as Record<string, unknown>)[key], [
          ...path,
          key,
        ])
      : [{ path: [...path, key], message: "규격에 없는 칸이다" }],
  );
}

/** 수업 파일의 JSON 을 읽는다. */
export function parseTutorLesson(raw: unknown): ParsedTutorLesson {
  const result = PackSchema.safeParse(raw);
  if (!result.success) return { ok: false, issues: result.error.issues };
  const issues = droppedKeys(raw, result.data);
  return issues.length > 0
    ? { ok: false, issues }
    : { ok: true, lesson: result.data };
}
