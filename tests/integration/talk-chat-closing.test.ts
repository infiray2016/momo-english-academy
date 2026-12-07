// 회화 이야기 방식(talk.lead_mode 'chat', intent 2026-11-13-회화-대화-구조-R plan 묶음 S2)의 닫는 길 통합 시험(15절 AC-27i · AC-27u).
// (1) 닫는 세 길(정리 끝 · 중단 · 30분 닫힘)에서 남은 '기다림' 아이 행의 평가를 한 번 부르고 비교 표지 행을 쓴다. 그 일은 닫는 응답 뒤에 돌고, 실패해도
//     닫힘(정리 토막 · 끝맺음 기록)은 그대로다. 끝맺음의 보낸 메시지 지우기는 기존 두 방식과 같이 끝맺음 결과와 한 거래다(평가를 기다리지 않음 —
//     fix 1 I-3). 'AI 쉬는 중'이면 평가를 부르지 않고 기다림으로 남긴 채 비교 표지 행만 쓴다(M-1). 판정 맥락의 단원 단어는 턴 길과 같은 단계 맥락의
//     값이라 닫은 뒤의 다시 세기가 앞 차례의 판정 기록을 바꾸지 않는다(I-2).
// (2) 끝맺음 턴의 입력은 지금 길 그대로 대화 기록의 짝(아이 행의 보낸 사용자 메시지 · 다음 선생님 행의 기록 글)이고, 조용함 행은 '누르지 않음' 입력
//     줄로 들어가며 입구로 연 선생님 차례의 말(수업 첫 말 · 짧은 준비 뒤 돌아옴)은 짝에 들지 않는다. 그 꼴로 끝맺음 응답 검증 · 끝인사 검사를 지난다.
// (3) 회화 수업 다듬기 묶음 B3(13절 C258 — AC-29c ~ AC-29g · AC-N36 · AC-N38): 이야기 방식 수업은 그만하기 · 쉬는 중 닫기 뒤 되짚을 말이 빈 목록이고
//     마무리 자료 · 닫는 줄에 farewellOnly 표지와 카드 끝인사가 실린다(끝맺음 턴을 기다리지 않음). 오늘 만난 단어는 대화에 나온 것만이고, 평가 ·
//     비교 표지 · 대화 요약 · '말했다' 기록은 지금과 같다(고정 표본 tests/fixtures/talk-chat-lesson-1207 — 지어낸 대화).
// 이야기 방식의 턴 길(묶음 S1)을 거치지 않고 행을 바로 넣는다(턴 길이 쓰는 꼴 — 아이 행 첫 chat_judge 는 기다림 · 부르지 않음). 수업 상태 읽기가 조용함
// 행을 거르는 것은 묶음 S1 몫이다. 공용 재료(talk-fixture.ts)는 고치지 않는다. 이 기기에서는 돌지 않고 CI 가 돌린다.
import { readFileSync } from "node:fs";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TALK_CHAT_EVAL_SYSTEM } from "@/core/ai/calls/talk-chat-eval";
import { TALK_LEAD_TEXT_L3U1 } from "@/core/ai/calls/talk-lead";
import { parseTalkAttemptInput } from "@/core/conversation/attempt";
import { chatJudgesOf, readChatJudge } from "@/core/conversation/chat-judge";
import { talkMoveOf } from "@/core/conversation/move";
import { farewellOf } from "@/core/conversation/wrap-up";
import { TalkLessonSchema } from "@/core/seed/schema/lesson";
import { lessons, vocab } from "@/db/schema/content";
import {
  attempts,
  sessions,
  talkSummaries,
  talkTurns,
  unitProgress,
  vocabProgress,
} from "@/db/schema/learning";
import { aiCalls } from "@/db/schema/operations";
import { insertAiCall } from "@/server/ai/store";
import {
  chooseLessonMoreTalk,
  closeIdleTalks,
  leaveTalkLesson,
  loadTalkLessonView,
  readTalkLessonWrap,
  saveLessonFollowAlong,
  stopTalkLesson,
  talkClosingStatus,
} from "@/server/conversation";
import {
  ChatCompareMarkSchema,
  chatCompareAttemptId,
  chatJudgeRowsOf,
  runChatEval,
} from "@/server/conversation/chat-eval";
import {
  chatJudgeContextFrom,
  readChatUnitWords,
} from "@/server/conversation/chat-unit-words";
import type { TalkLessonLine } from "@/server/conversation/lesson-turn";
import {
  readTalkAnyState,
  type TalkLessonState,
} from "@/server/conversation/state";
import { runTalkTurnRequest } from "@/server/conversation/turn";
import type { Db } from "@/server/db";
import { levelContextOf } from "@/server/session/ai-context";
import { messageBody } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import { chatOpenBody, chatSayBody } from "./talk-chat-requests";
import {
  CLOSING_MARK,
  capAtCurrentCalls,
  harnessOf,
  lessonClosingRule,
  MS_PER_MINUTE,
  NOW,
  requestsOf,
  resetHousehold,
  setHouseholdSetting,
  setupTalkDb,
  type TalkDb,
  type TalkHarness,
} from "./talk-fixture";

const EVAL_MODEL = TEST_SETTINGS["ai.model.talk_chat_eval"].value;
/** 평가 호출 요청을 가르는 글(평가 안내문 첫머리). */
const EVAL_MARK = TALK_CHAT_EVAL_SYSTEM.slice(0, 40);
const EVAL_OUT = {
  reading: "clear_answer",
  teacher_move: "react_and_follow_up",
  model_sentence: "",
  child_used_on_own: [],
};
const QUIET_LINE = "(The child did not press the talk button.)";

let talk: TalkDb;
let db: Db;
let h: TalkHarness;
let lessonId: string;
let revision: number;

beforeAll(async () => {
  talk = await setupTalkDb();
  db = talk.db;
  const rows = await db
    .select()
    .from(lessons)
    .where(
      and(eq(lessons.area, "talk"), eq(lessons.level, 1), eq(lessons.unit, 1)),
    );
  const first = rows.find((r) => r.kind === "assigned" && r.lessonNo === 1);
  if (!first) throw new Error("회화 1단계 단원 1 수업 1 이 없다");
  lessonId = first.id;
  revision = first.revision;
});

afterAll(async () => {
  await talk?.testDb.drop();
});

beforeEach(async () => {
  h = harnessOf(db);
  await setHouseholdSetting(db, "talk.lead_mode", "chat");
});

// ── 도우미(이 파일 몫) ──────────────────────────────────────────────

/** 이야기 방식으로 연 세션(처음 스냅숏 chat, 행 없음). */
async function chatSession(
  segment: "greeting" | "talk" = "talk",
): Promise<{ profileId: string; sessionId: string }> {
  const profileId = await resetHousehold(db, 1);
  const [session] = await db
    .insert(sessions)
    .values({
      profileId,
      area: "talk",
      level: 1,
      unit: 1,
      lessonId,
      kind: "regular",
      status: "in_progress",
      startedAt: NOW,
      seedRevision: revision,
      seedCorrection: 0,
    })
    .returning({ id: sessions.id });
  if (!session) throw new Error("세션을 넣지 못했다");
  await loadTalkLessonView(
    { sessionId: session.id },
    { ...h.deps(), leadText: () => TALK_LEAD_TEXT_L3U1 },
  );
  await db
    .update(sessions)
    .set({ talkSegment: segment })
    .where(eq(sessions.id, session.id));
  return { profileId, sessionId: session.id };
}

const sayJson = (say: string) =>
  JSON.stringify({ listen_sentence: "", say, say_ko: "", wrap_up: false });

type Turn =
  | {
      teacher: string;
      /** 입구로 연 차례면 그 사용자 메시지(선생님 행에 둔다 — 턴 길의 꼴). */
      entry?: string;
      kind?: "ai" | "first_question" | "closing_slot";
    }
  | { child: string }
  | { quiet: true };

/** 행을 차례대로 넣고 아이 행의 첫 chat_judge(기다림 · 부르지 않음)를 쓴다. 아이 행 id 를 차례대로 돌려준다. */
async function seed(
  sessionId: string,
  segment: "greeting" | "talk",
  turns: Turn[],
  recordedAt = NOW,
): Promise<string[]> {
  const values = turns.map((turn, i) => {
    const base = { sessionId, turnNo: i + 1, segment, recordedAt };
    if ("teacher" in turn)
      return {
        ...base,
        speaker: "tori" as const,
        text: turn.teacher,
        toriRewrite: sayJson(turn.teacher),
        sentUserMessage: turn.entry ?? null,
        move: talkMoveOf({
          kind: turn.kind ?? "ai",
          chat: { level: {}, madeUp: [], facts: [], run: 0 },
        }),
      };
    if ("quiet" in turn)
      return {
        ...base,
        speaker: "child" as const,
        text: null,
        inputMode: "quiet" as const,
        clientAttemptId: `quiet-${sessionId}-${i}`,
        sentUserMessage: QUIET_LINE,
      };
    return {
      ...base,
      speaker: "child" as const,
      text: turn.child,
      inputMode: "speech" as const,
      clientAttemptId: `child-${sessionId}-${i}`,
      sentUserMessage: `Child (speech-to-text): "${turn.child}"`,
    };
  });
  await db.insert(talkTurns).values(values);
  const rows = await rowsOf(sessionId);
  const judged = chatJudgeRowsOf(rows, { band: "1-3" }, undefined, []);
  const any = await readTalkAnyState(db, {
    sessionId,
    profileId: (await profileOf(sessionId)) ?? "",
    at: NOW,
  });
  if (any?.kind !== "new") throw new Error("새 꼴 상태가 아니다");
  for (const { row, judge } of chatJudgesOf(
    judged.rows,
    await turnCtxOf(any.state),
  ))
    await db
      .update(talkTurns)
      .set({ chatJudge: judge })
      .where(eq(talkTurns.id, judged.ids[row] ?? ""));
  return rows.filter((r) => r.speaker === "child").map((r) => r.id);
}

/** 턴 길과 같은 출처의 판정 맥락(단계 맥락의 단원 단어 — spec 표 85줄 · 검토 I-2). 동음이의어는 시험 의존과 같은 빈 목록. */
async function turnCtxOf(state: TalkLessonState) {
  const level = await levelContextOf(
    {
      area: "talk",
      level: state.level,
      unit: state.unit,
      revision: state.session.seedRevision ?? state.lessonRow.revision,
    },
    { db },
  );
  // 턴 길 · 닫기 · 힌트 액션이 같은 단원 낱말 재료(단계 맥락의 단원 단어 · 그 낱말의 원형 표)를 쓴다(fix 2 — 13절 C243 보완 6 (5))
  return chatJudgeContextFrom(
    state,
    await readChatUnitWords(db, level.unitWords),
    [],
  );
}

async function stateOf(sessionId: string): Promise<TalkLessonState> {
  const any = await readTalkAnyState(db, {
    sessionId,
    profileId: (await profileOf(sessionId)) ?? "",
    at: NOW,
  });
  if (any?.kind !== "new") throw new Error("새 꼴 상태가 아니다");
  return any.state;
}

/** 오늘 호출 하나를 남기고 하루 안전 상한을 그 수로 둔다('AI 쉬는 중' — 1-가 C80). */
async function restToday(profileId: string) {
  await insertAiCall(db, {
    profileId,
    sessionId: null,
    calledAt: NOW,
    learningDay: "2026-10-22",
    purpose: "talk_turn",
    requestedModel: "claude-sonnet-5-5",
    answeredModel: null,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    costUsd: "0.000000",
    priceMissing: false,
    latencyMs: null,
    status: "error",
    errorCode: null,
  });
  await capAtCurrentCalls(db, profileId);
}

async function rowsOf(sessionId: string) {
  return db
    .select()
    .from(talkTurns)
    .where(eq(talkTurns.sessionId, sessionId))
    .orderBy(talkTurns.turnNo);
}

async function profileOf(sessionId: string) {
  const [row] = await db
    .select({ profileId: sessions.profileId })
    .from(sessions)
    .where(eq(sessions.id, sessionId));
  return row?.profileId;
}

async function compareOf(sessionId: string) {
  const [row] = await db
    .select({ input: attempts.input })
    .from(attempts)
    .where(eq(attempts.clientAttemptId, chatCompareAttemptId(sessionId)));
  return row ? ChatCompareMarkSchema.parse(row.input) : null;
}

async function legacyStatusesOf(sessionId: string) {
  return (await rowsOf(sessionId))
    .filter((r) => r.speaker === "child")
    .map((r) => readChatJudge(r.chatJudge)?.legacy.status ?? null);
}

async function evalCallsOf(profileId: string) {
  return (
    await db
      .select({ purpose: aiCalls.purpose })
      .from(aiCalls)
      .where(eq(aiCalls.profileId, profileId))
  ).filter((r) => r.purpose === "talk_chat_eval").length;
}

const evalRule = (times: number) => ({
  when: { bodyIncludes: EVAL_MARK },
  reply: {
    kind: "message" as const,
    body: messageBody({ model: EVAL_MODEL, json: EVAL_OUT }),
  },
  times,
});

/** 대화 두 차례 뒤 마무리 물음까지(아이 말 둘이 평가 기다림). */
const TALK_TO_CLOSING: Turn[] = [
  { teacher: "Where do you go on weekends?" },
  { child: "I go to the beach." },
  { teacher: "Nice! What do you see there?" },
  { child: "I see the sea." },
  { teacher: "Great talk! Do you want to talk more?", kind: "closing_slot" },
];

// ── 닫는 세 길(AC-27i) ──────────────────────────────────────────────

describe("AC-27i 닫는 세 길에서 남은 평가를 한 번 부르고 비교 표지 행을 쓴다(묶음 S2)", () => {
  it("AC-27i 정리 끝(마무리 물음의 그만하기): 닫는 응답 뒤에 남은 기다림 평가 둘을 부르고 비교 표지 행을 쓴다", async () => {
    const { profileId, sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    expect(await legacyStatusesOf(sessionId)).toEqual(["waiting", "waiting"]);
    h.fake.push(evalRule(2));
    h.fake.push(lessonClosingRule());
    const out = await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    expect(out.ok).toBe(true);
    // 닫는 응답은 평가를 기다리지 않는다(응답 뒤 작업)
    expect(await evalCallsOf(profileId)).toBe(0);
    expect(await compareOf(sessionId)).toBeNull();
    await h.runTasks();
    expect(await evalCallsOf(profileId)).toBe(2);
    expect(await legacyStatusesOf(sessionId)).toEqual(["done", "done"]);
    const mark = await compareOf(sessionId);
    expect(mark?.summary.counts).toMatchObject({ done: 2, waiting: 0 });
    // 끝맺음도 그대로 돌고, 보낸 메시지는 끝맺음 결과와 한 거래에서 지워진다
    expect(requestsOf(h, CLOSING_MARK)).toBe(1);
    expect(
      (await rowsOf(sessionId)).every(
        (r) => r.sentUserMessage === null && r.toriRewrite === null,
      ),
    ).toBe(true);
    // 다시 닫혀도(이미 닫힘) 평가를 다시 부르지 않는다
    expect(
      (await stopTalkLesson({ sessionId, confirmed: false }, h.deps())).ok,
    ).toBe(false);
    await h.runTasks();
    expect(await evalCallsOf(profileId)).toBe(2);
  });

  it("AC-27i 중단(참여가 거의 없어 확인 뒤 그만두기)도 남은 평가와 비교 표지 행을 쓴다", async () => {
    const { profileId, sessionId } = await chatSession("greeting");
    await seed(sessionId, "greeting", [
      { teacher: "Good evening! How was your day?" },
      { child: "Good." },
      { teacher: "Nice!" },
    ]);
    h.fake.push(evalRule(1));
    h.fake.push(lessonClosingRule());
    expect(
      await stopTalkLesson({ sessionId, confirmed: false }, h.deps()),
    ).toEqual({ ok: false, reason: "needs_confirm" });
    const out = await stopTalkLesson({ sessionId, confirmed: true }, h.deps());
    expect(out.ok && out.wrap.aborted).toBe(true);
    await h.runTasks();
    expect(await evalCallsOf(profileId)).toBe(1);
    expect((await compareOf(sessionId))?.summary.counts.done).toBe(1);
  });

  it("AC-27i 30분 닫힘(홈 진입 정리): 정리로 닫기 전에 남은 평가를 부르고 비교 표지 행을 쓴다", async () => {
    const { profileId, sessionId } = await chatSession();
    const longAgo = new Date(
      NOW.getTime() -
        (TEST_SETTINGS["talk.idle_close_minutes"].value + 5) * MS_PER_MINUTE,
    );
    await seed(sessionId, "talk", TALK_TO_CLOSING, longAgo);
    // 마무리 물음에 답해 참여 완료 뒤 '더 이야기하기'로 남은 수업(완료 · 정리 전)
    await db
      .update(sessions)
      .set({ status: "completed", completedAt: longAgo })
      .where(eq(sessions.id, sessionId));
    h.fake.push(evalRule(2));
    h.fake.push(lessonClosingRule());
    await closeIdleTalks({ profileId, at: NOW }, h.deps());
    expect(await evalCallsOf(profileId)).toBe(2);
    expect((await compareOf(sessionId))?.summary.counts.done).toBe(2);
    const [row] = await db
      .select({ segment: sessions.talkSegment })
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    expect(row?.segment).toBe("wrap_up");
  });

  it("AC-27i 평가 호출이 실패해도 닫힘은 그대로이고, 판정 없음으로 남아 표지 행이 그 수를 센다", async () => {
    const { sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    h.fake.push({
      when: { bodyIncludes: EVAL_MARK },
      reply: { kind: "network-error" },
    });
    h.fake.push(lessonClosingRule());
    const out = await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    expect(out.ok).toBe(true);
    await h.runTasks();
    const [row] = await db
      .select({ segment: sessions.talkSegment, status: sessions.status })
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    expect(row).toEqual({ segment: "wrap_up", status: "completed" });
    expect(await legacyStatusesOf(sessionId)).toEqual(["failed", "failed"]);
    expect((await compareOf(sessionId))?.summary.counts).toMatchObject({
      done: 0,
      failed: 2,
    });
    expect((await talkClosingStatus({ sessionId }, h.deps())).state).toBe(
      "ready",
    );
  });

  it("AC-27i 보낸 메시지 지우기는 끝맺음 결과와 한 거래다 — 끝맺음이 옴이 된 때 평가가 아직 도는 중이어도 원문이 이미 지워져 있다", async () => {
    const { profileId, sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    // 평가 응답은 늦게(5초), 끝맺음은 바로. 옴을 기다리는 기한(4초)을 평가 지연보다 짧게 묶어, 옴이 보인 때 평가가 아직 끝나지 않았음이
    // 시각으로 서게 한다(재검토 rev-chat-s2-2 N-4 — 기한을 넘기면 거짓 실패일 뿐 거짓 통과는 없음)
    h.fake.push({
      when: { bodyIncludes: EVAL_MARK },
      reply: {
        kind: "message",
        body: messageBody({ model: EVAL_MODEL, json: EVAL_OUT }),
        delayMs: 5_000,
      },
      times: 2,
    });
    h.fake.push(lessonClosingRule());
    await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    const run = h.runTasks();
    const deadline = Date.now() + 4_000;
    let ready = false;
    while (!ready && Date.now() < deadline) {
      ready =
        (await talkClosingStatus({ sessionId }, h.deps())).state === "ready";
      if (!ready) await new Promise((r) => setTimeout(r, 20));
    }
    expect(ready).toBe(true);
    // 끝맺음이 보이는 그때 평가는 아직 끝나지 않았고(호출 기록 없음), 원문은 이미 지워졌다
    expect(await evalCallsOf(profileId)).toBe(0);
    expect(
      (await rowsOf(sessionId)).every(
        (r) => r.sentUserMessage === null && r.toriRewrite === null,
      ),
    ).toBe(true);
    await run;
    expect(await evalCallsOf(profileId)).toBe(2);
    expect((await compareOf(sessionId))?.summary.counts.done).toBe(2);
  });

  it("AC-27i 닫을 때의 다시 세기는 앞 차례의 판정 기록을 바꾸지 않는다(판정 맥락의 단원 단어가 턴 길과 같은 출처)", async () => {
    const { profileId, sessionId } = await chatSession();
    // 단원 규격에는 있고 이 수업의 단원 단어에는 없는 낱말을 아이가 말한다(두 출처가 다르면 앱 판정이 갈린다)
    const state0 = await stateOf(sessionId);
    const ctx0 = await turnCtxOf(state0);
    const lessonWords = TalkLessonSchema.parse(
      state0.lessonRow.content,
    ).unitWords;
    const extra = ctx0.unitWords.find((w) => !lessonWords.includes(w));
    expect(extra).toBeDefined();
    const ids = await seed(sessionId, "talk", [
      { teacher: "What do you like?" },
      { child: `I like ${extra}.` },
      { teacher: "Nice! What else?" },
      { child: "I see the sea." },
      {
        teacher: "Great talk! Do you want to talk more?",
        kind: "closing_slot",
      },
    ]);
    // 첫 아이 차례는 턴 중에 평가가 끝났다(응답 뒤 작업 — 턴 길과 같은 맥락)
    h.fake.push(evalRule(1));
    await runChatEval(
      {
        profileId,
        sessionId,
        level: 1,
        sentenceMaxWords: 5,
        contextTurns: TEST_SETTINGS["talk.chat_eval_context_turns"].value,
        ctx: await turnCtxOf(await stateOf(sessionId)),
        childRowId: ids[0] ?? "",
      },
      { db, clock: () => NOW, ...h.deps().ai },
    );
    const before = (await rowsOf(sessionId)).find((r) => r.id === ids[0]);
    expect(readChatJudge(before?.chatJudge)?.legacy.status).toBe("done");
    // 가르는 낱말을 턴 길의 맥락이 실제로 단원 단어로 셌다(그래야 다른 출처의 맥락이면 갈림 — 재검토 rev-chat-s2-2 N-3)
    expect(
      readChatJudge(before?.chatJudge)?.app.words.map((w) => w.word),
    ).toContain(extra);
    h.fake.push(evalRule(1));
    h.fake.push(lessonClosingRule());
    await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    await h.runTasks();
    const after = (await rowsOf(sessionId)).find((r) => r.id === ids[0]);
    expect(after?.chatJudge).toEqual(before?.chatJudge);
    expect(await legacyStatusesOf(sessionId)).toEqual(["done", "done"]);
  });

  it("AC-27i 'AI 쉬는 중'인 날 닫으면 평가를 부르지 않고 기다림으로 남긴 채 비교 표지 행만 쓴다", async () => {
    const { profileId, sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    await restToday(profileId);
    h.fake.push(evalRule(2));
    const out = await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    expect(out.ok).toBe(true);
    await h.runTasks();
    expect(await evalCallsOf(profileId)).toBe(0);
    expect(h.fake.requests.some((r) => r.bodyText.includes(EVAL_MARK))).toBe(
      false,
    );
    expect(await legacyStatusesOf(sessionId)).toEqual(["waiting", "waiting"]);
    expect((await compareOf(sessionId))?.summary.counts).toMatchObject({
      done: 0,
      failed: 0,
      waiting: 2,
    });
  });

  it("AC-27i 단계 맥락에는 있고 수업 단원 단어에는 없는 낱말의 다른 꼴을 아이가 말하면, 닫은 뒤의 판정도 그 단원 단어로 센다(원형 표가 단계 맥락의 낱말로 만든 것)", async () => {
    const { sessionId } = await chatSession();
    const state0 = await stateOf(sessionId);
    const level = await levelContextOf(
      {
        area: "talk",
        level: state0.level,
        unit: state0.unit,
        revision: state0.session.seedRevision ?? state0.lessonRow.revision,
      },
      { db },
    );
    const lessonWords = TalkLessonSchema.parse(
      state0.lessonRow.content,
    ).unitWords;
    // 단계 맥락에만 있는 낱말 가운데 낱말과 다른 꼴(forms)이 있는 것
    const rows = await db
      .select({ word: vocab.word, forms: vocab.forms })
      .from(vocab);
    const pick = rows.find(
      (r) =>
        level.unitWords.includes(r.word) &&
        !lessonWords.includes(r.word) &&
        Array.isArray(r.forms) &&
        r.forms.some((f) => typeof f === "string" && f !== r.word),
    );
    expect(pick).toBeDefined();
    const forms = Array.isArray(pick?.forms) ? (pick.forms as string[]) : [];
    const form = forms.find((f) => f !== pick?.word) ?? "";
    expect(state0.lemmaOf(form)).toBeUndefined();
    const ids = await seed(sessionId, "talk", [
      { teacher: "What did you do yesterday?" },
      { child: `I like ${form} so much.` },
      {
        teacher: "Great talk! Do you want to talk more?",
        kind: "closing_slot",
      },
    ]);
    const wordsOf = async () =>
      readChatJudge(
        (await rowsOf(sessionId)).find((r) => r.id === ids[0])?.chatJudge,
      )?.app.words.map((w) => w.word) ?? [];
    expect(await wordsOf()).toContain(pick?.word);
    h.fake.push(evalRule(1));
    h.fake.push(lessonClosingRule());
    await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    await h.runTasks();
    expect(await legacyStatusesOf(sessionId)).toEqual(["done"]);
    expect(await wordsOf()).toContain(pick?.word);
  });

  it("AC-27i '홈'(참여 완료 뒤 더 이야기하는 중에 떠남)도 정리로 닫고 남은 평가 · 비교 표지 행 · 끝맺음을 부른다", async () => {
    const { profileId, sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    expect((await chooseLessonMoreTalk({ sessionId }, h.deps())).ok).toBe(true);
    h.fake.push(evalRule(2));
    h.fake.push(lessonClosingRule());
    const out = await leaveTalkLesson({ sessionId }, h.deps());
    expect(out).toMatchObject({ ok: true, closed: true });
    await h.runTasks();
    expect(await evalCallsOf(profileId)).toBe(2);
    expect((await compareOf(sessionId))?.summary.counts.done).toBe(2);
    expect(requestsOf(h, CLOSING_MARK)).toBe(1);
  });

  it("AC-27i 기존 방식 수업의 닫기는 평가를 부르지 않고 비교 표지 행도 없다", async () => {
    await setHouseholdSetting(db, "talk.lead_mode", "app");
    const { profileId, sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    h.fake.push(lessonClosingRule());
    await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    await h.runTasks();
    expect(await evalCallsOf(profileId)).toBe(0);
    expect(await compareOf(sessionId)).toBeNull();
    expect(h.fake.requests.every((r) => !r.bodyText.includes(EVAL_MARK))).toBe(
      true,
    );
  });
});

// ── 끝맺음 턴의 입력(AC-27u) ─────────────────────────────────────────

describe("AC-27u 이야기 방식 수업의 끝맺음 턴 입력(지금 길 그대로의 대화 기록 짝)", () => {
  const START_SAY = "Good evening! It is a quiet Sunday.";
  const BACK_SAY = "Welcome back from the word game!";

  it("AC-27u 끝맺음 history 에 입구 차례의 말이 없음", async () => {
    const { sessionId } = await chatSession();
    await seed(sessionId, "talk", [
      {
        teacher: START_SAY,
        entry: "(The chat starts now. It is Sunday evening.) Say hello.",
      },
      { child: "I went to the beach." },
      { teacher: "Wow, the beach! What did you see?" },
      { quiet: true },
      { teacher: "I saw a big shell once." },
      {
        teacher: BACK_SAY,
        entry: "(The child is back from a short word practice in the app.)",
      },
      { child: "I like shells." },
      { teacher: "Me too! Do you want to talk more?", kind: "closing_slot" },
    ]);
    h.fake.push(evalRule(2));
    h.fake.push(lessonClosingRule({ farewell: "Bye! See you soon." }));
    await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    await h.runTasks();
    const closing = h.fake.requests.find((r) =>
      r.bodyText.includes(CLOSING_MARK),
    );
    expect(closing).toBeDefined();
    const body = closing?.bodyText ?? "";
    // 아이 행의 보낸 사용자 메시지 · 다음 선생님 행의 기록 글 짝(조용함 행은 '누르지 않음' 입력 줄로 듦)
    expect(body).toContain("I went to the beach.");
    expect(body).toContain("Wow, the beach! What did you see?");
    expect(body).toContain("did not press the talk button");
    expect(body).toContain("I saw a big shell once.");
    expect(body).toContain("I like shells.");
    // 입구로 연 선생님 차례(수업 첫 말 · 짧은 준비 뒤 돌아옴)의 말은 짝에 들지 않는다
    expect(body).not.toContain(START_SAY);
    expect(body).not.toContain(BACK_SAY);
    // 그 꼴로 끝맺음 응답 검증 · 끝인사 검사를 지난다(아이 이름 칸 없음)
    expect(await talkClosingStatus({ sessionId }, h.deps())).toMatchObject({
      state: "ready",
      farewell: { en: "Bye! See you soon." },
    });
    expect(body).not.toContain("Momo");
  });
});

// ── 정리 빼기 · 마무리 자료(회화 수업 다듬기 묶음 B3 — 13절 C258) ─────────────────────────

/** 이야기 방식 수업의 단계를 바꾼다(시험 시드는 회화 1단계뿐이라, 처음 스냅숏을 연 뒤 세션 단계만 3 · 4 로 둔다 — 상태는 세션 행의 단계로 읽음). */
async function atLevel(sessionId: string, level: number) {
  await db.update(sessions).set({ level }).where(eq(sessions.id, sessionId));
}

/** 그만하기(참여가 적어 확인이 필요하면 확인 뒤 그만두기). */
async function stopNow(sessionId: string) {
  const first = await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
  if (first.ok || first.reason !== "needs_confirm") return first;
  return stopTalkLesson({ sessionId, confirmed: true }, h.deps());
}

/** 카드 끝인사(끝맺음 결과 없이 고른 끝인사 — 화면이 곧바로 보이는 글). */
function cardFarewellOf(state: TalkLessonState) {
  const { source: _source, ...line } = farewellOf({
    closing: null,
    card: state.card,
    koMeaning: state.spec.koMeaning,
  });
  return line;
}

/** 그 수업의 따라 말하기 시도 행 수(짧은 준비 talk-prep · 정리 talk-wrapup). */
async function followAttemptsOf(sessionId: string) {
  const rows = await db
    .select({ input: attempts.input })
    .from(attempts)
    .where(eq(attempts.sessionId, sessionId));
  const kinds = rows.map((r) => parseTalkAttemptInput(r.input)?.kind);
  return {
    "talk-prep": kinds.filter((k) => k === "talk-prep").length,
    "talk-wrapup": kinds.filter((k) => k === "talk-wrapup").length,
  };
}

async function summariesOf(sessionId: string) {
  return (
    await db
      .select({ summary: talkSummaries.summary })
      .from(talkSummaries)
      .where(eq(talkSummaries.sessionId, sessionId))
  ).map((r) => r.summary);
}

/** 턴 요청 하나를 돌려 흘린 줄을 모은다(이야기 방식 주제 재료는 의존으로). */
async function turnLines(body: Record<string, unknown>) {
  const lines: TalkLessonLine[] = [];
  await runTalkTurnRequest(body, {
    ...h.deps(),
    write: (line) => lines.push(line),
    chatTopic: () => "weekends and nature",
  });
  return lines;
}

/** 참여 완료 뒤 더 이야기하는 중인 대화(마지막 행이 선생님의 보통 차례 — 아이 차례가 열림). */
const TALK_AFTER_COMPLETE: Turn[] = [
  { teacher: "Where do you go on weekends?" },
  { child: "I go to the beach." },
  { teacher: "Nice! What do you see there?" },
];

describe("AC-29c 이야기 방식 수업의 그만하기는 정리(되짚을 말 · 따라 말하기) 없이 끝인사 뒤 마무리 장(묶음 B3)", () => {
  it("AC-29c 3단계 · 4단계 이야기 방식 수업의 그만하기: 마무리 자료의 되짚을 말이 빈 목록이고 farewellOnly 표지가 실리며, 정리 따라 말하기는 받지 않아 talk-wrapup 시도 행이 0 이다", async () => {
    for (const level of [3, 4]) {
      const { sessionId } = await chatSession();
      // 행과 첫 판정은 1단계 맥락으로 넣고(시험 시드의 단계 맥락은 1단계뿐) 닫기 앞에 단계를 바꾼다. 응답 뒤 작업(평가 · 끝맺음)은 이 시험의 몫이
      // 아니라 돌리지 않는다(다음 시험의 하네스는 새로 만든다)
      await seed(sessionId, "talk", TALK_TO_CLOSING);
      await atLevel(sessionId, level);
      expect((await stateOf(sessionId)).level).toBe(level);
      const out = await stopNow(sessionId);
      if (!out.ok) throw new Error(`그만하기 실패: ${out.reason}`);
      expect(out.wrap.lines).toEqual([]);
      expect(out.wrap.farewellOnly).toBe(true);
      // 정리 토막의 따라 말하기는 되짚을 말이 없어 받지 않는다(화면이 보내도 invalid)
      expect(
        await saveLessonFollowAlong(
          {
            sessionId,
            clientAttemptId: `wrap-${sessionId}`,
            segment: "wrap_up",
            index: 0,
            target: "We go to the lake.",
            heard: ["We go to the lake."],
            failures: 0,
          },
          h.deps(),
        ),
      ).toEqual({ ok: false, reason: "invalid" });
      expect(await followAttemptsOf(sessionId)).toEqual({
        "talk-prep": 0,
        "talk-wrapup": 0,
      });
    }
  });

  it("AC-N36 기존 방식(app) 수업의 그만하기 마무리 자료는 지금 꼴 그대로다(되짚을 말 있음 · farewellOnly 칸 없음)", async () => {
    await setHouseholdSetting(db, "talk.lead_mode", "app");
    const { sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    h.fake.push(lessonClosingRule());
    const out = await stopNow(sessionId);
    if (!out.ok) throw new Error(`그만하기 실패: ${out.reason}`);
    expect(out.wrap.lines.length).toBeGreaterThan(0);
    expect("farewellOnly" in out.wrap).toBe(false);
    await h.runTasks();
  });
});

describe("AC-29d 이야기 방식 수업의 끝인사는 카드 끝인사이고 끝맺음 턴을 기다리지 않는다(묶음 B3)", () => {
  it("AC-29d 끝맺음 응답이 늦어도(다른 끝인사) 그만하기 응답의 끝인사는 카드 끝인사이고, 끝맺음은 응답 뒤에 돌아 대화 요약을 지금처럼 저장한다", async () => {
    const { profileId, sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    const expected = cardFarewellOf(await stateOf(sessionId));
    h.fake.push(evalRule(2));
    h.fake.push(
      lessonClosingRule(
        { farewell: "Bye! See you soon.", summary: "바닷가 이야기를 했어요." },
        { delayMs: 3_000 },
      ),
    );
    const out = await stopNow(sessionId);
    if (!out.ok) throw new Error(`그만하기 실패: ${out.reason}`);
    expect(out.wrap.farewell).toEqual(expected);
    expect(out.wrap.farewellOnly).toBe(true);
    // 응답은 끝맺음을 부르기 전에 돌아온다(응답 뒤 작업)
    expect(requestsOf(h, CLOSING_MARK)).toBe(0);
    await h.runTasks();
    expect(requestsOf(h, CLOSING_MARK)).toBe(1);
    expect(await summariesOf(sessionId)).toEqual(["바닷가 이야기를 했어요."]);
    expect(await evalCallsOf(profileId)).toBe(2);
    // 끝맺음 결과가 온 뒤에 다시 읽어도 마무리 자료의 끝인사는 카드 끝인사다(화면은 끝맺음 끝인사 칸을 쓰지 않는다)
    const wrap = await readTalkLessonWrap({ sessionId }, h.deps());
    expect(wrap.ok && wrap.wrap.farewell).toEqual(expected);
  });

  it("AC-29d 끝맺음 호출이 실패해도 그만하기 응답의 끝인사는 같은 카드 끝인사다", async () => {
    const { sessionId } = await chatSession();
    await seed(sessionId, "talk", TALK_TO_CLOSING);
    const expected = cardFarewellOf(await stateOf(sessionId));
    h.fake.push(evalRule(2));
    h.fake.push({
      when: { bodyIncludes: CLOSING_MARK },
      reply: { kind: "network-error" },
    });
    const out = await stopNow(sessionId);
    if (!out.ok) throw new Error(`그만하기 실패: ${out.reason}`);
    expect(out.wrap.farewell).toEqual(expected);
    expect(out.wrap.lines).toEqual([]);
    await h.runTasks();
  });

  it("AC-29d 확인 뒤 중단과 'AI 쉬는 중'의 그만하기도 같은 카드 끝인사 · 빈 되짚을 말 · farewellOnly 표지다", async () => {
    // 확인 뒤 중단(참여가 거의 없음)
    const aborted = await chatSession("greeting");
    await seed(aborted.sessionId, "greeting", [
      { teacher: "Good evening! How was your day?" },
      { child: "Good." },
      { teacher: "Nice!" },
    ]);
    const abortedFarewell = cardFarewellOf(await stateOf(aborted.sessionId));
    h.fake.push(evalRule(1));
    // 끝맺음 턴이 실제로 돌아 다른 끝인사를 내도 마무리 자료의 끝인사는 카드 끝인사로 남는지 본다(검토 m4)
    h.fake.push(lessonClosingRule({ farewell: "Bye! See you soon." }));
    expect(
      await stopTalkLesson(
        { sessionId: aborted.sessionId, confirmed: false },
        h.deps(),
      ),
    ).toEqual({ ok: false, reason: "needs_confirm" });
    const stopped = await stopTalkLesson(
      { sessionId: aborted.sessionId, confirmed: true },
      h.deps(),
    );
    if (!stopped.ok) throw new Error(`그만두기 실패: ${stopped.reason}`);
    expect(stopped.wrap).toMatchObject({
      aborted: true,
      lines: [],
      farewell: abortedFarewell,
      farewellOnly: true,
    });
    await h.runTasks();
    // 확인 뒤 중단은 쉬는 중이 아니면 지금 규칙대로 끝맺음 턴을 응답 뒤에서 한 번 부른다(closing.ts lessonClosingOf — 이 변경이 바꾸지 않는다).
    // 화면의 끝인사는 그 응답과 상관없이 위에서 본 카드 끝인사다
    expect(requestsOf(h, CLOSING_MARK)).toBe(1);
    const reread = await readTalkLessonWrap(
      { sessionId: aborted.sessionId },
      h.deps(),
    );
    if (!reread.ok) throw new Error(`마무리 자료 실패: ${reread.reason}`);
    expect(reread.wrap).toMatchObject({
      aborted: true,
      farewell: abortedFarewell,
      farewellOnly: true,
    });
    // 'AI 쉬는 중'인 날의 그만하기
    const resting = await chatSession();
    await seed(resting.sessionId, "talk", TALK_TO_CLOSING);
    await restToday(resting.profileId);
    const restingFarewell = cardFarewellOf(await stateOf(resting.sessionId));
    const out = await stopNow(resting.sessionId);
    if (!out.ok) throw new Error(`그만하기 실패: ${out.reason}`);
    expect(out.wrap).toMatchObject({
      lines: [],
      farewell: restingFarewell,
      farewellOnly: true,
    });
    await h.runTasks();
    // 쉬는 중의 그만하기는 끝맺음 턴을 부르지 않는다(위의 한 번에서 늘지 않음)
    expect(requestsOf(h, CLOSING_MARK)).toBe(1);
  });
});

describe("AC-29e 참여 완료 뒤 쉬는 중으로 닫힌 이야기 방식 수업은 끝인사 → 마무리 첫 장(묶음 B3)", () => {
  it("AC-29e 아이 차례 · 조용함 입구 모두 닫는 줄이 lines 빈 목록 · 카드 끝인사 · farewellOnly 이고, 닫힌 수업의 마무리 자료도 같은 표지 · 별(중단 아님)이다", async () => {
    for (const via of ["child", "quiet"] as const) {
      const { profileId, sessionId } = await chatSession();
      await seed(sessionId, "talk", TALK_AFTER_COMPLETE);
      await db
        .update(sessions)
        .set({ status: "completed", completedAt: NOW })
        .where(eq(sessions.id, sessionId));
      const expected = cardFarewellOf(await stateOf(sessionId));
      await restToday(profileId);
      const lines =
        via === "child"
          ? await turnLines(chatSayBody(sessionId, "I like cats."))
          : await turnLines(chatOpenBody(sessionId, "quiet"));
      expect(lines.at(-1), via).toEqual({
        t: "close",
        reason: "resting",
        lines: [],
        farewell: expected,
        farewellOnly: true,
      });
      await h.runTasks();
      const wrap = await readTalkLessonWrap({ sessionId }, h.deps());
      if (!wrap.ok) throw new Error(`마무리 자료 실패: ${wrap.reason}`);
      expect(wrap.wrap).toMatchObject({
        aborted: false,
        lines: [],
        farewell: expected,
        farewellOnly: true,
      });
    }
  });
});

describe("AC-29f 고정 표본(tests/fixtures/talk-chat-lesson-1207)의 이야기 방식 수업을 닫으면 대화 기록이 기대값과 같다(묶음 B3)", () => {
  type Fixture = {
    turns: Turn[];
    eval: Record<string, unknown>;
    closing: { farewell: string; farewell_ko: string; summary: string };
    expect: {
      childRows: { text: string; inputMode: string }[];
      legacy: string[];
      compare: { done: number; failed: number; waiting: number };
      summaries: string[];
      attempts: { "talk-prep": number; "talk-wrapup": number };
    };
  };
  const fixture = JSON.parse(
    readFileSync(
      `${process.cwd()}/tests/fixtures/talk-chat-lesson-1207/lesson.json`,
      "utf8",
    ),
  ) as Fixture;

  it("AC-29f 아이 행 · chat_judge(평가 끝남) · talk-chat-compare 표지 행 · talk_summaries 가 기대값이고 talk-prep · talk-wrapup 시도 행이 없다", async () => {
    const { sessionId } = await chatSession();
    await seed(sessionId, "talk", fixture.turns);
    h.fake.push({
      when: { bodyIncludes: EVAL_MARK },
      reply: {
        kind: "message" as const,
        body: messageBody({ model: EVAL_MODEL, json: fixture.eval }),
      },
      times: fixture.expect.legacy.length,
    });
    h.fake.push(lessonClosingRule(fixture.closing));
    const out = await stopNow(sessionId);
    if (!out.ok) throw new Error(`그만하기 실패: ${out.reason}`);
    await h.runTasks();
    const children = (await rowsOf(sessionId)).filter(
      (r) => r.speaker === "child",
    );
    expect(
      children.map((r) => ({ text: r.text, inputMode: r.inputMode })),
    ).toEqual(fixture.expect.childRows);
    expect(await legacyStatusesOf(sessionId)).toEqual(fixture.expect.legacy);
    expect((await compareOf(sessionId))?.summary.counts).toMatchObject(
      fixture.expect.compare,
    );
    expect(await summariesOf(sessionId)).toEqual(fixture.expect.summaries);
    expect(await followAttemptsOf(sessionId)).toEqual(fixture.expect.attempts);
  });
});

describe("AC-29g 이야기 방식 마무리 첫 장의 오늘 만난 단어는 이 대화에 나온 오늘 쓸 말만(묶음 B3)", () => {
  it("AC-29g 대화에 나온 오늘 쓸 말만 싣고(모두 inTalk 참), 하나도 나오지 않은 수업은 빈 목록이다", async () => {
    const { sessionId } = await chatSession();
    const today = (await stateOf(sessionId)).card.todayWords.map((w) => w.word);
    const used = today[0];
    if (used === undefined) throw new Error("오늘 쓸 말이 없는 수업이다");
    await seed(sessionId, "talk", [
      { teacher: "What do you like?" },
      { child: `I like ${used}.` },
      {
        teacher: "Great talk! Do you want to talk more?",
        kind: "closing_slot",
      },
    ]);
    h.fake.push(evalRule(1));
    h.fake.push(lessonClosingRule());
    const out = await stopNow(sessionId);
    if (!out.ok) throw new Error(`그만하기 실패: ${out.reason}`);
    expect(out.wrap.metWords.map((w) => w.word)).toContain(used);
    expect(out.wrap.metWords.every((w) => w.inTalk)).toBe(true);
    expect(out.wrap.metWords.every((w) => today.includes(w.word))).toBe(true);
    await h.runTasks();

    // 오늘 쓸 말이 하나도 나오지 않은 대화
    const quiet = await chatSession();
    const plain: Turn[] = [
      { teacher: "Hmm?" },
      { child: "Yes." },
      { teacher: "Okay.", kind: "closing_slot" },
    ];
    const plainTokens = new Set(
      plain
        .flatMap((t) =>
          "teacher" in t ? [t.teacher] : "child" in t ? [t.child] : [],
        )
        .join(" ")
        .toLowerCase()
        .split(/[^a-z']+/),
    );
    // 앞 조건: 이 대화의 낱말에 오늘 쓸 말이 없다(시험 시드가 바뀌면 여기서 먼저 알린다)
    expect(today.filter((w) => plainTokens.has(w.toLowerCase()))).toEqual([]);
    await seed(quiet.sessionId, "talk", plain);
    h.fake.push(evalRule(1));
    h.fake.push(lessonClosingRule());
    const none = await stopNow(quiet.sessionId);
    if (!none.ok) throw new Error(`그만하기 실패: ${none.reason}`);
    expect(none.wrap.metWords).toEqual([]);
    await h.runTasks();
  });
});

describe("AC-N38 이야기 방식 수업을 닫은 뒤의 '말했다' 기록은 이 변경 앞과 같은 규칙이다(묶음 B3)", () => {
  it("AC-N38 이미 말한 날이 있는 오늘 쓸 말을 아이가 다시 말하고 그만하기로 닫아도(평가 · 끝맺음까지) vocab_progress 의 said_days 와 단원 진행 판정이 닫기 앞과 같고, 수업은 참여 완료로 남는다", async () => {
    const { profileId, sessionId } = await chatSession();
    const today = (await stateOf(sessionId)).card.todayWords.map((w) => w.word);
    // 앞 조건: 오늘 쓸 말의 '말함' 행에 앞 학습일의 말한 날을 넣어 둔다(빈 표본으로 참이 되지 않게 — 검토 m1)
    const ids = await db
      .select({ id: vocab.id })
      .from(vocab)
      .where(inArray(vocab.word, today));
    expect(ids.length).toBeGreaterThan(0);
    await db
      .insert(vocabProgress)
      .values(
        ids.map(({ id }) => ({
          profileId,
          vocabId: id,
          state: "say" as const,
          firstArea: "talk" as const,
          metAreas: ["talk" as const],
          firstMetDay: "2026-10-21",
          saidDays: ["2026-10-21"],
        })),
      )
      .onConflictDoNothing();
    const sayRows = async () =>
      (
        await db
          .select({
            vocabId: vocabProgress.vocabId,
            state: vocabProgress.state,
            saidDays: vocabProgress.saidDays,
          })
          .from(vocabProgress)
          .where(eq(vocabProgress.profileId, profileId))
      ).sort((a, b) =>
        `${a.vocabId}${a.state}`.localeCompare(`${b.vocabId}${b.state}`),
      );
    const unitRows = () =>
      db
        .select({
          round: unitProgress.round,
          remedialCount: unitProgress.remedialCount,
          parentCheck: unitProgress.parentCheck,
          lastJudgement: unitProgress.lastJudgement,
          lastJudgedAt: unitProgress.lastJudgedAt,
          passedAt: unitProgress.passedAt,
        })
        .from(unitProgress)
        .where(
          and(
            eq(unitProgress.profileId, profileId),
            eq(unitProgress.area, "talk"),
          ),
        )
        .orderBy(unitProgress.level, unitProgress.unit, unitProgress.round);
    const saidBefore = await sayRows();
    const unitBefore = await unitRows();
    expect(
      saidBefore.filter(
        (r) => r.state === "say" && (r.saidDays ?? []).length > 0,
      ).length,
    ).toBe(ids.length);
    // 첫 실행이 회화 1단계 단원 1 의 진행 행을 만든다(판정 칸을 견줄 행이 있음)
    expect(unitBefore.length).toBeGreaterThan(0);
    await seed(sessionId, "talk", [
      { teacher: "What do you like?" },
      { child: `I like ${today[0] ?? "apples"}.` },
      { teacher: "Nice! What else?" },
      { child: `I like ${today[1] ?? today[0] ?? "apples"} too.` },
      {
        teacher: "Great talk! Do you want to talk more?",
        kind: "closing_slot",
      },
    ]);
    h.fake.push(evalRule(2));
    h.fake.push(lessonClosingRule());
    const out = await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
    expect(out.ok).toBe(true);
    await h.runTasks();
    expect(requestsOf(h, CLOSING_MARK)).toBe(1);
    // 이야기 방식에서는 닫기 · 평가 · 끝맺음이 '말했다'를 쓰지 않는다(이 변경 앞과 같은 규칙) — 오늘 학습일이 더해지지 않는다
    expect(await sayRows()).toEqual(saidBefore);
    expect(await unitRows()).toEqual(unitBefore);
    const [row] = await db
      .select({ status: sessions.status, segment: sessions.talkSegment })
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    expect(row).toEqual({ status: "completed", segment: "wrap_up" });
  });
});
