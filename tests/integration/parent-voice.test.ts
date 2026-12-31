// 설정 탭의 '목소리' 칸(13절 C362): 저장과 '듣기'의 끝점. 서버 액션과 끝점을 실제 길로 부르고 쿠키 통과 시험 DB 를 본다. Google 은 가짜다.
// 이름과 PIN 은 지어낸 값이다.
import { hash } from "@node-rs/argon2";
import { eq, like } from "drizzle-orm";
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
import { ACCESS_COOKIE_NAME } from "@/core/access-token";
import { VOICE_SAMPLE_TEXT } from "@/core/parent/text/voice";
import { ttsRateOf } from "@/core/tts/rate";
import { profileTracks } from "@/db/schema/learning";
import { parentAuth, settings, settingsHistory } from "@/db/schema/operations";
import { ttsCalls } from "@/db/schema/tts";
import type { Db } from "@/server/db";
import { TEST_SETTINGS } from "../fixtures/settings";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import {
  addChild,
  emptyHousehold,
  newDevice,
  setupChildrenDb,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { NOW, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({
  db: undefined as unknown,
  after: [] as (() => unknown)[],
}));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`이동 ${to}`);
  },
  unauthorized: () => {
    throw new Error("401");
  },
}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => {
    stage.after.push(task);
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

import { POST } from "@/app/(parent)/parent/voice-sample/route";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { viewParentChild } from "@/server/actions/parent-child";
import { changeParentVoice } from "@/server/actions/parent-voice";
import { issueParentToken, PARENT_COOKIE_NAME } from "@/server/parent/session";
import { readVoiceSettings } from "@/server/parent/voice";
import { resetTtsTokenCache } from "@/server/tts/credentials";
import { resetTtsStatusCache } from "@/server/tts/status";
import { resetTtsConfigCache } from "@/server/tts/store";

const ORIGIN = "https://academy.example";
const OK = { ok: true };
const INVALID = { ok: false, reason: "invalid" };
const OTHER_CHILD = { ok: false, reason: "other_child" };
const FIRST_VOICES = { mina: "sulafat", leo: "puck" };

let talk: TalkDb;
let db: Db;
let first: string;
let second: string;
let pinHash: string;
const fake = createFakeGoogle();

const isVoiceKey = like(settings.key, "voice.%");
const rowsOf = () =>
  db.select().from(settings).where(isVoiceKey).orderBy(settings.id);
const historyOf = () =>
  db
    .select({
      key: settingsHistory.key,
      profileId: settingsHistory.profileId,
      oldValue: settingsHistory.oldValue,
      newValue: settingsHistory.newValue,
      source: settingsHistory.source,
    })
    .from(settingsHistory)
    .orderBy(settingsHistory.key);
/** 화면이 보이는 값. */
async function shownOf(profileId: string) {
  const { teachers, speed } = await readVoiceSettings({
    db,
    profileId,
    now: NOW,
  });
  return {
    ...Object.fromEntries(teachers.map(({ key, picked }) => [key, picked])),
    speed,
  };
}
function see(childId: string): Promise<void> {
  const form = new FormData();
  form.set("childId", childId);
  return viewParentChild(form);
}

const askOf = (over: Record<string, unknown> = {}) => ({
  teacher: "mina",
  voice: "leda",
  speed: "slow",
  lang: "en",
  childId: first,
  ...over,
});
const listen = (body: unknown, origin = ORIGIN) =>
  POST(
    new NextRequest(`${ORIGIN}/parent/voice-sample`, {
      method: "POST",
      headers: { origin, host: "academy.example" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const synthOf = (index: number) =>
  fake.synthCalls[index]?.body as {
    input: { text: string };
    voice: { name: string };
    audioConfig: { speakingRate: number };
  };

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
  await db.delete(ttsCalls);
  resetTtsConfigCache(db);
  resetTtsStatusCache(db);
  resetTtsTokenCache();
  fake.synthCalls.length = 0;
  fake.tokenCalls.length = 0;
  stage.after = [];
  const child = (displayName: string, englishName: string, order: number) =>
    addChild(db, {
      displayName,
      englishName,
      startLevels: { reading: 1, talk: 1 },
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
  await see(first);
  vi.stubEnv("GOOGLE_TTS_KEY", fake.credentialsJson);
  vi.stubGlobal("fetch", fake.fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("목소리와 말 빠르기 저장", () => {
  it("고르지 않은 아이는 모두 1번과 '보통'이고, 후보는 선생님마다 여섯이다", async () => {
    const { teachers } = await readVoiceSettings({
      db,
      profileId: first,
      now: NOW,
    });
    expect(teachers.map((t) => [t.nameKo, t.choices.length])).toEqual([
      ["미나", 6],
      ["리오", 6],
    ]);
    expect(await shownOf(first)).toEqual({ ...FIRST_VOICES, speed: "normal" });
  });

  it("고른 칸만 바뀌고 이전 값이 남으며, 다른 아이는 그대로다", async () => {
    expect(
      await changeParentVoice({ voices: { leo: "fenrir" } }, first),
    ).toEqual(OK);
    expect(await shownOf(first)).toEqual({
      mina: "sulafat",
      leo: "fenrir",
      speed: "normal",
    });
    expect(await changeParentVoice({ speed: "fast" }, first)).toEqual(OK);
    expect(await shownOf(first)).toEqual({
      mina: "sulafat",
      leo: "fenrir",
      speed: "fast",
    });
    expect(await shownOf(second)).toEqual({ ...FIRST_VOICES, speed: "normal" });
    const change = (key: string, oldValue: string, newValue: string) => ({
      key,
      profileId: first,
      oldValue,
      newValue,
      source: "parent_change",
    });
    expect(await historyOf()).toEqual([
      change("voice.speed", "normal", "fast"),
      change("voice.teacher.leo", "", "fenrir"),
    ]);
    // 같은 값과 빈 요청은 아무것도 쓰지 않는다
    const before = await rowsOf();
    expect(await changeParentVoice({ speed: "fast" }, first)).toEqual(OK);
    expect(await changeParentVoice({ voices: {} }, first)).toEqual(OK);
    expect(await rowsOf()).toEqual(before);
    expect(await historyOf()).toHaveLength(2);
  });

  it("명단에서 사라진 후보가 저장되어 있으면 1번으로 보인다", async () => {
    await changeParentVoice({ voices: { mina: "leda" } }, first);
    await db
      .update(settings)
      .set({ value: "gone" })
      .where(eq(settings.profileId, first));
    await db
      .update(settings)
      .set({ value: "normal" })
      .where(eq(settings.key, "voice.speed"));
    expect(await shownOf(first)).toMatchObject({ mina: "sulafat" });
  });

  it.each([
    ["다른 선생님의 후보", { voices: { mina: "puck" } }],
    ["명단에 없는 선생님", { voices: { tori: "leda" } }],
    ["Google 의 목소리 이름", { voices: { mina: "en-US-Chirp3-HD-Leda" } }],
    ["모르는 빠르기", { speed: "faster" }],
    ["받지 않는 칸", { speed: "slow", mode: "device" }],
    ["빈 값", null],
  ])("%s 은 받지 않는다", async (_, input) => {
    const before = await rowsOf();
    expect(await changeParentVoice(input, first)).toEqual(INVALID);
    expect(await rowsOf()).toEqual(before);
  });

  it("다른 아이를 보는 창에서 누르면 바꾸지 않고, 부모 세션이 없으면 PIN 화면으로 보낸다", async () => {
    const before = await rowsOf();
    expect(await changeParentVoice({ speed: "slow" }, second)).toEqual(
      OTHER_CHILD,
    );
    jar.values.delete(PARENT_COOKIE_NAME);
    await expect(changeParentVoice({ speed: "slow" }, first)).rejects.toThrow(
      "이동 /parent",
    );
    expect(await rowsOf()).toEqual(before);
  });
});

describe("'듣기' POST /parent/voice-sample", () => {
  it("고른 목소리와 빠르기로 정해진 두 문장을 읽는다. 영어의 빠르기는 그 아이의 회화 단계를 따른다", async () => {
    expect((await listen(askOf())).status).toBe(200);
    expect((await listen(askOf({ lang: "ko" }))).status).toBe(200);
    await db
      .update(profileTracks)
      .set({ level: 5 })
      .where(eq(profileTracks.profileId, first));
    const response = await listen(
      askOf({ teacher: "leo", voice: "umbriel", speed: "fast" }),
    );
    expect(response.headers.get("content-type")).toBe("audio/mpeg");
    expect(
      [0, 1, 2].map((index) => {
        const { input, voice, audioConfig } = synthOf(index);
        return [input.text, voice.name, audioConfig.speakingRate];
      }),
    ).toEqual([
      [
        VOICE_SAMPLE_TEXT.en,
        "en-US-Chirp3-HD-Leda",
        ttsRateOf(TEST_SETTINGS["speech.rate.1-3"].value, 0.85),
      ],
      [VOICE_SAMPLE_TEXT.ko, "ko-KR-Chirp3-HD-Leda", 0.85],
      [
        VOICE_SAMPLE_TEXT.en,
        "en-US-Chirp3-HD-Umbriel",
        ttsRateOf(TEST_SETTINGS["speech.rate.4-6"].value, 1.15),
      ],
    ]);
  });

  it("회화 단계가 아직 없는 아이는 첫 구간의 빠르기로 듣는다", async () => {
    await db.delete(profileTracks).where(eq(profileTracks.profileId, first));
    expect((await listen(askOf({ speed: "normal" }))).status).toBe(200);
    expect(synthOf(0).audioConfig.speakingRate).toBe(
      TEST_SETTINGS["speech.rate.1-3"].value,
    );
  });

  it("기록에는 글자 수와 목소리 이름만 남고 글 · 세션 · 아이는 없다", async () => {
    await listen(askOf());
    for (const task of stage.after) await task();
    const rows = await db.select().from(ttsCalls);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      use: "teacher_en",
      textKind: "fixed",
      voice: "en-US-Chirp3-HD-Leda",
      chars: VOICE_SAMPLE_TEXT.en.length,
      result: "ok",
      sessionId: null,
      profileId: null,
    });
    expect(JSON.stringify(rows)).not.toContain(VOICE_SAMPLE_TEXT.en);
  });

  it("접근 쿠키나 부모 세션이 없으면 거절하고 Google 을 부르지 않는다", async () => {
    jar.values.delete(PARENT_COOKIE_NAME);
    await expect(listen(askOf())).rejects.toThrow("이동 /parent");
    jar.values.delete(ACCESS_COOKIE_NAME);
    await expect(listen(askOf())).rejects.toThrow("401");
    expect(fake.calls()).toBe(0);
  });

  it("다른 출처 · 다른 아이 · 모르는 후보 · 글을 넣은 본문은 거절하고 Google 을 부르지 않는다", async () => {
    const statusOf = async (over: Record<string, unknown>) =>
      (await listen(askOf(over))).status;
    expect((await listen(askOf(), "https://evil.example")).status).toBe(403);
    expect(await statusOf({ childId: second })).toBe(409);
    expect((await listen("not json")).status).toBe(400);
    for (const over of [
      { text: "Read this." },
      { voice: "puck" },
      { voice: "gone" },
      { voice: undefined },
      { teacher: "tori" },
      { speed: "faster" },
      { lang: "ja" },
      { rate: 1 },
      { childId: undefined },
    ])
      expect(await statusOf(over), JSON.stringify(over)).toBe(400);
    expect(fake.calls()).toBe(0);
    expect(stage.after).toEqual([]);
  });

  it("인증 값이 없는 서버는 소리 없이 실패로 답한다", async () => {
    vi.stubEnv("GOOGLE_TTS_KEY", "");
    expect((await listen(askOf())).status).toBe(503);
  });
});
