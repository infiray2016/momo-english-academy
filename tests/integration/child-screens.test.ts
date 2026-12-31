// 아이 화면(여러 자녀 spec 설계 2 · 4, 13절 C356): '누가 공부해요?' 화면과 고르기(AC-K2 · AC-K3), 첫째로 그려진 낡은 창에서 아이 id 없이 온 요청(둘째에게
// 적용되지 않음), 첫째가 끊긴 채 낸 답이 돌아온 뒤 첫째의 기록에 저장되는 것(AC-K6). 이름은 지어낸 값이다.
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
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
import type { ScreenChild } from "@/core/profile/current-child";
import { INPUT_VERSION } from "@/core/session/attempt";
import { attempts, profiles, sessions } from "@/db/schema/learning";
import { parentAlerts } from "@/db/schema/operations";
import type { QueuedAttempt } from "@/lib/attempt-queue";
import type { Db } from "@/server/db";
import {
  addChild,
  addSession,
  emptyHousehold,
  familyOnlyDb,
  lessonOf,
  newDevice,
  pick,
  setAskDaily,
  setupChildrenDb,
  TODAY,
  YESTERDAY,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import type { TalkDb } from "./talk-fixture";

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
import WhoPage from "@/app/(setup)/who/page";
import { createAttemptQueue } from "@/lib/attempt-queue";
import { chooseChild } from "@/server/actions/child";
import { markTalkNotice } from "@/server/actions/conversation";
import { reportPlacementMic, startPlacement } from "@/server/actions/placement";
import {
  reportSessionMic,
  saveAttempts,
  startLesson,
} from "@/server/actions/session";
import { chooseTeacher } from "@/server/actions/teacher";

let talk: TalkDb;
let db: Db;
let first: string;
let second: string;
let lessonId: string;
let errors: ReturnType<typeof vi.spyOn>;

/** 쪽을 HTML 로(서버에서만 도는 비동기 조각까지 기다린다). */
async function htmlOf(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node);
  await stream.allReady;
  return new Response(stream).text();
}

const child = (displayName: string, englishName: string, order: number) =>
  addChild(db, {
    displayName,
    englishName,
    startLevels: { reading: 1, talk: 1 },
    order,
  });

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  lessonId = (await lessonOf(db, "reading")).id;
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
  await db.update(profiles).set({ teacherKey: null });
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("누가 공부해요?(AC-K2)", () => {
  const html = async () => htmlOf(await WhoPage());

  it("제목 하나와 아이마다의 이름 · 아바타만 있고, 카드는 더한 차례다. 단계 · 별 · 연속 일수도 아이의 영어 이름도 없다", async () => {
    pick(second);
    const page = await html();
    const words = page
      .replace(/<[^>]*>/g, "|")
      .split("|")
      .filter(Boolean);
    expect(words).toEqual([
      "모모 잉글리시 아카데미",
      "부모",
      "누가 공부해요?",
      "하",
      "하나",
      "두",
      "두리",
    ]);
    expect(page).not.toMatch(/단계|별|연속|Hana|Duri/);
    expect(jar.written).toEqual([]);
  });

  it("아이가 없으면 첫 실행으로, 한 명이면 홈으로 보내고, 접근 쿠키가 없으면 열리지 않는다", async () => {
    await db.delete(profiles).where(eq(profiles.id, second));
    await expect(WhoPage()).rejects.toThrow("이동 /");
    await db.delete(profiles);
    await expect(WhoPage()).rejects.toThrow("이동 /first-run");
    jar.values.clear();
    await expect(WhoPage()).rejects.toThrow("401");
  });

  it("고르면 그 아이와 오늘이 적히고 홈이 다시 묻지 않는다. 어제 고른 기기는 한 번 묻는다", async () => {
    await expect(HomePage()).rejects.toThrow("이동 /who");
    expect(await chooseChild(second)).toEqual({ ok: true });
    expect(jar.written.map(({ name, value }) => [name, value])).toEqual([
      ["momo_child", `${second}.${TODAY}`],
    ]);
    expect(await htmlOf(await HomePage())).toContain("두리의 공부 보드");
    pick(second, YESTERDAY);
    await expect(HomePage()).rejects.toThrow("이동 /who");
    await chooseChild(second);
    expect(await HomePage()).toBeTruthy();
  });

  it.each([
    ["집에 없는 아이", () => randomUUID()],
    ["꼴이 틀린 값", () => ({ id: first })],
    ["빈 값", () => undefined],
  ])("%s 는 거절하고 쿠키를 바꾸지 않는다", async (_, id) => {
    pick(first);
    expect(await chooseChild(id())).toEqual({ ok: false, reason: "unknown" });
    expect(jar.written).toEqual([]);
  });

  it("접근 쿠키가 없으면 고를 수 없고, 아이를 읽지 못하면 이름 없이 오류만 남긴다", async () => {
    stage.db = familyOnlyDb(db);
    try {
      expect(await chooseChild(first)).toEqual({
        ok: false,
        reason: "unavailable",
      });
    } finally {
      stage.db = db;
    }
    expect(errors).toHaveBeenCalledTimes(1);
    jar.values.clear();
    await expect(chooseChild(first)).rejects.toThrow("401");
    expect(jar.written).toEqual([]);
  });
});

describe("사람 바꾸기 단추(AC-K3)", () => {
  it("아이가 둘이면 홈 위 띠에 있고, 한 명이면 단추도 배치를 바꾸는 껍데기도 없다", async () => {
    pick(first);
    const two = await htmlOf(await HomePage());
    expect(two).toContain("사람 바꾸기");
    expect(two).toContain('href="/who"');
    await db.delete(profiles).where(eq(profiles.id, second));
    const one = await htmlOf(await HomePage());
    expect(one).toContain("하나의 공부 보드");
    expect(one).not.toMatch(/사람 바꾸기|data-child-switch|max-sm:\[/);
  });
});

describe("첫째로 그려진 낡은 창에서 온, 아이 id 가 없는 요청", () => {
  const mic = { kind: "mic_unavailable", code: "x", browser: "시험" };
  /** 둘째에게 적힌 것. */
  async function writtenTo(profileId: string) {
    const [profile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, profileId));
    return {
      sessions: await db.$count(sessions, eq(sessions.profileId, profileId)),
      teacher: profile?.teacherKey ?? null,
      notices: Object.keys(profile?.noticesSeen ?? {}),
      alerts: await db.$count(
        parentAlerts,
        and(
          eq(parentAlerts.profileId, profileId),
          eq(parentAlerts.kind, "mic_unavailable"),
        ),
      ),
    };
  }
  const NOTHING = { sessions: 0, teacher: null, notices: [], alerts: 0 };
  const REFUSED = { ok: false, reason: "other_child" };
  const requests: [
    string,
    (childId?: string) => Promise<{ ok: boolean }>,
    unknown,
    Partial<typeof NOTHING> | { teacher: string } | { notices: string[] },
  ][] = [
    [
      "수업 시작",
      (id) => startLesson({ lessonId, confirmAbort: false }, id),
      REFUSED,
      { sessions: 1 },
    ],
    [
      "배치 시작",
      (id) => startPlacement("speaking", id),
      REFUSED,
      { sessions: 1 },
    ],
    [
      "선생님 고르기",
      (id) => chooseTeacher({ key: "mina" }, id),
      REFUSED,
      { teacher: "mina" },
    ],
    [
      "회화 안내 표지",
      (id) => markTalkNotice({ kind: "talk_intro" }, id),
      { ok: false },
      { notices: ["talk_intro"] },
    ],
    [
      "수업의 마이크 알림",
      (id) => reportSessionMic(mic, id),
      REFUSED,
      { alerts: 1 },
    ],
    [
      "배치의 마이크 알림",
      (id) => reportPlacementMic(mic, id),
      REFUSED,
      { alerts: 1 },
    ],
  ];

  it.each(requests)(
    "%s: 둘째로 바뀐 뒤에는 거절하고 아무에게도 적지 않는다. 둘째의 창에서는 된다",
    async (_, send, refused, wrote) => {
      pick(second);
      expect(await send(first)).toEqual(refused);
      expect(await writtenTo(second)).toEqual(NOTHING);
      expect(await writtenTo(first)).toEqual(NOTHING);

      expect(await send(second)).not.toEqual(refused);
      expect(await writtenTo(second)).toEqual({ ...NOTHING, ...wrote });
      expect(await writtenTo(first)).toEqual(NOTHING);
    },
  );

  it("아이가 한 명이면 그 아이의 id 를 보내도 지금처럼 되고 쿠키를 읽지 않는다", async () => {
    await db.delete(profiles).where(eq(profiles.id, second));
    expect(
      await startLesson({ lessonId, confirmAbort: false }, first),
    ).toMatchObject({ ok: true });
    expect(jar.read).not.toContain("momo_child");
  });
});

describe("네트워크가 끊긴 채 아이를 바꿈(AC-K6)", () => {
  it("첫째의 답은 둘째가 공부하는 동안 기기에 남았다가, 첫째로 돌아오면 첫째의 기록에 저장된다", async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    } as Storage;
    let online = false;
    const queueOf = (current: ScreenChild) =>
      createAttemptQueue({
        storage,
        child: current,
        send: async (batch) => {
          if (!online) throw new TypeError("Load failed");
          const out = await saveAttempts(batch);
          if (!out.ok) throw new Error(out.reason);
          return out;
        },
      });
    const answer = (sessionId: string): QueuedAttempt => ({
      clientAttemptId: randomUUID(),
      sessionId,
      activityNo: 1,
      input: {
        v: INPUT_VERSION,
        kind: "preview",
        step: "final",
        shownWords: [],
      },
    });
    const savedIn = async (sessionId: string) =>
      (
        await db
          .select({ id: attempts.clientAttemptId })
          .from(attempts)
          .where(
            and(
              eq(attempts.sessionId, sessionId),
              isNotNull(attempts.clientAttemptId),
            ),
          )
      ).map(({ id }) => id);

    const firstSession = await addSession(db, first, "reading");
    const secondSession = await addSession(db, second, "reading");
    pick(first);
    const mine = answer(firstSession);
    await queueOf({ id: first, several: true }).add(mine);
    expect(await savedIn(firstSession)).toEqual([]);

    online = true;
    expect(await chooseChild(second)).toEqual({ ok: true });
    const theirs = answer(secondSession);
    const siblings = queueOf({ id: second, several: true });
    await siblings.add(theirs);
    expect(await savedIn(secondSession)).toEqual([theirs.clientAttemptId]);
    expect(await savedIn(firstSession)).toEqual([]);
    expect(siblings.pending().map((a) => a.clientAttemptId)).toEqual([
      mine.clientAttemptId,
    ]);

    expect(await chooseChild(first)).toEqual({ ok: true });
    const back = queueOf({ id: first, several: true });
    await back.flush();
    expect(await savedIn(firstSession)).toEqual([mine.clientAttemptId]);
    expect(back.pending()).toEqual([]);
  });
});
