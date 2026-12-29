// 읽기 수업의 상태 행을 만들고 닫는 일(읽기 수업을 앱으로 AC-R3f · AC-R3g 의 바탕). 닫는 자리의 배선은 그 자리의 시험이 본다.
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TutorCloseWhy, TutorState } from "@/core/tutor/reading/shape";
import { lessons } from "@/db/schema/content";
import { sessions, tutorLessons } from "@/db/schema/learning";
import { createDb, type Db } from "@/server/db";
import { closeTutorLesson } from "@/server/tutor/lesson-row";
import type { TutorKit } from "@/server/tutor/source";
import { setupTalkDb, type TalkDb } from "./talk-fixture";
import {
  actOf,
  fakeEngine,
  fakeKit,
  NOW,
  nextKit,
  openLesson,
  putNow,
  rowOf,
  sessionOf,
  turnsOf,
} from "./tutor-fixture";

const LATER = new Date(NOW.getTime() + 60_000);
let bed: TalkDb;
let db: Db;
beforeAll(async () => {
  bed = await setupTalkDb();
  db = bed.db;
});
afterAll(() => bed.testDb.drop());

/** 아이가 물었고 응답을 기다리는 중으로 만든다. */
async function ask(sessionId: string, attemptId = randomUUID()) {
  const { state } = await rowOf(db, sessionId);
  const next = fakeEngine.act(
    {} as never,
    state as TutorState,
    actOf(sessionId),
    { receivedAt: NOW.getTime(), fillName: (t) => t },
  );
  await putNow(db, sessionId, next, {
    roundToken: randomUUID(),
    roundStartedAt: NOW,
    lastAttemptId: attemptId,
  });
  return attemptId;
}
const close = (
  sessionId: string,
  why: TutorCloseWhy = "left",
  kit: TutorKit = fakeKit,
) =>
  db.transaction((tx) =>
    closeTutorLesson(tx, { sessionId, why, at: LATER }, kit),
  );

describe("새 수업의 상태 행", () => {
  it("준비된 상태를 넣고 여는 때의 설정값을 적는다. AI 는 부르지 않는다", async () => {
    const { sessionId, lessonId, profileId } = await openLesson(db);
    expect(await rowOf(db, sessionId)).toMatchObject({
      profileId,
      lessonId,
      phase: "child",
      turnNo: 0,
      roundNo: 0,
      roundToken: null,
      checkBase: 3,
      allowMore: true,
      speed: "fast",
      engineVersion: "fake-1",
      peeks: [],
      closedAt: null,
      state: { lessonId: sessionId },
    });
  });

  it("상태의 열쇠는 넣은 차례 그대로 되돌아온다", async () => {
    const { sessionId } = await openLesson(db);
    const { state } = await rowOf(db, sessionId);
    expect(Object.keys(state as object).slice(0, 3)).toEqual([
      "lessonId",
      "deskNo",
      "turn",
    ]);
  });
});

describe("닫기", () => {
  it.each(["ended", "stale", "left", "moved", "returned"] as const)(
    "AC-R3g 응답을 기다리던 답은 한 차례로 남는다(%s)",
    async (why) => {
      const { sessionId, profileId } = await openLesson(db);
      const attemptId = await ask(sessionId);
      expect(await close(sessionId, why)).not.toBeNull();
      const row = await rowOf(db, sessionId);
      expect(row).toMatchObject({
        phase: "closed",
        turnNo: 1,
        roundNo: 0,
        roundToken: null,
        roundStartedAt: null,
        state: null,
        closedAt: LATER,
      });
      expect(row.recap).toMatchObject({ phase: "closed", turn: 1 });
      expect(await turnsOf(db, sessionId)).toMatchObject([
        {
          profileId,
          turnNo: 1,
          clientAttemptId: attemptId,
          noReply: why,
          output: null,
          timing: null,
          input: { kind: "talk", text: "왜 울었어요?" },
        },
      ]);
      // 세션의 상태는 부르는 쪽이 바꾼다
      expect((await sessionOf(db, sessionId)).status).toBe("in_progress");
    },
  );

  it("닫으면 state 가 DB 에서 비어 있다(json 의 null 이 아니다)", async () => {
    const { sessionId } = await openLesson(db);
    await close(sessionId);
    const [row] = await db
      .select({ isEmpty: sql<boolean>`${tutorLessons.state} is null` })
      .from(tutorLessons)
      .where(eq(tutorLessons.sessionId, sessionId));
    expect(row.isEmpty).toBe(true);
    expect(await turnsOf(db, sessionId)).toEqual([]);
  });

  it("이미 닫힌 수업은 그대로 둔다", async () => {
    const { sessionId } = await openLesson(db);
    await ask(sessionId);
    await close(sessionId, "ended");
    const before = await rowOf(db, sessionId);
    expect(await close(sessionId, "left")).toBeNull();
    expect(await rowOf(db, sessionId)).toEqual(before);
    expect(await turnsOf(db, sessionId)).toHaveLength(1);
  });

  it("AI 읽기 수업이 아닌 세션에는 아무것도 하지 않는다", async () => {
    const { sessionId } = await openLesson(db);
    await db
      .update(sessions)
      .set({ kind: "regular" })
      .where(eq(sessions.id, sessionId));
    expect(await close(sessionId)).toBeNull();
    expect(await close(randomUUID())).toBeNull();
    expect((await rowOf(db, sessionId)).closedAt).toBeNull();
  });

  it("판이 다르면 끝 종이를 비우고 남은 답을 version 으로 적는다", async () => {
    const { sessionId } = await openLesson(db);
    await ask(sessionId);
    expect(await close(sessionId, "left", nextKit)).toEqual({ recap: null });
    expect(await rowOf(db, sessionId)).toMatchObject({
      phase: "closed",
      recap: null,
      state: null,
    });
    expect(await turnsOf(db, sessionId)).toMatchObject([
      { turnNo: 1, noReply: "version" },
    ]);
  });

  it("끝 종이를 만들다가 던져도 닫힌다. 오류의 글은 로그에 남기지 않는다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sessionId } = await openLesson(db);
    await ask(sessionId);
    const broken: TutorKit = {
      ...fakeKit,
      engine: {
        ...fakeEngine,
        close: () => {
          throw new Error("아이가 쓴 글");
        },
      },
    };
    expect(await close(sessionId, "stale", broken)).toEqual({ recap: null });
    expect((await rowOf(db, sessionId)).closedAt).toEqual(LATER);
    expect(await turnsOf(db, sessionId)).toHaveLength(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("아이가 쓴 글");
    log.mockRestore();
  });

  it("수업 파일을 읽을 수 없게 되었어도 닫힌다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sessionId, lessonId } = await openLesson(db);
    const other: TutorKit = { ...fakeKit, engine: { ...fakeEngine } };
    const [{ content }] = await db
      .select({ content: lessons.content })
      .from(lessons)
      .where(eq(lessons.id, lessonId));
    await db
      .update(lessons)
      .set({ content: {} })
      .where(eq(lessons.id, lessonId));
    expect(await close(sessionId, "left", other)).toEqual({ recap: null });
    await db.update(lessons).set({ content }).where(eq(lessons.id, lessonId));
    log.mockRestore();
  });

  it("연결이 하나뿐이어도 닫는다(거래 안에서 다른 연결을 청하지 않는다)", async () => {
    const { sessionId } = await openLesson(db);
    const one = createDb(bed.testDb.url, { max: 1 });
    const fresh: TutorKit = { ...fakeKit, engine: { ...fakeEngine } };
    await one.transaction((tx) =>
      closeTutorLesson(tx, { sessionId, why: "stale", at: LATER }, fresh),
    );
    await one.$client.end();
    expect((await rowOf(db, sessionId)).recap).not.toBeNull();
  });
});
