// '학습 시간' · '저장 공간' · '학습 기록'의 자료(부모 화면 1차 묶음 바 — AC-P2 · AC-P3 · AC-P4 · AC-P11 의 저장 공간 몫). 시험 DB 에 기록을 넣고 서버
// 함수로 읽는다. 순수 셈과 그림은 tests/unit/parent-learning-usage.test.ts 가 본다.
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TALK_CLOSING_ACTIVITY_NO } from "@/core/conversation/attempt";
import { LESSON_SCHEMAS } from "@/core/seed/schema/lesson";
import { AREAS, type Area } from "@/core/seed/structure";
import { activitiesOf } from "@/core/session/preview";
import { lessons } from "@/db/schema/content";
import { attempts, profiles, sessions, talkTurns } from "@/db/schema/learning";
import type { Db } from "@/server/db";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import { readLearningUsage } from "@/server/parent/learning-usage";
import { readRecent, readRecordItem } from "@/server/parent/recent";
import { readStorage } from "@/server/parent/storage";
import { readToday } from "@/server/parent/today";
import { readWeek } from "@/server/parent/week";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  ENGLISH_NAME,
  MS_PER_MINUTE,
  NOW,
  resetHousehold,
  setHouseholdSetting,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";

const CAP = TEST_SETTINGS["parent.activity_gap_cap_minutes"].value;
const LIMIT_MB = TEST_SETTINGS["db.size_limit_mb"].value;
const RECENT = TEST_SETTINGS["parent.recent_items"].value;
const TODAY = "2026-10-22"; // 목요일
const MONDAY = "2026-10-19";
const LAST_FRIDAY = "2026-10-16";
const MINUTES_PER_DAY = 24 * 60;

let setup: TalkDb;
let db: Db;
let ctx: ParentContext;
let made = 0;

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
});

/** 며칠 전 같은 시각(19시)에서 몇 분 앞. */
const ago = (minutes: number, days = 0) =>
  new Date(NOW.getTime() - (days * MINUTES_PER_DAY + minutes) * MS_PER_MINUTE);

async function lessonOf(area: Area) {
  const [row] = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.area, area),
        eq(lessons.level, 1),
        eq(lessons.unit, 1),
        eq(lessons.kind, "assigned"),
      ),
    )
    .orderBy(lessons.lessonNo)
    .limit(1);
  if (!row) throw new Error(`시험 시드에 수업이 없다: ${area}`);
  return row;
}

/** 오늘 10분 전에 시작해 지금 끝낸 정규 수업(기본). */
async function session({
  area,
  ...over
}: Partial<typeof sessions.$inferInsert> & { area: Area }): Promise<string> {
  const [row] = await db
    .insert(sessions)
    .values({
      profileId: ctx.profileId,
      area,
      level: 1,
      unit: 1,
      lessonId: (await lessonOf(area)).id,
      kind: "regular",
      status: "completed",
      startedAt: ago(10),
      completedAt: NOW,
      learningDay: TODAY,
      ...over,
    })
    .returning({ id: sessions.id });
  if (!row) throw new Error("세션을 넣지 못했다");
  return row.id;
}

async function attempt(
  sessionId: string,
  activityNo: number,
  input: object | null,
  at = ago(5),
  aiFeedback: object | null = null,
): Promise<string> {
  made += 1;
  const [row] = await db
    .insert(attempts)
    .values({
      sessionId,
      clientAttemptId: `parent-usage-${made}`,
      activityNo,
      input: input && { v: 2, step: "final", ...input },
      attemptedAt: at,
      aiFeedback,
      status: "done",
    })
    .returning({ id: attempts.id });
  if (!row) throw new Error("시도를 넣지 못했다");
  return row.id;
}

async function turn(
  sessionId: string,
  turnNo: number,
  text: string | null,
  over: Partial<typeof talkTurns.$inferInsert> = {},
) {
  await db.insert(talkTurns).values({
    sessionId,
    turnNo,
    segment: "talk",
    speaker: "child",
    inputMode: "speech",
    text,
    recordedAt: ago(4),
    ...over,
  });
}

/** 그 영역 첫 수업에서 종류가 맞는 첫 활동의 번호와 수업. */
async function placed<A extends "reading" | "writing" | "speaking">(
  area: A,
  kind: string,
) {
  const row = await lessonOf(area);
  const lesson = LESSON_SCHEMAS[area].parse(row.content);
  const activities = activitiesOf({
    area,
    level: 1,
    content: lesson.content,
    ...(lesson.teach ? { teach: lesson.teach } : {}),
  } as Parameters<typeof activitiesOf>[0]);
  const at = activities.findIndex((a) => a.kind === kind);
  if (at < 0) throw new Error(`활동이 없다: ${area} ${kind}`);
  return { no: at + 1, row, lesson };
}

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

describe("학습 시간", () => {
  it("이번 주와 지난주(AC-P2)가 손으로 센 값이고, 학습 현황 탭의 수와 같다", async () => {
    // 지난주 금요일: 읽기 5분
    await session({
      area: "reading",
      startedAt: ago(5, 6),
      completedAt: ago(0, 6),
      learningDay: LAST_FRIDAY,
    });
    // 월요일: 쓰기 3분 끝냄
    await session({
      area: "writing",
      startedAt: ago(3, 3),
      completedAt: ago(0, 3),
      learningDay: MONDAY,
    });
    // 오늘: 말하기 4분 끝냄, 회화 2분 하다가 둠
    await session({ area: "speaking", startedAt: ago(4) });
    const stopped = await session({
      area: "talk",
      startedAt: ago(6),
      status: "aborted",
      completedAt: null,
    });
    await turn(stopped, 1, "I like milk.", { recordedAt: ago(4) });

    const { thisWeek, lastWeek } = await readLearningUsage(ctx);
    expect(thisWeek.fromDay).toBe(MONDAY);
    expect(thisWeek.minutes).toBe(9);
    expect(thisWeek.days.map((d) => d.minutes)).toEqual([
      3,
      null,
      null,
      6,
      null,
      null,
      null,
    ]);
    expect(
      thisWeek.areas.map((a) => [a.minutes, a.started, a.finished, a.aborted]),
    ).toEqual([
      [0, 0, 0, 0],
      [3, 1, 1, 0],
      [4, 1, 1, 0],
      [2, 1, 0, 1],
    ]);
    expect(lastWeek).toMatchObject({ minutes: 5, any: true });

    const week = await readWeek(ctx);
    expect(thisWeek.minutes).toBe(week.totals.minutes);
    expect(thisWeek.total.finished).toBe(week.totals.finished);
    expect(thisWeek.days[3]?.minutes).toBe(
      (await readToday(ctx)).totals.minutes,
    );
  });

  it("긴 쉼(AC-P3)은 상한만큼만 들고, 중단한 수업도 시간이 나온다", async () => {
    const id = await session({
      area: "reading",
      startedAt: ago(100),
      status: "aborted",
      completedAt: null,
    });
    await attempt(id, 1, { kind: "today" }, ago(97));
    await attempt(id, 2, { kind: "today" }, ago(20));
    const { thisWeek } = await readLearningUsage(ctx);
    expect(thisWeek.minutes).toBe(3 + CAP);
    expect(thisWeek.hours.reduce((n, h) => n + h.minutes, 0)).toBe(3 + CAP);
    expect(thisWeek.total).toEqual({ started: 1, finished: 0, aborted: 1 });
  });
});

describe("첫 활동도 넘기지 않은 수업", () => {
  it("앱을 닫아 기록 없이 중단된 수업은 시작에도 중단에도 없고, 그 주는 기록 없음이다", async () => {
    await session({ area: "reading", status: "aborted", completedAt: null });
    const { thisWeek } = await readLearningUsage(ctx);
    expect(thisWeek.any).toBe(false);
    expect(thisWeek.total).toEqual({ started: 0, finished: 0, aborted: 0 });
    expect(thisWeek.days.every((d) => d.minutes === null)).toBe(true);
  });
});

describe("저장 공간", () => {
  it("저장 공간(AC-P11): DB 크기를 재고 한도를 설정값에서 읽으며, 글이 남은 이 아이의 대화만 센다", async () => {
    const kept = await session({ area: "talk" });
    await turn(kept, 1, "I like milk.");
    const erased = await session({ area: "talk" });
    await turn(erased, 1, null);
    const theirs = await otherChild();
    const other = await session({ area: "talk", profileId: theirs.profileId });
    await turn(other, 1, "I like tea.");

    const storage = await readStorage(ctx);
    expect(storage.size?.usedMb).toBeGreaterThan(0);
    expect(storage).toMatchObject({ size: { limitMb: LIMIT_MB }, talks: 1 });
  });
});

describe("학습 기록", () => {
  it("선생님만 말하고 끝난 대화와 표지 행만 있는 대화는 없고, 표지 행의 시각은 차례를 바꾸지 않는다", async () => {
    const greeted = await session({ area: "talk" });
    await turn(greeted, 1, "Hi!", { speaker: "tori" });
    const writing = await session({ area: "writing" });
    await attempt(writing, 1, { kind: "draft", text: "I am." }, ago(2));
    const talk = await session({ area: "talk" });
    await turn(talk, 1, "I like milk.", { recordedAt: ago(4) });
    await attempt(talk, TALK_CLOSING_ACTIVITY_NO, null, ago(0));
    expect((await readRecent(ctx)).map((r) => r.activity.sessionId)).toEqual([
      writing,
      talk,
    ]);
  });

  it("글이 있는 수업을 새것부터 내고, 넘기기만 한 수업과 배치 평가는 없다", async () => {
    const speaking = await session({ area: "speaking", completedAt: ago(3) });
    const said = await attempt(
      speaking,
      1,
      {
        kind: "repeat-sentence",
        heard: ["I see a cow. It is big."],
        failures: 0,
      },
      ago(5),
    );
    const talk = await session({ area: "talk", englishSentences: 1 });
    await turn(talk, 1, "Hi!", { speaker: "tori", recordedAt: ago(5) });
    await turn(talk, 1, "I am {NAME}.", { recordedAt: ago(1) });
    const passed = await session({ area: "reading" });
    await attempt(passed, 1, { kind: "today" }, ago(0));
    const placement = await session({ area: "writing", kind: "placement" });
    await attempt(placement, 1, { kind: "draft", text: "I am." }, ago(0));

    const records = await readRecent(ctx);
    expect(records.map((r) => r.activity.sessionId)).toEqual([talk, speaking]);
    expect(records[0]).toMatchObject({
      firstLine: `I am ${ENGLISH_NAME}.`,
      erased: false,
      itemId: null,
    });
    expect(records[1]).toMatchObject({
      firstLine: "I see a cow.",
      erased: false,
      itemId: said,
    });
    expect(records[1]?.activity.title).toBe(
      (await lessonOf("speaking")).listTitle,
    );
  });

  it("며칠 전에 두고 간 수업과 먼저 끝낸 수업도 마지막 기록의 차례로 선다", async () => {
    const left = await session({
      area: "writing",
      startedAt: ago(0, 20),
      status: "in_progress",
      completedAt: null,
      learningDay: null,
    });
    await attempt(
      left,
      1,
      { kind: "draft", step: "progress", text: "My room is big." },
      ago(0, 2),
    );
    const older = await session({
      area: "speaking",
      startedAt: ago(5, 3),
      completedAt: ago(0, 3),
      learningDay: MONDAY,
    });
    await attempt(
      older,
      1,
      { kind: "repeat-word", heard: ["cow"], failures: 0 },
      ago(1, 3),
    );
    const records = await readRecent(ctx);
    expect(
      records.map((r) => [r.activity.sessionId, r.activity.day, r.firstLine]),
    ).toEqual([
      [left, "2026-10-20", "My room is big."],
      [older, MONDAY, "cow"],
    ]);
  });

  it("끝낸 지 오래된 수업 하나뿐이어도 그 줄이 있다", async () => {
    const id = await session({
      area: "speaking",
      startedAt: ago(5, 30),
      completedAt: ago(0, 30),
      learningDay: "2026-09-22",
    });
    await attempt(
      id,
      1,
      { kind: "repeat-word", heard: ["cow"], failures: 0 },
      ago(1, 30),
    );
    expect((await readRecent(ctx)).map((r) => r.activity.day)).toEqual([
      "2026-09-22",
    ]);
  });

  it("줄 수는 설정값만큼이고, 다른 아이의 더 새로운 수업이 자리를 차지하지 않는다", async () => {
    for (const minutes of [1, 2, 3]) {
      const id = await session({ area: "writing", completedAt: null });
      await attempt(id, 1, { kind: "draft", text: "I am." }, ago(minutes));
    }
    expect(await readRecent(ctx)).toHaveLength(3);
    const theirs = await otherChild();
    const other = await session({
      area: "writing",
      profileId: theirs.profileId,
    });
    await attempt(other, 1, { kind: "draft", text: "I am." }, ago(0));
    await setHouseholdSetting(db, "parent.recent_items", 2);
    try {
      expect(await readRecent(ctx)).toHaveLength(2);
    } finally {
      await setHouseholdSetting(db, "parent.recent_items", RECENT);
    }
  });

  it("원문을 지운 수업은 줄과 시간이 남고 삭제된 기록이 된다", async () => {
    const writing = await session({ area: "writing" });
    const id = await attempt(writing, 1, null);
    const talk = await session({ area: "talk" });
    await turn(talk, 1, null);
    const records = await readRecent(ctx);
    expect(records).toHaveLength(2);
    for (const r of records) {
      expect(r).toMatchObject({ erased: true, firstLine: null, itemId: null });
      expect(r.activity.minutes).toBeGreaterThan(0);
    }
    expect(await readRecordItem(ctx, id)).toMatchObject({
      erased: true,
      lines: [],
    });
  });
});

describe("기록 하나의 전체 보기", () => {
  it("읽기 문항은 물음과 고른 답을 보이고, 첫 답이 틀리면 정답을 함께 낸다", async () => {
    const { no, lesson } = await placed("reading", "reading-question");
    const question =
      "questions" in lesson.content && lesson.content.questions[0];
    if (!question || !("prompt" in question)) throw new Error("문항 없음");
    const wrong = (question.answerNo % question.options.length) + 1;
    const id = await session({ area: "reading" });
    const item = await attempt(id, no, {
      kind: "reading-question",
      tries: [wrong, question.answerNo],
    });
    const right = question.options[question.answerNo - 1];
    expect((await readRecordItem(ctx, item))?.lines).toEqual([
      {
        key: `${no}-0`,
        prompt: question.prompt,
        answers: [question.options[wrong - 1], right],
        right,
        graded: true,
        spare: false,
      },
    ]);
  });

  it("쓰기 1단계 문항의 답은 채점과 같은 규칙으로 이은 글이고, 맞은 답에는 정답을 덧붙이지 않는다", async () => {
    const { no, lesson } = await placed("writing", "writing-item");
    const first =
      "items" in lesson.content ? lesson.content.items[0] : undefined;
    if (!first) throw new Error("문항 없음");
    const answer =
      "options" in first
        ? { kind: "choice", no: first.answerNo }
        : first.type === "dictation"
          ? { kind: "text", text: first.accepted[0] }
          : {
              kind: "tiles",
              pieces:
                "cards" in first
                  ? first.accepted[0]?.split(" ")
                  : [...(first.accepted[0] ?? "")],
            };
    const id = await session({ area: "writing" });
    const item = await attempt(id, no, {
      kind: "writing-item",
      tries: [answer],
    });
    const lines = (await readRecordItem(ctx, item))?.lines;
    expect(lines).toHaveLength(1);
    expect(lines?.[0]).toMatchObject({
      answers: [
        "options" in first
          ? first.options[first.answerNo - 1]
          : first.accepted[0],
      ],
      right: null,
    });
    expect((await readRecent(ctx))[0]?.firstLine).toBe(lines?.[0]?.answers[0]);
  });

  it("말하기는 따라 말할 글과 인식된 글을 함께 보인다. 어느 시도의 주소로 들어와도 그 수업 전부다", async () => {
    const { no, lesson } = await placed("speaking", "repeat-word");
    if (!("repeat" in lesson.content)) throw new Error("따라 말하기 없음");
    const id = await session({ area: "speaking" });
    const one = await attempt(
      id,
      no,
      { kind: "repeat-word", heard: ["cap", "cat"], failures: 0 },
      ago(5),
    );
    // 활동 차례에 없는 번호(내용이 바뀐 옛 수업)는 물음 없이 아이의 말만 나온다
    const two = await attempt(
      id,
      900,
      { kind: "own-speak", heard: ["I like cats."] },
      ago(4),
    );
    const expected = [
      {
        key: `${no}-0`,
        prompt: lesson.content.repeat.words[0],
        answers: ["cap", "cat"],
        right: null,
        graded: false,
        spare: false,
      },
      {
        key: "900-0",
        prompt: null,
        answers: ["I like cats."],
        right: null,
        graded: false,
        spare: false,
      },
    ];
    expect((await readRecordItem(ctx, one))?.lines).toEqual(expected);
    expect((await readRecordItem(ctx, two))?.lines).toEqual(expected);
  });

  it("내용이 지금 규격에 맞지 않는 옛 수업은 오류 없이 아이의 글만 낸다", async () => {
    const { no, row } = await placed("speaking", "repeat-word");
    const { id: _id, ...rest } = row;
    const [old] = await db
      .insert(lessons)
      .values({
        ...rest,
        revision: rest.revision + 900,
        content: { ...(rest.content as object), oldField: 1 },
      })
      .returning({ id: lessons.id });
    if (!old) throw new Error("옛 수업을 넣지 못했다");
    try {
      const id = await session({ area: "speaking", lessonId: old.id });
      const item = await attempt(id, no, {
        kind: "repeat-word",
        heard: ["cow"],
        failures: 0,
      });
      expect((await readRecordItem(ctx, item))?.lines).toMatchObject([
        { prompt: null, answers: ["cow"], right: null },
      ]);
      expect((await readRecent(ctx))[0]?.firstLine).toBe("cow");
    } finally {
      await db.delete(sessions).where(eq(sessions.lessonId, old.id));
      await db.delete(lessons).where(eq(lessons.id, old.id));
    }
  });

  it("쓰기 4 · 5단계의 고친 문장은 둘째 답이고, 확인 결과가 함께 있다", async () => {
    const id = await session({ area: "writing" });
    const fix = {
      original: "runs",
      corrected: "run",
      reason: "{NAME}, I 뒤에는 run",
    };
    const item = await attempt(
      id,
      900,
      { kind: "writing-guided", sentences: ["I runs."] },
      ago(5),
      {
        state: "ok",
        value: {
          praise: "{NAME}, 잘 썼어요.",
          sentences: [{ index: 0, correct: false }],
          fixes: [{ sentenceIndex: 0, distractors: ["ran"], ...fix }],
        },
      },
    );
    await attempt(
      id,
      900,
      { kind: "writing-guided-fix", step: "progress", fixed: ["I run."] },
      ago(4),
    );
    const record = await readRecordItem(ctx, item);
    expect(record?.lines[0]?.answers).toEqual(["I runs.", "I run."]);
    expect(record?.feedback).toMatchObject([
      {
        praise: `${ENGLISH_NAME}, 잘 썼어요.`,
        fixes: [
          {
            original: "runs",
            corrected: "run",
            reason: `${ENGLISH_NAME}, I 뒤에는 run`,
          },
        ],
        modelAnswer: null,
      },
    ]);
  });

  describe("첨삭", () => {
    const MODEL = "I have a dog. {NAME} likes it.";
    const ready = (praise = "{NAME}, 잘 썼어요.") => ({
      state: "ready",
      value: {
        praise,
        corrections: [
          { original: "I has", corrected: "I have", reason: "I 뒤에는 have" },
        ],
        modelAnswer: MODEL,
        rubric: { task: 3, grammar: 3, vocabulary: 3 },
      },
    });
    /** 끝낸 초고(며칠 전)와 그 시도. */
    async function draft(days: number, aiFeedback: object | null = ready()) {
      const id = await session({
        area: "writing",
        writingPart: "draft",
        startedAt: ago(10, days),
        completedAt: ago(0, days),
      });
      return attempt(
        id,
        3,
        { kind: "draft", text: "I has a dog." },
        ago(5, days),
        aiFeedback,
      );
    }
    /** 고쳐 쓰는 수업. 영역마다 진행 중인 수업은 하나뿐이라 앞 것은 중단으로 둔다. */
    const rewriteSession = (
      days: number,
      status: "in_progress" | "aborted" = "in_progress",
      profileId = ctx.profileId,
    ) =>
      session({
        profileId,
        area: "writing",
        writingPart: "rewrite",
        startedAt: ago(10, days),
        status,
        completedAt: null,
        learningDay: null,
      });
    const modelOf = async (item: string) =>
      (await readRecordItem(ctx, item))?.feedback[0]?.modelAnswer;
    const FILLED = `I have a dog. ${ENGLISH_NAME} likes it.`;

    it("칭찬과 고칠 곳은 바로 보이고, 모범 답안은 고쳐 쓴 글을 낸 뒤에만 보인다", async () => {
      const item = await draft(3);
      expect((await readRecordItem(ctx, item))?.feedback).toEqual([
        {
          key: "3",
          spare: false,
          failed: false,
          praise: `${ENGLISH_NAME}, 잘 썼어요.`,
          fixes: ready().value.corrections,
          modelAnswer: null,
        },
      ]);
      // 고쳐 쓰는 수업을 열고 쓰는 중이어도 아직 없다
      const second = await rewriteSession(1);
      await attempt(
        second,
        3,
        { kind: "rewrite", step: "progress", text: "I have" },
        ago(6, 1),
      );
      expect(await modelOf(item)).toBeNull();
      const wrote = await attempt(
        second,
        3,
        { kind: "rewrite", text: "I have a dog." },
        ago(5, 1),
      );
      expect(await modelOf(item)).toBe(FILLED);
      // 고쳐 쓴 글을 열어도 같은 첨삭이 있다
      expect((await readRecordItem(ctx, wrote))?.feedback).toMatchObject([
        { praise: `${ENGLISH_NAME}, 잘 썼어요.`, modelAnswer: FILLED },
      ]);
    });

    it("같은 수업을 다시 써도 앞 글을 고쳐 쓴 것으로 새 글의 모범 답안이 열리지 않는다", async () => {
      const first = await draft(5);
      const second = await rewriteSession(4, "aborted");
      await attempt(second, 3, { kind: "rewrite", text: "A." }, ago(5, 4));
      const again = await draft(3, ready("다시 잘 썼어요."));
      const third = await rewriteSession(2);
      const mid = await attempt(
        third,
        3,
        { kind: "rewrite", step: "progress", text: "B" },
        ago(5, 2),
      );
      expect(await modelOf(first)).toBe(FILLED);
      expect(await modelOf(again)).toBeNull();
      expect((await readRecordItem(ctx, mid))?.feedback).toMatchObject([
        { praise: "다시 잘 썼어요.", modelAnswer: null },
      ]);
      // 새 글까지 고쳐 쓰지 않은 앞 글은 새 글을 고쳐 써도 닫혀 있다
      await db.delete(sessions).where(eq(sessions.id, second));
      await attempt(third, 3, { kind: "rewrite", text: "B." }, ago(4, 2));
      expect(await modelOf(again)).toBe(FILLED);
      expect(await modelOf(first)).toBeNull();
    });

    it("다른 아이가 같은 수업을 고쳐 써도 이 아이의 모범 답안은 열리지 않는다", async () => {
      const item = await draft(3);
      const theirs = await otherChild();
      const other = await rewriteSession(1, "in_progress", theirs.profileId);
      await attempt(other, 3, { kind: "rewrite", text: "C." }, ago(5, 1));
      expect(await modelOf(item)).toBeNull();
    });

    it("기다리는 첨삭과 하지 못한 첨삭은 결과의 상태로 남는다", async () => {
      const waiting = await draft(1, {
        state: "pending",
        failures: 0,
        refusals: 0,
      });
      expect(await readRecordItem(ctx, waiting)).toMatchObject({
        feedback: [],
        activity: { result: { type: "feedback", state: "pending" } },
      });
    });
  });

  it("다른 아이의 id · 없는 id · 꼴이 틀린 id · 회화와 배치 평가의 시도는 거부한다", async () => {
    const theirs = await otherChild();
    const other = await session({
      area: "writing",
      profileId: theirs.profileId,
    });
    const id = await attempt(other, 1, { kind: "draft", text: "Secret." });
    expect(await readRecordItem(ctx, id)).toBeUndefined();
    expect(await readRecent(ctx)).toEqual([]);
    expect((await readLearningUsage(ctx)).thisWeek.any).toBe(false);
    expect((await readRecordItem(theirs, id))?.lines[0]?.answers).toEqual([
      "Secret.",
    ]);
    const talk = await session({ area: "talk" });
    const said = await attempt(talk, 1, {
      kind: "repeat-word",
      heard: ["milk"],
      failures: 0,
    });
    const placement = await session({ area: "writing", kind: "placement" });
    const tested = await attempt(placement, 1, {
      kind: "draft",
      text: "I am.",
    });
    for (const bad of [
      said,
      tested,
      "00000000-0000-4000-8000-000000000000",
      "1' or 1=1",
    ])
      expect(await readRecordItem(ctx, bad)).toBeUndefined();
  });
});

describe("기록이 없는 프로필", () => {
  it("세 칸(AC-P4)이 오류 없이 읽히고 셀 수 없는 값은 없음이다", async () => {
    const usage = await readLearningUsage(ctx);
    for (const week of [usage.thisWeek, usage.lastWeek]) {
      expect(week).toMatchObject({
        any: false,
        dayAverage: null,
        lessonAverage: null,
        mainHours: null,
      });
      expect(week.areas.map((a) => a.area)).toEqual([...AREAS]);
    }
    expect(await readRecent(ctx)).toEqual([]);
    expect((await readStorage(ctx)).talks).toBe(0);
  });
});
