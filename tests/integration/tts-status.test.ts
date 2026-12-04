// 'AI 음성 쉬는 중'과 합성 비용의 통합 몫(읽어 주기 AI 음성 묶음 다 — plan '증명' AC-10 · 12 = 정본 15절 AC-28j · AC-28l): 끝점의 응답 뒤
// 작업이 tts_status 한 행을 고친다 — 서로 다른 때의 실패 ai.down_after_failures 번 · 같은 순간 실패는 한 번 · 성공이면 처음으로 · 계정 오류
// 한 번 · 하루 글자 수 안전 상한, 쉬는 동안 끝점은 Google 을 부르지 않고 503, 부모 알림은 학습일에 한 번, 'AI 쉬는 중'(ai_status) · ai_calls
// 는 그대로. 하루 · 달 합성 비용 함수(무료분 경계 · 계열 둘 · 단가 없는 계열 · 확인 호출 제외). Google 은 가짜(fetch 주입)만 부른다.
import { and, count, eq, isNull } from "drizzle-orm";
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
import { allowedTtsRates } from "@/core/tts/rate";
import {
  aiCalls,
  aiStatus,
  parentAlerts,
  settings,
} from "@/db/schema/operations";
import { ttsCalls, ttsStatus } from "@/db/schema/tts";
import { rosterOf } from "@/server/teacher";
import { resetTtsTokenCache } from "@/server/tts/credentials";
import { handleTtsSpeak } from "@/server/tts/speak";
import {
  readTtsStatus,
  resetTtsStatusCache,
  TTS_REST_ALERT_KIND,
} from "@/server/tts/status";
import {
  insertTtsCall,
  resetTtsConfigCache,
  type TtsCallInsert,
  ttsCostSummary,
  ttsDayChars,
  ttsServerConfigOf,
} from "@/server/tts/store";
import { TEST_SETTINGS, testSettingValues } from "../fixtures/settings";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import { createTestDatabase, seedSettings, type TestDatabase } from "./test-db";

const NOW = new Date("2026-12-04T19:00:00+09:00");
const MS_PER_SECOND = 1000;
const TEXT = "What is your favorite color?";

let testDb: TestDatabase;
const fake = createFakeGoogle();
const env = { GOOGLE_TTS_CREDENTIALS: fake.credentialsJson };
let scheduled: Promise<unknown>[] = [];

const config = () =>
  ttsServerConfigOf((key) => testSettingValues()[key], rosterOf());
const GAP_MS =
  TEST_SETTINGS["tts.down_failure_gap_seconds"].value * MS_PER_SECOND;
const DOWN_AFTER = TEST_SETTINGS["ai.down_after_failures"].value;
const body = {
  text: TEXT,
  use: "teacher_en",
  lang: "en-US",
  teacher: "mina",
  rate: allowedTtsRates("teacher_en", config().rateInputs)[0],
  kind: "fixed",
};
const req = () =>
  new Request("http://localhost/api/tts/speak", {
    method: "POST",
    headers: { origin: "http://localhost", host: "localhost" },
    body: JSON.stringify(body),
  });
/** 그때의 요청 하나를 보내고 응답 뒤 작업까지 끝낸다. */
async function speakAt(at: Date): Promise<Response> {
  const response = await handleTtsSpeak(req(), {
    db: testDb.db,
    fetch: fake.fetch,
    env,
    now: () => at,
    schedule: (task) => {
      scheduled.push(task());
    },
  });
  await Promise.all(scheduled);
  scheduled = [];
  // 다른 인스턴스처럼 DB 의 상태를 다시 읽게 메모리를 비운다
  resetTtsStatusCache(testDb.db);
  return response;
}
const later = (ms: number) => new Date(NOW.getTime() + ms);

async function alerts() {
  return testDb.db
    .select()
    .from(parentAlerts)
    .where(eq(parentAlerts.kind, TTS_REST_ALERT_KIND));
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
  await testDb.db.delete(parentAlerts);
  resetTtsConfigCache(testDb.db);
  resetTtsStatusCache(testDb.db);
  resetTtsTokenCache();
  fake.synthCalls.length = 0;
  fake.tokenCalls.length = 0;
  scheduled = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  // 응답 뒤로 넘긴 기록 · 판정이 끝난 뒤에 다음 시험이 표를 비우게 한다
  await Promise.allSettled(scheduled);
  vi.restoreAllMocks();
});

describe("'AI 음성 쉬는 중' 들어감", () => {
  it("AC-28j 쉬는 중: 서로 다른 때의 실패가 ai.down_after_failures 번이면 outage 로 쉬고, 그동안 끝점은 503 · Google 0 · 부모 알림 한 번", async () => {
    for (let i = 0; i < DOWN_AFTER; i += 1) {
      fake.queueSynth({ kind: "status", status: 503 });
      const response = await speakAt(later(i * (GAP_MS + MS_PER_SECOND)));
      expect(response.status).toBe(502);
    }
    const status = await readTtsStatus(testDb.db);
    expect(status).toMatchObject({
      resting: true,
      reason: "outage",
      checkStep: 0,
    });
    const before = fake.synthCalls.length;
    const resting = await speakAt(later(DOWN_AFTER * (GAP_MS + MS_PER_SECOND)));
    expect(resting.status).toBe(503);
    expect(await resting.json()).toEqual({ t: "resting" });
    expect(fake.synthCalls.length).toBe(before);
    expect(await alerts()).toHaveLength(1);
    // 'AI 쉬는 중'과 Claude 호출 기록은 그대로다
    const [ai] = await testDb.db.select({ n: count() }).from(aiStatus);
    const [calls] = await testDb.db.select({ n: count() }).from(aiCalls);
    expect(ai?.n).toBe(0);
    expect(calls?.n).toBe(0);
  });

  it("AC-28j 쉬는 중: 간격 안의 실패 여럿(수업을 열 때의 미리 받기)은 한 번으로 세고, 성공이면 셈이 처음으로 돌아간다", async () => {
    for (let i = 0; i < DOWN_AFTER + 2; i += 1) {
      fake.queueSynth({ kind: "network-error" });
      await speakAt(later(i));
    }
    expect(await readTtsStatus(testDb.db)).toMatchObject({
      resting: false,
      failures: 1,
    });
    await speakAt(later(GAP_MS + MS_PER_SECOND));
    expect(await readTtsStatus(testDb.db)).toMatchObject({
      resting: false,
      failures: 0,
    });
    expect(await alerts()).toHaveLength(0);
  });

  it("AC-28j 쉬는 중: 같은 때 근처에 겹쳐 보낸 실패 요청 넷은 응답 뒤 작업이 모두 끝난 뒤 실패 한 번으로 세고 쉬지 않는다", async () => {
    const overlapping = 4;
    for (let i = 0; i < overlapping; i += 1)
      fake.queueSynth({ kind: "network-error" });
    const responses = await Promise.all(
      Array.from({ length: overlapping }, (_, i) =>
        handleTtsSpeak(req(), {
          db: testDb.db,
          fetch: fake.fetch,
          env,
          now: () => later(i),
          schedule: (task) => {
            scheduled.push(task());
          },
        }),
      ),
    );
    // 응답 뒤로 넘긴 기록 · 판정을 모두 기다린 뒤에 본다(겹친 작업이 행 잠금에서 줄 서는 차례에는 기대지 않는다)
    await Promise.all(scheduled);
    scheduled = [];
    resetTtsStatusCache(testDb.db);
    expect(responses.map((r) => r.status)).toEqual(
      Array(overlapping).fill(502),
    );
    expect(await readTtsStatus(testDb.db)).toMatchObject({
      resting: false,
      failures: 1,
    });
    const [rows] = await testDb.db.select({ n: count() }).from(ttsCalls);
    expect(rows?.n).toBe(overlapping);
    expect(await alerts()).toHaveLength(0);
  });

  it("AC-28j 쉬는 중: 성공한 합성이고 상태가 이미 처음이면 tts_status 를 쓰지 않는다(행이 없으면 없는 그대로)", async () => {
    const response = await speakAt(NOW);
    expect(response.status).toBe(200);
    const [status] = await testDb.db.select({ n: count() }).from(ttsStatus);
    expect(status?.n).toBe(0);
    expect(await readTtsStatus(testDb.db)).toMatchObject({
      resting: false,
      failures: 0,
    });
    const [calls] = await testDb.db.select({ n: count() }).from(ttsCalls);
    expect(calls?.n).toBe(1);
  });

  it("AC-28j 쉬는 중: 계정 · 권한 오류(401 · 403)는 한 번에 account 로 쉬고 다음 확인은 ai.probe_interval_minutes 뒤다", async () => {
    fake.queueSynth({ kind: "status", status: 403 });
    await speakAt(NOW);
    const status = await readTtsStatus(testDb.db);
    expect(status).toMatchObject({ resting: true, reason: "account" });
    const minutes = TEST_SETTINGS["ai.probe_interval_minutes"].value;
    expect(status.nextCheckAt?.getTime()).toBe(
      NOW.getTime() + minutes * 60 * MS_PER_SECOND,
    );
    expect(await alerts()).toMatchObject([
      { profileId: null, value: { reason: "account" } },
    ]);
  });

  it("AC-28l 안전 상한: 그 학습일의 합성 글자 수가 tts.safety_daily_chars 에 닿으면 safety_chars 로 쉬고 다음 학습일 시작에 풀린다", async () => {
    await setSetting("tts.safety_daily_chars", TEXT.length * 2);
    try {
      await speakAt(NOW);
      expect((await readTtsStatus(testDb.db)).resting).toBe(false);
      await speakAt(later(MS_PER_SECOND));
      const status = await readTtsStatus(testDb.db);
      expect(status).toMatchObject({ resting: true, reason: "safety_chars" });
      // 학습일은 app.day_start_hour(4시)에 바뀐다
      expect(status.resumesAt?.toISOString()).toBe(
        new Date("2026-12-05T04:00:00+09:00").toISOString(),
      );
      expect(await ttsDayChars(testDb.db, "2026-12-04")).toBe(TEXT.length * 2);
      const blocked = await speakAt(later(2 * MS_PER_SECOND));
      expect(blocked.status).toBe(503);
      expect(fake.synthCalls).toHaveLength(2);
      // 다음 학습일에는 시각만 보고 풀린다(새 학습일의 글자 수는 0)
      const nextDay = await speakAt(new Date("2026-12-05T05:00:00+09:00"));
      expect(nextDay.status).toBe(200);
      expect(await alerts()).toHaveLength(1);
      const [ai] = await testDb.db.select({ n: count() }).from(aiStatus);
      expect(ai?.n).toBe(0);
    } finally {
      await setSetting(
        "tts.safety_daily_chars",
        TEST_SETTINGS["tts.safety_daily_chars"].value,
      );
    }
  });
});

describe("하루 · 달 합성 비용", () => {
  const row = (over: Partial<TtsCallInsert>): TtsCallInsert => ({
    calledAt: NOW,
    learningDay: "2026-12-04",
    use: "teacher_en",
    textKind: "fixed",
    family: "chirp3_hd",
    voice: "en-US-Test-HD-One",
    lang: "en-US",
    rate: "0.80",
    encoding: "mp3",
    chars: 0,
    result: "ok",
    ...over,
  });
  const FREE = TEST_SETTINGS["tts.free_chars_per_month.chirp3_hd"].value;
  const PRICE =
    TEST_SETTINGS["tts.price_usd_per_million_chars.chirp3_hd"].value;

  it("AC-28l 합성 비용: 무료분 경계에서 하루 · 달 비용이 갈리고, 단가 없는 계열은 이름만, 확인 호출 · 실패 행은 셈에 없다", async () => {
    const before = 500;
    await insertTtsCall(
      testDb.db,
      row({
        learningDay: "2026-12-03",
        calledAt: new Date("2026-12-03T19:00:00+09:00"),
        chars: FREE - before,
      }),
    );
    await insertTtsCall(testDb.db, row({ chars: before + 2000 }));
    await insertTtsCall(testDb.db, row({ family: "other_hd", chars: 700 }));
    await insertTtsCall(testDb.db, row({ use: "probe", chars: 999_999 }));
    await insertTtsCall(testDb.db, row({ result: "error", chars: 999_999 }));
    // 지난달 행은 이번 달 셈에 없다
    await insertTtsCall(
      testDb.db,
      row({
        learningDay: "2026-11-30",
        calledAt: new Date("2026-11-30T19:00:00+09:00"),
        chars: FREE,
      }),
    );
    const summary = await ttsCostSummary(testDb.db, { at: NOW });
    expect(summary.learningDay).toBe("2026-12-04");
    expect(summary.month).toBe("2026-12");
    // 그날 2,500자 가운데 무료분을 넘은 2,000자만 값을 낸다(100만 자 값 × 글자 수 = 마이크로달러)
    expect(summary.day).toEqual({
      chars: before + 2000 + 700,
      micros: 2000 * PRICE,
      noPriceFamilies: ["other_hd"],
    });
    expect(summary.monthTotal).toEqual({
      chars: FREE + 2000 + 700,
      micros: 2000 * PRICE,
      noPriceFamilies: ["other_hd"],
    });
    expect(await ttsDayChars(testDb.db, "2026-12-04")).toBe(
      before + 2000 + 700,
    );
  });
});
