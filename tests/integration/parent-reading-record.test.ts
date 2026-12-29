// 부모 화면의 학습 기록에 보이는 AI 읽기 수업(정본 4절 '최근 기록' · '오늘의 대화 거리' · AC-R21). 저장된 차례와 끝 종이를 시험 DB 에 넣고 서버 함수로
// 읽는다. 갈래의 규칙과 글은 tests/unit/parent-reading-record.test.ts 가 진짜 엔진의 기록으로 본다.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { lessons } from "@/db/schema/content";
import {
  attempts,
  profiles,
  sessions,
  tutorLessons,
  tutorTurns,
} from "@/db/schema/learning";
import { aiCalls } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import {
  readReadingItem,
  readRecent,
  readRecordItem,
} from "@/server/parent/recent";
import { readTopic } from "@/server/parent/topic";
import { TEST_SETTINGS } from "../fixtures/settings";
import { contentOf } from "../fixtures/tutor/engine/seed-lesson";
import {
  ENGLISH_NAME,
  MS_PER_MINUTE,
  NOW,
  resetHousehold,
  setHouseholdSetting,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";
import { insertLesson, openSession } from "./tutor-fixture";

const RECENT = {
  key: "parent.recent_items",
  value: TEST_SETTINGS["parent.recent_items"].value,
};
const NONE = {
  problems: 0,
  alone: 0,
  taught: 0,
  helped: 0,
  aided: 0,
  again: 0,
};
const TODAY = "2026-10-22";
const TITLE = "부엌의 하얀 고양이";
const content = contentOf("six-story");
const check = (id: string) => {
  const found = content.checks.find((c) => c.id === id);
  if (!found) throw new Error(`문항이 없다: ${id}`);
  return found;
};
const [c1, c3] = [check("c1"), check("c3")];

let setup: TalkDb;
let db: Db;
let ctx: ParentContext;
let lessonId: string;

beforeAll(async () => {
  setup = await setupTalkDb();
  db = setup.db;
});
afterAll(async () => {
  await setup?.testDb.drop();
});
beforeEach(async () => {
  await resetHousehold(db);
  const read = await readParentContext({ db, now: NOW });
  if (!read) throw new Error("문맥 없음");
  ctx = read;
  lessonId = await insertLesson(db);
  await db
    .update(lessons)
    .set({ content, listTitle: TITLE })
    .where(eq(lessons.id, lessonId));
});

const ago = (minutes: number) =>
  new Date(NOW.getTime() - minutes * MS_PER_MINUTE);
type Turn = Partial<typeof tutorTurns.$inferInsert> & { at?: number };
const seen: Turn = {
  inputKind: "seen",
  deskKind: "story",
  materialId: "m1",
  input: { kind: "seen", words: [] },
  output: { say: [], desk: { id: "c1", kind: "find" } },
};
const solved = (id: string, text: string, result: string | null): Turn => ({
  segment: "check",
  inputKind: "answer",
  deskKind: id === "c1" ? "find" : "choose",
  materialId: id,
  input: { kind: "answer", answer: text, text },
  output: { say: [], desk: { id: "c3", kind: "choose" } },
  result,
});
const asked: Turn = {
  inputKind: "talk",
  deskKind: "choose",
  materialId: "c3",
  input: { kind: "talk", text: "저는 {NAME}인데 왜 하얘요?" },
  output: {
    say: [
      { type: "talk", ko: "{NAME}, 밀가루가 묻었어요." },
      { type: "sentence", en: "It is flour.", meaningKo: "밀가루예요." },
    ],
    desk: { id: "c3", kind: "choose" },
  },
};
const TURNS = [
  seen,
  solved("c1", "문장", "unaided"),
  asked,
  solved("c3", "답", "aided"),
];
const itemOf = (turn: number, deskId: string, outcome: string) => ({
  turn,
  deskId,
  askKo: "물음",
  outcome,
  answerShown: false,
  helps: outcome === "aided" ? [{ turn: 1, deskId: "m1", kind: "told" }] : [],
});
const RECAP = {
  recap: { items: [itemOf(2, "c1", "unaided"), itemOf(4, "c3", "aided")] },
};

/** 10분 전에 연 수업에 차례를 1분마다 넣는다. at 을 적으면 그 분 앞이다. */
async function lesson(
  turns: Turn[],
  {
    row = {},
    session = {},
    profileId = ctx.profileId,
  }: {
    row?: Partial<typeof tutorLessons.$inferInsert>;
    session?: Partial<typeof sessions.$inferInsert>;
    profileId?: string;
  } = {},
): Promise<string> {
  const id = await openSession(db, { profileId, lessonId, at: ago(10) });
  for (const [i, { at = 9 - i, ...turn }] of turns.entries())
    await db.insert(tutorTurns).values({
      sessionId: id,
      profileId,
      turnNo: i + 1,
      clientAttemptId: `${id}-${i}`,
      segment: "teach",
      inputKind: "answer",
      deskKind: "story",
      createdAt: ago(at),
      ...turn,
    });
  await db
    .update(tutorLessons)
    .set({ phase: "child", ...row })
    .where(eq(tutorLessons.sessionId, id));
  await db
    .update(sessions)
    .set({ status: "in_progress", ...session })
    .where(eq(sessions.id, id));
  return id;
}
const CLOSED = {
  row: { phase: "closed", state: null, recap: RECAP, closedAt: ago(6) },
  session: {
    status: "completed",
    completedAt: ago(6),
    learningDay: TODAY,
  },
} as const;

async function otherChild(): Promise<ParentContext> {
  const [me] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, ctx.profileId));
  if (!me) throw new Error("프로필 없음");
  const { id: _id, ...rest } = me;
  const [other] = await db
    .insert(profiles)
    .values(rest)
    .returning({ id: profiles.id });
  if (!other) throw new Error("둘째 프로필을 넣지 못했다");
  return { ...ctx, profileId: other.id };
}

describe("AC-R21 학습 기록의 줄", () => {
  it("닫힌 수업은 제목 · 시간 · 문제 수 · 스스로 답한 수와 첫 질문이 있고, 이름은 호칭으로 채운다", async () => {
    const id = await lesson(TURNS, CLOSED);
    const [row, ...rest] = await readRecent(ctx);
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      activity: { sessionId: id, title: TITLE, minutes: 4, day: TODAY },
      firstLine: `저는 ${ENGLISH_NAME}인데 왜 하얘요?`,
      erased: false,
      itemId: null,
      reading: { ...NONE, problems: 2, alone: 1, taught: 1 },
    });
  });

  it("하던 수업도 그때까지의 것으로 보이고, 묻지 않았으면 첫 줄이 비며, 연 뒤 한 것이 없는 수업은 줄이 없다", async () => {
    const other = await otherChild();
    await lesson([]);
    expect(await readRecent(ctx)).toEqual([]);
    await db.delete(sessions);
    await lesson([seen, solved("c1", "문장", "wrong")]);
    await lesson([seen], { profileId: other.profileId });
    const rows = await readRecent(ctx);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      activity: { status: "in_progress" },
      firstLine: null,
      reading: { ...NONE, problems: 1, again: 1 },
    });
  });

  it("다른 수업과 함께 마지막 기록의 차례로 서고 줄 수에 든다. 하루 지나 닫힌 때는 차례에 들지 않는다", async () => {
    const write = async (minutes: number) => {
      const [row] = await db
        .insert(sessions)
        .values({
          profileId: ctx.profileId,
          area: "writing",
          level: 1,
          unit: 1,
          kind: "regular",
          status: "aborted",
          startedAt: ago(200),
        })
        .returning({ id: sessions.id });
      await db.insert(attempts).values({
        sessionId: row.id,
        clientAttemptId: `w-${minutes}`,
        activityNo: 1,
        input: { v: 2, kind: "draft", step: "final", text: "I am." },
        attemptedAt: ago(minutes),
        status: "done",
      });
      return row.id;
    };
    const old = await write(100);
    const left = await lesson(
      [
        { ...seen, at: 90 },
        { ...asked, output: null, noReply: "stale", at: 1 },
      ],
      {
        row: { phase: "closed", closedAt: ago(1) },
        session: { status: "aborted", startedAt: ago(95) },
      },
    );
    const mid = await write(50);
    const idsOf = async () =>
      (await readRecent(ctx)).map((r) => r.activity.sessionId);
    expect(await idsOf()).toEqual([mid, left, old]);
    await setHouseholdSetting(db, RECENT.key, 2);
    try {
      expect(await idsOf()).toEqual([mid, left]);
    } finally {
      await setHouseholdSetting(db, RECENT.key, RECENT.value);
    }
  });

  it("원문을 비운 수업은 줄과 시간이 남고 삭제된 기록이 되며, 열어도 글이 없다", async () => {
    const id = await lesson(
      TURNS.map((t) => ({ ...t, input: null, output: null })),
      { ...CLOSED, row: { ...CLOSED.row, recap: null } },
    );
    const [row] = await readRecent(ctx);
    expect(row).toMatchObject({
      activity: { title: TITLE, minutes: 4 },
      firstLine: null,
      erased: true,
      itemId: null,
    });
    expect(row?.reading).toBeUndefined();
    expect(await readReadingItem(ctx, id)).toMatchObject({
      erased: true,
      problems: [],
      questions: [],
    });
  });
});

describe("AC-R21 전체 보기", () => {
  it("읽은 글 · 푼 문제 · 물은 것과 선생님의 답이 있고 이름 자리가 남지 않는다", async () => {
    const id = await lesson(TURNS, CLOSED);
    const item = await readReadingItem(ctx, id);
    expect(item).toMatchObject({
      activity: { sessionId: id, title: TITLE },
      counts: { ...NONE, problems: 2, alone: 1, taught: 1 },
      erased: false,
      stories: [content.story.title],
      problems: [
        { prompt: c1.askEn, answers: ["문장"], outcome: "alone" },
        { prompt: c3.askEn, answers: ["답"], outcome: "taught" },
      ],
      questions: [
        {
          text: `저는 ${ENGLISH_NAME}인데 왜 하얘요?`,
          answer: [
            { type: "talk", ko: `${ENGLISH_NAME}, 밀가루가 묻었어요.` },
            { type: "sentence", en: "It is flour.", meaningKo: "밀가루예요." },
          ],
        },
      ],
    });
    expect(JSON.stringify(item)).not.toContain("{NAME}");
  });

  it("끝 종이가 없는 수업은 차례에서 센 것만 보이고, 편 뜻을 보고 맞힌 것은 스스로 답한 것이 아니다", async () => {
    const id = await lesson(TURNS, {
      row: {
        peeks: [
          { deskId: "c1", sentenceId: c1.answerLines[0], afterTurn: 1, at: 0 },
        ],
      },
    });
    expect(await readReadingItem(ctx, id)).toMatchObject({
      counts: { ...NONE, problems: 2, aided: 2 },
      problems: [{ outcome: "aided" }, { outcome: "aided" }],
    });
    // 줄의 수도 같다
    expect((await readRecent(ctx))[0]?.reading).toEqual({
      ...NONE,
      problems: 2,
      aided: 2,
    });
  });

  it("다른 아이의 수업 · 없는 id · 꼴이 틀린 id · 한 것이 없는 수업 · 다른 종류의 수업은 열리지 않는다", async () => {
    const id = await lesson(TURNS, CLOSED);
    const other = await otherChild();
    expect(await readReadingItem(other, id)).toBeUndefined();
    const empty = await lesson([]);
    const [fixed] = await db
      .insert(sessions)
      .values({
        profileId: ctx.profileId,
        area: "reading",
        kind: "regular",
        status: "aborted",
        startedAt: ago(5),
      })
      .returning({ id: sessions.id });
    for (const wrong of [
      empty,
      fixed.id,
      "00000000-0000-4000-8000-000000000000",
      "x",
    ])
      expect(await readReadingItem(ctx, wrong), wrong).toBeUndefined();
    expect(await readRecordItem(ctx, id)).toBeUndefined();
  });
});

describe("AC-R21 대화 거리", () => {
  it("오늘 AI 읽기 수업을 했으면 그 글의 새 낱말과 예문이 나오고 AI 를 부르지 않는다", async () => {
    await lesson(TURNS, CLOSED);
    const topic = await readTopic(ctx);
    expect(topic).toMatchObject({ when: "today", day: TODAY });
    expect(topic?.phrases[0]).toMatchObject({
      en: content.newWords[0].en,
      ko: content.newWords[0].ko,
    });
    expect(topic?.phrases[0]?.example).toContain(content.newWords[0].en);
    expect(await db.select().from(aiCalls)).toEqual([]);
  });
});
