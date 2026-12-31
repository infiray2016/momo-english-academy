// 하루 상한이 없음(AC-O11, 13절 C343): 하루 호출 수 · 비용이 없앤 상한을 넘긴 기록이 있어도, 그 상한으로 쉬는 중이라고 적힌 지난 행이 있어도
// 호출과 수업 시작이 그대로 된다. 아래 묶음은 'AI 쉬는 중'(연결 장애)일 때 시작을 막는 수업과 쓰기 확인 도중을 본다(C80).
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq, isNull, max } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AI_STATUS_CLEAR, type AiRestReason } from "@/core/ai/down";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { learningDayOf } from "@/core/learning-day";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import { LEVEL_MAX } from "@/core/seed/structure";
import { aiNeededLesson } from "@/core/session/attempt";
import { lessons } from "@/db/schema/content";
import { attempts, profiles, sessions } from "@/db/schema/learning";
import {
  aiCalls,
  aiStatus,
  parentAlerts,
  parentAuth,
  settings,
} from "@/db/schema/operations";
import { SEED_REVISION_TABLES } from "@/db/schema/seed-revision";
import { type AiDeps, checkWriting } from "@/server/ai";
import { createAnthropicClient } from "@/server/ai/client";
import { AI_STATUS_ROW_ID } from "@/server/ai/status";
import type { AiCallFacts, AiCallRow } from "@/server/ai/store";
import type { Db } from "@/server/db";
import { saveFirstRun } from "@/server/profile";
import { loadSeed } from "@/server/seed/load";
import { loadSessionView, startLessonSession } from "@/server/session";
import { checkGuided } from "@/server/writing";
import {
  createFakeAnthropic,
  type FakeReply,
} from "../fixtures/ai/fake-anthropic";
import { seedModelPrices } from "../fixtures/ai/model-prices";
import {
  SAMPLE_FORBIDDEN,
  WRITING_CHECK_SAMPLE,
} from "../fixtures/ai/sample-inputs";
import {
  defaultSettings,
  referenceSet,
  speakingLesson,
  writingLesson,
} from "../fixtures/seed/builders";
import {
  DEV_SEED_AREAS,
  DEV_SEED_THROUGH,
  devSeedTree,
} from "../fixtures/seed/dev-tree";
import { filesOf } from "../fixtures/seed/loadable";
import { TEST_SETTINGS } from "../fixtures/settings";
import { createTestDatabase, seedSettings, type TestDatabase } from "./test-db";

const SAMPLES_DIR = join(process.cwd(), "tests/fixtures/ai/samples");
/** 하루의 밀리초(단위 값). */
const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** 없앤 하루 상한의 값(호출 수 · 달러). 이만큼을 넘겨도 막히지 않는 것을 본다. */
const OLD_CAP_CALLS = 1000;
const OLD_CAP_USD = 15;
const TZ = TEST_SETTINGS["app.timezone"].value;
const DAY_START = TEST_SETTINGS["app.day_start_hour"].value;
const MODEL = TEST_SETTINGS["ai.model.writing_check"].value;

function okReply(): FakeReply {
  const { response } = JSON.parse(
    readFileSync(join(SAMPLES_DIR, "writing_check.ok.json"), "utf8"),
  );
  return { kind: "message", body: response.body };
}

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase();
  await seedSettings(
    testDb.db,
    Object.entries(TEST_SETTINGS).map(([key, { scope, value }]) => ({
      key,
      scope,
      value,
    })),
  );
  await seedModelPrices(testDb.db);
});

afterAll(async () => {
  await testDb?.drop();
});

afterEach(async () => {
  await testDb.db.delete(aiCalls);
  await testDb.db.delete(aiStatus);
  await testDb.db.delete(parentAlerts);
});

async function insertProfile(): Promise<string> {
  const [row] = await testDb.db
    .insert(profiles)
    .values({
      familyId: HOME_FAMILY_ID,
      displayName: "시험",
      englishName: "Tester",
      avatar: "fox",
      topicBundle: "animals",
      alphabetStart: false,
    })
    .returning({ id: profiles.id });
  if (!row) throw new Error("프로필을 넣지 못했다");
  return row.id;
}

/** 까닭이 그것인 '쉬는 중' 행. 풀리는 시각 · 다음 확인 시각은 하루 뒤라 아직 오지 않았다. */
function restRow(reason: AiRestReason, at: Date) {
  const later = new Date(at.getTime() + MS_PER_DAY);
  return {
    ...AI_STATUS_CLEAR,
    id: AI_STATUS_ROW_ID,
    resting: true,
    reason,
    startedAt: at,
    resumesAt: reason === "daily_cap" ? later : null,
    nextCheckAt: later,
  };
}

/** 그 학습일 기록이 없앤 상한 둘(한 아이의 호출 수 · 집의 비용)을 넘게 한다. */
async function overOldCaps(db: Db, profileId: string, at: Date) {
  const learningDay = learningDayOf(at, TZ, DAY_START);
  const row = pastRow({ profileId, calledAt: at, learningDay });
  await db
    .insert(aiCalls)
    .values([
      ...Array.from({ length: OLD_CAP_CALLS }, () => row),
      { ...row, costUsd: (OLD_CAP_USD + 1).toFixed(6) },
    ]);
}

function harness(clock: () => Date = () => new Date()) {
  const fake = createFakeAnthropic([{ reply: okReply() }]);
  const client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: fake.fetch,
  });
  const deps: AiDeps = {
    db: testDb.db,
    clock,
    client: () => client,
    lists: () => ({ forbidden: SAMPLE_FORBIDDEN }),
  };
  return { fake, deps };
}

const today = () => learningDayOf(new Date(), TZ, DAY_START);

function pastRow({
  profileId,
  ...overrides
}: Partial<AiCallFacts> & { profileId: string }): AiCallRow {
  return {
    profileId,
    sessionId: null,
    calledAt: new Date(),
    learningDay: today(),
    purpose: "writing_check",
    requestedModel: MODEL,
    answeredModel: MODEL,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    costUsd: "0.000000",
    priceMissing: false,
    latencyMs: null,
    status: "success",
    errorCode: null,
    ...overrides,
  };
}

const ctxOf = (profileId: string) => ({ profileId, sessionId: null, level: 4 });

async function rowsOf(profileId: string) {
  const all = await testDb.db.select().from(aiCalls);
  return all.filter((r) => r.profileId === profileId);
}

describe("AC-O11 하루 상한이 없음", () => {
  const check = (profileId: string, deps: AiDeps) =>
    checkWriting(WRITING_CHECK_SAMPLE, ctxOf(profileId), deps);

  it("AC-O11 그 학습일의 호출 1,000번 · 비용 15달러를 넘긴 기록이 있어도 실시간 호출이 나가고 쉬는 중이 되지 않는다", async () => {
    const profileId = await insertProfile();
    await overOldCaps(testDb.db, profileId, new Date());
    const before = (await rowsOf(profileId)).length;
    const { fake, deps } = harness();
    expect((await check(profileId, deps)).ok).toBe(true);
    expect(fake.requests).toHaveLength(1);
    const rows = await rowsOf(profileId);
    expect(rows).toHaveLength(before + 1);
    expect(rows.some((r) => r.status === "safety_cap")).toBe(false);
    expect(await testDb.db.select().from(aiStatus)).toHaveLength(0);
  });

  it("AC-O11 하루 상한(daily_cap)으로 쉬는 중이라고 적힌 지난 행이 있어도 호출이 나가고, 그 행과 알림이 풀린다", async () => {
    const profileId = await insertProfile();
    const now = new Date();
    await testDb.db.insert(aiStatus).values(restRow("daily_cap", now));
    await testDb.db.insert(parentAlerts).values({
      familyId: HOME_FAMILY_ID,
      kind: "ai_rest",
      profileId: null,
      thresholdKey: "daily_cap",
      learningDay: today(),
      createdAt: now,
      value: { reason: "daily_cap", until: null, clearedAt: null },
    });
    const { fake, deps } = harness();
    expect((await check(profileId, deps)).ok).toBe(true);
    expect(fake.requests).toHaveLength(1);
    expect(await testDb.db.select().from(aiStatus)).toEqual([
      { id: AI_STATUS_ROW_ID, ...AI_STATUS_CLEAR },
    ]);
    const [alert] = await testDb.db.select().from(parentAlerts);
    expect(alert?.acknowledgedAt).not.toBeNull();
    expect(alert?.value).toMatchObject({
      reason: "daily_cap",
      clearedAt: expect.any(String),
    });
  });

  it("AC-O11 연결 장애로 쉬는 중이면 전과 같이 부르지 않고 safety_cap 을 돌려주며 행을 남기지 않는다", async () => {
    const profileId = await insertProfile();
    await testDb.db.insert(aiStatus).values(restRow("connection", new Date()));
    const { fake, deps } = harness();
    expect(await check(profileId, deps)).toEqual({
      ok: false,
      reason: "safety_cap",
      refusals: 0,
    });
    expect(fake.requests).toHaveLength(0);
    expect(await rowsOf(profileId)).toHaveLength(0);
  });
});

// ── 수업 시작 · 쓰기 확인 도중(13절 C80 · C343) ──
// 시험용 시드(작은 틀, 규격 12단계 전부)를 넣은 따로 된 시험 DB 에서 본다(위 묶음은 설정만 든 DB).
describe("'AI 쉬는 중'의 수업 시작", () => {
  const LOADED_AT = new Date("2026-10-17T10:00:00+09:00");
  const SAVED_AT = new Date("2026-10-17T11:00:00+09:00");
  const NOW = new Date("2026-10-17T20:00:00+09:00");
  const THROUGH_KEY = "seed.complete_through_level";
  const ref = referenceSet(defaultSettings());
  const boxed = writingLesson(ref, 4);
  if (boxed.lesson.content.shape !== "guided") throw new Error("견본 꼴");
  const samples = {
    /** 단어 상자(앱이 판정 — 13절 C273). */
    writing4: boxed,
    /** 자판(AI 가 판정): 4단계 견본의 틀에서 단어 상자 · 칸별 맞는 말을 뺀 것. */
    writing5: {
      ...boxed,
      level: 5,
      lesson: {
        ...boxed.lesson,
        content: {
          ...boxed.lesson.content,
          sentences: boxed.lesson.content.sentences.map(({ frame, model }) => ({
            frame,
            model,
          })),
        },
      },
    },
    writing6: writingLesson(ref, 6),
    speaking10: speakingLesson(ref, 10),
  };
  let seeded: TestDatabase;
  let db: Db;
  const sessionDeps = () => ({ db, now: () => NOW, homophones: () => [] });

  beforeAll(async () => {
    seeded = await createTestDatabase();
    db = seeded.db;
    const report = await loadSeed(db, {
      files: filesOf(devSeedTree()),
      completeThrough: DEV_SEED_THROUGH,
      areas: [...DEV_SEED_AREAS],
      now: LOADED_AT,
    });
    if (report.outcome !== "loaded") throw new Error("시험 시드 적재 실패");
    await db
      .update(settings)
      .set({ value: LEVEL_MAX })
      .where(and(eq(settings.key, THROUGH_KEY), isNull(settings.profileId)));
    let revision = 0;
    for (const table of SEED_REVISION_TABLES) {
      const [row] = await db.select({ r: max(table.revision) }).from(table);
      revision = Math.max(revision, Number(row?.r ?? 0));
    }
    for (const sample of Object.values(samples)) {
      await db.insert(lessons).values({
        area: sample.area,
        level: sample.level,
        unit: sample.unit,
        kind: "assigned",
        lessonNo: 1,
        topicVariant: 1,
        listTitle: sample.lesson.title,
        content: {
          ...sample.lesson,
          kind: "assigned",
          lessonNo: 1,
          variant: 1,
          revision,
          correction: 0,
        },
        newWords: [...sample.lesson.newWords],
        unitWords: [...sample.lesson.unitWords],
        generation: sample.lesson.generation,
        revision,
        correction: 0,
      });
    }
  });
  afterAll(async () => {
    await seeded?.drop();
  });

  /** 집을 비우고 그 시작 단계로 새로 넣는다. 프로필 id 를 돌려준다. */
  async function household(
    startLevels: Partial<Record<"reading" | "writing" | "speaking", number>>,
  ): Promise<string> {
    await db.delete(profiles);
    await db.delete(parentAuth);
    await db.delete(parentAlerts);
    await db.delete(aiCalls);
    await db.delete(aiStatus);
    const saved = await saveFirstRun(
      {
        pin: "246813",
        displayName: "모모",
        englishName: "Momo",
        avatar: AVATARS[0].id,
        topicBundle: TOPIC_BUNDLES[0].id,
        alphabetUnknown: false,
        startLevels,
        mic: { result: "not_checked" },
      },
      { db, now: () => SAVED_AT },
    );
    if (!saved.ok) throw new Error("첫 실행 저장 실패");
    const [profile] = await db.select({ id: profiles.id }).from(profiles);
    if (!profile) throw new Error("프로필 없음");
    return profile.id;
  }

  /** 'AI 쉬는 중'(연결 장애)으로 둔다. */
  const restNow = () => db.insert(aiStatus).values(restRow("connection", NOW));

  async function lessonId(
    area: "reading" | "writing" | "speaking",
    level: number,
  ): Promise<string> {
    const [row] = await db
      .select({ id: lessons.id })
      .from(lessons)
      .where(
        and(
          eq(lessons.area, area),
          eq(lessons.level, level),
          eq(lessons.unit, 1),
          eq(lessons.kind, "assigned"),
          eq(lessons.lessonNo, 1),
          eq(lessons.topicVariant, 1),
        ),
      );
    if (!row) throw new Error(`${area} ${level}단계 수업 없음`);
    return row.id;
  }

  const start = async (id: string) =>
    startLessonSession({ lessonId: id, confirmAbort: false }, sessionDeps());

  it("AI 쉬는 중: 쓰기 5단계 이상 첫 세션 · 말하기 9단계 이상은 시작되지 않고 둘째 세션 · 읽기 · 쓰기 1~4 는 시작된다", async () => {
    // AI 가 필요한 수업(쓰기 5 · 6 첫 세션 · 말하기 10)은 막히고, 풀리면 같은 수업이 열린다(막힌 까닭이 쉬는 중임)
    for (const [area, level] of [
      ["writing", samples.writing5.level],
      ["writing", samples.writing6.level],
      ["speaking", samples.speaking10.level],
    ] as const) {
      const profileId = await household({ [area]: level });
      await restNow();
      const id = await lessonId(area, level);
      expect(await start(id), `${area} ${level}`).toEqual({
        ok: false,
        reason: "ai_resting",
      });
      expect(await db.select().from(sessions)).toHaveLength(0);
      // 없앤 하루 상한을 넘긴 기록과 그 상한으로 적힌 지난 행이 있어도 열린다(AC-O11)
      await db.delete(aiStatus);
      await overOldCaps(db, profileId, NOW);
      await db.insert(aiStatus).values(restRow("daily_cap", NOW));
      expect((await start(id)).ok, `${area} ${level} 풀린 뒤`).toBe(true);
    }
    // AI 없이 되는 수업(읽기 · 쓰기 1~3)은 쉬는 중에도 열린다
    await household({ reading: 1, writing: 1 });
    await restNow();
    expect((await start(await lessonId("reading", 1))).ok).toBe(true);
    expect((await start(await lessonId("writing", 1))).ok).toBe(true);
    // 단어 상자로 쓰는 4단계는 앱이 판정해 쉬는 중에도 열린다(13절 C273)
    await household({ writing: samples.writing4.level });
    await restNow();
    expect(
      (await start(await lessonId("writing", samples.writing4.level))).ok,
    ).toBe(true);
    // 둘째 세션(고쳐 쓰기)은 AI 를 부르지 않아 쉬는 중에도 열린다(C80 — 코드 검토 review-p11-7-code M-1): 첨삭이 온 첫 세션을 두고 쉬는
    // 중으로 만든 뒤 같은 수업을 고르면 둘째 세션
    expect(
      aiNeededLesson({
        area: "writing",
        content: samples.writing6.lesson.content,
        part: "rewrite",
      }),
    ).toBe(false);
    const writer = await household({ writing: samples.writing6.level });
    const writing6 = await lessonId("writing", samples.writing6.level);
    const [first] = await db
      .insert(sessions)
      .values({
        profileId: writer,
        area: "writing",
        level: samples.writing6.level,
        unit: samples.writing6.unit,
        lessonId: writing6,
        kind: "regular",
        status: "completed",
        startedAt: SAVED_AT,
        completedAt: SAVED_AT,
        learningDay: learningDayOf(SAVED_AT, TZ, DAY_START),
        writingPart: "draft",
      })
      .returning({ id: sessions.id });
    if (!first) throw new Error("첫 세션을 넣지 못했다");
    await db.insert(attempts).values({
      sessionId: first.id,
      clientAttemptId: randomUUID(),
      activityNo: 4,
      input: { v: 1, kind: "draft", step: "final", text: "I have a dog." },
      attemptedAt: SAVED_AT,
      aiFeedback: {
        state: "ready",
        value: {
          praise: "잘 썼어요.",
          corrections: [],
          modelAnswer: "I have a small dog.",
          rubric: { task: 3, grammar: 3, vocabulary: 3 },
        },
      },
      status: "done",
    });
    await restNow();
    const second = await start(writing6);
    if (!second.ok)
      throw new Error(`둘째 세션이 열려야 한다: ${second.reason}`);
    const [row] = await db
      .select({ writingPart: sessions.writingPart })
      .from(sessions)
      .where(eq(sessions.id, second.sessionId));
    expect(row?.writingPart).toBe("rewrite");
  });

  it("AI 쉬는 중: 쓰기 확인 도중 쉬게 되면 시도를 남기지 않고 '쉬는 중'이며 세션은 진행으로 남고 다시 열면 화면 자료가 안내를 고른다", async () => {
    await household({ writing: samples.writing5.level });
    const started = await start(
      await lessonId("writing", samples.writing5.level),
    );
    if (!started.ok) throw new Error("세션이 열려야 한다");
    const view = await loadSessionView(
      { sessionId: started.sessionId },
      sessionDeps(),
    );
    if (view?.area !== "writing") throw new Error("화면 자료 없음");
    expect(view.aiResting).toBe(false);
    await restNow();
    const { fake, deps } = harness(() => NOW);
    const content = samples.writing5.lesson.content;
    if (content.shape !== "guided") throw new Error("견본 꼴");
    const out = await checkGuided(
      {
        sessionId: started.sessionId,
        clientAttemptId: randomUUID(),
        activityNo:
          view.activities.findIndex((a) => a.kind === "writing-guided") + 1,
        sentences: content.sentences.map((s) => s.model),
      },
      { ...deps, db, now: () => NOW },
    );
    expect(out).toEqual({ ok: false, reason: "ai_resting" });
    expect(fake.requests).toHaveLength(0);
    expect(
      await db
        .select()
        .from(attempts)
        .where(eq(attempts.sessionId, started.sessionId)),
    ).toHaveLength(0);
    const [row] = await db
      .select({ status: sessions.status })
      .from(sessions)
      .where(eq(sessions.id, started.sessionId));
    expect(row?.status).toBe("in_progress");
    const reopened = await loadSessionView(
      { sessionId: started.sessionId },
      sessionDeps(),
    );
    expect(reopened?.aiResting).toBe(true);
  });
});
