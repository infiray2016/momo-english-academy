// 한 집의 기록을 모두 지운다(다른 가족 spec 설계 6, 수용 기준 11, 13절 C366): 표마다 줄이 있는 두 집을 넣고 지우기 앞뒤의 모든 표를 줄째로 견준다.
// 이름 · 별명 · PIN 은 지어낸 값이다. 아이 · 수업 · 가족에 닿는 표를 스키마에서 찾으므로 새 표가 생기면 저절로 함께 본다.
import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { eq, getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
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
import { ACCESS_COOKIE_NAME } from "@/core/access-token";
import { CONSENT_VERSION } from "@/core/family/consent";
import { HOME_FAMILY_ID } from "@/core/family/home";
import * as content from "@/db/schema/content";
import * as learning from "@/db/schema/learning";
import * as operations from "@/db/schema/operations";
import type { Db } from "@/server/db";
import {
  addChild,
  addSession,
  emptyHousehold,
  lessonOf,
  setupChildrenDb,
  TODAY,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { NOW, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  unauthorized: () => {
    throw new Error("401");
  },
}));
vi.mock("@/server/clock", () => ({ now: () => NOW }));
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));

import { hashAccessCode } from "@/server/access/code";
import { issueFamilyCookie } from "@/server/access/family";
import { requireAccess } from "@/server/access/guard";
import { openParentDoor } from "@/server/actions/parent-door";
import { eraseOwnFamily } from "@/server/actions/parent-family";
import { eraseFamily } from "@/server/family/erase";
import { SETUP_COOKIE_NAME } from "@/server/family/setup";

const { families, parentAuth, aiCalls } = operations;
const { profiles } = learning;
const COOKIE_SECONDS = 365 * 86_400;
const PIN = "246801";
const LABEL = "시험용 별명";
/** 지울 집의 모든 글에 넣는 표식. */
const MARK = "지울집의글";
const HOME_MARK = "우리집의글";
/** 줄을 남기고 누구의 것인지만 비우는 표. */
const KEPT = ["ai_calls", "tts_calls"];
const OWNER_COLUMNS = ["familyId", "profileId", "sessionId"];

const tables = [
  ...new Set(
    Object.values({ ...content, ...learning, ...operations }).filter((t) =>
      is(t, PgTable),
    ),
  ),
] as PgTable[];
/** 아이를 넣을 때 이미 줄이 생기는 표. */
const madeAlready: PgTable[] = [
  learning.sessions,
  learning.profileTracks,
  learning.unitProgress,
];
/** 아이 · 수업 · 가족에 닿는 칸이 있는 표. */
const personal = tables.filter(
  (table) =>
    table !== profiles &&
    OWNER_COLUMNS.some((name) => name in getTableColumns(table)),
);

let talk: TalkDb;
let db: Db;
let key = "";
let pinHash = "";
let guest: House;
let home: House;
type House = { familyId: string; childIds: string[]; ids: string[] };
type Rows = Record<string, Record<string, unknown>[]>;

beforeAll(async () => {
  key = await hashAccessCode(randomBytes(8).toString("hex"));
  process.env.ACCESS_CODE_HASH = key;
  pinHash = await hash(PIN);
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  // 마이그레이션 B 가 없앨 색인이다
  await db.execute("DROP INDEX IF EXISTS parent_auth_one_pin_unique");
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  jar.closed = false;
  jar.values.clear();
  await emptyHousehold(db);
  await db.delete(operations.familyConsents);
  await db.delete(families).where(eq(families.isHome, false));
  const [row] = await db
    .insert(families)
    .values({
      label: LABEL,
      status: "active",
      codeLookup: MARK,
      createdAt: NOW,
      startedAt: NOW,
    })
    .returning({ id: families.id });
  home = await furnish(HOME_FAMILY_ID, HOME_MARK, ["하나"]);
  guest = await furnish(row?.id ?? "", MARK, ["두리", "세리"]);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ── 재료 ──

/** 칸 하나의 값. 비워도 되는 칸은 글과 사전만 채운다(표식이 남는지 보려고). */
function cellOf(
  column: ReturnType<typeof getTableColumns>[string],
  mark: string,
): unknown {
  const required = column.notNull && !column.hasDefault;
  const { columnType, enumValues, dataType } = column;
  if (columnType === "PgText") return `${mark}-${randomUUID()}`;
  if (columnType === "PgJsonb" || dataType === "json" || dataType === "custom")
    return { mark };
  if (!required) return undefined;
  if (columnType === "PgArray") return [];
  if (enumValues?.length) return enumValues[0];
  if (dataType === "date") return NOW;
  if (dataType === "boolean") return false;
  if (dataType === "number") return 1;
  if (columnType.startsWith("PgDate")) return TODAY;
  return "1";
}

/** 표마다 이 집의 줄이 하나 이상 있게 채운다. */
async function furnish(
  familyId: string,
  mark: string,
  names: string[],
): Promise<House> {
  const childIds: string[] = [];
  const ids = [familyId];
  const [word] = await db.select({ id: content.vocab.id }).from(content.vocab);
  const lesson = await lessonOf(db, "talk");
  for (const [at, name] of names.entries()) {
    const profileId = await addChild(db, {
      displayName: `${mark}-${name}`,
      englishName: `${mark}-${name}`,
      startLevels: { reading: 1, talk: 1 },
    });
    await db
      .update(profiles)
      .set({ familyId })
      .where(eq(profiles.id, profileId));
    const sessionId = await addSession(db, profileId, "talk");
    childIds.push(profileId);
    ids.push(profileId, sessionId);
    const refs: Record<string, unknown> = {
      familyId,
      profileId,
      sessionId,
      lessonId: lesson.id,
      vocabId: word?.id,
      noticeVersion: CONSENT_VERSION,
    };
    for (const table of personal) {
      if (madeAlready.includes(table)) continue;
      const columns = getTableColumns(table);
      const isPin = table === parentAuth;
      // 가족에 하나인 줄(PIN · 동의)은 첫째 아이 때만 넣는다
      if (at > 0 && !("profileId" in columns) && !("sessionId" in columns))
        continue;
      const row = Object.fromEntries(
        Object.entries(columns).map(([name, column]) => [
          name,
          name in refs ? refs[name] : cellOf(column, mark),
        ]),
      );
      if (table === operations.settings) row.scope = "profile";
      if (isPin) Object.assign(row, { kind: "pin", pinHash, ipHash: null });
      await db.insert(table).values(row);
    }
  }
  // 아이가 적히지 않은 알림과 비용 줄도 집에 딸린다
  await db.insert(operations.parentAlerts).values({
    familyId,
    kind: mark,
    learningDay: TODAY,
    createdAt: NOW,
  });
  return { familyId, childIds, ids };
}

/** 모든 표의 모든 줄. */
async function dump(): Promise<Rows> {
  const all: Rows = {};
  for (const table of tables)
    all[getTableName(table)] = (await db.select().from(table))
      .map((row) => row as Record<string, unknown>)
      .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  return all;
}
/** 그 집에 닿는 줄인가: 가족 · 아이 · 수업의 id 가운데 하나가 어느 칸에든 있다. */
const isOf = (house: House) => (row: Record<string, unknown>) => {
  const text = JSON.stringify(row);
  return house.ids.some((id) => text.includes(id));
};
const withoutOwner = (row: Record<string, unknown>) => ({
  ...row,
  ...Object.fromEntries(OWNER_COLUMNS.map((name) => [name, null])),
});
const sorted = (rows: Record<string, unknown>[]) =>
  rows.map((row) => JSON.stringify(row)).sort();

async function enter(familyId: string): Promise<void> {
  jar.values.clear();
  jar.values.set(
    ACCESS_COOKIE_NAME,
    await issueFamilyCookie({
      familyId,
      generation: 1,
      keyMaterial: key,
      now: NOW,
      ttlSeconds: COOKIE_SECONDS,
    }),
  );
  expect(await openParentDoor(PIN)).toEqual({ ok: true });
}

describe("지우기", () => {
  it("그 집의 줄이 모든 표에서 없어지고, 비용의 줄은 주인만 비우며, 다른 집의 줄은 하나도 바뀌지 않는다", async () => {
    const before = await dump();
    // 시험이 비어 있는 표를 지나치지 않게, 아이 · 수업 · 가족에 닿는 표마다 두 집의 줄이 있는지 먼저 본다
    expect(personal.length).toBeGreaterThan(20);
    for (const table of personal)
      for (const house of [guest, home])
        expect(
          before[getTableName(table)]?.filter(isOf(house)).length,
          getTableName(table),
        ).toBeGreaterThan(0);

    expect(
      await eraseFamily(db, guest.familyId, {
        by: "home",
        label: ` ${LABEL} `,
      }),
    ).toEqual({ ok: true });

    const after = await dump();
    for (const [name, rows] of Object.entries(before)) {
      const kept = KEPT.includes(name)
        ? rows.map((row) => (isOf(guest)(row) ? withoutOwner(row) : row))
        : rows.filter((row) => !isOf(guest)(row));
      expect(sorted(after[name] ?? []), name).toEqual(sorted(kept));
    }
    const { ai_calls: _ai, tts_calls: _tts, ...rest } = after;
    const left = JSON.stringify(rest);
    for (const trace of [MARK, LABEL, ...guest.ids])
      expect(left.includes(trace), trace).toBe(false);
    for (const id of guest.ids)
      expect(JSON.stringify(after).includes(id)).toBe(false);
    expect(left).toContain(HOME_MARK);
  });

  it("아이나 수업만 적힌 비용 줄도 주인을 비운다", async () => {
    const [row] = await db
      .select()
      .from(aiCalls)
      .where(eq(aiCalls.familyId, guest.familyId));
    if (!row) throw new Error("비용 줄이 없다");
    // 옛 앱이 가족을 적지 않고 남긴 줄은 기본값 때문에 우리 집으로 적힌다
    await db
      .update(aiCalls)
      .set({ familyId: HOME_FAMILY_ID, sessionId: null })
      .where(eq(aiCalls.id, row.id));
    await eraseFamily(db, guest.familyId, { by: "parent" });
    const [after] = await db
      .select()
      .from(aiCalls)
      .where(eq(aiCalls.id, row.id));
    expect(after).toMatchObject({
      familyId: null,
      profileId: null,
      sessionId: null,
      costUsd: row.costUsd,
    });
  });

  it("아이가 없는 집도 지운다", async () => {
    await db.delete(profiles).where(eq(profiles.familyId, guest.familyId));
    expect(await eraseFamily(db, guest.familyId, { by: "parent" })).toEqual({
      ok: true,
    });
    expect(await db.$count(families)).toBe(1);
  });
});

describe("거절", () => {
  it("이름이 다르거나, 우리 집이거나, 없는 집이면 아무것도 바뀌지 않는다", async () => {
    const [homeRow] = await db
      .select()
      .from(families)
      .where(eq(families.isHome, true));
    const before = await dump();
    const by = (label: unknown) => ({ by: "home" as const, label });
    for (const [id, confirm, reason] of [
      [guest.familyId, by("시험용"), "mismatch"],
      [guest.familyId, by(""), "mismatch"],
      [guest.familyId, by(undefined), "mismatch"],
      [HOME_FAMILY_ID, by(homeRow?.label), "home"],
      [HOME_FAMILY_ID, { by: "parent" as const }, "home"],
      [randomUUID(), by(LABEL), "not_found"],
      [undefined, by(LABEL), "not_found"],
    ] as const)
      expect(await eraseFamily(db, id, confirm)).toEqual({ ok: false, reason });
    expect(await dump()).toEqual(before);
  });

  it("도중에 실패하면 모두 그대로 남고, 로그에 이름이 없다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await db.execute(
      `CREATE FUNCTION stop_erase() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION '${LABEL}'; END $$ LANGUAGE plpgsql`,
    );
    await db.execute(
      "CREATE TRIGGER stop_erase BEFORE DELETE ON families FOR EACH ROW EXECUTE FUNCTION stop_erase()",
    );
    try {
      const before = await dump();
      expect(await eraseFamily(db, guest.familyId, { by: "parent" })).toEqual({
        ok: false,
        reason: "unavailable",
      });
      expect(await dump()).toEqual(before);
      expect(log.mock.calls.flat().join("\n")).not.toContain(LABEL);
    } finally {
      await db.execute("DROP TRIGGER stop_erase ON families");
      await db.execute("DROP FUNCTION stop_erase()");
    }
  });
});

describe("그 집의 부모가 지우기", () => {
  it("PIN 이 맞으면 지우고, 이 기기의 쿠키를 모두 지워 앱이 닫힌다", async () => {
    await enter(guest.familyId);
    jar.values.set("momo_child", guest.childIds[0] ?? "");
    jar.values.set(SETUP_COOKIE_NAME, "처음 시작의 표지");
    expect(await eraseOwnFamily(PIN, guest.familyId)).toEqual({ ok: true });
    expect([...jar.values.keys()]).toEqual([]);
    await expect(requireAccess()).rejects.toThrow("401");
    expect(await db.$count(profiles)).toBe(home.childIds.length);
  });

  it("PIN 이 틀리면 지우지 않고 PIN 화면과 같은 셈에 든다", async () => {
    await enter(guest.familyId);
    const outcome = await eraseOwnFamily("000000", guest.familyId);
    expect(outcome).toMatchObject({ ok: false, reason: "wrong" });
    expect(await eraseOwnFamily("", guest.familyId)).toMatchObject({
      reason: "invalid",
    });
    const [pin] = await db
      .select()
      .from(parentAuth)
      .where(eq(parentAuth.familyId, guest.familyId));
    expect(pin?.failedCount).toBe(1);
    expect(jar.values.has(ACCESS_COOKIE_NAME)).toBe(true);
  });

  it("우리 집이거나, 화면이 그려진 집과 지금 이 기기의 집이 다르면 지우지 않는다", async () => {
    const before = await db.$count(profiles);
    await enter(HOME_FAMILY_ID);
    for (const id of [HOME_FAMILY_ID, guest.familyId])
      expect(await eraseOwnFamily(PIN, id)).toEqual({
        ok: false,
        reason: "unavailable",
      });
    await enter(guest.familyId);
    for (const id of [HOME_FAMILY_ID, undefined])
      expect(await eraseOwnFamily(PIN, id)).toEqual({
        ok: false,
        reason: "unavailable",
      });
    expect(await db.$count(profiles)).toBe(before);
  });
});
