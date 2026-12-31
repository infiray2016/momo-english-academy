// 초대받은 집의 처음 시작과 '우리 가족' 칸의 서버 몫(다른 가족 spec 설계 2 · 5 · 8, 13절 C366 ~ C371): 안내와 동의 → PIN 과 복구 코드 → 자기 코드
// → 아이 만들기. 중간에 닫아도 멈춘 자리에서 이어진다. 코드 · PIN · 이름은 실행 때 만들거나 지어낸 값이다.
import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { eq, sql } from "drizzle-orm";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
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
import {
  FAMILY_CODE_RANDOM_BYTES,
  type FamilyCode,
  familyCodeLookup,
  formatFamilyCode,
  makeFamilyCode,
} from "@/core/family/code";
import { CONSENT_TEXT, CONSENT_VERSION } from "@/core/family/consent";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { SELF_TEXT, SETUP_TEXT } from "@/core/family/setup-text";
import { FAMILY_SELF_TEXT } from "@/core/family/text";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import { profiles } from "@/db/schema/learning";
import { families, familyConsents, parentAuth } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { TEST_SETTINGS } from "../fixtures/settings";
import { addChild, emptyHousehold, setupChildrenDb } from "./children-fixture";
import { jar } from "./cookie-jar";
import { NOW, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({
  db: undefined as unknown,
  now: undefined as unknown,
}));
vi.mock("client-only", () => ({}));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: () => {},
  connection: async () => {},
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {} }),
  redirect: (path: string) => {
    throw new Error(`이동 ${path}`);
  },
  // digest 가 있어야 unstable_rethrow 가 Next 의 신호로 알아본다
  unauthorized: () => {
    throw Object.assign(new Error("401"), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;401",
    });
  },
  forbidden: () => {
    throw Object.assign(new Error("403"), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;403",
    });
  },
}));
vi.mock("@/server/clock", () => ({ now: () => stage.now }));
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));

import HomePage from "@/app/(child)/page";
import ParentNoticePage from "@/app/(parent)/parent/notice/page";
import { ParentTabView } from "@/app/(parent)/parent/tabs";
import FirstRunPage from "@/app/(setup)/first-run/page";
import WelcomePage from "@/app/(setup)/welcome/page";
import { submitAccessCode } from "@/server/access/attempts";
import { hashAccessCode } from "@/server/access/code";
import { hasValidAccess } from "@/server/access/guard";
import {
  agreeAtSetup,
  chooseFirstCode,
  makeFirstPin,
  remakeRecoveryAtSetup,
} from "@/server/actions/family-setup";
import { completeFirstRun } from "@/server/actions/first-run";
import {
  changeParentPin,
  openParentDoor,
  resetParentPin,
} from "@/server/actions/parent-door";
import {
  agreeAsParent,
  changeOwnCode,
  renewRecoveryAsParent,
} from "@/server/actions/parent-family-self";
import { SETUP_COOKIE_NAME } from "@/server/family/setup";
import { addChild as addChildAsParent } from "@/server/parent/children";

const MAX_ATTEMPTS = TEST_SETTINGS["parent.pin_max_attempts"].value;
const MS_PER_HOUR = 3_600_000;
const later = (hours: number) => new Date(NOW.getTime() + hours * MS_PER_HOUR);
const HOME_PIN = "135790";
const GUEST_PIN = "246801";
const NEW_PIN = "975310";
const LABEL = "시험용 별명";
const AGREED = { version: CONSENT_VERSION, guardian: true, abroad: true };

let talk: TalkDb;
let db: Db;
let key = "";
let homeCode = "";
let homePinHash = "";
/** 초대받은 집과 그 링크의 값. */
let guest = "";
let link: FamilyCode;
let ip = 0;
let logs: string[] = [];

const newCode = () =>
  makeFamilyCode(new Uint8Array(randomBytes(FAMILY_CODE_RANDOM_BYTES)));
const plainCode = () => randomBytes(8).toString("hex");

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  stage.now = NOW;
  // 마이그레이션 B 가 없앨 색인이다. 없애기 전에는 앱 전체에 PIN 이 하나뿐이다
  await db.execute(sql`DROP INDEX IF EXISTS parent_auth_one_pin_unique`);
  homeCode = plainCode();
  key = await hashAccessCode(homeCode);
  homePinHash = await hash(HOME_PIN);
  process.env.ACCESS_CODE_HASH = key;
});
afterAll(async () => {
  await talk.testDb.drop();
});
beforeEach(async () => {
  stage.now = NOW;
  jar.values.clear();
  jar.written.length = 0;
  await emptyHousehold(db);
  await db.delete(families).where(eq(families.isHome, false));
  await db.update(families).set({
    status: "active",
    codeGeneration: 1,
    codeLookup: null,
    ownCodeSetAt: null,
    keptRecoveryLookup: null,
  });
  link = newCode();
  const [row] = await db
    .insert(families)
    .values({
      label: LABEL,
      status: "invited",
      codeLookup: await familyCodeLookup(link, key),
      inviteExpiresAt: later(24),
      createdAt: NOW,
    })
    .returning({ id: families.id });
  guest = row?.id ?? "";
  logs = [];
  for (const level of ["error", "warn", "info", "log"] as const)
    vi.spyOn(console, level).mockImplementation((...parts: unknown[]) => {
      logs.push(parts.map(String).join(" "));
    });
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ── 재료 ──

const submit = (code: string) => {
  ip += 1;
  return submitAccessCode({
    code,
    confirmed: true,
    ip: `203.0.113.${ip}`,
    now: NOW,
    db,
  });
};
/** 코드를 넣어 들어온 새 기기. */
async function enter(code: string): Promise<string> {
  const result = await submit(code);
  if (result.kind !== "ok") throw new Error(`들어오지 못함(${result.kind})`);
  use(result.token);
  return result.token;
}
const use = (token: string) => {
  jar.values.clear();
  jar.values.set(ACCESS_COOKIE_NAME, token);
};
const familyOf = async (id: string) => {
  const [row] = await db.select().from(families).where(eq(families.id, id));
  if (!row) throw new Error("가족이 없다");
  return row;
};
const setGuest = (over: Partial<typeof families.$inferInsert>) =>
  db.update(families).set(over).where(eq(families.id, guest));
const consentsOf = (id: string) =>
  db.select().from(familyConsents).where(eq(familyConsents.familyId, id));
const pinsOf = (id: string) =>
  db.select().from(parentAuth).where(eq(parentAuth.familyId, id));
const childrenOf = (id: string) =>
  db.select().from(profiles).where(eq(profiles.familyId, id));

/** 쪽을 HTML 로. 다른 곳으로 보내면 그 말을 준다. */
async function shown(page: () => Promise<ReactNode>): Promise<string> {
  try {
    const stream = await renderToReadableStream(await page());
    await stream.allReady;
    return await new Response(stream).text();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("이동 "))
      return error.message;
    throw error;
  }
}
/** 지금 처음 시작 화면의 차례. */
const stepNow = async () => {
  const html = await shown(WelcomePage);
  return /data-welcome-step="([^"]+)"/.exec(html)?.[1] ?? html;
};

const childInput = {
  displayName: "나래",
  englishName: "Narae",
  avatar: AVATARS[0].id,
  topicBundle: TOPIC_BUNDLES[0].id,
  alphabetUnknown: false,
  startLevels: {},
  mic: { result: "failed", code: "not-allowed", browser: "시험" },
};
async function firstPin(): Promise<string> {
  const outcome = await makeFirstPin(GUEST_PIN);
  if (!outcome.ok) throw new Error(`PIN 을 만들지 못함(${outcome.reason})`);
  return outcome.recoveryCode;
}
/** 초대받은 집이 아이까지 만든 상태. 자기 코드를 준다. */
async function settledGuest(): Promise<{ code: string; recovery: string }> {
  await enter(link);
  await agreeAtSetup(AGREED);
  const recovery = await firstPin();
  const code = plainCode();
  expect(await chooseFirstCode(code)).toEqual({ ok: true });
  expect(await completeFirstRun(childInput)).toEqual({ ok: true });
  return { code, recovery };
}
/** 우리 집에 아이와 PIN 을 둔다. */
async function settledHome(): Promise<void> {
  await addChild(db, {
    displayName: "하나",
    englishName: "Hana",
    startLevels: { reading: 1, talk: 1 },
  });
  await db.insert(parentAuth).values({
    kind: "pin",
    familyId: HOME_FAMILY_ID,
    pinHash: homePinHash,
    updatedAt: NOW,
  });
}

// ── 처음 시작 ──

describe("초대받은 집의 처음 시작", () => {
  it("차례마다 닫았다가 다시 열면 멈춘 자리에서 이어지고, 끝나면 홈이 열린다", async () => {
    await enter(link);
    expect(await shown(HomePage)).toBe("이동 /first-run");
    expect(await shown(FirstRunPage)).toBe("이동 /welcome");
    expect(await stepNow()).toBe("consent");

    expect(await agreeAtSetup(AGREED)).toEqual({ ok: true, next: "pin" });
    expect(await stepNow()).toBe("pin");
    expect(await shown(FirstRunPage)).toBe("이동 /welcome");

    await firstPin();
    // 복구 코드는 다시 보일 수 없어, 적어 두었는지 먼저 묻는다
    expect(await stepNow()).toBe("recovery-check");
    expect(await shown(WelcomePage)).toContain(SETUP_TEXT.checkTitle);
    expect(await shown(FirstRunPage)).toBe("이동 /welcome");

    expect(await chooseFirstCode(plainCode())).toEqual({ ok: true });
    expect(await stepNow()).toBe("이동 /first-run");
    // PIN 은 앞에서 정했으므로 이름부터 묻는다
    expect(await shown(FirstRunPage)).toContain('data-first-run-step="name"');

    expect(await completeFirstRun(childInput)).toEqual({ ok: true });
    expect(await stepNow()).toBe("이동 /");
    expect(await shown(HomePage)).toContain("나래");
    expect(await childrenOf(guest)).toHaveLength(1);
    expect(await childrenOf(HOME_FAMILY_ID)).toHaveLength(0);
  });

  it("링크로 들어온 기기에서 자기 코드를 정하면 그 기기만 남고, 앞 링크 대신 자기 코드로 들어온다", async () => {
    const other = await enter(link);
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    const code = plainCode();
    expect(await chooseFirstCode(code)).toEqual({ ok: true });
    expect(await hasValidAccess()).toBe(true);
    expect(await familyOf(guest)).toMatchObject({ ownCodeSetAt: NOW });
    use(other);
    expect(await hasValidAccess()).toBe(false);
    expect((await submit(link)).kind).not.toBe("ok");
    expect((await submit(code)).kind).toBe("ok");
  });

  it("차례를 건너뛴 저장은 받지 않는다", async () => {
    await enter(link);
    expect(await makeFirstPin(GUEST_PIN)).toMatchObject({ reason: "closed" });
    expect(await chooseFirstCode(plainCode())).toMatchObject({
      reason: "closed",
    });
    expect(await completeFirstRun(childInput)).toMatchObject({
      reason: "consent_required",
    });
    await agreeAtSetup(AGREED);
    expect(await completeFirstRun(childInput)).toMatchObject({
      reason: "setup_required",
    });
    await firstPin();
    expect(await completeFirstRun(childInput)).toMatchObject({
      reason: "setup_required",
    });
    expect(await childrenOf(guest)).toHaveLength(0);
    expect((await familyOf(guest)).ownCodeSetAt).toBeNull();
  });

  it("안내의 판이 오르면 아이를 만들기 전의 집은 새 안내부터 다시 본다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    await chooseFirstCode(plainCode());
    await db
      .update(familyConsents)
      .set({ noticeVersion: CONSENT_VERSION - 1 })
      .where(eq(familyConsents.familyId, guest));
    expect(await stepNow()).toBe("consent");
    expect(await completeFirstRun(childInput)).toMatchObject({
      reason: "consent_required",
    });
    expect(await agreeAtSetup(AGREED)).toEqual({ ok: true, next: "child" });
  });

  it("아이 만들기에 PIN 이 섞여 있으면 받지 않는다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    await chooseFirstCode(plainCode());
    expect(
      await completeFirstRun({ ...childInput, pin: NEW_PIN }),
    ).toMatchObject({ reason: "invalid" });
    expect(await childrenOf(guest)).toHaveLength(0);
  });
});

describe("안내와 동의", () => {
  it("두 칸에 모두 표시한 지금 판만 받고, 받기 전에는 아무것도 남기지 않는다", async () => {
    await enter(link);
    for (const input of [
      undefined,
      {},
      { ...AGREED, guardian: false },
      { ...AGREED, abroad: false },
      { version: CONSENT_VERSION, guardian: true },
      { ...AGREED, familyId: HOME_FAMILY_ID },
    ])
      expect(await agreeAtSetup(input)).toEqual({
        ok: false,
        reason: "invalid",
      });
    expect(
      await agreeAtSetup({ ...AGREED, version: CONSENT_VERSION + 1 }),
    ).toEqual({ ok: false, reason: "stale" });
    expect(await consentsOf(guest)).toHaveLength(0);
    expect(await familyOf(guest)).toMatchObject({
      status: "invited",
      startedAt: null,
    });
  });

  it("동의한 때와 판이 남고 '쓰는 중'이 된다. 두 번 눌러도 한 줄이고 때는 바뀌지 않는다", async () => {
    await enter(link);
    await Promise.all([agreeAtSetup(AGREED), agreeAtSetup(AGREED)]);
    stage.now = later(1);
    expect(await agreeAtSetup(AGREED)).toMatchObject({ ok: true });
    const rows = await consentsOf(guest);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      noticeVersion: CONSENT_VERSION,
      agreedAt: NOW,
    });
    expect(await familyOf(guest)).toMatchObject({
      status: "active",
      startedAt: NOW,
    });
    expect(await consentsOf(HOME_FAMILY_ID)).toHaveLength(0);
  });

  it("요청자의 집에는 묻지 않고 처음 시작 화면도 열리지 않는다", async () => {
    await enter(homeCode);
    expect(await stepNow()).toBe("이동 /");
    expect(await agreeAtSetup(AGREED)).toMatchObject({ reason: "invalid" });
    expect(await shown(FirstRunPage)).toContain('data-first-run-step="pin"');
    expect(await consentsOf(HOME_FAMILY_ID)).toHaveLength(0);
  });
});

describe("PIN 과 복구 코드", () => {
  it("두 번 눌러도 PIN 은 하나이고 복구 코드도 한 번만 나온다. 다른 집의 PIN 은 그대로다", async () => {
    await settledHome();
    await enter(link);
    await agreeAtSetup(AGREED);
    const outcomes = await Promise.all([
      makeFirstPin(GUEST_PIN),
      makeFirstPin(NEW_PIN),
    ]);
    expect(outcomes.filter(({ ok }) => ok)).toHaveLength(1);
    expect(outcomes).toContainEqual({ ok: false, reason: "closed" });
    expect(await makeFirstPin(NEW_PIN)).toMatchObject({ reason: "closed" });
    expect(await pinsOf(guest)).toHaveLength(1);
    expect((await pinsOf(HOME_FAMILY_ID))[0]?.pinHash).toBe(homePinHash);
    expect((await familyOf(HOME_FAMILY_ID)).keptRecoveryLookup).toBeNull();
  });

  it("꼴이 틀린 PIN 은 받지 않는다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    for (const pin of ["12345", "1234567", "12345a", 246_801, null])
      expect(await makeFirstPin(pin)).toMatchObject({ reason: "invalid" });
    expect(await pinsOf(guest)).toHaveLength(0);
  });

  it("적기 전에 닫았으면 PIN 을 넣어 새로 만들고, 앞 코드는 통하지 않는다. 틀리면 PIN 화면과 같이 센다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    const lost = await firstPin();
    expect(await remakeRecoveryAtSetup(NEW_PIN)).toMatchObject({
      reason: "wrong",
    });
    expect((await pinsOf(guest))[0]?.failedCount).toBe(1);
    const made = await remakeRecoveryAtSetup(GUEST_PIN);
    if (!made.ok) throw new Error(made.reason);
    expect(made.recoveryCode).not.toBe(lost);
    expect(await resetParentPin({ code: lost, newPin: NEW_PIN })).toMatchObject(
      { ok: false },
    );
    expect(
      await resetParentPin({ code: made.recoveryCode, newPin: NEW_PIN }),
    ).toMatchObject({ ok: true });
  });

  it("복구 코드는 답에만 있고 DB · 로그 · 쿠키 · 다시 연 화면 어디에도 없다", async () => {
    await settledHome();
    const { recovery } = await settledGuest();
    expect(await openParentDoor(GUEST_PIN)).toEqual({ ok: true });
    const renewed = await renewRecoveryAsParent(GUEST_PIN, guest);
    if (!renewed.ok) throw new Error(renewed.reason);
    const tables = await db.execute<{ name: string }>(
      sql`SELECT table_name AS name FROM information_schema.tables
          WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    expect(tables.length).toBeGreaterThan(10);
    const kept: string[] = [
      ...logs,
      ...jar.written.map(({ value }) => value),
      await shown(HomePage),
      await shown(() => ParentTabView({ tab: "home" })),
      await shown(() => ParentTabView({ tab: "settings" })),
    ];
    for (const { name } of tables) {
      const rows = await db.execute(sql`SELECT * FROM ${sql.identifier(name)}`);
      kept.push(JSON.stringify([...rows]));
    }
    const all = kept.join("\n").toUpperCase();
    for (const code of [recovery, renewed.recoveryCode]) {
      expect(all).not.toContain(code.toUpperCase());
      expect(all).not.toContain(code.replaceAll("-", "").toUpperCase());
    }
  });
});

describe("처음 시작의 액션이 통하지 않는 때", () => {
  const CLOSED = { ok: false, reason: "closed" };
  /** 그 집의 PIN · 코드 · 복구 코드 · 동의. */
  const stateOf = async (id: string) => ({
    family: await familyOf(id),
    pins: await pinsOf(id),
    consents: await consentsOf(id),
  });
  /** 네 액션을 모두 부른다. PIN 은 맞는 값을 넣는다. */
  const callAll = async (pin: string) => ({
    agree: await agreeAtSetup(AGREED),
    pin: await makeFirstPin(NEW_PIN),
    recovery: await remakeRecoveryAtSetup(pin),
    code: await chooseFirstCode(plainCode()),
  });

  it("처음 시작을 마친 집에서는 가족 코드로 들어온 기기도, PIN 을 만든 기기의 표지가 있어도 넷 다 거절되고 아무것도 바뀌지 않는다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    const mark = jar.values.get(SETUP_COOKIE_NAME) ?? "";
    expect(mark).not.toBe("");
    const code = plainCode();
    await chooseFirstCode(code);
    await completeFirstRun(childInput);
    const before = await stateOf(guest);
    const refused = {
      agree: { ok: false, reason: "stale" },
      pin: CLOSED,
      recovery: CLOSED,
      code: CLOSED,
    };
    await enter(code);
    expect(await callAll(GUEST_PIN)).toEqual(refused);
    jar.values.set(SETUP_COOKIE_NAME, mark);
    expect(await callAll(GUEST_PIN)).toEqual(refused);
    expect(await stateOf(guest)).toEqual(before);
  });

  it("요청자의 집에서도 넷 다 거절된다", async () => {
    await settledHome();
    await enter(homeCode);
    const before = await stateOf(HOME_FAMILY_ID);
    const outcomes = await callAll(HOME_PIN);
    expect(Object.values(outcomes).map(({ ok }) => ok)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(await stateOf(HOME_FAMILY_ID)).toEqual(before);
  });

  it("같은 초대 링크로 들어온 다른 기기는 PIN 을 알아도 복구 코드를 받지 못하고, 틀린 횟수도 세지 않는다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    const mark = jar.values.get(SETUP_COOKIE_NAME) ?? "";
    const before = await stateOf(guest);

    await enter(link);
    expect(await remakeRecoveryAtSetup(GUEST_PIN)).toEqual(CLOSED);
    expect(await remakeRecoveryAtSetup(NEW_PIN)).toEqual(CLOSED);
    // 지어낸 표지
    for (const fake of ["1", `${mark}A`, "A".repeat(mark.length)]) {
      jar.values.set(SETUP_COOKIE_NAME, fake);
      expect(await remakeRecoveryAtSetup(GUEST_PIN)).toEqual(CLOSED);
    }
    expect(await shown(WelcomePage)).toContain(SETUP_TEXT.checkElsewhere);
    expect(await stateOf(guest)).toEqual(before);

    jar.values.set(SETUP_COOKIE_NAME, mark);
    expect(await shown(WelcomePage)).toContain(SETUP_TEXT.remake);
    expect(await remakeRecoveryAtSetup(GUEST_PIN)).toMatchObject({ ok: true });
  });

  it("표지는 처음 시작 화면에만 붙고, 자기 코드를 정하면 지워진다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    const given = jar.written.find(({ name }) => name === SETUP_COOKIE_NAME);
    expect(given?.options).toMatchObject({
      httpOnly: true,
      sameSite: "strict",
      path: "/welcome",
    });
    await chooseFirstCode(plainCode());
    expect(jar.values.has(SETUP_COOKIE_NAME)).toBe(false);
  });

  it("아이가 있는 집이 새 링크를 받은 때에도 복구 코드와 PIN 은 처음 시작 화면에서 만들 수 없다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    const mark = jar.values.get(SETUP_COOKIE_NAME) ?? "";
    await chooseFirstCode(plainCode());
    await completeFirstRun(childInput);
    await setGuest({ ownCodeSetAt: null });
    jar.values.set(SETUP_COOKIE_NAME, mark);
    expect(await remakeRecoveryAtSetup(GUEST_PIN)).toEqual(CLOSED);
    expect(await makeFirstPin(NEW_PIN)).toEqual(CLOSED);
  });
});

describe("자기 코드", () => {
  it("두 번 눌러도 한 번만 정해지고, 처음 정하는 화면으로는 다시 바꿀 수 없다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    const code = plainCode();
    const outcomes = await Promise.all([
      chooseFirstCode(code),
      chooseFirstCode(code),
    ]);
    expect(outcomes.filter(({ ok }) => ok)).toHaveLength(1);
    expect((await submit(code)).kind).toBe("ok");
    const { codeGeneration } = await familyOf(guest);
    expect(await chooseFirstCode(plainCode())).toMatchObject({
      reason: "closed",
    });
    expect((await familyOf(guest)).codeGeneration).toBe(codeGeneration);
    await enter(homeCode);
    expect(await chooseFirstCode(plainCode())).toMatchObject({
      reason: "closed",
    });
    expect((await familyOf(HOME_FAMILY_ID)).ownCodeSetAt).toBeNull();
  });

  it("쉬운 코드도 받고, 짧거나 다른 집이 쓰는 코드는 받지 않는다", async () => {
    await enter(link);
    await agreeAtSetup(AGREED);
    await firstPin();
    expect(await chooseFirstCode("abc12")).toMatchObject({ reason: "invalid" });
    expect(await chooseFirstCode(homeCode)).toMatchObject({ reason: "taken" });
    expect(await chooseFirstCode("123456")).toEqual({ ok: true });
  });

  it("요청자가 새 링크를 만들어 준 집은 아이의 화면보다 먼저 코드를 다시 정한다", async () => {
    await settledGuest();
    const next = newCode();
    await setGuest({
      codeLookup: await familyCodeLookup(next, key),
      ownCodeSetAt: null,
    });
    await enter(next);
    expect(await shown(HomePage)).toBe("이동 /welcome");
    expect(await stepNow()).toBe("own-code");
    expect(await chooseFirstCode(plainCode())).toEqual({ ok: true });
    expect(await shown(HomePage)).toContain("나래");
  });
});

// ── 부모 화면 ──

describe("'우리 가족' 칸", () => {
  it("부모 화면을 열지 않으면 바꿀 수 없다", async () => {
    await settledGuest();
    const before = await familyOf(guest);
    // PIN 화면으로 보내거나 거절한다
    await expect(changeOwnCode(plainCode(), guest)).rejects.toThrow();
    await expect(renewRecoveryAsParent(GUEST_PIN, guest)).rejects.toThrow();
    await expect(agreeAsParent(AGREED, guest)).rejects.toThrow();
    expect(await familyOf(guest)).toEqual(before);
  });

  it("자기 코드를 바꾸면 누른 기기는 남고 다른 기기는 나간다. 다른 집에는 영향이 없다", async () => {
    await settledHome();
    const homeDevice = await enter(homeCode);
    const { code } = await settledGuest();
    const other = await enter(code);
    await enter(code);
    await openParentDoor(GUEST_PIN);
    const home = await familyOf(HOME_FAMILY_ID);
    const next = plainCode();
    expect(await changeOwnCode(next, guest)).toEqual({ ok: true });
    expect(await hasValidAccess()).toBe(true);
    expect(await shown(() => ParentTabView({ tab: "settings" }))).toContain(
      FAMILY_SELF_TEXT.title,
    );
    use(other);
    expect(await hasValidAccess()).toBe(false);
    use(homeDevice);
    expect(await hasValidAccess()).toBe(true);
    expect(await familyOf(HOME_FAMILY_ID)).toEqual(home);
    expect((await submit(code)).kind).not.toBe("ok");
    expect((await submit(next)).kind).toBe("ok");
  });

  it("화면이 그려진 집과 지금 이 기기의 집이 다르면 코드 · 복구 코드 · 동의를 바꾸지 않는다", async () => {
    await settledHome();
    const { code } = await settledGuest();
    await enter(code);
    await openParentDoor(GUEST_PIN);
    const before = [
      await familyOf(guest),
      await familyOf(HOME_FAMILY_ID),
      await consentsOf(guest),
      await pinsOf(guest),
    ];
    for (const screen of [HOME_FAMILY_ID, undefined]) {
      expect(await changeOwnCode(plainCode(), screen)).toEqual({
        ok: false,
        reason: "unavailable",
      });
      // PIN 이 틀려도 세지 않는다
      for (const pin of [GUEST_PIN, NEW_PIN])
        expect(await renewRecoveryAsParent(pin, screen)).toEqual({
          ok: false,
          reason: "unavailable",
        });
      expect(await agreeAsParent(AGREED, screen)).toEqual({
        ok: false,
        reason: "stale",
      });
    }
    expect([
      await familyOf(guest),
      await familyOf(HOME_FAMILY_ID),
      await consentsOf(guest),
      await pinsOf(guest),
    ]).toEqual(before);
  });

  it("누른 사이 코드가 바뀌어 이 기기가 나가면 '지금은 안 돼요'가 아니라 401 로 답한다", async () => {
    const { code } = await settledGuest();
    const calls: Record<string, () => Promise<unknown>> = {
      열기: () => openParentDoor(GUEST_PIN),
      바꾸기: () => changeParentPin({ pin: GUEST_PIN, newPin: "12" }),
      다시: () => resetParentPin({ code: "틀린 코드", newPin: NEW_PIN }),
      복구: () => renewRecoveryAsParent("12", guest),
    };
    for (const [name, call] of Object.entries(calls)) {
      let left = 0;
      // 접근 쿠키를 몇 번 읽은 뒤에 나가게 되는지를 하나씩 늘려, 액션 안의 어느 읽기에서 나가도 본다
      for (let reads = 1; reads <= 5; reads += 1) {
        await enter(code);
        await openParentDoor(GUEST_PIN);
        const get = jar.values.get.bind(jar.values);
        let seen = 0;
        const spy = vi.spyOn(jar.values, "get").mockImplementation((key) => {
          if (key !== ACCESS_COOKIE_NAME) return get(key);
          seen += 1;
          return seen > reads ? undefined : get(key);
        });
        const outcome = await call().catch((error: Error) => error.message);
        spy.mockRestore();
        if (seen > reads) {
          expect(outcome, `${name} ${reads}`).toBe("401");
          left += 1;
        }
      }
      expect(left, name).toBeGreaterThan(0);
    }
  });

  it("복구 코드를 새로 만들 때도 PIN 을 다시 확인하고, 여러 번 틀리면 잠긴다", async () => {
    const { recovery } = await settledGuest();
    await openParentDoor(GUEST_PIN);
    for (let i = 0; i < MAX_ATTEMPTS; i += 1)
      expect((await renewRecoveryAsParent(NEW_PIN, guest)).ok).toBe(false);
    expect(await renewRecoveryAsParent(GUEST_PIN, guest)).toMatchObject({
      reason: "locked",
    });
    // 잠긴 때에도 복구 코드로는 PIN 을 다시 정할 수 있고 새 코드가 나온다
    const reset = await resetParentPin({ code: recovery, newPin: NEW_PIN });
    if (!reset.ok) throw new Error(reset.reason);
    expect(reset.recoveryCode).not.toBe(recovery);
    expect(await openParentDoor(NEW_PIN)).toEqual({ ok: true });
  });

  it("복구 코드가 없는 집에만 학습 현황 맨 위에 한 줄이 나온다. 요청자의 집에도 칸이 있고 지우기와 동의는 없다", async () => {
    await settledHome();
    await enter(homeCode);
    await openParentDoor(HOME_PIN);
    const home = () => shown(() => ParentTabView({ tab: "home" }));
    const settings = () => shown(() => ParentTabView({ tab: "settings" }));
    expect(await home()).toContain(SELF_TEXT.noRecoveryLine);
    expect(await home()).not.toContain(SELF_TEXT.noticeLine);
    const before = await settings();
    expect(before).toContain(FAMILY_SELF_TEXT.title);
    expect(before).toContain(SELF_TEXT.recoveryNone);
    expect(before).not.toContain(FAMILY_SELF_TEXT.erase);
    expect(before).not.toContain("data-panel-trouble");

    const made = await renewRecoveryAsParent(HOME_PIN, HOME_FAMILY_ID);
    if (!made.ok) throw new Error(made.reason);
    expect(made.recoveryCode).toBe(
      formatFamilyCode(made.recoveryCode.replaceAll("-", "") as FamilyCode),
    );
    expect(await home()).not.toContain("data-family-notice");
    expect(await settings()).toContain(SELF_TEXT.recoveryMade);
    const notice = await shown(ParentNoticePage);
    expect(notice).toContain(CONSENT_TEXT.title);
    expect(notice).not.toContain(CONSENT_TEXT.again);
  });

  it("안내의 판이 오르면 부모 화면에서 다시 동의한다. 그때까지 아이의 화면은 열리고, 아이는 더할 수 없다", async () => {
    await settledGuest();
    await db
      .update(familyConsents)
      .set({ noticeVersion: CONSENT_VERSION - 1 })
      .where(eq(familyConsents.familyId, guest));
    await openParentDoor(GUEST_PIN);
    const home = () => shown(() => ParentTabView({ tab: "home" }));
    expect(await shown(HomePage)).toContain("나래");
    expect(await home()).toContain(SELF_TEXT.noticeLine);
    expect(await shown(ParentNoticePage)).toContain(CONSENT_TEXT.again);
    const { mic: _mic, ...second } = childInput;
    const add = (id: string) =>
      addChildAsParent(
        id,
        {
          ...second,
          displayName: "보미",
          englishName: "Bomi",
          avatar: AVATARS[1].id,
        },
        { now: () => NOW },
      );
    expect(await add("11111111-1111-4111-8111-111111111111")).toEqual({
      ok: false,
      reason: "unavailable",
    });
    // 아이가 있는 집의 동의는 부모 화면에서만 받는다
    expect(await agreeAtSetup(AGREED)).toMatchObject({ reason: "stale" });
    expect(await agreeAsParent(AGREED, guest)).toMatchObject({ ok: true });
    expect(await consentsOf(guest)).toHaveLength(2);
    expect(await home()).not.toContain(SELF_TEXT.noticeLine);
    expect(await shown(ParentNoticePage)).not.toContain(CONSENT_TEXT.again);
    expect(await add("11111111-1111-4111-8111-111111111111")).toEqual({
      ok: true,
    });
  });
});
