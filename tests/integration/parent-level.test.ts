// '진도·단계' 탭의 서버 몫(부모 화면 1차 묶음 라 — AC-12b · AC-12f · AC-21b · AC-P4). 단계를 바꾼 뒤의 DB, 수업 목록 · 홈이 읽는 값, 아이 홈 안내 한 번을 본다.
import { randomUUID } from "node:crypto";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { LEVEL_CHANGE_SOURCE } from "@/core/parent/level-reason";
import { rangeEndThresholdKey } from "@/core/profile/start";
import type { Area } from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import {
  attempts,
  profiles,
  profileTracks,
  sessions,
  unitProgress,
} from "@/db/schema/learning";
import { parentAlerts, progressEvents, settings } from "@/db/schema/operations";
import { createDb, type Db } from "@/server/db";
import { readHome } from "@/server/home";
import { markHomeNotice, readHomeNotice } from "@/server/home/notice";
import { readLessonList } from "@/server/lesson-list";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import {
  changeLevel,
  moveTrack,
  readEntrySource,
  readLevelChoices,
  readLevelHistory,
  readLevels,
} from "@/server/parent/level";
import { readProgressCells } from "@/server/parent/progress-cells";
import { openLevels } from "./open-lessons";
import {
  MS_PER_MINUTE,
  NOW,
  resetHousehold,
  SAVED_AT,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";

const START_LEVEL = 3;
const THROUGH = 6;
const THROUGH_KEY = "seed.complete_through_level";
const TODAY = "2026-10-22";
const MINUTES_PER_DAY = 1440;

let setup: TalkDb;
let db: Db;
let ctx: ParentContext;

const setThrough = (value: number) =>
  db
    .update(settings)
    .set({ value })
    .where(and(eq(settings.key, THROUGH_KEY), isNull(settings.profileId)));

beforeAll(async () => {
  setup = await setupTalkDb();
  db = setup.db;
  await setThrough(THROUGH);
  await openLevels(db, "talk", [2, 3, 4, 5, 6]);
  await openLevels(db, "reading", [2]);
});
afterAll(async () => {
  await setup.testDb.drop();
});
beforeEach(async () => {
  // 회화만 고른 집: 회화 3단계 단원 1, 다른 셋은 배치 평가 전
  await resetHousehold(db, START_LEVEL);
  const read = await readParentContext({ db, now: NOW });
  if (!read) throw new Error("문맥 없음");
  ctx = read;
});

const later = (minutes: number) =>
  new Date(NOW.getTime() + minutes * MS_PER_MINUTE);
const change = (level: number, minutes = 0, area: Area = "talk") =>
  changeLevel({ ...ctx, now: later(minutes) }, { area, level });
async function track(area: Area = "talk") {
  const [row] = await db
    .select()
    .from(profileTracks)
    .where(
      and(
        eq(profileTracks.profileId, ctx.profileId),
        eq(profileTracks.area, area),
      ),
    );
  if (!row) throw new Error("트랙 없음");
  return row;
}
const rounds = (level: number) =>
  db
    .select()
    .from(unitProgress)
    .where(
      and(
        eq(unitProgress.profileId, ctx.profileId),
        eq(unitProgress.area, "talk"),
        eq(unitProgress.level, level),
      ),
    )
    .orderBy(unitProgress.round);
const changes = async () =>
  (await db.select().from(progressEvents)).filter(
    (e) => (e.target as { source?: string }).source === LEVEL_CHANGE_SOURCE,
  );
async function addSession(over: Partial<typeof sessions.$inferInsert> = {}) {
  const [row] = await db
    .insert(sessions)
    .values({
      profileId: ctx.profileId,
      area: "talk",
      level: START_LEVEL,
      unit: 1,
      kind: "regular",
      status: "in_progress",
      startedAt: later(-10),
      ...over,
    })
    .returning();
  if (!row) throw new Error("세션을 넣지 못했다");
  return row.id;
}
const done = (learningDay: string, at: Date) =>
  ({ status: "completed", completedAt: at, learningDay }) as const;
const session = async (id: string) =>
  (await db.select().from(sessions).where(eq(sessions.id, id)))[0];

/** 배치 평가 전 영역에 자리를 준다(첫 실행의 자리와 같은 회차 · 사건). */
async function place(area: Area, level: number, unit = 1, minutes = -60) {
  const from = await readEntrySource(db);
  await db.transaction((tx) =>
    moveTrack(tx, {
      profileId: ctx.profileId,
      area,
      to: { level, unit },
      newRound: true,
      source: "first_run",
      from,
      now: later(minutes),
    }),
  );
}
const placeOf = async (area: Area) => {
  const at = (await readLevels({ ...ctx })).find((a) => a.area === area)?.at;
  if (!at) throw new Error("배치 평가 전");
  return at;
};
/** 같은 집의 둘째 아이: 첫 아이의 트랙 · 회차 · 사건을 그대로 베끼고 진행 중 회화 세션 하나를 둔다. */
async function addSibling(): Promise<string> {
  const [first] = await db.select().from(profiles);
  if (!first) throw new Error("프로필 없음");
  const id = randomUUID();
  const own = { id: undefined, profileId: id };
  const tracks = await db.select().from(profileTracks);
  const progress = await db.select().from(unitProgress);
  const events = await db.select().from(progressEvents);
  await db.insert(profiles).values({ ...first, id });
  await db.insert(profileTracks).values(tracks.map((r) => ({ ...r, ...own })));
  await db.insert(unitProgress).values(progress.map((r) => ({ ...r, ...own })));
  await db.insert(progressEvents).values(events.map((r) => ({ ...r, ...own })));
  await addSession({ profileId: id });
  return id;
}
/** 그 조건에 드는 아이의 트랙 · 회차 · 세션 · 사건 모두. */
const recordsOf = async (profileId: string) => ({
  tracks: await db
    .select()
    .from(profileTracks)
    .where(eq(profileTracks.profileId, profileId))
    .orderBy(profileTracks.id),
  progress: await db
    .select()
    .from(unitProgress)
    .where(eq(unitProgress.profileId, profileId))
    .orderBy(unitProgress.id),
  sessions: await db
    .select()
    .from(sessions)
    .where(eq(sessions.profileId, profileId))
    .orderBy(sessions.id),
  events: await db
    .select()
    .from(progressEvents)
    .where(eq(progressEvents.profileId, profileId))
    .orderBy(progressEvents.id),
});

describe("단계 변경", () => {
  it("AC-12b · AC-12f 내리면 그 단계 단원 1의 새 회차로 시작하고, 진행 중 세션은 보관되며, 홈과 수업 목록이 새 단계를 읽는다", async () => {
    const going = await addSession();
    const finished = await addSession(done(TODAY, later(-1)));
    expect(await change(2)).toEqual({
      ok: true,
      area: "talk",
      level: 2,
      unit: 1,
    });
    expect(await track()).toMatchObject({ level: 2, unit: 1 });
    expect(await rounds(2)).toMatchObject([
      { unit: 1, round: 1, startedAt: NOW },
    ]);
    // 앞 단계의 회차와 끝낸 수업은 그대로다
    expect(await rounds(START_LEVEL)).toHaveLength(1);
    expect(await session(going)).toMatchObject({
      status: "archived",
      learningDay: null,
    });
    expect(await session(finished)).toMatchObject({ status: "completed" });
    const home = await readHome({ db, now: NOW });
    expect(home?.cards.find((c) => c.area === "talk")).toMatchObject({
      level: 2,
      unit: 1,
    });
    const list = await readLessonList({ db, area: "talk", now: NOW });
    if (list.kind !== "list") throw new Error("회화 목록이어야 한다");
    expect(list.input).toMatchObject({ level: 2, unit: 1, sessions: [] });
  });

  it("AC-12f 바꾼 기록이 앞 자리 · 새 자리 · 부모 · 시각과 함께 남는다", async () => {
    await change(5);
    expect(await changes()).toMatchObject([
      {
        kind: "parent_adjustment",
        actor: "parent",
        target: { area: "talk", source: LEVEL_CHANGE_SOURCE },
        oldValue: { level: START_LEVEL, unit: 1 },
        newValue: { level: 5, unit: 1 },
        occurredAt: NOW,
      },
    ]);
  });

  it("앞서 들었던 단계로 돌아가도 이어 하지 않고 새 회차로 시작한다", async () => {
    await change(4);
    await change(START_LEVEL, 1);
    expect((await rounds(START_LEVEL)).map((r) => [r.unit, r.round])).toEqual([
      [1, 1],
      [1, 2],
    ]);
  });

  it("다른 영역의 진행 중 세션은 그대로다", async () => {
    const other = await addSession({ area: "reading", kind: "placement" });
    await change(2);
    expect(await session(other)).toMatchObject({ status: "in_progress" });
  });

  it("AC-12f 아이가 둘이면 문맥의 아이만 바뀌고, 그 아이의 자료에 다른 아이의 기록이 섞이지 않는다", async () => {
    const sibling = await addSibling();
    const before = await recordsOf(sibling);
    // 둘째 아이만 수업을 하던 중이다
    expect((await placeOf("talk")).inProgress).toBe(false);
    const going = await addSession();
    expect(await change(2)).toMatchObject({ ok: true });
    expect(await session(going)).toMatchObject({ status: "archived" });
    expect(await recordsOf(sibling)).toEqual(before);
    // 둘째 아이를 바꿔도 첫 아이의 이력은 두 줄 그대로다
    await changeLevel(
      { ...ctx, profileId: sibling, now: later(1) },
      { area: "talk", level: 5 },
    );
    expect((await readLevelHistory(ctx)).map((r) => r.to.level)).toEqual([
      2,
      START_LEVEL,
    ]);
    expect(await track()).toMatchObject({ level: 2 });
  });

  it("보관이 실패하면 단계 · 회차 · 세션 · 기록이 모두 그대로다(한 거래)", async () => {
    await addSession();
    const before = await recordsOf(ctx.profileId);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await db.execute(
      sql.raw(`create function refuse_archive() returns trigger language plpgsql as
        $$ begin raise exception 'refused'; end $$`),
    );
    await db.execute(
      sql.raw(`create trigger refuse_archive before update on sessions for each row
        when (new.status = 'archived') execute function refuse_archive()`),
    );
    try {
      expect(await change(2)).toEqual({ ok: false, reason: "unavailable" });
    } finally {
      await db.execute(sql.raw("drop function refuse_archive() cascade"));
      log.mockRestore();
    }
    expect(await recordsOf(ctx.profileId)).toEqual(before);
    expect(await change(2)).toMatchObject({ ok: true });
  });

  it.each([
    ["세션", sessions],
    ["트랙", profileTracks],
  ] as const)(
    "아이 쪽 거래가 %s 행을 쥐고 있으면 기다리지 않고 '지금 바꿀 수 없음'이며 아무것도 바뀌지 않는다",
    async (_name, table) => {
      await addSession();
      const before = await recordsOf(ctx.profileId);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const child = createDb(setup.testDb.url, { max: 1 });
      let changing: ReturnType<typeof change> | undefined;
      try {
        const outcome = await child.transaction(async (tx) => {
          await tx
            .select({ id: table.id })
            .from(table)
            .where(eq(table.profileId, ctx.profileId))
            .for("update");
          changing = change(2);
          return Promise.race([
            changing,
            new Promise((resolve) => setTimeout(resolve, 2000, "기다림")),
          ]);
        });
        expect(outcome).toEqual({ ok: false, reason: "unavailable" });
        expect(await recordsOf(ctx.profileId)).toEqual(before);
      } finally {
        await changing;
        await child.$client.end();
        log.mockRestore();
      }
    },
  );

  it("졸업했거나 다음 단계를 기다리던 영역도 바꾸면 보통 상태이고, 풀린 표시는 사건의 앞 값에 남는다", async () => {
    await db
      .update(profileTracks)
      .set({ graduated: true, nextLevelPending: true })
      .where(eq(profileTracks.area, "talk"));
    await change(2);
    expect(await track()).toMatchObject({
      graduated: false,
      nextLevelPending: false,
    });
    expect((await changes())[0]?.oldValue).toEqual({
      level: START_LEVEL,
      unit: 1,
      graduated: true,
      nextLevelPending: true,
    });
  });

  it("정본 02-1 알파벳 · 소리 단원을 마치지 않은 아이의 읽기 · 쓰기 1단계는 그 단원의 새 회차로 시작하고, 안내할 자리도 같다", async () => {
    await place("reading", 1, 0);
    await place("writing", 1, 1);
    const unitZero = { ok: true, area: "reading", level: 1, unit: 0 };
    // 1단계를 다시 고를 때와, 2단계에 갔다가 돌아올 때
    expect((await placeOf("reading")).alphabetOpen).toBe(true);
    expect(await change(1, 1, "reading")).toEqual(unitZero);
    expect(await change(2, 2, "reading")).toMatchObject({ level: 2, unit: 1 });
    expect((await placeOf("reading")).alphabetOpen).toBe(true);
    expect(await change(1, 3, "reading")).toEqual(unitZero);
    expect(await track("reading")).toMatchObject({ level: 1, unit: 0 });
    const zero = and(
      eq(unitProgress.area, "reading"),
      eq(unitProgress.unit, 0),
    );
    expect(
      (await db.select().from(unitProgress).where(zero)).map((r) => r.round),
    ).toEqual([1, 2, 3]);
    // 그 단원이 없던 영역은 단원 1
    expect((await placeOf("writing")).alphabetOpen).toBe(false);
    expect(await change(1, 4, "writing")).toMatchObject({ level: 1, unit: 1 });
    // 한 번이라도 통과했으면 단원 1
    await db
      .update(unitProgress)
      .set({ passedAt: NOW })
      .where(and(zero, eq(unitProgress.round, 1)));
    expect((await placeOf("reading")).alphabetOpen).toBe(false);
    expect(await change(1, 5, "reading")).toMatchObject({ level: 1, unit: 1 });
  });

  it("배치 평가 전 영역은 바꾸지 않고 아무것도 쓰지 않는다", async () => {
    expect(await change(2, 0, "reading")).toEqual({
      ok: false,
      reason: "not_placed",
    });
    expect(await track("reading")).toMatchObject({ level: null, unit: null });
    expect(await changes()).toEqual([]);
  });

  it("시드가 다 찬 단계 밖 · 모르는 영역 · 더 넣은 칸(다른 아이 id)은 거부하고 아무것도 쓰지 않는다", async () => {
    for (const input of [
      { area: "talk", level: THROUGH + 1 },
      { area: "talk", level: 0 },
      { area: "talk", level: 1.5 },
      { area: "listening", level: 2 },
      { area: "talk", level: 2, profileId: ctx.profileId },
      null,
    ])
      expect(await changeLevel(ctx, input)).toEqual({
        ok: false,
        reason: "invalid",
      });
    expect(await track()).toMatchObject({ level: START_LEVEL });
    expect(await changes()).toEqual([]);
  });

  it("시드 범위 끝에 가까운 단계로 바꾸면 알림이 영역마다 한 번 생긴다(6.3)", async () => {
    const alerts = () =>
      db
        .select()
        .from(parentAlerts)
        .where(
          eq(parentAlerts.thresholdKey, rangeEndThresholdKey("talk", THROUGH)),
        );
    await change(2);
    expect(await alerts()).toHaveLength(0);
    await change(THROUGH, 1);
    await change(THROUGH - 1, 2);
    // 다음 날 다시 바꿔도 하루에 한 번이 아니라 영역마다 한 번이다
    await change(THROUGH, 2 * MINUTES_PER_DAY);
    expect(await alerts()).toHaveLength(1);
  });
});

describe("아이 홈 안내", () => {
  const read = () => readHomeNotice(ctx.profileId, { db });

  it("AC-12b 내리면 조금 더 연습하는 단계, 올리면 올려 준 단계를 영역 이름과 함께 한 번 보인다", async () => {
    expect(await read()).toBeNull();
    await change(2);
    expect(await read()).toEqual({
      text: "회화는 2단계를 조금 더 연습해요",
      area: "talk",
    });
    await markHomeNotice(ctx.profileId, { area: "talk" }, { db, at: later(1) });
    expect(await read()).toBeNull();
    await change(4, 2);
    expect(await read()).toMatchObject({
      text: "부모님이 회화를 4단계로 올려 줬어요",
    });
  });

  it("AC-12b 본 기록은 다른 한 번 안내의 기록을 지우지 않는다", async () => {
    await db.update(profiles).set({ noticesSeen: { talk_intro: "x" } });
    await markHomeNotice(ctx.profileId, { area: "talk" }, { db, at: NOW });
    const [row] = await db
      .select({ seen: profiles.noticesSeen })
      .from(profiles);
    expect(row?.seen).toEqual({
      talk_intro: "x",
      level_change_talk: NOW.toISOString(),
    });
  });

  it("안내를 읽지 못해도 던지지 않아 홈이 열린다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readHomeNotice("uuid 가 아닌 글", { db })).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});

describe("탭 자료", () => {
  it("AC-12f 지금 단계의 까닭과 날, 통과 조건 둘이 기록과 같고, 수업 수는 학습 현황과 같다", async () => {
    await addSession(done("2026-10-21", later(-1500)));
    await addSession(done(TODAY, later(-3)));
    await addSession({ kind: "retry", ...done(TODAY, later(-2)) });
    // 같은 영역이라도 다른 단원 · 다른 단계에서 공부한 날은 세지 않는다
    await addSession({ unit: 2, ...done("2026-10-20", later(-2900)) });
    await addSession({ level: 2, ...done("2026-10-19", later(-2890)) });
    const [current] = await rounds(START_LEVEL);
    const snapshot = current?.settingsSnapshot as Record<string, number>;
    const minDays = snapshot["unit.min_days"];
    const areas = await readLevels(ctx);
    const talk = areas.find(({ area }) => area === "talk")?.at;
    expect(talk).toMatchObject({
      level: START_LEVEL,
      unit: 1,
      since: { day: "2026-10-20", reason: "first_run" },
      inProgress: false,
    });
    const cell = (await readProgressCells(ctx)).find((c) => c.area === "talk");
    expect(cell?.at?.lessons.done).toBe(2);
    expect(talk?.conditions).toMatchObject([
      { id: "talks", now: 2, min: cell?.at?.lessons.min },
      { id: "days", now: 2, min: minDays },
    ]);
  });

  it("AC-12f 바꾼 뒤에는 까닭이 부모이고, 조건은 새 회차부터 다시 센다", async () => {
    await addSession(done(TODAY, later(-3)));
    await change(4);
    await change(START_LEVEL, 1);
    const talk = (await readLevels({ ...ctx })).find((a) => a.area === "talk");
    expect(talk?.at?.since).toEqual({ day: TODAY, reason: "parent" });
    expect(talk?.at?.conditions.map((c) => c.now)).toEqual([0, 0]);
  });

  it("단계 이력은 새것부터이고 첫 줄은 부모, 마지막 줄은 첫 설정이다", async () => {
    await change(4);
    expect(await readLevelHistory(ctx)).toMatchObject([
      {
        day: TODAY,
        area: "talk",
        from: { level: START_LEVEL, unit: 1 },
        to: { level: 4, unit: 1 },
        reason: "parent",
      },
      { day: "2026-10-20", from: null, reason: "first_run" },
    ]);
  });

  it("AC-P4 기록이 없는 프로필에서도 자료가 나온다: 배치 평가 전 영역은 비고, 단계는 1부터 시드가 찬 단계까지 보이되 수업이 있는 단계만 고를 수 있다", async () => {
    await db.delete(progressEvents);
    const { levels, areas } = await readLevelChoices(ctx);
    expect(levels.talk).toEqual(
      [1, 2, 3, 4, 5, 6].map((level) => ({ level, open: true })),
    );
    expect(levels.reading).toEqual(
      [1, 2, 3, 4, 5, 6].map((level) => ({ level, open: level <= 2 })),
    );
    expect(areas.map(({ area, at }) => [area, at === null])).toEqual([
      ["reading", true],
      ["writing", true],
      ["speaking", true],
      ["talk", false],
    ]);
    expect(areas.at(-1)?.at?.since).toBeNull();
    expect(await readLevelHistory(ctx)).toEqual([]);
  });

  it("하던 수업이 있는 영역만 알리고, 끝나지 않은 쓰기 첫 글은 하던 수업으로 세지 않는다", async () => {
    await place("writing", 6);
    await addSession({ startedAt: SAVED_AT });
    const writing = { area: "writing", level: 6 } as const;
    const draft = await addSession({ ...writing, writingPart: "draft" });
    expect((await placeOf("talk")).inProgress).toBe(true);
    expect((await placeOf("writing")).inProgress).toBe(false);
    await db
      .update(sessions)
      .set({ writingPart: "rewrite" })
      .where(eq(sessions.id, draft));
    expect((await placeOf("writing")).inProgress).toBe(true);
    await db.delete(sessions).where(ne(sessions.id, draft));
    expect((await placeOf("talk")).inProgress).toBe(false);
  });

  it("기다리거나 아직 보지 않은 첨삭이 있는 동안만 알린다: 첨삭 못 함 · 둘째 세션을 연 뒤 · 다른 단계는 아니다", async () => {
    await place("writing", 6);
    const unseen = async () => (await placeOf("writing")).unseenFeedback;
    const writing = { area: "writing", level: 6 } as const;
    expect(await unseen()).toBe(false);
    const draft = await addSession({
      ...writing,
      writingPart: "draft",
      ...done(TODAY, later(-5)),
    });
    const [attempt] = await db
      .insert(attempts)
      .values({
        sessionId: draft,
        clientAttemptId: randomUUID(),
        activityNo: 4,
        input: { v: 1, kind: "draft", step: "final", text: "I have a dog." },
        attemptedAt: later(-5),
        status: "awaiting_feedback",
      })
      .returning();
    const feedback = (aiFeedback: unknown) =>
      db
        .update(attempts)
        .set({ aiFeedback })
        .where(eq(attempts.id, attempt?.id ?? ""));
    expect(await unseen()).toBe(true);
    await feedback({
      state: "failed",
      reason: "refusal",
      failures: 0,
      refusals: 2,
    });
    expect(await unseen()).toBe(false);
    await feedback({ state: "pending", failures: 1, refusals: 0 });
    expect(await unseen()).toBe(true);
    expect((await placeOf("talk")).unseenFeedback).toBe(false);
    // 다른 단계의 글은 지금 단계의 안내가 아니다
    await db.update(sessions).set({ level: 5 }).where(eq(sessions.id, draft));
    expect(await unseen()).toBe(false);
    await db.update(sessions).set({ level: 6 }).where(eq(sessions.id, draft));
    // 다른 수업의 둘째 세션을 연 것은 이 글의 첨삭을 본 것이 아니다
    const [other] = await db.select({ id: lessons.id }).from(lessons).limit(1);
    const rewrite = {
      ...writing,
      writingPart: "rewrite",
      status: "aborted",
      startedAt: later(-4),
    } as const;
    await addSession({ ...rewrite, lessonId: other?.id ?? "" });
    expect(await unseen()).toBe(true);
    await addSession(rewrite);
    expect(await unseen()).toBe(false);
  });
});
