// 부모 화면의 아이(여러 자녀 spec 설계 6 · 8, 13절 C356): 보는 아이 정하기와 바꾸기, 아이 단추 줄, 다른 아이로 바뀐 창에서 온 요청(AC-K8), 아이 정보
// 고치기(AC-K9), PIN 변경(AC-K11). 서버 액션과 쪽을 실제 길로 부르고 쿠키 통과 시험 DB 를 본다. 이름과 PIN 은 지어낸 값이다.
import { hash } from "@node-rs/argon2";
import { and, eq, inArray, isNull } from "drizzle-orm";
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
import { HOME_FAMILY_ID } from "@/core/family/home";
import { AVATARS } from "@/core/profile/start";
import {
  profiles,
  profileTracks,
  sessions,
  talkTurns,
  unitProgress,
} from "@/db/schema/learning";
import {
  parentAlerts,
  parentAuth,
  progressEvents,
  settings,
} from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  addChild,
  addSession,
  emptyHousehold,
  newDevice,
  pick,
  setAskDaily,
  setupChildrenDb,
  TODAY,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { openLevels } from "./open-lessons";
import { NOW, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("client-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
  after: () => {},
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {} }),
  redirect: (to: string) => {
    throw new Error(`이동 ${to}`);
  },
  notFound: () => {
    throw new Error("404");
  },
  unauthorized: () => {
    throw new Error("401");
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

import HomePage from "@/app/(child)/page";
import { PARENT_TABS, ParentTabView } from "@/app/(parent)/parent/tabs";
import WhoPage from "@/app/(setup)/who/page";
import { acknowledgeParentAlert } from "@/server/actions/parent-alerts";
import {
  editParentChild,
  viewParentChild,
} from "@/server/actions/parent-child";
import {
  changeParentPin,
  closeParentDoor,
  openParentDoor,
} from "@/server/actions/parent-door";
import { changeParentLevel } from "@/server/actions/parent-level";
import {
  changeParentTeacher,
  eraseParentTalk,
  saveParentCallName,
} from "@/server/actions/parent-talk";
import { readParentContext } from "@/server/parent/context";
import {
  issueParentToken,
  PARENT_COOKIE_NAME,
  parentSessionOf,
} from "@/server/parent/session";

const SEEN = "momo_parent_child";
const PIN = "246813";
const NEW_PIN = "135792";
const STRANGER = "99999999-9999-4999-8999-999999999999";
const OTHER_CHILD = { ok: false, reason: "other_child" };
const SESSION_MINUTES = TEST_SETTINGS["parent.session_minutes"].value;

let talk: TalkDb;
let db: Db;
let first: string;
let second: string;
let pinHash: string;
let errors: ReturnType<typeof vi.spyOn>;

/** 쪽을 HTML 로(서버에서만 도는 비동기 조각까지 기다린다). */
async function htmlOf(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}
const tabHtml = async (tab: "home" | "records" | "settings" | "usage") =>
  htmlOf(await ParentTabView({ tab }));
/** 아이 단추 줄(없으면 undefined). */
const rowOf = (html: string) =>
  /<form[^>]*data-child-row[\s\S]*?<\/form>/.exec(html)?.[0];
const seenChild = async () => (await readParentContext())?.profileId;

function see(childId: string): Promise<void> {
  const form = new FormData();
  form.set("childId", childId);
  return viewParentChild(form);
}
async function openParent(): Promise<void> {
  const token = await issueParentToken({
    pinHash,
    sessionMinutes: SESSION_MINUTES,
    now: NOW,
  });
  jar.values.set(PARENT_COOKIE_NAME, String(token));
}
const child = (displayName: string, englishName: string, order: number) =>
  addChild(db, {
    displayName,
    englishName,
    startLevels: { reading: 1, talk: 1 },
    order,
  });
async function profileOf(id: string) {
  const [row] = await db.select().from(profiles).where(eq(profiles.id, id));
  if (!row) throw new Error("프로필 없음");
  return row;
}
async function addAlert(profileId: string | null): Promise<string> {
  const [row] = await db
    .insert(parentAlerts)
    .values({
      familyId: HOME_FAMILY_ID,
      profileId,
      kind: "cost",
      thresholdKey: "ai.daily_cost_alert_usd",
      value: { actual: 1, threshold: 1 },
      learningDay: TODAY,
      createdAt: NOW,
    })
    .returning({ id: parentAlerts.id });
  return String(row?.id);
}

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  await openLevels(db, "reading", [2]);
  pinHash = await hash(PIN);
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  await newDevice();
  await emptyHousehold(db);
  await setAskDaily(db, true);
  first = await child("하나", "Hana", 0);
  second = await child("두리", "Duri", 1);
  await db
    .update(profiles)
    .set({ avatar: AVATARS[1].id })
    .where(eq(profiles.id, second));
  await db
    .insert(parentAuth)
    .values({ kind: "pin", familyId: HOME_FAMILY_ID, pinHash, updatedAt: NOW });
  await openParent();
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("보는 아이(AC-K8)", () => {
  it("AC-K8 처음에는 이 기기의 지금 아이이고, 고르지 않은 기기에서는 첫 아이다('누가 공부해요?'의 '부모'로 들어온 때)", async () => {
    pick(second);
    expect(await seenChild()).toBe(second);
    jar.values.delete("momo_child");
    // 전에는 아이를 찾지 못해 첫 실행을 거쳐 '누가 공부해요?'로 되돌아왔다
    expect(rowOf(await tabHtml("home"))).toContain("하나");
    expect(await seenChild()).toBe(first);
  });

  it("AC-K8 아이를 바꿔 모든 탭을 보아도 이 기기의 지금 아이는 그대로이고, '아이 화면으로'를 누르면 고른 것을 잊는다", async () => {
    pick(first);
    const mine = jar.values.get("momo_child");
    await see(second);
    expect(jar.values.get(SEEN)).toBe(second);
    for (const { id, unbuilt } of PARENT_TABS) {
      if (unbuilt) continue;
      const html = await htmlOf(await ParentTabView({ tab: id }));
      expect(html, id).toMatch(
        new RegExp(`value="${second}"[^>]*aria-pressed="true"`),
      );
      expect(html, id).not.toContain("data-panel-trouble");
    }
    expect(jar.values.get("momo_child")).toBe(mine);
    await expect(closeParentDoor()).rejects.toThrow("이동 /");
    expect(jar.values.has(SEEN)).toBe(false);
    expect(jar.values.has(PARENT_COOKIE_NAME)).toBe(false);
    expect(jar.values.get("momo_child")).toBe(mine);
    expect(await htmlOf(await HomePage())).toContain("하나");
  });

  it("AC-K8 시간이 지나 닫힌 뒤 PIN 을 다시 넣으면 이 기기의 지금 아이부터 보인다", async () => {
    pick(first);
    await see(second);
    jar.values.delete(PARENT_COOKIE_NAME);
    expect(await openParentDoor(PIN)).toEqual({ ok: true });
    expect(await seenChild()).toBe(first);
  });

  it("AC-K8 여러 자녀의 설정이 아직 없어도 아이가 한 명인 집의 모든 탭이 열린다('아이 정보' 칸만 비어 있다)", async () => {
    await db.delete(profiles).where(eq(profiles.id, second));
    const where = inArray(settings.key, [
      "profile.max_count",
      "profile.ask_daily",
      "profile.order",
      "profile.former_names",
    ]);
    const kept = await db.select().from(settings).where(where);
    await db.delete(settings).where(where);
    try {
      for (const { id, unbuilt } of PARENT_TABS) {
        if (unbuilt) continue;
        const html = await htmlOf(await ParentTabView({ tab: id }));
        expect(html.split("data-panel-trouble").length - 1, id).toBe(
          id === "settings" ? 1 : 0,
        );
      }
    } finally {
      await db.insert(settings).values(kept);
    }
  });

  it("AC-K8 쿠키는 /parent 아래에서만 오고 브라우저를 닫으면 지워지며 값은 아이 id 뿐이다", async () => {
    await see(second);
    expect(jar.written).toEqual([
      {
        name: SEEN,
        value: second,
        options: {
          httpOnly: true,
          sameSite: "strict",
          path: "/parent",
          secure: true,
        },
      },
    ]);
  });

  it("AC-K8 집의 아이가 아닌 id 는 적지 않고, 이미 적힌 틀린 id 는 없는 것으로 본다", async () => {
    pick(second);
    await see(STRANGER);
    expect(jar.written).toEqual([]);
    jar.values.set(SEEN, STRANGER);
    expect(await seenChild()).toBe(second);
  });

  it("AC-K8 PIN 세션이 없으면 보는 아이를 바꾸거나 고칠 수 없다", async () => {
    jar.values.delete(PARENT_COOKIE_NAME);
    await expect(see(second)).rejects.toThrow("이동 /parent");
    await expect(
      editParentChild({
        childId: first,
        displayName: "새별",
        englishName: "Saebyeol",
        avatar: AVATARS[2].id,
      }),
    ).rejects.toThrow("이동 /parent");
    expect((await profileOf(first)).displayName).toBe("하나");
  });
});

describe("아이 단추 줄(AC-K8)", () => {
  it("AC-K8 아이가 한 명이면 줄이 없고, 부모 화면의 쿠키도 읽지 않는다", async () => {
    await db.delete(profiles).where(eq(profiles.id, second));
    jar.read.length = 0;
    expect(rowOf(await tabHtml("home"))).toBeUndefined();
    expect(jar.read).not.toContain(SEEN);
    expect(jar.read).not.toContain("momo_child");
  });

  it("AC-K8 확인하지 않은 그 아이의 알림 수만 붙고, 집 전체 알림은 아이의 수에 들지 않는다", async () => {
    await addAlert(second);
    await addAlert(second);
    await addAlert(null);
    const html = await tabHtml("records");
    const [one, two] = (rowOf(html) ?? "").split("</button>");
    expect(one).toContain("하나");
    expect(one).not.toContain("data-child-alerts");
    expect(two).toContain('data-child-alerts="2"');
    // 기록 탭의 수는 보는 아이(첫째)의 것과 집 전체의 것이다
    expect(html).toContain('data-alert-badge="1"');
  });

  it("AC-K8 아이가 둘이면 집 전체 알림에 '집 전체'가 붙고, 한 명이면 붙지 않는다", async () => {
    await addAlert(null);
    expect(await tabHtml("records")).toContain("집 전체 · 하루 AI 비용");
    await db.delete(profiles).where(eq(profiles.id, second));
    const alone = await tabHtml("records");
    expect(alone).toContain("하루 AI 비용");
    expect(alone).not.toContain("집 전체 · 하루 AI 비용");
  });
});

describe("다른 아이로 바뀐 창에서 온 요청(AC-K8)", () => {
  /** 화면은 첫째로 그려졌고, 다른 창에서 둘째로 바꿨다. */
  const staleRequests: [
    name: string,
    send: (screenChildId: unknown) => Promise<unknown>,
  ][] = [
    [
      "단계 바꾸기",
      (id) => changeParentLevel({ area: "reading", level: 2 }, id),
    ],
    ["선생님 바꾸기", (id) => changeParentTeacher({ key: "leo" }, id)],
    ["부르는 이름", (id) => saveParentCallName({ nickname: "Star" }, id)],
  ];
  /** 두 아이의 프로필과 단계. */
  const state = async () => ({
    profiles: await db.select().from(profiles).orderBy(profiles.id),
    tracks: await db.select().from(profileTracks).orderBy(profileTracks.id),
    events: await db.$count(progressEvents),
  });

  it.each(staleRequests)(
    "AC-K8 %s: 지금 보는 아이와 다르거나 아이 id 가 없으면 아무것도 바꾸지 않는다",
    async (_, send) => {
      await see(second);
      const before = await state();
      expect(await send(first)).toEqual(OTHER_CHILD);
      expect(await send(undefined)).toEqual(OTHER_CHILD);
      expect(await state()).toEqual(before);
      // 화면을 새로 열어 둘째로 그려지면 둘째의 것이 바뀐다
      expect(await send(second)).toMatchObject({ ok: true });
      const after = await state();
      const own = (rows: typeof before.profiles, id: string) =>
        rows.filter((row) => row.id === id);
      expect(own(after.profiles, first)).toEqual(own(before.profiles, first));
      expect(after.tracks.filter((t) => t.profileId === first)).toEqual(
        before.tracks.filter((t) => t.profileId === first),
      );
      expect(after).not.toEqual(before);
    },
  );

  it("AC-K8 대화 지우기: 첫째의 대화도 둘째의 대화도 지워지지 않는다", async () => {
    const talkOf = async (profileId: string) => {
      const sessionId = await addSession(db, profileId, "talk", {
        status: "completed",
        completedAt: NOW,
        learningDay: TODAY,
      });
      await db.insert(talkTurns).values({
        sessionId,
        turnNo: 1,
        segment: "greeting",
        speaker: "tori",
        text: "Hello!",
        recordedAt: NOW,
      });
      return sessionId;
    };
    const ids = [await talkOf(first), await talkOf(second)];
    await see(second);
    for (const sessionId of ids)
      expect(await eraseParentTalk({ sessionId }, first)).toEqual(OTHER_CHILD);
    const texts = await db.select({ text: talkTurns.text }).from(talkTurns);
    expect(texts).toEqual([{ text: "Hello!" }, { text: "Hello!" }]);
  });

  it("AC-K8 알림 확인: 첫째의 알림도 집 전체 알림도 확인되지 않는다", async () => {
    const ids = [await addAlert(first), await addAlert(null)];
    await see(second);
    for (const id of ids)
      expect(await acknowledgeParentAlert({ id }, first)).toEqual(OTHER_CHILD);
    const open = () =>
      db.$count(parentAlerts, isNull(parentAlerts.acknowledgedAt));
    expect(await open()).toBe(2);
    await see(first);
    for (const id of ids)
      expect(await acknowledgeParentAlert({ id }, first)).toEqual({ ok: true });
    expect(await open()).toBe(0);
  });
});

describe("아이 정보 고치기(AC-K9)", () => {
  const edit = (over: Record<string, unknown> = {}) =>
    editParentChild({
      childId: second,
      displayName: "새별",
      englishName: "Saebyeol",
      avatar: AVATARS[3].id,
      ...over,
    });

  it("AC-K9 고친 이름과 아바타가 홈 · 고르는 화면 · 부모 화면에 보이고, 진도와 기록과 나머지 칸은 그대로다", async () => {
    await addSession(db, second, "reading", {
      status: "completed",
      completedAt: NOW,
      learningDay: TODAY,
    });
    const records = async () => ({
      tracks: await db.select().from(profileTracks).orderBy(profileTracks.id),
      units: await db.select().from(unitProgress).orderBy(unitProgress.id),
      sessions: await db.select().from(sessions).orderBy(sessions.id),
      events: await db.select().from(progressEvents).orderBy(progressEvents.id),
      first: await profileOf(first),
    });
    const [before, was] = [await records(), await profileOf(second)];
    expect(await edit({ displayName: " 새별 " })).toEqual({ ok: true });
    expect(await profileOf(second)).toEqual({
      ...was,
      displayName: "새별",
      englishName: "Saebyeol",
      avatar: AVATARS[3].id,
    });
    expect(await records()).toEqual(before);

    pick(second);
    const shown = {
      home: await htmlOf(await HomePage()),
      who: await htmlOf(await WhoPage()),
      parent: await tabHtml("settings"),
    };
    for (const [name, html] of Object.entries(shown)) {
      expect(html, name).toContain("새별");
      expect(html, name).not.toContain("두리");
    }
    expect(shown.parent).toContain("Saebyeol");
  });

  it("AC-K9 이름을 그대로 두고 아바타만 고칠 수 있다(자기 이름과 자기 아바타는 겹침이 아니다)", async () => {
    const same = { displayName: "두리", englishName: "Duri" };
    expect(await edit({ ...same, avatar: AVATARS[1].id })).toEqual({
      ok: true,
    });
    expect(await edit(same)).toEqual({ ok: true });
    expect((await profileOf(second)).avatar).toBe(AVATARS[3].id);
  });

  it.each([
    ["형제와 같은 한글 이름", { displayName: "하 나" }, "same_name"],
    ["고른 선생님과 같은 한글 이름", { displayName: "미 나" }, "same_name"],
    ["형제가 쓰는 아바타", { avatar: AVATARS[0].id }, "avatar_taken"],
    ["로마자가 아닌 영어 이름", { englishName: "두리" }, "name_rejected"],
    ["고른 선생님과 같은 영어 이름", { englishName: "Mina" }, "name_rejected"],
    ["빈 한글 이름", { displayName: "  " }, "invalid"],
    ["없는 아바타", { avatar: "gold" }, "invalid"],
    ["집의 아이가 아닌 id", { childId: STRANGER }, "invalid"],
    ["받지 않는 칸", { teacherKey: "leo" }, "invalid"],
  ])("AC-K9 %s 은 거부하고 아무것도 바꾸지 않는다", async (_, over, reason) => {
    const before = await db.select().from(profiles).orderBy(profiles.id);
    expect(await edit(over)).toEqual({ ok: false, reason });
    expect(await db.select().from(profiles).orderBy(profiles.id)).toEqual(
      before,
    );
  });

  it("AC-K9 바꾼 칸만 보내면 나머지는 지금 값 그대로다(다른 창에서 먼저 고친 이름을 되돌리지 않는다)", async () => {
    expect(await edit()).toEqual({ ok: true });
    const only = (part: Record<string, unknown>) =>
      editParentChild({ childId: second, ...part });
    expect(await only({ avatar: AVATARS[4].id })).toEqual({ ok: true });
    expect(await only({})).toEqual({ ok: true });
    expect(await profileOf(second)).toMatchObject({
      displayName: "새별",
      englishName: "Saebyeol",
      avatar: AVATARS[4].id,
    });
    expect(await only({ displayName: "하나" })).toEqual({
      ok: false,
      reason: "same_name",
    });
  });

  it("AC-K9 두 아이를 함께 고쳐도 같은 이름이나 같은 아바타가 남지 않는다", async () => {
    const same = { displayName: "새별", avatar: AVATARS[3].id };
    const done = await Promise.all(
      [first, second].map((childId) => editParentChild({ childId, ...same })),
    );
    expect(done.filter((out) => out.ok)).toHaveLength(1);
    const rows = await db.select().from(profiles);
    expect(new Set(rows.map((r) => r.displayName)).size).toBe(2);
    expect(new Set(rows.map((r) => r.avatar)).size).toBe(2);
  });

  it("AC-K9 저장하지 못하면 이름을 로그에 남기지 않는다", async () => {
    vi.spyOn(db, "transaction").mockRejectedValueOnce(
      new Error("update profiles set display_name = '새별'"),
    );
    expect(await edit()).toEqual({ ok: false, reason: "unavailable" });
    const logged = errors.mock.calls.flat().join();
    expect(logged).toContain("아이 정보 고치기 실패");
    expect(logged).not.toContain("새별");
  });

  it("AC-K9 '아이 정보'는 '부모 PIN' 바로 위에 있고, 아이가 한 명인 집에도 '아이 더하기'가 있다", async () => {
    const order = PARENT_TABS.find((t) => t.id === "settings")?.panels.map(
      ([id]) => id,
    );
    expect(order?.indexOf("pin")).toBe((order?.indexOf("child") ?? -2) + 1);
    await db.delete(profiles).where(eq(profiles.id, second));
    const html = await tabHtml("settings");
    expect(html).toContain('href="/parent/children/new"');
    expect(html).toContain(`data-child-info="${first}"`);
  });

  it("AC-K9 아이가 profile.max_count 에 닿으면 '아이 더하기' 대신 까닭 한 줄이 있다", async () => {
    const setMax = (value: number) =>
      db
        .update(settings)
        .set({ value })
        .where(
          and(
            eq(settings.key, "profile.max_count"),
            isNull(settings.profileId),
          ),
        );
    await setMax(2);
    try {
      const html = await tabHtml("settings");
      expect(html).not.toContain('href="/parent/children/new"');
      expect(html).toContain("아이는 2명까지 쓸 수 있어요");
    } finally {
      await setMax(TEST_SETTINGS["profile.max_count"].value);
    }
  });
});

describe("PIN 변경(AC-K11)", () => {
  const pinRow = async () =>
    (await db.select().from(parentAuth).where(eq(parentAuth.kind, "pin")))[0];

  it("AC-K11 지금 PIN 이 틀리면 PIN 이 바뀌지 않고 실패 횟수가 는다", async () => {
    expect(
      await changeParentPin({ pin: NEW_PIN, newPin: NEW_PIN }),
    ).toMatchObject({ ok: false, reason: "wrong" });
    expect(await pinRow()).toMatchObject({ pinHash, failedCount: 1 });
  });

  it("AC-K11 바꾼 뒤에는 앞 PIN 으로 열리지 않고 다른 기기의 부모 세션이 닫히며, 이 기기가 보던 아이는 그대로다", async () => {
    await see(second);
    const otherDevice = jar.values.get(PARENT_COOKIE_NAME);
    expect(await changeParentPin({ pin: PIN, newPin: NEW_PIN })).toEqual({
      ok: true,
    });
    expect(
      await parentSessionOf(otherDevice, {
        familyId: HOME_FAMILY_ID,
        now: NOW,
        db,
      }),
    ).toBe("closed");
    expect(
      await parentSessionOf(jar.values.get(PARENT_COOKIE_NAME), {
        familyId: HOME_FAMILY_ID,
        now: NOW,
        db,
      }),
    ).toBe("open");
    expect(await seenChild()).toBe(second);
    expect(await openParentDoor(PIN)).toMatchObject({
      ok: false,
      reason: "wrong",
    });
    expect(await openParentDoor(NEW_PIN)).toEqual({ ok: true });
  });
});
