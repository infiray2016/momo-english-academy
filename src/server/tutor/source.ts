import "server-only";

// 수업 하나의 재료(안내문 · 시작 글 · 글과 문항). 같은 재료에서 늘 같은 값이 나오므로 lesson_id 로 인스턴스의 메모리에 보관한다.
// 보관은 빠르기만을 위한 것이고, 없어도 결과가 같다(읽기 수업을 앱으로 spec 물음 2).
import { eq } from "drizzle-orm";
import { engine } from "@/core/tutor/reading/engine";
import type {
  TutorEngine,
  TutorPrompts,
  TutorSource,
} from "@/core/tutor/reading/shape";
import { lessons } from "@/db/schema/content";
import type { DbOrTx } from "@/server/db";
import { readTutorArea } from "./area";
import { tutorPrompts } from "./prompts";

/** 수업을 이끄는 선생님의 이름. 13절 C343: 읽기 수업은 미나 한 사람이 이끈다. */
const TEACHER_NAME_KO = "미나";
/** 인스턴스 하나가 보관하는 재료의 수. 넘으면 가장 오래 쓰지 않은 것부터 버린다. */
const KEEP_MAX = 8;

/** 수업의 규칙과 안내문. 시험은 다른 것을 넘긴다. */
export type TutorKit = { engine: TutorEngine; prompts: TutorPrompts };
export const tutorKit: TutorKit = { engine, prompts: tutorPrompts };

export type TutorLessonContent = Pick<
  typeof lessons.$inferSelect,
  "id" | "level" | "unit" | "revision" | "content"
>;

/** 재료를 만들 수 없다(수업 파일의 꼴이 어긋남 · 단계나 단원의 규격이 없음). DB 의 오류는 이것으로 바꾸지 않는다. */
export class TutorMaterialError extends Error {
  constructor(lessonId: string, cause?: unknown) {
    super(`읽기 수업의 재료를 만들지 못했다(수업 ${lessonId})`, { cause });
    this.name = "TutorMaterialError";
  }
}

const keptOf = new WeakMap<TutorEngine, Map<string, TutorSource>>();
function keep(kit: TutorKit, lessonId: string, source: TutorSource): void {
  const kept = keptOf.get(kit.engine) ?? new Map<string, TutorSource>();
  keptOf.set(kit.engine, kept);
  kept.delete(lessonId);
  kept.set(lessonId, source);
  for (const oldest of kept.keys()) {
    if (kept.size <= KEEP_MAX) break;
    kept.delete(oldest);
  }
}

/** 재료를 새로 만든다. 새 수업은 늘 이것으로 연다. */
export async function buildTutorSource(
  db: DbOrTx,
  lesson: TutorLessonContent,
  kit: TutorKit = tutorKit,
): Promise<TutorSource> {
  const { id, level, unit, revision, content } = lesson;
  const area =
    unit === null ? null : await readTutorArea(db, { level, unit, revision });
  if (area === null) throw new TutorMaterialError(id);
  let source: TutorSource;
  try {
    source = kit.engine.sourceOf({
      content,
      area,
      teacherNameKo: TEACHER_NAME_KO,
      prompts: kit.prompts,
    });
  } catch (error) {
    throw new TutorMaterialError(id, error);
  }
  keep(kit, id, source);
  return source;
}

/** 하던 수업의 재료. 보관한 것이 행의 열쇠와 다르면 새로 만든다(그래도 다르면 부르는 쪽이 판이 다르다고 본다). */
export async function readTutorSource(
  db: DbOrTx,
  { lessonId, promptKey }: { lessonId: string; promptKey: string },
  kit: TutorKit = tutorKit,
): Promise<TutorSource> {
  const kept = keptOf.get(kit.engine)?.get(lessonId);
  if (kept?.promptKey === promptKey) {
    keep(kit, lessonId, kept);
    return kept;
  }
  const [lesson] = await db
    .select()
    .from(lessons)
    .where(eq(lessons.id, lessonId));
  if (!lesson) throw new TutorMaterialError(lessonId);
  return buildTutorSource(db, lesson, kit);
}
