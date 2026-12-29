// 실제 시드 파일(seed/)을 넣은 DB 에서 이야기 방식 회화 수업이 열리는지 본다(13절 C346, 검토 task8 C1): 수업 시작 → 처음 스냅숏 → 수업 화면 자료.
// 세션은 카드의 판을 시작 판으로 적고 수업 화면은 그 판 이하의 단계 규격만 읽으므로, 카드의 판이 규격보다 낮으면 시작은 되고 화면에서 멈춘다. 시험용
// 시드로 도는 다른 회화 통합 시험은 실제 카드의 판을 보지 못한다. 실제 AI 를 부르지 않는다(가짜 Anthropic).
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readTalkMove } from "@/core/conversation/move";
import { lessons } from "@/db/schema/content";
import { loadTalkLessonView } from "@/server/conversation";
import type { TalkLessonLine } from "@/server/conversation/lesson-turn";
import { runTalkTurnRequest } from "@/server/conversation/turn";
import { loadSeed } from "@/server/seed/load";
import { startLessonSession } from "@/server/session";
import { readSeedTree } from "../../scripts/seed-validate";
import { chatOpenBody } from "./talk-chat-requests";
import {
  chatTurnRule,
  harnessOf,
  LOADED_AT,
  NOW,
  resetHousehold,
  setHouseholdSetting,
  turnsOf,
} from "./talk-fixture";
import { createTestDatabase, type TestDatabase } from "./test-db";

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase();
  const files = readSeedTree(join(__dirname, "../../seed"));
  if (!files) throw new Error("seed/ 를 읽지 못했다");
  const report = await loadSeed(testDb.db, {
    files,
    areas: ["talk"],
    partial: true,
    now: LOADED_AT,
  });
  expect(report.violations).toEqual([]);
  expect(report.outcome).toBe("loaded");
  await setHouseholdSetting(testDb.db, "talk.lead_mode", "chat");
  // 시드의 열린 단계를 낮추는 날에도(운영 열기) 세 단계의 수업을 본다
  await setHouseholdSetting(testDb.db, "seed.complete_through_level", 6);
});

afterAll(async () => {
  await testDb?.drop();
});

/** 그 단계의 집을 새로 만들고 단원 1 배정 수업 1 을 연다. */
async function openFirst(level: number) {
  const { db } = testDb;
  const h = harnessOf(db);
  await resetHousehold(db, level);
  const [lesson] = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.area, "talk"),
        eq(lessons.level, level),
        eq(lessons.unit, 1),
        eq(lessons.kind, "assigned"),
        eq(lessons.lessonNo, 1),
      ),
    );
  if (!lesson) throw new Error(`시드에 회화 ${level}-1 배정 수업 1 이 없다`);
  const started = await startLessonSession(
    { lessonId: lesson.id, confirmAbort: false },
    { db, now: () => NOW },
  );
  if (!started.ok) throw new Error(`수업 시작이 거절됨: ${started.reason}`);
  const { sessionId } = started;
  const view = await loadTalkLessonView({ sessionId }, h.deps());
  return { h, sessionId, view };
}

/** 선생님의 첫 차례가 세 문장일 때 저장된 수준 기록의 문장 수 넘음. */
async function overSentenceMaxOf(level: number) {
  const { h, sessionId } = await openFirst(level);
  h.fake.push(chatTurnRule({ say: "Hi! I like red hats. They are big." }));
  const lines: TalkLessonLine[] = [];
  await runTalkTurnRequest(chatOpenBody(sessionId, "start"), {
    ...h.deps(),
    write: (line) => lines.push(line),
  });
  const row = (await turnsOf(testDb.db, sessionId)).at(-1);
  expect(row?.text).toBe("Hi! I like red hats. They are big.");
  return readTalkMove(row?.move)?.chat?.level.overSentenceMax;
}

describe("실제 시드의 회화 수업 열기(이야기 방식 단원 3-1 · 4-1 · 6-1)", () => {
  for (const level of [3, 4, 6])
    it(`C346 회화 ${level}단계 단원 1 의 첫 수업이 시작되고 수업 화면의 자료가 읽힌다`, async () => {
      const { sessionId, view } = await openFirst(level);
      expect(view).toMatchObject({ sessionId, level, unit: 1, lessonNo: 1 });
    });

  it("AC-27d C349 세 문장을 말한 선생님 차례는 6단계에서 문장 수를 넘지 않고, 4단계에서는 넘은 것으로 기록된다", async () => {
    expect(await overSentenceMaxOf(6)).toBe(0);
    expect(await overSentenceMaxOf(4)).toBe(1);
  });
});
