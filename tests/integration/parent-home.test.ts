// '학습 현황' 탭의 자료(부모 화면 1차 묶음 나 — AC-6d 의 함수 몫 · AC-12f · AC-12g · AC-12h · AC-P2 · AC-P3). 시험 DB 에 기록을 넣고 서버 함수로 읽는다.
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LEAD_OPEN_ACTIVITY_NO } from "@/core/conversation/lead-turn-core";
import { unitCellsOf } from "@/core/lesson-list/state";
import { type Area, UNITS_PER_LEVEL } from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import {
  attempts,
  profiles,
  profileTracks,
  sessions,
  talkTurns,
  unitProgress,
} from "@/db/schema/learning";
import { aiCalls } from "@/db/schema/operations";
import { closeIdleTalks } from "@/server/conversation";
import type { Db } from "@/server/db";
import { closeStaleSessions } from "@/server/lesson-list";
import {
  countUnitLessons,
  readActivity,
  readLessonContents,
} from "@/server/parent/activity";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import { readProgressCells } from "@/server/parent/progress-cells";
import { readToday } from "@/server/parent/today";
import { readTopic } from "@/server/parent/topic";
import { readWeek } from "@/server/parent/week";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  harnessOf,
  lessonClosingRule,
  MS_PER_MINUTE,
  NOW,
  resetHousehold,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";

const CAP = TEST_SETTINGS["parent.activity_gap_cap_minutes"].value;
const PHRASES = TEST_SETTINGS["parent.today_phrases"].value;
const TODAY = "2026-10-22"; // 목요일
const YESTERDAY = "2026-10-21";
const MONDAY = "2026-10-19";
const HOURS_PER_DAY = 24;

let setup: TalkDb;
let db: Db;
let ctx: ParentContext;
let made = 0;

beforeAll(async () => {
  setup = await setupTalkDb();
  db = setup.db;
});
afterAll(async () => {
  await setup.testDb.drop();
});
beforeEach(async () => {
  await resetHousehold(db);
  const read = await readParentContext({ db, now: NOW });
  if (!read) throw new Error("문맥 없음");
  ctx = read;
});

const ago = (minutes: number) =>
  new Date(NOW.getTime() - minutes * MS_PER_MINUTE);
const daysAgo = (n: number) => ago(n * HOURS_PER_DAY * 60);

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

type NewSession = Partial<typeof sessions.$inferInsert> & { area: Area };
/** 세션 하나. 기본은 오늘 10분 전에 시작해 지금 끝낸 정규 수업이다. */
async function session({ area, ...over }: NewSession) {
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
    .returning();
  if (!row) throw new Error("세션을 넣지 못했다");
  return row.id;
}
/** 끝내지 않은 세션의 칸. */
const left = (status: "aborted" | "in_progress", learningDay: string | null) =>
  ({ status, completedAt: null, learningDay }) as const;

async function attempt(
  sessionId: string,
  activityNo: number,
  input: object,
  { at = ago(5), score = null as number | null } = {},
) {
  made += 1;
  await db.insert(attempts).values({
    sessionId,
    clientAttemptId: `parent-home-${made}`,
    activityNo,
    input: { v: 2, step: "final", ...input },
    score,
    attemptedAt: at,
    status: "done",
  });
}
async function childTurn(
  sessionId: string,
  turnNo: number,
  recordedAt: Date,
  over: Partial<typeof talkTurns.$inferInsert> = {},
) {
  await db.insert(talkTurns).values({
    sessionId,
    turnNo,
    segment: "talk",
    speaker: "child",
    inputMode: "speech",
    text: "I like milk.",
    recordedAt,
    ...over,
  });
}
const only = async (fromDay = TODAY, toDay = fromDay) => {
  const rows = await readActivity(ctx, { fromDay, toDay });
  expect(rows).toHaveLength(1);
  const [row] = rows;
  if (!row) throw new Error("세션 없음");
  return row;
};

describe("활동 읽기", () => {
  it("학습 시간(AC-P3): 긴 쉼은 상한만큼만 들고, 중단한 세션도 시간이 나온다", async () => {
    const id = await session({
      area: "reading",
      startedAt: ago(100),
      ...left("aborted", TODAY),
    });
    await attempt(id, 1, { kind: "today" }, { at: ago(97) });
    await attempt(id, 2, { kind: "today" }, { at: ago(20) });
    const row = await only();
    expect(row.minutes).toBe(3 + CAP);
    expect(row.minutesByHour.reduce((a, b) => a + b, 0)).toBe(3 + CAP);
    expect(row.status).toBe("aborted");
  });

  it("두고 간 세션(AC-P2): 사흘 뒤에 닫힌 수업은 마지막 기록의 날에 뜨고 닫힌 날에는 뜨지 않는다", async () => {
    const id = await session({
      area: "talk",
      startedAt: daysAgo(3),
      ...left("aborted", TODAY),
    });
    await childTurn(id, 1, new Date(daysAgo(3).getTime() + 2 * MS_PER_MINUTE));
    expect(await readActivity(ctx, { fromDay: TODAY, toDay: TODAY })).toEqual(
      [],
    );
    expect((await only(MONDAY)).sessionId).toBe(id);
  });

  it("며칠 전에 시작해 오늘 이어서 한 세션은 오늘 것이다", async () => {
    const id = await session({
      area: "speaking",
      startedAt: daysAgo(10),
      ...left("in_progress", null),
    });
    await attempt(
      id,
      1,
      { kind: "repeat-sentence", heard: ["Hi."], failures: 0 },
      { at: ago(3) },
    );
    const row = await only();
    expect(row).toMatchObject({ sessionId: id, day: TODAY, spoken: 1 });
  });

  it("며칠 전에 시작해 오늘 이어 한 회화는 오늘 것이다", async () => {
    const id = await session({
      area: "talk",
      startedAt: daysAgo(10),
      ...left("in_progress", null),
    });
    await childTurn(id, 1, ago(3));
    expect(await only()).toMatchObject({ sessionId: id, day: TODAY });
  });

  it("마지막 기록이 이른 것부터 나오고, 수업 제목이 있다", async () => {
    const later = await session({ area: "reading" });
    const earlier = await session({
      area: "writing",
      startedAt: ago(60),
      completedAt: ago(50),
    });
    const rows = await readActivity(ctx, { fromDay: TODAY, toDay: TODAY });
    expect(rows.map((r) => r.sessionId)).toEqual([earlier, later]);
    expect(rows[1]?.title).toBe((await lessonOf("reading")).listTitle);
  });
});

describe("홈 진입 정리가 닫은 회화", () => {
  const ALL = { fromDay: "2026-10-12", toDay: "2026-10-25" };
  const shown = async () => ({
    activities: await readActivity(ctx, ALL),
    today: await readToday(ctx),
    topic: await readTopic(ctx),
  });
  /** 홈에 들어올 때 도는 정리 둘(server/lesson-list · server/conversation). */
  async function enterHome() {
    await closeStaleSessions({ db, profileId: ctx.profileId, now: NOW });
    const h = harnessOf(db);
    h.fake.push(lessonClosingRule());
    await closeIdleTalks({ profileId: ctx.profileId, at: NOW }, h.deps());
  }
  const marksOf = (sessionId: string) =>
    db.select().from(attempts).where(eq(attempts.sessionId, sessionId));

  it("두고 간 회화(AC-P2)는 홈 진입 뒤에도 원래 날의 중단이고, 시간 · 오늘 말한 문장 · 대화 거리가 바뀌지 않는다", async () => {
    const start = daysAgo(3);
    const id = await session({
      area: "talk",
      startedAt: start,
      englishSentences: 7,
      ...left("in_progress", null),
    });
    await childTurn(id, 1, new Date(start.getTime() + 2 * MS_PER_MINUTE));
    const before = await shown();
    await enterHome();
    // 정리가 실제로 끝맺음 기록을 남겼다
    expect(await marksOf(id)).toHaveLength(1);
    const after = await shown();
    expect(after.activities).toEqual([
      { ...before.activities[0], status: "aborted" },
    ]);
    expect(after.activities[0]).toMatchObject({
      day: MONDAY,
      minutes: 2,
      spoken: 7,
    });
    expect(after.today).toEqual(before.today);
    expect(after.today.totals.spoken).toBe(0);
    expect(after.topic).toEqual(before.topic);
    expect(after.topic).toMatchObject({ when: "earlier", day: MONDAY });
  });

  it("학습 시간(AC-P3): 참여 완료 뒤 앱을 닫은 회화의 시간은 정리 뒤에도 늘지 않는다", async () => {
    const id = await session({
      area: "talk",
      startedAt: ago(60),
      completedAt: ago(56),
      talkSegment: "talk",
    });
    await childTurn(id, 1, ago(57));
    const before = await shown();
    expect(before.activities[0]?.minutes).toBe(4);
    await enterHome();
    expect(await marksOf(id)).toHaveLength(1);
    expect(await shown()).toEqual(before);
  });

  it("이야기 방식의 표지 행도 학습 기록으로 세지 않는다", async () => {
    const id = await session({
      area: "talk",
      startedAt: daysAgo(3),
      ...left("aborted", TODAY),
    });
    await db.insert(attempts).values({
      sessionId: id,
      clientAttemptId: `parent-home-mark-${id}`,
      activityNo: LEAD_OPEN_ACTIVITY_NO,
      input: { v: 1, kind: "talk-lead-open" },
      attemptedAt: NOW,
      status: "done",
    });
    expect((await shown()).activities.map((a) => [a.day, a.minutes])).toEqual([
      [MONDAY, 0],
    ]);
  });
});

describe("다른 아이의 기록", () => {
  /** 둘째 프로필과 그 아이가 오늘 끝낸 회화. */
  async function otherChild() {
    const [me] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, ctx.profileId));
    if (!me) throw new Error("프로필 없음");
    const { id: _id, ...rest } = me;
    const [other] = await db.insert(profiles).values(rest).returning();
    if (!other) throw new Error("둘째 프로필을 넣지 못했다");
    const sessionId = await session({
      area: "talk",
      profileId: other.id,
      englishSentences: 5,
    });
    return { profileId: other.id, sessionId };
  }

  it("둘째 프로필의 수업은 첫째 프로필의 오늘 · 이번 주 · 대화 거리 · 수업 수에 섞이지 않는다", async () => {
    const other = await otherChild();
    expect((await readToday(ctx)).totals).toEqual({
      minutes: 0,
      finished: 0,
      spoken: 0,
    });
    expect((await readWeek(ctx)).any).toBe(false);
    expect(await readTopic(ctx)).toBeNull();
    expect(await readLessonContents(ctx, [other.sessionId])).toEqual([]);
    expect((await readProgressCells(ctx))[3]?.at?.lessons.done).toBe(0);
    // 그 아이의 문맥으로는 보인다
    const theirs = { ...ctx, profileId: other.profileId };
    expect((await readToday(theirs)).totals.spoken).toBe(5);
    expect(await readTopic(theirs)).toMatchObject({ when: "today" });
  });

  it("지난 대화 거리의 날을 고를 때 둘째 프로필의 더 늦은 수업을 보지 않는다", async () => {
    const { profileId } = await otherChild();
    await db
      .update(sessions)
      .set({ learningDay: YESTERDAY })
      .where(eq(sessions.profileId, profileId));
    await session({
      area: "talk",
      startedAt: daysAgo(3),
      completedAt: daysAgo(3),
      learningDay: MONDAY,
    });
    expect((await readTopic(ctx))?.day).toBe(MONDAY);
  });

  it("영역별 진도는 그 프로필의 자리와 회차만 읽는다", async () => {
    const other = await otherChild();
    const [round] = await db
      .select()
      .from(unitProgress)
      .where(eq(unitProgress.profileId, ctx.profileId));
    if (!round) throw new Error("회차 없음");
    const { id: _id, ...rest } = round;
    await db.insert(unitProgress).values({
      ...rest,
      profileId: other.profileId,
      round: round.round + 1,
      startedAt: new Date(NOW.getTime() + MS_PER_MINUTE),
    });
    await db
      .delete(profileTracks)
      .where(
        and(
          eq(profileTracks.profileId, ctx.profileId),
          eq(profileTracks.area, "reading"),
        ),
      );
    await db.insert(profileTracks).values({
      profileId: other.profileId,
      area: "reading",
      level: 1,
      unit: 1,
    });
    await session({ area: "talk" });
    const areas = await readProgressCells(ctx);
    expect(areas[0]?.at).toBeNull();
    expect(areas[3]?.at?.lessons.done).toBe(1);
  });
});

describe("네 영역 · 두 주를 손으로 센 값", () => {
  it("이번 주 · 오늘(AC-P2)이 손으로 센 값과 같고, 두 칸에 보이는 같은 수가 같다", async () => {
    // 지난주 금요일: 읽기 5분, 말하기 4분(4문장)
    const friday = { completedAt: daysAgo(6), learningDay: "2026-10-16" };
    const earlier = (minutes: number, days: number) =>
      new Date(daysAgo(days).getTime() - minutes * MS_PER_MINUTE);
    await session({ area: "reading", startedAt: earlier(5, 6), ...friday });
    await session({
      area: "speaking",
      startedAt: earlier(4, 6),
      englishSentences: 4,
      ...friday,
    });
    // 월요일: 쓰기 3분 끝냄, 회화 2분 하다가 둠(3문장)
    await session({
      area: "writing",
      startedAt: earlier(3, 3),
      completedAt: daysAgo(3),
      learningDay: MONDAY,
    });
    const stopped = await session({
      area: "talk",
      startedAt: earlier(2, 3),
      englishSentences: 3,
      ...left("aborted", TODAY),
    });
    await childTurn(stopped, 1, daysAgo(3));
    // 지난주 금요일에 시작해 오늘 이어 끝낸 말하기: 1분 + 쉼(상한) + 1분, 6문장
    const resumed = await session({
      area: "speaking",
      startedAt: earlier(1, 6),
      englishSentences: 6,
    });
    await attempt(resumed, 1, { kind: "today" }, { at: daysAgo(6) });
    await attempt(resumed, 2, { kind: "today" }, { at: ago(1) });
    // 오늘: 회화 4분(9문장), 읽기 다시 하기 2분
    await session({ area: "talk", startedAt: ago(4), englishSentences: 9 });
    await session({ area: "reading", kind: "retry", startedAt: ago(2) });

    const today = await readToday(ctx);
    expect(today.totals).toEqual({
      minutes: 1 + CAP + 1 + 4 + 2,
      finished: 3,
      spoken: 6 + 9,
    });
    const week = await readWeek(ctx);
    expect(week.totals).toEqual({
      minutes: 3 + 2 + today.totals.minutes,
      finished: 1 + today.totals.finished,
      spoken: 3 + today.totals.spoken,
    });
    expect(week.studyDays).toBe(2);
    expect(
      week.days.map((d) => [...d.areas].sort().join(" ")).slice(0, 4),
    ).toEqual(["writing", "", "", "reading speaking talk"]);
    const lastWeek = await readActivity(ctx, {
      fromDay: "2026-10-12",
      toDay: "2026-10-18",
    });
    expect(lastWeek.map((a) => [a.day, a.area, a.minutes])).toEqual(
      expect.arrayContaining([
        ["2026-10-16", "reading", 5],
        ["2026-10-16", "speaking", 4],
      ]),
    );
    expect(lastWeek).toHaveLength(2);
  });
});

describe("오늘", () => {
  it("AC-12f 영역마다 그날 한 수업이 종류 · 상태 · 결과와 함께 있고 어제 것은 없다", async () => {
    const id = await session({ area: "reading" });
    const question = { kind: "reading-question", tries: [1] };
    await attempt(id, 1, question, { score: 1 });
    await attempt(id, 2, question, { score: 0 });
    await session({
      area: "reading",
      kind: "review",
      startedAt: daysAgo(1),
      completedAt: daysAgo(1),
      learningDay: YESTERDAY,
    });
    const { areas, totals } = await readToday(ctx);
    expect(areas.map((a) => a.activities.length)).toEqual([1, 0, 0, 0]);
    expect(areas[0]?.activities[0]).toMatchObject({
      kind: "regular",
      status: "completed",
      result: { type: "correct", right: 1, total: 2 },
    });
    expect(totals.finished).toBe(1);
  });

  it("AC-12h 말하기 14(따라 말하기 10 · 질문 답 4)와 회화 19 를 더해 33문장이고, 말 주고받기에는 모름이 들지 않는다", async () => {
    await session({ area: "speaking", englishSentences: 14 });
    const talk = await session({ area: "talk", englishSentences: 19 });
    for (let no = 1; no <= 17; no += 1)
      await childTurn(
        talk,
        no,
        ago(5),
        no > 15 ? { inputMode: "dont_know", text: null } : {},
      );
    const { totals, areas } = await readToday(ctx);
    expect(totals.spoken).toBe(33);
    expect(areas[3]?.activities[0]?.result).toEqual({
      type: "talk",
      exchanges: 15,
    });
  });
});

describe("이번 주", () => {
  it("월요일부터 세고, AC-6d 중단한 회화만 한 날은 학습일이 아니다", async () => {
    await session({ area: "reading" });
    await session({ area: "talk" });
    const monday = daysAgo(3);
    await session({
      area: "talk",
      startedAt: monday,
      ...left("aborted", MONDAY),
    });
    // 지난 주 일요일
    await session({
      area: "reading",
      startedAt: daysAgo(4),
      completedAt: daysAgo(4),
      learningDay: "2026-10-18",
    });
    const week = await readWeek(ctx);
    expect([week.fromDay, week.toDay]).toEqual([MONDAY, "2026-10-25"]);
    expect(week.studyDays).toBe(1);
    expect(week.totals.finished).toBe(2);
    expect(week.days.find((d) => d.day === TODAY)?.multi).toBe(true);
  });
});

describe("영역별 진도", () => {
  it("시작한 영역은 단계 · 단원 · 주제 · 정규 수업 수가 있고, 나머지는 시작 전이다", async () => {
    await session({ area: "talk" });
    await session({ area: "talk", kind: "retry" });
    const areas = await readProgressCells(ctx);
    expect(areas.map((a) => [a.area, a.at !== null])).toEqual([
      ["reading", false],
      ["writing", false],
      ["speaking", false],
      ["talk", true],
    ]);
    const talk = areas[3]?.at;
    expect(talk).toMatchObject({ level: 1, unit: 1, lessons: { done: 1 } });
    expect(talk?.topic).toBeTruthy();
    expect(talk?.lessons.min).toBeGreaterThan(0);
    expect(talk?.cells).toEqual(
      unitCellsOf({
        unit: 1,
        unitsPerLevel: UNITS_PER_LEVEL,
        passedUnits: [],
      }),
    );
  });

  it("회차를 시작하기 전에 끝낸 수업은 이 단원의 수에 들지 않는다", async () => {
    await session({ area: "talk" });
    await db
      .update(unitProgress)
      .set({ startedAt: new Date(NOW.getTime() + MS_PER_MINUTE) })
      .where(eq(unitProgress.profileId, ctx.profileId));
    expect((await readProgressCells(ctx))[3]?.at?.lessons.done).toBe(0);
  });

  it("쓰기의 고쳐 쓰기 세션은 수업 수에 들지 않는다", async () => {
    await session({ area: "writing", writingPart: "draft" });
    await session({ area: "writing", writingPart: "rewrite" });
    await session({ area: "writing" });
    expect(
      await countUnitLessons(ctx, {
        area: "writing",
        level: 1,
        unit: 1,
        startedAt: daysAgo(1),
      }),
    ).toBe(2);
  });

  it("배치 전 집은 모든 영역이 시작 전이다", async () => {
    await db
      .update(profileTracks)
      .set({ level: null, unit: null })
      .where(eq(profileTracks.profileId, ctx.profileId));
    expect((await readProgressCells(ctx)).every((a) => a.at === null)).toBe(
      true,
    );
  });
});

describe("대화 거리", () => {
  it("AC-12g 오늘 새 수업의 회화 표현을 먼저 정한 수까지 보이고 AI 를 부르지 않는다", async () => {
    await session({ area: "reading" });
    await session({ area: "talk" });
    const card = (await lessonOf("talk")).content as {
      card: { todayWords: { word: string }[] };
    };
    const topic = await readTopic(ctx);
    expect(topic).toMatchObject({ when: "today", day: TODAY });
    expect(topic?.phrases).toHaveLength(PHRASES);
    expect(topic?.phrases[0]?.en).toBe(card.card.todayWords[0]?.word);
    expect(await db.select().from(aiCalls)).toEqual([]);
  });

  it("AC-12g 오늘 복습만 했으면 지난 학습일의 것을 어제의 대화 거리로 보인다", async () => {
    await session({ area: "talk", kind: "review" });
    await session({
      area: "talk",
      startedAt: daysAgo(1),
      completedAt: daysAgo(1),
      learningDay: YESTERDAY,
    });
    expect(await readTopic(ctx)).toMatchObject({
      when: "yesterday",
      day: YESTERDAY,
    });
  });

  it("AC-12g 지난 대화 거리는 이어 한 회화의 마지막 날처럼 실제로 한 가장 늦은 날의 것이다", async () => {
    // 10-20 에 끝낸 읽기, 10-19 에 시작해 10-21 까지 한 회화
    await session({
      area: "reading",
      startedAt: daysAgo(2),
      completedAt: daysAgo(2),
      learningDay: "2026-10-20",
    });
    const talk = await session({
      area: "talk",
      startedAt: daysAgo(3),
      ...left("in_progress", null),
    });
    await childTurn(talk, 1, daysAgo(1));
    expect(await readTopic(ctx)).toMatchObject({
      when: "yesterday",
      day: YESTERDAY,
    });
  });

  it("AC-12g 끝낸 새 수업이 없어도 하다가 둔 새 수업의 날을 고른다", async () => {
    await session({
      area: "talk",
      startedAt: daysAgo(3),
      ...left("aborted", TODAY),
    });
    expect((await readTopic(ctx))?.day).toBe(MONDAY);
  });

  it("새 수업을 한 적이 없으면 칸이 비고, 기록이 없어도 오늘 · 이번 주가 읽힌다", async () => {
    expect(await readTopic(ctx)).toBeNull();
    expect((await readToday(ctx)).totals).toEqual({
      minutes: 0,
      finished: 0,
      spoken: 0,
    });
    expect((await readWeek(ctx)).any).toBe(false);
  });
});
