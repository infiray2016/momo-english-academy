// 읽기 수업의 흘려보내기(읽기 수업을 앱으로 AC-R4).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TutorLine } from "@/core/tutor/reading/contract";
import type { Db } from "@/server/db";
import { setupTalkDb, type TalkDb } from "./talk-fixture";
import {
  answerRule,
  benchOf,
  openLesson,
  type TutorBench,
  turnBody,
} from "./tutor-fixture";

let bed: TalkDb;
let db: Db;
let bench: TutorBench;
let sessionId: string;
beforeAll(async () => {
  bed = await setupTalkDb();
  db = bed.db;
});
afterAll(() => bed.testDb.drop());
beforeEach(async () => {
  bench = benchOf(db);
  ({ sessionId } = await openLesson(db));
});

describe("AC-R4 닫힌 문장부터 보인다", () => {
  it("마지막 문장이 오기 전에 첫 문장이 도착한다", async () => {
    bench.fake.push(
      answerRule(["첫 문장이에요.", "마지막 문장이에요."], {
        chunks: 40,
        delayMs: 10,
      }),
    );
    const { response, done } = await bench.turn(sessionId, turnBody(sessionId));
    let isDone = false;
    void done?.then(() => {
      isDone = true;
    });
    const reader = response.body?.getReader();
    if (!reader) throw new Error("본문이 없다");
    const decoder = new TextDecoder();
    let text = "";
    while (!text.includes('"t":"say"')) {
      const { value, done: isEnd } = await reader.read();
      if (isEnd) break;
      text += decoder.decode(value, { stream: true });
    }
    expect(text).toContain("첫 문장이에요.");
    expect(text).not.toContain("마지막 문장이에요.");
    expect(isDone).toBe(false);
    while (!(await reader.read()).done);
    await done;
  });

  it("say 줄은 지금까지 닫힌 말 전부이고, 늘어난 때에만 온다", async () => {
    bench.fake.push(answerRule(["하나", "둘", "셋"], { chunks: 50 }));
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    const said = lines
      .filter((l): l is Extract<TutorLine, { t: "say" }> => l.t === "say")
      .map((l) => l.say.length);
    expect(said).toEqual([1, 2, 3]);
  });
});
