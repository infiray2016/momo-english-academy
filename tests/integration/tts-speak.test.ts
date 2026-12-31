// 합성 끝점 POST /api/tts/speak 의 통합 몫(읽어 주기 AI 음성 묶음 다 — plan '증명' AC-1 · 4 · 11 · 12 · 16 · N3 = 정본 15절 AC-28a · AC-28d ·
// AC-28k · AC-28l · AC-28p · AC-N32): 쿠키 없는 요청 401 과 그때 Google 0, 403 · 413 · 400 과 Google 0 · 기록 0, 서버가 명단으로 정한 목소리,
// 가짜 Google 이 받은 본문 칸 다섯, tts_calls 한 행(글 없음)과 ai_calls · ai_status 그대로, 답 · 기록 · 로그에 글 · 호칭 · 인증 값 없음,
// 인증 값이 없으면 503 '쉬는 중'(상태 그대로), 계열 값만 바꾼 설정이면 새 계열 이름. Google 은 가짜(fetch 주입)만 부른다.
// 호칭은 지어낸 값이다.
import { and, count, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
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
import { allowedTtsRates } from "@/core/tts/rate";
import type { TtsRosterTeacher } from "@/core/tts/voice";
import { profiles, sessions } from "@/db/schema/learning";
import { aiCalls, aiStatus, settings } from "@/db/schema/operations";
import { ttsCalls, ttsStatus } from "@/db/schema/tts";
import { rosterOf } from "@/server/teacher";
import { resetTtsTokenCache } from "@/server/tts/credentials";
import { resetTtsStatusCache } from "@/server/tts/status";
import { resetTtsConfigCache, ttsServerConfigOf } from "@/server/tts/store";
import { TEST_SETTINGS, testSettingValues } from "../fixtures/settings";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import { speakAs } from "../fixtures/tts/speak-as";
import { createTestDatabase, seedSettings, type TestDatabase } from "./test-db";

// 요청 문맥이 없으므로 cookies() 는 늘 쿠키 없음, unauthorized() 는 던지게 바꾼다(teacher.test.ts 와 같은 꼴)
vi.mock("next/headers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/headers")>()),
  cookies: async () => ({ get: () => undefined }),
}));
class UnauthorizedSignal extends Error {}
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  unauthorized: () => {
    throw new UnauthorizedSignal("unauthorized");
  },
}));

const NOW = new Date("2026-12-04T19:00:00+09:00");
/** 지어낸 호칭(실제 아이 이름이 아니다). */
const CALL_NAME = "Sky";
const TEXT = `Nice to see you, ${CALL_NAME}! What did you eat today?`;

let testDb: TestDatabase;
const fake = createFakeGoogle();
const env = { GOOGLE_TTS_KEY: fake.credentialsJson };
let scheduled: Promise<unknown>[] = [];
const logs: string[] = [];

const config = () =>
  ttsServerConfigOf((key) => testSettingValues()[key], rosterOf());
const enRate = () => allowedTtsRates("teacher_en", config().rateInputs)[0] ?? 0;
const deps = (over: Record<string, unknown> = {}) => ({
  familyId: HOME_FAMILY_ID,
  db: testDb.db,
  fetch: fake.fetch,
  env,
  now: () => NOW,
  schedule: (task: () => Promise<unknown>) => {
    scheduled.push(task());
  },
  ...over,
});
const settle = () => Promise.all(scheduled);

function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/tts/speak", {
    method: "POST",
    headers: {
      origin: "http://localhost",
      host: "localhost",
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
const good = (over: Record<string, unknown> = {}) => ({
  text: TEXT,
  use: "teacher_en",
  lang: "en-US",
  teacher: "mina",
  rate: enRate(),
  kind: "named",
  ...over,
});

async function rowCount(
  table: typeof ttsCalls | typeof aiCalls | typeof aiStatus | typeof ttsStatus,
) {
  const [row] = await testDb.db.select({ n: count() }).from(table);
  return row?.n ?? 0;
}

async function setSetting(key: string, value: unknown) {
  await testDb.db
    .update(settings)
    .set({ value })
    .where(and(eq(settings.key, key), isNull(settings.profileId)));
  resetTtsConfigCache(testDb.db);
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  await seedSettings(
    testDb.db,
    Object.entries(TEST_SETTINGS).map(([key, { scope, value }]) => ({
      key,
      scope,
      value,
    })),
  );
});
afterAll(async () => {
  await testDb.drop();
});
beforeEach(async () => {
  await testDb.db.delete(ttsCalls);
  await testDb.db.delete(ttsStatus);
  resetTtsConfigCache(testDb.db);
  resetTtsStatusCache(testDb.db);
  resetTtsTokenCache();
  fake.synthCalls.length = 0;
  fake.tokenCalls.length = 0;
  scheduled = [];
  logs.length = 0;
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
  }
});
afterEach(async () => {
  // 응답 뒤로 넘긴 기록 · 판정이 끝난 뒤에 다음 시험이 표를 비우게 한다(끝나지 않은 일이 다음 시험에 행을 남기지 않게)
  await Promise.allSettled(scheduled);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("합성 끝점 지킴", () => {
  it("AC-N32 합성 끝점: 접근 쿠키가 없으면 401 이고 Google 호출 0 · 기록 0", async () => {
    vi.stubEnv("ACCESS_CODE_HASH", "x".repeat(64));
    vi.stubGlobal("fetch", fake.fetch);
    const { POST } = await import("@/app/api/tts/speak/route");
    await expect(
      POST(req(good()) as unknown as NextRequest),
    ).rejects.toBeInstanceOf(UnauthorizedSignal);
    expect(fake.calls()).toBe(0);
    expect(await rowCount(ttsCalls)).toBe(0);
  });

  it("AC-28d 합성 끝점: 다른 출처 403 · 큰 본문 413 · 허용 밖의 쓰임 · 언어 · 빠르기 400 이고 그때 Google 호출 0 · 기록 0", async () => {
    expect(
      (await speakAs(req(good(), { origin: "http://evil.test" }), deps()))
        .status,
    ).toBe(403);
    expect(
      (await speakAs(req(good(), { "content-length": "1000000" }), deps()))
        .status,
    ).toBe(413);
    for (const body of [
      good({ use: "probe" }),
      good({ lang: "ja-JP" }),
      good({ rate: 0.71 }),
      good({ teacher: "nobody" }),
    ]) {
      expect((await speakAs(req(body), deps())).status).toBe(400);
    }
    await settle();
    expect(fake.calls()).toBe(0);
    expect(await rowCount(ttsCalls)).toBe(0);
  });
});

describe("합성 끝점 길", () => {
  it("AC-28a 합성 끝점: 목소리 이름은 서버가 명단과 계열로 정하고 가짜 Google 이 받은 본문은 칸 다섯뿐이다", async () => {
    for (const teacher of ["mina", "leo"]) {
      const response = await speakAs(req(good({ teacher })), deps());
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("audio/mpeg");
      const expected = rosterOf().find((t) => t.key === teacher)?.voice.ai
        ?.chirp3_hd?.en;
      expect(fake.synthCalls.at(-1)?.body).toEqual({
        input: { text: TEXT },
        voice: { languageCode: "en-US", name: expected },
        audioConfig: { audioEncoding: "MP3", speakingRate: enRate() },
      });
    }
  });

  it("고른 후보와 빠르기로 합성하고, 고르지 않았거나 명단에 없는 후보이면 지금 목소리다(13절 C362)", async () => {
    const heard = async (over: Record<string, unknown>) => {
      const response = await speakAs(req(good(over)), deps());
      expect(response.status).toBe(200);
      const sent = fake.synthCalls.at(-1)?.body as {
        voice: { name: string };
        audioConfig: { speakingRate: number };
      };
      return [sent.voice.name, sent.audioConfig.speakingRate];
    };
    const now = "en-US-Chirp3-HD-Sulafat";
    expect(await heard({ rate: 0.72, voice: "leda" })).toEqual([
      "en-US-Chirp3-HD-Leda",
      0.72,
    ]);
    expect(await heard({ rate: 0.98 })).toEqual([now, 0.98]);
    expect(await heard({ voice: "sulafat" })).toEqual([now, enRate()]);
    expect(await heard({ voice: "puck" })).toEqual([now, enRate()]);
    const bad = await speakAs(req(good({ voice: "Leda" })), deps());
    expect(bad.status).toBe(400);
  });

  it("AC-28l 합성 기록: 요청마다 tts_calls 한 행(두 시간 칸 · 갈래 · 글자 수)이고 ai_calls · ai_status 는 그대로다", async () => {
    await speakAs(req(good()), deps());
    await speakAs(req(good({ text: "Good job!", kind: "fixed" })), deps());
    await settle();
    const rows = await testDb.db.select().from(ttsCalls);
    expect(rows).toHaveLength(2);
    const named = rows.find((r) => r.textKind === "named");
    const fixed = rows.find((r) => r.textKind === "fixed");
    expect(named).toMatchObject({
      use: "teacher_en",
      family: "chirp3_hd",
      lang: "en-US",
      rate: enRate().toFixed(2),
      encoding: "mp3",
      chars: TEXT.length,
      cacheKey: null,
      result: "ok",
      errorCode: null,
      learningDay: "2026-12-04",
    });
    expect(named?.googleMs).not.toBeNull();
    expect(named?.prepMs).not.toBeNull();
    expect(fixed?.cacheKey).toMatch(/^[0-9a-f]{64}$/);
    expect(await rowCount(aiCalls)).toBe(0);
    expect(await rowCount(aiStatus)).toBe(0);
  });

  it("AC-28k 합성 끝점: 호칭 든 글을 거르지 않고 보내되 답 · tts_calls · 로그에 글 · 호칭 · 인증 값이 없다(실패 길 포함)", async () => {
    const answers: string[] = [];
    fake.queueSynth({ kind: "status", status: 500 });
    for (let i = 0; i < 2; i += 1) {
      const response = await speakAs(req(good()), deps());
      answers.push(
        response.headers.get("content-type")?.startsWith("audio")
          ? "audio"
          : await response.text(),
      );
    }
    await speakAs(
      req(good({ sessionId: "00000000-0000-4000-8000-000000000000" })),
      deps(),
    );
    await settle();
    expect(fake.synthCalls[0]?.body).toMatchObject({ input: { text: TEXT } });
    const rows = await testDb.db.select().from(ttsCalls);
    expect(rows).toHaveLength(3);
    // 없는 세션은 비운다
    expect(
      rows.every((r) => r.sessionId === null && r.profileId === null),
    ).toBe(true);
    const keyLine = JSON.parse(fake.credentialsJson).private_key.split(
      "\n",
    )[1] as string;
    for (const text of [
      ...answers,
      ...logs,
      ...rows.map((r) => JSON.stringify(r)),
    ]) {
      expect(text).not.toContain(CALL_NAME);
      expect(text).not.toContain("eat today");
      expect(text).not.toContain(keyLine);
      expect(text).not.toContain("fake-token");
    }
  });

  it("AC-28l 합성 기록: 아는 세션 id 를 실은 요청의 행에는 그 세션과 세션의 프로필이 채워진다(글 · 이름 칸은 없다)", async () => {
    // 프로필 · 세션은 시험이 만든다(이름은 지어낸 값)
    const [profile] = await testDb.db
      .insert(profiles)
      .values({
        familyId: HOME_FAMILY_ID,
        displayName: "시험 프로필",
        englishName: "Tester",
        avatar: "fox",
        topicBundle: "animals",
        alphabetStart: false,
      })
      .returning({ id: profiles.id });
    if (!profile) throw new Error("프로필을 넣지 못했다");
    try {
      const [session] = await testDb.db
        .insert(sessions)
        .values({
          profileId: profile.id,
          area: "talk",
          level: 1,
          unit: 1,
          kind: "regular",
          status: "in_progress",
          startedAt: NOW,
        })
        .returning({ id: sessions.id });
      if (!session) throw new Error("세션을 넣지 못했다");
      const response = await speakAs(
        req(good({ sessionId: session.id })),
        deps({
          session: {
            kind: "own",
            sessionId: session.id,
            profileId: profile.id,
          },
        }),
      );
      expect(response.status).toBe(200);
      await settle();
      const rows = await testDb.db.select().from(ttsCalls);
      expect(rows).toMatchObject([
        { profileId: profile.id, sessionId: session.id, result: "ok" },
      ]);
      expect(JSON.stringify(rows)).not.toContain("Tester");
    } finally {
      await settle();
      await testDb.db.delete(ttsCalls);
      await testDb.db.delete(profiles).where(eq(profiles.id, profile.id));
    }
  });

  it("AC-N33 인증 값 없음: 503 '쉬는 중'으로 답하고 Google 호출 0 · tts_status 그대로 · 기록은 config 갈래", async () => {
    const response = await speakAs(req(good()), deps({ env: {} }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ t: "resting" });
    await settle();
    expect(fake.calls()).toBe(0);
    expect(await rowCount(ttsStatus)).toBe(0);
    const rows = await testDb.db.select().from(ttsCalls);
    expect(rows).toMatchObject([
      { result: "resting", errorCode: "config", googleMs: null },
    ]);
  });

  it("AC-28p 계열 바꿈: tts.voice_family 값만 바꾼 적재면 모든 요청이 새 계열의 목소리 이름으로 간다", async () => {
    const roster: TtsRosterTeacher[] = rosterOf().map((t) => ({
      key: t.key,
      voice: {
        ai: {
          ...t.voice.ai,
          other_hd: { en: `en-US-Other-${t.key}`, ko: `ko-KR-Other-${t.key}` },
        },
      },
    }));
    await setSetting("tts.voice_family", "other_hd");
    try {
      const response = await speakAs(
        req(good()),
        deps({ roster: () => roster }),
      );
      expect(response.status).toBe(200);
      expect(fake.synthCalls.at(-1)?.body).toMatchObject({
        voice: { name: "en-US-Other-mina" },
      });
      await settle();
      const rows = await testDb.db.select().from(ttsCalls);
      expect(rows).toMatchObject([
        { family: "other_hd", voice: "en-US-Other-mina" },
      ]);
    } finally {
      await setSetting(
        "tts.voice_family",
        TEST_SETTINGS["tts.voice_family"].value,
      );
    }
  });
});
