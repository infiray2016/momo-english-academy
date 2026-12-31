// 두 가족이 한 DB 를 쓸 때의 들어오기 · 아이 · PIN(다른 가족 spec 설계 2 ~ 4, 수용 기준 6 ~ 10 · 14 · 15 의 서버 몫, 13절 C366 ~ C371).
// 코드 · PIN · 이름은 실행 때 만들거나 지어낸 값이다.
import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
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
import { ACCESS_COOKIE_NAME, issueAccessToken } from "@/core/access-token";
import {
  FAMILY_CODE_RANDOM_BYTES,
  type FamilyCode,
  familyCodeLookup,
  formatFamilyCode,
  makeFamilyCode,
  parseFamilyCode,
  recoveryCodeLookup,
} from "@/core/family/code";
import { CONSENT_VERSION } from "@/core/family/consent";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { AVATARS, TOPIC_BUNDLES } from "@/core/profile/start";
import { profiles } from "@/db/schema/learning";
import {
  families,
  familyConsents,
  parentAlerts,
  parentAuth,
} from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  addChild,
  addSession,
  emptyHousehold,
  pick,
  setupChildrenDb,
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
  forbidden: () => {
    throw new Error("403");
  },
}));
vi.mock("@/server/clock", () => ({ now: () => NOW }));
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));

import { POST as submitRoute } from "@/app/(setup)/access/submit/route";
import { POST as rememberChild } from "@/app/api/child/remember/route";
import { submitAccessCode } from "@/server/access/attempts";
import { hashAccessCode } from "@/server/access/code";
import { issueFamilyCookie } from "@/server/access/family";
import { hasValidAccess, requireAccess } from "@/server/access/guard";
import { setOwnCode } from "@/server/access/own-code";
import { chooseChild } from "@/server/actions/child";
import { completeFirstRun } from "@/server/actions/first-run";
import { openParentDoor, resetParentPin } from "@/server/actions/parent-door";
import { recordVoiceNote } from "@/server/alerts/voice-note";
import { addChild as addChildAsParent } from "@/server/parent/children";
import {
  hasRecoveryCode,
  makeRecoveryCode,
  RECOVERY_HASH_ENV,
  readDoorView,
  renewRecoveryCode,
} from "@/server/parent/pin";
import { PARENT_COOKIE_NAME, readParentSession } from "@/server/parent/session";
import {
  readChildFrame,
  readHouseholdChildren,
  readHouseholdProfile,
} from "@/server/profile";

const MAX_ATTEMPTS = TEST_SETTINGS["parent.pin_max_attempts"].value;
const MS_PER_HOUR = 3_600_000;
const later = (hours: number) => new Date(NOW.getTime() + hours * MS_PER_HOUR);
const HOME_PIN = "135790";
const GUEST_PIN = "246801";
const NEW_PIN = "975310";
const LABEL = "시험용 별명";

let talk: TalkDb;
let db: Db;
let key = "";
let homeCode = "";
let homeRecovery = "";
let homePinHash = "";
let guestPinHash = "";
/** 초대받은 집과 그 코드. */
let guest = "";
let guestCode: FamilyCode;
let ip = 0;

const newCode = () =>
  makeFamilyCode(new Uint8Array(randomBytes(FAMILY_CODE_RANDOM_BYTES)));
const plainCode = () => randomBytes(8).toString("hex");

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  // 마이그레이션 B 가 없앨 색인이다. 없애기 전에는 앱 전체에 PIN 이 하나뿐이다
  await db.execute(sql`DROP INDEX IF EXISTS parent_auth_one_pin_unique`);
  homeCode = plainCode();
  homeRecovery = plainCode();
  key = await hashAccessCode(homeCode);
  homePinHash = await hash(HOME_PIN);
  guestPinHash = await hash(GUEST_PIN);
  process.env.ACCESS_CODE_HASH = key;
  process.env[RECOVERY_HASH_ENV] = await hashAccessCode(homeRecovery);
});
afterAll(async () => {
  await talk.testDb.drop();
});
beforeEach(async () => {
  jar.values.clear();
  jar.written.length = 0;
  await emptyHousehold(db);
  await db.delete(families).where(eq(families.isHome, false));
  await db
    .update(families)
    .set({ status: "active", codeGeneration: 1, codeLookup: null });
  guestCode = newCode();
  const [row] = await db
    .insert(families)
    .values({
      label: LABEL,
      status: "invited",
      codeLookup: await familyCodeLookup(guestCode, key),
      inviteExpiresAt: later(24),
      createdAt: NOW,
    })
    .returning({ id: families.id });
  guest = row?.id ?? "";
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ── 재료 ──

/** 새 IP 에서 코드를 넣고 집 이름에 '네'까지 누른다. */
const submit = (code: string) => {
  ip += 1;
  return submitFrom(`203.0.113.${ip}`, code, true);
};
const submitFrom = (from: string, code: string, confirmed = false) =>
  submitAccessCode({ code, confirmed, ip: from, now: NOW, db });
/** 코드를 넣어 들어온 새 기기. */
async function enter(code: string): Promise<string> {
  const result = await submit(code);
  if (result.kind !== "ok") throw new Error(`들어오지 못함(${result.kind})`);
  jar.values.clear();
  jar.values.set(ACCESS_COOKIE_NAME, result.token);
  return result.token;
}
const use = (token: string) => {
  jar.values.clear();
  jar.values.set(ACCESS_COOKIE_NAME, token);
};
const setFamily = (id: string, over: Partial<typeof families.$inferInsert>) =>
  db.update(families).set(over).where(eq(families.id, id));
const familyOf = async (id: string) => {
  const [row] = await db.select().from(families).where(eq(families.id, id));
  if (!row) throw new Error("가족이 없다");
  return row;
};
const agree = () =>
  db.insert(familyConsents).values({
    familyId: guest,
    noticeVersion: CONSENT_VERSION,
    agreedAt: NOW,
  });
const child = async (familyId: string, displayName: string, name: string) => {
  const id = await addChild(db, {
    displayName,
    englishName: name,
    startLevels: { reading: 1, talk: 1 },
  });
  await db.update(profiles).set({ familyId }).where(eq(profiles.id, id));
  return id;
};
const pinOf = async (familyId: string) => {
  const [row] = await db
    .select()
    .from(parentAuth)
    .where(eq(parentAuth.familyId, familyId));
  if (!row) throw new Error("PIN 이 없다");
  return row;
};
async function setPins(): Promise<void> {
  await db.insert(parentAuth).values([
    {
      kind: "pin",
      familyId: HOME_FAMILY_ID,
      pinHash: homePinHash,
      updatedAt: NOW,
    },
    { kind: "pin", familyId: guest, pinHash: guestPinHash, updatedAt: NOW },
  ]);
}
const firstRunInput = {
  pin: GUEST_PIN,
  displayName: "하나",
  englishName: "Hana",
  avatar: AVATARS[0].id,
  topicBundle: TOPIC_BUNDLES[0].id,
  alphabetUnknown: false,
  startLevels: {},
  mic: { result: "failed", code: "not-allowed", browser: "시험" },
};
const post = (path: string, body: unknown) =>
  new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: {
      host: "localhost",
      origin: "http://localhost",
      "content-type": "application/json",
      "x-real-ip": "198.51.100.1",
    },
    body: JSON.stringify(body),
  });

// ── 들어오기 ──

describe("가족 코드로 들어오기", () => {
  it("우리 집의 코드는 v1 쿠키를 주고, 초대한 집의 코드는 그 집의 v2 쿠키를 준다. 들어오기만 해서는 '쓰는 중'이 되지 않는다", async () => {
    expect(await enter(homeCode)).toMatch(/^v1\./);
    await expect(requireAccess()).resolves.toBeDefined();
    for (const typed of [
      guestCode,
      formatFamilyCode(guestCode),
      formatFamilyCode(guestCode).toLowerCase(),
    ]) {
      const token = await enter(typed);
      expect(token.split(".").slice(2, 4)).toEqual([guest, "1"]);
      await expect(requireAccess()).resolves.toBeDefined();
    }
    expect(await familyOf(guest)).toMatchObject({
      status: "invited",
      startedAt: null,
    });
  });

  it("틀린 코드 · 거둔 초대 · 기한이 지난 초대 · 멈춘 집은 답이 같고 똑같이 센다. IP 행에는 가족이 없다", async () => {
    const tries: (() => Promise<unknown>)[] = [
      async () => {},
      () => setFamily(guest, { inviteExpiresAt: NOW }),
      () => setFamily(guest, { status: "paused" }),
      () => db.delete(families).where(eq(families.id, guest)),
    ];
    for (const [i, before] of tries.entries()) {
      await db.delete(parentAuth);
      await before();
      expect(await submit(i === 0 ? newCode() : guestCode)).toEqual({
        kind: "wrong",
      });
      expect(await db.select().from(parentAuth)).toMatchObject([
        { kind: "access_ip", familyId: null, failedCount: 1 },
      ]);
    }
  });

  it("우리 집이 새 코드를 만들면 환경 변수의 코드는 통하지 않고, 새 코드로 들어온 기기만 남는다", async () => {
    const old = await enter(homeCode);
    const next = newCode();
    await setFamily(HOME_FAMILY_ID, {
      codeGeneration: 2,
      codeLookup: await familyCodeLookup(next, key),
    });
    await expect(requireAccess()).rejects.toThrow("401");
    expect(await submit(homeCode)).toEqual({ kind: "wrong" });
    expect((await enter(next)).split(".").slice(0, 4)).toEqual([
      "v2",
      expect.any(String),
      HOME_FAMILY_ID,
      "2",
    ]);
    await expect(requireAccess()).resolves.toBeDefined();
    use(old);
    await expect(requireAccess()).rejects.toThrow("401");
  });

  it("한 집이 새 코드를 만들면 그 집의 다른 기기만 다음 요청에서 나가고, 새 쿠키를 받은 기기와 다른 집은 그대로다", async () => {
    const home = await enter(homeCode);
    const lost = await enter(guestCode);
    await setFamily(guest, { codeGeneration: 2 });
    use(
      await issueFamilyCookie({
        familyId: guest,
        generation: 2,
        keyMaterial: key,
        now: NOW,
        ttlSeconds: 60,
      }),
    );
    await expect(requireAccess()).resolves.toBeDefined();
    use(home);
    await expect(requireAccess()).resolves.toBeDefined();
    use(lost);
    await expect(requireAccess()).rejects.toThrow("401");
    expect(await hasValidAccess()).toBe(false);
  });

  it("전에 받은 v1 쿠키는 코드를 다시 넣지 않아도 우리 집으로 열린다", async () => {
    const mine = await child(HOME_FAMILY_ID, "가온", "Gaon");
    await child(guest, "나래", "Narae");
    use(
      await issueAccessToken({
        keyMaterial: key,
        now: NOW,
        ttlSeconds: 60,
        nonce: new Uint8Array(randomBytes(16)),
      }),
    );
    expect((await readHouseholdProfile())?.id).toBe(mine);
  });

  it("쿠키에는 별명 · 코드가 없고, DB 오류로 제출이 실패해도 로그에 코드와 찾기값이 없다", async () => {
    const lookup = await familyCodeLookup(guestCode, key);
    const token = await enter(guestCode);
    for (const secret of [guestCode, lookup, LABEL])
      expect(token).not.toContain(secret);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    stage.db = new Proxy(db, {
      get: (target, name, receiver) =>
        name === "transaction"
          ? async () => {
              throw new Error(`Failed query\nparams: ${guestCode},${lookup}`);
            }
          : Reflect.get(target, name, receiver),
    });
    try {
      const response = await submitRoute(
        post("/access/submit", { code: guestCode }),
      );
      expect(response.status).toBe(503);
      expect(response.headers.get("set-cookie")).toBeNull();
    } finally {
      stage.db = db;
    }
    const written = log.mock.calls.flat().join(" ");
    expect(written).toContain("접근 코드 제출 실패");
    for (const secret of [guestCode, lookup, LABEL])
      expect(written).not.toContain(secret);
  });
});

describe("집 이름 확인", () => {
  it("맞는 코드나 링크의 값에는 먼저 쿠키 없이 집 이름만 주고, '네'를 누른 요청에 쿠키를 준다", async () => {
    const first = await submitRoute(
      post("/access/submit", { code: guestCode }),
    );
    expect(first.status).toBe(200);
    expect(first.headers.get("set-cookie")).toBeNull();
    expect(await first.json()).toEqual({ result: "confirm", home: LABEL });
    const second = await submitRoute(
      post("/access/submit", { code: guestCode, confirmed: true }),
    );
    expect(second.status).toBe(204);
    expect(second.headers.get("set-cookie")).toContain(`v2.`);
  });

  it("우리 집으로 들어와 있는 기기에도 묻고, 우리 집의 환경 변수 코드에는 묻지 않는다", async () => {
    await enter(homeCode);
    expect(await submitFrom("203.0.113.200", guestCode)).toEqual({
      kind: "confirm",
      home: LABEL,
    });
    expect(await submitFrom("203.0.113.200", homeCode)).toMatchObject({
      kind: "ok",
    });
    // 큰 글자와 작은 글자를 가린다
    expect(
      await submitFrom("203.0.113.200", homeCode.toUpperCase()),
    ).toMatchObject({ kind: "wrong" });
  });

  it("집 이름을 본 사이에 초대를 거두면 '네'를 눌러도 들어오지 못하고 틀린 것으로 센다", async () => {
    const from = "203.0.113.201";
    expect((await submitFrom(from, guestCode)).kind).toBe("confirm");
    await setFamily(guest, { codeLookup: null });
    expect(await submitFrom(from, guestCode, true)).toEqual({ kind: "wrong" });
  });
});

describe("틀린 횟수", () => {
  it("코드 넣기와 '네' 단계가 한 셈이고, 맞는 코드를 사이에 넣어도 되돌아가지 않는다. 잠기면 두 단계 모두 막힌다", async () => {
    const from = "203.0.113.202";
    for (let i = 1; i < MAX_ATTEMPTS; i += 1) {
      expect(await submitFrom(from, newCode(), i % 2 === 0)).toEqual({
        kind: "wrong",
      });
      expect((await submitFrom(from, guestCode, true)).kind).toBe("ok");
      expect((await submitFrom(from, homeCode)).kind).toBe("ok");
    }
    expect((await submitFrom(from, newCode())).kind).toBe("locked");
    for (const confirmed of [false, true])
      expect((await submitFrom(from, guestCode, confirmed)).kind).toBe(
        "locked",
      );
  });

  it("틀린 적이 없으면 IP 를 남기지 않는다", async () => {
    await db.delete(parentAuth);
    await submitFrom("203.0.113.203", guestCode);
    await submitFrom("203.0.113.203", guestCode, true);
    expect(await db.$count(parentAuth)).toBe(0);
  });
});

describe("자기 코드 정하기", () => {
  const TAKEN = { ok: false, reason: "taken" };
  beforeEach(async () => {
    await db.delete(parentAuth);
  });
  /** 다른 집 하나. 그 집이 정한 코드와 함께. */
  const neighbor = async (code: string) => {
    const parsed = parseFamilyCode(code);
    if (!parsed) throw new Error("코드의 꼴이 아니다");
    await db.insert(families).values({
      label: "옆집",
      status: "active",
      codeLookup: await familyCodeLookup(parsed, key),
      createdAt: NOW,
    });
  };

  it("정하면 누른 기기만 새 쿠키로 남고, 링크와 다른 기기는 통하지 않는다. 큰 글자와 작은 글자를 가리지 않고 다시 들어온다", async () => {
    const other = await enter(guestCode);
    await enter(guestCode);
    expect(await setOwnCode("gureum-1")).toEqual({ ok: true });
    const mine = jar.values.get(ACCESS_COOKIE_NAME) ?? "";
    expect(jar.written.at(-1)).toMatchObject({
      name: ACCESS_COOKIE_NAME,
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: true },
    });
    expect(mine.split(".").slice(2, 4)).toEqual([guest, "2"]);
    await expect(requireAccess()).resolves.toBeDefined();
    use(other);
    await expect(requireAccess()).rejects.toThrow("401");
    expect(await submit(guestCode)).toEqual({ kind: "wrong" });
    for (const typed of ["gureum1", "GUREUM1", " Gureum 1 "])
      expect((await enter(typed)).split(".")[2]).toBe(guest);
    // 우리 집은 그대로다
    expect(await enter(homeCode)).toMatch(/^v1\./);
  });

  it("숫자 여섯도 받고, 꼴이 틀리면 저장하지도 세지도 않는다", async () => {
    await enter(guestCode);
    for (const typed of ["12345", "구름코드여섯", "", 123456, null])
      expect(await setOwnCode(typed)).toEqual({ ok: false, reason: "invalid" });
    expect(await db.$count(parentAuth)).toBe(0);
    expect((await familyOf(guest)).codeGeneration).toBe(1);
    expect(await setOwnCode("123456")).toEqual({ ok: true });
    expect((await enter("123456")).split(".")[2]).toBe(guest);
  });

  it("다른 집의 코드와 우리 집의 환경 변수 코드는 받지 않고, 아무것도 바뀌지 않는다", async () => {
    await neighbor("star77");
    const token = await enter(guestCode);
    const before = await familyOf(guest);
    for (const typed of ["STAR77", homeCode, homeCode.toUpperCase()])
      expect(await setOwnCode(typed), "겹친 코드").toEqual(TAKEN);
    expect(await familyOf(guest)).toEqual(before);
    expect(jar.values.get(ACCESS_COOKIE_NAME)).toBe(token);
    expect(await db.select().from(parentAuth)).toMatchObject([
      { kind: "access_ip", failedCount: 3 },
    ]);
  });

  it("거절된 횟수를 세어 잠그고, 받아 준 코드를 사이에 정해도 되돌아가지 않는다. 코드 넣기와 한 셈이다", async () => {
    await neighbor("star77");
    await enter(guestCode);
    for (let i = 1; i < MAX_ATTEMPTS; i += 1) {
      expect(await setOwnCode("star77")).toEqual(TAKEN);
      expect(await setOwnCode(`mine00${i}`)).toEqual({ ok: true });
    }
    const locked = { ok: false, reason: "locked" };
    expect(await setOwnCode("star77")).toEqual(locked);
    expect(await setOwnCode("mine99")).toEqual(locked);
    // 시험의 요청에는 IP 머리글이 없어 'unknown' 으로 센다
    expect((await submitFrom("unknown", "star77", true)).kind).toBe("locked");
  });

  it("우리 집이 정하면 환경 변수의 코드 대신 새 코드가 통하고, 그때부터는 집 이름을 묻는다", async () => {
    await enter(homeCode);
    expect(await setOwnCode("ourhome1")).toEqual({ ok: true });
    await expect(requireAccess()).resolves.toBeDefined();
    expect(await submit(homeCode)).toEqual({ kind: "wrong" });
    expect(await submitFrom("203.0.113.204", "OurHome1")).toMatchObject({
      kind: "confirm",
    });
    expect((await enter("OurHome1")).split(".").slice(2, 4)).toEqual([
      HOME_FAMILY_ID,
      "2",
    ]);
  });

  it("들어오지 않은 기기는 정할 수 없고, DB 오류의 로그에 코드와 찾기값이 없다", async () => {
    jar.values.clear();
    await expect(setOwnCode("gureum1")).rejects.toThrow("401");
    await enter(guestCode);
    const lookup = await familyCodeLookup("GUREUM1" as FamilyCode, key);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    stage.db = new Proxy(db, {
      get: (target, name, receiver) =>
        name === "transaction"
          ? async () => {
              throw new Error(`Failed query\nparams: gureum1,${lookup}`);
            }
          : Reflect.get(target, name, receiver),
    });
    try {
      expect(await setOwnCode("gureum1")).toEqual({
        ok: false,
        reason: "unavailable",
      });
    } finally {
      stage.db = db;
    }
    const written = log.mock.calls.flat().join(" ");
    expect(written).toContain("가족 코드 정하기 실패");
    expect(written).not.toMatch(/gureum1/i);
    expect(written).not.toContain(lookup);
  });
});

describe("멈춘 집", () => {
  it("쪽 · 서버 액션 · 끝점이 403 이고, 다시 열면 기록이 그대로다. 코드 화면으로 가지 않는다", async () => {
    const id = await child(guest, "나래", "Narae");
    await setFamily(guest, { status: "active" });
    await enter(guestCode);
    await setFamily(guest, { status: "paused", pausedAt: NOW });
    await expect(requireAccess()).rejects.toThrow("403");
    await expect(chooseChild(id)).rejects.toThrow("403");
    await expect(completeFirstRun(firstRunInput)).rejects.toThrow("403");
    await expect(openParentDoor(GUEST_PIN)).rejects.toThrow("403");
    await expect(
      rememberChild(post("/api/child/remember", {})),
    ).rejects.toThrow("403");
    expect(await hasValidAccess()).toBe(true);
    await setFamily(guest, { status: "active", pausedAt: null });
    expect((await readHouseholdProfile())?.id).toBe(id);
  });
});

// ── 아이 ──

describe("집의 아이", () => {
  it("한 집의 쿠키로는 그 집의 아이만 보이고, 다른 집의 아이를 고를 수 없으며, 남아 있던 다른 집의 아이 쿠키는 고르지 않은 것이다", async () => {
    const mine = await child(HOME_FAMILY_ID, "가온", "Gaon");
    const theirs = await child(guest, "나래", "Narae");
    const ids = async () => (await readHouseholdChildren()).map((c) => c.id);

    await enter(guestCode);
    expect(await ids()).toEqual([theirs]);
    expect(await chooseChild(mine)).toEqual({ ok: false, reason: "unknown" });
    pick(mine);
    expect((await readHouseholdProfile())?.id).toBe(theirs);

    const second = await child(guest, "다솜", "Dasom");
    expect(await readHouseholdProfile()).toBeUndefined();
    expect(await readChildFrame()).toEqual({ remember: false });
    pick(second);
    expect((await readHouseholdProfile())?.id).toBe(second);

    await enter(homeCode);
    expect(await ids()).toEqual([mine]);
  });

  it("목소리 기록은 지금 가족의 수업에만 남고 그 가족이 적힌다", async () => {
    const theirs = await child(guest, "나래", "Narae");
    const s = await addSession(db, theirs, "talk");
    const note = { s, did: "open_ai", br: "시험" } as const;
    await enter(homeCode);
    expect(await recordVoiceNote(note, { now: () => NOW })).toBe(false);
    await enter(guestCode);
    expect(await recordVoiceNote(note, { now: () => NOW })).toBe(true);
    expect(await db.select().from(parentAlerts)).toMatchObject([
      { familyId: guest, profileId: theirs },
    ]);
  });
});

describe("첫 실행", () => {
  it("우리 집은 동의를 묻지 않고, 우리 집의 것으로 저장된다", async () => {
    await child(guest, "나래", "Narae");
    await enter(homeCode);
    expect(await completeFirstRun(firstRunInput)).toEqual({ ok: true });
    expect((await readHouseholdProfile())?.familyId).toBe(HOME_FAMILY_ID);
    expect(await pinOf(HOME_FAMILY_ID)).toMatchObject({ kind: "pin" });
  });

  it("부모가 더한 아이도 그 집의 것이고, 다른 집의 아이는 형제로 세지 않는다", async () => {
    await child(HOME_FAMILY_ID, "하나", "Hana");
    await child(guest, "나래", "Narae");
    await setPins();
    await agree();
    await enter(guestCode);
    const { pin: _pin, mic: _mic, ...input } = firstRunInput;
    const id = randomUUID();
    // 우리 집의 아이와 이름과 그림이 같아도 겹친 것이 아니다. 같은 집의 나래와는 그림이 달라야 한다
    expect(
      await addChildAsParent(
        id,
        { ...input, avatar: AVATARS[1].id },
        {
          now: () => NOW,
        },
      ),
    ).toEqual({ ok: true });
    const [row] = await db.select().from(profiles).where(eq(profiles.id, id));
    expect(row?.familyId).toBe(guest);
  });
});

// ── 부모 문 ──

describe("부모 PIN", () => {
  beforeEach(setPins);

  it("한 집이 틀려 잠겨도 다른 집은 열리고, 서로의 PIN 은 통하지 않는다", async () => {
    const guestToken = await enter(guestCode);
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) await openParentDoor(HOME_PIN);
    expect(await openParentDoor(GUEST_PIN)).toMatchObject({ reason: "locked" });
    expect((await readDoorView({ now: NOW })).lockedUntil).not.toBeNull();

    await enter(homeCode);
    expect((await readDoorView({ now: NOW })).lockedUntil).toBeNull();
    expect(await openParentDoor(GUEST_PIN)).toMatchObject({ reason: "wrong" });
    expect(await openParentDoor(HOME_PIN)).toEqual({ ok: true });
    expect(await readParentSession()).toBe("open");

    // 우리 집에서 연 부모 쿠키를 다른 집의 기기에 옮긴다
    const parent = jar.values.get(PARENT_COOKIE_NAME) ?? "";
    use(guestToken);
    jar.values.set(PARENT_COOKIE_NAME, parent);
    expect(await readParentSession()).toBe("closed");
  });
});

describe("PIN 다시 정하기", () => {
  /** 요청자가 보낸 링크의 값. */
  let link: FamilyCode;
  const reset = (code: string) => resetParentPin({ code, newPin: NEW_PIN });
  const UNAVAILABLE = { ok: false, reason: "unavailable" };
  const giveLink = async (hours = 1) => {
    link = newCode();
    await setFamily(guest, {
      recoveryLookup: await recoveryCodeLookup(link, key),
      recoveryExpiresAt: later(hours),
    });
  };
  /** 그 집에 보관용 코드를 만들어 준다. */
  const keep = async (familyId: string) => {
    const code = await db.transaction((tx) => makeRecoveryCode(tx, familyId));
    if (!code) throw new Error("보관용 코드를 만들지 못했다");
    return code;
  };
  /** 다시 정하고 새 보관용 코드를 받는다. */
  const resetOk = async (code: string) => {
    const result = await reset(code);
    if (!result.ok) throw new Error(`다시 정하지 못함(${result.reason})`);
    return result.recoveryCode;
  };
  beforeEach(async () => {
    await setPins();
    await db.update(families).set({
      recoveryLookup: null,
      recoveryExpiresAt: null,
      keptRecoveryLookup: null,
    });
  });

  it("보관용 코드로 다시 정하면 그 코드는 버려지고 새 코드를 받는다. 다른 집은 그대로다", async () => {
    await enter(guestCode);
    expect(await hasRecoveryCode()).toBe(false);
    expect((await readDoorView({ now: NOW })).recovery).toBe(false);
    expect(await reset(homeRecovery)).toEqual(UNAVAILABLE);

    const kept = await keep(guest);
    expect(await hasRecoveryCode()).toBe(true);
    expect((await readDoorView({ now: NOW })).recovery).toBe(true);
    const next = await resetOk(` ${kept.toLowerCase()} `);
    expect(next).not.toBe(kept);
    expect(await openParentDoor(NEW_PIN)).toEqual({ ok: true });
    expect(await reset(kept)).toMatchObject({ reason: "wrong" });
    await resetOk(next);

    expect((await pinOf(HOME_FAMILY_ID)).pinHash).toBe(homePinHash);
    expect((await familyOf(HOME_FAMILY_ID)).keptRecoveryLookup).toBeNull();
  });

  it("DB 에는 보관용 코드의 찾기값만 있다", async () => {
    const kept = await keep(guest);
    const code = parseFamilyCode(kept);
    const row = await familyOf(guest);
    expect(JSON.stringify(row)).not.toContain(kept);
    expect(JSON.stringify(row)).not.toContain(code);
    expect(row.keptRecoveryLookup).toBe(
      await recoveryCodeLookup(code as FamilyCode, key),
    );
  });

  it("링크를 만들어도 보관용 코드가 남고, 링크로 다시 정하면 링크와 앞 보관용 코드가 함께 버려진다", async () => {
    await enter(guestCode);
    const first = await keep(guest);
    await giveLink();
    const second = await resetOk(first);
    await giveLink();
    const third = await resetOk(link);
    for (const used of [link, second])
      expect(await reset(used)).toMatchObject({ reason: "wrong" });
    await resetOk(third);
  });

  it("보관용 코드로 다시 정하면 보내 둔 링크도 버려진다", async () => {
    await enter(guestCode);
    const kept = await keep(guest);
    await giveLink();
    await resetOk(kept);
    expect(await reset(link)).toMatchObject({ reason: "wrong" });
  });

  it("보관용 코드가 없는 집도 링크로 다시 정할 수 있고, 기한이 지난 링크와 다른 집의 기기에서는 통하지 않는다", async () => {
    await giveLink();
    await enter(homeCode);
    expect(await reset(link)).toMatchObject({ reason: "wrong" });
    await enter(guestCode);
    // 가족 코드와 환경 변수의 복구 코드로는 바꿀 수 없다
    for (const code of [guestCode, homeRecovery])
      expect(await reset(code)).toMatchObject({ reason: "wrong" });
    await setFamily(guest, { recoveryExpiresAt: NOW });
    expect(await reset(link)).toEqual(UNAVAILABLE);
    await keep(guest);
    expect(await reset(link)).toMatchObject({ reason: "wrong" });
    await giveLink();
    await resetOk(link);
  });

  it("두 기기가 함께 넣어도 한 번만 통한다", async () => {
    await enter(guestCode);
    const kept = await keep(guest);
    const results = await Promise.all([reset(kept), reset(kept)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toMatchObject([{ reason: "wrong" }]);
  });

  it("PIN 이 잠긴 때에도 다시 정할 수 있고 잠금이 풀린다. 복구 코드를 거듭 틀리면 맞는 것도 받지 않는다", async () => {
    await enter(guestCode);
    const kept = await keep(guest);
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) await openParentDoor(HOME_PIN);
    expect(await openParentDoor(GUEST_PIN)).toMatchObject({ reason: "locked" });
    const next = await resetOk(kept);
    expect(await openParentDoor(NEW_PIN)).toEqual({ ok: true });

    for (let i = 0; i < MAX_ATTEMPTS * 2; i += 1) await reset(newCode());
    expect(await reset(next)).toMatchObject({ reason: "locked" });
    expect((await familyOf(guest)).keptRecoveryLookup).not.toBeNull();
  });

  it("다시 정하면 그 집의 다른 기기에 열려 있던 부모 화면이 닫히고, 다른 집의 부모 화면은 열려 있다", async () => {
    await enter(homeCode);
    expect(await openParentDoor(HOME_PIN)).toEqual({ ok: true });
    const home = new Map(jar.values);
    const guestToken = await enter(guestCode);
    expect(await openParentDoor(GUEST_PIN)).toEqual({ ok: true });
    const opened = new Map(jar.values);
    const kept = await keep(guest);

    use(guestToken);
    await resetOk(kept);
    expect(await readParentSession()).toBe("closed");
    const revisit = (device: Map<string, string>) => {
      jar.values.clear();
      for (const [name, value] of device) jar.values.set(name, value);
    };
    revisit(opened);
    expect(await readParentSession()).toBe("closed");
    revisit(home);
    expect(await readParentSession()).toBe("open");
  });

  it("새 PIN 의 꼴이 틀리면 코드를 쓰지 않는다", async () => {
    await enter(guestCode);
    const kept = await keep(guest);
    expect(await resetParentPin({ code: kept, newPin: "12" })).toEqual({
      ok: false,
      reason: "invalid",
    });
    await resetOk(kept);
  });

  it("우리 집은 환경 변수의 코드와 보관용 코드가 모두 통하고, 어느 쪽이든 새 보관용 코드를 받는다", async () => {
    await enter(homeCode);
    const kept = await resetOk(homeRecovery);
    expect(await hasRecoveryCode()).toBe(true);
    const next = await resetOk(kept);
    await resetOk(homeRecovery);
    expect(await reset(next)).toMatchObject({ reason: "wrong" });
    expect((await pinOf(guest)).pinHash).toBe(guestPinHash);
  });

  it("설정에서는 PIN 이 맞아야 보관용 코드를 새로 만들고, 틀리면 PIN 과 같은 셈에 든다", async () => {
    await enter(guestCode);
    const kept = await keep(guest);
    const renew = (pin: unknown) => renewRecoveryCode(pin, { now: NOW });
    expect(await renew("12")).toEqual({ ok: false, reason: "invalid" });
    expect(await renew(HOME_PIN)).toMatchObject({ reason: "wrong" });
    expect((await pinOf(guest)).failedCount).toBe(1);
    const made = await renew(GUEST_PIN);
    if (!made.ok) throw new Error("만들지 못했다");
    expect((await pinOf(guest)).failedCount).toBe(0);
    expect(await reset(kept)).toMatchObject({ reason: "wrong" });
    await resetOk(made.recoveryCode);
  });
});
