// 설정 탭에서 부모가 고르는 설정값의 저장(13절 C287 · C333 · C343): 읽기 수업의 두 값과 알림 기준 둘. 서버 액션을 실제 길로 부르고 쿠키 통과 시험 DB 를
// 본다. 이름과 PIN 은 지어낸 값이다.
import { hash } from "@node-rs/argon2";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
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
import { parentAuth, settings, settingsHistory } from "@/db/schema/operations";
import type { Db, Tx } from "@/server/db";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  addChild,
  emptyHousehold,
  newDevice,
  setupChildrenDb,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { NOW, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`이동 ${to}`);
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

import { HOME_FAMILY_ID } from "@/core/family/home";
import { viewParentChild } from "@/server/actions/parent-child";
import {
  changeParentAlertLimit,
  changeParentReading,
} from "@/server/actions/parent-settings";
import { issueParentToken, PARENT_COOKIE_NAME } from "@/server/parent/session";
import { readAlertLimits, readReadingSettings } from "@/server/parent/settings";
import { readTutorRules } from "@/server/tutor/settings";

const COUNT = "lesson.check_items.reading";
const EXTRA = "lesson.extra_practice.reading";
const MONTHLY = "ai.monthly_cost_alert_usd";
const CALLS = "ai.daily_call_alert";
const KEYS = [COUNT, EXTRA, MONTHLY, CALLS] as const;
const INVALID = { ok: false, reason: "invalid" };
const OTHER_CHILD = { ok: false, reason: "other_child" };

let talk: TalkDb;
let db: Db;
let first: string;
let second: string;
let pinHash: string;
let errors: ReturnType<typeof vi.spyOn>;

const rowsOf = () =>
  db
    .select({
      key: settings.key,
      scope: settings.scope,
      profileId: settings.profileId,
      value: settings.value,
    })
    .from(settings)
    .where(inArray(settings.key, [...KEYS]))
    .orderBy(settings.key, settings.id);
const historyOf = () =>
  db
    .select({
      key: settingsHistory.key,
      profileId: settingsHistory.profileId,
      oldValue: settingsHistory.oldValue,
      newValue: settingsHistory.newValue,
      changedAt: settingsHistory.changedAt,
      source: settingsHistory.source,
    })
    .from(settingsHistory)
    .where(inArray(settingsHistory.key, [...KEYS]))
    .orderBy(settingsHistory.key);
const rulesOf = async (profileId: string) =>
  (await readTutorRules({ db, profileId })).rules.parent;
function see(childId: string): Promise<void> {
  const form = new FormData();
  form.set("childId", childId);
  return viewParentChild(form);
}

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  pinHash = await hash("246813");
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  await newDevice();
  await emptyHousehold(db);
  await db.delete(settingsHistory);
  for (const key of KEYS)
    await db
      .update(settings)
      .set({ value: TEST_SETTINGS[key].value })
      .where(and(eq(settings.key, key), isNull(settings.profileId)));
  const child = (displayName: string, englishName: string, order: number) =>
    addChild(db, {
      displayName,
      englishName,
      startLevels: { reading: 1 },
      order,
    });
  first = await child("하나", "Hana", 0);
  second = await child("두리", "Duri", 1);
  await db
    .insert(parentAuth)
    .values({ kind: "pin", familyId: HOME_FAMILY_ID, pinHash, updatedAt: NOW });
  const token = await issueParentToken({
    pinHash,
    sessionMinutes: TEST_SETTINGS["parent.session_minutes"].value,
    now: NOW,
  });
  jar.values.set(PARENT_COOKIE_NAME, String(token));
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("읽기 수업의 값(C333)", () => {
  it("보는 아이의 값만 바뀌고, 바꾼 뒤 여는 읽기 수업이 새 값을 쓴다. 다른 아이와 기본 행은 그대로다", async () => {
    await see(second);
    expect(
      await changeParentReading(
        { checkCount: 7, extraPractice: false },
        second,
      ),
    ).toEqual({ ok: true });
    expect(await rulesOf(second)).toEqual({ checkBase: 7, allowMore: false });
    expect(await rulesOf(first)).toEqual({ checkBase: 3, allowMore: true });
    expect(await readReadingSettings({ db, profileId: second })).toEqual({
      checkCount: 7,
      extraPractice: false,
    });
    const rows = (await rowsOf()).filter(({ key }) =>
      ([COUNT, EXTRA] as string[]).includes(key),
    );
    expect(rows).toHaveLength(4);
    expect(rows).toEqual(
      expect.arrayContaining([
        { key: COUNT, scope: "profile", profileId: null, value: 3 },
        { key: COUNT, scope: "profile", profileId: second, value: 7 },
        { key: EXTRA, scope: "profile", profileId: null, value: true },
        { key: EXTRA, scope: "profile", profileId: second, value: false },
      ]),
    );
  });

  it("보낸 칸만 바뀌고, 다시 바꾸면 그 아이의 행을 고치며, 바꿀 때마다 이전 값이 남는다", async () => {
    await see(first);
    const send = (input: unknown) => changeParentReading(input, first);
    expect(await send({ extraPractice: false })).toEqual({ ok: true });
    expect(await rulesOf(first)).toEqual({ checkBase: 3, allowMore: false });
    expect(await send({ checkCount: 5 })).toEqual({ ok: true });
    expect(await send({ extraPractice: true })).toEqual({ ok: true });
    // 지금 값과 같은 것과 빈 요청은 아무것도 쓰지 않는다
    expect(await send({ checkCount: 5 })).toEqual({ ok: true });
    expect(await send({})).toEqual({ ok: true });
    expect(await rulesOf(first)).toEqual({ checkBase: 5, allowMore: true });
    const change = (key: string, oldValue: unknown, newValue: unknown) => ({
      key,
      profileId: first,
      oldValue,
      newValue,
      changedAt: NOW,
      source: "parent_change",
    });
    const history = await historyOf();
    expect(history).toHaveLength(3);
    expect(history).toEqual(
      expect.arrayContaining([
        change(COUNT, 3, 5),
        change(EXTRA, true, false),
        change(EXTRA, false, true),
      ]),
    );
  });

  it.each([
    ["고를 수 없는 문제 수", { checkCount: 4 }],
    ["글로 온 문제 수", { checkCount: "5" }],
    ["켬 · 끔이 아닌 값", { extraPractice: "false" }],
    ["받지 않는 칸", { checkCount: 5, speed: "fast" }],
    ["빈 값", null],
  ])("%s 은 받지 않는다", async (_, input) => {
    await see(first);
    const before = await rowsOf();
    expect(await changeParentReading(input, first)).toEqual(INVALID);
    expect(await rowsOf()).toEqual(before);
  });
});

describe("알림 기준(C343)", () => {
  it("한 달 비용은 집 전체의 기본 행을, 하루 호출은 보는 아이의 행만 바꾼다", async () => {
    await see(second);
    const send = (kind: string, value: unknown) =>
      changeParentAlertLimit({ kind, value }, second);
    expect(await send("monthlyCost", 40.5)).toEqual({ ok: true });
    expect(await send("dailyCalls", 80)).toEqual({ ok: true });
    expect(await readAlertLimits({ db, profileId: second })).toEqual({
      monthlyCost: 40.5,
      dailyCalls: 80,
    });
    expect(await readAlertLimits({ db, profileId: first })).toEqual({
      monthlyCost: 40.5,
      dailyCalls: TEST_SETTINGS[CALLS].value,
    });
    const monthly = (await rowsOf()).filter(({ key }) => key === MONTHLY);
    expect(monthly).toEqual([
      { key: MONTHLY, scope: "household", profileId: null, value: 40.5 },
    ]);
    expect(await historyOf()).toMatchObject([
      { key: CALLS, profileId: second, oldValue: 150, newValue: 80 },
      { key: MONTHLY, profileId: null, oldValue: 25, newValue: 40.5 },
    ]);
  });

  it.each([
    ["0달러", { kind: "monthlyCost", value: 0 }],
    ["음수", { kind: "dailyCalls", value: -1 }],
    ["소수 호출 수", { kind: "dailyCalls", value: 1.5 }],
    ["너무 큰 값", { kind: "monthlyCost", value: 1_000_000 }],
    ["하루 비용(고르는 칸이 없다)", { kind: "dailyCost", value: 5 }],
  ])("%s 은 받지 않는다", async (_, input) => {
    await see(first);
    const before = await rowsOf();
    expect(await changeParentAlertLimit(input, first)).toEqual(INVALID);
    expect(await rowsOf()).toEqual(before);
  });
});

/**
 * 그 거래가 잡은 잠금을 다른 연결이 기다리기 시작할 때까지 기다린다. PGlite(로컬 도구)는 세션이 하나라 거래가 겹치지 않으므로 기다리지 않고 false 다.
 */
async function isAwaited(tx: Tx): Promise<boolean> {
  const [server] = await tx.execute<{ version: string }>(
    sql`select version() as version`,
  );
  if (server?.version.includes("emscripten")) return false;
  await vi.waitFor(
    async () => {
      const [waiting] = await tx.execute<{ n: number }>(
        sql`select count(*)::int as n from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`,
      );
      expect(waiting?.n).toBeGreaterThan(0);
    },
    { timeout: 4000, interval: 20 },
  );
  return true;
}

describe("겹친 두 저장", () => {
  // 앞 저장은 값을 바꾸고, 뒤 저장은 기본값으로 되돌린다. 뒤 저장이 앞 저장의 값을 보지 못하면 '이미 기본값'으로 알고 아무것도 쓰지 않는다.
  // 두 거래가 실제로 겹치는 것은 실제 Postgres(CI)에서만이다
  it.each([
    [COUNT, 5, (value: unknown) => ({ checkCount: value })],
    [EXTRA, false, (value: unknown) => ({ extraPractice: value })],
    [CALLS, 80, (value: unknown) => ({ kind: "dailyCalls", value })],
    [MONTHLY, 40, (value: unknown) => ({ kind: "monthlyCost", value })],
  ] as const)(
    "%s: 앞 저장이 끝나기를 기다린 뒤 저장은 앞 저장의 값을 보고, 행은 하나이며 이전 값이 맞게 남는다",
    async (key, earlier, inputOf) => {
      await see(first);
      const { scope, value: base } = TEST_SETTINGS[key];
      const owner = scope === "profile" ? first : null;
      const send =
        key === COUNT || key === EXTRA
          ? changeParentReading
          : changeParentAlertLimit;
      let later: Promise<unknown> | undefined;
      await db.transaction(async (tx) => {
        await tx
          .select({ id: settings.id })
          .from(settings)
          .where(and(eq(settings.key, key), isNull(settings.profileId)))
          .for("update");
        later = send(inputOf(base), first);
        await isAwaited(tx);
        await tx
          .insert(settings)
          .values({ key, scope, profileId: owner, value: earlier, version: 1 })
          .onConflictDoUpdate({
            target: [settings.key, settings.profileId],
            set: { value: earlier },
          });
      });
      expect(await later).toEqual({ ok: true });
      const own = (await rowsOf()).filter(
        (row) => row.key === key && row.profileId === owner,
      );
      expect(own).toEqual([{ key, scope, profileId: owner, value: base }]);
      expect(await historyOf()).toMatchObject([
        { key, profileId: owner, oldValue: earlier, newValue: base },
      ]);
    },
  );
});

describe("요청의 확인", () => {
  const sends: [string, (screenChildId: unknown) => Promise<unknown>][] = [
    ["읽기 수업", (id) => changeParentReading({ checkCount: 7 }, id)],
    [
      "알림 기준",
      (id) => changeParentAlertLimit({ kind: "monthlyCost", value: 9 }, id),
    ],
  ];

  it.each(sends)(
    "%s: PIN 세션이 없으면 거절하고 아무것도 바꾸지 않는다",
    async (_, send) => {
      const before = await rowsOf();
      jar.values.delete(PARENT_COOKIE_NAME);
      await expect(send(first)).rejects.toThrow("이동 /parent");
      expect(await rowsOf()).toEqual(before);
      expect(await historyOf()).toEqual([]);
    },
  );

  it.each(sends)(
    "AC-K8 %s: 지금 보는 아이와 다르거나 아이 id 가 없으면 아무것도 바꾸지 않는다",
    async (_, send) => {
      await see(second);
      const before = await rowsOf();
      expect(await send(first)).toEqual(OTHER_CHILD);
      expect(await send(undefined)).toEqual(OTHER_CHILD);
      expect(await rowsOf()).toEqual(before);
    },
  );

  it.each(sends)(
    "%s: 저장하지 못하면 두 값 모두 앞의 것이고 까닭의 이름만 로그에 남는다",
    async (_, send) => {
      await see(first);
      const before = await rowsOf();
      vi.spyOn(db, "transaction").mockRejectedValueOnce(
        new Error("비밀이 든 오류 글"),
      );
      expect(await send(first)).toEqual({ ok: false, reason: "unavailable" });
      expect(await rowsOf()).toEqual(before);
      const logged = errors.mock.calls.flat().join();
      expect(logged).toContain("설정 바꾸기 실패");
      expect(logged).not.toContain("비밀이 든 오류 글");
    },
  );
});
