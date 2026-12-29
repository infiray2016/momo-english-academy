// 고치기 전의 이름도 Claude 로 보내지 않는다(13절 C361). 이름을 고치는 실제 서버 함수로 고친 뒤, 가짜 Anthropic 이 받은 요청 본문을 본다.
// 회화와 AI 읽기 수업의 몫은 talk-name-context · tutor-name 에 있다. 이름은 지어낸 값이다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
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
import { profiles } from "@/db/schema/learning";
import { settings, settingsHistory } from "@/db/schema/operations";
import {
  type AiDeps,
  checkWriting,
  evaluateSpeaking,
  thinkoutTurn,
  writeFeedback,
} from "@/server/ai";
import { createAnthropicClient } from "@/server/ai/client";
import { maskerFor } from "@/server/ai/run";
import type { Db } from "@/server/db";
import { editChild } from "@/server/parent/child-info";
import { saveNicknameFor } from "@/server/teacher";
import {
  createFakeAnthropic,
  type FakeRule,
} from "../fixtures/ai/fake-anthropic";
import {
  SAMPLE_FORBIDDEN,
  speakingAnswerSample,
  thinkoutSample,
  WRITING_CHECK_SAMPLE,
  writingFeedbackSample,
} from "../fixtures/ai/sample-inputs";
import { addChild, emptyHousehold, setupChildrenDb } from "./children-fixture";
import type { TalkDb } from "./talk-fixture";

const KEY = "profile.former_names";

let talk: TalkDb;
let db: Db;
let first: string;
let second: string;
let errors: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  await emptyHousehold(db);
  const startLevels = { reading: 1 };
  first = await addChild(db, {
    displayName: "하나",
    englishName: "Hana",
    startLevels,
  });
  second = await addChild(db, {
    displayName: "나두리",
    englishName: "Duri",
    startLevels,
    order: 1,
  });
  // 아이 둘의 아바타가 같으면 이름만 고쳐도 겹침으로 거절된다
  await db
    .update(profiles)
    .set({ avatar: "sky" })
    .where(eq(profiles.id, second));
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const formerRows = (profileId: string) =>
  db
    .select({ value: settings.value, scope: settings.scope })
    .from(settings)
    .where(and(eq(settings.key, KEY), eq(settings.profileId, profileId)));
const formerOf = async (profileId: string) =>
  (await formerRows(profileId))[0]?.value;
const edit = async (childId: string, next: Record<string, unknown>) =>
  expect(await editChild({ childId, ...next }, { db })).toEqual({ ok: true });
const rename = async (profileId: string, nickname: string) =>
  expect(await saveNicknameFor({ db, profileId }, nickname)).toMatchObject({
    ok: true,
  });
const hide = async (profileId: string, text: string) =>
  (await maskerFor(db, profileId, []))(text).text;

describe("앞의 이름을 더한다(AC-K9)", () => {
  it("AC-K9 한글 이름 · 영어 이름 · 닉네임을 고치거나 지우면 그 아이의 행 하나에 쌓이고, 바뀌지 않은 칸은 더하지 않는다", async () => {
    await edit(second, { avatar: "pink" });
    await edit(second, { displayName: "나두리", englishName: "Duri" });
    await rename(second, "Bori");
    expect(await formerRows(second)).toEqual([]);

    await edit(second, { displayName: "나새별", englishName: "Saebyeol" });
    await rename(second, "");
    await edit(second, { englishName: "Sora" });
    expect(await formerRows(second)).toEqual([
      { value: ["나두리", "Duri", "Bori", "Saebyeol"], scope: "profile" },
    ]);
    expect(await formerRows(first)).toEqual([]);
    // 이름이 바꾼 기록에 되풀이해 쌓이지 않는다
    expect(await db.$count(settingsHistory, eq(settingsHistory.key, KEY))).toBe(
      0,
    );
  });

  it("AC-K9 앞 이름으로 되돌렸다가 다시 고쳐도 겹치지 않고 모두 가린다", async () => {
    for (const englishName of ["Bomi", "Duri", "Sora"])
      await edit(second, { englishName });
    expect(await formerOf(second)).toEqual(["Duri", "Bomi"]);
    expect(await hide(second, "Duri, Bomi and Sora")).toBe(
      "{NAME}, {NAME} and {NAME}",
    );
  });

  it("AC-K9 이름과 닉네임을 함께 고쳐도 앞의 값이 하나도 빠지지 않는다", async () => {
    await rename(second, "Bori");
    await Promise.all([
      edit(second, { displayName: "나새별", englishName: "Saebyeol" }),
      rename(second, "Sora"),
    ]);
    expect([...((await formerOf(second)) as string[])].sort()).toEqual(
      ["Bori", "Duri", "나두리"].sort(),
    );
  });

  it("AC-K9 앞 이름을 적지 못하면 이름도 바뀌지 않고, 로그에 이름이 없다", async () => {
    await db.insert(settings).values({
      key: KEY,
      scope: "profile",
      profileId: second,
      value: "틀린 꼴",
      version: 1,
    });
    expect(
      await editChild({ childId: second, englishName: "Sora" }, { db }),
    ).toEqual({ ok: false, reason: "unavailable" });
    const [row] = await db
      .select({ englishName: profiles.englishName })
      .from(profiles)
      .where(eq(profiles.id, second));
    expect(row).toEqual({ englishName: "Duri" });
    expect(errors.mock.calls.flat().join()).not.toMatch(/Sora|Duri|두리/);
  });
});

describe("앞의 이름을 가린다(AC-N4)", () => {
  const SAMPLES = join(process.cwd(), "tests/fixtures/ai/samples");
  const answer = (id: string): FakeRule => {
    const { title, response } = JSON.parse(
      readFileSync(join(SAMPLES, `${id}.json`), "utf8"),
    );
    return {
      when: { purpose: title },
      reply: { kind: "message", body: response.body },
      times: 1,
    };
  };

  /** 앞 이름이 든 아이의 글을 네 호출로 보내고, 가짜 Anthropic 이 받은 본문을 돌려준다. */
  async function bodiesWith(text: string): Promise<string[]> {
    const fake = createFakeAnthropic(
      [
        "writing_check.ok",
        "writing_feedback.ok",
        "speaking_eval.answer.ok",
        "thinkout.ok",
      ].map(answer),
    );
    const client = createAnthropicClient({
      env: { ANTHROPIC_API_KEY: "test-key" },
      fetch: fake.fetch,
    });
    const deps: AiDeps = {
      db,
      clock: () => new Date(),
      client: () => client,
      lists: () => ({ forbidden: SAMPLE_FORBIDDEN }),
    };
    const ctx = (level: number) => ({
      profileId: second,
      sessionId: null,
      level,
    });
    await checkWriting(
      { ...WRITING_CHECK_SAMPLE, sentences: [text, text, text] },
      ctx(4),
      deps,
    );
    await writeFeedback(
      writingFeedbackSample(6, { draft: text, thinkoutSummary: text }),
      ctx(6),
      deps,
    );
    await evaluateSpeaking(
      { mode: "answer", ...speakingAnswerSample(4, { transcript: text }) },
      ctx(4),
      deps,
    );
    const sample = thinkoutSample(2);
    await thinkoutTurn(
      {
        ...sample,
        history: sample.history.map((h) => ({ ...h, answer: text })),
      },
      ctx(6),
      deps,
    );
    return fake.requests.map((r) => r.bodyText);
  }

  it("AC-N4 두 번 고치고 닉네임을 지운 뒤에도 앞 이름은 쓰기 확인 · 첨삭 · 말하기 평가 · 생각 꺼내기의 요청에 없다", async () => {
    await rename(second, "Bori");
    await edit(second, { displayName: "나새별", englishName: "Saebyeol" });
    await edit(second, { displayName: "나소라", englishName: "Sora" });
    await rename(second, "");
    const bodies = await bodiesWith(
      "I am Duri. 나는 두리, 새별. Saebyeol and bori like Sora.",
    );
    expect(bodies).toHaveLength(4);
    for (const body of bodies) {
      expect(body).toContain(
        "I am {NAME}. 나는 {NAME}, {NAME}. {NAME} and {NAME} like {NAME}.",
      );
      expect(body).not.toMatch(/duri|bori|saebyeol|sora|두리|새별|소라/i);
    }
  });

  it("AC-N4 형제의 앞 이름은 섞이지 않는다", async () => {
    await edit(second, { displayName: "나새별", englishName: "Saebyeol" });
    await edit(first, { englishName: "Bomi" });
    expect(await formerOf(first)).toEqual(["Hana"]);
    expect(await hide(first, "Duri and Hana")).toBe("Duri and {NAME}");
    expect(await hide(second, "Duri and Hana")).toBe("{NAME} and Hana");
  });

  it("AC-N4 설정이 아직 DB 에 없어도 이름을 고칠 수 있고 가림이 된다", async () => {
    const kept = await db.select().from(settings).where(eq(settings.key, KEY));
    await db.delete(settings).where(eq(settings.key, KEY));
    try {
      expect(await hide(second, "I am Duri.")).toBe("I am {NAME}.");
      await edit(second, { englishName: "Sora" });
      expect(await hide(second, "Duri and Sora")).toBe("{NAME} and {NAME}");
    } finally {
      if (kept.length > 0) await db.insert(settings).values(kept);
    }
  });
});
