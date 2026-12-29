// 수업 목록 자료(plan-p10b 파일별 값 5 · 정할 것 ㄷ · ㅂ · ㅅ · ㅇ) — 시험 DB 에 시험용 시드를 넣고 첫 실행 저장 뒤 본다.
// 설계 숫자(session.resume_hours · unit.min_lessons · unit.min_days)는 설정 · 단원 복사본에서 읽어 단언한다.
import { and, eq, gt } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { learningDayOf } from "@/core/learning-day";
import { judgeLessonStart } from "@/core/lesson-list/state";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import { lessons, levelSpecs } from "@/db/schema/content";
import {
  profiles,
  profileTracks,
  sessions,
  unitProgress,
} from "@/db/schema/learning";
import { parentAlerts, parentAuth } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { readLessonList } from "@/server/lesson-list";
import { readParentContext } from "@/server/parent/context";
import { readProgressCells } from "@/server/parent/progress-cells";
import { readHouseholdProfile, saveFirstRun } from "@/server/profile";
import { loadSeed } from "@/server/seed/load";
import {
  DEV_SEED_AREAS,
  DEV_SEED_THROUGH,
  devSeedTree,
} from "../fixtures/seed/dev-tree";
import { filesOf } from "../fixtures/seed/loadable";
import { TEST_SETTINGS } from "../fixtures/settings";
import { createTestDatabase, type TestDatabase } from "./test-db";

const LOADED_AT = new Date("2026-10-17T10:00:00+09:00");
const SAVED_AT = new Date("2026-10-17T11:00:00+09:00");
const NOW = new Date("2026-10-17T20:00:00+09:00");
const HOUR_MS = 60 * 60 * 1000;
const RESUME_HOURS = TEST_SETTINGS["session.resume_hours"].value;
const learningDay = (at: Date) =>
  learningDayOf(
    at,
    TEST_SETTINGS["app.timezone"].value,
    TEST_SETTINGS["app.day_start_hour"].value,
  );

let testDb: TestDatabase;
let db: Db;

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
  const report = await loadSeed(db, {
    files: filesOf(devSeedTree()),
    completeThrough: DEV_SEED_THROUGH,
    areas: [...DEV_SEED_AREAS],
    now: LOADED_AT,
  });
  if (report.outcome !== "loaded") throw new Error("시험 시드 적재 실패");
});
afterAll(async () => {
  await testDb.drop();
});
beforeEach(async () => {
  await db.delete(profiles);
  await db.delete(parentAuth);
  await db.delete(parentAlerts);
  // 시험이 더한 읽기 수업 행(뒤 개정)을 지운다 — 시험용 시드의 읽기 수업은 개정 1 뿐이다
  await db
    .delete(lessons)
    .where(and(eq(lessons.area, "reading"), gt(lessons.revision, 1)));
  const saved = await saveFirstRun(
    {
      pin: "246813",
      displayName: "모모",
      englishName: "Momo",
      avatar: AVATARS[0].id,
      // 시험용 시드는 변형 1 뿐 — 묶음 2 를 고르면 가장 낮은 변형으로 연다(정할 것 ㅂ)
      topicBundle: TOPIC_BUNDLES[1].id,
      alphabetUnknown: false,
      startLevels: { reading: 1 },
      mic: { result: "not_checked" },
    },
    { db, now: () => SAVED_AT },
  );
  if (!saved.ok) throw new Error("첫 실행 저장 실패");
});

async function ids() {
  const profile = await readHouseholdProfile({ db });
  if (!profile) throw new Error("프로필 없음");
  const [round] = await db
    .select()
    .from(unitProgress)
    .where(
      and(
        eq(unitProgress.profileId, profile.id),
        eq(unitProgress.area, "reading"),
      ),
    );
  if (!round) throw new Error("단원 회차 없음");
  return { profileId: profile.id, round };
}

async function readingLessonId(
  unit: number,
  kind: "assigned" | "reinforce",
  lessonNo: number,
) {
  const [row] = await db
    .select({ id: lessons.id })
    .from(lessons)
    .where(
      and(
        eq(lessons.area, "reading"),
        eq(lessons.level, 1),
        eq(lessons.unit, unit),
        eq(lessons.kind, kind),
        eq(lessons.lessonNo, lessonNo),
      ),
    );
  if (!row) throw new Error("수업 행 없음");
  return row.id;
}

describe("수업 목록 자료", () => {
  it("수업 목록 자료: 배치 전 영역은 배치로, 단계가 정해진 영역은 지금 단원 묶음 · 잠긴 다음 단원 줄(최소 수업 수 − 끝낸 정규 수업) · 고른 묶음 변형이 없으면 가장 낮은 변형이다", async () => {
    expect(await readLessonList({ db, area: "writing", now: NOW })).toEqual({
      kind: "placement",
    });
    const list = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (list.kind !== "list") throw new Error("목록이어야 한다");
    const { view, input } = list;
    // 위 띠(R-13): 끝낸 세션이 없는 영역이라 단원 칸만이고 막대는 숨긴다
    expect(view.band).toMatchObject({ level: 1, unit: 1, bars: null });
    expect(view.band.cells[0]).toBe("current");
    const assigned =
      input.lessonsByUnit[1]?.filter((c) => c.kind === "assigned") ?? [];
    expect(assigned.length).toBeGreaterThan(0);
    expect(view.current?.front.map((l) => l.ref.kind)).toEqual(
      assigned.map(() => "assigned"),
    );
    expect(view.current?.back.length).toBeGreaterThan(0);
    for (const cells of Object.values(input.lessonsByUnit)) {
      for (const c of cells) expect(c.variant).toBe(1);
    }
    const { round } = await ids();
    const snapshot = round.settingsSnapshot as Record<string, number>;
    const minLessons = Math.max(
      assigned.length,
      snapshot["unit.min_lessons"] ?? 0,
    );
    expect(view.lockedNext).toEqual({
      unit: 2,
      line: { kind: "lessons", n: minLessons },
    });
    expect(view.past).toBe(false);
    expect(view.hereStart).toEqual({
      kind: "lesson",
      ref: assigned[0] && {
        unit: 1,
        kind: "assigned",
        lessonNo: assigned[0].lessonNo,
      },
    });
  });

  it("수업 목록 자료: 이 회차에서 끝낸 정규 수업이 수업 수 줄을 줄이고, 수업 수가 차면 학습일 줄(unit.min_days − 끝낸 학습일 수)이다", async () => {
    const { profileId, round } = await ids();
    const snapshot = round.settingsSnapshot as Record<string, number>;
    const list = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (list.kind !== "list") throw new Error("목록이어야 한다");
    const cells = list.input.lessonsByUnit[1] ?? [];
    const regular = cells.filter(
      (c) => c.kind === "assigned" || c.kind === "reinforce",
    );
    const minLessons = Math.max(
      cells.filter((c) => c.kind === "assigned").length,
      snapshot["unit.min_lessons"] ?? 0,
    );
    // 정규 수업을 최소 수업 수만큼 같은 학습일에 끝냄(수업이 모자라면 다시 하기 아닌 정규만 센다)
    const doneAt = new Date(NOW.getTime() - HOUR_MS);
    const rows = regular.slice(0, minLessons).map((c) => ({
      profileId,
      area: "reading" as const,
      level: 1,
      unit: 1,
      lessonId: c.lessonId,
      kind: "regular" as const,
      status: "completed" as const,
      startedAt: doneAt,
      completedAt: doneAt,
      learningDay: learningDay(doneAt),
      seedRevision: c.revision,
      seedCorrection: c.correction,
    }));
    await db.insert(sessions).values(rows);
    const after = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (after.kind !== "list") throw new Error("목록이어야 한다");
    const left = minLessons - rows.length;
    expect(after.view.lockedNext?.line).toEqual(
      left > 0
        ? { kind: "lessons", n: left }
        : { kind: "days", n: (snapshot["unit.min_days"] ?? 0) - 1 },
    );
    expect(
      after.view.current?.front.filter((l) => l.done).length,
    ).toBeGreaterThan(0);
  });

  it("세션 틀: session.resume_hours 가 지난 진행 세션은 수업 목록 요청 때 중단으로 닫히고 배치 평가는 닫히지 않는다", async () => {
    const { profileId } = await ids();
    const old = new Date(NOW.getTime() - (RESUME_HOURS + 1) * HOUR_MS);
    const fresh = new Date(NOW.getTime() - (RESUME_HOURS - 1) * HOUR_MS);
    const lessonId = await readingLessonId(1, "assigned", 1);
    await db.insert(sessions).values([
      {
        profileId,
        area: "reading",
        level: 1,
        unit: 1,
        lessonId,
        kind: "regular",
        status: "in_progress",
        startedAt: old,
      },
      {
        profileId,
        area: "writing",
        kind: "placement",
        status: "in_progress",
        startedAt: old,
      },
      {
        profileId,
        area: "speaking",
        level: 1,
        unit: 1,
        kind: "regular",
        status: "in_progress",
        startedAt: fresh,
      },
    ]);
    await readLessonList({ db, area: "reading", now: NOW, band: true });
    const rows = await db
      .select()
      .from(sessions)
      .where(eq(sessions.profileId, profileId));
    const byArea = Object.fromEntries(rows.map((r) => [r.area, r]));
    expect(byArea.reading).toMatchObject({
      status: "aborted",
      learningDay: learningDay(NOW),
      completedAt: null,
    });
    expect(byArea.writing?.status).toBe("in_progress");
    expect(byArea.speaking?.status).toBe("in_progress");
  });

  it("수업 목록 자료: 통과한 단원이 있으면 '지난 수업 다시 하기'가 있고, 부모 확인 대기(pending)면 안내가 지금 단원 묶음 자리다", async () => {
    const { profileId, round } = await ids();
    await db
      .update(unitProgress)
      .set({ passedAt: NOW })
      .where(eq(unitProgress.id, round.id));
    await db.insert(unitProgress).values({
      ...round,
      id: undefined,
      unit: 2,
      passedAt: null,
      parentCheck: "pending",
    });
    await db
      .update(profileTracks)
      .set({ unit: 2 })
      .where(
        and(
          eq(profileTracks.profileId, profileId),
          eq(profileTracks.area, "reading"),
        ),
      );
    const list = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (list.kind !== "list") throw new Error("목록이어야 한다");
    expect(list.input.unitsPassed).toEqual([1]);
    expect(list.view.past).toBe(true);
    expect(list.view.notice).toBe("parent_check");
    expect(list.view.current).toBeNull();
    expect(list.input.lessonsByUnit[1]?.length).toBeGreaterThan(0);
  });

  it("수업 목록 자료: 남은 수업 수는 이 회차에서 끝낸 정규 수업만 빼고 다시 하기는 학습일에만 들며, 회차 전에 끝낸 수업은 안 들고 회차 전에 시작해 뒤에 끝낸 수업은 든다", async () => {
    const { profileId, round } = await ids();
    const lessonId = await readingLessonId(1, "assigned", 1);
    const before = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (before.kind !== "list") throw new Error("목록이어야 한다");
    const base = before.input.gate;
    const day = (offsetH: number) =>
      new Date(NOW.getTime() - offsetH * HOUR_MS);
    const row = (
      kind: "regular" | "retry",
      started: Date,
      completed: Date,
    ) => ({
      profileId,
      area: "reading" as const,
      level: 1,
      unit: 1,
      lessonId,
      kind,
      status: "completed" as const,
      startedAt: started,
      completedAt: completed,
      learningDay: learningDay(completed),
    });
    // (가) 다시 하기 하나: 수업 수는 그대로, 학습일은 하나 준다
    await db.insert(sessions).values(row("retry", day(2), day(2)));
    const afterRetry = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (afterRetry.kind !== "list") throw new Error("목록이어야 한다");
    expect(afterRetry.input.gate).toEqual({
      remainingLessons: base.remainingLessons,
      remainingDays: Math.max(0, base.remainingDays - 1),
    });
    // (나) 회차 시작 전에 시작하고 끝낸 정규 수업은 안 든다
    const beforeRound = new Date(round.startedAt.getTime() - 2 * HOUR_MS);
    await db.insert(sessions).values(row("regular", beforeRound, beforeRound));
    const afterOld = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (afterOld.kind !== "list") throw new Error("목록이어야 한다");
    expect(afterOld.input.gate.remainingLessons).toBe(base.remainingLessons);
    // 회차 전에 시작해 뒤에 끝낸 정규 수업은 든다(끝낸 시각이 경계, 검토 M-3)
    await db.insert(sessions).values(row("regular", beforeRound, day(2)));
    const afterCross = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (afterCross.kind !== "list") throw new Error("목록이어야 한다");
    expect(afterCross.input.gate.remainingLessons).toBe(
      Math.max(0, base.remainingLessons - 1),
    );
  });

  it("수업 목록 자료: 복사본 unit.min_lessons 가 배정 수보다 작으면 남은 수업 수는 배정 수에서 세고, 지금 회차를 통과했으면 currentPassed 다", async () => {
    const { round } = await ids();
    const snapshot = round.settingsSnapshot as Record<string, number>;
    await db
      .update(unitProgress)
      .set({ settingsSnapshot: { ...snapshot, "unit.min_lessons": 1 } })
      .where(eq(unitProgress.id, round.id));
    const list = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (list.kind !== "list") throw new Error("목록이어야 한다");
    const assigned = (list.input.lessonsByUnit[1] ?? []).filter(
      (c) => c.kind === "assigned",
    ).length;
    expect(assigned).toBeGreaterThan(1);
    expect(list.input.gate.remainingLessons).toBe(assigned);
    expect(list.input.currentPassed).toBe(false);
    await db
      .update(unitProgress)
      .set({ passedAt: NOW })
      .where(eq(unitProgress.id, round.id));
    const passed = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (passed.kind !== "list") throw new Error("목록이어야 한다");
    expect(passed.input.currentPassed).toBe(true);
    expect(passed.view.lockedNext?.line ?? null).toBeNull();
  });

  it("AC-O10 단원을 시작한 뒤에 더한 수업이 목록에 보이고 '여기부터 해요'가 되며, 끝낸 표시와 최소 수업 수(부모 화면과 같은 값)는 그대로다", async () => {
    const { profileId, round } = await ids();
    const snapshot = round.settingsSnapshot as Record<string, number>;
    // 최소 수업 수가 배정 수업 수에서 나오게 한다(더한 수업까지 세면 값이 오른다)
    await db
      .update(unitProgress)
      .set({ settingsSnapshot: { ...snapshot, "unit.min_lessons": 1 } })
      .where(eq(unitProgress.id, round.id));
    const read = async () => {
      const list = await readLessonList({
        db,
        area: "reading",
        now: NOW,
        band: true,
      });
      if (list.kind !== "list") throw new Error("목록이어야 한다");
      return list;
    };
    const parentMin = async () => {
      const parent = await readParentContext({ db, now: NOW });
      if (!parent) throw new Error("부모 화면 맥락 없음");
      const reading = (await readProgressCells(parent)).find(
        (c) => c.area === "reading",
      );
      return reading?.at?.lessons.min;
    };
    // 있던 배정 수업을 모두 끝낸 뒤에 새 배정 수업을 더한다
    const first = await read();
    const assigned = (first.input.lessonsByUnit[1] ?? []).filter(
      (c) => c.kind === "assigned",
    );
    const doneAt = new Date(NOW.getTime() - HOUR_MS);
    await db.insert(sessions).values(
      assigned.map((c) => ({
        profileId,
        area: "reading" as const,
        level: 1,
        unit: 1,
        lessonId: c.lessonId,
        kind: "regular" as const,
        status: "completed" as const,
        startedAt: doneAt,
        completedAt: doneAt,
        learningDay: learningDay(doneAt),
        seedRevision: c.revision,
        seedCorrection: c.correction,
      })),
    );
    const before = await read();
    const minBefore = await parentMin();
    expect(minBefore).toBe(assigned.length);
    expect(before.input.gate.remainingLessons).toBe(0);

    const cells = before.input.lessonsByUnit[1] ?? [];
    const lessonNo = Math.max(...cells.map((c) => c.lessonNo)) + 1;
    const [base] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, assigned[0]?.lessonId ?? ""));
    if (!base) throw new Error("수업 행 없음");
    const { id: _id, ...rest } = base;
    const revision = round.startRevision + 2;
    const [added] = await db
      .insert(lessons)
      .values([
        { ...rest, lessonNo, revision, listTitle: "더한 수업" },
        // 뒤 개정이 더한 수업을 바꾸고, 있던 수업도 바꾸고, 있던 수업에 변형(프로필 묶음 2)을 더한다
        { ...rest, lessonNo, revision: revision + 1, listTitle: "뒤 판" },
        { ...rest, revision, listTitle: "있던 수업의 뒤 판" },
        { ...rest, revision, topicVariant: 2, listTitle: "뒤에 더한 변형" },
      ])
      .returning();
    if (!added) throw new Error("수업을 더하지 못했다");

    const after = await read();
    const afterCells = after.input.lessonsByUnit[1] ?? [];
    // 있던 칸은 행까지 그대로이고 새 칸 하나만 는다
    expect(afterCells.filter((c) => c.lessonNo !== lessonNo)).toEqual(cells);
    expect(afterCells.filter((c) => c.lessonNo === lessonNo)).toMatchObject([
      { lessonId: added.id, title: "더한 수업", kind: "assigned", revision },
    ]);
    const ref = { unit: 1, kind: "assigned", lessonNo };
    expect(after.view.hereStart).toEqual({ kind: "lesson", ref });
    expect(
      after.view.current?.front.map((l) => [l.ref.lessonNo, l.done]),
    ).toEqual([...assigned.map((c) => [c.lessonNo, true]), [lessonNo, false]]);
    // 최소 수업 수는 시작 개정 이하의 칸만 센다
    expect(after.input.gate).toEqual(before.input.gate);
    expect(await parentMin()).toBe(minBefore);
  });

  it("AC-O10 통과한 단원에 더한 수업도 그 단원의 목록에 안 해 본 수업으로 든다", async () => {
    const { profileId, round } = await ids();
    await db
      .update(unitProgress)
      .set({ passedAt: NOW })
      .where(eq(unitProgress.id, round.id));
    await db
      .insert(unitProgress)
      .values({ ...round, id: undefined, unit: 2, passedAt: null });
    await db
      .update(profileTracks)
      .set({ unit: 2 })
      .where(
        and(
          eq(profileTracks.profileId, profileId),
          eq(profileTracks.area, "reading"),
        ),
      );
    const [base] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, await readingLessonId(1, "assigned", 1)));
    if (!base) throw new Error("수업 행 없음");
    const { id: _id, ...rest } = base;
    const lessonNo = 90;
    const revision = round.startRevision + 1;
    await db.insert(lessons).values({ ...rest, lessonNo, revision });
    const list = await readLessonList({ db, area: "reading", now: NOW });
    if (list.kind !== "list") throw new Error("목록이어야 한다");
    expect(
      list.input.lessonsByUnit[1]?.filter((c) => c.lessonNo === lessonNo),
    ).toMatchObject([{ revision }]);
    expect(
      judgeLessonStart(
        list.input,
        { level: 1, ref: { unit: 1, kind: "assigned", lessonNo } },
        { seedThrough: DEV_SEED_THROUGH, placed: true },
      ),
    ).toMatchObject({ ok: true, kind: "untried" });
  });

  it("수업 목록 자료: 쓰기 6단계부터는 남은 수업 수를 level_specs frame.minLessons 에서 세고 복사본 unit.min_lessons 는 안 쓴다", async () => {
    // 시험용 수업 칸은 1단계까지 — 읽기 1단계 단원 1 수업 칸을 쓰기 6단계로 복사해 넣는다
    const { profileId, round } = await ids();
    const readingCells = await db
      .select()
      .from(lessons)
      .where(
        and(
          eq(lessons.area, "reading"),
          eq(lessons.level, 1),
          eq(lessons.unit, 1),
        ),
      );
    await db.insert(lessons).values(
      readingCells.map(({ id: _id, ...cell }) => ({
        ...cell,
        area: "writing" as const,
        level: 6,
      })),
    );
    // 규격 행(level_specs)은 전 단계가 적재돼 있다 — 쓰기 6단계 행의 frame.minLessons 만 바꾸고 끝에 되돌린다
    const [writingSpec] = await db
      .select()
      .from(levelSpecs)
      .where(and(eq(levelSpecs.area, "writing"), eq(levelSpecs.level, 6)));
    if (!writingSpec) throw new Error("쓰기 6단계 규격 행 없음");
    const snapshot = round.settingsSnapshot as Record<string, number>;
    const assigned = readingCells.filter((c) => c.kind === "assigned").length;
    const snapshotMin = snapshot["unit.min_lessons"] ?? 0;
    const frameMin = Math.max(assigned, snapshotMin) + 2;
    const original = writingSpec.spec as Record<string, unknown>;
    await db
      .update(levelSpecs)
      .set({ spec: { ...original, frame: { minLessons: frameMin } } })
      .where(eq(levelSpecs.id, writingSpec.id));
    await db
      .update(profileTracks)
      .set({ level: 6, unit: 1 })
      .where(
        and(
          eq(profileTracks.profileId, profileId),
          eq(profileTracks.area, "writing"),
        ),
      );
    const { id: _roundId, ...roundRow } = round;
    await db.insert(unitProgress).values({
      ...roundRow,
      area: "writing",
      level: 6,
      unit: 1,
    });
    try {
      const list = await readLessonList({ db, area: "writing", now: NOW });
      if (list.kind !== "list") throw new Error("목록이어야 한다");
      expect(list.input.gate.remainingLessons).toBe(frameMin);
      expect(list.input.gate.remainingLessons).not.toBe(
        Math.max(assigned, snapshotMin),
      );
    } finally {
      await db
        .delete(lessons)
        .where(and(eq(lessons.area, "writing"), eq(lessons.level, 6)));
      await db
        .update(levelSpecs)
        .set({ spec: original })
        .where(eq(levelSpecs.id, writingSpec.id));
    }
  });

  // 단계 구간 넷(1-3 · 4-6 · 7-9 · 10-12)과 쓰기 6단계 이상. frame 이 있으면 쓰기 6단계부터만 쓰인다
  it.each([
    { area: "reading", level: 1, snapshotMin: 6, frameMin: null, min: 6 },
    { area: "reading", level: 4, snapshotMin: 8, frameMin: null, min: 8 },
    { area: "reading", level: 7, snapshotMin: 9, frameMin: 20, min: 9 },
    { area: "reading", level: 10, snapshotMin: 10, frameMin: 20, min: 10 },
    { area: "writing", level: 5, snapshotMin: 8, frameMin: 20, min: 8 },
    { area: "writing", level: 6, snapshotMin: 8, frameMin: 5, min: 5 },
    { area: "writing", level: 9, snapshotMin: 9, frameMin: 6, min: 6 },
    { area: "writing", level: 12, snapshotMin: 10, frameMin: null, min: 10 },
    // 배정 칸(알파벳 포함 넷)이 더 많으면 그 수
    { area: "reading", level: 4, snapshotMin: 1, frameMin: null, min: 4 },
    { area: "writing", level: 6, snapshotMin: 8, frameMin: 1, min: 4 },
  ] as const)(
    "최소 수업 수: $area $level 단계(복사본 $snapshotMin · frame $frameMin)에서 수업 목록과 부모 화면이 같은 값 $min 이다",
    async ({ area, level, snapshotMin, frameMin, min }) => {
      const { profileId, round } = await ids();
      const [cell] = await db
        .select()
        .from(lessons)
        .where(
          and(
            eq(lessons.area, "reading"),
            eq(lessons.level, 1),
            eq(lessons.unit, 1),
            eq(lessons.kind, "assigned"),
            eq(lessons.lessonNo, 1),
          ),
        );
      const [spec] = await db
        .select()
        .from(levelSpecs)
        .where(and(eq(levelSpecs.area, area), eq(levelSpecs.level, level)));
      if (!cell || !spec) throw new Error("시험 시드 행 없음");
      const kept = await db
        .delete(lessons)
        .where(
          and(
            eq(lessons.area, area),
            eq(lessons.level, level),
            eq(lessons.unit, 1),
          ),
        )
        .returning();
      const { id: _cellId, ...base } = cell;
      // 배정 셋(1번은 변형 둘) · 알파벳 하나 · 보강 하나 → 세는 칸은 넷
      const made = await db
        .insert(lessons)
        .values(
          (
            [
              ["assigned", 1, 1],
              ["assigned", 1, 2],
              ["assigned", 2, 1],
              ["assigned", 3, 1],
              ["alphabet", 1, 1],
              ["reinforce", 1, 1],
            ] as const
          ).map(([kind, lessonNo, topicVariant]) => ({
            ...base,
            area,
            level,
            kind,
            lessonNo,
            topicVariant,
          })),
        )
        .returning({ id: lessons.id });
      const original = spec.spec as Record<string, unknown>;
      const { frame: _frame, ...noFrame } = original;
      await db
        .update(levelSpecs)
        .set({
          spec:
            frameMin === null
              ? noFrame
              : { ...noFrame, frame: { minLessons: frameMin } },
        })
        .where(eq(levelSpecs.id, spec.id));
      try {
        await db
          .update(profileTracks)
          .set({ level, unit: 1 })
          .where(
            and(
              eq(profileTracks.profileId, profileId),
              eq(profileTracks.area, area),
            ),
          );
        await db.delete(unitProgress).where(eq(unitProgress.id, round.id));
        const { id: _roundId, ...roundRow } = round;
        const snapshot = round.settingsSnapshot as Record<string, number>;
        await db.insert(unitProgress).values({
          ...roundRow,
          area,
          level,
          settingsSnapshot: { ...snapshot, "unit.min_lessons": snapshotMin },
        });
        if (area !== "reading")
          await db
            .update(profileTracks)
            .set({ level: null, unit: null })
            .where(
              and(
                eq(profileTracks.profileId, profileId),
                eq(profileTracks.area, "reading"),
              ),
            );
        const list = await readLessonList({ db, area, now: NOW });
        if (list.kind !== "list") throw new Error("목록이어야 한다");
        const ctx = await readParentContext({ db, now: NOW });
        if (!ctx) throw new Error("문맥 없음");
        const cells = await readProgressCells(ctx);
        // 끝낸 수업이 없어 남은 수업 수가 최소 수업 수다
        expect(list.input.gate.remainingLessons).toBe(min);
        expect(cells.find((c) => c.area === area)?.at?.lessons).toEqual({
          done: 0,
          min,
          // 배정 셋 · 알파벳 하나 · 다지기 하나(보강과 둘째 변형은 세지 않는다)
          available: 5,
        });
      } finally {
        for (const { id } of made)
          await db.delete(lessons).where(eq(lessons.id, id));
        if (kept.length > 0) await db.insert(lessons).values(kept);
        await db
          .update(levelSpecs)
          .set({ spec: original })
          .where(eq(levelSpecs.id, spec.id));
      }
    },
  );

  it("AC-2d 위 띠: 끝낸 세션이 생기면 아는 단어 n/단원 단어 수 · 최근 성적 칸(복사본 unit.recent_window 개, 기준 unit.recent_score 이상만 pass)이 보이고 통과한 회차가 있는 단원은 passed 칸이다", async () => {
    const { profileId, round } = await ids();
    const snapshot = round.settingsSnapshot as Record<string, number>;
    const pass = snapshot["unit.recent_score"] ?? 0;
    const at = (h: number) => new Date(SAVED_AT.getTime() + h * HOUR_MS);
    const row = (h: number, score: number) => ({
      profileId,
      area: "reading" as const,
      level: 1,
      unit: 1,
      kind: "regular" as const,
      status: "completed" as const,
      score,
      startedAt: at(h),
      completedAt: at(h),
      learningDay: learningDay(at(h)),
    });
    await db.insert(sessions).values([row(1, pass - 0.1), row(2, pass)]);
    // 단원 2 를 통과한 회차가 있으면 passed 칸, 통과 시각 없는 단원 3 회차는 남은 칸(검토 review-p10-3-code M-1)
    await db
      .insert(unitProgress)
      .values({ ...round, id: undefined, unit: 2, passedAt: NOW });
    await db
      .insert(unitProgress)
      .values({ ...round, id: undefined, unit: 3, passedAt: null });
    const list = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (list.kind !== "list") throw new Error("목록이어야 한다");
    const { band } = list.view;
    expect(band.cells.slice(0, 3)).toEqual(["current", "passed", "upcoming"]);
    if (band.bars?.kind !== "lesson") throw new Error("막대가 있어야 한다");
    expect(band.bars.known.n).toBe(0);
    expect(band.bars.known.of).toBeGreaterThan(0);
    const window = snapshot["unit.recent_window"] ?? 0;
    expect(band.bars.recent).toHaveLength(window);
    expect(band.bars.recent.slice(0, 2)).toEqual(["miss", "pass"]);
    expect(band.bars.recent.filter((c) => c === "empty")).toHaveLength(
      window - 2,
    );
    // 최근 성적 칸 수는 그 회차 복사본의 unit.recent_window 를 따른다(다른 수로 바꿔 봄)
    await db
      .update(unitProgress)
      .set({
        settingsSnapshot: { ...snapshot, "unit.recent_window": window - 2 },
      })
      .where(eq(unitProgress.id, round.id));
    const again = await readLessonList({
      db,
      area: "reading",
      now: NOW,
      band: true,
    });
    if (again.kind !== "list" || again.view.band.bars?.kind !== "lesson")
      throw new Error("막대가 있어야 한다");
    expect(again.view.band.bars.recent).toHaveLength(window - 2);
  });

  it("AC-2d 위 띠(회화): 끝낸 대화가 없으면 막대를 숨기고, 생기면 아는 단어 · 끝낸 대화 n/최소 수업 수 · 친한 정도 n/talk.friendship_max 이다", async () => {
    await db.delete(profiles);
    await db.delete(parentAuth);
    const saved = await saveFirstRun(
      {
        pin: "246813",
        displayName: "모모",
        englishName: "Momo",
        avatar: AVATARS[0].id,
        topicBundle: TOPIC_BUNDLES[0].id,
        alphabetUnknown: false,
        startLevels: { talk: 1 },
        mic: { result: "not_checked" },
      },
      { db, now: () => SAVED_AT },
    );
    if (!saved.ok) throw new Error("첫 실행 저장 실패");
    const before = await readLessonList({
      db,
      area: "talk",
      now: NOW,
      band: true,
    });
    if (before.kind !== "list") throw new Error("회화 목록이어야 한다");
    expect(before.view.band.bars).toBeNull();
    const profile = await readHouseholdProfile({ db });
    if (!profile) throw new Error("프로필 없음");
    const doneAt = new Date(SAVED_AT.getTime() + HOUR_MS);
    await db.insert(sessions).values({
      profileId: profile.id,
      area: "talk",
      level: 1,
      unit: 1,
      kind: "regular",
      status: "completed",
      startedAt: doneAt,
      completedAt: doneAt,
      learningDay: learningDay(doneAt),
    });
    await db
      .update(profileTracks)
      .set({ friendship: 3 })
      .where(
        and(
          eq(profileTracks.profileId, profile.id),
          eq(profileTracks.area, "talk"),
        ),
      );
    const after = await readLessonList({
      db,
      area: "talk",
      now: NOW,
      band: true,
    });
    if (after.kind !== "list") throw new Error("회화 목록이어야 한다");
    const bars = after.view.band.bars;
    if (bars?.kind !== "talk") throw new Error("회화 막대가 있어야 한다");
    expect(bars.talks.done).toBe(1);
    // 분모는 잠긴 단원 수와 같은 최소 수업 수
    expect(bars.talks.min).toBe(
      (after.view.lockedNext?.line?.kind === "lessons"
        ? after.view.lockedNext.line.n
        : 0) + 1,
    );
    expect(bars.friendship).toEqual({
      n: 3,
      max: TEST_SETTINGS["talk.friendship_max"].value,
      teacherName: null,
    });
  });

  it("수업 목록: 시험용 시드를 적재하면 회화 1단계 단원 1 목록에 대화 1 · 2 · 3 이 있고 '여기부터 해요'는 대화 1 이다", async () => {
    // 회화도 1단계에서 시작한 집(시험용 시드 회화 적재 — task-p13-dev-seed-talk)
    await db.delete(profiles);
    await db.delete(parentAuth);
    const saved = await saveFirstRun(
      {
        pin: "246813",
        displayName: "모모",
        englishName: "Momo",
        avatar: AVATARS[0].id,
        topicBundle: TOPIC_BUNDLES[0].id,
        alphabetUnknown: false,
        startLevels: { talk: 1 },
        mic: { result: "not_checked" },
      },
      { db, now: () => SAVED_AT },
    );
    if (!saved.ok) throw new Error("첫 실행 저장 실패");
    const unit1 = devSeedTree().lessons.find(
      (f) => f.area === "talk" && f.level === 1 && f.unit === 1,
    );
    const expected = (unit1?.lessons ?? [])
      .filter((l) => l.kind !== "remedial")
      .map((l) => (l as { title: string }).title);
    expect(expected).toHaveLength(3);
    const list = await readLessonList({
      db,
      area: "talk",
      now: NOW,
      band: true,
    });
    if (list.kind !== "list")
      throw new Error(`회화 목록이 아니다: ${list.kind}`);
    const items = [
      ...(list.view.current?.front ?? []),
      ...(list.view.current?.back ?? []),
    ];
    expect(items.map((i) => i.title).sort()).toEqual([...expected].sort());
    expect(list.view.hereStart).toMatchObject({
      kind: "lesson",
      ref: { unit: 1, kind: "assigned", lessonNo: 1 },
    });
  });
});
