import "server-only";

// 끝점이 수업 하나를 잠그고 읽는 길(읽기 수업을 앱으로 spec 물음 2). 재료와 설정값은 거래 앞에서 읽고, 거래 안에서는 상태를 읽어 적기만 한다.
// 판이 다른 수업을 닫는 일과, 부르던 서버가 멈춘 차례를 '응답을 받지 못함'으로 바꾸는 일은 모든 끝점이 여기에서 함께 지난다.
import { and, eq } from "drizzle-orm";
import { fillNameDeep } from "@/core/ai/mask";
import { learningDayOf } from "@/core/learning-day";
import { TUTOR_KIND } from "@/core/seed/structure";
import { lessonVoiceOf } from "@/core/tts/choice";
import type {
  LiveView,
  SlimView,
  TutorRefused,
} from "@/core/tutor/reading/contract";
import {
  Refused,
  type SlimOf,
  type TutorNow,
  type TutorSource,
  type TutorState,
} from "@/core/tutor/reading/shape";
import { sessions, tutorLessons } from "@/db/schema/learning";
import type { AccessFamily } from "@/server/access/family";
import type { Db, Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import type { TutorCallDeps } from "./call";
import type { TutorChild } from "./child";
import {
  closeTutorLesson,
  isSameVersion,
  lockTutorLesson,
  type TutorLessonRow,
  type TutorSessionRow,
} from "./lesson-row";
import { readTutorDay, readTutorScreen, type TutorDay } from "./settings";
import { readTutorSource, type TutorKit, TutorMaterialError } from "./source";

/** 끝점의 함수 한도(maxDuration)와 여유. 표만 남은 부름이 이보다 오래되면 부르던 서버가 멈춘 것이다. */
export const ROUND_LOST_MS = 160_000;

export type TutorDeps = TutorCallDeps & {
  kit: TutorKit;
  slimOf: SlimOf;
  /** 끝점의 requireAccess() 가 돌려준 가족. 있으면 다시 읽지 않는다. */
  family?: AccessFamily;
};
/** 한 요청이 가리키는 수업. */
export type TutorAt = { child: TutorChild; sessionId: string };
export type TutorRefusal = { type: "refused"; body: TutorRefused };

const refusal = (
  code: TutorRefused["code"],
  whyKo: string,
  view?: SlimView,
): TutorRefusal => ({
  type: "refused",
  body: { code, whyKo, ...(view === undefined ? {} : { view }) },
});
export const missing = () => refusal("missing", "없는 수업이다");
export const closed = () => refusal("closed", "닫힌 수업이다");
export const otherVersion = () =>
  refusal("version", "이 수업은 이어서 할 수 없어요. 다시 시작해요");

/** 거래와 잠금 밖에서 읽은 것. source 가 null 이면 재료를 만들 수 없는 것이고, 판이 다른 것과 같게 다룬다. */
type Around = {
  source: TutorSource | null;
  screen: Awaited<ReturnType<typeof readTutorScreen>>;
  day: TutorDay;
};
/** 잠근 수업. */
export type Held = TutorAt &
  Around & {
    tx: Tx;
    session: TutorSessionRow;
    row: TutorLessonRow;
    source: TutorSource;
    at: Date;
  };

/** 닫힌 수업. 끝 종이는 소리 설정을 읽지 못해도 소리 없이 열리므로 screen 이 null 일 수 있다. */
export type Shut = Pick<Held, "child" | "tx" | "row" | "session"> & {
  screen: Held["screen"] | null;
};

/** 닫힌 수업의 화면 설정. 읽지 못하면 던지지 않는다. */
async function screenOrNull(
  ...args: Parameters<typeof readTutorScreen>
): Promise<Shut["screen"]> {
  try {
    return await readTutorScreen(...args);
  } catch (error) {
    console.error(
      `읽기 수업의 끝 종이를 소리 없이 연다. 소리 설정을 읽지 못했다(${dbErrorTag(error)})`,
    );
    return null;
  }
}

async function sourceOrNull(
  db: Db,
  row: Pick<TutorLessonRow, "lessonId" | "promptKey">,
  kit: TutorKit,
): Promise<TutorSource | null> {
  try {
    return await readTutorSource(db, row, kit);
  } catch (error) {
    if (error instanceof TutorMaterialError) return null;
    throw error;
  }
}

/** 이 아이의 수업을 잠그지 않고 읽는다. 다른 아이의 것이면 없는 것과 같다. */
export async function readTutorRow(
  db: Db,
  { child, sessionId }: TutorAt,
): Promise<{ row: TutorLessonRow; session: TutorSessionRow } | null> {
  const [found] = await db
    .select({ row: tutorLessons, session: sessions })
    .from(tutorLessons)
    .innerJoin(sessions, eq(sessions.id, tutorLessons.sessionId))
    .where(
      and(
        eq(tutorLessons.sessionId, sessionId),
        eq(sessions.profileId, child.id),
        eq(sessions.kind, TUTOR_KIND),
      ),
    );
  return found ?? null;
}

/** 새 상태를 적는다. 적은 뒤의 행을 돌려준다. */
export async function saveNow(
  held: Held,
  { state, phase, turnNo, roundNo }: TutorNow,
  round: { token: string; attemptId: string } | null,
): Promise<TutorLessonRow> {
  const next = {
    state,
    phase,
    turnNo,
    roundNo,
    roundToken: round?.token ?? null,
    roundStartedAt: round ? held.at : null,
    ...(round ? { lastAttemptId: round.attemptId } : {}),
    updatedAt: held.at,
  };
  await held.tx
    .update(tutorLessons)
    .set(next)
    .where(eq(tutorLessons.sessionId, held.sessionId));
  return { ...held.row, ...next };
}

/** 세션을 닫는다. 이미 완료했거나 중단된 것은 그대로 둔다. */
export async function settleSession(
  { tx, session, day, at }: Pick<Held, "tx" | "session" | "day" | "at">,
  status: "completed" | "aborted",
): Promise<void> {
  if (session.status !== "in_progress") return;
  await tx
    .update(sessions)
    .set({
      status,
      learningDay: learningDayOf(at, day.timezone, day.dayStartHour),
      ...(status === "completed" ? { completedAt: at } : {}),
    })
    .where(eq(sessions.id, session.id));
}

/** 부르던 서버가 멈춰, 표만 남은 부름인가. */
export const isRoundLost = (
  { phase, roundStartedAt }: Pick<TutorLessonRow, "phase" | "roundStartedAt">,
  at: Date,
): boolean =>
  phase === "teacher" &&
  roundStartedAt !== null &&
  at.getTime() - roundStartedAt.getTime() > ROUND_LOST_MS;

/** 화면에 줄 자료. 고정 자료를 빼고, 호칭을 채운다. */
export function viewOf(
  { kit, slimOf }: TutorDeps,
  {
    source,
    screen,
    child,
    at,
  }: Pick<Held, "source" | "screen" | "child" | "at">,
  row: Pick<TutorLessonRow, "state">,
  { isResumed = false }: { isResumed?: boolean } = {},
): SlimView {
  const view: LiveView = kit.engine.view(source, row.state as TutorState, {
    now: at.getTime(),
    slowAfterMs: screen.slowAfterMs,
    isResumed,
    voice: screen.voice,
  });
  return fillNameDeep(slimOf(view, kit.engine.fixedOf(source)), child.callName);
}
/**
 * 닫힌 수업의 끝 종이. 닫을 때 적은 자료에는 소리 칸이 없다. 소리를 낼 수 있는지는 그 수업이 아니라 지금 서버의 일이므로, 줄 때마다 지금 값을 싣는다.
 */
export const recapOf = (
  { child, screen }: Pick<Shut, "child" | "screen">,
  { recap }: Pick<TutorLessonRow, "recap">,
): SlimView => ({
  ...fillNameDeep(recap as SlimView, child.callName),
  voice: screen?.voice,
});

/**
 * 수업을 잠그고 run 을 돌린다. run 이 Refused 를 던지면 그 요청은 아무것도 적지 않은 채 거절로 바뀐다. 그래서 run 은 적기 전에만 던진다.
 * 닫힌 수업이면 run 대신 onClosed 를 부른다. 끝 종이를 만들 수 없던 수업(판이 다름)은 onClosed 에 가지 않고 늘 같은 답을 받는다.
 */
export async function withTutorLesson<T>(
  deps: TutorDeps,
  where: TutorAt,
  run: (held: Held) => Promise<T | TutorRefusal>,
  onClosed: (shut: Shut) => Promise<T | TutorRefusal> | T | TutorRefusal,
): Promise<T | TutorRefusal> {
  const { db, now, kit } = deps;
  const found = await readTutorRow(db, where);
  if (!found) return missing();
  const profileId = where.child.id;
  const { level } = found.session;
  if (level === null) return missing();
  // 닫힌 수업은 다시 열리지 않으므로, 아래에서 source 와 screen 이 null 인 채 이어지는 일은 없다
  const isShut = found.row.closedAt !== null;
  const source = isShut ? null : await sourceOrNull(db, found.row, kit);
  const screen = await (isShut ? screenOrNull : readTutorScreen)(
    level,
    { profileId, db },
    lessonVoiceOf(found.session.voice),
  );
  const day = await readTutorDay({ profileId, db });

  return db.transaction(async (tx) => {
    const locked = await lockTutorLesson(tx, {
      sessionId: where.sessionId,
      profileId,
    });
    if (!locked) return missing();
    const { session } = locked;
    let { row } = locked;
    if (row.closedAt !== null)
      return row.recap === null
        ? otherVersion()
        : onClosed({ tx, row, session, child: where.child, screen });
    const at = now();
    if (
      source === null ||
      screen === null ||
      !isSameVersion(row, source, kit)
    ) {
      await closeTutorLesson(
        tx,
        { sessionId: where.sessionId, why: "ended", at },
        kit,
      );
      await settleSession({ tx, session, day, at }, "aborted");
      return otherVersion();
    }
    const held: Held = { ...where, source, screen, day, tx, session, row, at };
    if (isRoundLost(row, at)) {
      row = await saveNow(
        held,
        kit.engine.stall(
          source,
          row.state as TutorState,
          "restarted",
          at.getTime(),
        ),
        null,
      );
      held.row = row;
    }
    try {
      return await run(held);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      const { code, whyKo } = error;
      return refusal(
        code,
        whyKo,
        code === "behind" ? viewOf(deps, held, row) : undefined,
      );
    }
  });
}
