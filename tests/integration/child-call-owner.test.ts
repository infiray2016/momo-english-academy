// AI 호출과 비용은 부른 아이의 것으로만 기록된다(여러 자녀 spec AC-K10). 두 아이의 기기가 번갈아 생각 꺼내기와 첨삭(응답 뒤에 도는 호출)을 부른다.
// AI 는 가짜이고 이름은 지어낸 값이다.
import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import { INPUT_VERSION } from "@/core/session/attempt";
import { aiCalls } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { messageBody } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  addAttempt,
  addChild,
  addSession,
  COMPOSITION_LEVEL,
  emptyHousehold,
  newDevice,
  pick,
  setupChildrenDb,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { harnessOf, NOW, type TalkDb, type TalkHarness } from "./talk-fixture";

const stage = vi.hoisted(() => ({
  db: undefined as unknown,
  client: undefined as unknown,
  after: [] as (() => unknown)[],
}));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: Promise<unknown> | (() => unknown)) => {
    stage.after.push(typeof task === "function" ? task : () => task);
  },
}));
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));
vi.mock("@/server/clock", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/clock")>()),
  now: () => new Date("2026-10-22T19:00:00+09:00"),
}));
vi.mock("@/server/ai/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/ai/client")>()),
  getAnthropicClient: () => stage.client,
}));

import { submitDraft, thinkoutNext } from "@/server/actions/writing";
import { createAnthropicClient } from "@/server/ai/client";
import { loadSessionView } from "@/server/session";

const DRAFT = "I have a dog. It is very small. We play every day. I love it.";
let talk: TalkDb;
let db: Db;
let h: TalkHarness;

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  await newDevice();
  await emptyHousehold(db);
  h = harnessOf(db);
  stage.client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: h.fake.fetch,
  });
  stage.after.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** 생각 꺼내기 답 하나. 쓴 토큰을 아이마다 달리해 비용이 누구 것인지 가른다. */
const think = (inputTokens: number) =>
  h.fake.push({
    reply: {
      kind: "message",
      body: messageBody({
        model: TEST_SETTINGS["ai.model.thinkout"].value,
        json: {
          question: "강아지와 무엇을 해요?",
          options: ["놀아요", "산책해요", "함께 자요"],
          done: false,
          summary: "",
          words: [],
          starters: [],
        },
        usage: { input_tokens: inputTokens, output_tokens: 10 },
      }),
    },
    times: 1,
  });
const feedback = (inputTokens: number) =>
  h.fake.push({
    reply: {
      kind: "message",
      body: messageBody({
        model: TEST_SETTINGS["ai.model.writing_feedback"].value,
        json: {
          praise: "강아지와 노는 모습을 잘 썼어요.",
          corrections: [],
          modelAnswer: "I have a small dog.",
          rubric: { task: 4, grammar: 3, vocabulary: 3 },
        },
        usage: { input_tokens: inputTokens, output_tokens: 10 },
      }),
    },
    times: 1,
  });

/** 쓰기 첫 세션과 그 활동 번호. */
async function draftSession(profileId: string) {
  pick(profileId);
  const id = await addSession(db, profileId, "writing", {
    level: COMPOSITION_LEVEL,
    writingPart: "draft",
  });
  const view = await loadSessionView({ sessionId: id }, { now: () => NOW });
  const kinds = view?.activities.map((a) => a.kind) ?? [];
  return {
    id,
    kinds,
    thinkNo: kinds.indexOf("thinkout") + 1,
    draftNo: kinds.indexOf("draft") + 1,
  };
}

const calls = async () =>
  (await db.select().from(aiCalls))
    .map((r) => ({
      of: r.profileId,
      on: r.sessionId,
      purpose: r.purpose,
      tokens: r.inputTokens,
      cost: Number(r.costUsd),
    }))
    .sort((a, b) => a.tokens - b.tokens);

it("AC-K10 두 아이가 번갈아 부른 AI 호출이 저마다 부른 아이와 그 수업의 것으로 기록되고, 비용이 섞이지 않는다", async () => {
  const start = { writing: COMPOSITION_LEVEL };
  const first = await addChild(db, {
    displayName: "하나",
    englishName: "Hana",
    startLevels: start,
  });
  const second = await addChild(db, {
    displayName: "두리",
    englishName: "Duri",
    startLevels: start,
  });
  const works = [
    { child: first, tokens: 1_000 },
    { child: second, tokens: 5_000 },
  ];
  const sessionsOf = [];
  for (const work of works)
    sessionsOf.push({ ...work, ...(await draftSession(work.child)) });

  // 생각 꺼내기: 첫째 → 둘째 (요청 안에서 도는 호출)
  for (const s of sessionsOf) {
    pick(s.child);
    think(s.tokens);
    expect(
      await thinkoutNext({
        sessionId: s.id,
        clientAttemptId: randomUUID(),
        activityNo: s.thinkNo,
        answer: null,
      }),
    ).toMatchObject({ ok: true });
  }
  // 초고: 둘이 다 낸 뒤에야 첨삭이 돈다. 마지막에 낸 아이의 쿠키가 남아 있어도 저마다 제 것이다
  for (const s of sessionsOf) {
    pick(s.child);
    for (const [i, kind] of s.kinds.entries())
      if (i + 1 !== s.draftNo)
        await addAttempt(db, s.id, i + 1, {
          v: INPUT_VERSION,
          kind,
          step: "final",
          ...(kind === "thinkout" ? { failed: true } : {}),
          ...(kind === "preview" ? { shownWords: [] } : {}),
        });
    expect(
      await submitDraft({
        sessionId: s.id,
        clientAttemptId: randomUUID(),
        activityNo: s.draftNo,
        text: DRAFT,
      }),
    ).toMatchObject({ ok: true });
  }
  jar.closed = true;
  for (const s of sessionsOf) feedback(s.tokens + 1);
  while (stage.after.length > 0) await stage.after.shift()?.();
  jar.closed = false;

  const made = await calls();
  expect(made.map(({ cost: _, ...rest }) => rest)).toEqual(
    sessionsOf.flatMap((s) => [
      { of: s.child, on: s.id, purpose: "thinkout", tokens: s.tokens },
      {
        of: s.child,
        on: s.id,
        purpose: "writing_feedback",
        tokens: s.tokens + 1,
      },
    ]),
  );
  for (const call of made) expect(call.cost).toBeGreaterThan(0);
});
