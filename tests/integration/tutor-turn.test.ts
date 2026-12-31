// 읽기 수업의 한 차례(읽기 수업을 앱으로 AC-R3a ~ AC-R3h · 물음 2 의 '지켜지는 것'). 시제품의 live1-recover · live1-server 시험의 뜻을 DB 판으로 다시 쓴 것이다.
// Claude 는 가짜이고, 엔진은 상태와 차례만 가진 작은 것이다(tutor-fixture).
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { TutorLine, TutorOpen } from "@/core/tutor/reading/contract";
import { profiles, sessions, tutorLessons } from "@/db/schema/learning";
import { aiStatus, settings } from "@/db/schema/operations";
import { createDb, type Db } from "@/server/db";
import { SAVE_GRACE_MS, TURN_LIMIT_MS } from "@/server/tutor/call";
import { ROUND_LOST_MS } from "@/server/tutor/lesson";
import { closeTutorLesson } from "@/server/tutor/lesson-row";
import { consoleLimitBody, errorBody } from "../fixtures/ai/fake-anthropic";
import { newDevice, pick } from "./children-fixture";
import { jar } from "./cookie-jar";
import { setupTalkDb, type TalkDb } from "./talk-fixture";
import {
  answerRule,
  benchOf,
  callsOf,
  fakeEngine,
  fakeKit,
  linesOf,
  NOW,
  nextKit,
  openLesson,
  rowOf,
  sessionOf,
  type TutorBench,
  turnBody,
  turnsOf,
} from "./tutor-fixture";

// 집에 아이가 둘 이상이면 이 기기의 지금 아이를 쿠키에서 읽는다(여러 자녀)
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);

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
  await newDevice();
  bench = benchOf(db);
  ({ sessionId } = await openLesson(db));
});
afterEach(() => {
  vi.restoreAllMocks();
  jar.values.clear();
  jar.closed = false;
});

/** 부르는 중까지 간 차례. done 을 기다리면 끝까지 간다. */
async function startTurn(
  over: Parameters<typeof turnBody>[1] = {},
  using = bench,
) {
  const started = await using.turn(sessionId, turnBody(sessionId, over));
  await vi.waitFor(() => expect(bench.fake.requests.length).toBeGreaterThan(0));
  return started;
}
const holdOf = (round = 1, turn = 1) => ({ lessonId: sessionId, turn, round });
const slow = (say: string[], done = false) =>
  answerRule(say, { done, firstDelayMs: 150 });

describe("한 차례", () => {
  it("입력을 받은 화면, 말, 옮긴 화면의 차례로 오고 한 행이 남는다", async () => {
    bench.fake.push(answerRule(["슬퍼서요.", "다시 볼까요?"]));
    const body = turnBody(sessionId);
    const lines = await bench.turnLines(sessionId, body);
    expect(lines[0]).toMatchObject({
      t: "view",
      view: { phase: "teacher", turn: 0, pending: { turn: 1, round: 1 } },
    });
    expect(lines.at(-1)).toMatchObject({
      t: "view",
      view: { phase: "child", turn: 1, pending: null, desk: { id: "d1" } },
    });
    expect(await rowOf(db, sessionId)).toMatchObject({
      phase: "child",
      turnNo: 1,
      roundNo: 0,
      roundToken: null,
      roundStartedAt: null,
      lastAttemptId: body.attemptId,
    });
    expect(await turnsOf(db, sessionId)).toMatchObject([
      {
        turnNo: 1,
        clientAttemptId: body.attemptId,
        segment: "teach",
        inputKind: "talk",
        noReply: null,
        output: { say: ["슬퍼서요.", "다시 볼까요?"] },
        timing: { firstMs: expect.any(Number), totalMs: expect.any(Number) },
      },
    ]);
  });

  it("AC-R3a 같은 시도 id 를 나란히 두 번 보내면 차례도 호출도 하나다", async () => {
    bench.fake.push(slow(["좋아요."]));
    const body = turnBody(sessionId);
    const both = await Promise.all([
      bench.turnLines(sessionId, body),
      bench.turnLines(sessionId, body),
    ]);
    expect(both.map((l) => l.length).sort()).toEqual([1, expect.any(Number)]);
    expect(await turnsOf(db, sessionId)).toHaveLength(1);
    expect(bench.fake.requests).toHaveLength(1);
    // 끝난 뒤에 다시 와도 지금 화면을 준다
    expect(await bench.turnLines(sessionId, body)).toMatchObject([
      { t: "view", view: { phase: "child", turn: 1 } },
    ]);
    expect(bench.fake.requests).toHaveLength(1);
  });

  it("두 탭에서 다른 답을 내면 먼저 온 하나만 받고, 나머지는 409 와 지금 화면을 받는다", async () => {
    bench.fake.push(slow(["좋아요."]));
    const { done } = await startTurn();
    const second = await bench.turn(sessionId, turnBody(sessionId));
    expect(second.response.status).toBe(409);
    expect(await second.response.json()).toMatchObject({
      code: "behind",
      view: { phase: "teacher" },
    });
    await done;
    const late = await bench.turn(sessionId, turnBody(sessionId));
    expect(late.response.status).toBe(409);
    expect(await late.response.json()).toMatchObject({
      code: "behind",
      view: { phase: "child", turn: 1 },
    });
    expect(await turnsOf(db, sessionId)).toHaveLength(1);
  });

  it("AC-R3b 서로 다른 인스턴스 둘이 번갈아 받아도 하나일 때와 결과가 같다", async () => {
    const walk = async (benches: TutorBench[]) => {
      const opened = await openLesson(db);
      for (let turn = 1; turn <= 4; turn++) {
        const now = benches[turn % benches.length];
        now.fake.push(answerRule([`말 ${turn}`], { done: turn === 3 }));
        await now.turnLines(
          opened.sessionId,
          turnBody(opened.sessionId, { turn, deskId: `d${turn - 1}` }),
        );
      }
      const { state, baseDoneAt } = await rowOf(db, opened.sessionId);
      return {
        state: { ...(state as object), lessonId: "", held: null },
        isDone: baseDoneAt !== null,
        turns: (await turnsOf(db, opened.sessionId)).map(
          ({ turnNo, output, segment }) => ({ turnNo, output, segment }),
        ),
      };
    };
    const other = createDb(bed.testDb.url, { max: 1 });
    const twin = benchOf(other, {
      kit: { ...fakeKit, engine: { ...fakeEngine } },
    });
    const two = await walk([bench, twin]);
    await other.$client.end();
    expect(two).toEqual(await walk([bench]));
    expect(two.turns).toHaveLength(4);
    expect(two.isDone).toBe(true);
  });

  it("AI 를 부르는 동안 연결을 쥐지 않는다(연결 하나짜리 풀)", async () => {
    const one = createDb(bed.testDb.url, { max: 1 });
    const single = benchOf(one);
    single.fake.push(answerRule(["좋아요."], { firstDelayMs: 400 }));
    const { done } = await single.turn(sessionId, turnBody(sessionId));
    await vi.waitFor(() => expect(single.fake.requests).toHaveLength(1));
    let isDone = false;
    void done?.then(() => {
      isDone = true;
    });
    // 풀에 연결이 하나뿐이므로, 부르는 쪽이 쥐고 있으면 이 질의들은 응답이 온 뒤에야 끝난다
    expect((await rowOf(one, sessionId)).phase).toBe("teacher");
    await one.transaction(async (tx) => {
      await tx
        .select()
        .from(tutorLessons)
        .where(eq(tutorLessons.sessionId, sessionId))
        .for("update");
    });
    expect(isDone).toBe(false);
    await done;
    expect((await rowOf(one, sessionId)).phase).toBe("child");
    await one.$client.end();
  });

  it("브라우저가 응답을 끊어도 끝까지 받아 저장한다", async () => {
    bench.fake.push(answerRule(["하나", "둘", "셋"], { delayMs: 20 }));
    const { response, done } = await startTurn();
    await response.body?.cancel();
    await done;
    expect(await rowOf(db, sessionId)).toMatchObject({
      phase: "child",
      turnNo: 1,
    });
  });
});

describe("취소와 끝내기", () => {
  it("AC-R3c 부르는 중에 취소하면 늦은 응답은 쓰이지 않고 호출의 값은 남는다", async () => {
    bench.fake.push(slow(["늦은 말"]));
    const { response, done } = await startTurn();
    const moved = await bench.move(sessionId, {
      kind: "cancel",
      hold: holdOf(),
    });
    expect(await moved.json()).toMatchObject({
      view: { phase: "stalled", pending: { why: "cancelled" } },
    });
    const before = await rowOf(db, sessionId);
    await done;
    expect(await rowOf(db, sessionId)).toEqual(before);
    expect(await turnsOf(db, sessionId)).toEqual([]);
    // 버린 응답에는 마지막 화면 줄이 없다
    const lines = await linesOf(response);
    expect(lines.filter((l) => l.t === "view")).toHaveLength(1);
    const [call] = await callsOf(db, sessionId);
    expect(call).toMatchObject({ status: "success", errorCode: null });
    expect(Number(call.costUsd)).toBeGreaterThan(0);
  });

  it("AC-R3c 부르는 중에 끝내면 바로 닫히고 늦은 응답이 바꾸지 않는다", async () => {
    bench.fake.push(slow(["늦은 말"], true));
    const { done } = await startTurn();
    const moved = await bench.move(sessionId, {
      kind: "end",
      end: { lessonId: sessionId },
    });
    expect(await moved.json()).toMatchObject({ view: { phase: "closed" } });
    const before = await rowOf(db, sessionId);
    await done;
    expect(await rowOf(db, sessionId)).toEqual(before);
    expect((await sessionOf(db, sessionId)).status).toBe("aborted");
    expect(await turnsOf(db, sessionId)).toMatchObject([
      { turnNo: 1, noReply: "ended" },
    ]);
    expect(await callsOf(db, sessionId)).toHaveLength(1);
  });

  it("취소하고 바로 다시 물으면 새 부름의 응답만 쓰인다", async () => {
    bench.fake.push(answerRule(["앞의 말"], { firstDelayMs: 200 }));
    bench.fake.push(answerRule(["새 말"]));
    const first = await startTurn();
    await bench.move(sessionId, { kind: "cancel", hold: holdOf() });
    const lines = await bench.turnLines(sessionId, {
      attemptId: randomUUID(),
      kind: "retry",
      hold: holdOf(),
    });
    expect(lines.at(-1)).toMatchObject({
      view: { phase: "child", say: [{ ko: "새 말" }] },
    });
    await first.done;
    expect(await turnsOf(db, sessionId)).toMatchObject([
      { output: { say: ["새 말"] } },
    ]);
    expect(await callsOf(db, sessionId)).toHaveLength(2);
  });

  it("지난 부름을 가리키는 취소와 때에 맞지 않는 단추는 409 다", async () => {
    bench.fake.push(slow(["좋아요."]));
    const { done } = await startTurn();
    for (const body of [
      { kind: "cancel", hold: holdOf(2) },
      { kind: "skip", hold: holdOf() },
    ] as const) {
      const moved = await bench.move(sessionId, body);
      expect(moved.status).toBe(409);
      expect(await moved.json()).toMatchObject({
        code: "behind",
        view: { phase: "teacher" },
      });
    }
    await done;
    expect((await rowOf(db, sessionId)).turnNo).toBe(1);
  });

  it("AC-R3g '그냥 이어서 하기'는 응답 없는 차례 한 행을 남기고 아이의 차례로 간다", async () => {
    bench.fake.push(slow(["늦은 말"]));
    const { done } = await startTurn();
    await bench.move(sessionId, { kind: "cancel", hold: holdOf() });
    const moved = await bench.move(sessionId, { kind: "skip", hold: holdOf() });
    expect(await moved.json()).toMatchObject({
      view: { phase: "child", turn: 1 },
    });
    await done;
    expect(await turnsOf(db, sessionId)).toMatchObject([
      { turnNo: 1, noReply: "cancelled", output: null, timing: null },
    ]);
  });

  it("끝내기의 답이 닿지 않아 다시 눌러도 끝 종이가 온다", async () => {
    const end = { kind: "end", end: { lessonId: sessionId } } as const;
    const first = await (await bench.move(sessionId, end)).json();
    const again = await bench.move(sessionId, end);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(first);
  });
});

describe("AC-R3f 기다리는 동안 다른 자리에서 닫힘", () => {
  it.each([
    ["left", "aborted"],
    ["stale", "aborted"],
    ["moved", "aborted"],
    ["stale", "archived"],
  ] as const)(
    "%s 로 닫히고 세션이 %s 이면 늦은 응답이 완료로 바꾸지 않는다",
    async (why, status) => {
      bench.fake.push(slow(["늦은 말"], true));
      const { done } = await startTurn();
      await db.transaction(async (tx) => {
        await tx
          .update(sessions)
          .set({ status })
          .where(eq(sessions.id, sessionId));
        await closeTutorLesson(tx, { sessionId, why, at: NOW }, fakeKit);
      });
      const before = await rowOf(db, sessionId);
      await done;
      expect((await sessionOf(db, sessionId)).status).toBe(status);
      expect(await rowOf(db, sessionId)).toEqual(before);
      expect(before.closedAt).not.toBeNull();
      expect(await turnsOf(db, sessionId)).toMatchObject([{ noReply: why }]);
    },
  );

  it("세션만 중단되고 상태 행이 열려 있어도 응답을 적용하지 않는다", async () => {
    bench.fake.push(slow(["늦은 말"], true));
    const { done } = await startTurn();
    await db
      .update(sessions)
      .set({ status: "aborted" })
      .where(eq(sessions.id, sessionId));
    await done;
    expect((await sessionOf(db, sessionId)).status).toBe("aborted");
    expect(await turnsOf(db, sessionId)).toEqual([]);
  });

  it("닫힌 수업에 낸 답은 409 closed 다", async () => {
    await db.transaction((tx) =>
      closeTutorLesson(tx, { sessionId, why: "moved", at: NOW }, fakeKit),
    );
    const { response } = await bench.turn(sessionId, turnBody(sessionId));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "closed" });
    expect(bench.fake.requests).toHaveLength(0);
  });
});

describe("멈춘 서버와 저장 실패", () => {
  it("AC-R3d 표만 남은 부름은 시간이 지나면 '받지 못함'으로 읽히고, 다시 물으면 이어진다", async () => {
    // 부르던 서버가 죽은 것처럼, 첫째 거래까지만 간 상태를 만든다
    await bench.acceptOnly(sessionId, turnBody(sessionId));
    bench.clock.at = new Date(NOW.getTime() + ROUND_LOST_MS);
    expect(await (await bench.pulse(sessionId)).json()).toEqual({
      phase: "teacher",
      round: 1,
    });
    bench.clock.at = new Date(NOW.getTime() + ROUND_LOST_MS + 1);
    expect(await (await bench.pulse(sessionId)).json()).toEqual({
      phase: "stalled",
      round: 1,
    });
    // 신호는 아무것도 적지 않고, 상태를 읽는 요청이 적는다
    expect((await rowOf(db, sessionId)).phase).toBe("teacher");
    expect(await (await bench.open(sessionId)).json()).toMatchObject({
      view: { phase: "stalled", pending: { why: "restarted" } },
    });
    expect(await rowOf(db, sessionId)).toMatchObject({
      phase: "stalled",
      roundToken: null,
    });
    bench.fake.push(answerRule(["다시 왔어요."]));
    const lines = await bench.turnLines(sessionId, {
      attemptId: randomUUID(),
      kind: "retry",
      hold: holdOf(),
    });
    expect(lines.at(-1)).toMatchObject({ view: { phase: "child", turn: 1 } });
    expect(await turnsOf(db, sessionId)).toHaveLength(1);
  });

  it("AC-R3e 부르는 동안 편 뜻은 둘째 거래 뒤에도 남는다", async () => {
    bench.fake.push(slow(["좋아요."]));
    const { done } = await startTurn();
    const peek = { deskId: "d0", sentenceId: "s2", afterTurn: 1 };
    const noted = await bench.peek(sessionId, {
      lessonId: sessionId,
      peeks: [peek],
    });
    expect(noted.status).toBe(204);
    await done;
    expect(await rowOf(db, sessionId)).toMatchObject({
      phase: "child",
      turnNo: 1,
      peeks: [{ ...peek, at: NOW.getTime() }],
    });
  });

  it("AC-R3h 둘째 거래가 한 번 실패하면 같은 응답으로 다시 저장한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = benchOf(db, { failTransactions: [2] });
    broken.fake.push(answerRule(["좋아요."]));
    const lines = await broken.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({ t: "view", view: { phase: "child" } });
    expect(await turnsOf(db, sessionId)).toHaveLength(1);
    expect(broken.fake.requests).toHaveLength(1);
  });

  it("AC-R3h 두 번 실패하면 바로 '받지 못함' 화면을 보낸다. 호출은 한 번이다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = benchOf(db, { failTransactions: [2, 3] });
    broken.fake.push(answerRule(["좋아요."]));
    const lines = await broken.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({
      t: "error",
      view: { phase: "stalled", pending: { why: "failed" } },
    });
    expect((await rowOf(db, sessionId)).phase).toBe("stalled");
    expect(await turnsOf(db, sessionId)).toEqual([]);
    expect(broken.fake.requests).toHaveLength(1);
    expect(await callsOf(db, sessionId)).toHaveLength(1);
  });

  it("AC-R3h 저장은 되었는데 그 답을 받기 전에 끊기면, 다시 저장하지 않고 화면이 다시 읽는다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = benchOf(db, { dropTransactions: [2] });
    broken.fake.push(answerRule(["좋아요."]));
    const body = turnBody(sessionId);
    const lines = await broken.turnLines(sessionId, body);
    // 이미 옮긴 응답이라 버린 것과 같이 끝난다: 마지막 화면 줄도 error 줄도 없다
    expect(lines.filter((l) => l.t !== "say")).toMatchObject([
      { t: "view", view: { phase: "teacher" } },
    ]);
    expect(await (await broken.open(sessionId)).json()).toMatchObject({
      view: { phase: "child", turn: 1, say: [{ ko: "좋아요." }] },
    });
    expect(await turnsOf(db, sessionId)).toMatchObject([
      { turnNo: 1, clientAttemptId: body.attemptId, noReply: null },
    ]);
    expect(broken.fake.requests).toHaveLength(1);
    expect(await callsOf(db, sessionId)).toHaveLength(1);
  });

  it("'받지 못함'도 적지 못하면 화면 없는 error 줄이 오고, 신호로 다시 읽는다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = benchOf(db, { failTransactions: [2, 3, 4] });
    broken.fake.push(answerRule(["좋아요."]));
    const lines = await broken.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toEqual({ t: "error", view: null, isResting: false });
  });
});

describe("부르기의 실패", () => {
  it("첫 호출이 닿지 않으면 스스로 한 번 다시 보낸다", async () => {
    bench.fake.push({ reply: { kind: "network-error" }, times: 1 });
    bench.fake.push(answerRule(["좋아요."]));
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.map((l) => l.t).slice(0, 2)).toEqual(["view", "again"]);
    expect(lines.at(-1)).toMatchObject({ t: "view", view: { phase: "child" } });
    expect(bench.waits).toEqual([3000]);
    expect(await callsOf(db, sessionId)).toMatchObject([
      { status: "error", errorCode: "connection:cost_unknown" },
      { status: "success", errorCode: null },
    ]);
  });

  it("다시 보낸 것도 실패하면 입력을 보관한다. 세 번 보내지 않는다", async () => {
    bench.fake.push({ reply: { kind: "network-error" } });
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({
      t: "error",
      view: { phase: "stalled", pending: { why: "failed" } },
      isResting: false,
    });
    expect(bench.fake.requests).toHaveLength(2);
    const [status] = await db.select().from(aiStatus);
    expect(status).toMatchObject({ consecutiveFailures: 1, resting: false });
  });

  it("시간을 넘긴 호출도 한 번 다시 보내고, 또 넘기면 입력을 보관한다", async () => {
    const ofTimeout = eq(settings.key, "ai.timeout_seconds.tutor");
    const [was] = await db.select().from(settings).where(ofTimeout);
    await db.update(settings).set({ value: 1 }).where(ofTimeout);
    try {
      bench.fake.push({ reply: { kind: "hang" } });
      const lines = await bench.turnLines(sessionId, turnBody(sessionId));
      expect(lines.at(-1)).toMatchObject({
        t: "error",
        view: { phase: "stalled", pending: { why: "failed" } },
      });
    } finally {
      await db.update(settings).set({ value: was.value }).where(ofTimeout);
    }
    expect(bench.fake.requests).toHaveLength(2);
    expect(
      (await callsOf(db, sessionId)).map(({ errorCode }) => errorCode),
    ).toEqual(["timeout:cost_unknown", "timeout:cost_unknown"]);
  });

  it("말이 나오던 중에 끊기면 다시 보내지 않고, 값을 모른다고 적는다", async () => {
    const rule = answerRule(["하나", "둘"]);
    bench.fake.push({
      reply: { ...rule.reply, cutAfterChars: 14 } as typeof rule.reply,
    });
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({ t: "error" });
    expect(bench.fake.requests).toHaveLength(1);
    expect(await callsOf(db, sessionId)).toMatchObject([
      { status: "error", errorCode: "connection:cost_unknown" },
    ]);
  });

  it("말을 화면에 옮기다 던져도 응답은 끝까지 받아 저장하고, 실패로 세지 않는다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const clumsy = benchOf(db, {
      kit: {
        ...fakeKit,
        engine: {
          ...fakeEngine,
          linesOf: () => {
            throw new TypeError("말을 옮기지 못했다: 왜 울었어요?");
          },
        },
      },
    });
    clumsy.fake.push(answerRule(["하나", "둘"], { chunks: 20 }));
    const lines = await clumsy.turnLines(sessionId, turnBody(sessionId));
    expect(lines.map((l) => l.t)).toEqual(["view", "view"]);
    expect(lines.at(-1)).toMatchObject({
      view: { phase: "child", say: [{ ko: "하나" }, { ko: "둘" }] },
    });
    expect(await callsOf(db, sessionId)).toMatchObject([
      { status: "success", errorCode: null },
    ]);
    expect(await db.select().from(aiStatus)).toEqual([]);
    // 조각마다 되풀이해 적지 않고, 던진 글은 적지 않는다
    expect(error.mock.calls).toEqual([
      ["읽기 수업의 말 흘려보내기 실패(TypeError)"],
    ]);
  });

  describe("함수 한도", () => {
    it("다시 보내면 한도를 넘을 만큼 늦었으면 다시 보내지 않는다", async () => {
      bench.fake.push({ reply: { kind: "network-error" } });
      // 60초를 쓰고도 3 + 60 + 저장 10초가 남는다
      bench.onSend = () => bench.pass(60_000);
      await bench.turnLines(sessionId, turnBody(sessionId));
      expect(bench.fake.requests).toHaveLength(2);

      ({ sessionId } = await openLesson(db));
      bench.onSend = () => bench.pass(77_001);
      const lines = await bench.turnLines(sessionId, turnBody(sessionId));
      expect(lines.at(-1)).toMatchObject({
        t: "error",
        view: { phase: "stalled", pending: { why: "failed" } },
      });
      expect(bench.fake.requests).toHaveLength(3);
      expect(bench.waits).toEqual([3000]);
    });

    it("설정한 시간이 한도보다 길면, 저장할 시간을 남기고 부름을 끊는다", async () => {
      const ofTimeout = eq(settings.key, "ai.timeout_seconds.tutor");
      const [was] = await db.select().from(settings).where(ofTimeout);
      await db.update(settings).set({ value: 1000 }).where(ofTimeout);
      const slowKit = {
        ...fakeKit,
        engine: {
          ...fakeEngine,
          act: (...args: Parameters<typeof fakeEngine.act>) => {
            // 부르기 전에 이미 한도 가까이 왔다. 응답을 기다릴 시간은 0.2초 남았다
            late.pass(TURN_LIMIT_MS - SAVE_GRACE_MS - 200);
            return fakeEngine.act(...args);
          },
        },
      };
      const late: TutorBench = benchOf(db, { kit: slowKit });
      try {
        late.fake.push({ reply: { kind: "hang" } });
        const lines = await late.turnLines(sessionId, turnBody(sessionId));
        expect(lines.at(-1)).toMatchObject({
          t: "error",
          view: { phase: "stalled" },
        });
      } finally {
        await db.update(settings).set({ value: was.value }).where(ofTimeout);
      }
      expect(late.fake.requests).toHaveLength(1);
      expect(await callsOf(db, sessionId)).toMatchObject([
        { errorCode: "timeout:cost_unknown" },
      ]);
    });
  });

  it("다시 보내기 전에 취소했으면 다시 보내지 않는다", async () => {
    bench.fake.push({ reply: { kind: "network-error" }, times: 1 });
    bench.fake.push(answerRule(["좋아요."]));
    bench.onWait = async () => {
      await bench.move(sessionId, { kind: "cancel", hold: holdOf() });
    };
    await bench.turnLines(sessionId, turnBody(sessionId));
    expect(bench.fake.requests).toHaveLength(1);
    expect((await rowOf(db, sessionId)).phase).toBe("stalled");
  });

  it("읽을 수 없는 응답은 입력을 보관하고 검증 실패로 적는다", async () => {
    bench.fake.push(answerRule(5 as never));
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({
      t: "error",
      view: { phase: "stalled", pending: { why: "invalid" } },
    });
    const [call] = await callsOf(db, sessionId);
    expect(call).toMatchObject({
      status: "validation_failed",
      errorCode: "say",
    });
    expect(Number(call.costUsd)).toBeGreaterThan(0);
  });

  it("AI 가 쉬는 중이면 부르지 않고, 낸 답을 보관한 화면과 쉬는 표시를 보낸다", async () => {
    await db.insert(aiStatus).values({
      id: 1,
      resting: true,
      reason: "account",
      startedAt: NOW,
      nextCheckAt: new Date(NOW.getTime() + 3_600_000),
    });
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({
      t: "error",
      isResting: true,
      view: { phase: "stalled" },
    });
    expect(bench.fake.requests).toHaveLength(0);
    expect(await callsOf(db, sessionId)).toEqual([]);
    expect(await (await bench.open(sessionId)).json()).toMatchObject({
      isResting: true,
    });
  });
});

describe("AC-R9 빠른 출력", () => {
  const usage = { input_tokens: 1000, output_tokens: 1000 };
  const costs = async () =>
    (await callsOf(db, sessionId)).map(({ speed, costUsd, status }) => ({
      speed,
      costUsd: Number(costUsd),
      status,
    }));

  it("빠른 출력으로 나온 호출은 보통의 두 배로 적힌다", async () => {
    bench.fake.push(answerRule(["하나"], { usage, speed: "fast" }));
    await bench.turnLines(sessionId, turnBody(sessionId));
    expect(bench.fake.requests[0].body).toMatchObject({ speed: "fast" });
    await db
      .update(tutorLessons)
      .set({ speed: "standard" })
      .where(eq(tutorLessons.sessionId, sessionId));
    bench.fake.push(answerRule(["둘"], { usage, speed: "standard" }));
    await bench.turnLines(
      sessionId,
      turnBody(sessionId, { turn: 2, deskId: "d1" }),
    );
    expect(bench.fake.requests[1].body).not.toHaveProperty("speed");
    const [fast, usual] = await costs();
    expect([fast.speed, usual.speed]).toEqual(["fast", "standard"]);
    expect(usual.costUsd).toBeGreaterThan(0);
    expect(fast.costUsd).toBeCloseTo(usual.costUsd * 2, 6);
  });

  it.each([429, 529])(
    "%i 로 거절되면 그 수업 내내 보통 속도이고, 실패로 세지 않는다",
    async (status) => {
      bench.fake.push({
        reply: {
          kind: "error",
          status,
          body: errorBody(status, "overloaded_error", "busy"),
        },
        times: 1,
      });
      bench.fake.push(
        answerRule(["하나"], { usage, speed: "standard", times: 2 }),
      );
      const lines = await bench.turnLines(sessionId, turnBody(sessionId));
      expect(lines.at(-1)).toMatchObject({ view: { phase: "child" } });
      // 쉬지 않고 바로 보낸다. 화면에도 '다시 물어보고 있어요'가 나오지 않는다
      expect(bench.waits).toEqual([]);
      expect(lines.map((l) => l.t)).not.toContain("again");
      expect((await rowOf(db, sessionId)).speed).toBe("standard");
      await bench.turnLines(
        sessionId,
        turnBody(sessionId, { turn: 2, deskId: "d1" }),
      );
      expect(
        bench.fake.requests.map((r) => (r.body as { speed?: string }).speed),
      ).toEqual(["fast", undefined, undefined]);
      const [refused, usual] = await costs();
      expect(refused).toMatchObject({ costUsd: 0, status: "error" });
      expect(usual.speed).toBe("standard");
      const [note] = await db.select().from(aiStatus);
      expect(note?.consecutiveFailures ?? 0).toBe(0);
    },
  );

  const refuse = (status: number, times?: number) =>
    bench.fake.push({
      reply: {
        kind: "error",
        status,
        body: errorBody(status, "some_error", "no"),
      },
      ...(times === undefined ? {} : { times }),
    });
  const speeds = () =>
    bench.fake.requests.map((r) => (r.body as { speed?: string }).speed);
  const codes = async () =>
    (await callsOf(db, sessionId)).map(({ errorCode }) => errorCode);

  it("속도만 내린 것은 다시 보내기에 세지 않는다. 그 뒤의 실패에도 한 번 다시 보낸다", async () => {
    refuse(429, 1);
    refuse(500, 1);
    bench.fake.push(answerRule(["하나"], { speed: "standard" }));
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({ view: { phase: "child" } });
    expect(speeds()).toEqual(["fast", undefined, undefined]);
    expect(bench.waits).toEqual([3000]);
  });

  it("거절된 뒤의 실패는 한 번만 다시 보낸다. 모두 세 번이 가장 많다", async () => {
    refuse(429, 1);
    refuse(500);
    await bench.turnLines(sessionId, turnBody(sessionId));
    expect(speeds()).toEqual(["fast", undefined, undefined]);
    expect((await db.select().from(aiStatus))[0].consecutiveFailures).toBe(1);
  });

  it.each([400, 402, 403])(
    "빠른 출력이 %i 로 거절되어도 보통 속도로 되면, 쉬는 중으로 가지 않고 그 수업은 보통 속도다",
    async (status) => {
      refuse(status, 1);
      bench.fake.push(answerRule(["하나"], { speed: "standard" }));
      const lines = await bench.turnLines(sessionId, turnBody(sessionId));
      expect(lines.at(-1)).toMatchObject({ view: { phase: "child" } });
      expect(speeds()).toEqual(["fast", undefined]);
      expect(bench.waits).toEqual([]);
      expect((await rowOf(db, sessionId)).speed).toBe("standard");
      expect(await db.select().from(aiStatus)).toEqual([]);
    },
  );

  it("보통 속도로도 403 이면 쉬는 중으로 가고, 이 수업의 속도는 그대로 둔다", async () => {
    refuse(403);
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({ t: "error", isResting: true });
    expect(speeds()).toEqual(["fast", undefined]);
    expect(await codes()).toEqual(["account:403", "account:403"]);
    expect((await rowOf(db, sessionId)).speed).toBe("fast");
    expect(await db.select().from(aiStatus)).toMatchObject([
      { resting: true, reason: "account" },
    ]);
  });

  it("인증 오류(401)와 지출 한도는 속도와 관계없어 바로 쉬는 중으로 간다", async () => {
    refuse(401);
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({ t: "error", isResting: true });
    expect(speeds()).toEqual(["fast"]);

    for (const which of ["workspace", "tier"] as const) {
      bench = benchOf(db);
      ({ sessionId } = await openLesson(db));
      bench.fake.push({ reply: { kind: "error", ...consoleLimitBody(which) } });
      await bench.turnLines(sessionId, turnBody(sessionId));
      expect(speeds()).toEqual(["fast"]);
      expect(await db.select().from(aiStatus)).toMatchObject([
        { resting: true, reason: "console_limit" },
      ]);
    }
  });

  it("거절된 사이에 취소했으면 보통 속도로 보내지 않고, 쉬는 중으로도 가지 않는다", async () => {
    refuse(403);
    bench.onSend = () =>
      bench.move(sessionId, { kind: "cancel", hold: holdOf() });
    await bench.turnLines(sessionId, turnBody(sessionId));
    expect(speeds()).toEqual(["fast"]);
    expect((await rowOf(db, sessionId)).phase).toBe("stalled");
    expect(await db.select().from(aiStatus)).toEqual([]);
  });

  it("말이 나오던 중의 과부하도 속도를 내리고, 그 차례는 보관하며, 실패로 세지 않는다", async () => {
    const rule = answerRule(["하나", "둘"]);
    bench.fake.push({
      reply: { ...rule.reply, errorAfterChars: 14 } as typeof rule.reply,
    });
    const lines = await bench.turnLines(sessionId, turnBody(sessionId));
    expect(lines.at(-1)).toMatchObject({ t: "error" });
    expect(bench.fake.requests).toHaveLength(1);
    expect((await rowOf(db, sessionId)).speed).toBe("standard");
    const [note] = await db.select().from(aiStatus);
    expect(note?.consecutiveFailures ?? 0).toBe(0);
  });

  it("보내는 본문에 대체 모델이 없고 앞부분을 캐시로 건다", async () => {
    bench.fake.push(answerRule(["하나"]));
    await bench.turnLines(sessionId, turnBody(sessionId));
    const [{ body, headers }] = bench.fake.requests;
    expect(body).toMatchObject({
      model: "claude-opus-5-5",
      max_tokens: 8000,
      thinking: { type: "adaptive" },
      cache_control: { type: "ephemeral" },
      stream: true,
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    expect(body).not.toHaveProperty("fallbacks");
    expect(headers["anthropic-beta"]).not.toContain("fallback");
  });
});

describe("맺은 뒤", () => {
  /** 기본 수업을 맺은 수업. */
  async function finish() {
    bench.fake.push(answerRule(["잘했어요."], { done: true }));
    await bench.turnLines(sessionId, turnBody(sessionId));
  }

  it("맺은 때에 세션이 완료되고, 그 뒤의 질문도 같은 수업의 차례로 더해진다", async () => {
    await finish();
    const done = await sessionOf(db, sessionId);
    expect(done).toMatchObject({
      status: "completed",
      completedAt: NOW,
      learningDay: "2026-10-22",
      score: null,
    });
    bench.fake.push(answerRule(["더 볼까요?"], { done: true }));
    await bench.turnLines(
      sessionId,
      turnBody(sessionId, { turn: 2, deskId: "d1" }),
    );
    expect(await turnsOf(db, sessionId)).toMatchObject([
      { turnNo: 1, segment: "teach" },
      { turnNo: 2, segment: "ask" },
    ]);
    expect(await sessionOf(db, sessionId)).toEqual(done);
    expect((await rowOf(db, sessionId)).baseDoneAt).toEqual(NOW);
  });

  it("돌아온 때의 상태 읽기는 닫지 않고, 화면을 새로 열면 닫고 끝 종이를 준다", async () => {
    await finish();
    expect(await (await bench.open(sessionId)).json()).toMatchObject({
      view: { phase: "child" },
    });
    expect((await rowOf(db, sessionId)).closedAt).toBeNull();
    const entered = (await (
      await bench.open(sessionId, "?enter=1")
    ).json()) as TutorOpen;
    expect(entered.view.phase).toBe("closed");
    expect(await rowOf(db, sessionId)).toMatchObject({
      state: null,
      closedAt: NOW,
    });
    expect((await sessionOf(db, sessionId)).status).toBe("completed");
    // 또 열어도 같은 끝 종이다
    expect(await (await bench.open(sessionId, "?enter=1")).json()).toEqual(
      entered,
    );
  });

  it("맺은 뒤에 끝내도 완료를 지킨다", async () => {
    await finish();
    await bench.move(sessionId, { kind: "end", end: { lessonId: sessionId } });
    expect((await sessionOf(db, sessionId)).status).toBe("completed");
  });

  it("맺기 전에 화면을 새로 열면 하던 수업이 그대로 보인다", async () => {
    expect(
      await (await bench.open(sessionId, "?enter=1")).json(),
    ).toMatchObject({ view: { phase: "child", resumed: false } });
    expect((await rowOf(db, sessionId)).closedAt).toBeNull();
  });
});

describe("받지 않는 요청", () => {
  /** 집에 아이를 하나 더한다. 이 기기의 지금 아이는 처음 아이다. */
  async function addSibling() {
    const [first] = await db.select().from(profiles);
    const [sibling] = await db
      .insert(profiles)
      .values({ ...first, id: randomUUID() })
      .returning({ id: profiles.id });
    pick(first.id);
    return { first, sibling };
  }

  it("다른 아이의 수업과 없는 수업과 꼴이 어긋난 id 는 모두 404 missing 이다", async () => {
    const { sibling: stranger } = await addSibling();
    await db
      .update(sessions)
      .set({ profileId: stranger.id })
      .where(eq(sessions.id, sessionId));
    await db
      .update(tutorLessons)
      .set({ profileId: stranger.id })
      .where(eq(tutorLessons.sessionId, sessionId));
    for (const id of [sessionId, randomUUID(), "abc"]) {
      const { response } = await bench.turn(id, turnBody(id));
      const others = [
        response,
        await bench.open(id),
        await bench.pulse(id),
        await bench.move(id, { kind: "end", end: { lessonId: id } }),
        await bench.peek(id, { lessonId: id, peeks: [] }),
      ];
      for (const answer of others) {
        expect(answer.status).toBe(404);
        expect(await answer.json()).toMatchObject({ code: "missing" });
      }
    }
    expect((await rowOf(db, sessionId)).phase).toBe("child");
  });

  it("AC-K10 형제가 둘이어도 수업을 연 아이의 기기에서만 이어지고, 호출은 그 아이의 것으로 남는다", async () => {
    const { first, sibling } = await addSibling();
    pick(sibling.id);
    expect((await bench.open(sessionId)).status).toBe(404);
    expect(
      (await bench.turn(sessionId, turnBody(sessionId))).response.status,
    ).toBe(404);
    expect(await callsOf(db, sessionId)).toHaveLength(0);

    pick(first.id);
    bench.fake.push(answerRule(["좋아요."]));
    const { response, done } = await bench.turn(sessionId, turnBody(sessionId));
    // 응답을 내보낸 뒤에는 쿠키를 읽을 수 없다
    jar.closed = true;
    await linesOf(response);
    await done;
    const calls = await callsOf(db, sessionId);
    expect(calls.map((call) => call.profileId)).toEqual([first.id]);
  });

  it("다른 곳에서 온 요청은 403, 큰 본문은 413, 읽을 수 없는 본문은 400 이다", async () => {
    const strange = { origin: "https://other.example" };
    expect(
      (await bench.turn(sessionId, turnBody(sessionId), strange)).response
        .status,
    ).toBe(403);
    expect((await bench.open(sessionId, "", strange)).status).toBe(403);
    expect(
      (await bench.open(sessionId, "", { "sec-fetch-site": "cross-site" }))
        .status,
    ).toBe(403);
    const long = turnBody(sessionId, { text: "가".repeat(70_000) });
    expect((await bench.turn(sessionId, long)).response.status).toBe(413);
    expect((await bench.turn(sessionId, "{" as never)).response.status).toBe(
      400,
    );
    expect(
      (await bench.turn(sessionId, { kind: "act" } as never)).response.status,
    ).toBe(400);
    expect((await rowOf(db, sessionId)).phase).toBe("child");
  });

  it("다른 수업의 id 가 든 입력과, 다른 수업에서 쓴 시도 id 는 400 이다", async () => {
    const wrong = turnBody(sessionId, { lessonId: randomUUID() });
    expect((await bench.turn(sessionId, wrong)).response.status).toBe(400);
    bench.fake.push(answerRule(["좋아요."]));
    const used = turnBody(sessionId);
    await bench.turnLines(sessionId, used);
    await bench.move(sessionId, { kind: "end", end: { lessonId: sessionId } });
    const next = await bench.openNext(sessionId);
    const { response } = await bench.turn(
      next,
      turnBody(next, {}, used.attemptId),
    );
    expect(response.status).toBe(400);
  });

  it("판이 달라진 하던 수업은 409 version 이고, 세션은 중단되고 낸 답은 남는다", async () => {
    await bench.acceptOnly(sessionId, turnBody(sessionId));
    const after = benchOf(db, { kit: nextKit });
    const { response } = await after.turn(sessionId, turnBody(sessionId));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      code: "version",
      whyKo: "이 수업은 이어서 할 수 없어요. 다시 시작해요",
    });
    expect((await sessionOf(db, sessionId)).status).toBe("aborted");
    expect(await turnsOf(db, sessionId)).toMatchObject([
      { noReply: "version" },
    ]);
    // 다시 열어도 같은 답이다
    expect(await (await after.open(sessionId)).json()).toMatchObject({
      code: "version",
    });
  });
});

describe("줄의 꼴", () => {
  it("한 줄에 JSON 하나이고, 캐시하지 않는다", async () => {
    bench.fake.push(answerRule(["좋아요."]));
    const { response, done } = await bench.turn(sessionId, turnBody(sessionId));
    expect(response.headers.get("content-type")).toContain(
      "application/x-ndjson",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    await done;
    expect(text.endsWith("\n")).toBe(true);
    const lines = text.trim().split("\n");
    expect(lines.map((l) => (JSON.parse(l) as TutorLine).t).at(-1)).toBe(
      "view",
    );
  });
});
