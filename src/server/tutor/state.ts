import "server-only";

// 선생님을 부르지 않는 요청 넷: 수업 화면을 열거나 돌아온 때의 상태, 1초마다 읽는 신호, 세 단추(그만 기다리기 · 이어서 하기 · 끝내기), 뜻을 펴 본 기록.
import { eq } from "drizzle-orm";
import { fillNameDeep } from "@/core/ai/mask";
import type {
  LivePeeks,
  SlimView,
  TutorMoveBody,
  TutorOpen,
  TutorPulse,
} from "@/core/tutor/reading/contract";
import {
  type PeekNote,
  Refused,
  type TutorCloseWhy,
  type TutorPhase,
  type TutorState,
} from "@/core/tutor/reading/shape";
import { tutorLessons } from "@/db/schema/learning";
import { aiRestingToday } from "@/server/session/ai-gate";
import {
  closed,
  type Held,
  isRoundLost,
  missing,
  otherVersion,
  recapOf,
  type Shut,
  saveNow,
  settleSession,
  type TutorAt,
  type TutorDeps,
  type TutorRefusal,
  viewOf,
  withTutorLesson,
} from "./lesson";
import {
  closeTutorLesson,
  insertTutorTurn,
  lockTutorLesson,
  type TutorLessonRow,
} from "./lesson-row";
import { readTutorSource, TutorMaterialError } from "./source";

type Moved = { type: "moved"; view: SlimView };

/** 수업을 닫고 끝 종이를 준다. 맺기 전이면 세션은 중단이 되고, 맺은 뒤이면 완료를 지킨다. */
async function closeHere(
  deps: TutorDeps,
  held: Held,
  why: TutorCloseWhy,
): Promise<Moved | TutorRefusal> {
  const { tx, sessionId, at } = held;
  const done = await closeTutorLesson(tx, { sessionId, why, at }, deps.kit);
  await settleSession(held, "aborted");
  return done?.recap ? endOf(held, done) : otherVersion();
}

/** 지금 상태. isEntering 은 수업 화면을 새로 여는 요청이고, 기본 수업을 맺은 뒤라면 그때에만 수업을 닫고 끝 종이를 준다. */
export async function openTutor(
  deps: TutorDeps,
  where: TutorAt,
  { isEntering }: { isEntering: boolean },
): Promise<({ type: "open" } & TutorOpen) | TutorRefusal> {
  const { db, kit, now } = deps;
  const { child } = where;
  const read = await withTutorLesson<
    Moved & Pick<TutorLessonRow, "lessonId" | "promptKey">
  >(
    deps,
    where,
    async (held) => {
      const { row, session } = held;
      const moved: Moved | TutorRefusal =
        isEntering && session.status === "completed"
          ? await closeHere(deps, held, "returned")
          : {
              type: "moved",
              view: viewOf(deps, held, row, { isResumed: row.turnNo > 0 }),
            };
      return moved.type === "refused" ? moved : { ...row, ...moved };
    },
    // 맺지 못한 채 닫힌 수업(다른 수업을 시작함 · 오래됨 · 단계가 바뀜)으로 돌아온 화면은 목록으로 간다
    ({ row, session, ...shut }) =>
      session.status === "completed"
        ? { ...row, ...endOf(shut, row) }
        : closed(),
  );
  if (read.type === "refused") return read;
  try {
    const source = await readTutorSource(db, read, kit);
    return {
      type: "open",
      fixed: fillNameDeep(kit.engine.fixedOf(source), child.callName),
      view: read.view,
      isResting: await aiRestingToday(
        { profileId: child.id, at: now() },
        { db },
      ),
    };
  } catch (error) {
    if (error instanceof TutorMaterialError) return otherVersion();
    throw error;
  }
}
const endOf = (
  shut: Pick<Shut, "child" | "screen">,
  row: Pick<TutorLessonRow, "recap">,
): Moved => ({
  type: "moved",
  view: recapOf(shut, row),
});

/** 돌아와서 기다리는 동안 1초마다 읽는 신호. 상태를 풀지 않고, 아무것도 적지 않는다. */
export async function pulseTutor(
  { db, now }: TutorDeps,
  { child, sessionId }: TutorAt,
): Promise<({ type: "pulse" } & TutorPulse) | TutorRefusal> {
  const [row] = await db
    .select({
      profileId: tutorLessons.profileId,
      phase: tutorLessons.phase,
      roundNo: tutorLessons.roundNo,
      roundStartedAt: tutorLessons.roundStartedAt,
    })
    .from(tutorLessons)
    .where(eq(tutorLessons.sessionId, sessionId));
  if (!row || row.profileId !== child.id) return missing();
  return {
    type: "pulse",
    phase: isRoundLost(row, now()) ? "stalled" : (row.phase as TutorPhase),
    round: row.roundNo,
  };
}

/** 그만 기다리기 · 그냥 이어서 하기 · 끝내기. */
export async function moveTutor(
  deps: TutorDeps,
  where: TutorAt,
  body: TutorMoveBody,
): Promise<Moved | TutorRefusal> {
  const { engine } = deps.kit;
  const { sessionId } = where;
  const { lessonId } = body.kind === "end" ? body.end : body.hold;
  if (lessonId !== sessionId)
    return {
      type: "refused",
      body: { code: "bad", whyKo: "길의 수업과 다른 수업의 요청이다" },
    };
  return withTutorLesson<Moved>(
    deps,
    where,
    async (held) => {
      if (body.kind === "end") return closeHere(deps, held, "ended");
      const { tx, row, source, at } = held;
      const wanted = body.kind === "cancel" ? "teacher" : "stalled";
      if (row.phase !== wanted)
        throw new Refused("behind", `지금은 받을 수 없다(${row.phase})`);
      const state = row.state as TutorState;
      let saved: TutorLessonRow;
      if (body.kind === "cancel") {
        // 부름은 끊지 않는다. 표를 비우므로 뒤에 온 응답은 쓰이지 않고, 값은 끝까지 받아 적는다
        saved = await saveNow(
          held,
          engine.cancel(source, state, body.hold, at.getTime()),
          null,
        );
      } else {
        const { turn, ...next } = engine.skip(source, state, body.hold);
        await insertTutorTurn(tx, row, turn, { at, timing: null });
        saved = await saveNow(held, next, null);
      }
      return { type: "moved", view: viewOf(deps, held, saved) };
    },
    // 끝내기의 답이 닿지 않아 다시 누른 때에도 끝 종이를 준다
    ({ row, ...shut }) => (body.kind === "end" ? endOf(shut, row) : closed()),
  );
}

/** 뜻을 펴 본 기록을 더한다. 상태를 건드리지 않으므로 부르는 동안에도 남는다. 닫힌 수업이면 버린다. */
export async function peekTutor(
  { db, now, kit }: TutorDeps,
  { child, sessionId }: TutorAt,
  { lessonId, peeks }: LivePeeks,
): Promise<{ type: "noted" } | TutorRefusal> {
  if (lessonId !== sessionId)
    return {
      type: "refused",
      body: { code: "bad", whyKo: "길의 수업과 다른 수업의 요청이다" },
    };
  return db.transaction(async (tx) => {
    const locked = await lockTutorLesson(tx, {
      sessionId,
      profileId: child.id,
    });
    if (!locked) return missing();
    const { row } = locked;
    if (row.closedAt !== null) return { type: "noted" };
    const at = now();
    const next = kit.engine.addPeeks(row.peeks as PeekNote[], peeks, {
      turnNo: row.turnNo,
      phase: row.phase as TutorPhase,
      receivedAt: at.getTime(),
    });
    if (next !== null)
      await tx
        .update(tutorLessons)
        .set({ peeks: next, updatedAt: at })
        .where(eq(tutorLessons.sessionId, sessionId));
    return { type: "noted" };
  });
}
