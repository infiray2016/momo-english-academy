// 읽기 수업에서 아이의 이름(읽기 수업을 앱으로 AC-R12). 이름은 나갈 때에만 채우고, DB 와 Claude 에는 {NAME} 으로만 있다.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/server/db";
import { editChild } from "@/server/parent/child-info";
import { readHouseholdProfile } from "@/server/profile";
import {
  DISPLAY_NAME,
  ENGLISH_NAME,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";
import {
  answerRule,
  benchOf,
  openLesson,
  rowOf,
  type TutorBench,
  turnBody,
  turnsOf,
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

describe("AC-R12 이름", () => {
  it("글자 하나씩 와도 화면과 끝 종이에는 호칭이 나오고, DB 와 보내는 글에는 이름이 없다", async () => {
    const say = ["{NAME}, 잘 읽었어요.", "그럼 {NAME} 차례예요."];
    bench.fake.push(answerRule(say, { chunks: 10_000 }));
    bench.fake.push(answerRule(say));
    const lines = await bench.turnLines(
      sessionId,
      turnBody(sessionId, {
        text: `나는 ${DISPLAY_NAME}예요. 010-1234-5678 로 전화해요`,
      }),
    );
    const isShown = JSON.stringify(lines);
    expect(isShown).toContain(`${ENGLISH_NAME}, 잘 읽었어요.`);
    expect(isShown).not.toContain("{NAME}");

    const saved = JSON.stringify([
      await rowOf(db, sessionId),
      await turnsOf(db, sessionId),
    ]);
    expect(saved).toContain("{NAME}, 잘 읽었어요.");
    for (const secret of [ENGLISH_NAME, DISPLAY_NAME, "1234"])
      expect(saved).not.toContain(secret);

    await bench.turnLines(
      sessionId,
      turnBody(sessionId, { turn: 2, deskId: "d1" }),
    );
    for (const { bodyText } of bench.fake.requests)
      for (const secret of [ENGLISH_NAME, DISPLAY_NAME, "1234"])
        expect(bodyText).not.toContain(secret);

    const ended = await bench.move(sessionId, {
      kind: "end",
      end: { lessonId: sessionId },
    });
    const recap = await ended.text();
    expect(recap).toContain(`${ENGLISH_NAME}의 목표`);
    expect(recap).not.toContain("{NAME}");
    expect(JSON.stringify((await rowOf(db, sessionId)).recap)).toContain(
      "{NAME}의 목표",
    );
  });

  it("호칭을 채워 보인 '내어 준 말'을 눌러 보내면 받는다", async () => {
    bench.fake.push(answerRule(["좋아요."]));
    const opened = await (await bench.open(sessionId)).json();
    const [offer] = opened.view.offers;
    expect(offer).toBe(`${ENGLISH_NAME} 이야기 더 해 주세요`);
    const lines = await bench.turnLines(
      sessionId,
      turnBody(sessionId, { text: offer, isOffer: true }),
    );
    expect(lines.at(-1)).toMatchObject({ view: { phase: "child", turn: 1 } });
    expect(JSON.stringify(await turnsOf(db, sessionId))).not.toContain(
      ENGLISH_NAME,
    );
  });

  it("AC-N4 이름을 고친 뒤 앞 이름을 써도 DB 와 보내는 글에 없고, 화면에는 지금 이름만 채운다", async () => {
    const child = await readHouseholdProfile({ db });
    expect(
      await editChild(
        { childId: child?.id, displayName: "나새별", englishName: "Saebyeol" },
        { db },
      ),
    ).toEqual({ ok: true });
    bench.fake.push(answerRule(["{NAME}, 반가워요."]));
    const lines = await bench.turnLines(
      sessionId,
      turnBody(sessionId, {
        text: `나는 ${DISPLAY_NAME}, I am ${ENGLISH_NAME}.`,
      }),
    );
    expect(JSON.stringify(lines)).toContain("Saebyeol, 반가워요.");
    const kept = JSON.stringify([
      await rowOf(db, sessionId),
      await turnsOf(db, sessionId),
      bench.fake.requests.map((r) => r.bodyText),
    ]);
    expect(kept).toContain("나는 {NAME}, I am {NAME}.");
    for (const name of [ENGLISH_NAME, DISPLAY_NAME, "Saebyeol", "새별"])
      expect(kept).not.toContain(name);
  });
});
