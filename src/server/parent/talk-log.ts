import "server-only";
// '대화 기록' 칸과 대화 하나의 전문 · 지우기(부모 화면 1차 묶음 마 — 정본 03 '회화 대화 기록' 행 · 04 5절 talk_turns · talk_ko_helps · 5.1, AC-16c).
// 전문은 아이 화면의 이어 하기와 같은 함수(lessonLogOf · talkLogOf · talkLogWithKoOf)로 만들고, 그 함수로 그릴 수 없는 대화는 저장된 글을 차례대로
// 보인다. 지우기는 원문만 지우고 수 · 단원 단어 · 입력 방식 · 힌트 종류는 남긴다. 다른 아이의 대화는 없는 것으로 답한다. 아이의 글은 로그에 내지 않는다.
import {
  and,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  ne,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { fillName, fillNameDeep } from "@/core/ai/mask";
import {
  parseTalkAttemptInput,
  TALK_CLOSING_ACTIVITY_NO,
  type TalkAttemptInput,
  talkClosingAttemptId,
  talkStartAttemptId,
} from "@/core/conversation/attempt";
import { readChatJudge } from "@/core/conversation/chat-judge";
import { koHelpViewsOf } from "@/core/conversation/ko-help";
import { isLowBand } from "@/core/conversation/lesson-turns";
import {
  childSaidOfInput,
  type TalkLogEntry,
  talkLogOf,
  talkLogWithKoOf,
} from "@/core/conversation/log";
import { eraseTalkMoveText, readTalkMove } from "@/core/conversation/move";
import { learningDayOf } from "@/core/learning-day";
import type { Activity } from "@/core/parent/activity";
import type { TalkEraseBlock } from "@/core/parent/text/talk";
import { callNameOf } from "@/core/profile/call-name";
import { AI_WAIT_TIMEOUT_MULTIPLE } from "@/core/seed/structure";
import { resolveTeacher } from "@/core/teacher/roster";
import { lessons } from "@/db/schema/content";
import {
  attempts,
  profiles,
  sessions,
  talkKoHelps,
  talkSummaries,
  talkTurns,
} from "@/db/schema/learning";
import { lessonKoHelpsOf, lessonLogOf } from "@/server/conversation";
import { ChatHintMarkSchema } from "@/server/conversation/chat-hint";
import {
  closeWithoutClosing,
  closingStateOf,
} from "@/server/conversation/closing";
import {
  isTalkOpen,
  onTalkSessionEnded,
  readKoHelpRows,
  readTalkAnyState,
  sortTurns,
  type TalkKoHelpRow,
  type TalkTurnRow,
  toriLinesOf,
} from "@/server/conversation/state";
import type { DbOrTx, Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";
import { rosterOf } from "@/server/teacher";
import { readActivity } from "./activity";
import type { ParentContext } from "./context";
import { eraseReviewItems } from "./weekly-review";

export type TalkListItem = Pick<Activity, "sessionId" | "title" | "kind"> & {
  day: string;
  /** 그 대화의 선생님(한글 이름). 처음 스냅숏이 없으면 null. */
  teacherName: string | null;
  /** 선생님이 기억한 것(지난 대화 요약). */
  summary: string | null;
};
export type TalkList = {
  /** 새것부터 parent.recent_items 개. */
  recent: TalkListItem[];
  earlier: TalkListItem[];
};
export type TalkRecord = {
  activity: Activity;
  teacherName: string | null;
  summary: string | null;
  entries: readonly TalkLogEntry[];
  /** 원문을 지웠거나 보관 기간이 지났다. */
  erased: boolean;
  eraseBlock: TalkEraseBlock | null;
};

const MS_PER_SECOND = 1000;

/** 마지막 기록의 시각(core/parent/activity lastRecordAt 과 같은 규칙). */
const lastRecordAtSql = sql`greatest(
  ${sessions.startedAt},
  (select max(${attempts.attemptedAt}) from ${attempts} where ${attempts.sessionId} = ${sessions.id} and ${attempts.activityNo} <> ${TALK_CLOSING_ACTIVITY_NO}),
  (select max(${talkTurns.recordedAt}) from ${talkTurns} where ${talkTurns.sessionId} = ${sessions.id})
)`.mapWith(sessions.startedAt);

async function readCallName({
  db,
  profileId,
}: Pick<ParentContext, "db" | "profileId">): Promise<string> {
  const [profile] = await db
    .select({
      englishName: profiles.englishName,
      nickname: profiles.toriNickname,
    })
    .from(profiles)
    .where(eq(profiles.id, profileId));
  if (!profile) throw new Error("프로필이 없다");
  return callNameOf(profile);
}

/** 이 아이의 회화 세션들(새것부터)과 그 날 · 선생님 · 요약. */
async function readTalks(
  { db, profileId }: ParentContext,
  where?: SQL,
): Promise<TalkListItem[]> {
  const rows = await db
    .select({
      sessionId: sessions.id,
      kind: sessions.kind,
      status: sessions.status,
      learningDay: sessions.learningDay,
      title: lessons.listTitle,
      lastAt: lastRecordAtSql,
    })
    .from(sessions)
    .leftJoin(lessons, eq(sessions.lessonId, lessons.id))
    .where(
      and(eq(sessions.profileId, profileId), eq(sessions.area, "talk"), where),
    )
    .orderBy(desc(lastRecordAtSql), desc(sessions.startedAt));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.sessionId);
  const s = await getSettings(
    {
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
    },
    { db, profileId },
  );
  const starts = await db
    .select({ sessionId: attempts.sessionId, input: attempts.input })
    .from(attempts)
    .where(inArray(attempts.clientAttemptId, ids.map(talkStartAttemptId)));
  const keyOf = new Map(
    starts.map(({ sessionId, input }) => {
      const start = parseTalkAttemptInput(input);
      return [
        sessionId,
        start?.kind === "talk-start" ? start.teacherKey : undefined,
      ];
    }),
  );
  const summaries = new Map(
    (
      await db
        .select({
          sessionId: talkSummaries.sessionId,
          summary: talkSummaries.summary,
        })
        .from(talkSummaries)
        .where(
          and(
            eq(talkSummaries.profileId, profileId),
            inArray(talkSummaries.sessionId, ids),
          ),
        )
        .orderBy(talkSummaries.recordedAt)
    ).map((r) => [r.sessionId, r.summary]),
  );
  const callName = await readCallName({ db, profileId });
  const roster = rosterOf();
  return rows.map(
    ({ sessionId, kind, title, status, learningDay, lastAt }): TalkListItem => {
      const summary = summaries.get(sessionId);
      return {
        sessionId,
        kind,
        title,
        day:
          status === "completed" && learningDay !== null
            ? learningDay
            : learningDayOf(lastAt, s["app.timezone"], s["app.day_start_hour"]),
        teacherName:
          resolveTeacher(roster, keyOf.get(sessionId))?.nameKo ?? null,
        summary: summary === undefined ? null : fillName(summary, callName),
      };
    },
  );
}

/** 원문이 남은 대화 모두(저장 공간 칸의 '저장된 대화 기록' 수와 같은 조건). 모두 이 칸에서 열어 지울 수 있다. */
export async function readTalkList(ctx: ParentContext): Promise<TalkList> {
  const { db, profileId } = ctx;
  const settings = await getSettings(
    { "parent.recent_items": z.int().positive() },
    { db, profileId },
  );
  const talks = await readTalks(
    ctx,
    exists(
      db
        .select({ id: talkTurns.id })
        .from(talkTurns)
        .where(
          and(eq(talkTurns.sessionId, sessions.id), isNotNull(talkTurns.text)),
        ),
    ),
  );
  const at = settings["parent.recent_items"];
  return { recent: talks.slice(0, at), earlier: talks.slice(at) };
}

/** 끝맺음 호출이 아직 돌 수 있는가(잡은 시각부터 AI 기다림 상한 안 — closing runTalkClosing 의 잡기와 같은 시간). */
async function isClosingInFlight(
  db: DbOrTx,
  { profileId, now }: Pick<ParentContext, "profileId" | "now">,
  aiFeedback: unknown,
): Promise<boolean> {
  const closing = closingStateOf(aiFeedback);
  if (closing?.state !== "pending" || closing.claimedAt === undefined)
    return false;
  const s = await getSettings(
    { "ai.timeout_seconds.feedback": z.number().positive() },
    { db, profileId },
  );
  const waitMs =
    AI_WAIT_TIMEOUT_MULTIPLE * s["ai.timeout_seconds.feedback"] * MS_PER_SECOND;
  return now.getTime() - new Date(closing.claimedAt).getTime() <= waitMs;
}

/** 아이 화면의 이어 하기와 같은 꼴의 전문. 단원이 없는 회화(단계 평가)나 옛 꼴 카드의 회화면 null 이다. */
async function lessonEntriesOf(
  { db, profileId, now }: ParentContext,
  sessionId: string,
): Promise<readonly TalkLogEntry[] | null> {
  const any = await readTalkAnyState(db, { sessionId, profileId, at: now });
  if (any?.kind !== "new") return null;
  const { state } = any;
  const { koMeaning } = state.spec;
  // 선생님의 답을 받지 못한 마지막 아이 말도 보인다(liveRows 가 아니라 rows)
  return talkLogWithKoOf(
    talkLogOf(lessonLogOf(state.rows, { card: state.card, koMeaning }), {
      koMeaning,
    }),
    lessonKoHelpsOf(state, await readKoHelpRows(db, sessionId)),
    { lowBand: isLowBand(state.spec) },
  );
}

/** 말소리가 없어 보낸 '모름' 차례의 듣기 기록(누른 '잘 모르겠어요' 단추와 가른다). */
const NoSpeechSchema = z.object({ src: z.literal("nospeech") });

/** 저장된 글을 차례대로 옮긴 전문(카드와 단계 규격을 보지 않는다): 화자와 글, 있으면 선생님 말의 뜻, 한국어 문답. */
function plainEntriesOf(
  rows: readonly TalkTurnRow[],
  helps: readonly TalkKoHelpRow[],
): readonly TalkLogEntry[] {
  const entries = sortTurns(rows).flatMap(
    ({ id, turnNo, speaker, text, toriKo, ...row }): TalkLogEntry[] => {
      if (speaker === "child") {
        const said = childSaidOfInput({
          mode: row.inputMode === "dont_know" ? "dont_know" : "speech",
          text,
          nospeech: NoSpeechSchema.safeParse(row.clientListen).success,
        });
        return said ? [{ who: "child", key: id, turnNo, said }] : [];
      }
      const { aiPart, appended } = toriLinesOf(text);
      const lines = [aiPart, ...appended]
        .filter((en) => en.trim() !== "")
        .map((en, at) =>
          at === 0 && toriKo
            ? { en, ko: toriKo, app: false }
            : { en, app: false },
        );
      return lines.length > 0
        ? [{ who: "teacher", key: id, turnNo, lines }]
        : [];
    },
  );
  // 단계 규격을 읽지 않으므로 소리로만 준 옛 표현을 가르지 않고 저장된 표현을 모두 글로 보인다
  const lowBand = false;
  return talkLogWithKoOf(
    entries,
    koHelpViewsOf(helps, { openTurnNos: [], lowBand }),
    { lowBand },
  );
}

/** 대화 하나의 전문. 이 아이의 회화가 아니거나 없으면 undefined. */
export async function readTalkRecord(
  ctx: ParentContext,
  sessionId: string,
): Promise<TalkRecord | undefined> {
  if (!z.uuid().safeParse(sessionId).success) return undefined;
  const { db } = ctx;
  const [talk] = await readTalks(ctx, eq(sessions.id, sessionId));
  if (!talk) return undefined;
  const activity = (
    await readActivity(ctx, { fromDay: talk.day, toDay: talk.day })
  ).find((a) => a.sessionId === sessionId);
  const [session] = await db
    .select({ status: sessions.status, talkSegment: sessions.talkSegment })
    .from(sessions)
    .where(eq(sessions.id, sessionId));
  if (!activity || !session) return undefined;
  const [closing] = await db
    .select({ aiFeedback: attempts.aiFeedback })
    .from(attempts)
    .where(eq(attempts.clientAttemptId, talkClosingAttemptId(sessionId)));
  const rows = await db
    .select()
    .from(talkTurns)
    .where(eq(talkTurns.sessionId, sessionId));
  const erased = rows.length > 0 && rows.every((r) => r.text === null);
  let entries: readonly TalkLogEntry[] = [];
  if (!erased) {
    try {
      entries = (await lessonEntriesOf(ctx, sessionId)) ?? [];
    } catch (error) {
      // 카드나 토막의 꼴이 지금 규격과 다른 대화다. 저장된 글로 보인다
      console.error(`대화 전문 만들기 실패(${dbErrorTag(error)})`);
    }
    if (entries.length === 0)
      entries = plainEntriesOf(rows, await readKoHelpRows(db, sessionId));
  }
  return {
    activity,
    teacherName: talk.teacherName,
    summary: talk.summary,
    entries: fillNameDeep([...entries], await readCallName(ctx)),
    erased,
    eraseBlock: isTalkOpen(session)
      ? "open"
      : (await isClosingInFlight(db, ctx, closing?.aiFeedback))
        ? "closing"
        : null,
  };
}

export type TalkEraseOutcome =
  | { ok: true }
  | { ok: false; reason: "not_found" | "unavailable" | TalkEraseBlock };

const EraseInputSchema = z.strictObject({ sessionId: z.uuid() });

/**
 * 대화 하나 지우기(되돌릴 수 없다). 한 거래에서 세션 행을 잠그고 다시 본 뒤 원문(eraseTalkTexts)과 그 대화를 인용한 주간 평가 항목을 지운다.
 * 진행 중이거나 끝맺음이 도는 대화는 지우지 않는다(도는 끝맺음은 지운 뒤에 요약을 새로 넣는다).
 */
export async function eraseTalk(
  ctx: ParentContext,
  input: unknown,
): Promise<TalkEraseOutcome> {
  const parsed = EraseInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "not_found" };
  try {
    return await ctx.db.transaction((tx) =>
      eraseTalkIn(tx, ctx, parsed.data.sessionId),
    );
  } catch (error) {
    console.error(`대화 지우기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

async function eraseTalkIn(
  tx: Tx,
  ctx: ParentContext,
  sessionId: string,
): Promise<TalkEraseOutcome> {
  const { profileId, now } = ctx;
  // 끝맺음의 요약 넣기(세션 행을 참조로 잡음)와 서로 기다리지 않게 참조는 막지 않는 잠금을 쓴다. 회화 쪽의 FOR UPDATE 와는 차례를 선다
  const [session] = await tx
    .select({ status: sessions.status, talkSegment: sessions.talkSegment })
    .from(sessions)
    .where(
      and(
        eq(sessions.id, sessionId),
        eq(sessions.profileId, profileId),
        eq(sessions.area, "talk"),
      ),
    )
    .for("no key update");
  if (!session) return { ok: false, reason: "not_found" };
  if (isTalkOpen(session)) return { ok: false, reason: "open" };

  const [closing] = await tx
    .select({ aiFeedback: attempts.aiFeedback })
    .from(attempts)
    .where(eq(attempts.clientAttemptId, talkClosingAttemptId(sessionId)))
    .for("update");
  if (closing === undefined) {
    // 중단 · 보관된 대화를 홈 진입 정리(closeIdleTalks)보다 먼저 지운다. 정리가 남기는 기록을 여기서 남긴다
    if (
      session.status !== "completed" &&
      (await closeWithoutClosing(tx, { sessionId, at: now, reason: "aborted" }))
    )
      await onTalkSessionEnded(tx, { sessionId, profileId, ended: "aborted" });
  } else if (await isClosingInFlight(tx, ctx, closing.aiFeedback))
    return { ok: false, reason: "closing" };

  await eraseTalkTexts(tx, sessionId);
  await eraseReviewItems(tx, sessionId);
  return { ok: true };
}

/**
 * 회화 세션 하나의 원문을 지운다(보관 기간이 지난 원문과 같은 범위, 04 5.1). 부르는 쪽이 세션을 잠그고 지워도 되는지 본다. 지우는 것: 아이 · 선생님의
 * 말과 뜻 · 되풀이한 문장 · 설명 · 보낸 메시지 · 다시 쓸 차례 · AI 질문 · move 와 판정 기록의 글 칸, 한국어 문답의 글 칸, 따라 말한 글, 끝맺음의 글,
 * 힌트 표지의 낱말, 아이가 스스로 썼다고 AI 가 적은 낱말, 요약. 남는 것: 단어 수 · 단원 단어 · 입력 방식 · 힌트 종류 · 막힘 표지 · 시도의 나머지 값.
 */
export async function eraseTalkTexts(tx: Tx, sessionId: string): Promise<void> {
  const ofSession = eq(talkTurns.sessionId, sessionId);
  await tx
    .update(talkTurns)
    .set({
      text: null,
      toriKo: null,
      recast: null,
      explanation: null,
      sentUserMessage: null,
      toriRewrite: null,
      aiQuestion: null,
      selfUsedWords: null,
    })
    .where(ofSession);
  // 막힘 칸에는 아이의 말이 그대로 있고, 비었는지가 '막힌 차례'의 표지다. 글만 비워 말 주고받기 수가 바뀌지 않게 한다
  await tx
    .update(talkTurns)
    .set({ stuckPhrase: "" })
    .where(and(ofSession, isNotNull(talkTurns.stuckPhrase)));
  const rows = await tx
    .select({
      id: talkTurns.id,
      move: talkTurns.move,
      chatJudge: talkTurns.chatJudge,
    })
    .from(talkTurns)
    .where(ofSession);
  for (const row of rows) {
    if (row.move === null && row.chatJudge === null) continue;
    const move = readTalkMove(row.move);
    await tx
      .update(talkTurns)
      .set({
        // 꼴을 읽을 수 없는 옛 값은 글이 어디에 있는지 몰라 통째로 비운다
        move: move === null ? null : eraseTalkMoveText(move),
        chatJudge: eraseJudgeText(row.chatJudge),
      })
      .where(eq(talkTurns.id, row.id));
  }
  await tx
    .update(talkKoHelps)
    .set({
      question: "",
      sayKo: null,
      teachEn: null,
      teachKo: null,
      shownEn: null,
    })
    .where(eq(talkKoHelps.sessionId, sessionId));
  await tx.delete(talkSummaries).where(eq(talkSummaries.sessionId, sessionId));

  // 끝맺음의 글(끝인사 · 잘한 말 · 다음엔 이렇게)은 상태째 '건너뜀'으로 바꾼다. 아직 부르지 않은 끝맺음도 빈 대화로 부르지 않게 된다
  await tx
    .update(attempts)
    .set({ aiFeedback: { state: "skipped" }, status: "done" })
    .where(eq(attempts.clientAttemptId, talkClosingAttemptId(sessionId)));
  // 활동 번호 0 은 앱의 표지 행(끝맺음 · 입구 · 힌트 · 비교)이다. 힌트 표지의 낱말 목록만 비운다
  const marks = await tx
    .select({ id: attempts.id, input: attempts.input })
    .from(attempts)
    .where(
      and(
        eq(attempts.sessionId, sessionId),
        eq(attempts.activityNo, TALK_CLOSING_ACTIVITY_NO),
      ),
    );
  for (const { id, input } of marks) {
    const mark = ChatHintMarkSchema.safeParse(input);
    if (mark.data?.rangeOut === undefined) continue;
    const { rangeOut: _, ...rest } = mark.data;
    await tx.update(attempts).set({ input: rest }).where(eq(attempts.id, id));
  }
  const tried = await tx
    .select({ id: attempts.id, input: attempts.input })
    .from(attempts)
    .where(
      and(
        eq(attempts.sessionId, sessionId),
        ne(attempts.activityNo, TALK_CLOSING_ACTIVITY_NO),
      ),
    );
  for (const { id, input } of tried)
    await tx
      .update(attempts)
      .set({ input: eraseAttemptText(input) })
      .where(eq(attempts.id, id));
}

/**
 * 따라 말하기 시도에서 글만 비운다(낱말 · 자리 · 실패 수 · 건너뜀 · 듣기 기록은 남는다). 들린 글은 발화 수를 알 수 있게 빈 글로 바꾼다. 정리와 한 번
 * 더의 목표 글은 이 대화에서 선생님이 한 말이라 함께 비우고, 짧은 준비의 목표 글은 수업 카드의 것이라 둔다.
 */
function eraseAttemptText(raw: unknown): TalkAttemptInput | null {
  const input = parseTalkAttemptInput(raw);
  // 꼴을 읽을 수 없는 옛 값은 글이 어디에 있는지 몰라 통째로 비운다
  if (input === undefined) return null;
  switch (input.kind) {
    case "talk-start":
    case "talk-closing":
      return input;
    case "talk-prep":
    case "talk-floor":
      return { ...input, heard: input.heard.map(() => "") };
    case "talk-wrapup":
    case "talk-again":
      return { ...input, target: "", heard: input.heard.map(() => "") };
  }
}

/**
 * 이야기 방식 판정 기록에서 선생님의 문장과 AI 가 골라낸 아이의 낱말을 비운다(갈래 · 앱이 확인한 단원 단어 · 셈은 남는다). 아직 기다리는 평가는 판정 없음으로 닫는다 — 늦게 온 평가 값은
 * 기다림인 행에만 쓰이므로 지운 대화에 글이 다시 들어오지 않는다.
 */
function eraseJudgeText(value: unknown) {
  const judge = readChatJudge(value);
  if (judge === null) return null;
  const { legacy } = judge;
  return {
    ...judge,
    legacy: {
      ...legacy,
      status: legacy.status === "waiting" ? ("failed" as const) : legacy.status,
      output: legacy.output && {
        ...legacy.output,
        model_sentence: "",
        child_used_on_own: [],
      },
    },
  };
}
