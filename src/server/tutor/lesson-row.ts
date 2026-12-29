import "server-only";

// AI 읽기 수업의 상태 행을 만들고 닫는다(읽기 수업을 앱으로 spec 물음 2 '한 차례가 지나는 길' 0번 · '닫는 일은 함수 하나가 한다').
// 부르는 곳: 수업 시작(만들기 · 다른 수업을 시작해 닫기) · 24시간 닫기 · 부모가 단계를 바꾼 때 · 끝점(끝내기 · 맺은 뒤 돌아옴 · 판이 다름).
// sessions 의 상태(진행 · 완료 · 중단)를 바꾸는 일은 부르는 쪽의 몫이고, 여기에서는 잠그기만 한다.
import { and, eq } from "drizzle-orm";
import { TUTOR_KIND } from "@/core/seed/structure";
import type { SlimView } from "@/core/tutor/reading/contract";
import type {
  PeekNote,
  TutorCloseWhy,
  TutorSource,
  TutorState,
  TutorTurn,
} from "@/core/tutor/reading/shape";
import { sessions, tutorLessons, tutorTurns } from "@/db/schema/learning";
import type { DbOrTx, Tx } from "@/server/db";
import { dbErrorTag, safeDbError } from "@/server/db/safe-error";
import { readTutorRules } from "./settings";
import {
  buildTutorSource,
  readTutorSource,
  type TutorKit,
  type TutorLessonContent,
  TutorMaterialError,
  tutorKit,
} from "./source";

export type TutorLessonRow = typeof tutorLessons.$inferSelect;
export type TutorSessionRow = typeof sessions.$inferSelect;
/** 새 수업을 여는 재료와 설정값. 세션을 넣는 거래보다 먼저 읽는다. */
export type TutorStart = {
  lessonId: string;
  source: TutorSource;
} & Awaited<ReturnType<typeof readTutorRules>>;

/** 새 수업을 열 준비. 재료를 만들 수 없으면 TutorMaterialError 를 던진다. 세션 거래의 잠금을 쥐기 전에 부른다. */
export async function prepareTutorLesson(
  db: DbOrTx,
  { profileId, lesson }: { profileId: string; lesson: TutorLessonContent },
  kit: TutorKit = tutorKit,
): Promise<TutorStart> {
  const read = await readTutorRules({ profileId, db });
  const source = await buildTutorSource(db, lesson, kit);
  return { lessonId: lesson.id, source, ...read };
}

/** 세션과 같은 거래에서 상태 행을 넣는다. 준비된 첫 말과 첫 종이가 놓인 아이의 차례다. AI 를 부르지 않는다. */
export async function insertTutorLesson(
  tx: Tx,
  {
    sessionId,
    profileId,
    start: { lessonId, source, rules, speed },
    at,
  }: { sessionId: string; profileId: string; start: TutorStart; at: Date },
  { engine }: TutorKit = tutorKit,
): Promise<void> {
  const now = engine.open(source, { lessonId: sessionId, rules });
  await tx.insert(tutorLessons).values({
    sessionId,
    profileId,
    lessonId,
    ...now,
    checkBase: rules.parent.checkBase,
    allowMore: rules.parent.allowMore,
    speed,
    promptKey: source.promptKey,
    engineVersion: engine.version,
    updatedAt: at,
  });
}

/** 세션 행과 상태 행을 이 차례로 잠근다. AI 읽기 수업이 아니거나 없으면 null. */
export async function lockTutorLesson(
  tx: Tx,
  { sessionId, profileId }: { sessionId: string; profileId?: string },
): Promise<{ session: TutorSessionRow; row: TutorLessonRow } | null> {
  const [session] = await tx
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.id, sessionId),
        eq(sessions.kind, TUTOR_KIND),
        ...(profileId === undefined ? [] : [eq(sessions.profileId, profileId)]),
      ),
    )
    .for("update");
  if (!session) return null;
  const [row] = await tx
    .select()
    .from(tutorLessons)
    .where(eq(tutorLessons.sessionId, sessionId))
    .for("update");
  return row ? { session, row } : null;
}

export type TutorTiming = { firstMs: number | null; totalMs: number };
/** 차례 하나를 적는다. 시도 id 는 그 차례에서 마지막으로 받은 누름의 것이다. */
export async function insertTutorTurn(
  tx: Tx,
  row: TutorLessonRow,
  turn: TutorTurn,
  { at, timing }: { at: Date; timing: TutorTiming | null },
): Promise<void> {
  const { sessionId, profileId, lastAttemptId } = row;
  await tx.insert(tutorTurns).values({
    ...turn,
    sessionId,
    profileId,
    clientAttemptId: lastAttemptId ?? `${sessionId}:${turn.turnNo}`,
    timing,
    createdAt: at,
  });
}

/** 하던 수업을 지금의 규칙과 재료로 이을 수 있는가. */
export const isSameVersion = (
  row: Pick<TutorLessonRow, "promptKey" | "engineVersion">,
  source: TutorSource,
  { engine }: TutorKit,
): boolean =>
  row.promptKey === source.promptKey && row.engineVersion === engine.version;

type Closing = { turn: TutorTurn | null; recap: SlimView | null };
/**
 * 닫을 때 남길 것. 판이 다르거나 끝 종이를 만들 수 없으면 recap 을 비우고 남은 답만 적는다.
 * 여기에서 던지면 세션이 진행 중으로 남아 아이가 다른 수업을 열 수 없으므로, DB 의 오류만 던진다.
 */
async function closingOf(
  tx: Tx,
  row: TutorLessonRow,
  why: TutorCloseWhy,
  kit: TutorKit,
): Promise<Closing> {
  const state = row.state as TutorState;
  try {
    const source = await readTutorSource(tx, row, kit);
    if (isSameVersion(row, source, kit))
      return closedBy(() =>
        kit.engine.close(
          source,
          { state, peeks: row.peeks as PeekNote[] },
          why,
        ),
      );
  } catch (error) {
    if (
      !(error instanceof TutorMaterialError) &&
      !(error instanceof ClosingError)
    )
      throw error;
    console.error(
      `읽기 수업의 끝 종이를 만들지 못했다(${dbErrorTag(error.cause ?? error)})`,
    );
  }
  return { turn: kit.engine.leftoverOf(state), recap: null };
}
/** 끝 종이를 만드는 순수 계산이 던진 것. DB 의 오류와 가른다. */
class ClosingError extends Error {}
function closedBy<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    throw new ClosingError("close", { cause: error });
  }
}

/**
 * 수업을 닫는다. 응답을 받지 못한 답이 있으면 차례 한 행을 넣고, 끝 종이를 적고, 상태와 부름의 표를 비운다.
 * AI 읽기 수업이 아니거나 이미 닫힌 수업이면 아무것도 하지 않고 null 을 돌려준다. recap 이 null 이면 판이 달라 끝 종이가 없는 것이다.
 */
export async function closeTutorLesson(
  tx: Tx,
  { sessionId, why, at }: { sessionId: string; why: TutorCloseWhy; at: Date },
  kit: TutorKit = tutorKit,
): Promise<{ recap: SlimView | null } | null> {
  const locked = await lockTutorLesson(tx, { sessionId });
  if (!locked || locked.row.closedAt !== null) return null;
  const { row } = locked;
  const { turn, recap } = await closingOf(tx, row, why, kit);
  try {
    if (turn) await insertTutorTurn(tx, row, turn, { at, timing: null });
    await tx
      .update(tutorLessons)
      .set({
        phase: "closed",
        turnNo: turn?.turnNo ?? row.turnNo,
        roundNo: 0,
        roundToken: null,
        roundStartedAt: null,
        state: null,
        recap,
        closedAt: at,
        updatedAt: at,
      })
      .where(eq(tutorLessons.sessionId, sessionId));
  } catch (error) {
    // 이 질의에는 아이의 답이 실려 있다. 끝점 밖(목록 읽기 · 수업 시작 · 단계 바꾸기)에서는 던진 오류가 그대로 로그에 찍힌다
    console.error(`읽기 수업 닫기 실패(${dbErrorTag(error)})`);
    throw safeDbError(error);
  }
  return { recap };
}
