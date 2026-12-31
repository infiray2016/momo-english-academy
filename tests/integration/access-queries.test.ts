// 바깥 호출(Google · Claude) 앞에서 접근을 확인하는 질의의 수와 차례(다른 가족 13절 C366, plan 위험 5 — 회화의 첫 소리를 늦추지 않는다). 목소리 한
// 문장은 가족과 세션의 주인을 한 질의로 읽고, 회화와 읽기 수업의 끝점은 가족을 한 번만 읽는다. 이름은 지어낸 값이다.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";
import { families } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import {
  addChild,
  addSession,
  emptyHousehold,
  newDevice,
  setupChildrenDb,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import {
  harnessOf,
  lessonTurnRule,
  NOW,
  setHouseholdSetting,
  type TalkDb,
} from "./talk-fixture";

const stage = vi.hoisted(() => ({
  db: undefined as unknown,
  client: undefined as unknown,
  after: [] as (() => unknown)[],
}));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  unauthorized: () => {
    throw new Error("401");
  },
  forbidden: () => {
    throw new Error("403");
  },
}));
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
  now: () => NOW,
}));
vi.mock("@/server/ai/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/ai/client")>()),
  getAnthropicClient: () => stage.client,
}));

import { POST as koHelp } from "@/app/api/talk/ko-help/route";
import { POST as talkTurn } from "@/app/api/talk/turn/route";
import { POST as ttsSpeak } from "@/app/api/tts/speak/route";
import { GET as tutorOpen } from "@/app/api/tutor/[sessionId]/route";
import type { AccessFamily, CurrentFamily } from "@/server/access/family";
import { requireAccess } from "@/server/access/guard";
import { loadTalkLessonView } from "@/server/actions/conversation";
import { createAnthropicClient } from "@/server/ai/client";

/** 보낸 차례대로: 읽은 표가 families 면 'family', 다른 질의는 'query', 바깥 호출은 그 이름. 거래 안의 질의는 거래 하나로 센다. */
const log: string[] = [];
const WRITES = ["insert", "update", "delete", "execute", "transaction"];
const counted = (db: Db): unknown =>
  new Proxy(db, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      if (key === "select")
        return (...args: Parameters<Db["select"]>) => {
          const query = target.select(...args);
          return {
            from: (table: Parameters<typeof query.from>[0]) => {
              log.push((table as unknown) === families ? "family" : "query");
              return query.from(table);
            },
          };
        };
      if (WRITES.includes(String(key)))
        return (...args: unknown[]) => {
          log.push("query");
          return value.apply(target, args);
        };
      return value.bind(target);
    },
  });
const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { origin: "http://localhost", host: "localhost" },
    body: JSON.stringify(body),
  }) as NextRequest;
async function runAfter(): Promise<void> {
  while (stage.after.length > 0) await stage.after.shift()?.();
}

let talk: TalkDb;
let db: Db;
let child = "";
const google = createFakeGoogle();

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = counted(db);
  await setHouseholdSetting(db, "talk.lead_mode", "app");
  vi.stubEnv("GOOGLE_TTS_KEY", google.credentialsJson);
  vi.stubGlobal("fetch", (...args: Parameters<typeof google.fetch>) => {
    log.push("google");
    return google.fetch(...args);
  });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await talk?.testDb.drop();
});
beforeEach(async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  await newDevice();
  await emptyHousehold(db);
  await db
    .update(families)
    .set({ status: "active", codeGeneration: 1 })
    .where(eq(families.isHome, true));
  child = await addChild(db, {
    displayName: "하나",
    englishName: "Hana",
    startLevels: { talk: 1 },
  });
  log.length = 0;
});

const speak = (sessionId: string) =>
  ttsSpeak(
    post("/api/tts/speak", {
      text: "Hello!",
      use: "teacher_en",
      lang: "en-US",
      teacher: "mina",
      rate: 1,
      kind: "made",
      sessionId,
    }),
  );

describe("목소리 한 문장", () => {
  it("설정이 메모리에 있으면 Google 앞의 질의는 하나다. 접근 확인이 언제나 먼저다", async () => {
    const id = await addSession(db, child, "talk", {
      talkSegment: "greeting",
    });
    expect((await speak(id)).status).toBe(200);
    await runAfter();
    expect(log[0]).toBe("family");
    log.length = 0;
    expect((await speak(id)).status).toBe(200);
    expect(log).toEqual(["family", "google"]);
    await runAfter();
  });

  it.each([
    ["멈춘 집", { status: "paused" as const }, "403"],
    ["앞 코드로 들어온 기기", { codeGeneration: 2 }, "401"],
    [
      "앞 코드로 들어온 기기에는 멈춘 것도 알리지 않는다",
      { status: "paused" as const, codeGeneration: 2 },
      "401",
    ],
  ])(
    "%s: 세션을 함께 읽어도 막고 Google 을 부르지 않는다",
    async (_, set, signal) => {
      const id = await addSession(db, child, "talk");
      await db.update(families).set(set).where(eq(families.isHome, true));
      log.length = 0;
      await expect(speak(id)).rejects.toThrow(signal);
      expect(log).toEqual(["family"]);
    },
  );

  it("쿠키가 없으면 요청의 본문도 DB 도 읽지 않는다", async () => {
    jar.values.clear();
    const read = vi.fn(async () => ({ sessionId: randomUUID() }));
    await expect(requireAccess(read)).rejects.toThrow("401");
    expect(read).not.toHaveBeenCalled();
    expect(log).toEqual([]);
  });
});

describe("회화와 읽기 수업의 끝점은 가족을 한 번만 읽는다", () => {
  const familyReads = () => log.filter((one) => one === "family").length;

  it("회화 한 턴", async () => {
    const h = harnessOf(db);
    stage.client = createAnthropicClient({
      env: { ANTHROPIC_API_KEY: "test-key" },
      fetch: ((...args: Parameters<typeof h.fake.fetch>) => {
        log.push("claude");
        return h.fake.fetch(...args);
      }) as typeof h.fake.fetch,
    });
    const id = await addSession(db, child, "talk", {
      talkSegment: "greeting",
    });
    await loadTalkLessonView({ sessionId: id });
    h.fake.push(lessonTurnRule({}));
    log.length = 0;
    const response = await talkTurn(
      post("/api/talk/turn", {
        sessionId: id,
        clientAttemptId: "turn-1",
        input: { mode: "speech", text: "I am happy." },
        hint: { opened: 0, heard: [] },
      }),
    );
    expect(await response.text()).toContain('"t":"end"');
    expect(log[0]).toBe("family");
    expect(log).toContain("claude");
    expect(familyReads()).toBe(1);
    await runAfter();
  });

  it("한국어로 묻기", async () => {
    const response = await koHelp(
      post("/api/talk/ko-help", {
        sessionId: randomUUID(),
        clientAttemptId: "ko-1",
        question: "조개는 영어로 뭐야?",
        hint: { opened: 0 },
      }),
    );
    expect(await response.json()).toEqual({ t: "stale" });
    expect(familyReads()).toBe(1);
  });

  it("읽기 수업", async () => {
    const response = await tutorOpen(
      new Request("http://localhost/api/tutor/x?pulse=1"),
      { params: Promise.resolve({ sessionId: randomUUID() }) },
    );
    expect(response.status).toBe(404);
    expect(familyReads()).toBe(1);
  });
});

it("확인을 지나지 않은 가족은 형 검사가 받지 않는다", () => {
  expectTypeOf<AccessFamily>().toMatchTypeOf<CurrentFamily>();
  expectTypeOf<CurrentFamily>().not.toMatchTypeOf<AccessFamily>();
});
