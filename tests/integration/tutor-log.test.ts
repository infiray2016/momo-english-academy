// 읽기 수업의 끝점에서 DB 오류가 났을 때, 아이가 쓴 글과 이름이 끝점 밖(던진 오류 · 서버 로그 · 응답)으로 나가지 않는다(AC-R12, 검토 task16 I-1).
// drizzle 의 질의 오류는 글에 매개변수를 싣는다. Next 는 던져진 오류를 그대로 로그에 찍는다.
import { inspect } from "node:util";
import { sql } from "drizzle-orm";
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
import type { Db } from "@/server/db";
import { closeTutorLesson } from "@/server/tutor/lesson-row";
import {
  DISPLAY_NAME,
  ENGLISH_NAME,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";
import {
  answerRule,
  benchOf,
  fakeKit,
  NOW,
  openLesson,
  rowOf,
  type TutorBench,
  turnBody,
} from "./tutor-fixture";

const SAID = "강아지가 불쌍해서 울었어요";
const SECRETS = [SAID, ENGLISH_NAME, DISPLAY_NAME];
const LEVELS = ["error", "warn", "info", "log", "debug"] as const;

let bed: TalkDb;
let db: Db;
let bench: TutorBench;
let sessionId: string;
/** 서버 로그에 찍힌 것. */
let logged: unknown[];

beforeAll(async () => {
  bed = await setupTalkDb();
  db = bed.db;
  await db.execute(
    sql.raw(
      "create function refuse_write() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$",
    ),
  );
});
afterAll(() => bed.testDb.drop());
beforeEach(async () => {
  bench = benchOf(db);
  ({ sessionId } = await openLesson(db));
  logged = [];
  for (const level of LEVELS)
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logged.push(...args);
    });
});
afterEach(() => vi.restoreAllMocks());

/** 오류의 글 · 까닭 · 부른 자리와 거기에 붙은 칸을 모두 편 글. */
function everythingOf(value: unknown): string {
  const parts = [inspect(value, { depth: null, showHidden: true })];
  for (
    let error = value;
    error instanceof Error;
    error = (error as { cause?: unknown }).cause
  )
    parts.push(error.message, error.stack ?? "", JSON.stringify(error));
  return parts.join("\n");
}

/** run 이 도는 동안에만 이 표에 적는 일을 실패시킨다. */
async function whileRefused<T>(
  when: "update on tutor_lessons" | "insert on tutor_turns",
  run: () => Promise<T>,
): Promise<T> {
  const table = when.split(" ").at(-1);
  await db.execute(
    sql.raw(
      `create trigger refuse_write before ${when} for each row execute function refuse_write()`,
    ),
  );
  try {
    return await run();
  } finally {
    await db.execute(sql.raw(`drop trigger refuse_write on ${table}`));
  }
}
/** run 이 도는 동안에만 이 표를 읽을 수 없게 한다. */
async function whileMissing<T>(
  table: "vocab" | "profiles" | "tutor_lessons",
  run: () => Promise<T>,
): Promise<T> {
  await db.execute(sql.raw(`alter table ${table} rename to hidden_table`));
  try {
    return await run();
  } finally {
    await db.execute(sql.raw(`alter table hidden_table rename to ${table}`));
  }
}

/** 이것들과 서버 로그 어디에도 아이의 것이 없고, 무엇이 났는지는 이름과 Postgres 코드로 남는다. */
function expectNoSecret(...outside: unknown[]) {
  const all = [...outside, ...logged].map(everythingOf).join("\n");
  for (const secret of [...SECRETS, "params:"])
    expect(all).not.toContain(secret);
  expect(logged[0]).toMatch(/^읽기 수업 .*실패\(.*Error [0-9A-Z]{5}\)$/);
}
/** 던지지 않고, 화면이 '서버 안의 오류'로 아는 500 을 준다. */
async function expectQuiet(answer: Promise<Response>) {
  const thrown: unknown[] = [];
  const response = await answer.catch((error: unknown) => {
    thrown.push(error);
    return null;
  });
  const text = response ? await response.text() : "";
  expectNoSecret(...thrown, text);
  expect(thrown).toEqual([]);
  expect(response?.status).toBe(500);
  expect(response?.headers.get("cache-control")).toBe("no-store");
  expect(JSON.parse(text)).toEqual({ code: null });
}
const answerOf = async (
  turned: ReturnType<TutorBench["turn"]>,
): Promise<Response> => {
  const { response, done } = await turned;
  expect(done).toBeNull();
  return response;
};
const say = (over: Parameters<typeof turnBody>[1] = {}) =>
  turnBody(sessionId, { text: SAID, ...over });

describe("AC-R12 DB 오류가 나도 아이의 것은 밖으로 나가지 않는다", () => {
  it("답을 받은 상태를 저장하지 못한 때. 다시 보내면 이어진다", async () => {
    await whileRefused("update on tutor_lessons", () =>
      expectQuiet(answerOf(bench.turn(sessionId, say()))),
    );
    expect(bench.fake.requests).toHaveLength(0);
    bench.fake.push(answerRule(["좋아요."]));
    expect((await bench.turnLines(sessionId, say())).at(-1)).toMatchObject({
      view: { phase: "child", turn: 1 },
    });
  });

  it("끝내기에서 보관한 답을 넣지 못한 때. 다시 누르면 끝난다", async () => {
    await bench.acceptOnly(sessionId, say());
    const end = () =>
      bench.move(sessionId, { kind: "end", end: { lessonId: sessionId } });
    await whileRefused("insert on tutor_turns", () => expectQuiet(end()));
    expect((await rowOf(db, sessionId)).closedAt).toBeNull();
    expect((await end()).status).toBe(200);
  });

  it.each(["insert on tutor_turns", "update on tutor_lessons"] as const)(
    "끝점 밖(목록 읽기 · 수업 시작 · 단계 바꾸기)에서 닫다가 실패한 때(%s)",
    async (when) => {
      await bench.acceptOnly(sessionId, say());
      const error = await whileRefused(when, () =>
        db
          .transaction((tx) =>
            closeTutorLesson(tx, { sessionId, why: "stale", at: NOW }, fakeKit),
          )
          .catch((thrown: unknown) => thrown),
      );
      expect(error).toBeInstanceOf(Error);
      expectNoSecret(error);
      expect((await rowOf(db, sessionId)).closedAt).toBeNull();
    },
  );

  it("이름을 가릴 낱말을 읽지 못한 때", async () => {
    await whileMissing("vocab", () =>
      expectQuiet(answerOf(bench.turn(sessionId, say()))),
    );
    expect((await rowOf(db, sessionId)).phase).toBe("child");
  });

  it.each([
    ["상태", () => bench.open(sessionId)],
    ["신호", () => bench.pulse(sessionId)],
    [
      "뜻 열람",
      () => bench.peek(sessionId, { lessonId: sessionId, peeks: [] }),
    ],
  ])("%s 의 질의가 실패한 때", async (_name, ask) => {
    await whileMissing("tutor_lessons", () => expectQuiet(ask()));
  });
});
