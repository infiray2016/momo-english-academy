// 쓰기 4~5 확인 서버(3.3 · 6.2 쓰기 확인 · 3.7 쓰기 4~5 행 · 8절 'AI 호출 하나의 실패', plan-p11b 파일별 값 1 · 3 · 증명 표 쓰기 4~5 행).
// 시험 DB 에 시험용 시드(작은 틀, 규격은 12단계 전부)를 넣고, 견본 빌더의 문장 틀 수업을 쓰기 4단계(단어 상자 — 앱이 판정, 13절 C273) · 5단계
// (자판 — AI 가 판정) lessons 행으로 더한 뒤 그 단계에서 시작한 집으로 본다. AI 는 P9a 가짜 Anthropic(fetch 자리)이고 응답은 이 수업의 문장 수로 시험 안에서 만든다.
// 설계 숫자는 시험용 설정(TEST_SETTINGS)에서 읽는다.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq, isNull, max } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { SAFE_LINE_KO } from "@/core/ai/calls/common";
import { WRITING_SPARE_TASK } from "@/core/ai/calls/writing";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import { WritingLessonSchema } from "@/core/seed/schema/lesson";
import {
  LEVEL_MAX,
  PLACEHOLDER_NAME,
  UNITS_PER_LEVEL,
} from "@/core/seed/structure";
import { INPUT_VERSION } from "@/core/session/attempt";
import { FIX_LEFT_LINE_KO } from "@/core/writing/boxed";
import { lessons, unitSpecs } from "@/db/schema/content";
import { attempts, profiles, sessions } from "@/db/schema/learning";
import {
  aiCalls,
  aiStatus,
  parentAlerts,
  parentAuth,
  settings,
} from "@/db/schema/operations";
import { SEED_REVISION_TABLES } from "@/db/schema/seed-revision";
import { createAnthropicClient } from "@/server/ai/client";
import type { Db } from "@/server/db";
import { saveFirstRun } from "@/server/profile";
import { loadSeed } from "@/server/seed/load";
import {
  finishLessonSession,
  loadSessionView,
  saveSessionAttempts,
  startLessonSession,
} from "@/server/session";
import { levelContextOf } from "@/server/session/ai-context";
import { checkGuided, type WritingDeps } from "@/server/writing";
import {
  createFakeAnthropic,
  type FakeAnthropic,
  type FakeReply,
  messageBody,
} from "../fixtures/ai/fake-anthropic";
import { SAMPLE_FORBIDDEN } from "../fixtures/ai/sample-inputs";
import {
  defaultSettings,
  referenceSet,
  teachSeedLessons,
  writingLesson,
} from "../fixtures/seed/builders";
import {
  DEV_SEED_AREAS,
  DEV_SEED_THROUGH,
  devSeedTree,
} from "../fixtures/seed/dev-tree";
import { filesOf } from "../fixtures/seed/loadable";
import { TEST_SETTINGS } from "../fixtures/settings";
import { clientRacingWith, OTHER_HOUSE_MARK } from "./same-answer";
import { restAi } from "./talk-fixture";
import { createTestDatabase, type TestDatabase } from "./test-db";

const LOADED_AT = new Date("2026-10-17T10:00:00+09:00");
const SAVED_AT = new Date("2026-10-17T11:00:00+09:00");
const NOW = new Date("2026-10-17T20:00:00+09:00");
const THROUGH_KEY = "seed.complete_through_level";
const MODEL = TEST_SETTINGS["ai.model.writing_check"].value;
/** 시험 칭찬 · 이유(금지어에 걸리지 않는 해요체). */
const PRAISE = "문장 틀에 알맞은 낱말을 골라 넣었어요.";
const REASON = "이 자리에는 다른 낱말이 알맞아요.";
/** 이 시험 집의 영어 이름(첫 실행 저장 값 — 견본 문장 틀의 등장인물 이름과 같다). */
const ENGLISH_NAME = "Momo";

/** 4단계 견본(단어 상자 — 앱이 판정). */
const boxedSample = writingLesson(referenceSet(defaultSettings()), 4);
if (boxedSample.lesson.content.shape !== "guided") throw new Error("견본 꼴");
/** 시험이 틀릴 말을 고르는 데 쓰는 4단계 틀(단어 상자가 있다). */
const guided = boxedSample.lesson.content;
/** 5단계 견본(자판 — AI 가 판정): 4단계 견본의 틀에서 단어 상자 · 칸별 맞는 말을 뺀 것. */
const sample = {
  ...boxedSample,
  level: 5,
  lesson: {
    ...boxedSample.lesson,
    content: {
      ...guided,
      sentences: guided.sentences.map(({ frame, model }) => ({ frame, model })),
    },
  },
};
const models = guided.sentences.map((s) => s.model);

let testDb: TestDatabase;
let db: Db;
const sessionDeps = () => ({ db, now: () => NOW, homophones: () => [] });

async function latestRevision(): Promise<number> {
  let latest = 0;
  for (const table of SEED_REVISION_TABLES) {
    const [row] = await db.select({ r: max(table.revision) }).from(table);
    latest = Math.max(latest, Number(row?.r ?? 0));
  }
  return latest;
}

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
  // 시험용 시드는 1단계 수업뿐 — 쓰기 4단계에서 시작할 수 있게 범위 끝을 마지막 단계로, 견본 수업을 더한다
  await db
    .update(settings)
    .set({ value: LEVEL_MAX })
    .where(and(eq(settings.key, THROUGH_KEY), isNull(settings.profileId)));
  const revision = await latestRevision();
  for (const { area, level, unit, lesson } of [boxedSample, sample])
    await db.insert(lessons).values({
      area,
      level,
      unit,
      kind: "assigned",
      lessonNo: 1,
      topicVariant: 1,
      listTitle: lesson.title,
      content: {
        ...lesson,
        kind: "assigned",
        lessonNo: 1,
        variant: 1,
        revision,
        correction: 0,
      },
      newWords: [...lesson.newWords],
      unitWords: [...lesson.unitWords],
      generation: lesson.generation,
      revision,
      correction: 0,
    });
});
afterAll(async () => {
  await testDb.drop();
});
/** 집을 비우고 쓰기 그 단계(없으면 5단계)에서 시작한 집을 새로 넣는다. */
async function freshHousehold(level: number = sample.level) {
  await db.delete(profiles);
  await db.delete(parentAuth);
  await db.delete(parentAlerts);
  const saved = await saveFirstRun(
    {
      pin: "246813",
      displayName: "모모",
      englishName: ENGLISH_NAME,
      avatar: AVATARS[0].id,
      topicBundle: TOPIC_BUNDLES[0].id,
      alphabetUnknown: false,
      startLevels: { writing: level },
      mic: { result: "not_checked" },
    },
    { db, now: () => SAVED_AT },
  );
  if (!saved.ok) throw new Error("첫 실행 저장 실패");
}
beforeEach(() => freshHousehold());
afterEach(async () => {
  await db.delete(aiCalls);
  await db.delete(aiStatus);
});

function checkReply(
  correct: readonly boolean[],
  fix?: {
    sentenceIndex: number;
    original: string;
    corrected: string;
    distractors: string[];
    reason?: string;
  },
  praise: string = PRAISE,
): FakeReply {
  return {
    kind: "message",
    body: messageBody({
      model: MODEL,
      json: {
        praise,
        sentences: correct.map((ok, index) => ({ index, correct: ok })),
        fixes: fix ? [{ reason: REASON, ...fix }] : [],
      },
    }),
  };
}

function harness(rules: { reply: FakeReply }[]): {
  fake: FakeAnthropic;
  deps: WritingDeps;
} {
  const fake = createFakeAnthropic(rules);
  const client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: fake.fetch,
  });
  return {
    fake,
    deps: {
      db,
      now: () => NOW,
      clock: () => NOW,
      client: () => client,
      lists: () => ({ forbidden: SAMPLE_FORBIDDEN }),
    },
  };
}

/** 쓰기 그 단계(없으면 5단계)의 견본 수업을 연다. 화면 자료(활동 차례)를 돌려준다. */
async function openGuided(level: number = sample.level) {
  const [row] = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.area, "writing"),
        eq(lessons.level, level),
        eq(lessons.lessonNo, 1),
      ),
    );
  if (!row) throw new Error("견본 수업 없음");
  const started = await startLessonSession(
    { lessonId: row.id, confirmAbort: false },
    sessionDeps(),
  );
  if (!started.ok) throw new Error(`세션이 열려야 한다: ${started.reason}`);
  const view = await loadSessionView(
    { sessionId: started.sessionId },
    sessionDeps(),
  );
  if (view?.area !== "writing") throw new Error("세션 화면 자료 없음");
  return view;
}

const final = (kind: string, content: Record<string, unknown> = {}) => ({
  v: 1,
  kind,
  step: "final",
  ...content,
});

/** 쓰기 문장 활동 앞뒤의 끝 시도(미리보기 · 과제 · 내 문장 듣기)를 대기열 길로 넣고 끝낸다. */
async function finishAround(sessionId: string, guidedNo: number) {
  const out = await saveSessionAttempts(
    [
      { no: 1, input: final("preview", { shownWords: [] }) },
      { no: guidedNo - 1, input: final("writing-task") },
      {
        no: guidedNo + 1,
        input: final("writing-own-repeat", { skipped: "chose_skip" }),
      },
    ].map(({ no, input }) => ({
      clientAttemptId: randomUUID(),
      sessionId,
      activityNo: no,
      input,
    })),
    sessionDeps(),
  );
  if (!out.ok || out.rejected.length > 0) throw new Error("시도 저장 실패");
  return finishLessonSession({ sessionId }, sessionDeps());
}

async function sessionScore(sessionId: string) {
  const [row] = await db
    .select({ status: sessions.status, score: sessions.score })
    .from(sessions)
    .where(eq(sessions.id, sessionId));
  return row;
}

describe("쓰기 4~5 확인", () => {
  it("쓰기 4~5: 세션 점수는 첫 제출에서 맞다고 본 문장 수 ÷ 문장 수이고 확인이 실패하면 점수가 빈다", async () => {
    // 확인 성공 — 셋 가운데 둘째 문장이 틀림, 고칠 곳 하나
    const view = await openGuided();
    const guidedNo =
      view.activities.findIndex((a) => a.kind === "writing-guided") + 1;
    expect(view.activities.map((a) => a.kind)).toEqual([
      "preview",
      "writing-task",
      "writing-guided",
      "writing-own-repeat",
    ]);
    // 5단계는 자판(단계 규격 amount.input)
    expect(view.guided).toEqual({ input: "slot", sentences: null });
    const wrong = guided.sentences[1]?.wordBox?.at(-1) ?? "";
    const right = guided.sentences[1]?.wordBox?.[0] ?? "";
    const sentences = models.map((m, i) =>
      i === 1 ? m.replace(right, wrong) : m,
    );
    const correct = sentences.map((_, i) => i !== 1);
    const { fake, deps } = harness([
      {
        reply: checkReply(correct, {
          sentenceIndex: 1,
          original: wrong,
          corrected: right,
          distractors: [wrong],
        }),
      },
    ]);
    const clientAttemptId = randomUUID();
    const out = await checkGuided(
      {
        sessionId: view.sessionId,
        clientAttemptId,
        activityNo: guidedNo,
        sentences,
      },
      deps,
    );
    expect(out).toMatchObject({
      ok: true,
      praise: PRAISE,
      fix: { sentenceIndex: 1, original: wrong, correct: right },
    });
    if (!out.ok || !out.fix) throw new Error("고칠 곳이 있어야 한다");
    expect([...out.fix.options].sort()).toEqual([right, wrong].sort());
    expect(fake.requests).toHaveLength(1);
    const [saved] = await db
      .select()
      .from(attempts)
      .where(eq(attempts.clientAttemptId, clientAttemptId));
    const expected = correct.filter(Boolean).length / correct.length;
    expect(saved).toMatchObject({
      activityNo: guidedNo,
      status: "done",
      score: expected,
      // 서버가 저장하는 끝 시도는 지금 시도 꼴 판(INPUT_VERSION — 가르치고 배우는 수업 plan 나 에서 2)
      input: {
        v: INPUT_VERSION,
        kind: "writing-guided",
        step: "final",
        sentences,
      },
      aiFeedback: { state: "ok" },
    });
    // 고친 뒤에도 점수는 첫 제출 그대로(고친 문장은 진행 시도로만)
    const fixed = await saveSessionAttempts(
      [
        {
          clientAttemptId: randomUUID(),
          sessionId: view.sessionId,
          activityNo: guidedNo,
          input: {
            v: 1,
            kind: "writing-guided-fix",
            step: "progress",
            fixed: models,
          },
        },
      ],
      sessionDeps(),
    );
    expect(fixed).toMatchObject({ ok: true, rejected: [] });
    const reopened = await loadSessionView(
      { sessionId: view.sessionId },
      sessionDeps(),
    );
    expect(reopened?.area === "writing" && reopened.guided).toEqual({
      input: "slot",
      sentences: models,
      correct,
    });
    expect(await finishAround(view.sessionId, guidedNo)).toEqual({
      ok: true,
      already: false,
    });
    expect(await sessionScore(view.sessionId)).toEqual({
      status: "completed",
      score: expected,
    });

    // 확인 실패(서버 오류 응답) — 시도는 남고 점수가 비며 세션 점수도 빈다
    await freshHousehold();
    const second = await openGuided();
    const failing = harness([
      {
        reply: {
          kind: "error",
          status: 500,
          body: { type: "error", error: { type: "api_error", message: "x" } },
        },
      },
    ]);
    const failedId = randomUUID();
    expect(
      await checkGuided(
        {
          sessionId: second.sessionId,
          clientAttemptId: failedId,
          activityNo: guidedNo,
          sentences: models,
        },
        failing.deps,
      ),
    ).toEqual({ ok: false, reason: "skipped" });
    const [failedRow] = await db
      .select()
      .from(attempts)
      .where(eq(attempts.clientAttemptId, failedId));
    expect(failedRow).toMatchObject({
      status: "done",
      score: null,
      aiFeedback: { state: "failed", reason: "server" },
    });
    expect(await finishAround(second.sessionId, guidedNo)).toEqual({
      ok: true,
      already: false,
    });
    expect(await sessionScore(second.sessionId)).toEqual({
      status: "completed",
      score: null,
    });
  });

  it("쓰기 4~5: teach 칸이 든 수업은 쓰기 확인도 세션과 같은 여섯 자리 활동 번호로 받는다", async () => {
    // 가르치고 배우는 수업 plan 정한 것 1 · 검토 M3: 세션 서버와 쓰기 서버가 같은 활동 차례를 쓴다. teach 는 3단계 정규 시드 것을 빌린다
    const teach = teachSeedLessons().writing.teach;
    if (!teach) throw new Error("teach 없음");
    const opened = await openGuided();
    const [row] = await db
      .select()
      .from(lessons)
      .where(and(eq(lessons.area, "writing"), eq(lessons.level, sample.level)));
    if (!row) throw new Error("견본 수업 없음");
    const { id: _id, ...base } = row;
    const [clone] = await db
      .insert(lessons)
      .values({
        ...base,
        lessonNo: base.lessonNo + 90,
        content: { ...(base.content as object), teach },
      })
      .returning({ id: lessons.id });
    if (!clone) throw new Error("수업 행 없음");
    await db
      .update(sessions)
      .set({ lessonId: clone.id })
      .where(eq(sessions.id, opened.sessionId));
    const view = await loadSessionView(
      { sessionId: opened.sessionId },
      sessionDeps(),
    );
    if (view?.area !== "writing") throw new Error("세션 화면 자료 없음");
    expect(view.activities[0]).toEqual({ kind: "today" });
    const guidedNo =
      view.activities.findIndex((a) => a.kind === "writing-guided") + 1;
    const oldNo =
      opened.activities.findIndex((a) => a.kind === "writing-guided") + 1;
    expect(guidedNo).toBeGreaterThan(oldNo);
    const { deps } = harness([{ reply: checkReply(models.map(() => true)) }]);
    // 옛 차례 번호는 그 활동이 아니다
    expect(
      await checkGuided(
        {
          sessionId: view.sessionId,
          clientAttemptId: randomUUID(),
          activityNo: oldNo,
          sentences: models,
        },
        deps,
      ),
    ).toEqual({ ok: false, reason: "not_found" });
    const out = await checkGuided(
      {
        sessionId: view.sessionId,
        clientAttemptId: randomUUID(),
        activityNo: guidedNo,
        sentences: models,
      },
      deps,
    );
    expect(out.ok).toBe(true);
  });

  /** 쓰기 4단계 정규 시드 첫 수업(여섯 자리)으로 세션을 연다. lessonNo 는 시험마다 다르게. */
  async function openSixPart(lessonNo: number) {
    const seed = WritingLessonSchema.parse(
      JSON.parse(
        readFileSync(
          join(process.cwd(), "seed", "lessons", "writing", "4", "1.json"),
          "utf8",
        ),
      ).lessons[0],
    );
    if (seed.content.shape !== "guided" || !seed.teach)
      throw new Error("4단계 수업 꼴");
    const { sentences } = seed.content;
    await freshHousehold(boxedSample.level);
    const opened = await openGuided(boxedSample.level);
    const [row] = await db
      .select()
      .from(lessons)
      .where(
        and(
          eq(lessons.area, "writing"),
          eq(lessons.level, boxedSample.level),
          eq(lessons.lessonNo, 1),
        ),
      );
    if (!row) throw new Error("견본 수업 없음");
    const { id: _id, ...base } = row;
    const [clone] = await db
      .insert(lessons)
      .values({
        ...base,
        lessonNo,
        content: {
          ...(base.content as object),
          teach: seed.teach,
          content: seed.content,
        },
      })
      .returning({ id: lessons.id });
    if (!clone) throw new Error("수업 행 없음");
    await db
      .update(sessions)
      .set({ lessonId: clone.id })
      .where(eq(sessions.id, opened.sessionId));
    const load = async () => {
      const view = await loadSessionView(
        { sessionId: opened.sessionId },
        sessionDeps(),
      );
      if (view?.area !== "writing") throw new Error("세션 화면 자료 없음");
      return view;
    };
    const view = await load();
    const { activities } = view;
    const soloNo = activities.findIndex((a) => a.kind === "writing-guided") + 1;
    const spareNo = activities.findIndex((a) => a.kind === "spare") + 1;
    expect(spareNo).toBe(soloNo + 1);
    const send = (activityNo: number, texts: string[], deps: WritingDeps) =>
      checkGuided(
        {
          sessionId: opened.sessionId,
          clientAttemptId: randomUUID(),
          activityNo,
          sentences: texts,
        },
        deps,
      );
    /** 쓰기 확인(혼자 · 짝) 밖 활동의 끝 시도를 모두 넣는다. */
    const finishRest = async () => {
      const out = await saveSessionAttempts(
        activities.flatMap((a, i) => {
          const base = { v: INPUT_VERSION, step: "final" };
          const input =
            a.kind === "writing-guided" || a.kind === "spare"
              ? undefined
              : a.kind === "preview"
                ? { ...base, kind: a.kind, shownWords: [] }
                : a.kind === "together"
                  ? {
                      ...base,
                      kind: a.kind,
                      index: a.index,
                      tries: [{ choice: 1 }],
                    }
                  : a.kind === "model"
                    ? { ...base, kind: a.kind, index: a.index }
                    : { ...base, kind: a.kind };
          return input
            ? [
                {
                  clientAttemptId: randomUUID(),
                  sessionId: opened.sessionId,
                  activityNo: i + 1,
                  input,
                },
              ]
            : [];
        }),
        sessionDeps(),
      );
      expect(out).toMatchObject({ ok: true, rejected: [] });
    };
    const [owner] = await db
      .select({ profileId: sessions.profileId })
      .from(sessions)
      .where(eq(sessions.id, opened.sessionId));
    if (!owner) throw new Error("세션 행 없음");
    return {
      sessionId: opened.sessionId,
      profileId: owner.profileId,
      task: seed.content.task,
      sentences,
      soloNo,
      spareNo,
      load,
      send,
      finishRest,
    };
  }

  it("쓰기 4단계 여섯 자리: 틀린 문장의 짝만 한 번 더 확인하고, 이유가 비면 그 문장의 시드 '왜'를 보인다(13절 C270)", async () => {
    const {
      sessionId,
      task,
      sentences,
      soloNo,
      spareNo,
      load,
      send,
      finishRest,
    } = await openSixPart(91);
    const pairModel = sentences[1]?.spare?.model ?? "";
    const right = harness([{ reply: checkReply([true]) }]);
    // 혼자 확인 전에는 낼 짝이 없다
    expect(await send(spareNo, [pairModel], right.deps)).toEqual({
      ok: false,
      reason: "not_found",
    });
    const wrong = harness([
      {
        reply: checkReply([true, false, true], {
          sentenceIndex: 1,
          original: "am",
          corrected: "is",
          distractors: ["am"],
          reason: "",
        }),
      },
    ]);
    const solo = await send(
      soloNo,
      sentences.map((s, i) =>
        i === 1 ? s.model.replace("is", "am") : s.model,
      ),
      wrong.deps,
    );
    expect(solo).toMatchObject({
      ok: true,
      correct: [true, false, true],
      fix: { sentenceIndex: 1, correct: "is", reason: sentences[1]?.whyKo },
    });
    // 틀과 단어 상자가 확인 호출에 실린다
    expect(JSON.stringify(wrong.fake.requests.at(-1))).toContain(
      sentences[1]?.frame ?? "없음",
    );
    const view = await load();
    expect(view.spares?.show).toEqual([spareNo]);
    expect(view.guided?.correct).toEqual([true, false, true]);
    // 고치지 않은 틀린 문장은 '내 문장 듣고 따라 말하기'에 내지 않는다
    expect(view.guided?.sentences).toEqual([
      sentences[0]?.model,
      sentences[2]?.model,
    ]);
    // 짝은 틀린 문장 하나뿐이다
    expect(await send(spareNo, [pairModel, pairModel], right.deps)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(await send(spareNo, [pairModel], right.deps)).toMatchObject({
      ok: true,
      correct: [true],
    });
    expect(right.fake.requests).toHaveLength(1);
    // 짝 확인에는 혼자 과제 글이 아니라 짝의 과제 글이 간다
    const pairSystem = JSON.stringify(right.fake.requests[0]);
    expect(pairSystem).toContain(WRITING_SPARE_TASK);
    expect(pairSystem).not.toContain(task);
    expect(JSON.stringify(wrong.fake.requests[0])).toContain(task);
    const [saved] = await db
      .select({ input: attempts.input, score: attempts.score })
      .from(attempts)
      .where(
        and(
          eq(attempts.sessionId, sessionId),
          eq(attempts.activityNo, spareNo),
        ),
      );
    expect(saved?.score).toBeNull();
    expect(saved?.input).toMatchObject({
      kind: "writing-guided",
      slot: "spare",
      items: [1],
      correct: [true],
    });
    await finishRest();
    expect((await finishLessonSession({ sessionId }, sessionDeps())).ok).toBe(
      true,
    );
    // 짝이 맞아도 세션 점수는 혼자 첫 확인 그대로다
    expect(await sessionScore(sessionId)).toEqual({
      status: "completed",
      score: 2 / 3,
    });
  });

  it("쓰기 4단계 여섯 자리: 맞고 틀림 · 고칠 곳은 앱이 정한다 — AI 가 바른 문장을 틀렸다고 하거나 한 칸만 고쳐도 따르지 않는다(13절 C273)", async () => {
    const { sentences, soloNo, spareNo, load, send } = await openSixPart(92);
    const swapped = "My is mom a good driver.";
    const { fake, deps } = harness([
      {
        reply: checkReply([false, true, true], {
          sentenceIndex: 2,
          original: "is",
          corrected: "mom",
          distractors: ["dad"],
        }),
      },
    ]);
    const out = await send(
      soloNo,
      sentences.map((s, i) => (i === 2 ? swapped : s.model)),
      deps,
    );
    expect(out).toMatchObject({
      ok: true,
      praise: FIX_LEFT_LINE_KO,
      correct: [true, true, false],
      fix: {
        sentenceIndex: 2,
        original: "is mom",
        correct: "mom is",
        reason: sentences[2]?.whyKo,
      },
    });
    expect(fake.requests).toHaveLength(1);
    // 앱의 판정을 AI 에게 알린다
    expect(JSON.stringify(fake.requests[0])).toContain(
      "0 correct, 1 correct, 2 wrong",
    );
    const view = await load();
    expect(view.spares?.show).toEqual([spareNo]);
    expect(view.guided?.sentences).toEqual(
      sentences.slice(0, 2).map((s) => s.model),
    );
  });

  it("쓰기 4단계 여섯 자리: AI 가 실패하거나 쉬는 중이어도 앱 판정과 시드 '왜'로 짝까지 하고 끝난다(13절 C273)", async () => {
    const { sessionId, profileId, sentences, soloNo, spareNo, ...run } =
      await openSixPart(93);
    const { fake, deps } = harness([
      {
        reply: {
          kind: "error",
          status: 500,
          body: { type: "error", error: { type: "api_error", message: "x" } },
        },
      },
    ]);
    expect(
      await run.send(
        soloNo,
        sentences.map((s, i) =>
          i === 1 ? s.model.replace("is", "am") : s.model,
        ),
        deps,
      ),
    ).toMatchObject({
      ok: true,
      praise: FIX_LEFT_LINE_KO,
      correct: [true, false, true],
      fix: { original: "am", correct: "is", reason: sentences[1]?.whyKo },
    });
    await run.finishRest();
    // 짝을 하기 전에는 끝낼 수 없다
    expect(await finishLessonSession({ sessionId }, sessionDeps())).toEqual({
      ok: false,
      reason: "incomplete",
      missing: [spareNo],
    });
    await restAi(db);
    const asked = fake.requests.length;
    expect((await run.load()).aiResting).toBe(false);
    expect(
      await run.send(spareNo, [sentences[1]?.spare?.model ?? ""], deps),
    ).toEqual({ ok: true, praise: SAFE_LINE_KO, correct: [true] });
    expect(fake.requests).toHaveLength(asked);
    const [saved] = await db
      .select({ input: attempts.input, score: attempts.score })
      .from(attempts)
      .where(
        and(
          eq(attempts.sessionId, sessionId),
          eq(attempts.activityNo, spareNo),
        ),
      );
    expect(saved?.score).toBeNull();
    expect(saved?.input).toMatchObject({ slot: "spare", correct: [true] });
    expect((await finishLessonSession({ sessionId }, sessionDeps())).ok).toBe(
      true,
    );
    expect(await sessionScore(sessionId)).toEqual({
      status: "completed",
      score: 2 / 3,
    });
  });

  it("쓰기 4~5: 같은 시도 id 로 다시 내면 AI 를 다시 부르지 않고 저장한 결과를 돌려준다", async () => {
    const view = await openGuided();
    const guidedNo =
      view.activities.findIndex((a) => a.kind === "writing-guided") + 1;
    const wrong = guided.sentences[2]?.wordBox?.at(-1) ?? "";
    const right = guided.sentences[2]?.wordBox?.[0] ?? "";
    const sentences = models.map((m, i) =>
      i === 2 ? m.replace(right, wrong) : m,
    );
    const { fake, deps } = harness([
      {
        reply: checkReply([true, true, false], {
          sentenceIndex: 2,
          original: wrong,
          corrected: right,
          distractors: [wrong],
        }),
      },
    ]);
    const input = {
      sessionId: view.sessionId,
      clientAttemptId: randomUUID(),
      activityNo: guidedNo,
      sentences,
    };
    const first = await checkGuided(input, deps);
    const second = await checkGuided(input, deps);
    expect(first.ok).toBe(true);
    // 보기 차례까지 같다(시도 id 로 정한 차례)
    expect(second).toEqual(first);
    expect(fake.requests).toHaveLength(1);
    // 같은 활동에 다른 시도 id 로 다시 내도(다른 기기) 먼저 저장한 결과
    const third = await checkGuided(
      { ...input, clientAttemptId: randomUUID() },
      deps,
    );
    expect(third).toMatchObject({ ok: true, praise: PRAISE });
    expect(fake.requests).toHaveLength(1);
    expect(
      await db
        .select({ id: attempts.id })
        .from(attempts)
        .where(eq(attempts.sessionId, view.sessionId)),
    ).toHaveLength(1);
    // 대기열 길은 쓰기 확인 끝 시도를 받지 않는다(서버 액션만)
    const queued = await saveSessionAttempts(
      [
        {
          clientAttemptId: randomUUID(),
          sessionId: view.sessionId,
          activityNo: guidedNo,
          input: final("writing-guided", { sentences }),
        },
      ],
      sessionDeps(),
    );
    expect(queued).toMatchObject({ ok: true, accepted: [] });
  });

  it("쓰기 4~5: 확인하는 사이에 다른 집의 수업이 같은 답 id 로 먼저 저장되어도 그 답을 돌려주지 않는다", async () => {
    const view = await openGuided();
    const guidedNo =
      view.activities.findIndex((a) => a.kind === "writing-guided") + 1;
    const { fake, deps } = harness([{ reply: checkReply([true, true, true]) }]);
    const clientAttemptId = randomUUID();
    const out = await checkGuided(
      {
        sessionId: view.sessionId,
        clientAttemptId,
        activityNo: guidedNo,
        sentences: models,
      },
      {
        ...deps,
        client: clientRacingWith(db, fake, {
          clientAttemptId,
          activityNo: guidedNo,
          input: {
            ...final("writing-guided", {
              sentences: models,
              correct: models.map(() => true),
            }),
            v: INPUT_VERSION,
          },
          aiFeedback: {
            state: "ok",
            value: {
              praise: OTHER_HOUSE_MARK,
              sentences: models.map((_, index) => ({ index, correct: true })),
              fixes: [],
            },
          },
        }),
      },
    );
    expect(fake.requests).toHaveLength(1);
    expect(out).toEqual({ ok: false, reason: "invalid" });
  });

  it("쓰기 4~5: AI 칭찬 · 고칠 곳 · 이유의 {NAME} 은 프로필 영어 이름으로 채워 돌려주고 고칠 곳 자리는 채운 글로 찾으며 저장은 가린 글 그대로다", async () => {
    // 코드 검토 review-p11-5-code I-1 · 13절 C86(이유 한 줄) — 견본 둘째 문장 틀 'We can ___ with Momo.' 의 Momo 가 이 집 영어 이름이다
    const view = await openGuided();
    const guidedNo =
      view.activities.findIndex((a) => a.kind === "writing-guided") + 1;
    const wrong = guided.sentences[1]?.wordBox?.at(-1) ?? "";
    const right = guided.sentences[1]?.wordBox?.[0] ?? "";
    const sentences = models.map((m, i) =>
      i === 1 ? m.replace(right, wrong) : m,
    );
    expect(sentences[1]).toContain(`${wrong} with ${ENGLISH_NAME}`);
    const { deps } = harness([
      {
        reply: checkReply(
          sentences.map((_, i) => i !== 1),
          {
            sentenceIndex: 1,
            original: `${wrong} with ${PLACEHOLDER_NAME}`,
            corrected: `${right} with ${PLACEHOLDER_NAME}`,
            distractors: [`${wrong} with ${PLACEHOLDER_NAME}`],
            reason: `${PLACEHOLDER_NAME} 와 할 수 있는 일에 맞는 낱말을 써요.`,
          },
          `${PLACEHOLDER_NAME}, 문장을 또박또박 썼어요.`,
        ),
      },
    ]);
    const input = {
      sessionId: view.sessionId,
      clientAttemptId: randomUUID(),
      activityNo: guidedNo,
      sentences,
    };
    const expected = {
      ok: true,
      praise: `${ENGLISH_NAME}, 문장을 또박또박 썼어요.`,
      fix: {
        sentenceIndex: 1,
        original: `${wrong} with ${ENGLISH_NAME}`,
        correct: `${right} with ${ENGLISH_NAME}`,
        reason: `${ENGLISH_NAME} 와 할 수 있는 일에 맞는 낱말을 써요.`,
      },
    };
    const out = await checkGuided(input, deps);
    expect(out).toMatchObject(expected);
    if (!out.ok || !out.fix) throw new Error("고칠 곳이 살아남아야 한다");
    expect([...out.fix.options].sort()).toEqual(
      [`${right} with ${ENGLISH_NAME}`, `${wrong} with ${ENGLISH_NAME}`].sort(),
    );
    expect(JSON.stringify(out)).not.toContain(PLACEHOLDER_NAME);
    // 저장 결과로 다시 만들어도 채운다
    expect(await checkGuided(input, deps)).toEqual(out);
    // 저장은 가린 글 그대로(6.1)
    const [saved] = await db
      .select({ aiFeedback: attempts.aiFeedback })
      .from(attempts)
      .where(eq(attempts.clientAttemptId, input.clientAttemptId));
    expect(JSON.stringify(saved?.aiFeedback)).toContain(PLACEHOLDER_NAME);
    expect(JSON.stringify(saved?.aiFeedback)).not.toContain(ENGLISH_NAME);
  });

  it("쓰기 AI: 가변부의 앞 단원 학습 요소는 앞 단계 전부와 같은 단계 앞 단원이다", async () => {
    const revision = await latestRevision();
    const element = (level: number, unit: number) =>
      `${level}단계 단원 ${unit} 학습 요소`;
    const earlierElements = (level: number, unit: number) => {
      const out: string[] = [];
      for (let l = 1; l <= level; l += 1)
        for (let u = 1; u <= (l < level ? UNITS_PER_LEVEL : unit - 1); u += 1)
          out.push(element(l, u));
      return out;
    };
    // 단계 4 단원 1: 앞 단계(1~3) 단원 1~5 전부, 알파벳 단원 0 은 빠짐
    const unitOne = await levelContextOf(
      { area: "writing", level: 4, unit: 1, revision },
      { db },
    );
    expect(unitOne.prevLearningElements).toEqual(earlierElements(4, 1));
    expect(unitOne.learningElement).toBe(element(4, 1));
    expect(unitOne.prevLearningElements).not.toContain(
      "알파벳 이름과 기본 소리",
    );
    // 단계 4 단원 3: 같은 단계 앞 단원(1 · 2)까지, 이 단원 · 뒤 단원은 빠짐
    const unitThree = await levelContextOf(
      { area: "writing", level: 4, unit: 3, revision },
      { db },
    );
    expect(unitThree.prevLearningElements).toEqual(earlierElements(4, 3));
    // 칸마다 그 판 이하 가장 높은 판(정정은 쓰고, 뒤 개정은 쓰지 않음)
    await db.insert(unitSpecs).values([
      {
        area: "writing",
        level: 2,
        unit: 3,
        learningPoints: "고친 학습 요소",
        topic: "고친 주제",
        targetVocab: ["word"],
        revision,
        correction: 1,
      },
      {
        area: "writing",
        level: 3,
        unit: 1,
        learningPoints: "뒤 개정 학습 요소",
        topic: "뒤 주제",
        targetVocab: ["word"],
        revision: revision + 1,
        correction: 0,
      },
    ]);
    try {
      const picked = await levelContextOf(
        { area: "writing", level: 4, unit: 1, revision },
        { db },
      );
      expect(picked.prevLearningElements).toEqual(
        earlierElements(4, 1).map((e) =>
          e === element(2, 3) ? "고친 학습 요소" : e,
        ),
      );
    } finally {
      await db.delete(unitSpecs).where(eq(unitSpecs.topic, "고친 주제"));
      await db.delete(unitSpecs).where(eq(unitSpecs.topic, "뒤 주제"));
    }
    // 없는 칸은 던진다(조용한 기본값 금지)
    await expect(
      levelContextOf(
        { area: "writing", level: 4, unit: 1, revision: 0 },
        { db },
      ),
    ).rejects.toThrow();

    // 실제 요청의 가변부에 앞 단원 학습 요소가 그 차례로 실린다
    const view = await openGuided();
    const guidedNo =
      view.activities.findIndex((a) => a.kind === "writing-guided") + 1;
    const { fake, deps } = harness([
      { reply: checkReply(models.map(() => true)) },
    ]);
    expect(
      await checkGuided(
        {
          sessionId: view.sessionId,
          clientAttemptId: randomUUID(),
          activityNo: guidedNo,
          sentences: models,
        },
        deps,
      ),
    ).toEqual({
      ok: true,
      praise: PRAISE,
      correct: models.map(() => true),
    });
    const [request] = fake.requests;
    if (!request) throw new Error("요청이 없다");
    const system = JSON.stringify(
      (request.body as { system?: unknown }).system,
    );
    expect(system).toContain(
      `Learning elements of earlier units: ${earlierElements(sample.level, 1).join("; ")}`,
    );
    expect(system).toContain(
      `Learning element of this unit: ${element(sample.level, 1)}`,
    );
  });
});
