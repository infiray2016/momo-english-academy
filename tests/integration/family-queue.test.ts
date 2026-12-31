// 한 기기가 두 집을 오갈 때 보내지 못한 답과 쓰던 입력이 남는가(다른 가족 13절 C366 · 여러 자녀 spec 설계 4). 실제 저장 액션과 기기 대기열을 이어
// 돌린다. 이름은 지어낸 값이다.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ACCESS_COOKIE_NAME } from "@/core/access-token";
import type { ScreenChild } from "@/core/profile/current-child";
import { attempts } from "@/db/schema/learning";
import { families } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import {
  addChild,
  addSession,
  emptyHousehold,
  newDevice,
  pick,
  setupChildrenDb,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { NOW, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));
vi.mock("@/server/clock", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/clock")>()),
  now: () => NOW,
}));

import {
  ATTEMPT_QUEUE_KEY,
  createAttemptQueue,
  type QueuedAttempt,
} from "@/lib/attempt-queue";
import { createSessionInputStore } from "@/lib/session-input";
import { issueFamilyCookie } from "@/server/access/family";
import { saveAttempts } from "@/server/actions/session";

const GUEST_GENERATION = 2;
const COOKIE_SECONDS = 86_400;

let talk: TalkDb;
let db: Db;
let homeCookie = "";
let guestCookie = "";
/** 우리 집의 아이와 그 수업. */
let home: ScreenChild;
let homeSession = "";
/** 아이가 한 명인 다른 집. */
let guest: ScreenChild;
let guestSession = "";
let storage: Storage;

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  } as Storage;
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
  storage = memoryStorage();
  await emptyHousehold(db);
  await db.delete(families).where(eq(families.isHome, false));
  await newDevice();
  homeCookie = jar.values.get(ACCESS_COOKIE_NAME) ?? "";
  const [row] = await db
    .insert(families)
    .values({
      label: "시험용 별명",
      status: "active",
      codeGeneration: GUEST_GENERATION,
      ownCodeSetAt: NOW,
      createdAt: NOW,
    })
    .returning({ id: families.id });
  const familyId = row?.id ?? "";
  guestCookie = await issueFamilyCookie({
    familyId,
    generation: GUEST_GENERATION,
    keyMaterial: process.env.ACCESS_CODE_HASH ?? "",
    now: NOW,
    ttlSeconds: COOKIE_SECONDS,
  });
  const homeId = await addChild(db, {
    displayName: "하나",
    englishName: "Hana",
    startLevels: { reading: 1 },
  });
  const guestId = await addChild(db, {
    displayName: "두리",
    englishName: "Duri",
    startLevels: { reading: 1 },
    familyId,
  });
  home = { id: homeId, several: false };
  guest = { id: guestId, several: false };
  homeSession = await addSession(db, homeId, "reading");
  guestSession = await addSession(db, guestId, "reading");
});

// ── 재료 ──

const answer = (sessionId = homeSession): QueuedAttempt => ({
  clientAttemptId: randomUUID(),
  sessionId,
  activityNo: 1,
  input: { shownWords: [] },
});
/** 이 기기가 어느 집에 들어와 있는가. */
const enter = (cookie: string) =>
  jar.values.set(ACCESS_COOKIE_NAME, cookie) && undefined;
/** 화면이 여는 대기열. 화면이 그려진 아이의 id 를 답과 함께 보낸다. */
const queueOf = (child?: ScreenChild) =>
  createAttemptQueue({
    storage,
    child,
    send: async (batch) => {
      const out = await saveAttempts(batch, child?.id);
      if (!out.ok) throw new Error(out.reason);
      return out;
    },
  });
/** 인터넷이 끊긴 채 답 하나를 냈다. */
const answerOffline = (
  child: ScreenChild | undefined,
  attempt: QueuedAttempt,
) =>
  createAttemptQueue({
    storage,
    child,
    send: async () => {
      throw new TypeError("Load failed");
    },
  }).add(attempt);
const kept = () =>
  (
    JSON.parse(storage.getItem(ATTEMPT_QUEUE_KEY) ?? '{"items":[]}') as {
      items: QueuedAttempt[];
    }
  ).items.map((item) => item.clientAttemptId);
const savedIn = async (sessionId = homeSession) =>
  (
    await db
      .select({ id: attempts.clientAttemptId })
      .from(attempts)
      .where(eq(attempts.sessionId, sessionId))
  ).map(({ id }) => id);

describe("기기를 다른 집으로 바꿨다가 돌아온다", () => {
  it("대조: 집을 바꾸지 않으면 답이 저장되고 기기에 남지 않는다", async () => {
    const mine = answer();
    await queueOf(home).add(mine);
    expect(await savedIn()).toEqual([mine.clientAttemptId]);
    expect(kept()).toEqual([]);
  });

  it("끊긴 채 낸 답은 다른 집이 수업하는 동안 기기에 남고, 돌아오면 저장된다", async () => {
    const mine = answer();
    await answerOffline(home, mine);
    enter(guestCookie);
    const theirs = answer(guestSession);
    await queueOf(guest).add(theirs);
    expect(await savedIn(guestSession)).toEqual([theirs.clientAttemptId]);
    expect(kept()).toEqual([mine.clientAttemptId]);
    enter(homeCookie);
    await queueOf(home).flush();
    expect(await savedIn()).toEqual([mine.clientAttemptId]);
    expect(kept()).toEqual([]);
  });

  it("열어 둔 수업에서 답하는 사이 다른 탭이 집을 바꿔도 그 답들이 기기에 남고, 돌아오면 저장된다", async () => {
    const open = queueOf(home);
    enter(guestCookie);
    const mine = [answer(), answer()];
    for (const one of mine) await open.add(one);
    const ids = mine.map((one) => one.clientAttemptId);
    expect(kept()).toEqual(ids);
    expect(await savedIn()).toEqual([]);
    enter(homeCookie);
    await queueOf(home).flush();
    expect((await savedIn()).sort()).toEqual([...ids].sort());
    expect(kept()).toEqual([]);
  });

  it("아이가 둘인 집의 답과 쓰던 입력은 아이가 한 명인 집이 수업을 열어도 남는다", async () => {
    const sibling = await addChild(db, {
      displayName: "세나",
      englishName: "Sena",
      startLevels: { reading: 1 },
    });
    pick(home.id);
    const one = { ...home, several: true };
    const mine = answer();
    await answerOffline(one, mine);
    createSessionInputStore(storage, one).write(homeSession, 2, { text: "I" });
    expect(sibling).not.toBe(home.id);

    enter(guestCookie);
    await queueOf(guest).flush();
    createSessionInputStore(storage, guest).prune([guestSession]);
    expect(kept()).toEqual([mine.clientAttemptId]);

    enter(homeCookie);
    await queueOf(one).flush();
    expect(await savedIn()).toEqual([mine.clientAttemptId]);
    expect(createSessionInputStore(storage, one).read(homeSession, 2)).toEqual({
      text: "I",
    });
  });
});

describe("이 판이 나가기 전의 답과 화면", () => {
  it("표시 없이 남아 있던 답은 다른 집에서 먼저 열어도 기기에 남고, 돌아오면 저장된다", async () => {
    const old = answer();
    await answerOffline(undefined, old);
    enter(guestCookie);
    const open = queueOf(guest);
    await open.flush();
    await open.add(answer(guestSession));
    expect(kept()).toEqual([old.clientAttemptId]);
    enter(homeCookie);
    await queueOf(home).flush();
    expect(await savedIn()).toEqual([old.clientAttemptId]);
    expect(kept()).toEqual([]);
  });

  it("아이 id 를 보내지 않는 옛 화면의 답은 지금처럼 저장한다", async () => {
    const [mine, gone] = [answer(), answer(randomUUID())];
    expect(await saveAttempts([mine, gone])).toEqual({
      ok: true,
      accepted: [mine.clientAttemptId, gone.clientAttemptId],
      rejected: [],
    });
    expect(await savedIn()).toEqual([mine.clientAttemptId]);
  });
});

describe("저장 액션의 답", () => {
  it("화면의 아이가 지금 아이와 다르면 묶음 전체를 notMine 으로 돌려주고 아무것도 저장하지 않는다", async () => {
    enter(guestCookie);
    const batch = [
      answer(),
      answer(guestSession),
      { ...answer(guestSession), input: { nope: 1 } },
    ];
    expect(await saveAttempts(batch, home.id)).toEqual({
      ok: true,
      accepted: [],
      rejected: [],
      notMine: batch.map((one) => one.clientAttemptId),
    });
    expect(await savedIn(guestSession)).toEqual([]);
  });

  it("다른 집의 수업과 없는 수업은 답이 같다", async () => {
    enter(guestCookie);
    const [outside, gone] = [answer(), answer(randomUUID())];
    const ids = [outside.clientAttemptId, gone.clientAttemptId];
    expect(await saveAttempts([outside, gone], guest.id)).toEqual({
      ok: true,
      accepted: ids,
      rejected: [],
      unknown: ids,
    });
  });

  it("없어진 수업에 낸 지금 아이의 답은 기기에 쌓이지 않는다", async () => {
    await queueOf(home).add(answer(randomUUID()));
    expect(kept()).toEqual([]);
  });
});
