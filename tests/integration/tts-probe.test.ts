// 'AI 음성 쉬는 중'의 확인 호출 통합 몫(읽어 주기 AI 음성 묶음 다 — plan '증명' AC-10 = 정본 15절 AC-28j, 정본 8절 '확인 호출'): 홈 진입의
// 응답 뒤(`src/app/(child)/page.tsx` 의 after)에 부르는 probeTtsIfDue 가 다음 확인 시각이 지났을 때만 Google 을 한 번 부르고, 성공이면 풀고,
// 실패면 다음 간격(ai.down_retry_minutes 차례 · 계정은 ai.probe_interval_minutes)으로 미루며, 겹친 요청은 하나만 보낸다. 확인 호출 행은
// 쓰임 '확인'이고 하루 글자 수 · 비용 셈에 없다. 인증 값이 없으면 부르지 않는다. Google 은 가짜(fetch 주입)만 부른다.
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
import type { TtsRestReason } from "@/core/tts/down";
import { ttsCalls, ttsStatus } from "@/db/schema/tts";
import { rosterOf } from "@/server/teacher";
import { resetTtsTokenCache } from "@/server/tts/credentials";
import { probeTtsIfDue, TTS_PROBE_TEXT } from "@/server/tts/probe";
import { readTtsStatus } from "@/server/tts/status";
import { readVoiceMonth } from "@/server/tts/store";
import { TEST_SETTINGS } from "../fixtures/settings";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import { createTestDatabase, seedSettings, type TestDatabase } from "./test-db";

/** 기록 넣기를 던지게 하는 자리(검토 rev-da M-2). 비어 있으면 실제 넣기를 그대로 부른다. */
const storeFault = vi.hoisted(() => ({ insertError: null as Error | null }));
vi.mock("@/server/tts/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/tts/store")>();
  return {
    ...actual,
    insertTtsCall: async (...args: Parameters<typeof actual.insertTtsCall>) => {
      if (storeFault.insertError) throw storeFault.insertError;
      return actual.insertTtsCall(...args);
    },
  };
});

const NOW = new Date("2026-12-04T19:00:00+09:00");
const MS_PER_MINUTE = 60_000;
const RETRY = TEST_SETTINGS["ai.down_retry_minutes"].value;
const PROBE_INTERVAL = TEST_SETTINGS["ai.probe_interval_minutes"].value;

let testDb: TestDatabase;
const fake = createFakeGoogle();
const env = { GOOGLE_TTS_KEY: fake.credentialsJson };
const probe = (over: Record<string, unknown> = {}) =>
  probeTtsIfDue({
    db: testDb.db,
    fetch: fake.fetch,
    env,
    now: () => NOW,
    ...over,
  });

/** 쉬는 행 하나를 넣는다(다음 확인 시각은 NOW 보다 minutesAgo 분 앞). */
async function restRow(
  reason: TtsRestReason,
  minutesAgo: number,
  checkStep = 0,
) {
  await testDb.db.insert(ttsStatus).values({
    id: 1,
    resting: true,
    reason,
    startedAt: new Date(NOW.getTime() - 60 * MS_PER_MINUTE),
    nextCheckAt: new Date(NOW.getTime() - minutesAgo * MS_PER_MINUTE),
    checkStep,
    failures: 0,
  });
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
  resetTtsTokenCache();
  fake.synthCalls.length = 0;
  fake.tokenCalls.length = 0;
  storeFault.insertError = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("확인 호출", () => {
  it("AC-28j 확인 호출: 쉬지 않거나 다음 확인 시각 전이면 Google 을 부르지 않는다", async () => {
    expect(await probe()).toBe("not_due");
    await restRow("outage", -5);
    expect(await probe()).toBe("not_due");
    expect(fake.calls()).toBe(0);
  });

  it("AC-28j 확인 호출: 장애로 쉬는 중이고 시각이 지났으면 고정 한 낱말로 한 번 부르고 성공이면 풀린다", async () => {
    await restRow("outage", 1);
    expect(await probe()).toBe("ok");
    expect(fake.synthCalls).toHaveLength(1);
    const voice = rosterOf()[0]?.voice.ai?.chirp3_hd?.en;
    expect(fake.synthCalls[0]?.body).toMatchObject({
      input: { text: TTS_PROBE_TEXT },
      voice: { name: voice },
    });
    expect(await readTtsStatus(testDb.db)).toMatchObject({
      resting: false,
      reason: null,
    });
    const rows = await testDb.db.select().from(ttsCalls);
    expect(rows).toMatchObject([
      {
        use: "probe",
        textKind: "fixed",
        chars: TTS_PROBE_TEXT.length,
        result: "ok",
        familyId: HOME_FAMILY_ID,
        profileId: null,
        sessionId: null,
        cacheKey: null,
      },
    ]);
    // 확인 호출은 글자 수 · 비용 셈에 없다
    expect((await readVoiceMonth(testDb.db, { at: NOW })).lines).toEqual([]);
  });

  it("AC-28j 확인 호출: 기록 넣기가 실패해도 성공한 확인 호출은 상태를 풀고, 로그는 단계와 오류 이름뿐이다", async () => {
    await restRow("outage", 1);
    const insertError = new Error("insert failed: values leaked");
    insertError.name = "DrizzleQueryError";
    storeFault.insertError = insertError;
    expect(await probe()).toBe("ok");
    expect(fake.synthCalls).toHaveLength(1);
    expect(await readTtsStatus(testDb.db)).toMatchObject({
      resting: false,
      reason: null,
    });
    expect(await testDb.db.select().from(ttsCalls)).toHaveLength(0);
    const logged = vi
      .mocked(console.error)
      .mock.calls.map((args) => args.map(String).join(" "));
    expect(logged).toContain(
      "AI 음성 확인 호출 실패(기록 · DrizzleQueryError)",
    );
    expect(logged.join("\n")).not.toContain("insert failed");
  });

  it("AC-28j 확인 호출: 장애 확인이 실패하면 쉬는 채로 ai.down_retry_minutes 의 다음 차례 뒤로 미룬다", async () => {
    await restRow("outage", 1, 0);
    fake.queueSynth({ kind: "status", status: 503 });
    expect(await probe()).toBe("failed");
    const status = await readTtsStatus(testDb.db);
    expect(status).toMatchObject({
      resting: true,
      reason: "outage",
      checkStep: 1,
    });
    expect(status.nextCheckAt?.getTime()).toBe(
      NOW.getTime() + (RETRY[1] ?? 0) * MS_PER_MINUTE,
    );
  });

  it("AC-28j 확인 호출: 계정 쉬는 중의 확인이 실패하면 ai.probe_interval_minutes 뒤로 미룬다", async () => {
    await restRow("account", 1);
    fake.queueSynth({ kind: "status", status: 401 });
    expect(await probe()).toBe("failed");
    const status = await readTtsStatus(testDb.db);
    expect(status).toMatchObject({ resting: true, reason: "account" });
    expect(status.nextCheckAt?.getTime()).toBe(
      NOW.getTime() + PROBE_INTERVAL * MS_PER_MINUTE,
    );
  });

  it("AC-28j 확인 호출: 같은 때 겹친 요청 둘 가운데 다음 확인 시각을 먼저 미룬 하나만 Google 을 부른다", async () => {
    await restRow("outage", 1);
    const outcomes = await Promise.all([probe(), probe()]);
    // 진 쪽은 때에 따라 둘 가운데 하나다: 조건 붙은 미루기에서 졌거나(claimed_elsewhere), 이긴 쪽이 미룬 뒤에 읽었거나(not_due)
    expect(outcomes.filter((o) => o === "ok")).toHaveLength(1);
    expect(["claimed_elsewhere", "not_due"]).toContain(
      outcomes.find((o) => o !== "ok"),
    );
    expect(fake.synthCalls).toHaveLength(1);
  });

  it("AC-N33 확인 호출: 인증 값이 없으면 부르지 않고 상태도 그대로다", async () => {
    await restRow("outage", 1);
    expect(await probe({ env: {} })).toBe("no_credentials");
    expect(fake.calls()).toBe(0);
    expect(await readTtsStatus(testDb.db)).toMatchObject({
      resting: true,
      reason: "outage",
    });
  });

  it("AC-O11 확인 호출: 없앤 글자 수 상한으로 적힌 지난 행이면 Google 을 부르지 않는다", async () => {
    await testDb.db.insert(ttsStatus).values({
      id: 1,
      resting: true,
      reason: "safety_chars",
      startedAt: NOW,
      resumesAt: new Date("2026-12-05T04:00:00+09:00"),
      checkStep: 0,
      failures: 0,
    });
    expect(await probe()).toBe("not_due");
    expect(fake.calls()).toBe(0);
  });
});
