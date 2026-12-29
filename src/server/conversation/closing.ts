import "server-only";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  like,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
// 회화 끝맺음 턴 · 홈 진입 정리 · 보낸 메시지 지우기(plan-p13b 파일별 값 3 · 정할 것 회18, 8절 '끝맺음 없이 떠난 대화' · '대화 안전 상한' ·
// '같은 프로필의 동시 사용', 5절 talk_turns · attempts 끝맺음 기록 · talk_summaries, 6.4 · AC-8c · AC-15f · AC-16b · AC-16c).
// 끝맺음 기록은 attempts 한 행(activity_no 0 · 시도 id `talk-closing:<세션 id>`)이고 유일 색인이 잡기를 겸한다. 상태는 ai_feedback 칸
// (대기 → 옴 · 못 함, 끝맺음 없이 닫으면 건너뜀). 끝맺음이 끝나거나(옴 · 못 함) 끝맺음 없이 닫히면 그 세션 talk_turns 의 보낸 사용자 메시지
// 전문 · 다시 쓸 토리 차례를 지운다(B5-21 — 끝맺음이 그 대화를 써야 하므로 그 뒤). 아이 글 · AI 글을 로그에 내지 않는다.
import { after } from "next/server";
import { z } from "zod";
import { isLowBandLevel, type TalkCallTurn } from "@/core/ai/calls/talk-lesson";
import {
  parseTalkAttemptInput,
  TALK_CLOSING_ACTIVITY_NO,
  type TalkAttemptInput,
  type TalkClosingReason,
  talkClosingAttemptId,
  talkStartAttemptId,
} from "@/core/conversation/attempt";
import type { TalkEnd } from "@/core/conversation/ending";
import { friendshipAfter } from "@/core/conversation/friendship";
import { isChatSession, leadModeOf } from "@/core/conversation/lead-mode";
import { madeUpHit } from "@/core/conversation/made-up";
import { metWordsIn } from "@/core/conversation/said";
import { farewellOf } from "@/core/conversation/wrap-up";
import { learningDayOf } from "@/core/learning-day";
import { bandOf } from "@/core/level-band";
import {
  AI_WAIT_TIMEOUT_MULTIPLE,
  STORIES_PER_BAND,
} from "@/core/seed/structure";
import {
  attempts,
  profileTracks,
  sessions,
  talkSummaries,
  talkTurns,
} from "@/db/schema/learning";
import { maskerFor } from "@/server/ai/run";
import { type TalkLessonOutcome, talkLessonClosing } from "@/server/ai/talk";
import { now as appNow } from "@/server/clock";
import { type Db, type DbOrTx, getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { readHouseholdProfile } from "@/server/profile";
import {
  getOutputCheckLists,
  seedHomophones,
  seedTalkMadeUpPhrases,
} from "@/server/seed-lists";
import { levelContextOf } from "@/server/session/ai-context";
import { aiRestingToday } from "@/server/session/ai-gate";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";
import { runChatEvalsOnClose, writeChatCompare } from "./chat-eval";
import { chatDialogRowsOf, chatSaidSayOf } from "./chat-hint";
import { chatJudgeContextFrom, readChatUnitWords } from "./chat-unit-words";
import {
  emptyLessonRange,
  lessonSafeLineOf,
  readUnitGoalTexts,
  talkLessonInputOf,
} from "./lesson-input";
import {
  onTalkSessionEnded,
  positiveInt,
  readTalkAnyState,
  storiesByBandOf,
  type TalkLessonState,
  type TalkServerDeps,
} from "./state";

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
/** 8절 '두 번 실패하면 요약 없이 닫는다'의 고정 수(설계 구조 수 — 12절 키가 아니다). */
export const CLOSING_FAILURES_TO_GIVE_UP = 2;
/** 홈 진입 한 번에 부를 끝맺음 수(기술 값 — Vercel Hobby 300초 안, plan-p13b 값 3). */
export const IDLE_CLOSINGS_PER_ENTRY = 2;
/** 끝맺음 기록 시도 id 머리(유일 색인 · 찾기). */
const CLOSING_ID_PREFIX = "talk-closing:";
/** 안전 상한 셈을 찾는 기간(기술 값 — 학습일 하나를 덮는 이틀, 학습일은 JS 로 다시 가른다). */
const SAFETY_LOOKBACK_MS = 2 * 24 * 60 * MS_PER_MINUTE;

/** 끝맺음 결과(마무리 둘째 장 · 정리 끝인사가 쓰는 칸). */
const ClosingValueSchema = z.strictObject({
  farewell: z.string(),
  farewellKo: z.string(),
  goodLines: z.array(z.string()),
  nextTime: z.array(z.string()),
});
export type ClosingValue = z.infer<typeof ClosingValueSchema>;

const Count = z.int().min(0);
const ClosingStateSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("pending"),
    failures: Count,
    /** 지금 부르는 요청이 잡은 시각(ISO). */
    claimedAt: z.string().optional(),
  }),
  z.strictObject({ state: z.literal("ready"), value: ClosingValueSchema }),
  z.strictObject({ state: z.literal("failed"), failures: Count }),
  /** 끝맺음 없이 닫음(1-가 안전 상한 날 목표 턴 전 '그만하기' · 다른 수업 고르기 · 이어 하기 시간 지남 — 이음매 · 지우기 끝). */
  z.strictObject({ state: z.literal("skipped") }),
]);
export type ClosingState = z.infer<typeof ClosingStateSchema>;

export function closingStateOf(raw: unknown): ClosingState | undefined {
  const parsed = ClosingStateSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/** 끝맺음 기록의 닫힌 까닭(a 시도 꼴 talk-closing 갈래). */
export type ClosingReason = TalkClosingReason;

/** 다음 상태(값 3): 옴 · 실패 수 + 1(CLOSING_FAILURES_TO_GIVE_UP 이면 못 함). 하루 안전 상한은 셈에 넣지 않는다. */
export function nextClosingState(
  before: { failures: number },
  outcome: { ok: true; value: ClosingValue } | { ok: false; reason: string },
): ClosingState {
  if (outcome.ok) return { state: "ready", value: outcome.value };
  if (outcome.reason === "safety_cap")
    return { state: "pending", failures: before.failures };
  const failures = before.failures + 1;
  return failures >= CLOSING_FAILURES_TO_GIVE_UP
    ? { state: "failed", failures }
    : { state: "pending", failures };
}

function logFailure(what: string, error: unknown) {
  console.error(`${what} 실패(${dbErrorTag(error)})`);
}

/**
 * 끝맺음 기록을 넣는다(없을 때만 — 유일 색인). pending 이면 끝맺음 대기, skipped 면 끝맺음 없이 닫힘. 넣었으면 참.
 */
export async function insertClosingRecord(
  tx: DbOrTx,
  {
    sessionId,
    at,
    reason,
    skipped = false,
  }: { sessionId: string; at: Date; reason: ClosingReason; skipped?: boolean },
): Promise<boolean> {
  const state: ClosingState = skipped
    ? { state: "skipped" }
    : { state: "pending", failures: 0 };
  const rows = await tx
    .insert(attempts)
    .values({
      sessionId,
      clientAttemptId: talkClosingAttemptId(sessionId),
      activityNo: TALK_CLOSING_ACTIVITY_NO,
      input: {
        v: 1,
        kind: "talk-closing",
        step: "final",
        reason,
      } satisfies TalkAttemptInput,
      attemptedAt: at,
      aiFeedback: state,
      status: skipped ? "done" : "awaiting_feedback",
    })
    .onConflictDoNothing({ target: attempts.clientAttemptId })
    .returning({ id: attempts.id });
  return rows.length > 0;
}

/** 그 세션 talk_turns 의 보낸 사용자 메시지 전문 · 다시 쓸 토리 차례를 지운다(B5-21 · AC-16c). */
export async function clearSentMessages(
  tx: DbOrTx,
  sessionId: string,
): Promise<void> {
  await tx
    .update(talkTurns)
    .set({ sentUserMessage: null, toriRewrite: null })
    .where(eq(talkTurns.sessionId, sessionId));
}

/**
 * 끝맺음 없이 닫는다(1-가 안전 상한 날 목표 턴 전 '그만하기' · 홈 진입 정리 (다)): 건너뜀 기록 · 보낸 메시지 지움. 기록이 이미
 * 있으면(다른 요청이 닫음) 아무것도 하지 않는다.
 */
export async function closeWithoutClosing(
  tx: DbOrTx,
  {
    sessionId,
    at,
    reason,
  }: { sessionId: string; at: Date; reason: ClosingReason },
): Promise<boolean> {
  const inserted = await insertClosingRecord(tx, {
    sessionId,
    at,
    reason,
    skipped: true,
  });
  if (inserted) await clearSentMessages(tx, sessionId);
  return inserted;
}

// ── 새 흐름(C189)의 끝맺음 기록(회화 plan 묶음 7 · 정한 것 6) ─────────────

/** 새 흐름 끝난 길 하나의 끝맺음 기록: 까닭 · 끝맺음 없이 닫는가(건너뜀) · 응답 뒤에 끝맺음을 부르는가. */
export type LessonClosingPlan = {
  reason: ClosingReason;
  skipped: boolean;
  schedule: boolean;
};

/**
 * 새 흐름의 끝난 길(core/conversation/ending talkEndOf · talkStopOf) → 끝맺음 기록(정본 3.3 끝맺음 턴 행: '그만하기'를 누를 때, 바닥선이면
 * 정리로 갈 때 응답 뒤에서 부른다). 참여 완료 끝(마무리 물음 · 마무리 제안 · 바닥선 · 구석 '그만하기')은 그 까닭으로 대기 기록을 넣고,
 * 'AI 쉬는 중'(1-가 하루 안전 상한)이면 대기 기록만 두어 풀린 학습일의 첫 홈 진입이 부른다. 확인 쪽지 뒤 그만두기(중단)는 stop_confirmed 이고
 * 'AI 쉬는 중'이면 끝맺음 없이 닫는다. 끝나지 않은 길(확인 쪽지를 묻는 중 · 취소 · 진행)은 기록이 없다(null).
 * 바닥선 뒤 끝맺음은 이 꼴만 두고, 바닥선에 드는 흐름은 둘째 묶음 16 이 맡는다.
 */
export function lessonClosingOf(
  end: Pick<TalkEnd, "outcome" | "reason">,
  { resting }: { resting: boolean },
): LessonClosingPlan | null {
  if (end.reason === null) return null;
  if (end.outcome === "completed")
    return { reason: end.reason, skipped: false, schedule: !resting };
  if (end.outcome === "aborted")
    return resting
      ? { reason: end.reason, skipped: true, schedule: false }
      : { reason: end.reason, skipped: false, schedule: true };
  return null;
}

/**
 * 새 흐름 끝맺음 기록을 넣는다(lessonClosingOf 꼴대로). 세션 상태(완료 · 중단 · 정리 토막)는 부르는 쪽(묶음 9 의 끝난 길)이 바꾼다.
 * 응답 뒤에 끝맺음을 불러야 하면 참(기록을 이번에 넣었을 때만 — 이미 있으면 다른 요청이 닫은 것).
 */
export async function insertLessonClosing(
  tx: DbOrTx,
  {
    sessionId,
    at,
    end,
    resting,
  }: {
    sessionId: string;
    at: Date;
    end: Pick<TalkEnd, "outcome" | "reason">;
    resting: boolean;
  },
): Promise<{ recorded: boolean; schedule: boolean }> {
  const plan = lessonClosingOf(end, { resting });
  if (!plan) return { recorded: false, schedule: false };
  if (plan.skipped) {
    const recorded = await closeWithoutClosing(tx, {
      sessionId,
      at,
      reason: plan.reason,
    });
    return { recorded, schedule: false };
  }
  const recorded = await insertClosingRecord(tx, {
    sessionId,
    at,
    reason: plan.reason,
  });
  return { recorded, schedule: recorded && plan.schedule };
}

/**
 * 참여 완료(회화 plan 묶음 8 · 정한 것 22 · 정본 02-2 3.3 끝난 길 표 — reachTalkTarget 을 새 흐름 뜻으로 바꾼 이름). 참여 완료 셋(마무리 물음에
 * 답함 · 바닥선 끝 · 참여가 있는 '그만하기')에서 부른다. 세션이 진행일 때만 완료 · 완료 시각 · 학습일(C56 (1))로 바꾸고, 다시 하기가
 * 아니면 친한 정도(friendshipAfter → profile_tracks(talk) friendship · 지금 구간 연 수 · 구간별 연 수, C98), 그다음 이음매
 * onTalkSessionEnded completed 를 부른다. 이미 완료면(마무리 물음 뒤 '더 이야기하기' 다음의 '그만하기' 등) 아무것도 하지 않는다 —
 * 세션마다 한 번. 이번 부름이 완료로 바꿨으면 참. 확인 뒤 중단(aborted)은 부르는 쪽이 이음매를 바로 부른다. 별 장부는 P12 몫이다.
 */
export async function completeTalk(
  tx: DbOrTx,
  {
    state,
    at,
    rules,
  }: {
    state: Pick<
      TalkLessonState,
      "session" | "profileId" | "level" | "learningDay"
    >;
    at: Date;
    rules: { per: number; max: number };
  },
): Promise<boolean> {
  const done = await tx
    .update(sessions)
    .set({
      status: "completed",
      completedAt: at,
      learningDay: state.learningDay,
    })
    .where(
      and(
        eq(sessions.id, state.session.id),
        eq(sessions.status, "in_progress"),
      ),
    )
    .returning({ id: sessions.id });
  if (done.length === 0) return false;
  if (state.session.kind !== "retry") {
    const [track] = await tx
      .select({
        id: profileTracks.id,
        friendship: profileTracks.friendship,
        byBand: profileTracks.toriStoriesByBand,
      })
      .from(profileTracks)
      .where(
        and(
          eq(profileTracks.profileId, state.profileId),
          eq(profileTracks.area, "talk"),
        ),
      )
      .for("update");
    if (track) {
      const band = bandOf(state.level);
      const byBand = storiesByBandOf(track.byBand);
      const next = friendshipAfter(
        {
          friendship: track.friendship ?? 0,
          opened: byBand[band] ?? 0,
          storiesInBand: STORIES_PER_BAND,
          isRetry: false,
        },
        rules,
      );
      await tx
        .update(profileTracks)
        .set({
          friendship: next.friendship,
          toriStoriesOpened: next.opened,
          toriStoriesByBand: { ...byBand, [band]: next.opened },
        })
        .where(eq(profileTracks.id, track.id));
    }
  }
  await onTalkSessionEnded(tx, {
    sessionId: state.session.id,
    profileId: state.profileId,
    ended: "completed",
  });
  return true;
}

/** 그 학습일에 대화 안전 상한으로 닫힌 이 프로필의 회화 수(이번 것 포함 — 끝맺음 기록의 까닭으로 센다). */
export async function safetyClosesOn(
  db: DbOrTx,
  {
    profileId,
    at,
    learningDay,
    timezone,
    dayStartHour,
  }: {
    profileId: string;
    at: Date;
    learningDay: string;
    timezone: string;
    dayStartHour: number;
  },
): Promise<number> {
  const rows = await db
    .select({ input: attempts.input, attemptedAt: attempts.attemptedAt })
    .from(attempts)
    .innerJoin(sessions, eq(sessions.id, attempts.sessionId))
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.area, "talk"),
        like(attempts.clientAttemptId, `${CLOSING_ID_PREFIX}%`),
        gte(attempts.attemptedAt, new Date(at.getTime() - SAFETY_LOOKBACK_MS)),
      ),
    );
  return rows.filter((r) => {
    const input = parseTalkAttemptInput(r.input);
    return (
      input?.kind === "talk-closing" &&
      input.reason === "safety" &&
      learningDayOf(r.attemptedAt, timezone, dayStartHour) === learningDay
    );
  }).length;
}

const closingSettings = {
  "ai.timeout_seconds.feedback": z.number().positive(),
  "talk.memory_summaries": z.unknown(),
  "talk.summary_max_chars": z.unknown(),
  "app.timezone": appTimezoneSchema,
  "app.day_start_hour": appDayStartHourSchema,
} as Record<string, z.ZodType>;

/** 응답 뒤(after)에 끝맺음 한 번. 시험은 schedule 로 바로 돌린다. */
export function scheduleTalkClosing(
  sessionId: string,
  deps: ClosingDeps,
): void {
  const schedule = deps.schedule ?? ((task) => after(task));
  schedule(async () => {
    await runTalkClosing(sessionId, deps);
  });
}

// ── 이야기 방식 수업이 닫힐 때의 평가 · 비교 표지 행(intent 2026-11-13-회화-대화-구조-R spec 설계 8-2 · 13, plan '응답 뒤 작업', 묶음 S2) ──

/**
 * 비교 표지 행의 만남 낱말: 대화 토막(인사 · 대화 · 더 이야기하기) 선생님 행의 나간 say 전체(chatSaidSayOf — 소리 줄로 뺀 따라 할 문장 포함)에서 찾은
 * 단원 단어(spec 데이터 '만남(met)' — 지금 계산 그대로 선생님의 나간 말에서 단원 단어를 찾음).
 */
export function chatMetWordsOf(
  state: Pick<TalkLessonState, "liveRows" | "lesson" | "lemmaOf">,
): string[] {
  const said = chatDialogRowsOf(state.liveRows)
    .filter((row) => row.speaker === "tori")
    .map((row) => chatSaidSayOf(row))
    .join("\n");
  return metWordsIn(said, {
    unitWords: state.lesson.unitWords,
    lemmaOf: state.lemmaOf,
  });
}

/**
 * 이야기 방식 수업이 닫힌 뒤 한 번: 남은 '기다림' 아이 행의 평가 호출과 비교 표지 행(S0 runChatEvalsOnClose — 동시에 둘까지, 모두 온 뒤 표지 행).
 * 닫기 거래 밖에서 부른다(닫는 길은 세션 행을 잠그므로 거래 안에서 부르면 평가 쓰기가 같은 잠금을 기다리며 멈춘다 — 검토 rev-chat-s0 4절 S2-3).
 * 판정 맥락의 단원 단어는 턴 길과 같은 단계 맥락의 값이다(core chatJudgeContextOf, 검토 rev-chat-s2 I-2 — 다르면 닫을 때의 다시 세기가 앞 차례의
 * 저장된 판정을 고쳐 쓴다). 'AI 쉬는 중'이면 평가를 부르지 않고 기다림으로 남긴 채 비교 표지 행만 쓴다(M-1 — 하루 안전 상한으로 실패한 평가가
 * '판정 없음'으로 굳지 않게, 기다림 수로 드러남). 이야기 방식이 아니면(스냅숏 · 단계로 isChatSession) 아무것도 하지 않는다. 던지지 않는다(실패해도
 * 닫힘은 그대로). 평가 · 표지 행 가운데 하나라도 했으면 참.
 */
export async function runChatCloseEvals(
  sessionId: string,
  deps: TalkServerDeps,
): Promise<boolean> {
  const db: Db = deps.db ?? getDb();
  const clock = deps.now ?? appNow;
  try {
    const [head] = await db
      .select({ profileId: sessions.profileId })
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    if (!head) return false;
    const any = await readTalkAnyState(db, {
      sessionId,
      profileId: head.profileId,
      at: clock(),
    });
    if (any?.kind !== "new" || !isChatSession(any.state)) return false;
    const state = any.state;
    const homophones = (deps.homophones ?? seedHomophones)(state.level);
    const met = chatMetWordsOf(state);
    if (
      await aiRestingToday({ profileId: head.profileId, at: clock() }, { db })
    ) {
      await writeChatCompare(db, { sessionId, met, homophones, at: clock() });
      return true;
    }
    const level = await levelContextFor(db, state);
    await runChatEvalsOnClose(
      {
        profileId: head.profileId,
        sessionId,
        level: state.level,
        sentenceMaxWords: level.sentenceMaxWords,
        contextTurns: state.settings.chat.evalContextTurns,
        // 판정 맥락은 턴 길과 같은 단원 낱말 재료(단계 맥락의 단원 단어 · 그 원형 표 — 묶음 S2 fix 2)
        ctx: chatJudgeContextFrom(
          state,
          await readChatUnitWords(db, level.unitWords),
          homophones,
        ),
        met,
      },
      { db, clock, ...deps.ai },
    );
    return true;
  } catch (error) {
    logFailure("이야기 방식 닫을 때 평가", error);
    return false;
  }
}

/**
 * 이야기 방식 수업이 닫힌 뒤의 응답 뒤 작업 하나(묶음 S2): 남은 평가 · 비교 표지 행(runChatCloseEvals)을 먼저 시작하고, 끝맺음을 불러야 하면(closing)
 * 끝맺음 턴을 함께 돌린다. 끝맺음의 보낸 메시지 지우기는 기존 두 방식과 같이 끝맺음 결과와 한 거래다(B5-21 · AC-16c — 닫힌 수업에 아이 말 원문이
 * 남지 않게, 검토 rev-chat-s2 I-3). 평가가 지운 뒤에 행을 읽으면 입력이 다시 만든 줄로 조금 달라지는 것은 알고 둔다(13절 C243 보완 5 (10)).
 * 다른 방식의 수업은 이 함수를 부르지 않는다(scheduleTalkClosing 그대로). 시험은 schedule 로 모으거나 바로 돌린다.
 */
export function scheduleChatClose(
  sessionId: string,
  deps: ClosingDeps,
  { closing }: { closing: boolean },
): void {
  const schedule = deps.schedule ?? ((task) => after(task));
  schedule(async () => {
    const evals = runChatCloseEvals(sessionId, deps);
    if (closing) await runTalkClosing(sessionId, deps);
    await evals;
  });
}

/**
 * 세션 id 가운데 처음 스냅숏의 방식이 chat 인 것(홈 진입 정리가 닫는 수업 가운데 이야기 방식만 평가하려고 — 처음 스냅숏 한 행씩만 읽는다, 기존 두
 * 방식의 수업은 상태를 읽지 않는다). 단계 판단은 runChatCloseEvals 가 isChatSession 으로 다시 한다.
 */
async function chatStartedOf(
  db: DbOrTx,
  sessionIds: readonly string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  for (const sessionId of sessionIds) {
    const [start] = await db
      .select({ input: attempts.input })
      .from(attempts)
      .where(eq(attempts.clientAttemptId, talkStartAttemptId(sessionId)));
    const input = parseTalkAttemptInput(start?.input);
    if (input?.kind === "talk-start" && leadModeOf(input) === "chat")
      out.add(sessionId);
  }
  return out;
}

/**
 * 끝맺음 의존: 회화 턴 의존 + 1~3단계 지어낸 경험 꼴 목록(턴 길 LessonTurnDeps.talkLists 와 같은 꼴 — 없으면 seed/lists 를 읽는다, 시험이 바꾼다).
 */
export type ClosingDeps = TalkServerDeps & {
  talkLists?: () => { madeUp: readonly string[] };
};

/**
 * 1~3단계 끝인사가 지어낸 경험 꼴에 걸리는가('AI 몫 넓힘' plan 2 행 · spec 설계 2 끝인사 · C211 (1)). 걸리면 부르는 쪽이 끝인사를 비워
 * 지금 끝인사 걸림 길(farewellOf 의 카드 끝인사)로 보낸다. 4단계부터는 보지 않는다.
 */
export function farewellMadeUp(
  level: number,
  farewell: string,
  phrases: readonly string[],
): boolean {
  return isLowBandLevel(level) && madeUpHit(farewell, phrases) !== null;
}

type ClosingCallArgs = {
  summaryLimit: number;
  callCtx: { profileId: string; sessionId: string; requestReceivedAt: Date };
  aiDeps: NonNullable<TalkServerDeps["ai"]> & { db: Db; clock: () => Date };
};

const levelContextFor = (
  db: Db,
  state: Pick<TalkLessonState, "level" | "unit" | "session" | "lessonRow">,
) =>
  levelContextOf(
    {
      area: "talk",
      level: state.level,
      unit: state.unit,
      revision: state.session.seedRevision ?? state.lessonRow.revision,
    },
    { db },
  );

/**
 * 새 꼴 끝맺음 턴의 이번 턴 칸(6.1 · 6.2 — 'Closing: yes', 차례 · 기회 칸은 쓰지 않는 빈 값). 같은 고정부 · 가변부 · 앞 턴 전문이라
 * 대화 캐시를 그대로 탄다.
 */
export function lessonClosingTurnOf(
  state: Pick<TalkLessonState, "liveRows">,
): Omit<TalkCallTurn, "context"> {
  const lastChild = state.liveRows.findLast((r) => r.speaker === "child");
  return {
    child: "",
    input: "speech",
    segment: lastChild?.segment === "more_talk" ? "more_talk" : "talk",
    hintKind: "none",
    hintTier: 0,
    heardHelp: "none",
    reason: null,
    kind: "ai",
    aiAsks: false,
    cardLine: null,
    supportStage: 0,
    stuckQuestion: "",
    stuckAnswer: "",
    ifStuck: null,
    chances: {
      carry: { goals: [], words: [] },
      required: [],
      reuse: [],
      introduce: [],
    },
    returnNudge: false,
    allChancesUsed: false,
    followChildTurns: 0,
    turnsLeft: 0,
    floor: false,
    closing: true,
    levelTest: false,
  };
}

/** 새 꼴 끝맺음 입력(talk-lesson 규격 · 같은 대화) → 끝맺음 턴. */
async function lessonClosingCall(
  db: Db,
  state: TalkLessonState,
  { summaryLimit, callCtx, aiDeps }: ClosingCallArgs,
): Promise<TalkLessonOutcome> {
  const [ctx, goalTexts] = await Promise.all([
    levelContextFor(db, state),
    readUnitGoalTexts(db, {
      level: state.level,
      unit: state.unit,
      revision: state.session.seedRevision ?? state.lessonRow.revision,
    }),
  ]);
  const input = await talkLessonInputOf(db, {
    state,
    ctx,
    rowsBefore: state.liveRows,
    turn: lessonClosingTurnOf(state),
    summaryLimit,
    range: emptyLessonRange(state),
    goalTexts,
  });
  return talkLessonClosing(
    input,
    {
      ...callCtx,
      level: state.level,
      safeLine: lessonSafeLineOf(state, input.history.length + 1),
    },
    aiDeps,
  );
}

/**
 * 끝맺음 한 번(값 3). (1) 잡기 — 대기이고 아무도 잡지 않았거나 잡은 지 AI 기다림 상한(ai.timeout_seconds.feedback ×
 * AI_WAIT_TIMEOUT_MULTIPLE)이 지난 때만 잡은 시각을 쓰고(SQL 안 now() 대신 매개변수), 못 잡으면 부르지 않는다. 1-가 하루 안전 상한이면
 * 잡지 않는다(미룸 — 풀린 학습일의 홈 진입). (2) 같은 대화 · 끝맺음 칸으로 talkClosing. (3) 옴 → 요약을 talk_summaries 에(검사를 지났을 때만,
 * 가림 · {NAME} · talk.summary_max_chars), 실패 → 실패 수 + 1(두 번이면 못 함). 옴 · 못 함이면 보낸 메시지를 지운다. 불렀으면 참.
 */
export async function runTalkClosing(
  sessionId: string,
  deps: ClosingDeps,
): Promise<boolean> {
  const db: Db = deps.db ?? getDb();
  const clock = deps.now ?? appNow;
  try {
    const [head] = await db
      .select({ session: sessions, attempt: attempts })
      .from(attempts)
      .innerJoin(sessions, eq(sessions.id, attempts.sessionId))
      .where(eq(attempts.clientAttemptId, talkClosingAttemptId(sessionId)));
    if (head?.attempt.status !== "awaiting_feedback") return false;
    const profileId = head.session.profileId;
    const at = clock();
    if (await aiRestingToday({ profileId, at }, { db })) return false;
    const s = await getSettings(closingSettings, { db, profileId });
    const cutoff = new Date(
      at.getTime() -
        AI_WAIT_TIMEOUT_MULTIPLE *
          (s["ai.timeout_seconds.feedback"] as number) *
          MS_PER_SECOND,
    );
    const claimed = await db
      .update(attempts)
      .set({
        aiFeedback: sql`jsonb_set(${attempts.aiFeedback}, '{claimedAt}', to_jsonb(${at.toISOString()}::text))`,
      })
      .where(
        and(
          eq(attempts.id, head.attempt.id),
          eq(attempts.status, "awaiting_feedback"),
          or(
            isNull(sql`${attempts.aiFeedback}->>'claimedAt'`),
            sql`(${attempts.aiFeedback}->>'claimedAt')::timestamptz < ${cutoff.toISOString()}::timestamptz`,
          ),
        ),
      )
      .returning({ aiFeedback: attempts.aiFeedback });
    const before = closingStateOf(claimed[0]?.aiFeedback);
    if (before?.state !== "pending") return false;

    let outcome:
      | { ok: true; value: ClosingValue; summary: string | null }
      | { ok: false; reason: string };
    let oldCard = false;
    try {
      // 새 꼴 카드 세션만 끝맺음을 부른다(회화 plan 정한 것 1 · 2 — 옛 꼴 카드 세션은 아래에서 끝맺음 없이 닫는다)
      const any = await readTalkAnyState(db, { sessionId, profileId, at });
      if (!any) throw new Error("끝맺음할 회화 세션이 없다");
      oldCard = any.kind === "old";
      const result: TalkLessonOutcome | null =
        any.kind === "old"
          ? null
          : await lessonClosingCall(db, any.state, {
              summaryLimit: positiveInt(s, "talk.memory_summaries"),
              callCtx: { profileId, sessionId, requestReceivedAt: at },
              aiDeps: { db, clock, ...deps.ai },
            });
      if (result === null) outcome = { ok: false, reason: "old_card" };
      else if (result.ok) {
        const v = result.value;
        // 1~3단계 끝인사의 지어낸 경험 꼴 → 카드 끝인사(걸린 끝인사는 빈 글 — farewellOf)
        const madeUp =
          any.kind === "new" &&
          farewellMadeUp(
            any.state.level,
            v.farewell,
            deps.talkLists?.().madeUp ?? seedTalkMadeUpPhrases(),
          );
        outcome = {
          ok: true,
          value: {
            farewell: madeUp ? "" : v.farewell,
            farewellKo: madeUp ? "" : v.farewell_ko,
            goodLines: v.good_lines,
            nextTime: v.next_time_lines,
          },
          summary:
            result.summaryBlocked || v.summary.trim() === "" ? null : v.summary,
        };
      } else outcome = { ok: false, reason: result.reason };
    } catch (error) {
      logFailure("끝맺음", error);
      outcome = { ok: false, reason: "server" };
    }
    if (oldCard) {
      // 옛 꼴 카드 세션(개발 DB 의 C189 앞 개정)은 끝맺음 없이 닫는다(정한 것 2 — 건너뜀 · 보낸 메시지 지움, AI 를 부르지 않음)
      await db.transaction(async (tx) => {
        await tx
          .update(attempts)
          .set({ aiFeedback: { state: "skipped" }, status: "done" })
          .where(eq(attempts.id, head.attempt.id));
        await clearSentMessages(tx, sessionId);
      });
      return false;
    }

    const next = nextClosingState(before, outcome);
    const learningDay = learningDayOf(
      at,
      s["app.timezone"] as string,
      s["app.day_start_hour"] as number,
    );
    let summary: string | null = null;
    if (outcome.ok && outcome.summary !== null) {
      const contact = getOutputCheckLists()
        .forbidden.patterns.filter((p) => p.category === "contact")
        .map((p) => p.regex);
      const masker = await maskerFor(db, profileId, contact);
      summary = Array.from(masker(outcome.summary).text)
        .slice(0, positiveInt(s, "talk.summary_max_chars"))
        .join("");
    }
    await db.transaction(async (tx) => {
      // 기다림 상한을 넘겨 끝난 호출이면 그 사이 부모가 대화를 지웠거나 다른 호출이 닫았을 수 있다. 아직 기다리는 기록에만 쓴다
      const written = await tx
        .update(attempts)
        .set({
          aiFeedback: next,
          status:
            next.state === "ready"
              ? "done"
              : next.state === "failed"
                ? "feedback_failed"
                : "awaiting_feedback",
        })
        .where(
          and(
            eq(attempts.id, head.attempt.id),
            eq(attempts.status, "awaiting_feedback"),
          ),
        )
        .returning({ id: attempts.id });
      if (written.length === 0) return;
      if (next.state === "ready" && summary !== null && summary !== "")
        await tx.insert(talkSummaries).values({
          profileId,
          sessionId,
          learningDay,
          summary,
          recordedAt: at,
        });
      if (next.state !== "pending") await clearSentMessages(tx, sessionId);
    });
    return true;
  } catch (error) {
    logFailure("끝맺음", error);
    return false;
  }
}

export type ClosingStatus =
  | { state: "pending" | "failed" | "none" }
  | {
      state: "ready";
      farewell: { en: string; ko?: string };
      goodLines: string[];
      nextTime: string[];
    };

const StatusInputSchema = z.strictObject({ sessionId: z.uuid() });

/**
 * 끝맺음 상태(마무리 둘째 장 · 정리 끝인사 — 화면이 CLOSING_POLL_MS 마다, c). 옴이면 끝인사(검사를 지난 끝맺음 끝인사, 비었으면 카드
 * 끝인사 — a farewellOf) · 잘한 말 · 다음엔 이렇게. 남의 세션 · 기록 없음은 none.
 */
export async function talkClosingStatus(
  raw: unknown,
  deps: Pick<TalkServerDeps, "db" | "now">,
): Promise<ClosingStatus> {
  const parsed = StatusInputSchema.safeParse(raw);
  if (!parsed.success) return { state: "none" };
  const db = deps.db ?? getDb();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { state: "none" };
    // 카드 꼴로 가른다(새 꼴 카드 세션도 같은 끝맺음 기록 · 같은 끝인사 규칙 — 묶음 8 · 보정 11-05 M-4)
    const any = await readTalkAnyState(db, {
      sessionId: parsed.data.sessionId,
      profileId: profile.id,
      at: deps.now(),
    });
    // 옛 꼴 카드 세션은 끝맺음을 부르지 않는다(정한 것 2)
    if (!any || any.kind === "old") return { state: "none" };
    const state = any.state;
    const [row] = await db
      .select({ aiFeedback: attempts.aiFeedback })
      .from(attempts)
      .where(
        eq(
          attempts.clientAttemptId,
          talkClosingAttemptId(parsed.data.sessionId),
        ),
      );
    const closing = closingStateOf(row?.aiFeedback);
    if (!closing || closing.state === "skipped") return { state: "none" };
    if (closing.state !== "ready") return { state: closing.state };
    const farewell = farewellOf({
      closing: {
        farewell: closing.value.farewell,
        farewellKo: closing.value.farewellKo,
      },
      card: state.card,
      koMeaning: state.spec.koMeaning,
    });
    return {
      state: "ready",
      farewell: {
        en: farewell.en,
        ...(farewell.ko === undefined ? {} : { ko: farewell.ko }),
      },
      goodLines: closing.value.goodLines,
      nextTime: closing.value.nextTime,
    };
  } catch (error) {
    logFailure("끝맺음 상태", error);
    return { state: "none" };
  }
}

const idleSettings = {
  "talk.idle_close_minutes": z.number().positive(),
};

/**
 * 홈 진입 정리(홈 쪽 after() — 10절 · 8절 '끝맺음 없이 떠난 대화' · 값 3). (가) 완료 · 대화 안 닫힘 · 마지막 턴이
 * talk.idle_close_minutes 보다 오래된 회화 → 정리로 닫고 끝맺음 대기(마무리는 안 보임) — 그 전이면 다른 기기가 쓰는 중으로 보고 닫지 않는다
 * (8절 '같은 프로필의 동시 사용' · AC-15f). (나) 끝맺음 대기 · 실패 < 2 · 잡기 낡음 → 다시. (다) 중단 · 보관된 회화(그만하기 · 다른 수업 ·
 * 시간 지남 · 부모의 단계 변경)로 끝맺음 기록이 없는 것 → 이음매 · 보낸 메시지 지움 · 건너뜀 기록. 1-가 하루 안전 상한이면 끝맺음은 부르지 않고 정리만.
 * 한 진입에 끝맺음 많아야 IDLE_CLOSINGS_PER_ENTRY. 부른 끝맺음 수를 돌려준다.
 */
export async function closeIdleTalks(
  { profileId, at }: { profileId: string; at: Date },
  deps: TalkServerDeps,
): Promise<number> {
  const db: Db = deps.db ?? getDb();
  try {
    const s = await getSettings(idleSettings, { db, profileId });
    const cutoff = new Date(
      at.getTime() - s["talk.idle_close_minutes"] * MS_PER_MINUTE,
    );
    const talkOf = and(
      eq(sessions.profileId, profileId),
      eq(sessions.area, "talk"),
    );
    const closingOf = (sessionId: typeof sessions.id) =>
      db
        .select({ id: attempts.id })
        .from(attempts)
        .where(
          and(
            eq(attempts.sessionId, sessionId),
            like(attempts.clientAttemptId, `${CLOSING_ID_PREFIX}%`),
          ),
        );

    // (가) 목표 턴 뒤 앱을 닫은 대화 — 대화가 열려 있고 마지막 턴이 talk.idle_close_minutes 보다 오래됨(SQL 에서 거름, 검토 M-5)
    const idle = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          talkOf,
          eq(sessions.status, "completed"),
          or(isNull(sessions.talkSegment), ne(sessions.talkSegment, "wrap_up")),
          notExists(
            db
              .select({ id: talkTurns.id })
              .from(talkTurns)
              .where(
                and(
                  eq(talkTurns.sessionId, sessions.id),
                  gte(talkTurns.recordedAt, cutoff),
                ),
              ),
          ),
        ),
      );
    // 이야기 방식(묶음 S2 — 30분 닫힘 · 중단): 닫기 거래와 끝맺음 · 건너뜀의 보낸 메시지 지우기 앞에, 잠금 없이 남은 평가 · 비교 표지 행을 한 번
    // 부른다(평가 입력이 그 행의 보낸 사용자 메시지 · 기록 글을 읽는다). 홈 쪽 응답 뒤 작업 안이라 아이 화면을 늦추지 않는다
    // (다)의 목록도 여기서 읽는다((가)가 닫는 완료 세션과 겹치지 않는다 — 중단 세션만)
    const aborted = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          talkOf,
          // 보관은 부모의 단계 변경으로 닫힌 것
          inArray(sessions.status, ["aborted", "archived"]),
          notExists(closingOf(sessions.id)),
        ),
      );
    const chatClosing = await chatStartedOf(db, [
      ...idle.map((t) => t.id),
      ...aborted.map((t) => t.id),
    ]);
    for (const sessionId of chatClosing)
      await runChatCloseEvals(sessionId, { ...deps, db });
    for (const talk of idle) {
      await db.transaction(async (tx) => {
        const [locked] = await tx
          .select({ talkSegment: sessions.talkSegment })
          .from(sessions)
          .where(eq(sessions.id, talk.id))
          .for("update");
        if (!locked || locked.talkSegment === "wrap_up") return;
        await tx
          .update(sessions)
          .set({ talkSegment: "wrap_up" })
          .where(eq(sessions.id, talk.id));
        await insertClosingRecord(tx, {
          sessionId: talk.id,
          at,
          reason: "idle",
        });
      });
    }

    // (다) 끝맺음 기록 없이 중단으로 닫힌 회화(다른 수업 고르기 · 시간 지남 — 목록은 위에서 읽음)
    for (const talk of aborted) {
      await db.transaction(async (tx) => {
        const inserted = await closeWithoutClosing(tx, {
          sessionId: talk.id,
          at,
          reason: "aborted",
        });
        if (inserted)
          await onTalkSessionEnded(tx, {
            sessionId: talk.id,
            profileId,
            ended: "aborted",
          });
      });
    }

    // (나) 끝맺음 대기(미룬 것 · 실패 하나 · 잡기 낡음) — 오래된 차례로
    if (await aiRestingToday({ profileId, at }, { db })) return 0;
    const waiting = await db
      .select({
        sessionId: attempts.sessionId,
        aiFeedback: attempts.aiFeedback,
      })
      .from(attempts)
      .innerJoin(sessions, eq(sessions.id, attempts.sessionId))
      .where(
        and(
          talkOf,
          eq(attempts.status, "awaiting_feedback"),
          like(attempts.clientAttemptId, `${CLOSING_ID_PREFIX}%`),
        ),
      )
      .orderBy(asc(attempts.attemptedAt));
    let called = 0;
    for (const record of waiting) {
      if (called >= IDLE_CLOSINGS_PER_ENTRY) break;
      if (closingStateOf(record.aiFeedback)?.state !== "pending") continue;
      if (await runTalkClosing(record.sessionId, { ...deps, db })) called += 1;
    }
    return called;
  } catch (error) {
    logFailure("회화 홈 진입 정리", error);
    return 0;
  }
}
