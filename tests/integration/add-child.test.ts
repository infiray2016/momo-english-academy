// 아이 더하기(여러 자녀 spec 설계 5, AC-K7, 13절 C356): 새 아이의 행이 첫 실행으로 만든 아이의 행과 같은 종류인지, 두 번 온 요청 · 수 상한 · 같은 이름 ·
// 같은 아바타 · 부모 세션 없음을 어떻게 거절하는지, '이 기기에서 바로 시작'이 쿠키 둘을 어떻게 바꾸는지 본다. 이름은 지어낸 값이다.
// 함께 온 두 요청이 상한을 넘지 않는 것은 PGlite(연결 하나)로는 증명되지 않는다 — CI 의 Postgres 에서 본다(plan 위험 5).
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server.edge";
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
import { z } from "zod";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import { profiles, profileTracks, unitProgress } from "@/db/schema/learning";
import {
  parentAlerts,
  parentAuth,
  progressEvents,
  settings,
} from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { emptyHousehold, newDevice, setupChildrenDb } from "./children-fixture";
import { jar } from "./cookie-jar";
import type { TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("client-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {} }),
  redirect: (to: string) => {
    throw new Error(`이동 ${to}`);
  },
  unauthorized: () => {
    throw new Error("401");
  },
}));
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));
const NOW = new Date("2026-10-22T19:00:00+09:00");
vi.mock("@/server/clock", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/clock")>()),
  now: () => new Date("2026-10-22T19:00:00+09:00"),
}));

import AddChildPage from "@/app/(setup)/parent/children/new/page";
import { POST as startHere } from "@/app/(setup)/parent/children/start/route";
import { addChildToHousehold } from "@/server/actions/parent-child-add";
import type { NewChildInput } from "@/server/parent/children";
import {
  issueParentToken,
  PARENT_CHILD_COOKIE_NAME,
  PARENT_COOKIE_NAME,
} from "@/server/parent/session";
import { readHouseholdChildren, saveFirstRun } from "@/server/profile";

const MAX_KEY = "profile.max_count";
const THROUGH_KEY = "seed.complete_through_level";
const SESSION_MINUTES = 30;
const PIN = "246813";
let talk: TalkDb;
let db: Db;

const child = (over: Partial<NewChildInput> = {}): NewChildInput => ({
  displayName: "두리",
  englishName: "Duri",
  avatar: AVATARS[1].id,
  topicBundle: TOPIC_BUNDLES[0].id,
  alphabetUnknown: false,
  startLevels: { reading: 1, talk: 1 },
  ...over,
});
const add = (over: Partial<NewChildInput> = {}, id: unknown = randomUUID()) =>
  addChildToHousehold(id, child(over));
const kids = () => db.$count(profiles);

/** 첫 실행으로 만든 첫째('하나', 첫 아바타)의 id. */
async function firstRun(over: Partial<NewChildInput> = {}): Promise<string> {
  const outcome = await saveFirstRun(
    {
      ...child({
        displayName: "하나",
        englishName: "Hana",
        avatar: AVATARS[0].id,
        ...over,
      }),
      pin: PIN,
      mic: { result: "ok" },
    },
    // PIN 해시의 꼴은 first-run 시험이 본다. 여기서는 빠른 가짜를 쓴다
    {
      db,
      now: () => NOW,
      hashPin: async () => randomBytes(16).toString("hex"),
    },
  );
  expect(outcome).toEqual({ ok: true });
  const [row] = await db.select({ id: profiles.id }).from(profiles);
  return (row as { id: string }).id;
}

async function openParent(): Promise<void> {
  const [row] = await db
    .select({ pinHash: parentAuth.pinHash })
    .from(parentAuth);
  const token = await issueParentToken({
    pinHash: String(row?.pinHash),
    sessionMinutes: SESSION_MINUTES,
    now: NOW,
  });
  jar.values.set(PARENT_COOKIE_NAME, String(token));
}

const setHousehold = (key: string, value: unknown) =>
  db
    .update(settings)
    .set({ value })
    .where(and(eq(settings.key, key), isNull(settings.profileId)));
const setMax = (value: number) => setHousehold(MAX_KEY, value);

async function htmlOf(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}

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
  await setMax(3);
  await firstRun();
  await openParent();
});
afterEach(() => vi.restoreAllMocks());

describe("AC-K7 새 아이의 행", () => {
  /** 아이마다 다른 값(id · 이름 · 판 번호)을 뺀 그 아이의 모든 행. */
  async function rowsOf(profileId: string) {
    const drop = (row: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(row).filter(
          ([key]) =>
            !["id", "profileId", "version", "settingsVersion"].includes(key),
        ),
      );
    const byText = (rows: Record<string, unknown>[]) =>
      rows
        .map(drop)
        .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    const [profile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, profileId));
    const { displayName, englishName, avatar, ...rest } =
      profile as NonNullable<typeof profile>;
    return {
      profile: drop(rest),
      tracks: byText(
        await db
          .select()
          .from(profileTracks)
          .where(eq(profileTracks.profileId, profileId)),
      ),
      units: byText(
        await db
          .select()
          .from(unitProgress)
          .where(eq(unitProgress.profileId, profileId)),
      ),
      events: byText(
        await db
          .select()
          .from(progressEvents)
          .where(eq(progressEvents.profileId, profileId)),
      ),
      alerts: byText(
        await db
          .select()
          .from(parentAlerts)
          .where(eq(parentAlerts.profileId, profileId)),
      ),
      settings: byText(
        await db
          .select()
          .from(settings)
          .where(eq(settings.profileId, profileId)),
      ),
    };
  }

  it.each([
    ["단계를 고름", { startLevels: { reading: 1, speaking: 1, talk: 1 } }],
    ["아무것도 고르지 않음", { startLevels: {} }],
    ["알파벳을 모름", { alphabetUnknown: true, startLevels: { speaking: 1 } }],
    ["닉네임을 넣음", { toriNickname: "Sunny" }],
  ] as const)(
    "%s: 첫 실행으로 만든 아이의 행과 같고, 카드의 차례만 하나 더 있다",
    async (_, over) => {
      await emptyHousehold(db);
      const first = await firstRun(over);
      await openParent();
      const id = randomUUID();
      expect(await add(over, id)).toEqual({ ok: true });
      const [mine, theirs] = [await rowsOf(id), await rowsOf(first)];
      const order = { key: "profile.order", scope: "profile", value: 1 };
      expect(mine.settings).toContainEqual(order);
      expect({
        ...mine,
        settings: mine.settings.filter((row) => row.key !== order.key),
      }).toEqual(theirs);
      // PIN 은 집에 하나 그대로다
      expect(await db.$count(parentAuth)).toBe(1);
    },
  );

  it("더한 차례대로 카드가 놓이고 첫째의 행은 그대로다", async () => {
    const [firstChild] = await readHouseholdChildren({ db });
    const before = await rowsOf(String(firstChild?.id));
    await add();
    await add({ displayName: "세리", avatar: AVATARS[2].id });
    expect(
      (await readHouseholdChildren({ db })).map((c) => c.displayName),
    ).toEqual(["하나", "두리", "세리"]);
    expect(await rowsOf(String(firstChild?.id))).toEqual(before);
  });
});

describe("AC-K7 거절", () => {
  it("같은 요청이 두 번 와도, 함께 와도 아이는 한 명이고 둘 다 됐다고 답한다", async () => {
    const id = randomUUID();
    expect(await Promise.all([add({}, id), add({}, id)])).toEqual([
      { ok: true },
      { ok: true },
    ]);
    expect(await add({}, id)).toEqual({ ok: true });
    expect(await kids()).toBe(2);
  });

  it("집의 아이 수가 profile.max_count 에 닿으면 더하지 않는다. 함께 온 둘도 하나만 들어간다", async () => {
    expect(await add()).toEqual({ ok: true });
    const both = await Promise.all([
      add({ displayName: "세리", avatar: AVATARS[2].id }),
      add({ displayName: "네리", avatar: AVATARS[3].id }),
    ]);
    expect(both.filter((o) => o.ok)).toHaveLength(1);
    expect(both).toContainEqual({ ok: false, reason: "full" });
    expect(await kids()).toBe(3);
  });

  it("수 상한은 설정에서 읽는다", async () => {
    await setMax(1);
    expect(await add()).toEqual({ ok: false, reason: "full" });
    expect(await kids()).toBe(1);
  });

  it("같은 한글 이름과 다른 아이의 아바타는 받지 않고, 지금 아이들을 함께 알린다", async () => {
    const siblings = [{ name: "하나", avatar: AVATARS[0].id }];
    for (const displayName of ["하나", " 하 나 ", "하나".normalize("NFD")])
      expect(await add({ displayName })).toEqual({
        ok: false,
        reason: "same_name",
        siblings,
      });
    expect(await add({ avatar: AVATARS[0].id })).toEqual({
      ok: false,
      reason: "avatar_taken",
      siblings,
    });
    expect(await kids()).toBe(1);
  });

  it("꼴이 틀린 입력과 첫 실행이 받지 않는 이름은 받지 않는다", async () => {
    const invalid = { ok: false, reason: "invalid" };
    expect(await add({}, "하나")).toEqual(invalid);
    expect(await add({}, null)).toEqual(invalid);
    for (const raw of [null, "글", [], { ...child(), extra: 1 }])
      expect(await addChildToHousehold(randomUUID(), raw)).toEqual(invalid);
    expect(await add({ displayName: " " })).toEqual(invalid);
    const through = await getSetting(THROUGH_KEY, z.number(), { db });
    await setHousehold(THROUGH_KEY, 1);
    try {
      expect(await add({ startLevels: { reading: 2 } })).toEqual(invalid);
    } finally {
      await setHousehold(THROUGH_KEY, through);
    }
    expect(await add({ alphabetUnknown: true })).toEqual(invalid);
    expect(await add({ englishName: "damn" })).toEqual({
      ok: false,
      reason: "name_rejected",
    });
    expect(await kids()).toBe(1);
  });

  it("부모 세션이 없으면 PIN 화면으로 보내고, 접근 쿠키가 없으면 401 이다. 쪽 · 저장 · 바로 시작 모두 같고 아무것도 바뀌지 않는다", async () => {
    const [first] = await readHouseholdChildren({ db });
    const tries = [
      () => AddChildPage(),
      () => add(),
      () => startHere(startRequest(String(first?.id))),
    ];
    jar.values.delete(PARENT_COOKIE_NAME);
    for (const go of tries) await expect(go()).rejects.toThrow("이동 /parent");
    jar.values.clear();
    for (const go of tries) await expect(go()).rejects.toThrow("401");
    expect(jar.written).toEqual([]);
    expect(await kids()).toBe(1);
  });
});

describe("AC-K7 실패 기록에 이름이 없음(NFR-2)", () => {
  const NAMES = ["두리", "Duri", "Sunny"];

  it("DB 가 실패하면 unavailable 이고 아이는 남지 않는다. 로그에 이름 · 닉네임이 없다", async () => {
    await db.execute(
      sql.raw(`create or replace function add_child_fail() returns trigger language plpgsql as $$
        begin raise exception 'add child test failure'; end $$`),
    );
    await db.execute(
      sql.raw(
        "create trigger add_child_fail before insert on profiles for each row execute function add_child_fail()",
      ),
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await add({ toriNickname: "Sunny" })).toEqual({
        ok: false,
        reason: "unavailable",
      });
    } finally {
      await db.execute(sql.raw("drop trigger add_child_fail on profiles"));
      await db.execute(sql.raw("drop function add_child_fail()"));
    }
    const text = logged.mock.calls.flat().map(String).join("\n");
    expect(text).not.toBe("");
    expect(NAMES.filter((name) => text.includes(name))).toEqual([]);
    expect(await kids()).toBe(1);
  });

  // ask_daily 는 아이가 둘이 된 뒤의 홈이 읽는다. 없는 채로 둘째를 더하면 홈이 열리지 않으므로 더하기 전에 본다
  it.each([MAX_KEY, "profile.ask_daily"])(
    "설정 %s 가 없으면 아이를 더하지 않고 로그에 그 키가 남는다",
    async (key) => {
      const where = and(eq(settings.key, key), isNull(settings.profileId));
      const [row] = await db.select().from(settings).where(where);
      await db.delete(settings).where(where);
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        expect(await add()).toEqual({ ok: false, reason: "unavailable" });
        expect(logged.mock.calls.flat().join("\n")).toContain(key);
        expect(await kids()).toBe(1);
      } finally {
        await db.insert(settings).values(row as NonNullable<typeof row>);
      }
    },
  );
});

describe("AC-K7 쪽", () => {
  it("이름 화면부터 열리고 PIN · 마이크 화면은 없다", async () => {
    const html = await htmlOf(await AddChildPage());
    expect(html).toContain("아이 더하기");
    expect(html).toContain("아이 이름을 알려 주세요");
    expect(html).toContain("취소");
    expect(html).not.toContain("PIN");
  });

  it("집에 아이가 다 찼으면 입력 대신 안내와 돌아가는 단추만 있다", async () => {
    await setMax(1);
    const html = await htmlOf(await AddChildPage());
    expect(html).toContain("아이는 1명까지 쓸 수 있어요");
    expect(html).toContain("설정으로 돌아가기");
    expect(html).not.toContain("<input");
  });
});

/** '이 기기에서 바로 시작' 요청. */
function startRequest(childId: unknown, origin = "https://academy.example") {
  return new NextRequest("https://academy.example/parent/children/start", {
    method: "POST",
    headers: { origin, host: "academy.example" },
    body: JSON.stringify({ childId }),
  });
}

describe("AC-K7 이 기기에서 바로 시작", () => {
  it("이 기기의 아이를 새 아이로 적고, 부모 세션을 닫고, 부모가 골라 보던 아이를 잊는다", async () => {
    const [first] = await readHouseholdChildren({ db });
    jar.values.set(PARENT_CHILD_COOKIE_NAME, String(first?.id));
    const id = randomUUID();
    await add({}, id);
    const response = await startHere(startRequest(id));
    expect(response.status).toBe(204);
    expect(jar.values.get("momo_child")).toBe(`${id}.2026-10-22`);
    expect(jar.values.has(PARENT_COOKIE_NAME)).toBe(false);
    expect(jar.values.has(PARENT_CHILD_COOKIE_NAME)).toBe(false);
  });

  it("집에 없는 아이 · 꼴이 틀린 몸통 · 다른 출처는 거절하고 쿠키를 바꾸지 않는다", async () => {
    const [first] = await readHouseholdChildren({ db });
    for (const id of [randomUUID(), undefined, 7])
      expect((await startHere(startRequest(id))).status).toBe(404);
    expect(
      (await startHere(startRequest(first?.id, "https://other.example")))
        .status,
    ).toBe(403);
    expect(jar.written).toEqual([]);
    expect(jar.values.has(PARENT_COOKIE_NAME)).toBe(true);
  });
});
