// 수업이 있는 단계만 여는 규칙의 DB 몫(운영 열기 spec 설계 3 — AC-O3 · AC-O4): 첫 실행 · 아이 더하기 · 배치 결과 · 부모의 단계 바꾸기 · 수업 목록 ·
// 홈의 오늘 완료. 시험용 시드에 2026-12-29 의 수업 꼴(고정 1 · 3 · 4, 회화 3 · 4 · 6, 읽기 6 은 AI 읽기 수업만)을 만들어 놓고 본다.
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import type { Area } from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import {
  profiles,
  profileTracks,
  sessions,
  unitProgress,
} from "@/db/schema/learning";
import { parentAlerts, parentAuth, settings } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { readHome } from "@/server/home";
import { readLessonList } from "@/server/lesson-list";
import { addChild } from "@/server/parent/children";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import {
  changeLevel,
  readLevelChoices,
  readLevels,
} from "@/server/parent/level";
import { readProgressCells } from "@/server/parent/progress-cells";
import { readFirstRunView, saveFirstRun } from "@/server/profile";
import { readOpenLevels } from "@/server/seed/open-levels";
import { openLevels } from "./open-lessons";
import {
  NOW,
  SAVED_AT,
  setHouseholdSetting,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";

const TODAY = "2026-10-22";
const YESTERDAY = "2026-10-21";
const FIXED_AREAS = ["reading", "writing", "speaking"] as const;
const TUTOR_LEVEL = 6;
/** AI 읽기 수업이 놓인 단원. 아이가 시작하는 단원 1 이 아니다. */
const TUTOR_UNIT = 5;

let setup: TalkDb;
let db: Db;

const setTutor = (value: "on" | "off") =>
  setHouseholdSetting(db, "lesson.tutor_mode", value);

beforeAll(async () => {
  setup = await setupTalkDb();
  db = setup.db;
  await setHouseholdSetting(db, "seed.complete_through_level", TUTOR_LEVEL);
  for (const area of FIXED_AREAS) await openLevels(db, area, [3, 4]);
  // 7단계의 수업은 준비된 범위(6) 밖이다
  await openLevels(db, "talk", [3, 4, 5, 6, 7]);
  await db
    .delete(lessons)
    .where(and(eq(lessons.area, "talk"), eq(lessons.level, 1)));
  // 5단계 회화는 행은 있으나 옛 꼴 카드라 목록에 보이지 않는다
  await db
    .update(lessons)
    .set({ content: { card: { situation: "x" } } })
    .where(and(eq(lessons.area, "talk"), eq(lessons.level, 5)));
  const [row] = await db
    .select({ revision: lessons.revision })
    .from(lessons)
    .limit(1);
  await db.insert(lessons).values(
    [1, 2].map((lessonNo) => ({
      area: "reading" as const,
      level: TUTOR_LEVEL,
      unit: TUTOR_UNIT,
      kind: "tutor" as const,
      lessonNo,
      listTitle: `이야기 ${lessonNo}`,
      content: {},
      newWords: [],
      unitWords: [],
      generation: {},
      revision: row?.revision ?? 0,
      correction: 0,
    })),
  );
});
afterAll(async () => {
  await setup.testDb.drop();
});
beforeEach(async () => {
  await db.delete(profiles);
  await db.delete(parentAuth);
  await db.delete(parentAlerts);
  await setTutor("on");
});

const answers = (startLevels: Partial<Record<Area, number>>) => ({
  displayName: "모모",
  englishName: "Momo",
  avatar: AVATARS[0].id,
  topicBundle: TOPIC_BUNDLES[0].id,
  alphabetUnknown: false,
  startLevels,
});
const save = (startLevels: Partial<Record<Area, number>>) =>
  saveFirstRun(
    { ...answers(startLevels), pin: "246813", mic: { result: "not_checked" } },
    { db, now: () => SAVED_AT },
  );
async function enter(startLevels: Partial<Record<Area, number>>) {
  expect(await save(startLevels)).toEqual({ ok: true });
  const ctx = await readParentContext({ db, now: NOW });
  if (!ctx) throw new Error("문맥 없음");
  return ctx;
}
const levelOf = async (profileId: string, area: Area) =>
  (
    await db
      .select()
      .from(profileTracks)
      .where(
        and(
          eq(profileTracks.profileId, profileId),
          eq(profileTracks.area, area),
        ),
      )
  )[0]?.level;
async function listOf(area: Area) {
  const list = await readLessonList({ db, area, now: NOW, band: true });
  if (list.kind !== "list") throw new Error("목록이 아니다");
  return list.view;
}
const INVALID = { ok: false, reason: "invalid" };

describe("첫 실행", () => {
  it("AC-O3 읽기 6단계를 고를 수 있다: 고정 수업이 없어도 AI 읽기 수업이 있으면 열린 단계다", async () => {
    const view = await readFirstRunView({ db });
    expect(view.levels.reading.map((l) => l.level)).toEqual([1, 3, 4, 6]);
    await enter({ reading: TUTOR_LEVEL });
    const list = await listOf("reading");
    expect(list.tutor).toHaveLength(2);
    expect(list.empty).toBeUndefined();
  });

  it("AC-O3 lesson.tutor_mode 가 꺼져 있으면 AI 읽기 수업만 있는 단계는 닫힌 단계다", async () => {
    await setTutor("off");
    expect((await readOpenLevels({ db })).reading).toEqual([1, 3, 4]);
    expect(await save({ reading: TUTOR_LEVEL })).toEqual(INVALID);
  });

  it("AC-O3 영역마다 열린 단계만 보이고, 닫힌 단계를 보내면 거절한다", async () => {
    const { levels } = await readFirstRunView({ db });
    expect(levels.writing.map((l) => l.level)).toEqual([1, 3, 4]);
    // 옛 꼴 카드만 있는 5단계와 준비된 범위 밖의 7단계는 닫혀 있다
    expect(levels.talk.map((l) => l.level)).toEqual([3, 4, 6]);
    for (const closed of [
      { writing: 2 },
      { talk: 1 },
      { talk: 5 },
      { talk: 7 },
    ])
      expect(await save(closed)).toEqual(INVALID);
    expect(await db.$count(profiles)).toBe(0);
  });

  it("AC-O3 말하기를 따르는 회화는 아래의 열린 단계이고, 아래에 없으면 그 단계에 두고 준비 중이라고 알린다", async () => {
    const { profileId } = await enter({ speaking: 1 });
    expect(await levelOf(profileId, "talk")).toBe(1);
    expect((await listOf("talk")).empty).toBe(true);
  });
});

describe("부모의 단계 바꾸기", () => {
  const change = (ctx: ParentContext, area: Area, level: number) =>
    changeLevel(ctx, { area, level });

  it("AC-O3 영역마다 닫힌 단계를 가려 넘기고, 닫힌 단계로는 바꾸지 않는다", async () => {
    const ctx = await enter({ reading: 1, talk: 3 });
    const { levels } = await readLevelChoices(ctx);
    const closed = (area: Area) =>
      levels[area].filter((l) => !l.open).map((l) => l.level);
    expect(levels.talk.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(closed("talk")).toEqual([1, 2, 5]);
    expect(closed("reading")).toEqual([2, 5]);
    for (const level of [1, 2, 5, 7])
      expect(await change(ctx, "talk", level)).toEqual(INVALID);
    expect(await levelOf(ctx.profileId, "talk")).toBe(3);
    expect(await change(ctx, "reading", TUTOR_LEVEL)).toMatchObject({
      ok: true,
      level: TUTOR_LEVEL,
    });
  });

  it("AC-O3 준비 범위 알림은 그 영역의 가장 높은 열린 단계를 적는다", async () => {
    const ctx = await enter({ writing: 1, talk: 3 });
    await change(ctx, "writing", 4);
    await change(ctx, "talk", 4);
    const alerts = await db
      .select()
      .from(parentAlerts)
      .where(eq(parentAlerts.kind, "seed_range_end_near"));
    expect(alerts.map((a) => a.value)).toEqual([{ level: 4, through: 4 }]);
  });

  it("AC-O3 아이가 둘이어도 같다: 더하는 아이도 열린 단계만 고르고, 한 아이의 단계만 바뀐다", async () => {
    const ctx = await enter({ reading: 1, talk: 3 });
    const second = randomUUID();
    const add = (startLevels: Partial<Record<Area, number>>) =>
      addChild(
        second,
        {
          ...answers(startLevels),
          displayName: "모리",
          avatar: AVATARS[1].id,
        },
        { db, now: () => SAVED_AT },
      );
    expect(await add({ talk: 1 })).toEqual(INVALID);
    expect(await add({ reading: 2 })).toEqual(INVALID);
    expect(await add({ reading: TUTOR_LEVEL, talk: 6 })).toEqual({ ok: true });
    const own = { ...ctx, profileId: second };
    expect((await readLevelChoices(own)).levels).toEqual(
      (await readLevelChoices(ctx)).levels,
    );
    expect(await change(own, "talk", 5)).toEqual(INVALID);
    expect(await change(own, "talk", 4)).toMatchObject({ ok: true });
    expect(await levelOf(second, "talk")).toBe(4);
    expect(await levelOf(ctx.profileId, "talk")).toBe(3);
  });
});

describe("수업 목록과 부모의 수업 수", () => {
  it("AC-O4 다음 단원에 수업이 없으면 준비 중이고, 다음 단원에 수업이 있는 1단계는 전과 같다", async () => {
    await enter({ reading: 1, writing: 4 });
    const writing = await listOf("writing");
    expect(writing.current?.front).toHaveLength(1);
    expect(writing.empty).toBeUndefined();
    expect(writing.lockedNext).toEqual({
      unit: 2,
      line: { kind: "preparing" },
    });
    const reading = await listOf("reading");
    expect(reading.empty).toBeUndefined();
    expect(reading.lockedNext?.line).toMatchObject({ kind: "lessons" });
  });

  it("그 단원에 있는 수업이 최소 수업 수보다 적으면 지금 있는 수업 수가 함께 온다", async () => {
    const ctx = await enter({ writing: 4 });
    const cell = (await readProgressCells(ctx)).find(
      (c) => c.area === "writing",
    );
    expect(cell?.at?.lessons).toMatchObject({ done: 0, available: 1 });
    expect(cell?.at?.lessons.min).toBeGreaterThan(1);
  });

  it("AI 읽기 수업만 있는 단계의 조건은 학습일뿐이고, 스위치를 끄거나 고정 수업이 있으면 수업 줄이 있다", async () => {
    // 부모 화면은 요청마다 문맥을 새로 읽는다
    const conditions = async (area: Area) => {
      const ctx = await readParentContext({ db, now: NOW });
      if (!ctx) throw new Error("문맥 없음");
      const at = (await readLevels(ctx)).find((a) => a.area === area)?.at;
      return at?.conditions.map((c) => c.id);
    };
    await enter({ reading: TUTOR_LEVEL, writing: 4 });
    expect(await conditions("reading")).toEqual(["days"]);
    expect(await conditions("writing")).toEqual(["lessons", "days"]);
    await setTutor("off");
    expect(await conditions("reading")).toEqual(["lessons", "days"]);
    await setTutor("on");
    // 고정 수업이 다른 단원에만 있어도 그 단계에 고정 수업이 있는 것이다
    const close = await openLevels(db, "reading", [TUTOR_LEVEL]);
    await db
      .update(lessons)
      .set({ unit: 2 })
      .where(
        and(
          eq(lessons.area, "reading"),
          eq(lessons.level, TUTOR_LEVEL),
          eq(lessons.kind, "assigned"),
        ),
      );
    try {
      expect(await conditions("reading")).toEqual(["lessons", "days"]);
    } finally {
      await close();
    }
  });
});

describe("오늘 완료", () => {
  const done = async () =>
    (await readHome({ db, now: NOW }))?.cards.find((c) => c.area === "reading")
      ?.today;
  async function finish(
    { profileId }: ParentContext,
    level: number,
    lessonNo: number,
    kind: "regular" | "retry" | "tutor",
    learningDay: string,
  ) {
    const [lesson] = await db
      .select()
      .from(lessons)
      .where(
        and(
          eq(lessons.area, "reading"),
          eq(lessons.level, level),
          eq(lessons.lessonNo, lessonNo),
          eq(lessons.kind, kind === "tutor" ? "tutor" : "assigned"),
        ),
      );
    if (!lesson) throw new Error("수업 없음");
    const at = new Date(`${learningDay}T18:00:00+09:00`);
    await db.insert(sessions).values({
      profileId,
      area: "reading",
      level,
      unit: lesson.unit,
      lessonId: lesson.id,
      kind,
      status: "completed",
      startedAt: at,
      completedAt: at,
      learningDay,
    });
  }

  it("AI 읽기 수업을 다시 끝낸 날: 하지 않은 수업이 남아 있으면 켜지지 않고, 모두 끝냈으면 켜진다", async () => {
    const ctx = await enter({ reading: TUTOR_LEVEL });
    await finish(ctx, TUTOR_LEVEL, 1, "tutor", YESTERDAY);
    await finish(ctx, TUTOR_LEVEL, 1, "tutor", TODAY);
    expect(await done()).toEqual({ done: false, newLessonDone: false });
    await finish(ctx, TUTOR_LEVEL, 2, "tutor", YESTERDAY);
    const stars = (await readHome({ db, now: NOW }))?.starTotal;
    expect(await done()).toEqual({ done: true, newLessonDone: false });
    // 다시 끝낸 것에는 별이 없다
    await finish(ctx, TUTOR_LEVEL, 2, "tutor", TODAY);
    expect((await readHome({ db, now: NOW }))?.starTotal).toBe(stars);
  });

  it("고정 수업을 모두 끝낸 뒤에 다시 하기를 한 날에도 켜지고, 아무것도 하지 않은 날에는 켜지지 않는다", async () => {
    const ctx = await enter({ reading: 4 });
    await finish(ctx, 4, 1, "regular", YESTERDAY);
    expect(await done()).toMatchObject({ done: false });
    await finish(ctx, 4, 1, "retry", TODAY);
    expect(await done()).toEqual({ done: true, newLessonDone: false });
    expect(await db.$count(unitProgress)).toBe(1);
  });
});

it("설정이 아직 없는 DB 에서는 AI 읽기 수업을 세지 않는다", async () => {
  await db.delete(settings).where(eq(settings.key, "lesson.tutor_mode"));
  expect((await readOpenLevels({ db })).reading).toEqual([1, 3, 4]);
});
