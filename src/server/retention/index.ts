import "server-only";
// 보관 기간이 지난 원문 지우기(정본 5.1 · AC-N4, Cron 이 하루 한 번 부른다). 되돌릴 수 없으므로 설정이 없거나 이상하면 아무것도 지우지 않는다.
// 행은 지우지 않고 글 칸만 비운다(지난 대화 요약만 행째 지운다). 점수 · 진도 · 별 · 비용은 읽지도 고치지도 않는다.
// 읽기 · 쓰기 · 말하기는 시도마다, 회화와 AI 읽기 수업은 수업마다 본다. 수업은 그 안의 모든 기록이 기간을 넘긴 뒤에 한꺼번에 비운다.
// 지울 것이 남았는지로 고르므로 여러 번 돌려도 같고, 도중에 멈추면 다음 날 이어서 한다. 로그에는 수만 남긴다.
import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  ne,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  TALK_CLOSING_ACTIVITY_NO,
  talkClosingAttemptId,
} from "@/core/conversation/attempt";
import { learningDayOf } from "@/core/learning-day";
import {
  KEPT_ATTEMPT_KINDS,
  RetentionMonthsSchema,
  retentionCutoff,
} from "@/core/retention";
import { TUTOR_KIND } from "@/core/seed/structure";
import {
  attempts,
  sessions,
  talkKoHelps,
  talkSummaries,
  talkTurns,
  tutorLessons,
  tutorTurns,
} from "@/db/schema/learning";
import { appClock, type Clock } from "@/server/clock";
import {
  closeWithoutClosing,
  closingStateOf,
} from "@/server/conversation/closing";
import { onTalkSessionEnded } from "@/server/conversation/state";
import { type Db, type DbOrTx, getDb, type Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { eraseTalkTexts } from "@/server/parent/talk-log";
import { getSetting, SettingMissingError } from "@/server/settings";
import { settleSession } from "@/server/tutor/lesson";
import { closeTutorLesson, lockTutorLesson } from "@/server/tutor/lesson-row";
import { readTutorDay } from "@/server/tutor/settings";

const MONTHS_KEY = "data.text_retention_months";
/** 질의 하나가 비우는 시도 수와 한 번에 고르는 수업 수(기술 값). 수업은 하나마다 거래 하나다. */
const ATTEMPTS_PER_BATCH = 500;
const SESSIONS_PER_PAGE = 50;
/** 이만큼 지나면 새 묶음을 시작하지 않는다(함수 한도 300초 안, 기술 값). 남은 것은 다음 날 한다. */
const BUDGET_MS = 240_000;
/** 끝맺음을 부르는 중이면 다음 날로 미룬다. 잡은 지 이만큼 지났으면 멈춘 부름이다. */
const CLOSING_CLAIM_MS = 24 * 60 * 60 * 1000;

export type RetentionDeps = { db?: Db; clock?: Clock };
export type RetentionOutcome =
  | { ok: false; why: "clock_shifted" | "setting" }
  | {
      /** 실패한 묶음이나 수업이 없다. */
      ok: boolean;
      /** 글을 비운 시도 · 회화 · AI 읽기 수업의 수. */
      attempts: number;
      talks: number;
      readings: number;
      failures: number;
      /** 시간이 다 되어 남은 것이 있을 수 있다. */
      isCut: boolean;
    };
type Run = { db: Db; clock: Clock; cutoff: Date; isOver: () => boolean };

export async function eraseOldTexts({
  db = getDb(),
  clock = appClock,
}: RetentionDeps = {}): Promise<RetentionOutcome> {
  // 날짜를 당겨 보는 배포(CLOCK_SHIFT_DAYS)도 같은 DB 를 쓴다. 당긴 날로 세면 아직 남겨야 할 글이 지워진다
  if (clock.shiftDays > 0) {
    console.error("원문 지우기를 하지 않았다(시계를 당긴 배포)");
    return { ok: false, why: "clock_shifted" };
  }
  let months: number;
  try {
    months = await getSetting(MONTHS_KEY, RetentionMonthsSchema, { db });
  } catch (error) {
    const why =
      error instanceof SettingMissingError ? "없음" : dbErrorTag(error);
    console.error(`원문 지우기를 하지 않았다(설정 ${MONTHS_KEY}: ${why})`);
    return { ok: false, why: "setting" };
  }
  const startedAt = clock.now();
  const run: Run = {
    db,
    clock,
    cutoff: retentionCutoff(startedAt, months),
    isOver: () => clock.now().getTime() - startedAt.getTime() > BUDGET_MS,
  };
  const tried = await eraseAttempts(run);
  const talks = await eraseSessions(run, dueTalk(run.cutoff), eraseTalk);
  const readings = await eraseSessions(
    run,
    dueReading(run.cutoff),
    eraseReading,
  );
  const failures = tried.failures + talks.failures + readings.failures;
  const isCut = run.isOver();
  console.info(
    `원문 지우기: 시도 ${tried.erased} · 회화 ${talks.erased} · AI 읽기 수업 ${readings.erased} · 실패 ${failures}${isCut ? " · 시간이 다 됨" : ""}`,
  );
  return {
    ok: failures === 0,
    attempts: tried.erased,
    talks: talks.erased,
    readings: readings.erased,
    failures,
    isCut,
  };
}

type Tally = { erased: number; failures: number };

// ── 읽기 · 쓰기 · 말하기 · 평가의 시도 ──

/** 넘겨 보기만 한 시도인가(P10 의 꼬리표 없는 미리보기도 든다). 입력이 비었거나 꼴을 모르면 거짓이다. */
const isKept = sql`coalesce(${attempts.input}->>'kind' in (${sql.join(
  KEPT_ATTEMPT_KINDS.map((kind) => sql`${kind}`),
  sql`, `,
)}) or (${attempts.input}->>'kind' is null and jsonb_typeof(${attempts.input}->'shownWords') = 'array'), false)`;
const hasAttemptText = sql`(${attempts.aiFeedback} is not null or (${attempts.input} is not null and not ${isKept}))`;

async function eraseAttempts({ db, cutoff, isOver }: Run): Promise<Tally> {
  const tally = { erased: 0, failures: 0 };
  const isDue = and(lt(attempts.attemptedAt, cutoff), hasAttemptText);
  let after: string | undefined;
  try {
    while (!isOver()) {
      const page = await db
        .select({ id: attempts.id })
        .from(attempts)
        .innerJoin(sessions, eq(sessions.id, attempts.sessionId))
        .where(
          and(
            ne(sessions.area, "talk"),
            isDue,
            after === undefined ? undefined : gt(attempts.id, after),
          ),
        )
        .orderBy(asc(attempts.id))
        .limit(ATTEMPTS_PER_BATCH);
      after = page.at(-1)?.id;
      if (after === undefined) break;
      const erased = await db
        .update(attempts)
        .set({
          input: sql`case when ${isKept} then ${attempts.input} end`,
          aiFeedback: null,
          // 글이 없어진 초고는 첨삭을 더 기다리지 않는다
          status: sql`case when ${attempts.status} = 'awaiting_feedback' then 'feedback_failed'::attempt_status else ${attempts.status} end`,
        })
        .where(
          and(
            inArray(
              attempts.id,
              page.map((row) => row.id),
            ),
            isDue,
          ),
        )
        .returning({ id: attempts.id });
      tally.erased += erased.length;
    }
  } catch (error) {
    console.error(`원문 지우기 실패(시도, ${dbErrorTag(error)})`);
    tally.failures += 1;
  }
  return tally;
}

// ── 수업마다 비우는 것 ──

/** 이 세션에 조건에 맞는 행이 있는가. */
const has = (
  table:
    | typeof attempts
    | typeof talkTurns
    | typeof talkKoHelps
    | typeof talkSummaries
    | typeof tutorTurns,
  where?: SQL,
) =>
  sql`exists (select 1 from ${table} where ${and(eq(table.sessionId, sessions.id), where)})`;

async function eraseSessions(
  run: Run,
  isDue: SQL | undefined,
  /** 비웠으면 참. */
  eraseIn: (tx: Tx, sessionId: string, at: Date) => Promise<boolean>,
): Promise<Tally> {
  const { db, clock, isOver } = run;
  const tally = { erased: 0, failures: 0 };
  const dueIds = (from: DbOrTx, where: SQL | undefined, limit: number) =>
    from
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(isDue, where))
      .orderBy(asc(sessions.id))
      .limit(limit);
  let after: string | undefined;
  while (!isOver()) {
    let page: { id: string }[];
    try {
      page = await dueIds(
        db,
        after === undefined ? undefined : gt(sessions.id, after),
        SESSIONS_PER_PAGE,
      );
    } catch (error) {
      console.error(`원문 지우기 실패(고르기, ${dbErrorTag(error)})`);
      tally.failures += 1;
      break;
    }
    after = page.at(-1)?.id;
    if (after === undefined) break;
    for (const { id } of page) {
      if (isOver()) break;
      try {
        const isErased = await db.transaction(async (tx) => {
          // 잠근 뒤에 다시 본다. 그사이 아이가 이 수업을 이어 했으면 지우지 않는다. 끝맺음의 요약 넣기가 세션 행을 참조로 잡으므로 참조는 막지 않는다
          await tx
            .select({ id: sessions.id })
            .from(sessions)
            .where(eq(sessions.id, id))
            .for("no key update");
          const [due] = await dueIds(tx, eq(sessions.id, id), 1);
          return due !== undefined && (await eraseIn(tx, id, clock.now()));
        });
        if (isErased) tally.erased += 1;
      } catch (error) {
        console.error(`원문 지우기 실패(수업, ${dbErrorTag(error)})`);
        tally.failures += 1;
      }
    }
  }
  return tally;
}

// ── 회화 ──

/** 기간이 지났고 글이 남은 회화. 앱의 표지 행(활동 번호 0)은 홈 진입 정리가 나중 시각으로 넣으므로 시각을 보지 않는다. */
function dueTalk(cutoff: Date): SQL | undefined {
  const closing = sql`${attempts.clientAttemptId} = ${talkClosingAttemptId("")} || ${sessions.id}::text`;
  const notMark = ne(attempts.activityNo, TALK_CLOSING_ACTIVITY_NO);
  return and(
    eq(sessions.area, "talk"),
    lt(sessions.startedAt, cutoff),
    sql`not ${has(talkTurns, gte(talkTurns.recordedAt, cutoff))}`,
    sql`not ${has(talkKoHelps, gte(talkKoHelps.askedAt, cutoff))}`,
    sql`not ${has(attempts, and(notMark, gte(attempts.attemptedAt, cutoff)))}`,
    sql`(${sql.join(
      [
        has(
          talkTurns,
          sql`coalesce(${talkTurns.text}, ${talkTurns.toriKo}, ${talkTurns.recast}, ${talkTurns.explanation}, ${talkTurns.sentUserMessage}, ${talkTurns.toriRewrite}, ${talkTurns.aiQuestion}::text, ${talkTurns.selfUsedWords}::text, nullif(${talkTurns.stuckPhrase}, '')) is not null`,
        ),
        has(talkKoHelps, ne(talkKoHelps.question, "")),
        has(talkSummaries),
        // 따라 말한 글(비운 글은 빈 글로 남는다)
        has(
          attempts,
          and(
            notMark,
            sql`jsonb_path_exists(${attempts.input}, '$.heard[*] ? (@ != "")')`,
          ),
        ),
        has(
          attempts,
          and(
            closing,
            sql`${attempts.aiFeedback}->>'state' is distinct from 'skipped'`,
          ),
        ),
      ],
      sql` or `,
    )})`,
  );
}

async function eraseTalk(
  tx: Tx,
  sessionId: string,
  at: Date,
): Promise<boolean> {
  const [session] = await tx
    .select({
      profileId: sessions.profileId,
      status: sessions.status,
      talkSegment: sessions.talkSegment,
    })
    .from(sessions)
    .where(eq(sessions.id, sessionId));
  const [closing] = await tx
    .select({ aiFeedback: attempts.aiFeedback })
    .from(attempts)
    .where(eq(attempts.clientAttemptId, talkClosingAttemptId(sessionId)))
    .for("update");
  const state = closingStateOf(closing?.aiFeedback);
  if (
    state?.state === "pending" &&
    state.claimedAt !== undefined &&
    at.getTime() - new Date(state.claimedAt).getTime() < CLOSING_CLAIM_MS
  )
    return false;
  const { profileId, status, talkSegment } = session;
  // 아이가 돌아오지 않아 열린 채 남은 대화는 먼저 닫는다. 글이 없는 대화를 이어 할 수 없고, 홈 진입 정리가 빈 대화로 끝맺음을 부르면 안 된다
  if (status === "in_progress") {
    const day = await readTutorDay({ profileId, db: tx });
    await tx
      .update(sessions)
      .set({
        status: "aborted",
        learningDay: learningDayOf(at, day.timezone, day.dayStartHour),
      })
      .where(eq(sessions.id, sessionId));
  } else if (status === "completed" && talkSegment !== "wrap_up")
    await tx
      .update(sessions)
      .set({ talkSegment: "wrap_up" })
      .where(eq(sessions.id, sessionId));
  const isIdle = status === "completed";
  if (!closing && !(isIdle && talkSegment === "wrap_up")) {
    await closeWithoutClosing(tx, {
      sessionId,
      at,
      reason: isIdle ? "idle" : "aborted",
    });
    if (!isIdle)
      await onTalkSessionEnded(tx, { sessionId, profileId, ended: "aborted" });
  }
  await eraseTalkTexts(tx, sessionId);
  return true;
}

// ── AI 읽기 수업 ──

/** 기간이 지났고 글이 남은 AI 읽기 수업. 닫으며 앱이 적은 차례는 아이가 없던 때의 것이라 시각을 보지 않는다. */
function dueReading(cutoff: Date): SQL | undefined {
  const lesson = (where: SQL) =>
    sql`exists (select 1 from ${tutorLessons} where ${eq(tutorLessons.sessionId, sessions.id)} and ${where})`;
  return and(
    eq(sessions.kind, TUTOR_KIND),
    lt(sessions.startedAt, cutoff),
    lesson(
      sql`(${tutorLessons.closedAt} is not null or ${lt(tutorLessons.updatedAt, cutoff)})`,
    ),
    sql`not ${lesson(
      has(
        tutorTurns,
        sql`${gte(tutorTurns.createdAt, cutoff)} and (${tutorTurns.noReply} is null or ${tutorTurns.createdAt} is distinct from ${tutorLessons.closedAt})`,
      ),
    )}`,
    sql`(${lesson(
      sql`(${tutorLessons.state} is not null or ${tutorLessons.recap} is not null or ${tutorLessons.peeks} <> '[]'::jsonb)`,
    )} or ${has(
      tutorTurns,
      sql`(${tutorTurns.input} is not null or ${tutorTurns.output} is not null)`,
    )})`,
  );
}

async function eraseReading(
  tx: Tx,
  sessionId: string,
  at: Date,
): Promise<boolean> {
  const locked = await lockTutorLesson(tx, { sessionId });
  if (!locked) return false;
  const { session, row } = locked;
  if (row.closedAt === null) {
    await closeTutorLesson(tx, { sessionId, why: "stale", at });
    const day = await readTutorDay({ profileId: session.profileId, db: tx });
    await settleSession({ tx, session, day, at }, "aborted");
  }
  await tx
    .update(tutorTurns)
    .set({ input: null, output: null })
    .where(eq(tutorTurns.sessionId, sessionId));
  await tx
    .update(tutorLessons)
    .set({ state: null, peeks: [], recap: null })
    .where(eq(tutorLessons.sessionId, sessionId));
  return true;
}
