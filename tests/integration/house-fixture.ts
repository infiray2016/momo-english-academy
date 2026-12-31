// 자료가 든 집 하나를 모든 표에 만든다(다른 가족 spec 설계 4 의 둘째 방법, 13절 C366 — two-families 가 쓴다). 아이의 수업과 답은 앱이 저장하는 꼴로 넣고,
// 그래도 비는 표는 스키마에서 찾아 채운다. 글이 들어가는 칸에는 그 집의 표식을 적어, 다른 집의 답에 나오면 샌 것을 안다. 이름 · PIN 은 지어낸 값이다.
import { randomUUID } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { and, eq, getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { ACCESS_COOKIE_NAME } from "@/core/access-token";
import { TALK_LEAD_TEXT_L3U1 } from "@/core/ai/calls/talk-lead";
import {
  talkClosingAttemptId,
  talkStartAttemptId,
} from "@/core/conversation/attempt";
import { talkMoveOf } from "@/core/conversation/move";
import { CONSENT_VERSION } from "@/core/family/consent";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { TalkLessonSchema } from "@/core/seed/schema/lesson";
import { INPUT_VERSION } from "@/core/session/attempt";
import * as content from "@/db/schema/content";
import * as learning from "@/db/schema/learning";
import * as operations from "@/db/schema/operations";
import { issueFamilyCookie } from "@/server/access/family";
import { startPlacement } from "@/server/actions/placement";
import { createAnthropicClient } from "@/server/ai/client";
import { advanceTalkLesson, loadTalkLessonView } from "@/server/conversation";
import type { Db } from "@/server/db";
import { renewRecoveryCode } from "@/server/parent/pin";
import {
  issueParentToken,
  PARENT_CHILD_COOKIE_NAME,
  PARENT_COOKIE_NAME,
} from "@/server/parent/session";
import { loadSessionView } from "@/server/session";
import { tutorKit } from "@/server/tutor/source";
import { submitDraft } from "@/server/writing/composition";
import {
  createFakeAnthropic,
  messageBody,
} from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  addAttempt,
  addChild,
  addSession,
  COMPOSITION_LEVEL,
  lessonOf,
  newDevice,
  pick,
  TODAY,
  YESTERDAY,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { SPEAKING_LEVEL } from "./speaking-fixture";
import { MS_PER_MINUTE, NOW, setHouseholdSetting } from "./talk-fixture";
import { openSession } from "./tutor-fixture";

const { families, familyConsents, parentAuth, parentAlerts } = operations;
const {
  profiles,
  profileTracks,
  sessions,
  talkTurns,
  talkSummaries,
  tutorTurns,
  unitProgress,
} = learning;
const YEAR_SECONDS = 365 * 86_400;
const OWNER_COLUMNS = ["familyId", "profileId", "sessionId"];

/** 배우는 내용(content)은 집마다 다르지 않아 뺀다. */
export const tables = [
  ...new Set(
    Object.values({ ...learning, ...operations }).filter((t) => is(t, PgTable)),
  ),
] as PgTable[];
/** 가족 · 아이 · 수업에 닿는 칸이 있는 표. */
export const personal = tables.filter((table) =>
  OWNER_COLUMNS.some((name) => name in getTableColumns(table)),
);

export type Row = Record<string, unknown>;
export type Rows = Record<string, Row[]>;
export async function dump(db: Db): Promise<Rows> {
  const all: Rows = {};
  for (const table of tables)
    all[getTableName(table)] = (await db.select().from(table)) as Row[];
  return all;
}

export type House = {
  name: string;
  isHome: boolean;
  familyId: string;
  /** 요청자의 '가족' 탭에만 보이는 별명. */
  label: string;
  /** 이 집의 글마다 든 표식. */
  mark: string;
  pin: string;
  recoveryCode: string;
  /** 수업과 답이 든 아이 · AI 읽기 수업을 하는 중인 아이 · 두고 간 일이 남은 아이(이야기 방식의 회화 포함). */
  child: string;
  sibling: string;
  third: string;
  /** 진행 중이거나 끝난 수업. */
  on: {
    reading: string;
    finished: string;
    guided: string;
    composition: string;
    drafted: string;
    rewrite: string;
    speaking: string;
    placement: string;
    talk: string;
    greetingDone: string;
    preparing: string;
    talking: string;
    chatting: string;
    talkDone: string;
    tutor: string;
    tutorDone: string;
  };
  answer: { guided: string; thinkout: string };
  /** 짧은 준비에서 따라 말할 말. */
  follow: string;
  /** 활동 번호: 생각 꺼내기 · 초고 · 고쳐 쓰기 · 말하기의 질문. */
  no: { thinkout: number; draft: number; rewrite: number; question: number };
  placementItem: string;
  alert: string;
  /** 이 집에 닿는 줄을 알아보는 id(가족 · 아이 · 수업). */
  ids: string[];
  cookies: { access: string; parent: string };
};

/** 이 집의 기기. child 는 이 기기가 고른 아이다. */
export function enter(house: House, child = house.child): void {
  jar.closed = false;
  jar.values.clear();
  jar.values.set(ACCESS_COOKIE_NAME, house.cookies.access);
  jar.values.set(PARENT_COOKIE_NAME, house.cookies.parent);
  jar.values.set(PARENT_CHILD_COOKIE_NAME, child);
  pick(child);
}

/** 칸 하나의 값. 비워도 되는 칸은 글과 사전만 채운다. */
function cellOf(
  column: ReturnType<typeof getTableColumns>[string],
  mark: string,
): unknown {
  const { columnType, enumValues, dataType } = column;
  if (columnType === "PgText") return `${mark}-${randomUUID()}`;
  if (columnType === "PgJsonb" || dataType === "json" || dataType === "custom")
    return { mark };
  if (!column.notNull || column.hasDefault) return undefined;
  if (columnType === "PgArray") return [];
  if (enumValues?.length) return enumValues[0];
  if (dataType === "date") return NOW;
  if (dataType === "boolean") return false;
  if (dataType === "number") return 1;
  if (columnType.startsWith("PgDate")) return TODAY;
  return "1";
}

async function only<T>(rows: Promise<T[]>): Promise<T> {
  const [row] = await rows;
  if (!row) throw new Error("줄을 넣지 못했다");
  return row;
}

const finalOf = (kind: string, more: Row = {}) => ({
  v: INPUT_VERSION,
  kind,
  step: "final",
  ...more,
});
const DONE = { status: "completed", completedAt: NOW, learningDay: TODAY };
/** 이어 할 수 있는 시간(session.resume_hours)을 넘긴 때. */
const LONG_AGO = new Date(NOW.getTime() - 5 * 86_400_000);
const ago = (minutes: number) =>
  new Date(NOW.getTime() - minutes * MS_PER_MINUTE);

/** 그 수업의 활동 번호와, 초고만 남기고 모두 마치는 일. */
async function draftSteps(db: Db, sessionId: string) {
  const view = await loadSessionView({ sessionId }, { db, now: () => NOW });
  if (!view) throw new Error("수업을 열지 못했다");
  const kinds = view.activities.map((a) => a.kind as string);
  const noOf = (kind: string) => {
    const no = kinds.indexOf(kind) + 1;
    if (no === 0) throw new Error(`활동이 없다: ${kind}`);
    return no;
  };
  const finish = async () => {
    for (const [at, kind] of kinds.entries())
      if (kind !== "draft")
        await addAttempt(
          db,
          sessionId,
          at + 1,
          finalOf(
            kind,
            kind === "thinkout"
              ? { failed: true }
              : kind === "preview"
                ? { shownWords: [] }
                : {},
          ),
        );
  };
  return { noOf, finish };
}

export const DRAFT =
  "I have a dog. It is very small. We play every day. I love it.";
/** 초고를 내고 표식이 든 첨삭을 받는다. Claude 는 가짜다. */
async function handInDraft(
  db: Db,
  {
    sessionId,
    draftNo,
    mark,
  }: { sessionId: string; draftNo: number; mark: string },
): Promise<void> {
  const fake = createFakeAnthropic([
    {
      reply: {
        kind: "message",
        body: messageBody({
          model: TEST_SETTINGS["ai.model.writing_feedback"].value,
          json: {
            praise: mark,
            corrections: [
              {
                original: "I love it.",
                corrected: "I love my dog.",
                reason: mark,
              },
            ],
            modelAnswer: `I have a small dog. ${mark}`,
            rubric: { task: 4, grammar: 3, vocabulary: 3 },
          },
        }),
      },
    },
  ]);
  const client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: fake.fetch,
  });
  const later: (() => Promise<void>)[] = [];
  const out = await submitDraft(
    {
      sessionId,
      clientAttemptId: randomUUID(),
      activityNo: draftNo,
      text: DRAFT,
    },
    {
      db,
      now: () => NOW,
      clock: () => NOW,
      client: () => client,
      schedule: (task) => later.push(task),
    },
  );
  if (!out.ok) throw new Error(`초고 ${out.reason}`);
  for (const task of later) await task();
}

/** tutorLessonId 는 진짜 규칙으로 여는 AI 읽기 수업이다. */
export async function furnish(
  db: Db,
  seat: Pick<House, "name" | "isHome" | "label" | "mark" | "pin">,
  tutorLessonId: string,
): Promise<House> {
  const { mark, pin, label, isHome } = seat;
  const ids: string[] = [];
  // ── 가족 · PIN · 기기 ──
  await newDevice();
  if (isHome)
    await db
      .update(families)
      .set({ label })
      .where(eq(families.id, HOME_FAMILY_ID));
  const familyId = isHome
    ? HOME_FAMILY_ID
    : (
        await only(
          db
            .insert(families)
            .values({
              label,
              status: "active",
              codeLookup: `${mark}-코드`,
              ownCodeSetAt: NOW,
              createdAt: NOW,
              startedAt: NOW,
            })
            .returning({ id: families.id }),
        )
      ).id;
  await db
    .insert(familyConsents)
    .values({ familyId, noticeVersion: CONSENT_VERSION, agreedAt: NOW });
  const pinHash = await hash(pin);
  await db
    .insert(parentAuth)
    .values({ kind: "pin", familyId, pinHash, updatedAt: NOW });
  const access = isHome
    ? (jar.values.get(ACCESS_COOKIE_NAME) ?? "")
    : await issueFamilyCookie({
        familyId,
        generation: 1,
        keyMaterial: process.env.ACCESS_CODE_HASH ?? "",
        now: NOW,
        ttlSeconds: YEAR_SECONDS,
      });
  const parent = await issueParentToken({
    pinHash,
    sessionMinutes: TEST_SETTINGS["parent.session_minutes"].value,
    now: NOW,
  });
  if (!parent) throw new Error("부모 쿠키를 만들지 못했다");
  jar.values.set(ACCESS_COOKIE_NAME, access);
  const kept = await renewRecoveryCode(pin, { db, now: NOW });
  if (!kept.ok) throw new Error(`복구 코드 ${kept.reason}`);

  // ── 아이 ──
  const add = async (
    name: string,
    order: number,
    startLevels: Parameters<typeof addChild>[1]["startLevels"],
  ) => {
    const id = await addChild(db, {
      displayName: `${mark}-${name}`,
      englishName: `${mark}-${name}`,
      startLevels,
      order,
      familyId,
    });
    await db
      .update(profiles)
      .set({ toriNickname: `${mark}-별명` })
      .where(eq(profiles.id, id));
    return id;
  };
  const levels = { reading: 1, writing: COMPOSITION_LEVEL, talk: 1 };
  const child = await add("하나", 0, levels);
  const sibling = await add("두리", 1, { ...levels, speaking: SPEAKING_LEVEL });
  const third = await add("세리", 2, levels);
  pick(child);

  // ── 읽기 · 쓰기 · 말하기 · 배치 평가 ──
  const reading = await addSession(db, child, "reading");
  const finished = await addSession(db, child, "reading", {
    ...(DONE as Row),
    score: 1,
  });
  const guided = await addSession(db, child, "writing", DONE as Row);
  const guidedAnswer = await addAttempt(
    db,
    guided,
    1,
    finalOf("writing-guided", {
      sentences: [`I like ${mark}.`],
      correct: [true],
    }),
    {
      aiFeedback: {
        state: "ok",
        value: {
          praise: mark,
          sentences: [{ index: 0, correct: true }],
          fixes: [],
        },
      },
    },
  );
  const composition = await addSession(db, child, "writing", {
    level: COMPOSITION_LEVEL,
    writingPart: "draft",
  });
  const { noOf, finish } = await draftSteps(db, composition);
  await finish();
  const thinkoutNo = noOf("thinkout");
  const draftNo = noOf("draft");
  const thinkout = await addAttempt(db, composition, thinkoutNo, {
    v: 1,
    kind: "thinkout",
    step: "progress",
    turn: 1,
    answer: null,
    question: mark,
    options: ["가", "나"],
    historyEntry: "",
  });
  const placed = await startPlacement("speaking");
  if (!placed.ok || placed.screen.kind !== "item")
    throw new Error("배치 평가를 열지 못했다");
  const placementItem = placed.screen.itemId;
  const placement = (
    await db
      .select({ id: sessions.id, of: sessions.profileId })
      .from(sessions)
      .where(eq(sessions.kind, "placement"))
  ).find((s) => s.of === child)?.id;
  if (!placement) throw new Error("배치 평가가 없다");

  // ── 둘째: 초고를 내고 첨삭을 받은 뒤의 고쳐 쓰기 · AI 가 듣는 말하기 ──
  pick(sibling);
  const drafted = await addSession(db, sibling, "writing", {
    level: COMPOSITION_LEVEL,
    writingPart: "draft",
    startedAt: ago(60),
  });
  await (await draftSteps(db, drafted)).finish();
  await handInDraft(db, { sessionId: drafted, draftNo, mark });
  const rewrite = await addSession(db, sibling, "writing", {
    level: COMPOSITION_LEVEL,
    writingPart: "rewrite",
  });
  const speaking = await addSession(db, sibling, "speaking", {
    level: SPEAKING_LEVEL,
  });
  const rewriteNo = (await draftSteps(db, rewrite)).noOf("rewrite");
  const questionNo = (await draftSteps(db, speaking)).noOf("question");
  // 인사를 마친 회화. 셋째 것은 대화 토막까지 가 있다(힌트가 열린다)
  const { greetingTurns } = TalkLessonSchema.parse(
    (await lessonOf(db, "talk")).content,
  ).card;
  const greeted = async () => {
    const sessionId = await addSession(db, sibling, "talk", {
      talkSegment: "greeting",
    });
    await loadTalkLessonView({ sessionId }, { db, now: () => NOW });
    for (let turnNo = 1; turnNo <= greetingTurns; turnNo += 1)
      await db.insert(talkTurns).values([
        {
          sessionId,
          turnNo,
          segment: "greeting",
          speaker: "child",
          text: mark,
          inputMode: "speech",
          clientAttemptId: `${sessionId}-${turnNo}`,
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
    return sessionId;
  };
  const go = async (sessionId: string, to: "prep" | "talk") => {
    const moved = await advanceTalkLesson(
      { sessionId, to },
      { now: () => NOW },
    );
    if (!moved.ok) throw new Error(`${to} 토막으로 넘기지 못했다`);
    return moved;
  };
  // 참여를 마쳤지만 아직 이야기하는 중인 회화는 여럿일 수 있다
  const stillOpen = (sessionId: string) =>
    db
      .update(sessions)
      .set({ status: "completed", completedAt: NOW, learningDay: TODAY })
      .where(eq(sessions.id, sessionId));
  const greetingDone = await greeted();
  await stillOpen(greetingDone);
  const preparing = await greeted();
  const follow = (await go(preparing, "prep")).prep?.words[0]?.modelLine;
  if (!follow) throw new Error("따라 말할 낱말이 없다");
  await stillOpen(preparing);
  const talking = await greeted();
  await go(talking, "prep");
  await go(talking, "talk");
  // 읽기의 첫 단원을 통과했다(지난 수업이 열린다)
  const ofReading = (table: typeof unitProgress | typeof profileTracks) =>
    and(eq(table.profileId, sibling), eq(table.area, "reading"));
  const passed = await only(
    db
      .update(unitProgress)
      .set({ passedAt: ago(90) })
      .where(ofReading(unitProgress))
      .returning(),
  );
  await db
    .insert(unitProgress)
    .values({ ...passed, id: randomUUID(), unit: 2, passedAt: null });
  await db
    .update(profileTracks)
    .set({ unit: 2 })
    .where(ofReading(profileTracks));

  // ── 셋째: 두고 간 일 — 홈과 수업 목록이 열릴 때 앱이 스스로 닫거나 다시 한다 ──
  pick(third);
  const waiting = await addSession(db, third, "writing", {
    ...(DONE as Row),
    level: COMPOSITION_LEVEL,
    writingPart: "draft",
    startedAt: ago(120),
  });
  await addAttempt(
    db,
    waiting,
    draftNo,
    finalOf("draft", { text: `${DRAFT} ${mark}` }),
    {
      status: "awaiting_feedback",
      aiFeedback: { state: "pending", failures: 0, refusals: 0 },
    },
  );
  const stale = await addSession(db, third, "writing", {
    level: COMPOSITION_LEVEL,
    writingPart: "draft",
    startedAt: LONG_AGO,
  });
  // 쓰다 만 초고. 같은 수업을 다시 열면 앱이 가장 늦게 시작한 초고의 글을 새 세션에 옮긴다
  const unfinished = await addSession(db, third, "writing", {
    level: COMPOSITION_LEVEL,
    writingPart: "draft",
    status: "aborted",
    learningDay: TODAY,
    startedAt: ago(-1),
  });
  await addAttempt(db, unfinished, draftNo, {
    v: INPUT_VERSION,
    kind: "draft",
    step: "progress",
    text: `${DRAFT} ${mark}`,
  });
  const left = await addSession(db, third, "talk", {
    status: "aborted",
    learningDay: TODAY,
    talkSegment: "talk",
  });
  await setHouseholdSetting(db, "talk.lead_mode", "chat");
  const chatting = await addSession(db, third, "talk", {
    talkSegment: "greeting",
  });
  await loadTalkLessonView(
    { sessionId: chatting },
    { db, now: () => NOW, leadText: () => TALK_LEAD_TEXT_L3U1 },
  );
  await db
    .update(sessions)
    .set({ talkSegment: "talk" })
    .where(eq(sessions.id, chatting));
  const say = `What do you like? ${mark}`;
  await db.insert(talkTurns).values({
    sessionId: chatting,
    turnNo: 50,
    segment: "talk",
    speaker: "tori",
    text: say,
    toriRewrite: JSON.stringify({
      listen_sentence: "",
      say,
      say_ko: "",
      wrap_up: false,
    }),
    move: talkMoveOf({
      kind: "ai",
      chat: { level: {}, madeUp: [], facts: [], run: 0 },
    }),
    recordedAt: NOW,
  });
  await setHouseholdSetting(
    db,
    "talk.lead_mode",
    TEST_SETTINGS["talk.lead_mode"].value,
  );
  pick(child);

  // ── 회화 ──
  const talk = await addSession(db, child, "talk", { talkSegment: "greeting" });
  await loadTalkLessonView({ sessionId: talk }, { db, now: () => NOW });
  await db
    .update(talkTurns)
    .set({ text: mark })
    .where(eq(talkTurns.sessionId, talk));
  const talkDone = await addSession(db, child, "talk", {
    ...(DONE as Row),
    talkSegment: "wrap_up",
  });
  const [opening] = (
    await db
      .select()
      .from(learning.attempts)
      .where(eq(learning.attempts.sessionId, talk))
  ).filter((a) => a.clientAttemptId === talkStartAttemptId(talk));
  if (!opening) throw new Error("회화의 처음 기록이 없다");
  await addAttempt(db, talkDone, opening.activityNo, opening.input, {
    clientAttemptId: talkStartAttemptId(talkDone),
  });
  await addAttempt(db, talkDone, 99, null, {
    clientAttemptId: talkClosingAttemptId(talkDone),
    aiFeedback: {
      state: "ready",
      value: {
        farewell: mark,
        farewellKo: mark,
        goodLines: [mark],
        nextTime: [],
      },
    },
  });
  await db.insert(talkTurns).values({
    sessionId: talkDone,
    turnNo: 1,
    segment: "talk",
    speaker: "child",
    text: mark,
    recordedAt: NOW,
  });
  await db.insert(talkSummaries).values({
    profileId: child,
    sessionId: talkDone,
    learningDay: TODAY,
    summary: mark,
    recordedAt: NOW,
  });

  // 한 집에만 있는 기록. 두 집의 자료가 같으면 '오늘 한 영역'처럼 모아서 보이는 값에 다른 집의 것이 섞여도 보이지 않는다
  if (!isHome)
    for (const learningDay of [TODAY, YESTERDAY])
      ids.push(
        await addSession(db, child, "speaking", {
          ...(DONE as Row),
          learningDay,
          level: SPEAKING_LEVEL,
          startedAt: ago(200),
        }),
      );

  // ── AI 읽기 수업 ──
  const lessonAt = {
    lessonId: tutorLessonId,
    kit: tutorKit,
    at: ago(10),
  };
  const tutor = await openSession(db, { ...lessonAt, profileId: sibling });
  const staleTutor = await openSession(db, {
    ...lessonAt,
    profileId: third,
    at: LONG_AGO,
  });
  // 한 영역에 진행 중인 수업은 하나라, 끝난 것은 하는 중인 읽기 수업을 잠깐 비켜 두고 연다
  const setStatus = (id: string, over: Row) =>
    db.update(sessions).set(over).where(eq(sessions.id, id));
  await setStatus(reading, { status: "aborted" });
  const tutorDone = await openSession(db, { ...lessonAt, profileId: child });
  await setStatus(tutorDone, DONE);
  await setStatus(reading, { status: "in_progress" });
  await db
    .update(learning.tutorLessons)
    .set({ phase: "closed", state: null, closedAt: ago(6) })
    .where(eq(learning.tutorLessons.sessionId, tutorDone));
  for (const [sessionId, profileId] of [
    [tutor, sibling],
    [tutorDone, child],
  ] as const)
    await db.insert(tutorTurns).values({
      sessionId,
      profileId,
      turnNo: 1,
      clientAttemptId: `${sessionId}-1`,
      segment: "teach",
      inputKind: "talk",
      deskKind: "story",
      materialId: "m1",
      input: { kind: "talk", text: mark },
      output: { say: [{ type: "talk", ko: mark }] },
      createdAt: ago(5),
    });

  const alert = (
    await only(
      db
        .insert(parentAlerts)
        .values({
          familyId,
          profileId: child,
          kind: "mic_unavailable",
          value: { code: "not-allowed", browser: mark },
          learningDay: TODAY,
          createdAt: NOW,
        })
        .returning({ id: parentAlerts.id }),
    )
  ).id;
  // 집 전체의 알림에는 아이가 없어 가족만이 주인을 말한다
  await db.insert(parentAlerts).values({
    familyId,
    kind: "mic_unavailable",
    value: { code: "not-allowed", browser: mark },
    learningDay: YESTERDAY,
    createdAt: ago(60),
  });

  // ── 아직 줄이 없는 표 ──
  const on = {
    reading,
    finished,
    guided,
    composition,
    drafted,
    rewrite,
    speaking,
    placement,
    talk,
    greetingDone,
    preparing,
    talking,
    chatting,
    talkDone,
    tutor,
    tutorDone,
  };
  ids.push(familyId, child, sibling, third);
  ids.push(waiting, stale, unfinished, left, staleTutor);
  ids.push(...Object.values(on));
  const word = await only(
    db.select({ id: content.vocab.id }).from(content.vocab).limit(1),
  );
  const refs: Row = {
    familyId,
    profileId: child,
    sessionId: talkDone,
    lessonId: (await lessonOf(db, "talk")).id,
    vocabId: word.id,
  };
  const now = await dump(db);
  for (const table of personal) {
    if (now[getTableName(table)]?.some(touches(ids))) continue;
    const row = Object.fromEntries(
      Object.entries(getTableColumns(table)).map(([name, column]) => [
        name,
        name in refs ? refs[name] : cellOf(column, mark),
      ]),
    );
    await db.insert(table).values(row);
  }
  jar.values.clear();
  return {
    ...seat,
    familyId,
    recoveryCode: kept.recoveryCode,
    child,
    sibling,
    third,
    on,
    answer: { guided: guidedAnswer, thinkout },
    follow,
    no: {
      thinkout: thinkoutNo,
      draft: draftNo,
      rewrite: rewriteNo,
      question: questionNo,
    },
    placementItem,
    alert,
    ids,
    cookies: { access, parent },
  };
}

/** 그 id 가운데 하나가 어느 칸에든 있는 줄인가. */
export const touches = (ids: readonly string[]) => (row: Row) => {
  const text = JSON.stringify(row);
  return ids.some((id) => text.includes(id));
};
