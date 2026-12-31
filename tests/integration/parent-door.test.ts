// 부모 화면 문(AC-12a · AC-N5 의 부모 몫 · AC-P1, 부모 화면 1차 spec 설계 1) — 시험 DB 의 parent_auth 행으로 본다.
// PIN · 복구 코드 · 해시는 실행 때 만들고 출력하지 않는다. 숫자는 TEST_SETTINGS 에서 읽고 시각은 인자로 넘긴다.
import { randomBytes, randomInt } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { eq } from "drizzle-orm";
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
import { HOME_FAMILY_ID } from "@/core/family/home";
import { PIN_LENGTH } from "@/core/profile/start";
import { families, parentAuth } from "@/db/schema/operations";
import { ACCESS_CODE_MIN_LENGTH, hashAccessCode } from "@/server/access/code";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  createTestDatabase,
  type SettingEntry,
  seedSettings,
  type TestDatabase,
} from "./test-db";

// 요청 문맥(next/headers) · 이동(next/navigation) · 시계 · 연결을 시험에서 바꾼다
type SetCookie = { name: string; value: string; options: unknown };
const request = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  set: [] as unknown[],
  deleted: [] as unknown[],
  origin: "https://momo.test" as string | null,
  now: new Date(0),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = request.jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string, options: unknown) => {
      request.jar.set(name, value);
      request.set.push({ name, value, options });
    },
    delete: (target: { name: string }) => {
      request.jar.delete(target.name);
      request.deleted.push(target);
    },
  }),
  headers: async () =>
    new Headers(request.origin ? { origin: request.origin } : {}),
}));
class Signal extends Error {}
vi.mock("next/navigation", () => ({
  unauthorized: () => {
    throw new Signal("401");
  },
  redirect: (path: string) => {
    throw new Signal(path);
  },
}));
vi.mock("@/server/clock", () => ({ now: () => request.now }));

import {
  changeParentPin,
  closeParentDoor,
  openParentDoor,
  resetParentPin,
} from "@/server/actions/parent-door";
import {
  changePin,
  openWithPin,
  RECOVERY_HASH_ENV,
  readDoorView,
  resetPinWithCode,
} from "@/server/parent/pin";
import {
  PARENT_CHILD_COOKIE_NAME,
  PARENT_COOKIE_NAME,
  parentSessionOf,
  requireParent,
} from "@/server/parent/session";

const MAX_ATTEMPTS = TEST_SETTINGS["parent.pin_max_attempts"].value;
const LOCK_MINUTES = TEST_SETTINGS["parent.lock_minutes"].value;
const SESSION_MINUTES = TEST_SETTINGS["parent.session_minutes"].value;
const MS_PER_MINUTE = 60_000;
const SECONDS_PER_HOUR = 3_600;
const NONCE_BYTES = 16;
const BASE = new Date("2026-12-23T06:27:00Z");
const at = (minutes: number) =>
  new Date(BASE.getTime() + minutes * MS_PER_MINUTE);

const randomPin = () =>
  Array.from({ length: PIN_LENGTH }, () => randomInt(10)).join("");
/** 첫 자리를 바꾼 다른 PIN. */
const otherPin = (pin: string) => `${(Number(pin[0]) + 1) % 10}${pin.slice(1)}`;
const randomCode = () =>
  randomBytes(ACCESS_CODE_MIN_LENGTH).toString("hex").toUpperCase();

let testDb: TestDatabase;
let pin = "";
let recoveryCode = "";
let env: Record<string, string>;

beforeAll(async () => {
  testDb = await createTestDatabase();
  const entries: SettingEntry[] = (
    [
      "app.timezone",
      "parent.pin_max_attempts",
      "parent.lock_minutes",
      "parent.session_minutes",
    ] as const
  ).map((key) => ({ key, ...TEST_SETTINGS[key] }));
  await seedSettings(testDb.db, entries);
  recoveryCode = randomCode();
  env = {
    ACCESS_CODE_HASH: await hashAccessCode(randomCode()),
    [RECOVERY_HASH_ENV]: await hashAccessCode(recoveryCode),
  };
});

afterAll(async () => {
  await testDb?.drop();
});

/** 이 기기에 우리 집의 접근 쿠키를 준다. */
async function giveAccess() {
  request.jar.set(
    ACCESS_COOKIE_NAME,
    await issueAccessToken({
      keyMaterial: env.ACCESS_CODE_HASH,
      now: BASE,
      ttlSeconds: SECONDS_PER_HOUR,
      nonce: new Uint8Array(randomBytes(NONCE_BYTES)),
    }),
  );
}

beforeEach(async () => {
  // 어느 가족의 PIN 인지는 요청의 접근 쿠키가 정한다(13절 C366). 쿠키 없는 기기를 보는 시험만 지운다
  vi.stubEnv("ACCESS_CODE_HASH", env.ACCESS_CODE_HASH);
  request.now = BASE;
  await giveAccess();
  pin = randomPin();
  await testDb.db.delete(parentAuth);
  // 앞 시험이 PIN 을 다시 정하며 받은 보관용 코드를 지운다
  await testDb.db.update(families).set({ keptRecoveryLookup: null });
  await testDb.db.insert(parentAuth).values({
    familyId: HOME_FAMILY_ID,
    kind: "pin",
    pinHash: await hash(pin),
    failedCount: 0,
    updatedAt: BASE,
  });
});

afterEach(() => {
  request.jar.clear();
  request.set.length = 0;
  request.deleted.length = 0;
  request.origin = "https://momo.test";
  vi.unstubAllEnvs();
});

const open = (value: unknown, now = BASE) =>
  openWithPin(value, { now, db: testDb.db, env });
const reset = (code: unknown, newPin: unknown, now = BASE) =>
  resetPinWithCode({ code, newPin }, { now, db: testDb.db, env });
const sessionAt = (token: string, now: Date) =>
  parentSessionOf(token, { familyId: HOME_FAMILY_ID, now, db: testDb.db, env });
const pinRow = async () => {
  const [row] = await testDb.db
    .select()
    .from(parentAuth)
    .where(eq(parentAuth.kind, "pin"));
  return row;
};
async function lockDoor(now = BASE) {
  for (let i = 0; i < MAX_ATTEMPTS; i += 1) await open(otherPin(pin), now);
}

describe("PIN 으로 열기", () => {
  it("AC-12a 맞는 PIN 은 parent.session_minutes 동안 유효한 세션을 준다", async () => {
    const opened = await open(pin);
    if (!opened.ok) throw new Error("열리지 않았습니다");
    expect(await sessionAt(opened.token, at(SESSION_MINUTES - 1))).toBe("open");
    expect(await sessionAt(opened.token, at(SESSION_MINUTES))).toBe("expired");
  });

  it("AC-12a PIN 을 이어서 틀리면 잠기고, 잠긴 동안은 맞는 PIN 도 받지 않으며, 시간이 지나면 다시 받는다", async () => {
    for (let left = MAX_ATTEMPTS - 1; left > 0; left -= 1) {
      expect(await open(otherPin(pin))).toEqual({
        ok: false,
        reason: "wrong",
        remaining: left,
        lockMinutes: LOCK_MINUTES,
      });
    }
    const locked = { ok: false, reason: "locked", until: "15:42" };
    expect(await open(otherPin(pin))).toEqual(locked);
    expect(await open(pin, at(LOCK_MINUTES - 1))).toEqual(locked);
    expect(
      (await readDoorView({ now: at(1), db: testDb.db, env })).lockedUntil,
    ).toBe("15:42");
    expect((await open(pin, at(LOCK_MINUTES))).ok).toBe(true);
    expect(await pinRow()).toMatchObject({ failedCount: 0, lockedUntil: null });
  });

  it("AC-12a 맞으면 실패 셈이 0 으로 돌아가고, 숫자 여섯이 아닌 값은 세지 않는다", async () => {
    await open(otherPin(pin));
    for (const value of ["", pin.slice(1), `${pin}0`, "abcdef", null, 1]) {
      expect(await open(value)).toEqual({ ok: false, reason: "invalid" });
    }
    expect((await pinRow())?.failedCount).toBe(1);
    expect((await open(pin)).ok).toBe(true);
    expect((await pinRow())?.failedCount).toBe(0);
  });

  it("AC-12a 함께 온 틀린 시도도 하나씩 세어 허용 횟수에서 잠긴다", async () => {
    const wrong = otherPin(pin);
    const results = await Promise.all(
      Array.from({ length: MAX_ATTEMPTS + 1 }, () => open(wrong)),
    );
    const count = (reason: string) =>
      results.filter((r) => !r.ok && r.reason === reason).length;
    expect(count("wrong")).toBe(MAX_ATTEMPTS - 1);
    expect(count("locked")).toBe(2);
  });
});

/** 다시 정한 뒤의 답. 새 보관용 코드가 함께 온다(C370). */
const DONE = {
  ok: true,
  recoveryCode: expect.stringMatching(/^[2-9A-Z]{4}(?:-[2-9A-Z]{4}){2}$/),
};

describe("복구 코드(AC-P1)", () => {
  it("복구 코드가 맞으면 새 PIN 으로 바뀌고 잠금이 풀리며 앞서 연 세션이 닫힌다", async () => {
    const opened = await open(pin);
    if (!opened.ok) throw new Error("열리지 않았습니다");
    await lockDoor();
    const next = otherPin(pin);
    expect(await reset(` ${recoveryCode} `, next, at(1))).toEqual(DONE);
    expect(await pinRow()).toMatchObject({ failedCount: 0, lockedUntil: null });
    expect(await sessionAt(opened.token, at(1))).toBe("closed");
    expect((await open(next, at(1))).ok).toBe(true);
    expect(await open(pin, at(1))).toMatchObject({ reason: "wrong" });
  });

  it("틀린 복구 코드는 PIN 실패와 함께 세어지고 PIN 은 그대로다", async () => {
    await open(otherPin(pin));
    for (let left = MAX_ATTEMPTS - 2; left > 0; left -= 1) {
      expect(await reset(randomCode(), randomPin())).toMatchObject({
        reason: "wrong",
        remaining: left,
      });
    }
    expect(await reset(randomCode(), randomPin())).toMatchObject({
      reason: "locked",
    });
    expect((await open(pin, at(LOCK_MINUTES))).ok).toBe(true);
  });

  it("잠긴 동안 복구 코드를 틀리면 불일치와 남은 횟수로 답하고 풀리는 시각은 그대로이며, 허용 횟수에 닿으면 새로 잠긴다", async () => {
    await lockDoor();
    for (let left = MAX_ATTEMPTS - 1; left > 0; left -= 1) {
      expect(await reset(randomCode(), randomPin(), at(1))).toEqual({
        ok: false,
        reason: "wrong",
        remaining: left,
        lockMinutes: LOCK_MINUTES,
      });
      expect((await pinRow())?.lockedUntil).toEqual(at(LOCK_MINUTES));
    }
    expect(await reset(randomCode(), randomPin(), at(1))).toMatchObject({
      reason: "locked",
    });
    expect((await pinRow())?.lockedUntil).toEqual(at(1 + LOCK_MINUTES));
  });

  it("잠긴 동안 복구 코드를 허용 횟수만큼 틀리면 풀릴 때까지 맞는 복구 코드도 받지 않고, 막힌 시도는 잠금을 늘리지 않는다", async () => {
    await lockDoor();
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
      await reset(randomCode(), randomPin(), at(1));
    }
    const blocked = await pinRow();
    expect(blocked).toMatchObject({
      failedCount: MAX_ATTEMPTS,
      lockedUntil: at(1 + LOCK_MINUTES),
    });
    const next = otherPin(pin);
    for (const code of [recoveryCode, randomCode()]) {
      expect(await reset(code, next, at(LOCK_MINUTES))).toEqual({
        ok: false,
        reason: "locked",
        until: "15:43",
      });
    }
    // 해시 · 셈 · 풀리는 시각까지 행 전체가 그대로다
    expect(await pinRow()).toEqual(blocked);
    expect(await reset(recoveryCode, next, at(1 + LOCK_MINUTES))).toEqual(DONE);
    expect((await open(next, at(1 + LOCK_MINUTES))).ok).toBe(true);
  });

  it("새 PIN 의 꼴이 틀리면 복구 코드를 보지 않아 세지 않는다", async () => {
    for (const code of [recoveryCode, randomCode()]) {
      expect(await reset(code, "12345")).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
    expect((await pinRow())?.failedCount).toBe(0);
  });

  it("환경 변수가 없거나 풀리지 않으면 복구 길이 없다", async () => {
    const { [RECOVERY_HASH_ENV]: _hash, ...without } = env;
    for (const over of [without, { ...env, [RECOVERY_HASH_ENV]: "x" }]) {
      const deps = { now: BASE, db: testDb.db, env: over };
      expect((await readDoorView(deps)).recovery).toBe(false);
      expect(
        await resetPinWithCode(
          { code: recoveryCode, newPin: randomPin() },
          deps,
        ),
      ).toEqual({ ok: false, reason: "unavailable" });
    }
    expect(
      (await readDoorView({ now: BASE, db: testDb.db, env })).recovery,
    ).toBe(true);
  });
});

describe("PIN 바꾸기(AC-P1)", () => {
  const change = (value: unknown, newPin: unknown, now = BASE) =>
    changePin({ pin: value, newPin }, { now, db: testDb.db, env });

  it("AC-P1 지금 PIN 이 맞으면 새 PIN 으로 바뀌고 셈이 0 이 되며, 다른 기기의 세션은 닫히고 새 토큰은 열려 있다", async () => {
    const other = await open(pin);
    if (!other.ok) throw new Error("열리지 않았습니다");
    await open(otherPin(pin));
    const next = otherPin(pin);
    const changed = await change(pin, next, at(1));
    if (!changed.ok) throw new Error("바뀌지 않았습니다");
    expect(await pinRow()).toMatchObject({ failedCount: 0, lockedUntil: null });
    expect(await sessionAt(other.token, at(1))).toBe("closed");
    expect(await sessionAt(changed.token, at(1))).toBe("open");
    expect(await sessionAt(changed.token, at(1 + SESSION_MINUTES))).toBe(
      "expired",
    );
    expect((await open(next, at(1))).ok).toBe(true);
    expect(await open(pin, at(1))).toMatchObject({ reason: "wrong" });
  });

  it("AC-P1 지금 PIN 이 틀리면 PIN 화면과 같은 셈에 들고 PIN 은 그대로다", async () => {
    const before = await pinRow();
    await open(otherPin(pin));
    for (let left = MAX_ATTEMPTS - 2; left > 0; left -= 1) {
      expect(await change(otherPin(pin), randomPin())).toEqual({
        ok: false,
        reason: "wrong",
        remaining: left,
        lockMinutes: LOCK_MINUTES,
      });
    }
    const locked = { ok: false, reason: "locked", until: "15:42" };
    expect(await change(otherPin(pin), randomPin())).toEqual(locked);
    expect(await open(pin, at(1))).toEqual(locked);
    expect((await pinRow())?.pinHash).toBe(before?.pinHash);
  });

  it("AC-P1 잠긴 동안에는 맞는 PIN 도 확인하지 않아 바뀌지 않고, 행도 그대로다", async () => {
    await lockDoor();
    const locked = await pinRow();
    for (const value of [pin, otherPin(pin)]) {
      expect(await change(value, randomPin(), at(1))).toEqual({
        ok: false,
        reason: "locked",
        until: "15:42",
      });
    }
    expect(await pinRow()).toEqual(locked);
    expect((await change(pin, otherPin(pin), at(LOCK_MINUTES))).ok).toBe(true);
  });

  it("AC-P1 PIN 의 꼴이 틀리면 지금 PIN 을 보지 않아 세지 않고 바뀌지 않는다", async () => {
    const before = await pinRow();
    for (const value of ["", "12345", "1234567", "abcdef", null, 1]) {
      for (const now of [pin, otherPin(pin)])
        expect(await change(now, value)).toEqual({
          ok: false,
          reason: "invalid",
        });
      expect(await change(value, randomPin())).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
    expect(await pinRow()).toEqual(before);
  });

  it("AC-P1 세션 열쇠가 없으면 바꾸지 않는다", async () => {
    const before = await pinRow();
    expect(
      await changePin(
        { pin, newPin: otherPin(pin) },
        { now: BASE, db: testDb.db, env: {} },
      ),
    ).toEqual({ ok: false, reason: "unavailable" });
    expect(await pinRow()).toEqual(before);
  });
});

describe("문 서버 액션", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", testDb.url);
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    request.now = BASE;
  });

  it("AC-N5 접근 쿠키가 없으면 문 액션 셋이 모두 401 이고 셈도 바뀌지 않는다", async () => {
    request.jar.clear();
    await expect(openParentDoor(otherPin(pin))).rejects.toThrow("401");
    await expect(
      resetParentPin({ code: randomCode(), newPin: randomPin() }),
    ).rejects.toThrow("401");
    await expect(closeParentDoor()).rejects.toThrow("401");
    expect((await pinRow())?.failedCount).toBe(0);
    expect(request.set).toEqual([]);
  });

  it("AC-12a 열면 httpOnly · /parent 쿠키가 생겨 requireParent 를 지나고, '아이 화면으로'가 쿠키를 지워 다시 막힌다", async () => {
    await expect(requireParent()).rejects.toThrow("/parent");
    expect(await openParentDoor(pin)).toEqual({ ok: true });
    const [cookie] = request.set as SetCookie[];
    expect(cookie).toMatchObject({
      name: PARENT_COOKIE_NAME,
      options: { httpOnly: true, path: "/parent", secure: true },
    });
    await expect(requireParent()).resolves.toBeUndefined();
    await expect(closeParentDoor()).rejects.toThrow("/");
    expect(request.deleted).toEqual([
      { name: PARENT_COOKIE_NAME, path: "/parent" },
      { name: PARENT_CHILD_COOKIE_NAME, path: "/parent" },
    ]);
    await expect(requireParent()).rejects.toThrow("/parent");
  });

  it("AC-P1 PIN 바꾸기는 접근 쿠키와 부모 세션이 있어야 하고, 바꾼 기기는 새 쿠키로 열려 있으며 다른 기기는 닫힌다", async () => {
    const next = otherPin(pin);
    request.jar.clear();
    await expect(changeParentPin({ pin, newPin: next })).rejects.toThrow("401");
    await giveAccess();
    await expect(changeParentPin({ pin, newPin: next })).rejects.toThrow(
      "/parent",
    );
    const other = await open(pin);
    if (!other.ok) throw new Error("열리지 않았습니다");
    await openParentDoor(pin);
    request.set.length = 0;
    const wrong = await changeParentPin({ pin: next, newPin: next });
    expect(wrong).toMatchObject({ ok: false, reason: "wrong" });
    expect(request.set).toEqual([]);

    // 답에는 토큰이 없다
    expect(await changeParentPin({ pin, newPin: next })).toEqual({ ok: true });
    expect(request.set).toMatchObject([
      {
        name: PARENT_COOKIE_NAME,
        options: { httpOnly: true, path: "/parent", secure: true },
      },
    ]);
    await expect(requireParent()).resolves.toBeUndefined();
    request.jar.set(PARENT_COOKIE_NAME, other.token);
    await expect(requireParent()).rejects.toThrow("/parent");
  });

  it("틀린 PIN 의 답에는 토큰이 없고 쿠키도 생기지 않는다", async () => {
    const outcome = await openParentDoor(otherPin(pin));
    expect(outcome).toMatchObject({ ok: false, reason: "wrong" });
    expect(outcome).not.toHaveProperty("token");
    expect(request.set).toEqual([]);
  });

  it("http 로 연 때만 Secure 를 끈다", async () => {
    for (const [origin, secure] of [
      ["http://localhost:3000", false],
      ["https://momo.test", true],
      [null, true],
    ] as const) {
      request.origin = origin;
      request.set.length = 0;
      await openParentDoor(pin);
      const [cookie] = request.set as SetCookie[];
      expect(cookie?.options, String(origin)).toMatchObject({ secure });
    }
  });
});
