// 부모 화면 '대화 기록' · '회화 선생님'의 서버 몫(부모 화면 1차 묶음 마 — AC-16c · AC-28q · AC-P7). 회화 1단계 시험 수업을 실제 길(세션 시작 · 처음 열기 ·
// 회화 턴 · 그만하기 · 끝맺음)로 하고 AI 는 가짜다. 지운 뒤에는 DB 의 칸과 다음 회화가 보내는 요청을 본다. 아이 이름과 말은 지어낸 값이다.
import { and, eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  parseTalkAttemptInput,
  prepWordsShownOf,
  talkClosingAttemptId,
  talkStartAttemptId,
} from "@/core/conversation/attempt";
import { type TalkMoveInput, talkMoveOf } from "@/core/conversation/move";
import { TalkLessonSchema } from "@/core/seed/schema/lesson";
import { AI_WAIT_TIMEOUT_MULTIPLE } from "@/core/seed/structure";
import { TEACHER_TEXT } from "@/core/teacher/name";
import { lessons } from "@/db/schema/content";
import {
  attempts,
  profiles,
  profileTracks,
  sessions,
  talkKoHelps,
  talkSummaries,
  talkTurns,
  vocabProgress,
} from "@/db/schema/learning";
import { createAnthropicClient } from "@/server/ai/client";
import {
  advanceTalkLesson,
  loadTalkLessonView,
  saveLessonFollowAlong,
  stopTalkLesson,
  talkClosingStatus,
} from "@/server/conversation";
import {
  ChatHintMarkSchema,
  chatHintAttemptId,
  chatHintMarkOf,
  chatHintStoreOf,
} from "@/server/conversation/chat-hint";
import {
  closeIdleTalks,
  closingStateOf,
  runTalkClosing,
} from "@/server/conversation/closing";
import { runTalkKoHelpRequest } from "@/server/conversation/ko-help";
import { runTalkTurnRequest } from "@/server/conversation/turn";
import type { Db } from "@/server/db";
import { readActivity } from "@/server/parent/activity";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import { readRecent } from "@/server/parent/recent";
import { readStorage } from "@/server/parent/storage";
import {
  eraseTalk,
  eraseTalkTexts,
  readTalkList,
  readTalkRecord,
} from "@/server/parent/talk-log";
import {
  changeTeacher,
  readTeacherSettings,
  saveCallName,
} from "@/server/parent/teacher";
import { startLessonSession } from "@/server/session";
import { changeTeacherFor, rosterOf } from "@/server/teacher";
import { talkKoHelpRule } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  CLOSING_MARK,
  harnessOf,
  LOW_MODEL,
  lessonClosingRule,
  lessonTurnRule,
  MS_PER_MINUTE,
  NOW,
  requestsOf,
  resetHousehold,
  sessionOf,
  setHouseholdSetting,
  setupTalkDb,
  type TalkDb,
  type TalkHarness,
  TURN_MARK,
  turnsOf,
} from "./talk-fixture";

/** 주간 평가의 인용 항목 지우기(몸통은 묶음 아가 채운다). 부른 때의 연결과 세션을 적는다. */
const reviewErased = vi.hoisted(() => [] as { tx: unknown; id: string }[]);
vi.mock("@/server/parent/weekly-review", () => ({
  eraseReviewItems: async (tx: unknown, id: string) => {
    reviewErased.push({ tx, id });
  },
}));

type LessonRow = typeof lessons.$inferSelect;

const RECENT = TEST_SETTINGS["parent.recent_items"].value;
const CLOSING_WAIT_MS =
  AI_WAIT_TIMEOUT_MULTIPLE *
  TEST_SETTINGS["ai.timeout_seconds.feedback"].value *
  1000;
const TODAY = "2026-10-22";
/** 아이가 한 말(지운 뒤 DB 어디에도 없어야 한다). */
const SAID = "I like purple apples.";
/** 단원 단어가 아닌, 아이 말의 조각. */
const FRAGMENT = "grandma";
const SUMMARY = "{NAME}는 보라색 사과를 좋아한다고 말했어요.";
const KO = {
  question: "보라색이 뭐예요?",
  sayKo: "보라색은 이렇게 말해요.",
  teachEn: "It is purple.",
  teachKo: "보라색이에요.",
};

let setup: TalkDb;
let db: Db;
let h: TalkHarness;
let ctx: ParentContext;
let first: LessonRow;
let second: LessonRow;
/** 가짜 선생님이 말에 넣는 단원 단어(만남으로 남는다). */
let unitWord: string;

async function lessonRow(lessonNo: number): Promise<LessonRow> {
  const [row] = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.area, "talk"),
        eq(lessons.level, 1),
        eq(lessons.unit, 1),
        eq(lessons.kind, "assigned"),
        eq(lessons.lessonNo, lessonNo),
      ),
    );
  if (!row) throw new Error(`회화 수업 ${lessonNo} 이 없다`);
  return row;
}

beforeAll(async () => {
  setup = await setupTalkDb();
  db = setup.db;
  first = await lessonRow(1);
  second = await lessonRow(2);
  const [word] = TalkLessonSchema.parse(second.content).unitWords;
  if (!word) throw new Error("단원 단어가 없다");
  unitWord = word;
});
afterAll(async () => {
  await setup?.testDb.drop();
});
beforeEach(async () => {
  h = harnessOf(db);
  await resetHousehold(db, 1);
  await setHouseholdSetting(db, "tts.mode", TEST_SETTINGS["tts.mode"].value);
  const read = await readParentContext({ db, now: NOW });
  if (!read) throw new Error("문맥 없음");
  ctx = read;
});

const later = (ms: number): ParentContext => ({
  ...ctx,
  now: new Date(ctx.now.getTime() + ms),
});

async function start(row: LessonRow = first): Promise<string> {
  const started = await startLessonSession(
    { lessonId: row.id, confirmAbort: true },
    { db, now: () => h.clock.now },
  );
  if (!started.ok) throw new Error(`회화 시작 실패: ${started.reason}`);
  return started.sessionId;
}

/** 처음 열기 → 인사(행을 바로 넣음) → 대화 첫 질문까지(talk-lesson-closing 시험과 같은 길). */
async function inTalk(sessionId: string, row: LessonRow = first) {
  if (!(await loadTalkLessonView({ sessionId }, h.deps())))
    throw new Error("화면 자료가 없다");
  const turns = TalkLessonSchema.parse(row.content).card.greetingTurns;
  const move: TalkMoveInput = { kind: "ai" };
  for (let i = 0; i < turns; i++) {
    const turnNo = Math.max(
      ...(await turnsOf(db, sessionId)).map((r) => r.turnNo),
    );
    const at = { sessionId, segment: "greeting" as const, recordedAt: NOW };
    await db.insert(talkTurns).values([
      {
        ...at,
        turnNo,
        speaker: "child",
        text: "I'm good.",
        inputMode: "speech",
        clientAttemptId: `greet-${sessionId}-${turnNo}`,
      },
      {
        ...at,
        turnNo: turnNo + 1,
        speaker: "tori",
        text: "Great!",
        move: talkMoveOf(move),
      },
    ]);
  }
  const view = await loadTalkLessonView({ sessionId }, h.deps());
  if (view?.step.kind === "advance" && view.step.to === "prep")
    await advanceTalkLesson({ sessionId, to: "prep" }, h.deps());
  const moved = await advanceTalkLesson({ sessionId, to: "talk" }, h.deps());
  if (!moved.ok) throw new Error("대화로 넘기지 못했다");
}

let seq = 0;
async function say(sessionId: string, text: string) {
  seq += 1;
  h.fake.push(
    lessonTurnRule({ tori_en: `Nice! ${unitWord}?`, tori_ko: ["좋아해요?"] }),
  );
  const lines: { t: string }[] = [];
  await runTalkTurnRequest(
    {
      sessionId,
      clientAttemptId: `parent-talk-${seq}`,
      input: { mode: "speech", text },
      hint: { opened: 0, heard: [] },
    },
    {
      ...h.deps(),
      write: (line) => lines.push(line),
      requestReceivedAt: h.clock.now,
    },
  );
  if (lines.at(-1)?.t !== "end") throw new Error("회화 턴이 끝나지 않았다");
}

/** 끝맺음이 낸 글과 따라 말한 글(지운 뒤 DB 에 없어야 한다). */
const CLOSING_TEXT = {
  farewell: "See you next time, friend!",
  farewell_ko: "다음에 또 만나요, 친구!",
  good_lines: ["보라색 사과를 영어로 말했어요."],
  next_time_lines: ["다음엔 까닭도 말해 봐요."],
};
const HEARD = ["i like purple", ""];
const WRAP_TARGET = "You like purple apples.";
const FOLLOW = { v: 1, step: "final", failures: 1, heard: HEARD } as const;
const LISTEN = { br: "Safari", r3d: false, listens: [], mf: 0 };

/** 짧은 준비 · 정리 · 한 번 더에서 따라 말한 시도 셋과 앱의 표지 행 하나를 넣는다. */
async function insertFollows(sessionId: string) {
  const inputs = [
    {
      ...FOLLOW,
      kind: "talk-prep",
      target: unitWord,
      index: 0,
      word: unitWord,
      place: "greeting",
      clientListen: LISTEN,
    },
    {
      ...FOLLOW,
      kind: "talk-wrapup",
      target: WRAP_TARGET,
      index: 0,
      skipped: "silent",
    },
    { ...FOLLOW, kind: "talk-again", target: WRAP_TARGET },
    // C189 앞의 꼴(지금 규격으로 읽을 수 없다)
    { v: 1, kind: "talk-old", said: SAID },
  ].map((input) => parseTalkAttemptInput(input) ?? input);
  expect(inputs.filter((i) => parseTalkAttemptInput(i))).toHaveLength(3);
  await db.insert(attempts).values([
    ...inputs.map((input, at) => ({
      sessionId,
      clientAttemptId: `follow-${sessionId}-${at}`,
      activityNo: at + 2,
      input,
      attemptedAt: NOW,
      score: 1,
      wordResults: [{ word: unitWord, ok: true }],
      wordCount: 3,
      status: "done" as const,
    })),
    {
      sessionId,
      clientAttemptId: `mark-${sessionId}`,
      activityNo: 0,
      input: { v: 1, kind: "talk-lead-open" },
      attemptedAt: NOW,
      status: "done" as const,
    },
  ]);
}
const attemptsOf = (sessionId: string) =>
  db
    .select()
    .from(attempts)
    .where(eq(attempts.sessionId, sessionId))
    .orderBy(attempts.clientAttemptId);

/** 아이가 한 번 말하고 선생님이 답한, 열린 대화. */
async function talking(): Promise<string> {
  const sessionId = await start();
  await inTalk(sessionId);
  await say(sessionId, SAID);
  return sessionId;
}

/** AI 가 답한 뒤 앱이 그 답을 저장하기 전에 during 을 하는 의존(늦게 온 답). */
function depsWith(during: () => Promise<void>) {
  const client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: async (input, init) => {
      const response = await h.fake.fetch(input, init);
      await during();
      return response;
    },
  });
  const deps = h.deps();
  return { ...deps, ai: { ...deps.ai, client: () => client } };
}

/** 대화 하나를 끝까지: 아이 말 하나, 한국어 질문 하나, 그만하기, 끝맺음(요약). */
async function talked({ closing = true } = {}): Promise<string> {
  const sessionId = await talking();
  const turnNo = Math.max(
    ...(await turnsOf(db, sessionId))
      .filter((r) => r.speaker === "child")
      .map((r) => r.turnNo),
  );
  await db.insert(talkKoHelps).values({
    sessionId,
    turnNo,
    seq: 1,
    clientAttemptId: `ko-${sessionId}`,
    ...KO,
    kind: "expression",
    shownEn: [KO.teachEn],
    textShown: true,
    fallback: "none",
    askedAt: NOW,
    answeredAt: NOW,
  });
  await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
  if (closing) {
    h.fake.push(
      lessonClosingRule({
        summary: SUMMARY.replace("{NAME}", "Momo"),
        ...CLOSING_TEXT,
      }),
    );
    await h.runTasks();
  }
  return sessionId;
}

const closingRow = async (sessionId: string) =>
  (
    await db
      .select()
      .from(attempts)
      .where(eq(attempts.clientAttemptId, talkClosingAttemptId(sessionId)))
  )[0];
const summaries = () => db.select().from(talkSummaries);
const helps = () => db.select().from(talkKoHelps);
const teacherKey = async () =>
  (
    await db
      .select({ key: profiles.teacherKey, nickname: profiles.toriNickname })
      .from(profiles)
      .where(eq(profiles.id, ctx.profileId))
  )[0];

/** 다른 아이(집에 둘째 프로필). */
async function otherChild(): Promise<ParentContext> {
  const [mine] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, ctx.profileId));
  if (!mine) throw new Error("프로필 없음");
  const { id: _id, ...rest } = mine;
  const [row] = await db
    .insert(profiles)
    .values({ ...rest, displayName: "다른 아이" })
    .returning({ id: profiles.id });
  if (!row) throw new Error("프로필을 넣지 못했다");
  return { ...ctx, profileId: row.id };
}

describe("대화 기록", () => {
  it("AC-16c 끝낸 대화의 전문(선생님 말과 뜻 · 아이 말 · 한국어 문답)과 '선생님이 기억한 것'을 이름을 채워 읽는다", async () => {
    const sessionId = await talked();
    const list = await readTalkList(ctx);
    expect(list.earlier).toEqual([]);
    expect(list.recent).toEqual([
      expect.objectContaining({
        sessionId,
        title: first.listTitle,
        day: TODAY,
        teacherName: "미나",
        summary: SUMMARY.replace("{NAME}", "Momo"),
      }),
    ]);
    const record = await readTalkRecord(ctx, sessionId);
    expect(record).toMatchObject({
      teacherName: "미나",
      summary: SUMMARY.replace("{NAME}", "Momo"),
      erased: false,
      eraseBlock: null,
    });
    const entries = record?.entries ?? [];
    expect(entries[0]?.who).toBe("teacher");
    expect(JSON.stringify(entries)).not.toContain("{NAME}");
    const said = entries.findIndex(
      (e) =>
        e.who === "child" && e.said.kind === "speech" && e.said.text === SAID,
    );
    expect(said).toBeGreaterThan(0);
    // 한국어 문답은 그 차례의 아이 말 앞에 끼워진다
    expect(entries[said - 1]).toMatchObject({
      who: "ko",
      question: KO.question,
      sayKo: KO.sayKo,
      shownEn: KO.teachEn,
      shownKo: KO.teachKo,
    });
    expect(entries[said + 1]).toMatchObject({
      who: "teacher",
      lines: [
        expect.objectContaining({ en: expect.stringContaining("Nice!") }),
      ],
    });
  });

  it("선생님의 답을 받지 못한 마지막 아이 말도 이름을 채워 전문에 보인다", async () => {
    const sessionId = await start();
    await inTalk(sessionId);
    const last = Math.max(
      ...(await turnsOf(db, sessionId)).map((r) => r.turnNo),
    );
    await db.insert(talkTurns).values({
      sessionId,
      turnNo: last,
      segment: "talk",
      speaker: "child",
      text: "Hello? I am {NAME}.",
      inputMode: "speech",
      clientAttemptId: "orphan",
      recordedAt: NOW,
    });
    const record = await readTalkRecord(ctx, sessionId);
    expect(record?.entries.at(-1)).toMatchObject({
      who: "child",
      said: { text: "Hello? I am Momo." },
    });
  });

  it("단원이 없는 단계 평가 회화와 지금 규격으로 읽을 수 없는 대화도 저장된 글을 차례대로 보이고 지울 수 있다", async () => {
    const [old] = await db
      .insert(lessons)
      .values({
        ...first,
        id: undefined,
        lessonNo: 90,
        listTitle: "옛 대화",
        content: { ...(first.content as object), card: { questions: [] } },
      })
      .returning({ id: lessons.id });
    const [broken] = await db
      .insert(lessons)
      .values({
        ...first,
        id: undefined,
        lessonNo: 91,
        listTitle: "깨진 카드",
        content: { card: (first.content as { card: object }).card },
      })
      .returning({ id: lessons.id });
    const base = {
      profileId: ctx.profileId,
      area: "talk" as const,
      level: 1,
      status: "completed" as const,
      talkSegment: "wrap_up" as const,
      startedAt: NOW,
      completedAt: NOW,
      learningDay: TODAY,
    };
    const made = await db
      .insert(sessions)
      .values([
        { ...base, kind: "level_test" as const },
        { ...base, kind: "regular" as const, unit: 1, lessonId: old?.id },
        { ...base, kind: "regular" as const, unit: 1, lessonId: broken?.id },
      ])
      .returning({ id: sessions.id });
    for (const { id: sessionId } of made) {
      const at = { sessionId, recordedAt: NOW };
      await db.insert(talkTurns).values([
        {
          ...at,
          turnNo: 2,
          segment: "practice",
          speaker: "tori",
          text: "Great!\nWhat color is it?",
          toriKo: "좋아요!",
        },
        {
          ...at,
          turnNo: 1,
          segment: "today_words",
          speaker: "child",
          text: SAID,
          inputMode: "speech",
        },
        {
          ...at,
          turnNo: 1,
          segment: "today_words",
          speaker: "tori",
          text: "Hi, {NAME}!",
        },
        {
          ...at,
          turnNo: 2,
          segment: "practice",
          speaker: "child",
          inputMode: "dont_know",
        },
        {
          ...at,
          turnNo: 3,
          segment: "practice",
          speaker: "child",
          inputMode: "dont_know",
          clientListen: { src: "nospeech" },
        },
      ]);
      await db.insert(talkKoHelps).values({
        sessionId,
        turnNo: 2,
        seq: 1,
        clientAttemptId: `ko-plain-${sessionId}`,
        ...KO,
        question: "{NAME}가 물었어요.",
        kind: "expression",
        shownEn: [KO.teachEn],
        textShown: true,
        fallback: "none",
        askedAt: NOW,
        answeredAt: NOW,
      });
      const record = await readTalkRecord(ctx, sessionId);
      expect(record).toMatchObject({ erased: false, eraseBlock: null });
      expect(
        record?.entries.map((e) =>
          e.who === "teacher" ? e.lines : e.who === "child" ? e.said : e,
        ),
      ).toEqual([
        [{ en: "Hi, Momo!", app: false }],
        { kind: "speech", text: SAID },
        [
          { en: "Great!", ko: "좋아요!", app: false },
          { en: "What color is it?", app: false },
        ],
        expect.objectContaining({
          who: "ko",
          question: "Momo가 물었어요.",
          sayKo: KO.sayKo,
          shownEn: KO.teachEn,
          shownKo: KO.teachKo,
        }),
        { kind: "dont_know" },
        { kind: "not_heard" },
      ]);
      expect(await eraseTalk(ctx, { sessionId })).toEqual({ ok: true });
      expect(await readTalkRecord(ctx, sessionId)).toMatchObject({
        erased: true,
        entries: [],
      });
    }
  });

  it("차례가 하나도 없는 대화는 '삭제된 기록'이 아니라 빈 전문이다", async () => {
    const sessionId = await start();
    expect(await turnsOf(db, sessionId)).toEqual([]);
    expect(await readTalkRecord(ctx, sessionId)).toMatchObject({
      erased: false,
      entries: [],
    });
  });

  it("저장된 대화는 parent.recent_items 개를 넘어도 모두 목록에 있고 수가 저장 공간 칸과 같다", async () => {
    const extra = 2;
    for (let i = 0; i < RECENT + extra; i++) {
      const at = new Date(NOW.getTime() - i * MS_PER_MINUTE);
      const [row] = await db
        .insert(sessions)
        .values({
          profileId: ctx.profileId,
          area: "talk",
          level: 1,
          unit: 1,
          lessonId: first.id,
          kind: "regular",
          status: "completed",
          talkSegment: "wrap_up",
          startedAt: at,
          completedAt: at,
          learningDay: TODAY,
        })
        .returning({ id: sessions.id });
      await db.insert(talkTurns).values({
        sessionId: row?.id ?? "",
        turnNo: 1,
        segment: "greeting",
        speaker: "tori",
        text: `Hi ${i}`,
        recordedAt: at,
      });
    }
    const list = await readTalkList(ctx);
    expect(list.recent).toHaveLength(RECENT);
    expect(list.earlier).toHaveLength(extra);
    expect((await readStorage(ctx)).talks).toBe(RECENT + extra);
  });

  it("AC-P4 대화가 없는 아이의 목록은 비어 있다", async () => {
    expect(await readTalkList(ctx)).toEqual({ recent: [], earlier: [] });
  });

  it("다른 아이의 대화 · 회화가 아닌 세션 · 없는 id · 꼴이 틀린 id 는 읽지도 지우지도 않는다", async () => {
    const sessionId = await talked();
    const before = await turnsOf(db, sessionId);
    const other = await otherChild();
    const [reading] = await db
      .insert(sessions)
      .values({
        profileId: ctx.profileId,
        area: "reading",
        level: 1,
        unit: 1,
        kind: "regular",
        status: "completed",
        startedAt: NOW,
      })
      .returning({ id: sessions.id });
    expect(await readTalkList(other)).toEqual({ recent: [], earlier: [] });
    expect(await readTalkRecord(other, sessionId)).toBeUndefined();
    const refused = { ok: false, reason: "not_found" };
    expect(await eraseTalk(other, { sessionId })).toEqual(refused);
    for (const id of [
      reading?.id ?? "",
      "00000000-0000-4000-8000-000000000000",
      "1' or 1=1",
    ]) {
      expect(await readTalkRecord(ctx, id)).toBeUndefined();
      expect(await eraseTalk(ctx, { sessionId: id })).toEqual(refused);
    }
    expect(await eraseTalk(ctx, { sessionId, profileId: "x" })).toEqual(
      refused,
    );
    expect(await turnsOf(db, sessionId)).toEqual(before);
    expect(await summaries()).toHaveLength(1);
  });
});

describe("이 대화 지우기", () => {
  it("AC-16c 따라 말한 글과 끝맺음의 글이 DB 에 남지 않고, 낱말 만남 · 건너뜀 · 실패 수 · 점수와 앱의 표지 행은 그대로다", async () => {
    const sessionId = await talked();
    await insertFollows(sessionId);
    const before = await attemptsOf(sessionId);
    const closing = closingStateOf((await closingRow(sessionId))?.aiFeedback);
    if (closing?.state !== "ready") throw new Error("끝맺음이 오지 않았다");
    const closingTexts = Object.values(closing.value).flat();
    expect(closingTexts.filter((t) => t !== "").length).toBeGreaterThan(0);

    expect(await eraseTalk(ctx, { sessionId })).toEqual({ ok: true });

    const after = await attemptsOf(sessionId);
    const left = JSON.stringify(after);
    for (const gone of [SAID, HEARD[0], WRAP_TARGET, ...closingTexts])
      if (gone) expect(left).not.toContain(gone);
    expect(closingStateOf((await closingRow(sessionId))?.aiFeedback)).toEqual({
      state: "skipped",
    });
    // 낱말 만남은 준비에서 보인 낱말로 되짚는다
    const shown = (rows: typeof after) =>
      prepWordsShownOf(rows.map((r) => r.input));
    expect(shown(before)).toEqual([unitWord]);
    expect(shown(after)).toEqual([unitWord]);
    const inputOf = (kind: string) =>
      after
        .map((r) => parseTalkAttemptInput(r.input))
        .find((input) => input?.kind === kind);
    const blank = HEARD.map(() => "");
    expect(inputOf("talk-prep")).toMatchObject({
      target: unitWord,
      word: unitWord,
      place: "greeting",
      failures: 1,
      heard: blank,
      clientListen: LISTEN,
    });
    expect(inputOf("talk-wrapup")).toMatchObject({
      target: "",
      failures: 1,
      skipped: "silent",
      heard: blank,
    });
    expect(inputOf("talk-again")).toMatchObject({ target: "", heard: blank });
    // 글 칸 밖은 모든 시도에서 그대로다
    const rest = (rows: typeof after) =>
      rows.map(({ input: _input, aiFeedback: _feedback, ...r }) => r);
    expect(rest(after)).toEqual(rest(before));
    const same = (id: string) => (r: (typeof after)[number]) =>
      r.clientAttemptId === id;
    for (const id of [`mark-${sessionId}`, talkStartAttemptId(sessionId)])
      expect(after.find(same(id))).toEqual(before.find(same(id)));
  });

  it("AC-16c 닫힌 대화는 지우기 앞뒤 모두 아이 화면이 수업 목록으로 보내고, 열려 있던 마무리 화면이 물으면 끝맺음의 칸만 없다", async () => {
    const sessionId = await talked();
    const shown = async () => ({
      view: await loadTalkLessonView({ sessionId }, h.deps()),
      closing: (await talkClosingStatus({ sessionId }, h.deps())).state,
    });
    expect(await shown()).toEqual({ view: undefined, closing: "ready" });
    await eraseTalk(ctx, { sessionId });
    expect(await shown()).toEqual({ view: undefined, closing: "none" });
  });

  it("원문을 지우는 함수는 부모 화면의 문맥 없이 세션 하나에 쓸 수 있고 다른 대화는 그대로다", async () => {
    const one = await talked();
    h.clock.now = later(MS_PER_MINUTE).now;
    const two = await talked();
    await insertFollows(one);
    await insertFollows(two);
    const kept = [await turnsOf(db, two), await attemptsOf(two)];
    await db.transaction((tx) => eraseTalkTexts(tx, one));
    expect((await turnsOf(db, one)).every((r) => r.text === null)).toBe(true);
    expect([await turnsOf(db, two), await attemptsOf(two)]).toEqual(kept);
    expect((await summaries()).map((r) => r.sessionId)).toEqual([two]);
    expect((await helps()).map((r) => r.question).sort()).toEqual(
      ["", KO.question].sort(),
    );
  });

  it("AC-16c 지우면 두 표의 원문과 요약이 DB 에 남지 않고, 단어 수 · 입력 방식 · 힌트 종류 · 단원 단어와 학습 현황의 수는 그대로다", async () => {
    const sessionId = await talked();
    // 막힌 차례(아이 말이 막힘 칸에도 있다)와, 글이 드는 나머지 칸을 채운다
    const [child] = (await turnsOf(db, sessionId)).filter(
      (r) => r.text === SAID,
    );
    if (!child) throw new Error("아이 말이 없다");
    await db
      .update(talkTurns)
      .set({
        stuckPhrase: SAID,
        recast: SAID,
        explanation: SAID,
        sentUserMessage: SAID,
        toriRewrite: SAID,
        selfUsedWords: ["apple", FRAGMENT],
        chatJudge: {
          app: { stuck: false, hintKind: "none", words: [], said: ["apple"] },
          legacy: {
            status: "done",
            output: {
              reading: "clear_answer",
              teacher_move: "model_repeat",
              model_sentence: SAID,
              child_used_on_own: ["apple", FRAGMENT],
            },
            said: ["apple"],
            stuck: false,
            askAgain: false,
            afterAskAgain: false,
            help: null,
            prevMove: "eval",
          },
        },
      })
      .where(eq(talkTurns.id, child.id));
    const [teacher] = (await turnsOf(db, sessionId)).filter(
      (r) => r.speaker === "tori",
    );
    await db
      .update(talkTurns)
      .set({
        toriKo: "뜻",
        aiQuestion: { en: SAID, ko: "뜻", answerExample: SAID },
        move: talkMoveOf({
          kind: "ai",
          suggest: {
            fit: true,
            topic: false,
            asked: false,
            goals: [{ id: "g1", why: SAID }],
          },
        }),
      })
      .where(eq(talkTurns.id, teacher?.id ?? ""));

    const kept = async () =>
      (await turnsOf(db, sessionId)).map((r) => ({
        id: r.id,
        turnNo: r.turnNo,
        wordCount: r.wordCount,
        inputMode: r.inputMode,
        hintKind: r.hintKind,
        targetWords: r.targetWords,
        saidWords: r.saidWords,
        stuck: r.stuckPhrase !== null,
      }));
    const day = { fromDay: TODAY, toDay: TODAY };
    const rowsBefore = await kept();
    const activityBefore = await readActivity(ctx, day);
    const vocabBefore = await db.select().from(vocabProgress);
    expect(vocabBefore.length).toBeGreaterThan(0);
    expect(activityBefore[0]?.spoken).toBeGreaterThan(0);

    reviewErased.length = 0;
    expect(await eraseTalk(ctx, { sessionId })).toEqual({ ok: true });
    // 같은 거래 안에서 이 대화의 것만 한 번 부른다
    expect(reviewErased.map((r) => r.id)).toEqual([sessionId]);
    expect(reviewErased[0]?.tx).not.toBe(db);

    const rows = await turnsOf(db, sessionId);
    for (const r of rows) {
      expect(r).toMatchObject({
        text: null,
        toriKo: null,
        recast: null,
        explanation: null,
        sentUserMessage: null,
        toriRewrite: null,
        aiQuestion: null,
        selfUsedWords: null,
      });
    }
    const [help] = await helps();
    expect(help).toMatchObject({
      question: "",
      sayKo: null,
      teachEn: null,
      teachKo: null,
      shownEn: null,
      kind: "expression",
      textShown: true,
    });
    expect(await summaries()).toEqual([]);
    const left = JSON.stringify([rows, await helps()]);
    for (const gone of [
      SAID,
      FRAGMENT,
      KO.question,
      KO.sayKo,
      KO.teachEn,
      KO.teachKo,
    ])
      expect(left).not.toContain(gone);

    expect(await kept()).toEqual(rowsBefore);
    expect(await readActivity(ctx, day)).toEqual(activityBefore);
    expect(await db.select().from(vocabProgress)).toEqual(vocabBefore);
    const judge = rows.find((r) => r.id === child.id)?.chatJudge;
    expect(judge).toMatchObject({
      app: { said: ["apple"] },
      legacy: {
        status: "done",
        output: { model_sentence: "", child_used_on_own: [] },
        said: ["apple"],
      },
    });

    // 부모 화면의 다른 칸: 목록에서 빠지고, 전문과 최근 기록은 '삭제된 기록'이다
    expect((await readTalkList(ctx)).recent).toEqual([]);
    expect(await readTalkRecord(ctx, sessionId)).toMatchObject({
      erased: true,
      entries: [],
      summary: null,
    });
    expect(await readRecent(ctx)).toEqual([
      expect.objectContaining({ erased: true, firstLine: null }),
    ]);
    expect((await readStorage(ctx)).talks).toBe(0);
    // 두 번 눌러도 같다
    expect(await eraseTalk(ctx, { sessionId })).toEqual({ ok: true });
  });

  it("AC-16c 지운 대화의 요약은 다음 회화 턴 요청에 들어가지 않고, 그 대화에서 만난 단원 단어는 다음 대화에서도 만난 단어다", async () => {
    const sessionId = await talked();
    const other = "다른 날의 요약입니다.";
    const [older] = await db
      .insert(sessions)
      .values({
        profileId: ctx.profileId,
        area: "talk",
        kind: "regular",
        status: "completed",
        talkSegment: "wrap_up",
        startedAt: NOW,
      })
      .returning({ id: sessions.id });
    await db.insert(talkSummaries).values({
      profileId: ctx.profileId,
      sessionId: older?.id ?? "",
      learningDay: TODAY,
      summary: other,
      recordedAt: NOW,
    });
    await eraseTalk(ctx, { sessionId });
    h.clock.now = later(MS_PER_MINUTE).now;
    const next = await start(second);
    await inTalk(next, second);
    await say(next, "I like it.");
    const request =
      h.fake.requests.filter((r) => r.bodyText.includes(TURN_MARK)).at(-1)
        ?.bodyText ?? "";
    expect(request).toContain(other);
    expect(request).not.toContain("보라색 사과");
    const [begun] = await db
      .select({ input: attempts.input })
      .from(attempts)
      .where(eq(attempts.clientAttemptId, talkStartAttemptId(next)));
    expect(begun?.input).toMatchObject({
      metBefore: expect.arrayContaining([unitWord]),
    });
  });

  it("AC-16c 진행 중인 대화와 끝낸 뒤 '더 이야기하기'가 열린 대화는 지우지 않는다", async () => {
    const sessionId = await start();
    await inTalk(sessionId);
    const before = await turnsOf(db, sessionId);
    const refused = { ok: false, reason: "open" };
    expect(await eraseTalk(ctx, { sessionId })).toEqual(refused);
    expect((await readTalkRecord(ctx, sessionId))?.eraseBlock).toBe("open");
    await db
      .update(sessions)
      .set({
        status: "completed",
        learningDay: TODAY,
        completedAt: NOW,
        talkSegment: "more_talk",
      })
      .where(eq(sessions.id, sessionId));
    expect(await eraseTalk(ctx, { sessionId })).toEqual(refused);
    expect(await turnsOf(db, sessionId)).toEqual(before);
  });

  it("AC-16c 끝맺음 호출이 도는 동안에는 지우지 않고, 부르기 전이면 지운 뒤에 끝맺음을 부르지 않아 요약이 새로 생기지 않는다", async () => {
    const sessionId = await talked({ closing: false });
    const row = await closingRow(sessionId);
    expect(row?.status).toBe("awaiting_feedback");
    const claim = (at: Date) =>
      db
        .update(attempts)
        .set({
          aiFeedback: {
            state: "pending",
            failures: 0,
            claimedAt: at.toISOString(),
          },
        })
        .where(eq(attempts.id, row?.id ?? ""));
    await claim(NOW);
    const waiting = later(CLOSING_WAIT_MS);
    expect(await eraseTalk(waiting, { sessionId })).toEqual({
      ok: false,
      reason: "closing",
    });
    expect((await readTalkRecord(waiting, sessionId))?.eraseBlock).toBe(
      "closing",
    );
    expect((await turnsOf(db, sessionId)).some((r) => r.text === SAID)).toBe(
      true,
    );

    const after = later(CLOSING_WAIT_MS + 1);
    expect(await eraseTalk(after, { sessionId })).toEqual({ ok: true });
    expect(
      closingStateOf((await closingRow(sessionId))?.aiFeedback)?.state,
    ).toBe("skipped");
    h.clock.now = later(CLOSING_WAIT_MS + MS_PER_MINUTE).now;
    expect(await runTalkClosing(sessionId, h.deps())).toBe(false);
    await closeIdleTalks(
      { profileId: ctx.profileId, at: h.clock.now },
      h.deps(),
    );
    expect(requestsOf(h, CLOSING_MARK)).toBe(0);
    expect(await summaries()).toEqual([]);
  });

  it("중단하거나 보관된 대화는 홈 진입 정리 앞에도 지울 수 있고, 그 뒤 정리가 AI 를 부르지 않는다", async () => {
    for (const status of ["aborted", "archived"] as const) {
      const sessionId = await start();
      await inTalk(sessionId);
      await db
        .update(sessions)
        .set({ status })
        .where(eq(sessions.id, sessionId));
      expect(await eraseTalk(ctx, { sessionId })).toEqual({ ok: true });
      expect(
        closingStateOf((await closingRow(sessionId))?.aiFeedback)?.state,
      ).toBe("skipped");
      expect((await turnsOf(db, sessionId)).every((r) => r.text === null)).toBe(
        true,
      );
    }
    const calls = h.fake.requests.length;
    await closeIdleTalks({ profileId: ctx.profileId, at: NOW }, h.deps());
    expect(h.fake.requests.length).toBe(calls);
  });

  it("늦게 온 평가 값이 지운 대화에 글을 다시 넣지 못하게 기다리던 평가를 닫는다", async () => {
    const sessionId = await talked();
    const [child] = (await turnsOf(db, sessionId)).filter(
      (r) => r.text === SAID,
    );
    await db
      .update(talkTurns)
      .set({
        chatJudge: {
          app: { stuck: false, hintKind: "none", words: [], said: [] },
          legacy: {
            status: "waiting",
            output: null,
            said: [],
            stuck: null,
            askAgain: null,
            afterAskAgain: null,
            help: null,
            prevMove: null,
          },
        },
      })
      .where(eq(talkTurns.id, child?.id ?? ""));
    await eraseTalk(ctx, { sessionId });
    const after = (await turnsOf(db, sessionId)).find(
      (r) => r.id === child?.id,
    );
    expect(after?.chatJudge).toMatchObject({ legacy: { status: "failed" } });
  });

  describe("지운 뒤에 늦게 온 저장", () => {
    it("정리 화면에서 이어 말한 글은 지운 대화에 저장하지 않고, 지우지 않은 대화에는 그대로 저장한다", async () => {
      const erased = await talked();
      h.clock.now = later(MS_PER_MINUTE).now;
      const kept = await talked();
      await eraseTalk(ctx, { sessionId: erased });
      const follow = (
        sessionId: string,
        segment: "wrap_up" | "again",
        clientAttemptId = `late-${segment}-${sessionId}`,
      ) =>
        saveLessonFollowAlong(
          {
            sessionId,
            clientAttemptId,
            segment,
            index: 0,
            target: WRAP_TARGET,
            heard: [HEARD[0]],
            failures: 0,
          },
          h.deps(),
        );
      const sentences = async (sessionId: string) =>
        (await sessionOf(db, sessionId))?.englishSentences;
      const before = await attemptsOf(erased);
      const spoken = await sentences(erased);
      for (const segment of ["wrap_up", "again"] as const)
        expect(await follow(erased, segment)).toEqual({
          ok: true,
          saved: false,
        });
      expect(await attemptsOf(erased)).toEqual(before);
      expect(await sentences(erased)).toBe(spoken);

      const count = (await sentences(kept)) ?? 0;
      for (const segment of ["wrap_up", "again"] as const) {
        expect(await follow(kept, segment)).toEqual({ ok: true, saved: true });
        const row = (await attemptsOf(kept)).find(
          (a) => a.clientAttemptId === `late-${segment}-${kept}`,
        );
        expect(row?.input).toMatchObject({
          target: WRAP_TARGET,
          heard: [HEARD[0]],
        });
      }
      expect(await sentences(kept)).toBe(count + 2);
    });

    it("한국어 질문의 답이 지운 뒤에 오면 저장하지 않고, 지우지 않은 대화에는 그대로 저장한다", async () => {
      await setHouseholdSetting(db, "talk.ko_ask_mode", "on");
      const ask = async (erase: boolean) => {
        const sessionId = await talking();
        h.fake.push(
          talkKoHelpRule({
            model: LOW_MODEL,
            kind: "expression",
            sayKo: KO.sayKo,
            teachEn: KO.teachEn,
            teachKo: KO.teachKo,
            times: 1,
          }),
        );
        const clientAttemptId = `late-ko-${sessionId}`;
        let during = 0;
        const reply = await runTalkKoHelpRequest(
          {
            sessionId,
            clientAttemptId,
            question: KO.question,
            hint: { opened: 0 },
          },
          depsWith(async () => {
            during += 1;
            await stopTalkLesson({ sessionId, confirmed: false }, h.deps());
            if (erase)
              expect(await eraseTalk(ctx, { sessionId })).toEqual({ ok: true });
          }),
        );
        expect(during).toBe(1);
        const [row] = await db
          .select()
          .from(talkKoHelps)
          .where(eq(talkKoHelps.clientAttemptId, clientAttemptId));
        return { reply, row };
      };
      const late = await ask(true);
      expect(late.reply).toEqual({ t: "error" });
      expect(late.row).toMatchObject({
        question: "",
        sayKo: null,
        teachEn: null,
        teachKo: null,
        shownEn: null,
      });
      h.clock.now = later(MS_PER_MINUTE).now;
      const kept = await ask(false);
      expect(kept.reply.t).toBe("ok");
      expect(kept.row?.question).toBe(KO.question);
      expect(kept.row?.sayKo).toBeTruthy();
    });

    it("힌트가 지운 뒤에 오면 힌트의 글도 표지 행의 낱말도 저장하지 않고, 지우지 않은 대화에는 그대로 저장한다", async () => {
      const record = {
        tiers: [{ kind: "ko" as const, text: "사과를 떠올려 봐요" }],
        explainKo: "",
      };
      const mark = (
        state: "calling" | "done" | "failed",
        rangeOut?: string[],
      ) =>
        chatHintMarkOf({ retry: 0, state, ...(rangeOut ? { rangeOut } : {}) });
      const hinted = async () => {
        const sessionId = await talked();
        const teacher = (await turnsOf(db, sessionId))
          .filter((t) => t.speaker === "tori")
          .at(-1);
        const id = chatHintAttemptId(teacher?.id ?? "", 0);
        const store = chatHintStoreOf(db, {
          sessionId,
          teacherRowId: teacher?.id ?? "",
          spec: { band: "1-3" },
        });
        await db
          .update(talkTurns)
          .set({ aiQuestion: null })
          .where(eq(talkTurns.id, teacher?.id ?? ""));
        expect(await store.claim(id, mark("calling"), NOW)).toBe(true);
        const read = async () => ({
          question: (await turnsOf(db, sessionId)).find(
            (t) => t.id === teacher?.id,
          )?.aiQuestion,
          mark: ChatHintMarkSchema.parse(
            (await attemptsOf(sessionId)).find((a) => a.clientAttemptId === id)
              ?.input,
          ),
        });
        return { sessionId, id, store, read };
      };
      const late = await hinted();
      await eraseTalk(ctx, { sessionId: late.sessionId });
      const done = mark("done", [FRAGMENT]);
      expect(await late.store.save(late.id, record, done)).toBe(false);
      expect(await late.read()).toEqual({
        question: null,
        mark: { ...mark("failed"), reason: "not_saved" },
      });
      await late.store.fail(late.id, mark("failed", [FRAGMENT]));
      expect((await late.read()).mark).toEqual(mark("failed"));

      h.clock.now = later(MS_PER_MINUTE).now;
      const kept = await hinted();
      expect(await kept.store.save(kept.id, record, done)).toBe(true);
      const saved = await kept.read();
      expect(saved.question).toMatchObject({ hintKo: record.tiers[0]?.text });
      expect(saved.mark).toEqual(done);
      await kept.store.fail(kept.id, mark("failed", [FRAGMENT]));
      expect((await kept.read()).mark).toEqual(mark("failed", [FRAGMENT]));
      // 저장된 뒤에 지우면 표지 행의 낱말도 비고 나머지는 남는다
      await eraseTalk(ctx, { sessionId: kept.sessionId });
      expect(await kept.read()).toEqual({
        question: null,
        mark: mark("failed"),
      });
    });

    it("기다림 상한을 넘겨 끝난 끝맺음은 지운 대화에 요약과 글을 넣지 않는다", async () => {
      const sessionId = await talked({ closing: false });
      h.tasks.length = 0;
      h.fake.push(
        lessonClosingRule({
          summary: SUMMARY.replace("{NAME}", "Momo"),
          ...CLOSING_TEXT,
        }),
      );
      let during = 0;
      const deps = depsWith(async () => {
        during += 1;
        expect(
          await eraseTalk(later(CLOSING_WAIT_MS + 1), { sessionId }),
        ).toEqual({ ok: true });
      });
      await runTalkClosing(sessionId, deps);
      expect(during).toBe(1);
      expect(await summaries()).toEqual([]);
      const row = await closingRow(sessionId);
      expect(closingStateOf(row?.aiFeedback)).toEqual({ state: "skipped" });
      expect(row?.status).toBe("done");
    });
  });

  it("지우는 거래가 도중에 실패하면 아무것도 지워지지 않는다", async () => {
    const sessionId = await talked();
    const before = await turnsOf(db, sessionId);
    const broken: ParentContext = {
      ...ctx,
      db: new Proxy(db, {
        get(target, key, receiver) {
          if (key !== "transaction") return Reflect.get(target, key, receiver);
          return (run: (tx: unknown) => Promise<unknown>) =>
            target.transaction(async (tx) => {
              await run(tx);
              throw new Error("끝에서 실패");
            });
        },
      }),
    };
    expect(await eraseTalk(broken, { sessionId })).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(await turnsOf(db, sessionId)).toEqual(before);
    expect(await summaries()).toHaveLength(1);
  });
});

describe("회화 선생님 바꾸기", () => {
  it("AC-P7 진행 중인 회화는 처음 선생님으로 끝나고 다음 회화부터 바뀌며, 지난 대화의 화자와 친한 정도 · 요약은 그대로다", async () => {
    const done = await talked();
    const going = await start(second);
    await inTalk(going, second);
    const tracks = await db.select().from(profileTracks);
    expect(await readTeacherSettings(ctx)).toMatchObject({
      currentKey: "mina",
      teachers: [{ key: "mina" }, { key: "leo" }],
    });

    expect(await changeTeacher(ctx, { key: "leo" })).toEqual({
      ok: true,
      nameKo: "리오",
    });

    expect((await readTeacherSettings(ctx)).currentKey).toBe("leo");
    const view = await loadTalkLessonView({ sessionId: going }, h.deps());
    expect(view?.teacher?.key).toBe("mina");
    expect((await readTalkRecord(ctx, done))?.teacherName).toBe("미나");
    expect(await db.select().from(profileTracks)).toEqual(tracks);
    expect(await summaries()).toHaveLength(1);

    h.clock.now = later(MS_PER_MINUTE).now;
    const next = await start(first);
    const opened = await loadTalkLessonView({ sessionId: next }, h.deps());
    expect(opened?.teacher?.key).toBe("leo");
    expect((await readTalkRecord(ctx, next))?.teacherName).toBe("리오");
    expect((await readTalkRecord(ctx, going))?.teacherName).toBe("미나");
  });

  it("명단 밖 선생님 · 아이 이름과 같은 선생님 · 아직 고르지 않은 아이는 거부하고 바꾸지 않는다", async () => {
    for (const input of [{ key: "nobody" }, { key: 3 }, {}, null])
      expect(await changeTeacher(ctx, input)).toEqual({
        ok: false,
        reason: "unknown",
      });
    await db
      .update(profiles)
      .set({ toriNickname: "Leo" })
      .where(eq(profiles.id, ctx.profileId));
    expect((await readTeacherSettings(ctx)).teachers.map((t) => t.key)).toEqual(
      ["mina"],
    );
    expect(await changeTeacher(ctx, { key: "leo" })).toEqual({
      ok: false,
      reason: "hidden",
    });
    expect((await teacherKey())?.key).toBe("mina");

    await db
      .update(profiles)
      .set({ toriNickname: null, teacherKey: null })
      .where(eq(profiles.id, ctx.profileId));
    expect((await readTeacherSettings(ctx)).currentKey).toBeNull();
    expect(await changeTeacher(ctx, { key: "leo" })).toEqual({
      ok: false,
      reason: "not_chosen",
    });
    expect((await teacherKey())?.key).toBeNull();
  });

  it("다른 아이의 선생님은 바뀌지 않는다", async () => {
    const other = await otherChild();
    expect(
      await changeTeacherFor(
        { db, profileId: other.profileId },
        { key: "leo" },
        { roster: rosterOf() },
      ),
    ).toMatchObject({ ok: true });
    expect((await teacherKey())?.key).toBe("mina");
    expect((await readTeacherSettings(other)).currentKey).toBe("leo");
  });
});

describe("선생님이 부르는 이름", () => {
  it("AC-28q 닉네임을 넣고 고치고 비울 수 있고, 수업 낱말과 같은 이름도 받으며, 다음에 여는 수업의 호칭이 바뀐다", async () => {
    for (const name of ["Rose", "Sunny", " Sky "]) {
      expect(await saveCallName(ctx, { nickname: name })).toEqual({
        ok: true,
        nickname: name.trim(),
      });
    }
    const sessionId = await start();
    expect(
      (await loadTalkLessonView({ sessionId }, h.deps()))?.englishName,
    ).toBe("Sky");
    expect(await saveCallName(ctx, { nickname: "  " })).toEqual({
      ok: true,
      nickname: null,
    });
    expect(
      (await loadTalkLessonView({ sessionId }, h.deps()))?.englishName,
    ).toBe("Momo");
  });

  it("AC-28q 꼴에 맞지 않는 값 · 금지어 · 고른 선생님의 이름은 거부하고 앞 값을 둔다", async () => {
    await saveCallName(ctx, { nickname: "Sky" });
    for (const nickname of ["모모", "Sky1", "A".repeat(21), "Stupid", "mina"])
      expect(await saveCallName(ctx, { nickname }), nickname).toEqual({
        ok: false,
        reason: "rejected",
      });
    expect(await saveCallName(ctx, { nickname: 3 })).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect((await teacherKey())?.nickname).toBe("Sky");
    // 고르지 않은 선생님의 이름은 받는다. 그 선생님은 고를 목록에서 빠진다
    expect(await saveCallName(ctx, { nickname: "Leo" })).toMatchObject({
      ok: true,
    });
  });

  it("C228 선생님 목소리 안내문은 AI 음성을 쓸 때만 보이고 요청자가 정한 글자 그대로다", async () => {
    await setHouseholdSetting(db, "tts.mode", "off");
    expect((await readTeacherSettings(ctx)).voiceNotice).toBe(false);
    await setHouseholdSetting(db, "tts.mode", "all");
    expect((await readTeacherSettings(ctx)).voiceNotice).toBe(true);
    expect(TEACHER_TEXT.voiceNotice).toBe(
      "선생님 목소리는 읽어 줄 글을 Google에 보내 만들어요. 이 글에는 앱에서 설정한 아이 이름이나 닉네임이 포함될 수 있어요. 아이의 마이크 음성은 Google TTS에 보내지 않아요.",
    );
  });
});
