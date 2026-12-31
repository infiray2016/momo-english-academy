// 이름 문맥 가림 통합 시험(AI 음성 plan 묶음 바-2 · spec 설계 6 '호칭과 같은 글자의 학습 낱말' · AC-28t 통합 몫, 13절 C237 · C239 (3)).
// 시험용 시드의 회화 1단계 단원 1 수업 1 로 세션을 넣고, 프로필 닉네임을 그 수업의 단원 단어(vocab 낱말)와 같은 글자로 둔 뒤
// runTalkTurnRequest 를 가짜 Anthropic 으로 부른다. 닉네임은 DB 에 바로 넣는다(첫 실행의 닉네임 받기는 묶음 바-1 몫).
// 증명: (가) 선생님이 호칭을 부른 차례 · (나) 아이가 이름을 대는 꼴로 호칭을 말한 차례(가짜 응답이 그 낱말을 돌려줘도)는 talk_turns.said_words 와
// vocab_progress 의 '말했다'를 만들지 않고, (다) 낱말로 쓴 말은 지금처럼 센다. Anthropic 요청 본문에서 (나)의 호칭은 이름 자리다.
// 이야기 방식 · Claude 주도 방식도 같은 아이 행 가림을 지난다(Claude 주도 방식은 아이가 영어 이름을 말한 차례의 요청 본문까지 본다 — AC-28q).
// 이 기기에서는 돌지 않고 CI 가 돌린다(아이 이름은 지어낸 값).
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TALK_LEAD_TEXT_L3U1 } from "@/core/ai/calls/talk-lead";
import {
  TALK_START_ACTIVITY_NO,
  talkStartAttemptId,
} from "@/core/conversation/attempt";
import { leadModeStartField } from "@/core/conversation/lead-mode";
import { talkMoveOf } from "@/core/conversation/move";
import { createStageTimer } from "@/core/conversation/timing";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { TalkLessonSchema } from "@/core/seed/schema/lesson";
import { PLACEHOLDER_NAME } from "@/core/seed/structure";
import { lessons, vocab } from "@/db/schema/content";
import {
  attempts,
  profiles,
  sessions,
  talkTurns,
  vocabProgress,
} from "@/db/schema/learning";
import { maskerFor } from "@/server/ai/run";
import { advanceTalkLesson, loadTalkLessonView } from "@/server/conversation";
import { runLeadOpenTurn } from "@/server/conversation/lead-turn";
import type { TalkLessonLine } from "@/server/conversation/lesson-turn";
import { runTalkTurnRequest, turnSettings } from "@/server/conversation/turn";
import type { Db } from "@/server/db";
import { editChild } from "@/server/parent/child-info";
import { getOutputCheckLists } from "@/server/seed-lists";
import { getSettings } from "@/server/settings";
import { saveNicknameFor } from "@/server/teacher";
import { chatOpenBody } from "./talk-chat-requests";
import {
  CHAT_SYSTEM_MARK,
  chatTurnRule,
  ENGLISH_NAME,
  harnessOf,
  LEAD_STATUS_MARK,
  leadTurnRule,
  lessonTurnRule,
  NOW,
  resetHousehold,
  setHouseholdSetting,
  setupTalkDb,
  type TalkDb,
  type TalkHarness,
  TURN_MARK,
  turnsOf,
} from "./talk-fixture";

/** 시험의 학습일(talk-fixture NOW). */
const DAY = "2026-10-22";

let talk: TalkDb;
let db: Db;
let h: TalkHarness;
let lessonId: string;
let revision: number;
let card: ReturnType<typeof TalkLessonSchema.parse>["card"];
/** 단원 단어이자 vocab 낱말(시험 시드의 지어낸 낱말 — spec 의 sky 자리). */
let word: string;
/** 같은 글자의 닉네임(첫 글자 대문자 — spec 의 Sky 자리). */
let nickname: string;

beforeAll(async () => {
  talk = await setupTalkDb();
  db = talk.db;
  const [row] = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.area, "talk"),
        eq(lessons.level, 1),
        eq(lessons.unit, 1),
        eq(lessons.kind, "assigned"),
        eq(lessons.lessonNo, 1),
      ),
    );
  if (!row) throw new Error("회화 1단계 단원 1 수업 1 이 없다");
  lessonId = row.id;
  revision = row.revision;
  card = TalkLessonSchema.parse(row.content).card;
  word = card.required[0]?.targets[0] ?? "";
  if (word === "") throw new Error("필수 질문의 단원 단어가 없다");
  const [entry] = await db
    .select({ word: vocab.word })
    .from(vocab)
    .where(eq(vocab.word, word));
  if (!entry) throw new Error("단원 단어가 vocab 에 없다");
  nickname = `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
});

afterAll(async () => {
  await talk?.testDb.drop();
});

beforeEach(() => {
  h = harnessOf(db);
});

/** 집을 비우고 첫 실행한 뒤 닉네임을 단원 단어와 같은 글자로 둔다. */
async function householdWithWordNickname(): Promise<string> {
  const profileId = await resetHousehold(db, 1);
  await db
    .update(profiles)
    .set({ toriNickname: nickname })
    .where(eq(profiles.id, profileId));
  return profileId;
}

/** 기존 방식 세션을 대화 첫 질문(필수 1)까지 넣는다(talk-ai-scope 의 같은 도우미 꼴). */
async function appSessionAtFirstQuestion(): Promise<{
  profileId: string;
  sessionId: string;
}> {
  const profileId = await householdWithWordNickname();
  const [session] = await db
    .insert(sessions)
    .values({
      profileId,
      area: "talk",
      level: 1,
      unit: 1,
      lessonId,
      kind: "regular",
      talkSegment: "talk",
      status: "in_progress",
      startedAt: NOW,
      seedRevision: revision,
      seedCorrection: 0,
    })
    .returning({ id: sessions.id });
  if (!session) throw new Error("세션을 넣지 못했다");
  const greeting = "questions" in card.greeting ? card.greeting.questions : [];
  const first = greeting[0];
  const required = card.required[0];
  if (!first || !required) throw new Error("인사 질문 · 필수 질문이 없다");
  await db.insert(talkTurns).values([
    {
      sessionId: session.id,
      turnNo: 1,
      segment: "greeting",
      speaker: "tori",
      text: first.question.en,
      move: talkMoveOf({ kind: "first_question" }),
      recordedAt: NOW,
    },
    {
      sessionId: session.id,
      turnNo: 1,
      segment: "greeting",
      speaker: "child",
      text: first.answerExample,
      inputMode: "speech",
      clientAttemptId: `greet-${session.id}`,
      recordedAt: NOW,
    },
    {
      sessionId: session.id,
      turnNo: 2,
      segment: "greeting",
      speaker: "tori",
      text: "Great!",
      move: talkMoveOf({ kind: "ai" }),
      recordedAt: NOW,
    },
    {
      sessionId: session.id,
      turnNo: 3,
      segment: "talk",
      speaker: "tori",
      text: required.en,
      move: talkMoveOf({
        kind: "first_question",
        item: { kind: "required", no: required.no },
        words: [...required.targets],
        goals: [...required.goals],
      }),
      recordedAt: NOW,
    },
  ]);
  return { profileId, sessionId: session.id };
}

let seq = 0;
async function say(
  sessionId: string,
  text: string,
  extraDeps: Record<string, unknown> = {},
): Promise<TalkLessonLine[]> {
  const lines: TalkLessonLine[] = [];
  seq += 1;
  await runTalkTurnRequest(
    {
      sessionId,
      clientAttemptId: `name-context-${seq}`,
      input: { mode: "speech", text },
      hint: { opened: 0, heard: [] },
    },
    {
      ...h.deps(),
      write: (line) => lines.push(line as TalkLessonLine),
      requestReceivedAt: h.clock.now,
      ...extraDeps,
    },
  );
  return lines;
}

/** 그 프로필의 단원 단어 '말함' 행의 '말했다' 학습일(행이 없으면 빈 목록). */
async function saidDaysOfWord(profileId: string): Promise<string[]> {
  const rows = await db
    .select({ saidDays: vocabProgress.saidDays })
    .from(vocabProgress)
    .innerJoin(vocab, eq(vocab.id, vocabProgress.vocabId))
    .where(
      and(
        eq(vocabProgress.profileId, profileId),
        eq(vocabProgress.state, "say"),
        eq(vocab.word, word),
      ),
    );
  return rows.flatMap((r) => r.saidDays ?? []);
}

async function lastChild(sessionId: string) {
  return (await turnsOf(db, sessionId)).findLast((r) => r.speaker === "child");
}

const turnBodies = () =>
  h.fake.requests.filter((r) => r.bodyText.includes(TURN_MARK));

describe("AC-28t 이름 문맥 가림(회화 '말했다')", () => {
  it("AC-28t (가) 선생님이 호칭을 부른 차례: 선생님 행은 이름 자리 그대로이고, 단원 단어와 같은 호칭은 '말했다' · '말함' 행의 말한 날을 만들지 않는다", async () => {
    const { profileId, sessionId } = await appSessionAtFirstQuestion();
    h.fake.push(
      lessonTurnRule({
        tori_en: `We can do this too, ${PLACEHOLDER_NAME}!`,
        self_used_words: [word],
      }),
    );
    await say(sessionId, "I like it.");
    const rows = await turnsOf(db, sessionId);
    const teacher = rows.findLast((r) => r.speaker === "tori");
    expect(teacher?.text).toContain(PLACEHOLDER_NAME);
    expect(teacher?.text).not.toContain(nickname);
    expect((await lastChild(sessionId))?.saidWords).toEqual([]);
    expect(await saidDaysOfWord(profileId)).toEqual([]);
  });

  it("AC-28t (나) 아이가 이름을 대는 꼴로 호칭을 말한 차례는 가짜 응답이 그 낱말을 돌려줘도 '말했다'가 아니고, Anthropic 요청 본문과 아이 행 글에서 호칭이 이름 자리다", async () => {
    for (const heard of [
      `My name is ${nickname}.`,
      `Hi ${nickname}!`,
      `I'm ${nickname}.`,
    ]) {
      const { profileId, sessionId } = await appSessionAtFirstQuestion();
      h.fake.push(
        lessonTurnRule({
          tori_en: "We can do this too!",
          self_used_words: [word],
        }),
      );
      await say(sessionId, heard);
      const masked = heard.replace(nickname, PLACEHOLDER_NAME);
      const child = await lastChild(sessionId);
      expect(child?.text, heard).toBe(masked);
      expect(child?.saidWords, heard).toEqual([]);
      expect(await saidDaysOfWord(profileId), heard).toEqual([]);
      const body = turnBodies().at(-1)?.bodyText ?? "";
      expect(body, heard).toContain(masked);
      expect(body, heard).not.toContain(heard);
    }
  });

  it("AC-28t (다) 단원 단어를 낱말로 쓴 말은 지금처럼 '말했다'로 세고 '말함' 행에 그 학습일이 남는다(가림이 글을 바꾸지 않음)", async () => {
    const { profileId, sessionId } = await appSessionAtFirstQuestion();
    const heard = `I can see the ${word}.`;
    h.fake.push(
      lessonTurnRule({
        tori_en: "We can do this too!",
        self_used_words: [word],
      }),
    );
    await say(sessionId, heard);
    const child = await lastChild(sessionId);
    expect(child?.text).toBe(heard);
    expect(child?.saidWords).toEqual([word]);
    expect(await saidDaysOfWord(profileId)).toEqual([DAY]);
    expect(turnBodies().at(-1)?.bodyText ?? "").toContain(heard);
  });
});

describe("고치기 전의 이름(13절 C361)", () => {
  it("AC-28t 닉네임을 지우고 영어 이름을 고친 뒤 앞 이름으로 말해도 요청 본문과 아이 행에서 이름 자리이고, 단원 단어와 같은 앞 닉네임은 이름을 대는 꼴에서만 가린다", async () => {
    const { profileId, sessionId } = await appSessionAtFirstQuestion();
    expect(await saveNicknameFor({ db, profileId }, "")).toMatchObject({
      ok: true,
    });
    expect(
      await editChild({ childId: profileId, englishName: "Saebyeol" }, { db }),
    ).toEqual({ ok: true });
    h.fake.push(lessonTurnRule({ tori_en: "We can do this too!" }));
    await say(
      sessionId,
      `${ENGLISH_NAME} can see the ${word}. My name is ${nickname}.`,
    );
    const masked = `${PLACEHOLDER_NAME} can see the ${word}. My name is ${PLACEHOLDER_NAME}.`;
    expect((await lastChild(sessionId))?.text).toBe(masked);
    const body = turnBodies().at(-1)?.bodyText ?? "";
    expect(body).toContain(masked);
    expect(body).not.toContain(ENGLISH_NAME);
  });
});

describe("AC-28t 세 방식(기존 · 이야기 · Claude 주도)이 같은 아이 행 가림을 지난다", () => {
  it("AC-28t 이야기 방식에서도 이름을 대는 꼴의 호칭은 아이 행 글 · 보낸 사용자 메시지에서 이름 자리이고, 낱말로 쓴 말은 그대로다", async () => {
    const profileId = await householdWithWordNickname();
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
        talkSegment: "greeting",
        startedAt: NOW,
        seedRevision: revision,
        seedCorrection: 0,
      })
      .returning({ id: sessions.id });
    if (!session) throw new Error("세션을 넣지 못했다");
    await db.insert(attempts).values({
      sessionId: session.id,
      clientAttemptId: talkStartAttemptId(session.id),
      activityNo: TALK_START_ACTIVITY_NO,
      input: {
        v: 1,
        kind: "talk-start",
        step: "final",
        shownWords: [],
        metBefore: [],
        practiceOrder: [],
        teacherKey: "mina",
        prepWords: [],
        carry: { goals: [], words: [] },
        ...leadModeStartField("chat"),
      },
      attemptedAt: NOW,
      status: "done",
    });
    const chatDeps = { chatTopic: () => "weekends and nature" };
    // 수업 첫 말(입구 start)
    h.fake.push(chatTurnRule({ say: "Hi! How are you today?" }));
    const start: TalkLessonLine[] = [];
    await runTalkTurnRequest(chatOpenBody(session.id, "start"), {
      ...h.deps(),
      write: (line) => start.push(line),
      ...chatDeps,
    });
    expect(h.fake.requests.length).toBeGreaterThan(0);

    h.fake.push(chatTurnRule({ say: "Nice!" }));
    await say(session.id, `My name is ${nickname}.`, chatDeps);
    const named = await lastChild(session.id);
    expect(named?.text).toBe(`My name is ${PLACEHOLDER_NAME}.`);
    expect(named?.sentUserMessage).toContain(`My name is ${PLACEHOLDER_NAME}`);
    expect(named?.sentUserMessage).not.toContain(`My name is ${nickname}`);

    h.fake.push(chatTurnRule({ say: "Cool!" }));
    await say(session.id, `I can see the ${word}.`, chatDeps);
    const plain = await lastChild(session.id);
    expect(plain?.text).toBe(`I can see the ${word}.`);
    expect(
      h.fake.requests
        .filter((r) => r.bodyText.includes(CHAT_SYSTEM_MARK))
        .at(-1)?.bodyText,
    ).toContain(`I can see the ${word}.`);
  });
  it("AC-28t Claude 주도 방식에서도 이름을 대는 꼴의 호칭은 아이 행 글 · 요청 본문에서 이름 자리이고 '말했다'가 아니며, 아이가 말한 영어 이름도 요청 본문에서 이름 자리다(AC-28q)", async () => {
    // 기존 방식의 아이 행은 갈림 앞에서 한 번 만들어지므로(lesson-turn) 새 엔진도 같은 가림을 지난다. 설정은 시드 기본값(app)으로 되돌린다
    await setHouseholdSetting(db, "talk.lead_mode", "claude");
    try {
      const profileId = await householdWithWordNickname();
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
      const sessionId = session.id;
      const leadDeps = { leadText: () => TALK_LEAD_TEXT_L3U1 };
      // 처음 스냅숏에 claude 가 적히게 안내문 글을 넘겨 화면 자료를 연다(talk-lead-turn.test.ts newSession 과 같은 꼴)
      if (
        !(await loadTalkLessonView({ sessionId }, { ...h.deps(), ...leadDeps }))
      )
        throw new Error("화면 자료가 없다");
      // 인사(지금 길)는 아이 행 · 선생님 행을 바로 넣는다(talk-lead-turn.test.ts exchange 와 같은 꼴)
      for (let i = 0; i < card.greetingTurns; i++) {
        const rows = await turnsOf(db, sessionId);
        const turnNo = rows.reduce((m, r) => Math.max(m, r.turnNo), 0);
        await db.insert(talkTurns).values([
          {
            sessionId,
            turnNo,
            segment: "greeting",
            speaker: "child",
            text: "I'm good.",
            inputMode: "speech",
            clientAttemptId: `pre-${sessionId}-${turnNo}`,
            recordedAt: NOW,
          },
          {
            sessionId,
            turnNo: turnNo + 1,
            segment: "greeting",
            speaker: "tori",
            text: "Great!",
            move: talkMoveOf({ kind: "ai" }),
            recordedAt: NOW,
          },
        ]);
      }
      const view = await loadTalkLessonView({ sessionId }, h.deps());
      if (view?.step.kind === "advance" && view.step.to === "prep")
        await advanceTalkLesson({ sessionId, to: "prep" }, h.deps());
      const moved = await advanceTalkLesson(
        { sessionId, to: "talk" },
        h.deps(),
      );
      if (!moved.ok || moved.leadTurn !== "start")
        throw new Error("새 엔진 신호가 없다");
      // 대화 첫 차례(아이 말 없이 부르는 입구 start)
      h.fake.push(leadTurnRule({ say: "Hello again! Do you like it?" }));
      const contact = getOutputCheckLists()
        .forbidden.patterns.filter((p) => p.category === "contact")
        .map((p) => p.regex);
      const opened: TalkLessonLine[] = [];
      await runLeadOpenTurn(
        { sessionId, open: "start" },
        { ...h.deps(), ...leadDeps, write: (line) => opened.push(line) },
        {
          db,
          familyId: HOME_FAMILY_ID,
          profileId,
          masker: await maskerFor(db, profileId, contact),
          settings: await getSettings(turnSettings, { db, profileId }),
          at: h.clock.now,
          received: h.clock.now,
          restingP: Promise.resolve(false),
          timer: createStageTimer(() => performance.now()),
        },
      );
      if (opened.at(-1)?.t !== "end") throw new Error("대화 첫 차례가 없다");
      const leadBodies = () =>
        h.fake.requests.filter((r) => r.bodyText.includes(LEAD_STATUS_MARK));

      // 호칭(단원 단어와 같은 글자)을 이름을 대는 꼴로 말한 차례: 가짜 응답이 그 낱말을 돌려줘도 '말했다'가 아니다
      h.fake.push(
        leadTurnRule({
          say: "Nice to meet you!",
          goal_words_i_said: [word],
          child_used_on_own: [word],
        }),
      );
      await say(sessionId, `My name is ${nickname}.`, leadDeps);
      const masked = `My name is ${PLACEHOLDER_NAME}.`;
      const named = await lastChild(sessionId);
      expect(named?.text).toBe(masked);
      expect(named?.saidWords ?? []).toEqual([]);
      expect(await saidDaysOfWord(profileId)).toEqual([]);
      const namedBody = leadBodies().at(-1)?.bodyText ?? "";
      expect(namedBody).toContain(masked);
      expect(namedBody).not.toContain(`My name is ${nickname}`);

      // 아이가 영어 이름을 말한 차례(닉네임을 넣은 뒤에도 영어 이름은 가려짐 — AC-28q, 단위 시험 mask.test 의 통합 몫)
      h.fake.push(leadTurnRule({ say: "Cool!" }));
      await say(sessionId, `I'm ${ENGLISH_NAME}.`, leadDeps);
      const englishBody = leadBodies().at(-1)?.bodyText ?? "";
      expect(englishBody).toContain(`I'm ${PLACEHOLDER_NAME}.`);
      expect(englishBody).not.toContain(`I'm ${ENGLISH_NAME}`);
      expect((await lastChild(sessionId))?.text).toBe(
        `I'm ${PLACEHOLDER_NAME}.`,
      );
    } finally {
      await setHouseholdSetting(db, "talk.lead_mode", "app");
    }
  });
});
