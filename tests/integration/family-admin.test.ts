// 요청자의 '가족' 탭: 초대 · 새 링크 · PIN 링크 · 멈추기 · 이름 고치기와 거절(다른 가족 spec 설계 2 · 5 · 10, 수용 기준 4 · 5 · 8 · 10 · 12 의 서버 몫,
// 13절 C366 ~ C370). 이름 · 별명 · PIN 은 지어낸 값이고 코드는 실행 때 만든다.
import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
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
import { profiles } from "@/db/schema/learning";
import {
  aiCalls,
  families,
  familyConsents,
  parentAuth,
  settings,
  settingsHistory,
} from "@/db/schema/operations";
import type { Db } from "@/server/db";
import {
  addChild,
  addSession,
  emptyHousehold,
  setupChildrenDb,
  TODAY,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { NOW, SONNET, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({ db: undefined as unknown, ahead: 0 }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("next/navigation", async (importOriginal) => {
  const stop = (name: string) => () => {
    throw new Error(name);
  };
  return {
    ...(await importOriginal<typeof import("next/navigation")>()),
    unauthorized: stop("401"),
    forbidden: stop("403"),
    notFound: stop("404"),
    redirect: (to: string) => stop(`redirect ${to}`)(),
  };
});
vi.mock("@/server/clock", () => ({
  now: () => new Date(NOW.getTime() + stage.ahead),
}));
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));

import ParentFamilyPage from "@/app/(parent)/parent/family/page";
import { familyTabOf } from "@/app/(parent)/parent/panels/families";
import { familyErase } from "@/app/(parent)/parent/panels/family-erase";
import { UsageAiPanel } from "@/app/(parent)/parent/panels/usage-ai";
import { UsageStoragePanel } from "@/app/(parent)/parent/panels/usage-storage";
import { submitAccessCode } from "@/server/access/attempts";
import { hashAccessCode } from "@/server/access/code";
import { issueFamilyCookie } from "@/server/access/family";
import { requireAccess } from "@/server/access/guard";
import { openParentDoor, resetParentPin } from "@/server/actions/parent-door";
import * as actions from "@/server/actions/parent-family";
import { changeParentAlertLimit } from "@/server/actions/parent-settings";
import { readFamilies } from "@/server/family/admin";
import { readParentContext } from "@/server/parent/context";

const COOKIE_SECONDS = 365 * 86_400;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const HOME_PIN = "135790";
const GUEST_PIN = "246801";
const LABEL = "시험용 별명";
const CHILD_NAME = "다른집아이";
const CHILD_ENGLISH = "Otherkid";
const FAMILY_KEYS = [
  "family.invites_open",
  "family.invite_days",
  "family.recovery_hours",
];

let talk: TalkDb;
let key = "";
let db: Db;
let homePinHash = "";
let guestPinHash = "";
/** 쓰고 있는 다른 집. */
let guest = "";
let homeChild = "";
let ip = 0;

beforeAll(async () => {
  key = await hashAccessCode(randomBytes(8).toString("hex"));
  process.env.ACCESS_CODE_HASH = key;
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  // 마이그레이션 B 가 없앨 색인이다
  await db.execute("DROP INDEX IF EXISTS parent_auth_one_pin_unique");
  homePinHash = await hash(HOME_PIN);
  guestPinHash = await hash(GUEST_PIN);
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  stage.ahead = 0;
  jar.closed = false;
  jar.values.clear();
  await emptyHousehold(db);
  await db.delete(families).where(eq(families.isHome, false));
  await setSettings({
    "family.invites_open": true,
    "family.invite_days": 14,
    "family.recovery_hours": 24,
  });
  const [row] = await db
    .insert(families)
    .values({
      label: LABEL,
      status: "active",
      createdAt: NOW,
      startedAt: NOW,
    })
    .returning({ id: families.id });
  guest = row?.id ?? "";
  homeChild = await child(HOME_FAMILY_ID, "우리아이", "Ourkid");
  const guestChild = await child(guest, CHILD_NAME, CHILD_ENGLISH);
  await addSession(db, guestChild, "talk", {
    status: "completed",
    completedAt: NOW,
    learningDay: TODAY,
  });
  await db
    .insert(parentAuth)
    .values([pinRow(HOME_FAMILY_ID, homePinHash), pinRow(guest, guestPinHash)]);
  await db
    .insert(familyConsents)
    .values({ familyId: guest, noticeVersion: CONSENT_VERSION, agreedAt: NOW });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// ── 재료 ──

const pinRow = (familyId: string, pinHash: string) => ({
  kind: "pin" as const,
  familyId,
  pinHash,
  updatedAt: NOW,
});
async function child(familyId: string, displayName: string, name: string) {
  const id = await addChild(db, {
    displayName,
    englishName: name,
    startLevels: { reading: 1, talk: 1 },
  });
  await db.update(profiles).set({ familyId }).where(eq(profiles.id, id));
  return id;
}
async function setSettings(values: Record<string, unknown>): Promise<void> {
  await db.delete(settings).where(inArray(settings.key, FAMILY_KEYS));
  for (const [key, value] of Object.entries(values))
    await db
      .insert(settings)
      .values({ key, scope: "household", profileId: null, value, version: 1 });
}
async function device(familyId: string, generation = 1): Promise<string> {
  return issueFamilyCookie({
    familyId,
    generation,
    keyMaterial: key,
    now: NOW,
    ttlSeconds: COOKIE_SECONDS,
  });
}
const use = (token: string) => {
  jar.values.clear();
  jar.values.set(ACCESS_COOKIE_NAME, token);
};
/** 그 집의 부모 화면을 연 기기. */
async function parentOf(familyId: string, pin: string): Promise<void> {
  use(await device(familyId));
  expect(await openParentDoor(pin)).toEqual({ ok: true });
}
const asHome = () => parentOf(HOME_FAMILY_ID, HOME_PIN);
const asGuest = () => parentOf(guest, GUEST_PIN);
const familyOf = async (id: string) => {
  const [row] = await db.select().from(families).where(eq(families.id, id));
  return row;
};
const allFamilies = () => db.select().from(families).orderBy(asc(families.id));
/** 보낼 글에 든 링크. */
function linkIn(message: string): URL {
  const [link, ...rest] = message
    .split("\n")
    .filter((line) => line.startsWith("https://"));
  expect(rest).toEqual([]);
  return new URL(link ?? "");
}
const codeIn = (message: string) => linkIn(message).hash.slice(1);
function linkOf(made: Awaited<ReturnType<typeof actions.inviteFamily>>) {
  if (!made.ok) throw new Error(`만들지 못함(${made.reason})`);
  return made;
}
const submit = (code: string) => {
  ip += 1;
  return submitAccessCode({
    code,
    confirmed: true,
    ip: `203.0.113.${ip}`,
    now: new Date(NOW.getTime() + stage.ahead),
    db,
  });
};
const listed = () =>
  readFamilies({
    db,
    familyId: HOME_FAMILY_ID,
    now: new Date(NOW.getTime() + stage.ahead),
  });

/** 요청자의 집만 쓰는 액션 모두. */
const HOME_ACTIONS: Record<string, () => Promise<unknown>> = {
  inviteFamily: () => actions.inviteFamily("새 집"),
  renewFamilyLink: () => actions.renewFamilyLink(guest),
  makeFamilyPinLink: () => actions.makeFamilyPinLink(guest),
  revokeFamilyInvite: () => actions.revokeFamilyInvite(guest),
  pauseFamily: () => actions.pauseFamily(guest),
  resumeFamily: () => actions.resumeFamily(guest),
  saveFamilyLabel: () => actions.saveFamilyLabel(guest, "바꾼 이름"),
  eraseOtherFamily: () => actions.eraseOtherFamily(guest, LABEL),
};

describe("누가 쓸 수 있는가", () => {
  it("다른 집의 부모가 탭의 주소를 열거나 액션을 부르면 거절하고 아무것도 바뀌지 않는다", async () => {
    // 새 액션을 더하면 여기에도 더한다
    expect([...Object.keys(HOME_ACTIONS), "eraseOwnFamily"].sort()).toEqual(
      Object.keys(actions).sort(),
    );
    await asGuest();
    const before = await allFamilies();
    await expect(ParentFamilyPage()).rejects.toThrow("404");
    for (const [name, call] of Object.entries(HOME_ACTIONS))
      await expect(call(), name).rejects.toThrow("404");
    expect(await allFamilies()).toEqual(before);
  });

  it("요청자의 집이라도 PIN 을 넣지 않았으면 PIN 화면으로 보낸다", async () => {
    use(await device(HOME_FAMILY_ID));
    const before = await allFamilies();
    await expect(ParentFamilyPage()).rejects.toThrow("redirect /parent");
    for (const [name, call] of Object.entries(HOME_ACTIONS))
      await expect(call(), name).rejects.toThrow("redirect /parent");
    expect(await allFamilies()).toEqual(before);
  });

  it("목록은 요청자의 집에만 준다", async () => {
    expect(await readFamilies({ db, familyId: guest, now: NOW })).toBeNull();
  });

  it("요청자의 집은 멈추거나 지우거나 링크를 만들 수 없다", async () => {
    await asHome();
    const before = await familyOf(HOME_FAMILY_ID);
    for (const call of [
      actions.pauseFamily,
      actions.revokeFamilyInvite,
      actions.renewFamilyLink,
      actions.makeFamilyPinLink,
    ])
      expect(await call(HOME_FAMILY_ID)).toEqual({
        ok: false,
        reason: "not_found",
      });
    expect(
      await actions.eraseOtherFamily(HOME_FAMILY_ID, before?.label),
    ).toEqual({ ok: false, reason: "home" });
    expect(await familyOf(HOME_FAMILY_ID)).toEqual(before);
    for (const id of [randomUUID(), "", null, { id: guest }])
      expect(await actions.pauseFamily(id)).toMatchObject({
        reason: "not_found",
      });
  });
});

describe("초대", () => {
  it("링크로 들어올 수 있고, DB 와 목록에는 링크의 비밀 부분이 없다", async () => {
    await asHome();
    const made = linkOf(await actions.inviteFamily("  구름네 "));
    const link = linkIn(made.message);
    expect(link.origin + link.pathname).toBe("https://academy.example/join");
    expect(made).toMatchObject({ label: "구름네", until: "11월 5일까지" });
    const code = codeIn(made.message);
    expect(JSON.stringify(await allFamilies())).not.toContain(code);
    expect(JSON.stringify(await listed())).not.toContain(code);
    expect(await familyOf(made.familyId)).toMatchObject({
      status: "invited",
      isHome: false,
      codeGeneration: 1,
    });
    expect(await submit(code)).toMatchObject({ kind: "ok" });
  });

  it("초대가 닫혀 있거나 설정 행이 없으면 만들 수 없고, 다른 화면은 그대로 열린다", async () => {
    for (const values of [
      { "family.invites_open": false, "family.invite_days": 14 },
      { "family.invites_open": true },
      {},
    ]) {
      await setSettings(values);
      await asHome();
      expect(await actions.inviteFamily("구름네")).toEqual({
        ok: false,
        reason: "closed",
      });
      expect((await listed())?.invitesOpen).toBe(false);
      expect(await db.$count(families)).toBe(2);
      // 쓰고 있는 집에 새 링크를 만들어 주는 일은 된다
      expect(await actions.renewFamilyLink(guest)).toMatchObject({ ok: true });
    }
    expect(await actions.makeFamilyPinLink(guest)).toMatchObject({
      reason: "unavailable",
    });
  });

  it("이름이 비었거나 길면 받지 않는다", async () => {
    await asHome();
    for (const label of ["", "   ", "가".repeat(21), 7, undefined]) {
      expect(await actions.inviteFamily(label)).toMatchObject({
        reason: "invalid",
      });
      expect(await actions.saveFamilyLabel(guest, label)).toMatchObject({
        reason: "invalid",
      });
    }
    expect(await db.$count(families)).toBe(2);
    expect((await familyOf(guest))?.label).toBe(LABEL);
  });

  it("운영 배포에서는 세 링크 모두 정식 주소로 만든다", async () => {
    await asHome();
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "official.example");
    for (const make of [
      () => actions.inviteFamily("구름네"),
      () => actions.renewFamilyLink(guest),
      () => actions.makeFamilyPinLink(guest),
    ])
      expect(linkIn(linkOf(await make()).message).origin).toBe(
        "https://official.example",
      );
  });

  it("거둔 초대의 링크와 그 링크로 들어온 기기는 통하지 않는다", async () => {
    await asHome();
    const made = linkOf(await actions.inviteFamily("구름네"));
    const code = codeIn(made.message);
    const entered = await submit(code);
    if (entered.kind !== "ok") throw new Error(entered.kind);
    await asHome();
    expect(await actions.revokeFamilyInvite(made.familyId)).toEqual({
      ok: true,
    });
    expect(await submit(code)).toMatchObject({ kind: "wrong" });
    use(entered.token);
    await expect(requireAccess()).rejects.toThrow("401");
  });

  it("시작한 집은 초대를 거둘 수 없다", async () => {
    await asHome();
    expect(await actions.revokeFamilyInvite(guest)).toEqual({
      ok: false,
      reason: "state",
    });
    expect(await familyOf(guest)).toBeDefined();
  });

  it("기한이 지난 초대에 새 링크를 만들면 앞 링크는 통하지 않고 기한을 새로 센다", async () => {
    await asHome();
    const made = linkOf(await actions.inviteFamily("구름네"));
    const first = codeIn(made.message);
    stage.ahead = 20 * 24 * MS_PER_HOUR;
    expect(await submit(first)).toMatchObject({ kind: "wrong" });
    expect(
      (await listed())?.families.find(({ id }) => id === made.familyId)?.state,
    ).toBe("invite_expired");
    await asHome();
    const again = linkOf(await actions.renewFamilyLink(made.familyId));
    expect(again.until).toBe("11월 25일까지");
    expect(await submit(first)).toMatchObject({ kind: "wrong" });
    expect(await submit(codeIn(again.message))).toMatchObject({ kind: "ok" });
  });
});

describe("쓰는 집", () => {
  it("새 링크를 만들면 그 집의 기기는 모두 나가고, 링크로 다시 들어오며, 우리 집의 기기는 그대로다", async () => {
    await db
      .update(families)
      .set({ ownCodeSetAt: NOW })
      .where(eq(families.id, guest));
    const guestDevice = await device(guest);
    const homeDevice = await device(HOME_FAMILY_ID);
    await asHome();
    const made = linkOf(await actions.renewFamilyLink(guest));
    expect(made.until).toBeNull();
    // 비어 있어야 그 집이 들어온 뒤 자기 코드를 다시 정한다(C371)
    expect((await familyOf(guest))?.ownCodeSetAt).toBeNull();
    use(guestDevice);
    await expect(requireAccess()).rejects.toThrow("401");
    use(homeDevice);
    await requireAccess();
    const entered = await submit(codeIn(made.message));
    if (entered.kind !== "ok") throw new Error(entered.kind);
    use(entered.token);
    await requireAccess();
    expect((await readParentContext({ db, now: NOW }))?.familyId).toBe(guest);
  });

  it("PIN 링크는 그 집에서만, 기한 안에, 한 번만 통하고 부모가 가진 복구 코드는 그대로 둔다", async () => {
    await db
      .update(families)
      .set({ keptRecoveryLookup: "부모가 가진 코드의 찾기값" })
      .where(eq(families.id, guest));
    await asHome();
    const made = linkOf(await actions.makeFamilyPinLink(guest));
    expect(linkIn(made.message).pathname).toBe("/parent");
    const code = codeIn(made.message);
    expect(JSON.stringify(await allFamilies())).not.toContain(code);
    expect((await familyOf(guest))?.keptRecoveryLookup).toBe(
      "부모가 가진 코드의 찾기값",
    );
    const newPin = "975310";
    expect(await resetParentPin({ code, newPin })).toMatchObject({ ok: false });
    use(await device(guest));
    stage.ahead = 25 * MS_PER_HOUR;
    expect(await resetParentPin({ code, newPin })).toMatchObject({ ok: false });
    stage.ahead = 23 * MS_PER_HOUR;
    expect(await resetParentPin({ code, newPin })).toMatchObject({ ok: true });
    expect(await resetParentPin({ code, newPin })).toMatchObject({ ok: false });
    expect(await openParentDoor(newPin)).toEqual({ ok: true });
  });

  it("PIN 이 없거나 멈춘 집에는 PIN 링크를 만들지 않는다", async () => {
    await asHome();
    await actions.pauseFamily(guest);
    expect(await actions.makeFamilyPinLink(guest)).toMatchObject({
      reason: "state",
    });
    expect(await actions.renewFamilyLink(guest)).toMatchObject({
      reason: "state",
    });
    await actions.resumeFamily(guest);
    await db.delete(parentAuth).where(eq(parentAuth.familyId, guest));
    expect(await actions.makeFamilyPinLink(guest)).toMatchObject({
      reason: "state",
    });
  });

  it("멈추면 그 집만 닫히고, 다시 열면 기록이 그대로다", async () => {
    const guestDevice = await device(guest);
    const records = () =>
      db.select().from(profiles).where(eq(profiles.familyId, guest));
    const before = await records();
    await asHome();
    expect(await actions.pauseFamily(guest)).toEqual({ ok: true });
    // 두 번 눌러도 처음 멈춘 때가 남는다
    stage.ahead = MS_PER_MINUTE;
    expect(await actions.pauseFamily(guest)).toEqual({ ok: true });
    expect(await familyOf(guest)).toMatchObject({
      status: "paused",
      pausedAt: NOW,
    });
    await requireAccess();
    use(guestDevice);
    await expect(requireAccess()).rejects.toThrow("403");
    await asHome();
    expect(await actions.resumeFamily(guest)).toEqual({ ok: true });
    expect(await familyOf(guest)).toMatchObject({
      status: "active",
      pausedAt: null,
    });
    use(guestDevice);
    await requireAccess();
    expect(await records()).toEqual(before);
  });

  it("이름을 고친다", async () => {
    await asHome();
    expect(await actions.saveFamilyLabel(guest, " 바다네 ")).toEqual({
      ok: true,
    });
    expect((await familyOf(guest))?.label).toBe("바다네");
  });
});

describe("목록", () => {
  const call = (familyId: string | null, profileId: string | null) => ({
    familyId,
    profileId,
    calledAt: NOW,
    learningDay: TODAY,
    purpose: "talk_turn" as const,
    requestedModel: SONNET,
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    costUsd: "1.250000",
    status: "success" as const,
  });

  it("초대한 차례로 보이고, 집마다의 비용과 지운 집의 비용을 더하면 합과 같다", async () => {
    await asHome();
    stage.ahead = MS_PER_MINUTE;
    linkOf(await actions.inviteFamily("가나네"));
    await db
      .insert(aiCalls)
      .values([
        call(HOME_FAMILY_ID, homeChild),
        call(guest, null),
        call(null, null),
      ]);
    const view = await listed();
    expect(view?.families.map(({ label }) => label).slice(1)).toEqual([
      LABEL,
      "가나네",
    ]);
    expect(view?.families[0]?.isHome).toBe(true);
    expect(
      view?.families.reduce((n, f) => n + f.costMicros, view.erasedMicros),
    ).toBe(view?.totalMicros);
    expect(view?.erasedMicros).toBe(1_250_000);
    expect(view?.families[1]).toMatchObject({
      state: "active",
      children: 1,
      lessonsDone: 1,
      lastUsedDay: TODAY,
      hasPin: true,
      agreedAt: NOW,
    });
    expect(view?.families[2]).toMatchObject({
      state: "invited",
      children: 0,
      lastUsedDay: null,
      hasPin: false,
      agreedAt: null,
    });
  });

  it("브라우저로 가는 것에 아이의 이름도 우리 집의 원래 이름도 없다", async () => {
    const view = await listed();
    if (!view) throw new Error("목록이 없다");
    const sent = JSON.stringify([view, familyTabOf(view)]);
    for (const name of [CHILD_NAME, CHILD_ENGLISH, "우리아이", "Ourkid"])
      expect(sent).not.toContain(name);
    expect(Object.keys(familyTabOf(view).homes[1] ?? {}).sort()).toEqual([
      "consent",
      "cost",
      "id",
      "info",
      "isHome",
      "lastUsed",
      "lessons",
      "name",
      "pinNote",
      "state",
    ]);
  });
});

describe("초대받은 집의 부모 화면", () => {
  it("비용 · 저장 공간이 없고, 지우기는 초대받은 집에만 있다", async () => {
    await asGuest();
    const ctx = await readParentContext({ db, now: NOW });
    if (!ctx) throw new Error("문맥이 없다");
    expect(await UsageAiPanel(ctx)).toBeNull();
    expect(await UsageStoragePanel(ctx)).toBeNull();
    expect(familyErase(ctx)).not.toBeNull();
    expect(familyErase({ familyId: HOME_FAMILY_ID })).toBeNull();
  });

  it("모든 집이 함께 쓰는 비용 알림 기준을 바꿀 수 없다", async () => {
    const key = "ai.monthly_cost_alert_usd";
    const limitOf = () =>
      db
        .select({ value: settings.value })
        .from(settings)
        .where(and(eq(settings.key, key), isNull(settings.profileId)));
    const before = await limitOf();
    const history = await db.$count(settingsHistory);
    await asGuest();
    const ctx = await readParentContext({ db, now: NOW });
    for (const input of [
      { kind: "monthlyCost", value: 1 },
      { kind: "dailyCalls", value: 1 },
    ])
      expect(await changeParentAlertLimit(input, ctx?.profileId)).toMatchObject(
        {
          ok: false,
        },
      );
    expect(await limitOf()).toEqual(before);
    expect(await db.$count(settingsHistory)).toBe(history);
    await asHome();
    expect(
      await changeParentAlertLimit(
        { kind: "monthlyCost", value: 30 },
        homeChild,
      ),
    ).toEqual({ ok: true });
    await db
      .update(settings)
      .set({ value: before[0]?.value })
      .where(and(eq(settings.key, key), isNull(settings.profileId)));
  });
});
