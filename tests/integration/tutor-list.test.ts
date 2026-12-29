// AI 읽기 수업의 목록 · 시작 · 이어 하기 · 닫는 자리 · 별 · 학습 시간(읽기 수업을 앱으로 AC-R1 · R3f · R3g · R5 · R10 · R13 · R14).
// 실제 seed/ 의 읽기 수업과 진짜 엔진을 쓴다. 수업을 여는 데에는 AI 를 부르지 않으므로 가짜 응답도 없다.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, asc, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import type { PackJson } from "@/core/tutor/reading/material";
import type { TutorState } from "@/core/tutor/reading/shape";
import { lessons } from "@/db/schema/content";
import {
  profiles,
  sessions,
  tutorLessons,
  tutorTurns,
} from "@/db/schema/learning";
import {
  aiStatus,
  parentAlerts,
  parentAuth,
  settings,
} from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { readHome } from "@/server/home";
import { closeStaleSessions, readLessonList } from "@/server/lesson-list";
import { readActivity } from "@/server/parent/activity";
import { readParentContext } from "@/server/parent/context";
import { changeLevel } from "@/server/parent/level";
import { readHouseholdProfile, saveFirstRun } from "@/server/profile";
import { loadSeed } from "@/server/seed/load";
import {
  finishLessonSession,
  leaveLessonSession,
  loadSessionView,
  readSessionPlace,
  saveSessionAttempts,
  startLessonSession,
} from "@/server/session";
import { loadResultView } from "@/server/session/result";
import { buildTutorSource, tutorKit } from "@/server/tutor/source";
import { readSeedTree } from "../../scripts/seed-validate";
import { TEST_SETTINGS } from "../fixtures/settings";
import { createTestDatabase, type TestDatabase } from "./test-db";
import { putNow, rowOf, sessionOf, turnsOf } from "./tutor-fixture";

const ROOT = process.cwd();
const TEST_PACK = "tutor/reading/4/1-1.json";
/** 고정 수업이 없는 단계와 있는 단계. */
const EMPTY = 6;
const FIXED = 4;
const LOADED = new Date("2026-12-28T01:00:00.000Z");
const NOW = new Date("2026-12-29T03:00:00.000Z");
const later = (minutes: number, from = NOW) =>
  new Date(from.getTime() + minutes * 60_000);
const RESUME_MINUTES = TEST_SETTINGS["session.resume_hours"].value * 60;

let testDb: TestDatabase;
let db: Db;
let profileId: string;

const setMode = (value: "on" | "off") =>
  db
    .update(settings)
    .set({ value })
    .where(
      and(eq(settings.key, "lesson.tutor_mode"), isNull(settings.profileId)),
    );
async function enter(level: number) {
  await db.delete(profiles);
  await db.delete(parentAuth);
  await db.delete(parentAlerts);
  await db.delete(aiStatus);
  const saved = await saveFirstRun(
    {
      pin: "246813",
      displayName: "모모",
      englishName: "Momo",
      avatar: AVATARS[0].id,
      topicBundle: TOPIC_BUNDLES[0].id,
      alphabetUnknown: false,
      startLevels: { reading: level },
      mic: { result: "not_checked" },
    },
    { db, now: () => later(-60) },
  );
  if (!saved.ok) throw new Error(`첫 실행 저장 실패(${saved.reason})`);
  const profile = await readHouseholdProfile({ db });
  if (!profile) throw new Error("프로필 없음");
  profileId = profile.id;
}
async function listAt(now = NOW, band = false) {
  const list = await readLessonList({ db, area: "reading", now, band });
  if (list.kind !== "list") throw new Error("목록이 아니다");
  return list;
}
const firstFixed = async () =>
  (await listAt()).view.current?.front[0]?.lessonId ?? "";
const cardsAt = async (now = NOW) => (await listAt(now)).view.tutor ?? [];
const start = (lessonId: string, at = NOW, confirmAbort = false) =>
  startLessonSession({ lessonId, confirmAbort }, { db, now: () => at });
async function open(lessonId: string, at = NOW, confirmAbort = false) {
  const out = await start(lessonId, at, confirmAbort);
  if (!out.ok) throw new Error(`시작 거절(${out.reason})`);
  return out.sessionId;
}
/** 지금 단계의 n번째(0부터) AI 읽기 수업을 연다. */
const openCard = async (n: number, at = NOW, confirmAbort = false) =>
  open((await cardsAt(at))[n]?.lessonId ?? "", at, confirmAbort);
/** 기본 수업을 맺은 것으로 적는다(수업은 열린 채로 남는다). */
async function finish(sessionId: string, at: Date) {
  await db
    .update(sessions)
    .set({ status: "completed", completedAt: at, learningDay: "2026-12-29" })
    .where(eq(sessions.id, sessionId));
  await db
    .update(tutorLessons)
    .set({ baseDoneAt: at })
    .where(eq(tutorLessons.sessionId, sessionId));
}
/** 아이가 말했고 선생님의 답을 기다리는 중으로 만든다. */
async function ask(sessionId: string, at: Date) {
  const row = await rowOf(db, sessionId);
  const [lesson] = await db
    .select()
    .from(lessons)
    .where(eq(lessons.id, row?.lessonId ?? ""));
  if (!row || !lesson) throw new Error("수업 없음");
  const source = await buildTutorSource(db, lesson, tutorKit);
  const state = row.state as TutorState;
  const { desk, turn } = tutorKit.engine.view(source, state, {
    now: at.getTime(),
    slowAfterMs: 1,
    isResumed: false,
    voice: { teacher: false } as never,
  });
  const next = tutorKit.engine.act(
    source,
    state,
    {
      kind: "talk",
      text: "왜 그랬어요?",
      lessonId: sessionId,
      deskId: desk?.id,
      turn: turn + 1,
      clickedAt: 0,
    } as never,
    { receivedAt: at.getTime(), fillName: (text) => text },
  );
  await putNow(db, sessionId, next, {
    roundToken: randomUUID(),
    roundStartedAt: at,
    lastAttemptId: randomUUID(),
  });
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
  const all = readSeedTree(join(ROOT, "seed"));
  if (!all) throw new Error("seed/ 를 읽지 못했다");
  // 고정 수업은 읽기의 한 단계만 넣는다
  const tree = new Map(
    [...all].filter(
      ([path]) =>
        !/^(checks\/)?(lessons|level-tests|placement|stories)\//.test(path) ||
        /^(checks\/)?lessons\/reading\/4\//.test(path),
    ),
  );
  const withTest = new Map([
    ...tree,
    [
      TEST_PACK,
      readFileSync(join(ROOT, "tests/fixtures", TEST_PACK), "utf8"),
    ] as const,
  ]);
  for (const options of [
    {
      files: tree,
      areas: ["reading" as const],
      partial: true,
      completeThrough: EMPTY,
    },
    { files: withTest, tutorOnly: true },
  ]) {
    const report = await loadSeed(db, { now: LOADED, ...options });
    if (report.outcome !== "loaded")
      throw new Error(
        `시드 적재 실패 ${JSON.stringify(report).slice(0, 1500)}`,
      );
  }
});
afterAll(() => testDb?.drop());
beforeEach(() => setMode("on"));

describe("목록(AC-R1)", () => {
  it("AC-R1 6단계 단원 1 의 아이: 뒤 단원에 있는 수업이 모두 보이고 '여기부터 해요'가 첫 수업에 있으며 고정 수업 자리의 잠긴 줄이 없다", async () => {
    await enter(EMPTY);
    const { view, input } = await listAt();
    const rows = await db
      .select({ id: lessons.id, title: lessons.listTitle, unit: lessons.unit })
      .from(lessons)
      .where(and(eq(lessons.kind, "tutor"), eq(lessons.level, EMPTY)))
      .orderBy(asc(lessons.unit), asc(lessons.lessonNo));
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.at(-1)?.unit).toBeGreaterThan(input.unit);
    expect(view.tutor).toEqual(
      rows.map(({ id, title }) => ({
        lessonId: id,
        title,
        done: false,
        inProgress: false,
      })),
    );
    expect(view.hereStart).toEqual({ kind: "tutor", lessonId: rows[0]?.id });
    expect(view.lockedNext).toBeNull();
    expect(view.current?.front).toEqual([]);
  });

  it("AC-R1 회차를 이미 시작한 4단계의 아이: 새 묶음 하나만 늘고 고정 수업의 목록은 스위치를 껐을 때와 같다", async () => {
    await enter(FIXED);
    const fixedId = await firstFixed();
    const done = await open(fixedId, later(-30));
    await db
      .update(sessions)
      .set({
        status: "completed",
        completedAt: later(-20),
        learningDay: "2026-12-29",
        score: 1,
      })
      .where(eq(sessions.id, done));
    const on = await listAt();
    await setMode("off");
    const off = await listAt();
    expect(off.view.current?.front.length).toBeGreaterThan(1);
    expect(off.view.tutor).toBeUndefined();
    const { tutor, ...rest } = on.view;
    expect(tutor).toHaveLength(1);
    expect(rest).toEqual(off.view);
  });

  it("AC-R10 스위치가 꺼져 있으면 카드 없이 온 시작 요청도 열지 않는다", async () => {
    await enter(EMPTY);
    const id = (await cardsAt())[0]?.lessonId ?? "";
    await setMode("off");
    expect((await listAt()).view.tutor).toBeUndefined();
    expect(await start(id)).toEqual({ ok: false, reason: "unknown" });
    expect(await db.select().from(sessions)).toEqual([]);
  });

  it("다른 단계의 수업은 열지 않는다", async () => {
    await enter(EMPTY);
    const id = (await cardsAt())[0]?.lessonId ?? "";
    await enter(FIXED);
    expect(await start(id)).toEqual({ ok: false, reason: "other_level" });
  });

  it("AI 가 쉬는 동안에는 새로 열지 않고 카드에 표지가 붙으며, 하던 수업은 이어진다", async () => {
    await enter(EMPTY);
    const going = await openCard(0);
    const cards = await cardsAt();
    await db.insert(aiStatus).values({
      id: 1,
      resting: true,
      reason: "connection",
      startedAt: NOW,
      nextCheckAt: later(5),
    });
    expect((await listAt(NOW, true)).view.aiRestLessonIds).toEqual(
      cards.map((c) => c.lessonId),
    );
    expect(await start(cards[1]?.lessonId ?? "")).toEqual({
      ok: false,
      reason: "ai_resting",
    });
    expect(await start(cards[0]?.lessonId ?? "")).toEqual({
      ok: true,
      sessionId: going,
    });
  });
});

describe("시작 · 이어 하기", () => {
  it("AC-R1 시작하면 세션과 상태 행이 함께 생기고, 다시 누르면 같은 세션으로 이어진다", async () => {
    await enter(EMPTY);
    const [card] = await cardsAt();
    const id = await openCard(0);
    expect(await sessionOf(db, id)).toMatchObject({
      kind: "tutor",
      status: "in_progress",
      lessonId: card?.lessonId,
      level: EMPTY,
    });
    expect(await rowOf(db, id)).toMatchObject({
      phase: "child",
      closedAt: null,
    });
    const { view } = await listAt(later(5));
    expect(view.top).toEqual([
      expect.objectContaining({ kind: "resume", sessionId: id }),
    ]);
    expect(view.hereStart).toEqual({ kind: "resume", sessionId: id });
    expect(view.tutor?.[0]?.inProgress).toBe(true);
    expect(await openCard(0, later(5))).toBe(id);
  });

  it("AC-R14 글을 고친 새 판이 나와도 하던 수업은 같은 세션으로 이어지고, 끝낸 수업은 끝낸 것으로 보인다", async () => {
    await enter(EMPTY);
    const id = await openCard(0);
    const [row] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, (await sessionOf(db, id))?.lessonId ?? ""));
    if (!row) throw new Error("수업 없음");
    const { id: _old, ...same } = row;
    const [fixed] = await db
      .insert(lessons)
      .values({
        ...same,
        correction: row.correction + 1,
        content: row.content as PackJson,
      })
      .returning({ id: lessons.id });
    try {
      const [card] = await cardsAt(later(5));
      expect(card).toMatchObject({ lessonId: fixed?.id, inProgress: true });
      expect(await openCard(0, later(5))).toBe(id);
      await finish(id, later(10));
      expect((await cardsAt(later(15)))[0]).toMatchObject({
        lessonId: fixed?.id,
        done: true,
      });
    } finally {
      await db.delete(lessons).where(eq(lessons.id, fixed?.id ?? ""));
    }
  });

  it("AC-R3f 다른 수업을 시작하면 먼저 묻고, 확인하면 하던 AI 읽기 수업이 끝 종이와 함께 닫힌다(고정 수업 · AI 읽기 수업)", async () => {
    await enter(FIXED);
    const fixedId = await firstFixed();
    const id = await openCard(0);
    await ask(id, later(1));
    expect(await start(fixedId, later(2))).toEqual({
      ok: false,
      reason: "needs_confirm",
    });
    expect((await rowOf(db, id))?.closedAt).toBeNull();
    await open(fixedId, later(3), true);
    expect(await sessionOf(db, id)).toMatchObject({ status: "aborted" });
    expect(await rowOf(db, id)).toMatchObject({
      phase: "closed",
      state: null,
      closedAt: later(3),
      recap: expect.anything(),
    });
    expect((await turnsOf(db, id)).map((t) => t.noReply)).toHaveLength(1);

    await enter(EMPTY);
    const first = await openCard(0);
    expect(await start((await cardsAt())[1]?.lessonId ?? "", later(2))).toEqual(
      { ok: false, reason: "needs_confirm" },
    );
    const second = await openCard(1, later(3), true);
    expect(second).not.toBe(first);
    expect((await sessionOf(db, first))?.status).toBe("aborted");
    expect((await rowOf(db, first))?.phase).toBe("closed");
  });

  it("AC-R3g 맺은 뒤 열린 채 둔 수업은 다른 수업을 시작할 때 묻지 않고 닫히며 완료로 남는다", async () => {
    await enter(EMPTY);
    const first = await openCard(0);
    await finish(first, later(10));
    const second = await openCard(1, later(20));
    expect((await sessionOf(db, first))?.status).toBe("completed");
    expect((await rowOf(db, first))?.closedAt).toEqual(later(20));
    // 끝낸 수업을 다시 하면 새 세션이다
    await finish(second, later(30));
    expect(await openCard(0, later(40))).not.toBe(first);
  });

  it("두 번 겹쳐 눌러도 세션은 하나다", async () => {
    await enter(EMPTY);
    const id = (await cardsAt())[0]?.lessonId ?? "";
    const outs = await Promise.all([start(id), start(id)]);
    const rows = await db.select().from(sessions);
    expect(rows).toHaveLength(1);
    for (const out of outs)
      expect(out).toEqual({ ok: true, sessionId: rows[0]?.id });
  });
});

describe("닫는 자리", () => {
  it("AC-R3g 하루가 지나면 맺지 못한 수업은 중단으로, 맺은 수업은 완료로 남긴 채 닫힌다", async () => {
    await enter(EMPTY);
    const left = await openCard(0);
    const stale = later(RESUME_MINUTES + 1);
    expect(
      await closeStaleSessions({
        db,
        profileId,
        now: later(RESUME_MINUTES - 1),
      }),
    ).toBe(0);
    expect(await closeStaleSessions({ db, profileId, now: stale })).toBe(1);
    expect(await sessionOf(db, left)).toMatchObject({ status: "aborted" });
    expect(await rowOf(db, left)).toMatchObject({
      phase: "closed",
      closedAt: stale,
    });

    const done = await openCard(0, stale);
    await finish(done, later(1, stale));
    const after = later(RESUME_MINUTES + 1, stale);
    expect(await closeStaleSessions({ db, profileId, now: after })).toBe(0);
    expect(await sessionOf(db, done)).toMatchObject({ status: "completed" });
    expect((await rowOf(db, done))?.phase).toBe("closed");
  });

  it("AC-R3g 부모가 단계를 바꾸면 하던 수업은 보관으로, 맺은 수업은 완료로 남긴 채 닫힌다", async () => {
    for (const isDone of [false, true]) {
      await enter(EMPTY);
      const id = await openCard(0);
      if (isDone) await finish(id, later(1));
      const ctx = await readParentContext({ db, now: later(5) });
      if (!ctx) throw new Error("문맥 없음");
      expect(
        await changeLevel(ctx, { area: "reading", level: FIXED }),
      ).toMatchObject({ ok: true });
      expect((await sessionOf(db, id))?.status).toBe(
        isDone ? "completed" : "archived",
      );
      expect(await rowOf(db, id)).toMatchObject({
        phase: "closed",
        closedAt: later(5),
      });
    }
  });

  it("AC-R10 스위치를 끈 뒤에도 하던 수업은 닫힌다", async () => {
    await enter(FIXED);
    const fixedId = await firstFixed();
    const id = await openCard(0);
    await setMode("off");
    expect((await listAt()).view.top).toEqual([]);
    await open(fixedId, later(3), true);
    expect((await rowOf(db, id))?.phase).toBe("closed");
  });
});

describe("고정 수업의 길에는 들지 않는다", () => {
  it("화면 자료 · 시도 저장 · 끝내기 · 나가기 · 결과가 이 세션을 다루지 않고, 주소는 수업 화면을 가리킨다", async () => {
    await enter(EMPTY);
    const id = await openCard(0);
    const deps = { db, now: () => later(1) };
    expect(await loadSessionView({ sessionId: id }, deps)).toBeUndefined();
    expect(
      await leaveLessonSession({ sessionId: id, onFirstActivity: true }, deps),
    ).toEqual({
      ok: true,
      deleted: false,
    });
    expect(await finishLessonSession({ sessionId: id }, deps)).toEqual({
      ok: false,
      reason: "not_found",
    });
    await saveSessionAttempts(
      [
        {
          clientAttemptId: randomUUID(),
          sessionId: id,
          activityNo: 1,
          input: { v: 2, step: "final", kind: "today" },
        },
      ],
      deps,
    );
    expect((await sessionOf(db, id))?.status).toBe("in_progress");
    const place = () => readSessionPlace({ sessionId: id }, { db });
    const opened = { area: "reading", completed: false, isTutorOpen: true };
    expect(await place()).toEqual(opened);
    await finish(id, later(2));
    expect(await place()).toEqual(opened);
    expect(
      await loadResultView({ sessionId: id }, { db, now: () => NOW }),
    ).toBeUndefined();
    await db
      .update(sessions)
      .set({ status: "aborted" })
      .where(eq(sessions.id, id));
    expect(await place()).toEqual({ area: "reading", completed: false });
  });
});

describe("별 · 오늘 완료 · 학습 시간(AC-R5 · AC-R13)", () => {
  const home = (at: Date) => readHome({ db, now: at });
  it("AC-R5 처음 끝낸 때에만 별과 오늘의 새 수업에 들고, 다시 하면 들지 않는다", async () => {
    await enter(EMPTY);
    const before = JSON.stringify(await home(NOW));
    const first = await openCard(0);
    await finish(first, later(10));
    const once = await home(later(11));
    expect(JSON.stringify(once)).not.toBe(before);
    const again = await openCard(0, later(20));
    await finish(again, later(30));
    const twice = await home(later(31));
    expect(starsIn(twice)).toBe(starsIn(once));
    expect(starsIn(once)).toBeGreaterThan(0);
  });

  /** 답을 받은 차례 하나. */
  const answer = (sessionId: string, turnNo: number, at: Date) =>
    db.insert(tutorTurns).values({
      sessionId,
      profileId,
      turnNo,
      clientAttemptId: randomUUID(),
      segment: "teach",
      inputKind: "talk",
      deskKind: "story",
      input: {},
      createdAt: at,
    });
  async function activitiesAt(now: Date) {
    const ctx = await readParentContext({ db, now });
    if (!ctx) throw new Error("문맥 없음");
    return readActivity(ctx, { fromDay: "2026-12-28", toDay: "2027-01-02" });
  }

  it("AC-R13 하루 지나 저절로 닫힌 수업은 닫힌 날에 학습 시간도 '중단'도 남기지 않는다", async () => {
    await enter(EMPTY);
    const id = await openCard(0);
    await ask(id, later(4));
    const stale = later(RESUME_MINUTES * 2);
    await closeStaleSessions({ db, profileId, now: stale });
    // 답을 받지 못한 말이 닫은 때의 시각으로 적힌다
    expect(await turnsOf(db, id)).toMatchObject([
      { noReply: "stale", createdAt: stale },
    ]);
    expect(await activitiesAt(stale)).toMatchObject([
      { sessionId: id, day: "2026-12-29", minutes: 0, status: "aborted" },
    ]);
  });

  it("AC-R13 학습 시간은 차례의 시각으로 세고, 닫은 때와 시각이 같아도 답을 받은 차례는 센다", async () => {
    await enter(EMPTY);
    const id = await openCard(0);
    await answer(id, 1, later(3));
    await answer(id, 2, later(4));
    await openCard(1, later(4), true);
    expect((await rowOf(db, id))?.closedAt).toEqual(later(4));
    expect(
      (await activitiesAt(later(5))).find((a) => a.sessionId === id),
    ).toMatchObject({ day: "2026-12-29", minutes: 4, result: null });
  });
});

const starsIn = (home: unknown): number => {
  const total = (home as { starTotal?: number }).starTotal;
  if (typeof total !== "number") throw new Error("별 수가 없다");
  return total;
};
