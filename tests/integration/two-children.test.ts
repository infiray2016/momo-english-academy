// 아이가 둘인 집(여러 자녀 spec 설계 1 ~ 4 · 9, 13절 C356): 쿠키가 가리키는 아이의 것만 나오고(AC-K1), 한 명인 집은 그대로이며(AC-K4), 다른 아이의
// 수업과 답은 id 를 알아도 볼 수 없고 저장할 수도 없다(AC-K5). 응답 뒤 일(after)을 부르는 일곱 자리는 쿠키를 읽을 수 없는 상태로 한 번씩 돌린다
// (plan 위험 3). 쪽과 서버 액션을 그대로 부르고, AI 와 Google 은 가짜다. 이름은 지어낸 값이다.
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import type { NextRequest } from "next/server";
import type { ReactElement } from "react";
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
import { LEVEL_CHANGE_SOURCE } from "@/core/parent/level-reason";
import { INPUT_VERSION } from "@/core/session/attempt";
import { vocab } from "@/db/schema/content";
import {
  attempts,
  profiles,
  sessions,
  talkTurns,
  vocabProgress,
} from "@/db/schema/learning";
import { aiCalls, progressEvents } from "@/db/schema/operations";
import { ttsCalls } from "@/db/schema/tts";
import type { Db } from "@/server/db";
import { type FakeRule, messageBody } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import {
  addAttempt,
  addChild,
  addSession,
  COMPOSITION_LEVEL,
  dropChildSettings,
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
import {
  harnessOf,
  lessonTurnRule,
  NOW,
  setHouseholdSetting,
  type TalkDb,
  type TalkHarness,
} from "./talk-fixture";
import { seedSettings } from "./test-db";

const stage = vi.hoisted(() => ({
  db: undefined as unknown,
  client: undefined as unknown,
  /** 응답 뒤 할 일(next/server after). */
  after: [] as (() => unknown)[],
  /** 집의 아이 목록에서 뺄 아이(다른 가족을 흉내 낸다). */
  outside: new Set<string>(),
}));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("client-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
  after: (task: Promise<unknown> | (() => unknown)) => {
    stage.after.push(typeof task === "function" ? task : () => task);
  },
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`이동 ${to}`);
  },
  notFound: () => {
    throw new Error("없는 주소");
  },
  unauthorized: () => {
    throw new Error("401");
  },
}));
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));
vi.mock("@/server/profile", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/profile")>();
  return {
    ...original,
    readHouseholdChildren: async (
      ...args: Parameters<typeof original.readHouseholdChildren>
    ) =>
      (await original.readHouseholdChildren(...args)).filter(
        ({ id }) => !stage.outside.has(id),
      ),
  };
});
vi.mock("@/server/clock", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/clock")>()),
  now: () => new Date("2026-10-22T19:00:00+09:00"),
}));
vi.mock("@/server/ai/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/ai/client")>()),
  getAnthropicClient: () => stage.client,
}));

import LessonsPage from "@/app/(child)/[area]/lessons/page";
import { ChildWatch } from "@/app/(child)/child-watch";
import { HomeNotice } from "@/app/(child)/home-notice";
import ChildLayout from "@/app/(child)/layout";
import HomePage from "@/app/(child)/page";
import ResultPage from "@/app/(child)/result/[id]/page";
import SessionPage from "@/app/(child)/session/[id]/page";
import { ParentTabView } from "@/app/(parent)/parent/tabs";
import FirstRunPage from "@/app/(setup)/first-run/page";
import { POST as rememberChild } from "@/app/api/child/remember/route";
import { POST as koHelp } from "@/app/api/talk/ko-help/route";
import { POST as talkTurn } from "@/app/api/talk/turn/route";
import { POST as ttsSpeak } from "@/app/api/tts/speak/route";
import {
  advanceTalkLesson,
  chooseLessonMoreTalk,
  leaveTalkLesson,
  loadTalkLessonView,
  readTalkLessonWrap,
  revealTalkLessonHint,
  saveLessonFollowAlong,
  stopTalkLesson,
  talkClosingStatus,
} from "@/server/actions/conversation";
import { answerPlacement, startPlacement } from "@/server/actions/placement";
import {
  finishSession,
  leaveSession,
  saveAttempts,
  startLesson,
} from "@/server/actions/session";
import { evaluateSpeakingAnswer } from "@/server/actions/speaking";
import {
  checkGuidedWriting,
  draftFeedbackStatus,
  submitDraft,
  submitRewrite,
  thinkoutNext,
} from "@/server/actions/writing";
import { createAnthropicClient } from "@/server/ai/client";
import { readHome } from "@/server/home";
import { readLessonList } from "@/server/lesson-list";
import {
  hasHouseholdProfile,
  readChildFrame,
  readHouseholdChildren,
  readHouseholdProfile,
} from "@/server/profile";
import { loadSessionView } from "@/server/session";
import { loadResultView } from "@/server/session/result";

/** 첫째의 기록에만 있는 글. 둘째가 받은 답에 나오면 샌 것이다. */
const MARK = "첫째만 아는 이야기";
const DRAFT = "I have a dog. It is very small. We play every day. I love it.";
const STAR = TEST_SETTINGS["reward.star_complete"].value;

let talk: TalkDb;
let db: Db;
let h: TalkHarness;
let first: string;
let second: string;
let errors: ReturnType<typeof vi.spyOn>;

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
  await setAskDaily(db, true);
  await setHouseholdSetting(db, "talk.lead_mode", "app");
  first = await addChild(db, {
    displayName: "하나",
    englishName: "Hana",
    startLevels: { reading: 1, writing: COMPOSITION_LEVEL, talk: 1 },
  });
  second = await addChild(db, {
    displayName: "두리",
    englishName: "Duri",
    startLevels: { writing: COMPOSITION_LEVEL, speaking: 1, talk: 1 },
    order: 1,
  });
  h = harnessOf(db);
  stage.client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: h.fake.fetch,
  });
  stage.after.length = 0;
  stage.outside.clear();
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 응답을 보낸 뒤의 일을 쿠키를 읽을 수 없는 상태로 돌린다. */
async function runAfter(): Promise<void> {
  jar.closed = true;
  while (stage.after.length > 0) await stage.after.shift()?.();
  jar.closed = false;
}
const sessionOf = async (id: string) =>
  (await db.select().from(sessions).where(eq(sessions.id, id)))[0];
const page = <P>(props: Record<string, string>) =>
  ({ params: Promise.resolve(props) }) as P;
const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      origin: "http://localhost",
      host: "localhost",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  }) as NextRequest;
/** 아이 화면의 틀을 그려, 지금 아이를 적으라고 화면에 알리는지 본다. */
async function layoutAsksToRemember(): Promise<unknown> {
  const frame = await ChildLayout({
    children: null,
    params: Promise.resolve({}),
  });
  const parts = (frame.props as { children: ReactElement[] }).children;
  const watch = parts.find((part) => part.type === ChildWatch);
  return (watch?.props as { remember?: unknown } | undefined)?.remember;
}
const remember = () => rememberChild(post("/api/child/remember", {}));
const finalOf = (kind: string, content: Record<string, unknown> = {}) => ({
  v: INPUT_VERSION,
  kind,
  step: "final",
  ...content,
});

const draftOf = (sessionId: string, activityNo: number) => ({
  sessionId,
  clientAttemptId: randomUUID(),
  activityNo,
  text: DRAFT,
});

describe("쿠키가 가리키는 아이(AC-K1)", () => {
  /** 읽기 단어장: 1단계 단원 1 의 목표 낱말 n 개를 안다. */
  async function knowWords(profileId: string, n: number) {
    const list = await lessonOf(db, "reading");
    const words = await db
      .select({ id: vocab.id })
      .from(vocab)
      .where(inArray(vocab.word, list.unitWords ?? []));
    await db.insert(vocabProgress).values(
      words.slice(0, n).map(({ id }) => ({
        profileId,
        vocabId: id,
        state: "recognize" as const,
        known: true,
        firstArea: "reading" as const,
        metAreas: ["reading" as const],
        firstMetDay: TODAY,
      })),
    );
  }

  it("홈 · 수업 목록 · 단어장 · 별이 쿠키의 아이 것이고 서로 섞이지 않는다", async () => {
    await addSession(db, first, "reading", {
      status: "completed",
      completedAt: NOW,
      learningDay: TODAY,
      score: 1,
    });
    await knowWords(first, 2);
    const look = async () => {
      const list = await readLessonList({
        area: "reading",
        now: NOW,
        band: true,
      });
      const home = await readHome({ now: NOW });
      return {
        name: home?.displayName,
        stars: home?.starTotal,
        reading: home?.cards.find((c) => c.area === "reading")?.gate,
        list: list.kind,
        known: list.kind === "list" ? list.input.bandFacts?.known.n : undefined,
      };
    };
    pick(first);
    expect(await look()).toEqual({
      name: "하나",
      stars: STAR,
      reading: null,
      list: "list",
      known: 2,
    });
    pick(second);
    expect(await look()).toEqual({
      name: "두리",
      stars: 0,
      reading: "placement",
      list: "placement",
      known: undefined,
    });
  });

  it.each([
    ["쿠키가 없으면", undefined],
    ["목록에 없는 id 면", `${randomUUID()}.${TODAY}`],
    ["꼴이 틀리면", "첫째"],
  ])(
    "%s 어떤 아이의 자료도 나오지 않고 고르는 화면으로 간다",
    async (_, value) => {
      if (value) jar.values.set("momo_child", value);
      const going = await addSession(db, first, "reading");
      expect(await readHouseholdProfile()).toBeUndefined();
      expect(await readHome({ now: NOW })).toBeUndefined();
      expect(await readLessonList({ area: "reading", now: NOW })).toEqual({
        kind: "no_profile",
      });
      expect(
        await loadSessionView({ sessionId: going }, { now: () => NOW }),
      ).toBeUndefined();
      await expect(HomePage()).rejects.toThrow("이동 /who");
      // 첫 실행은 집에 아이가 있는지만 본다. 다시 홈으로 보내도 홈이 고르는 화면으로 보내므로 끝없이 돌지 않는다
      await expect(FirstRunPage()).rejects.toThrow("이동 /");
      await expect(LessonsPage(page({ area: "reading" }))).rejects.toThrow(
        "이동 /first-run",
      );
    },
  );

  it("아이가 없는 집의 홈은 첫 실행으로 보내고, 첫 실행은 홈으로 보내지 않는다", async () => {
    await emptyHousehold(db);
    expect(await hasHouseholdProfile()).toBe(false);
    await expect(HomePage()).rejects.toThrow("이동 /first-run");
    expect(await FirstRunPage()).toBeTruthy();
  });

  it("AC-K2 어제 고른 기기는 홈에서 한 번 묻고, 진행 중인 수업에서는 묻지 않는다. 묻기를 끄면 홈도 묻지 않는다", async () => {
    pick(first, YESTERDAY);
    const going = await addSession(db, first, "reading");
    await expect(HomePage()).rejects.toThrow("이동 /who");
    expect(await SessionPage(page({ id: going }))).toBeTruthy();
    await setAskDaily(db, false);
    expect(await HomePage()).toBeTruthy();
    await setAskDaily(db, true);
    pick(first);
    expect(await HomePage()).toBeTruthy();
  });

  it("아이 목록은 profile.order 차례이고, 차례 행이 하나도 없어도 읽는다", async () => {
    const third = await addChild(db, {
      displayName: "세나",
      englishName: "Sena",
      startLevels: { talk: 1 },
      order: 2,
    });
    const ids = async () => (await readHouseholdChildren()).map((c) => c.id);
    expect(await ids()).toEqual([first, second, third]);
    await dropChildSettings(db);
    expect((await ids()).sort()).toEqual([first, second, third].sort());
    await restoreChildSettings();
  });

  it("아이가 둘이면 요청 밖에서 지금 아이를 읽을 때 던진다(첫 아이로 넘어가지 않는다)", async () => {
    pick(first);
    jar.closed = true;
    await expect(readHouseholdProfile()).rejects.toThrow("요청 밖");
  });
});

describe("아이가 한 명인 집(AC-K4)", () => {
  beforeEach(async () => {
    await db.delete(profiles).where(eq(profiles.id, second));
    await dropChildSettings(db);
  });
  afterEach(() => restoreChildSettings());

  it("새 설정 키가 DB 에 없어도 홈 · 수업 목록 · 수업이 열리고, 지금 아이 쿠키를 읽지 않는다", async () => {
    const going = await addSession(db, first, "reading");
    expect(await HomePage()).toBeTruthy();
    expect(await LessonsPage(page({ area: "reading" }))).toBeTruthy();
    expect(await SessionPage(page({ id: going }))).toBeTruthy();
    expect(jar.read).not.toContain("momo_child");
    expect((await readHouseholdChildren()).map((c) => c.id)).toEqual([first]);
    expect((await readHouseholdProfile())?.id).toBe(first);
    // 어느 가족인지는 요청의 접근 쿠키가 정하므로 아이가 한 명이어도 요청 밖에서는 읽지 않는다(13절 C366)
    jar.closed = true;
    await expect(readHouseholdProfile()).rejects.toThrow("요청 밖");
  });

  it("아이 화면이 열리면 한 번 적으라고 알리고, 끝점이 아이 id 와 학습일만 적는다. 적힌 뒤에는 알리지도 다시 적지도 않는다", async () => {
    expect(await layoutAsksToRemember()).toBe(true);
    expect(jar.written).toEqual([]);
    const response = await remember();
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(jar.written).toEqual([
      {
        name: "momo_child",
        value: `${first}.${TODAY}`,
        options: {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: TEST_SETTINGS["access.cookie_days"].value * 86_400,
          secure: true,
        },
      },
    ]);
    expect(await layoutAsksToRemember()).toBe(false);
    expect((await remember()).status).toBe(204);
    expect(jar.written).toHaveLength(1);
  });

  it("집에 없는 아이가 적혀 있으면 지금 아이로 고쳐 적는다", async () => {
    pick(second);
    expect(await layoutAsksToRemember()).toBe(true);
    await remember();
    expect(jar.written.map((c) => c.value)).toEqual([`${first}.${TODAY}`]);
  });

  it("아이 화면에서 이어 연 수업은, 하는 동안 다른 기기에서 둘째를 더해도 저장과 끝내기가 첫째에게 된다", async () => {
    const sessionId = await addSession(db, first, "reading");
    const view = await loadSessionView({ sessionId }, { now: () => NOW });
    if (view?.area !== "reading") throw new Error("읽기 화면 자료 없음");
    expect(await layoutAsksToRemember()).toBe(true);
    await remember();
    await addChild(db, {
      displayName: "새로",
      englishName: "Sero",
      startLevels: { reading: 1 },
    });
    const batch = view.activities.map((activity, i) => ({
      clientAttemptId: randomUUID(),
      sessionId,
      activityNo: i + 1,
      input:
        activity.kind === "reading-question"
          ? finalOf("reading-question", {
              tries: [view.lesson.content.questions[activity.index]?.answerNo],
            })
          : activity.kind === "reading-passage"
            ? finalOf("reading-passage", { tappedWords: [] })
            : { shownWords: [] },
    }));
    expect(await saveAttempts(batch)).toEqual({
      ok: true,
      accepted: batch.map((a) => a.clientAttemptId),
      rejected: [],
    });
    expect(await finishSession({ sessionId })).toEqual({
      ok: true,
      already: false,
    });
    expect(await sessionOf(sessionId)).toMatchObject({
      profileId: first,
      status: "completed",
      learningDay: TODAY,
    });
  });
});

describe("지금 아이를 적는 끝점(고침 1 I-1 · M-2)", () => {
  it("접근 쿠키가 없으면 401, 다른 출처면 403 이고 적지 않는다", async () => {
    pick(second);
    await db.delete(profiles).where(eq(profiles.id, second));
    const from = (headers: Record<string, string>) =>
      rememberChild(
        new Request("http://localhost/api/child/remember", {
          method: "POST",
          headers: { host: "localhost", ...headers },
        }) as NextRequest,
      );
    expect((await from({ origin: "https://elsewhere.example" })).status).toBe(
      403,
    );
    expect((await from({})).status).toBe(403);
    jar.values.delete(ACCESS_COOKIE_NAME);
    await expect(remember()).rejects.toThrow("401");
    expect(jar.written).toEqual([]);
  });

  it("아이가 여럿이면 고르지 않은 기기에는 적지 않고, 고른 기기는 이미 적혀 있어 다시 적지 않는다(고른 학습일도 그대로)", async () => {
    expect(await layoutAsksToRemember()).toBe(false);
    expect((await remember()).status).toBe(204);
    pick(second, YESTERDAY);
    expect(await layoutAsksToRemember()).toBe(false);
    expect((await remember()).status).toBe(204);
    expect(jar.written).toEqual([]);
    expect(jar.values.get("momo_child")).toBe(`${second}.${YESTERDAY}`);
  });

  it("몸통에 보낸 아이 id 는 보지 않는다", async () => {
    await rememberChild(post("/api/child/remember", { childId: second }));
    expect(jar.written).toEqual([]);
    await db.delete(profiles).where(eq(profiles.id, second));
    await rememberChild(post("/api/child/remember", { childId: second }));
    expect(jar.written.map((c) => c.value)).toEqual([`${first}.${TODAY}`]);
  });

  it("아이를 읽지 못하면 알리지도 적지도 않고, 화면과 끝점은 오류 없이 답한다", async () => {
    stage.db = familyOnlyDb(db);
    try {
      expect(await readChildFrame()).toEqual({ remember: false });
      expect((await remember()).status).toBe(204);
    } finally {
      stage.db = db;
    }
    expect(jar.written).toEqual([]);
    expect(errors).toHaveBeenCalledTimes(2);
  });

  it("아이가 없는 집에서는 알리지도 적지도 않는다", async () => {
    await emptyHousehold(db);
    expect(await layoutAsksToRemember()).toBe(false);
    expect((await remember()).status).toBe(204);
    expect(jar.written).toEqual([]);
  });
});

// 서버 액션이 쿠키를 쓰면 Next 가 쪽을 다시 그려 음성 접점이 버려지고 새로 만들어진다(소리와 듣기가 끊긴다). 실제 화면에서 다시 그리지 않는 것은
// tests/e2e/placement.spec.ts 가 본다.
describe("수업과 배치 평가를 시작하는 서버 액션은 쿠키를 쓰지 않는다(고침 1 I-1)", () => {
  /** 열림 · 이어 열림 · 거부를 한 번씩. */
  async function startAll(): Promise<boolean[]> {
    const lessonId = (await lessonOf(db, "reading")).id;
    const outs = [
      await startLesson({ lessonId, confirmAbort: false }),
      await startLesson({ lessonId, confirmAbort: false }),
      await startLesson({ lessonId: randomUUID(), confirmAbort: false }),
      await startPlacement("speaking"),
      await startPlacement("speaking"),
      await startPlacement("talk"),
    ];
    return outs.map(({ ok }) => ok);
  }
  const OPENED = [true, true, false, true, true, false];

  it("아이가 한 명: 쿠키가 없을 때 · 적혀 있을 때 · 집에 없는 아이일 때", async () => {
    await db.delete(profiles).where(eq(profiles.id, second));
    expect(await startAll()).toEqual(OPENED);
    pick(first, YESTERDAY);
    expect(await startAll()).toEqual(OPENED);
    pick(second);
    expect(await startAll()).toEqual(OPENED);
    expect(jar.written).toEqual([]);
  });

  it("아이가 여럿: 고르지 않았을 때 · 어제 골랐을 때", async () => {
    expect(await startAll()).toEqual(OPENED.map(() => false));
    pick(first, YESTERDAY);
    expect(await startAll()).toEqual(OPENED);
    expect(jar.written).toEqual([]);
    expect(jar.values.get("momo_child")).toBe(`${first}.${YESTERDAY}`);
  });
});

describe("다른 아이의 수업과 답(AC-K5)", () => {
  type Ids = {
    reading: string;
    finished: string;
    guided: { session: string; attempt: string };
    composition: { session: string; attempt: string; no: number };
    speaking: string;
    placement: string;
    talk: string;
  };
  let ids: Ids;

  /** 첫째의 자리에 영역마다 수업을 두고, 첫째만 아는 글이 든 답을 넣는다. */
  beforeEach(async () => {
    pick(first);
    const reading = await addSession(db, first, "reading");
    const finished = await addSession(db, first, "reading", {
      status: "completed",
      completedAt: NOW,
      learningDay: TODAY,
      score: 1,
    });
    const guided = await addSession(db, first, "writing", {
      status: "completed",
      completedAt: NOW,
      learningDay: TODAY,
    });
    const composition = await addSession(db, first, "writing", {
      level: COMPOSITION_LEVEL,
      writingPart: "draft",
    });
    const view = await loadSessionView(
      { sessionId: composition },
      { now: () => NOW },
    );
    const no =
      (view?.activities.findIndex((a) => a.kind === "thinkout") ?? -1) + 1;
    const speaking = await addSession(db, first, "speaking", {
      status: "completed",
      completedAt: NOW,
      learningDay: TODAY,
    });
    const placed = await startPlacement("speaking");
    if (!placed.ok) throw new Error(placed.reason);
    const [placement] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.kind, "placement"));
    const talkId = await addSession(db, first, "talk", {
      talkSegment: "greeting",
    });
    await loadTalkLessonView({ sessionId: talkId });
    await db.insert(talkTurns).values({
      sessionId: talkId,
      turnNo: 99,
      segment: "talk",
      speaker: "child",
      text: MARK,
      recordedAt: NOW,
    });
    ids = {
      reading,
      finished,
      guided: {
        session: guided,
        attempt: await addAttempt(
          db,
          guided,
          1,
          finalOf("writing-guided", {
            sentences: [`I like ${MARK}.`],
            correct: [true],
          }),
          {
            aiFeedback: {
              state: "ok",
              value: {
                praise: MARK,
                sentences: [{ index: 0, correct: true }],
                fixes: [],
              },
            },
          },
        ),
      },
      composition: {
        session: composition,
        attempt: await addAttempt(db, composition, no, {
          v: 1,
          kind: "thinkout",
          step: "progress",
          turn: 1,
          answer: null,
          question: MARK,
          options: ["가", "나"],
          historyEntry: "",
        }),
        no,
      },
      speaking,
      placement: placement?.id ?? "",
      talk: talkId,
    };
    jar.values.delete("momo_child");
  });

  const itemId = randomUUID();
  const REFUSED: [string, (of: Ids) => Promise<unknown>, unknown][] = [
    [
      "수업 보기",
      (of) => SessionPage(page({ id: of.reading })).catch(String),
      "Error: 없는 주소",
    ],
    [
      "회화 보기",
      (of) => SessionPage(page({ id: of.talk })).catch(String),
      "Error: 없는 주소",
    ],
    [
      "결과",
      (of) => ResultPage(page({ id: of.finished })).catch(String),
      "Error: 없는 주소",
    ],
    [
      "결과 자료",
      (of) => loadResultView({ sessionId: of.finished }, { now: () => NOW }),
      undefined,
    ],
    [
      "끝내기",
      (of) => finishSession({ sessionId: of.reading }),
      { ok: false, reason: "not_found" },
    ],
    [
      "나가기",
      (of) => leaveSession({ sessionId: of.reading, onFirstActivity: true }),
      { ok: true, deleted: false },
    ],
    [
      "쓰기 확인(이미 있는 답 id)",
      (of) =>
        checkGuidedWriting({
          sessionId: of.guided.session,
          clientAttemptId: of.guided.attempt,
          activityNo: 1,
          sentences: ["x"],
        }),
      { ok: false, reason: "not_found" },
    ],
    [
      "생각 꺼내기(이미 있는 답 id)",
      (of) =>
        thinkoutNext({
          sessionId: of.composition.session,
          clientAttemptId: of.composition.attempt,
          activityNo: of.composition.no,
          answer: null,
        }),
      { ok: false, reason: "not_found" },
    ],
    [
      "초고",
      (of) =>
        submitDraft(draftOf(of.composition.session, of.composition.no + 1)),
      { ok: false, reason: "not_found" },
    ],
    [
      "고쳐 쓰기",
      (of) => submitRewrite(draftOf(of.composition.session, 1)),
      { ok: false, reason: "not_found" },
    ],
    [
      "첨삭 상태",
      (of) => draftFeedbackStatus({ sessionId: of.composition.session }),
      { ok: false, reason: "not_found" },
    ],
    [
      "말하기 평가",
      (of) =>
        evaluateSpeakingAnswer({
          sessionId: of.speaking,
          clientAttemptId: randomUUID(),
          activityNo: 1,
          transcript: "I like it.",
        }),
      { ok: false, reason: "not_found" },
    ],
    [
      "배치 평가",
      (of) =>
        answerPlacement({
          sessionId: of.placement,
          clientAttemptId: randomUUID(),
          itemId,
          answer: { kind: "dont-know" },
        }),
      { ok: false, reason: "invalid" },
    ],
    [
      "회화 자료",
      (of) => loadTalkLessonView({ sessionId: of.talk }),
      undefined,
    ],
    [
      "회화 토막 넘김",
      (of) => advanceTalkLesson({ sessionId: of.talk, to: "talk" }),
      { ok: false, reason: "not_found" },
    ],
    [
      "회화 따라 말하기",
      (of) =>
        saveLessonFollowAlong({
          sessionId: of.talk,
          clientAttemptId: "x",
          segment: "prep",
          index: 0,
          target: "apple",
          heard: ["apple"],
          failures: 0,
        }),
      { ok: false, reason: "not_found" },
    ],
    [
      "회화 더 이야기하기",
      (of) => chooseLessonMoreTalk({ sessionId: of.talk }),
      { ok: false, reason: "not_found" },
    ],
    [
      "회화 그만하기",
      (of) => stopTalkLesson({ sessionId: of.talk, confirmed: true }),
      { ok: false, reason: "not_found" },
    ],
    [
      "회화 홈",
      (of) => leaveTalkLesson({ sessionId: of.talk }),
      { ok: false, reason: "not_found" },
    ],
    [
      "회화 마무리",
      (of) => readTalkLessonWrap({ sessionId: of.talk }),
      { ok: false, reason: "not_found" },
    ],
    [
      "회화 힌트",
      (of) => revealTalkLessonHint({ sessionId: of.talk, tier: 0 }),
      { ok: false },
    ],
    [
      "회화 끝맺음 상태",
      (of) => talkClosingStatus({ sessionId: of.talk }),
      { state: "none" },
    ],
    [
      "회화 턴",
      async (of) =>
        (
          await talkTurn(
            post("/api/talk/turn", {
              sessionId: of.talk,
              clientAttemptId: "other-child",
              input: { mode: "speech", text: "Hello." },
              hint: { opened: 0, heard: [] },
            }),
          )
        ).text(),
      '{"t":"stale"}\n',
    ],
    [
      "회화 한국어 질문",
      async (of) =>
        (
          await koHelp(
            post("/api/talk/ko-help", {
              sessionId: of.talk,
              clientAttemptId: "other-child",
              question: "이게 뭐예요?",
              hint: { opened: 0 },
            }),
          )
        ).json(),
      { t: "stale" },
    ],
  ];

  /** 첫째의 세션 · 답 · 대화 모두. */
  const recordsOfFirst = async () => {
    const mine = await db
      .select()
      .from(sessions)
      .where(eq(sessions.profileId, first))
      .orderBy(sessions.id);
    const sessionIds = mine.map((s) => s.id);
    return {
      mine,
      tried: await db
        .select()
        .from(attempts)
        .where(inArray(attempts.sessionId, sessionIds))
        .orderBy(attempts.id),
      said: await db
        .select()
        .from(talkTurns)
        .where(inArray(talkTurns.sessionId, sessionIds))
        .orderBy(talkTurns.id),
    };
  };

  it.each(REFUSED)(
    "%s: 둘째의 쿠키로 첫째의 id 를 보내면 거부하고, 첫째의 기록이 나가지도 바뀌지도 않는다",
    async (_, send, refusal) => {
      const before = await recordsOfFirst();
      pick(second);
      const out = await send(ids);
      expect(out).toEqual(refusal);
      expect(JSON.stringify(out) ?? "").not.toContain(MARK);
      expect(await recordsOfFirst()).toEqual(before);
      expect(h.fake.requests).toEqual([]);
    },
  );

  it("첫째의 쿠키로 보낸 같은 요청은 저장한 결과를 그대로 받는다(끝난 수업의 쓰기 확인 포함)", async () => {
    pick(first);
    expect(
      await checkGuidedWriting({
        sessionId: ids.guided.session,
        clientAttemptId: ids.guided.attempt,
        activityNo: 1,
        sentences: ["x"],
      }),
    ).toMatchObject({ ok: true, praise: MARK });
    expect(
      await thinkoutNext({
        sessionId: ids.composition.session,
        clientAttemptId: ids.composition.attempt,
        activityNo: ids.composition.no,
        answer: null,
      }),
    ).toMatchObject({ ok: true, question: MARK });
    expect(h.fake.requests).toEqual([]);
  });

  it("저장: 다른 아이의 답은 '받음'이 아니라 notMine 으로 돌려주고, 그 아이로 바꾸면 저장된다. 내 늦은 답과 없는 수업의 답은 지금처럼 받은 것으로 친다", async () => {
    const mineDone = await addSession(db, second, "speaking", {
      status: "completed",
      completedAt: NOW,
      learningDay: TODAY,
    });
    const answer = (sessionId: string) => ({
      clientAttemptId: randomUUID(),
      sessionId,
      activityNo: 1,
      input: { shownWords: [] },
    });
    const sibling = answer(ids.reading);
    const siblingDone = answer(ids.finished);
    const late = answer(mineDone);
    const gone = answer(randomUUID());
    const broken = { ...answer(ids.reading), input: { nope: 1 } };
    const before = await recordsOfFirst();
    pick(second);
    expect(
      await saveAttempts([sibling, late, siblingDone, gone, broken]),
    ).toEqual({
      ok: true,
      accepted: [late.clientAttemptId, gone.clientAttemptId],
      rejected: [broken.clientAttemptId],
      notMine: [sibling.clientAttemptId, siblingDone.clientAttemptId],
    });
    expect(await recordsOfFirst()).toEqual(before);
    pick(first);
    expect(await saveAttempts([sibling, siblingDone])).toEqual({
      ok: true,
      accepted: [sibling.clientAttemptId, siblingDone.clientAttemptId],
      rejected: [],
    });
    expect((await recordsOfFirst()).tried.length).toBe(before.tried.length + 1);
  });

  it("저장: 집의 아이가 아닌 세션의 답은 없는 세션의 답과 똑같이 답한다", async () => {
    const outsider = await addChild(db, {
      displayName: "옆집",
      englishName: "Next",
      startLevels: { reading: 1 },
    });
    const theirs = await addSession(db, outsider, "reading");
    const answer = (sessionId: string) => ({
      clientAttemptId: randomUUID(),
      sessionId,
      activityNo: 1,
      input: { shownWords: [] },
    });
    const [outside, gone, sibling] = [
      answer(theirs),
      answer(randomUUID()),
      answer(ids.reading),
    ];
    stage.outside.add(outsider);
    pick(second);
    expect(await saveAttempts([outside, gone, sibling])).toEqual({
      ok: true,
      accepted: [outside.clientAttemptId, gone.clientAttemptId],
      rejected: [],
      notMine: [sibling.clientAttemptId],
    });
    expect(
      await db.select().from(attempts).where(eq(attempts.sessionId, theirs)),
    ).toEqual([]);
  });
});

describe("응답 뒤에 하는 일은 그 아이의 것만 한다(plan 위험 3)", () => {
  /** 끝맺음 기록 없이 중단된 회화. 홈의 '떠난 대화 닫기'가 정리한다. */
  const leftTalk = (profileId: string) =>
    addSession(db, profileId, "talk", {
      status: "aborted",
      learningDay: TODAY,
      talkSegment: "talk",
    });
  const attemptCount = async (sessionId: string) =>
    (await db.select().from(attempts).where(eq(attempts.sessionId, sessionId)))
      .length;

  it("홈: 떠난 대화 닫기와 밀린 첨삭이 지금 아이의 것만 돈다", async () => {
    const [mine, other] = [await leftTalk(second), await leftTalk(first)];
    pick(second);
    await HomePage();
    expect(stage.after).toHaveLength(1);
    await runAfter();
    expect(await attemptCount(mine)).toBe(1);
    expect(await attemptCount(other)).toBe(0);
    expect(errors).not.toHaveBeenCalled();
  });

  it("홈의 한 번 안내: 지금 아이의 것만 본 것으로 적는다", async () => {
    for (const profileId of [first, second])
      await db.insert(progressEvents).values({
        profileId,
        kind: "parent_adjustment",
        actor: "parent",
        target: { area: "talk", source: LEVEL_CHANGE_SOURCE },
        oldValue: { level: 1, unit: 1 },
        newValue: { level: 2, unit: 1 },
        occurredAt: NOW,
      });
    pick(second);
    expect(await HomeNotice({ profileId: second })).toBeTruthy();
    await runAfter();
    const seen = await db
      .select({ id: profiles.id, seen: profiles.noticesSeen })
      .from(profiles);
    const keysOf = (id: string) =>
      Object.keys((seen.find((r) => r.id === id)?.seen ?? {}) as object);
    expect(keysOf(second)).toEqual(["level_change_talk"]);
    expect(keysOf(first)).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("부모 화면: 들어올 때 일이 쿠키 없이 돈다", async () => {
    pick(first);
    expect(await ParentTabView({ tab: "home" })).toBeTruthy();
    expect(stage.after).toHaveLength(1);
    await runAfter();
    expect(errors).not.toHaveBeenCalled();
  });

  it("회화 그만하기: 응답 뒤 끝맺음이 쿠키 없이 돈다", async () => {
    await setHouseholdSetting(db, "talk.lead_mode", "chat");
    pick(second);
    const id = await addSession(db, second, "talk", {
      talkSegment: "greeting",
    });
    await loadTalkLessonView({ sessionId: id });
    expect(
      await stopTalkLesson({ sessionId: id, confirmed: true }),
    ).toMatchObject({ ok: true });
    expect(stage.after).toHaveLength(1);
    await runAfter();
    expect(await sessionOf(id)).toMatchObject({
      profileId: second,
      status: "aborted",
    });
    expect(errors).not.toHaveBeenCalled();
  });

  it("초고 내기: 응답 뒤 첨삭이 그 아이의 이름으로 기록된다", async () => {
    pick(second);
    const id = await addSession(db, second, "writing", {
      level: COMPOSITION_LEVEL,
      writingPart: "draft",
    });
    const view = await loadSessionView({ sessionId: id }, { now: () => NOW });
    const kinds = view?.activities.map((a) => a.kind) ?? [];
    const draftNo = kinds.indexOf("draft") + 1;
    for (const [i, kind] of kinds.entries())
      if (i + 1 !== draftNo)
        await addAttempt(
          db,
          id,
          i + 1,
          kind === "thinkout"
            ? finalOf("thinkout", { failed: true })
            : kind === "preview"
              ? finalOf("preview", { shownWords: [] })
              : finalOf(kind),
        );
    h.fake.push(FEEDBACK_RULE);
    expect(await submitDraft(draftOf(id, draftNo))).toEqual({
      ok: true,
      resultPath: `/result/${id}`,
    });
    await runAfter();
    pick(second);
    expect(await draftFeedbackStatus({ sessionId: id })).toMatchObject({
      ok: true,
      state: "ready",
    });
    expect(
      await db
        .select({ of: aiCalls.profileId, on: aiCalls.sessionId })
        .from(aiCalls),
    ).toEqual([{ of: second, on: id }]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("회화 턴 끝점: 그 아이의 수업에 저장되고 응답 뒤 약속이 끝난다", async () => {
    pick(second);
    const id = await addSession(db, second, "talk", {
      talkSegment: "greeting",
    });
    await loadTalkLessonView({ sessionId: id });
    h.fake.push(lessonTurnRule({}));
    const response = await talkTurn(
      post("/api/talk/turn", {
        sessionId: id,
        clientAttemptId: "turn-1",
        input: { mode: "speech", text: "I am happy." },
        hint: { opened: 0, heard: [] },
      }),
    );
    expect(await response.text()).toContain('"t":"end"');
    expect(stage.after).not.toHaveLength(0);
    await runAfter();
    const said = await db
      .select({ on: talkTurns.sessionId, text: talkTurns.text })
      .from(talkTurns)
      .where(eq(talkTurns.speaker, "child"));
    expect(said).toEqual([{ on: id, text: "I am happy." }]);
    expect(
      await db
        .select({ of: aiCalls.profileId, on: aiCalls.sessionId })
        .from(aiCalls),
    ).toEqual([{ of: second, on: id }]);
    expect(errors).not.toHaveBeenCalled();
  });

  it("읽어 주기 끝점: 응답 뒤 기록이 그 수업의 아이 것으로 쿠키 없이 남는다", async () => {
    const google = createFakeGoogle();
    vi.stubEnv("GOOGLE_TTS_KEY", google.credentialsJson);
    vi.stubGlobal("fetch", google.fetch);
    pick(second);
    const id = await addSession(db, second, "talk", {
      talkSegment: "greeting",
    });
    const response = await ttsSpeak(
      post("/api/tts/speak", {
        text: "Hello!",
        use: "teacher_en",
        lang: "en-US",
        teacher: "mina",
        rate: 1,
        kind: "made",
        sessionId: id,
      }),
    );
    expect(response.status).toBe(200);
    await runAfter();
    expect(
      await db
        .select({ of: ttsCalls.profileId, on: ttsCalls.sessionId })
        .from(ttsCalls),
    ).toEqual([{ of: second, on: id }]);
    expect(errors).not.toHaveBeenCalled();
  });
});

const FEEDBACK_RULE: FakeRule = {
  reply: {
    kind: "message",
    body: messageBody({
      model: TEST_SETTINGS["ai.model.writing_feedback"].value,
      json: {
        praise: "강아지와 노는 모습을 잘 썼어요.",
        corrections: [
          {
            original: "I love it.",
            corrected: "I love my dog.",
            reason: "무엇을 좋아하는지 분명히 써요.",
          },
        ],
        modelAnswer: "I have a small dog. We play every day.",
        rubric: { task: 4, grammar: 3, vocabulary: 3 },
      },
    }),
  },
  times: 1,
};

/** 지운 새 설정 키의 기본 행을 되돌린다. */
async function restoreChildSettings() {
  await dropChildSettings(db);
  await seedSettings(
    db,
    (
      [
        "profile.max_count",
        "profile.ask_daily",
        "profile.order",
        "profile.former_names",
      ] as const
    ).map((key) => ({ key, ...TEST_SETTINGS[key] })),
  );
}
