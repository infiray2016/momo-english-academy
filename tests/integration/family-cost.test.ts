// 두 가족이 한 DB 를 쓸 때의 비용 · 알림 · 사용량 · 목소리(다른 가족 spec 설계 4 · 7, 수용 기준 12 · 13 의 서버 몫, 13절 C366). 이름과 별명은 지어낸
// 값이다. 우리 집은 home, 초대받은 집은 guest 다.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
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
import { familyAlertKeyOf } from "@/core/ai/cost-alert";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { learningDayOf } from "@/core/learning-day";
import { INPUT_VERSION } from "@/core/session/attempt";
import { TTS_STATUS_CLEAR } from "@/core/tts/down";
import { allowedTtsRates } from "@/core/tts/rate";
import { voiceChoiceKeysOf } from "@/core/tts/voice";
import { attempts, profiles } from "@/db/schema/learning";
import { aiCalls, families, parentAlerts } from "@/db/schema/operations";
import { ttsCalls, ttsStatus } from "@/db/schema/tts";
import type { Db } from "@/server/db";
import { messageBody } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS, testSettingValues } from "../fixtures/settings";
import { createFakeGoogle } from "../fixtures/tts/fake-google";
import {
  addAttempt,
  addChild,
  addSession,
  COMPOSITION_LEVEL,
  emptyHousehold,
  setupChildrenDb,
} from "./children-fixture";
import { jar } from "./cookie-jar";
import { harnessOf, NOW, SONNET, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("@/server/clock", () => ({
  now: () => new Date("2026-10-22T19:00:00+09:00"),
}));
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));

import { POST as speakRoute } from "@/app/api/tts/speak/route";
import { issueFamilyCookie } from "@/server/access/family";
import { requireAccess } from "@/server/access/guard";
import { raiseCostAlertsIfDue } from "@/server/ai/cost-watch";
import { alertSameError } from "@/server/ai/run";
import { updateAiStatus } from "@/server/ai/status";
import {
  type AiCallFacts,
  type AiCallOwner,
  createAlertOnce,
  insertAiCall,
} from "@/server/ai/store";
import { readAiUsage, readAiUsagePanel } from "@/server/ai/usage";
import { recordDeviceAlert } from "@/server/alerts/device";
import { readFamiliesUsage } from "@/server/family/usage";
import { readHome } from "@/server/home";
import {
  acknowledgeAlert,
  countChildAlerts,
  countOpenAlerts,
  readAlerts,
  readDeviceStatus,
} from "@/server/parent/alerts";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import { runEntryWork } from "@/server/parent/entry";
import { readStorage } from "@/server/parent/storage";
import { speakVoiceSample } from "@/server/parent/voice";
import { rosterOf } from "@/server/teacher";
import { handleTtsSpeak, readTtsSpeak } from "@/server/tts/speak";
import { noteTtsRestAlert, resetTtsStatusCache } from "@/server/tts/status";
import {
  insertTtsCall,
  readTtsSettingRows,
  resetTtsConfigCache,
  type TtsCallInsert,
  ttsServerConfigOf,
} from "@/server/tts/store";
import { runFeedback } from "@/server/writing";

const ACCESS_KEY = "family-cost-test-key";
const COOKIE_SECONDS = 365 * 86_400;
const MICROS_PER_USD = 1_000_000;
const MS_PER_DAY = 86_400_000;
const LABEL = "시험용 별명";
const DAILY = TEST_SETTINGS["ai.daily_cost_alert_usd"].value;
const MONTHLY = TEST_SETTINGS["ai.monthly_cost_alert_usd"].value;
const CALL_ALERT = TEST_SETTINGS["ai.daily_call_alert"].value;
const PRICE = TEST_SETTINGS["tts.price_usd_per_million_chars.chirp3_hd"].value;
const FREE = TEST_SETTINGS["tts.free_chars_per_month.chirp3_hd"].value;
const MONTH = "2026-10";
const DAILY_KEY = "ai.daily_cost_alert_usd";
const MONTHLY_KEY = `ai.monthly_cost_alert_usd:${MONTHLY * MICROS_PER_USD}:${MONTH}`;

let talk: TalkDb;
let db: Db;
/** 초대받은 집. */
let guest = "";
let homeChild = "";
let guestChild = "";
const fake = createFakeGoogle();

beforeAll(async () => {
  process.env.ACCESS_CODE_HASH = ACCESS_KEY;
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  jar.closed = false;
  await emptyHousehold(db);
  await db.delete(ttsCalls);
  await db.delete(ttsStatus);
  await db.delete(families).where(eq(families.isHome, false));
  resetTtsConfigCache(db);
  resetTtsStatusCache(db);
  fake.synthCalls.length = 0;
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
  homeChild = await child(HOME_FAMILY_ID, "하나", "Hana");
  guestChild = await child(guest, "두리", "Duri");
  await enter(HOME_FAMILY_ID);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ── 재료 ──

async function child(familyId: string, displayName: string, name: string) {
  const id = await addChild(db, {
    displayName,
    englishName: name,
    startLevels: { reading: 1, talk: 1, writing: COMPOSITION_LEVEL },
  });
  await db.update(profiles).set({ familyId }).where(eq(profiles.id, id));
  return id;
}
/** 이 집의 접근 쿠키만 있는 기기. */
async function enter(familyId: string): Promise<void> {
  jar.values.clear();
  jar.values.set(
    ACCESS_COOKIE_NAME,
    await issueFamilyCookie({
      familyId,
      generation: 1,
      keyMaterial: ACCESS_KEY,
      now: NOW,
      ttlSeconds: COOKIE_SECONDS,
    }),
  );
}
/** 그 집의 부모 화면이 받는 문맥. */
async function parentOf(familyId: string): Promise<ParentContext> {
  await enter(familyId);
  const ctx = await readParentContext({ db, now: NOW });
  if (!ctx) throw new Error("문맥이 없다");
  expect(ctx.familyId).toBe(familyId);
  return ctx;
}
const dayOf = (at: Date) =>
  learningDayOf(
    at,
    TEST_SETTINGS["app.timezone"].value,
    TEST_SETTINGS["app.day_start_hour"].value,
  );
const callFacts = (over: Partial<AiCallFacts> = {}): AiCallFacts => ({
  sessionId: null,
  calledAt: NOW,
  learningDay: dayOf(over.calledAt ?? NOW),
  purpose: "talk_turn",
  requestedModel: SONNET,
  answeredModel: SONNET,
  inputTokens: 0,
  outputTokens: 0,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  costUsd: "0.000000",
  priceMissing: false,
  latencyMs: null,
  status: "success",
  errorCode: null,
  ...over,
});
const spend = (
  profileId: string,
  usd: number,
  over: Partial<AiCallFacts> = {},
) =>
  insertAiCall(db, {
    profileId,
    ...callFacts({ costUsd: usd.toFixed(6), ...over }),
  });
const voice = (
  familyId: string,
  chars: number,
  { calledAt = NOW, ...over }: Partial<TtsCallInsert> = {},
) =>
  insertTtsCall(db, {
    familyId,
    calledAt,
    learningDay: dayOf(calledAt),
    use: "teacher_en",
    textKind: "fixed",
    family: "chirp3_hd",
    voice: "en-US-Test-HD-One",
    lang: "en-US",
    rate: "0.80",
    encoding: "mp3",
    chars,
    result: "ok",
    ...over,
  });
const watch = () => raiseCostAlertsIfDue({ db, now: () => NOW });
const alerts = () => db.select().from(parentAlerts);
/** 가족을 지운다(가6 의 지우기가 남기는 꼴: 기록의 가족과 아이 칸이 비고 비용은 남는다). */
async function eraseGuest(): Promise<void> {
  await db.delete(profiles).where(eq(profiles.familyId, guest));
  await db.delete(families).where(eq(families.id, guest));
}

// ── 비용 알림 ──

describe("다른 집의 비용 알림(C366)", () => {
  it("초대받은 집이 기준을 넘으면 요청자의 집에만 그 집의 알림이 하나씩 생기고, 다시 보아도 늘지 않는다", async () => {
    await spend(guestChild, MONTHLY);
    await watch();
    await watch();
    const made = await alerts();
    expect(made.map((a) => a.thresholdKey).sort()).toEqual(
      [DAILY_KEY, MONTHLY_KEY].map((key) => familyAlertKeyOf(guest, key)),
    );
    for (const alert of made) {
      expect(alert).toMatchObject({
        familyId: HOME_FAMILY_ID,
        kind: "cost",
        profileId: null,
      });
      // 별명은 알림 줄에 복사하지 않는다
      expect(JSON.stringify(alert)).not.toContain(LABEL);
    }

    const home = await parentOf(HOME_FAMILY_ID);
    const seen = await readAlerts(home);
    expect(seen.map((a) => a.title).sort()).toEqual([
      `${LABEL} · 10월 AI 비용 25.00달러`,
      `${LABEL} · 하루 AI 비용 25.00달러`,
    ]);
    expect(seen.every((a) => a.link === null)).toBe(true);
    const theirs = await parentOf(guest);
    expect(await readAlerts(theirs)).toEqual([]);
    expect(await countOpenAlerts(theirs)).toBe(0);
  });

  it("두 집의 비용을 섞지 않는다. 저마다 기준 아래이면 합이 넘어도 알림이 없고, 우리 집의 알림은 전과 같은 꼴이다", async () => {
    await spend(homeChild, DAILY * 0.6);
    await spend(guestChild, DAILY * 0.6);
    await watch();
    expect(await alerts()).toEqual([]);

    await spend(homeChild, DAILY * 0.4);
    await watch();
    expect(await alerts()).toMatchObject([
      {
        familyId: HOME_FAMILY_ID,
        kind: "cost",
        profileId: null,
        thresholdKey: DAILY_KEY,
        value: {
          threshold: DAILY * MICROS_PER_USD,
          actual: DAILY * MICROS_PER_USD,
        },
      },
    ]);
    const [seen] = await readAlerts(await parentOf(HOME_FAMILY_ID));
    expect(seen).toMatchObject({
      title: `하루 AI 비용 ${DAILY.toFixed(2)}달러`,
      link: "usage",
    });
  });

  it("두 집이 같은 기준을 함께 넘으면 알림이 집마다 하나다", async () => {
    await spend(homeChild, DAILY);
    await spend(guestChild, DAILY);
    await watch();
    expect((await alerts()).map((a) => a.thresholdKey).sort()).toEqual([
      DAILY_KEY,
      familyAlertKeyOf(guest, DAILY_KEY),
    ]);
  });

  it("호출 수의 알림도 다른 집의 것은 요청자의 집에 남고 아이를 적지 않는다", async () => {
    await db.insert(aiCalls).values(
      Array.from({ length: CALL_ALERT }, () => ({
        ...callFacts(),
        familyId: guest,
        profileId: guestChild,
      })),
    );
    await watch();
    const made = await alerts();
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      familyId: HOME_FAMILY_ID,
      profileId: null,
    });
    expect(JSON.stringify(made)).not.toContain(guestChild);
    const [seen] = await readAlerts(await parentOf(HOME_FAMILY_ID));
    expect(seen?.title).toBe(`${LABEL} · 하루 AI 호출 ${CALL_ALERT}번`);
  });

  it("집을 지운 뒤에도 지난 알림이 '지운 집'으로 보이고, 지운 집의 비용으로 새 알림을 만들지 않는다", async () => {
    await spend(guestChild, DAILY);
    await watch();
    await eraseGuest();
    await watch();
    const seen = await readAlerts(await parentOf(HOME_FAMILY_ID));
    expect(seen.map((a) => a.title)).toEqual([
      `지운 집 · 하루 AI 비용 ${DAILY.toFixed(2)}달러`,
    ]);
  });

  it("응답 뒤의 일은 쿠키를 읽지 않고도 두 집의 비용을 본다", async () => {
    await spend(guestChild, DAILY);
    jar.values.clear();
    jar.closed = true;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await runEntryWork("home", { familyId: guest, profileId: guestChild });
    await runEntryWork("parent", { familyId: guest });
    expect(logged).not.toHaveBeenCalled();
    expect(await alerts()).toHaveLength(1);
  });
});

// ── 알림의 주인 ──

describe("알림의 주인(C366)", () => {
  const alert = {
    kind: "mic_unavailable",
    profileId: null,
    thresholdKey: null,
    learningDay: dayOf(NOW),
    createdAt: NOW,
    once: "day" as const,
  };

  it("같은 알림도 집마다 하나씩 만들고, 저마다 제 것만 보고 센다", async () => {
    for (const familyId of [HOME_FAMILY_ID, guest]) {
      expect(await createAlertOnce(db, { ...alert, familyId })).toBe(true);
      expect(await createAlertOnce(db, { ...alert, familyId })).toBe(false);
    }
    const made = await alerts();
    for (const familyId of [HOME_FAMILY_ID, guest]) {
      const ctx = await parentOf(familyId);
      const own = made.find((a) => a.familyId === familyId)?.id;
      expect((await readAlerts(ctx)).map((a) => a.id)).toEqual([own]);
      expect(await countOpenAlerts(ctx)).toBe(1);
      expect((await readDeviceStatus(ctx)).lastMicAlert?.id).toBe(own);
    }
  });

  it("다른 집의 알림은 확인할 수 없고, 한 집이 확인해도 다른 집의 점은 그대로다", async () => {
    for (const familyId of [HOME_FAMILY_ID, guest])
      await createAlertOnce(db, { ...alert, familyId });
    const made = await alerts();
    const idOf = (familyId: string) =>
      made.find((a) => a.familyId === familyId)?.id;
    const dot = async () => (await readHome({ db, now: NOW }))?.parentDot;

    const theirs = await parentOf(guest);
    expect(
      await acknowledgeAlert(theirs, { id: idOf(HOME_FAMILY_ID) }),
    ).toEqual({ ok: false, reason: "not_found" });
    expect(await acknowledgeAlert(theirs, { id: idOf(guest) })).toEqual({
      ok: true,
    });
    expect(await dot()).toBe(false);
    await enter(HOME_FAMILY_ID);
    expect(await dot()).toBe(true);
  });

  it("아이마다의 수는 아이 id 가 섞여 들어와도 이 집의 알림만 센다", async () => {
    await createAlertOnce(db, {
      ...alert,
      familyId: guest,
      profileId: guestChild,
    });
    const home = await parentOf(HOME_FAMILY_ID);
    const theirs = await parentOf(guest);
    expect(
      await countChildAlerts({ ...home, children: theirs.children }),
    ).toEqual(new Map());
    expect(await countChildAlerts(theirs)).toEqual(new Map([[guestChild, 1]]));
  });

  it("기기 알림은 들어온 집의 것으로 남는다", async () => {
    await enter(guest);
    expect(
      await recordDeviceAlert(
        { kind: "mic_stalled", code: "no-speech", browser: "시험 브라우저" },
        { db, now: () => NOW },
      ),
    ).toEqual({ ok: true });
    expect(await alerts()).toMatchObject([
      { familyId: guest, profileId: guestChild },
    ]);
  });

  it("첨삭을 끝내 못 한 알림은 응답 뒤에 쿠키 없이도 그 아이의 집에 남는다", async () => {
    const h = harnessOf(db);
    h.fake.push({
      reply: {
        kind: "message",
        body: messageBody({
          model: TEST_SETTINGS["ai.model.writing_feedback"].value,
          json: {},
          stopReason: "refusal",
          stopDetails: { category: null },
        }),
      },
    });
    const sessionId = await addSession(db, guestChild, "writing", {
      level: COMPOSITION_LEVEL,
      writingPart: "draft",
      status: "completed",
      completedAt: NOW,
      learningDay: dayOf(NOW),
    });
    await addAttempt(
      db,
      sessionId,
      3,
      { v: INPUT_VERSION, kind: "draft", step: "final", text: "I have a dog." },
      {
        status: "awaiting_feedback",
        aiFeedback: { state: "pending", failures: 0, refusals: 1 },
      },
    );
    const [attempt] = await db.select({ id: attempts.id }).from(attempts);
    jar.closed = true;
    expect(
      await runFeedback(
        { attemptId: attempt?.id ?? "" },
        { db, now: () => NOW, ...h.deps().ai },
      ),
    ).toBe(true);
    expect(await alerts()).toMatchObject([
      { familyId: guest, profileId: guestChild, kind: "feedback_failed" },
    ]);
    expect(await db.select().from(aiCalls)).toMatchObject([
      { familyId: guest, profileId: guestChild },
    ]);
  });

  it("'쉬는 중'과 호출 설정 알림은 어느 집에서 생기든 요청자의 집에 남는다", async () => {
    await updateAiStatus(db, NOW, (before) => ({
      ...before,
      resting: true,
      reason: "account",
      startedAt: NOW,
      nextCheckAt: new Date(NOW.getTime() + MS_PER_DAY),
    }));
    await noteTtsRestAlert(db, {
      before: TTS_STATUS_CLEAR,
      after: { ...TTS_STATUS_CLEAR, resting: true, reason: "account" },
      at: NOW,
      rules: ttsServerConfigOf(await readTtsSettingRows(db), rosterOf())
        .downRules,
    });
    await spend(guestChild, 0, {
      status: "error",
      errorCode: "same_error:400",
    });
    await alertSameError(db, {
      purpose: "talk_turn",
      learningDay: dayOf(NOW),
      model: SONNET,
      errorCode: "same_error:400",
      downAfterFailures: 1,
      at: NOW,
    });
    const made = await alerts();
    expect(made.map((a) => a.kind).sort()).toEqual([
      "ai_rest",
      "call_config_check",
      "tts_rest",
    ]);
    expect(made.every((a) => a.familyId === HOME_FAMILY_ID)).toBe(true);
    expect(await readAlerts(await parentOf(guest))).toEqual([]);
    expect(await readAlerts(await parentOf(HOME_FAMILY_ID))).toHaveLength(3);
  });
});

// ── 사용량 ──

describe("집마다의 사용량(C366)", () => {
  const YESTERDAY = new Date(NOW.getTime() - MS_PER_DAY);

  it("호출 기록에는 부른 아이의 집이 남고, 아이가 없으면 집을 꼭 적는다", async () => {
    await spend(guestChild, 1);
    await insertAiCall(db, {
      profileId: null,
      familyId: guest,
      ...callFacts({ purpose: "probe" }),
    });
    const rows = await db.select().from(aiCalls);
    expect(rows.map((r) => r.familyId)).toEqual([guest, guest]);
    // @ts-expect-error 아이도 집도 없는 호출은 형이 막는다
    const nobody: AiCallOwner = { profileId: null };
    // @ts-expect-error 집을 적지 않은 합성 기록은 형이 막는다
    const noFamily: TtsCallInsert = { ...rows[0], chars: 0 };
    expect([nobody, noFamily]).toHaveLength(2);
  });

  it("사용량 화면은 이 집의 비용 · 호출 · 수업 · 목소리만 본다", async () => {
    const homeSession = await addSession(db, homeChild, "talk");
    const guestSession = await addSession(db, guestChild, "talk");
    await spend(homeChild, 1, { sessionId: homeSession });
    await spend(guestChild, 2, { sessionId: guestSession });
    await voice(HOME_FAMILY_ID, 100);
    await voice(guest, 300);
    await voice(guest, 0, { result: "error" });

    const home = await parentOf(HOME_FAMILY_ID);
    const theirs = await parentOf(guest);
    for (const range of ["day", "month"] as const) {
      const ours = await readAiUsage(home, range);
      expect(ours).toMatchObject({
        costMicros: MICROS_PER_USD,
        calls: 1,
        voice: { chars: 100, failures: 0 },
      });
      expect(ours.bySession.map((s) => s.sessionId)).toEqual([homeSession]);
      const other = await readAiUsage(theirs, range);
      expect(other).toMatchObject({
        costMicros: 2 * MICROS_PER_USD,
        calls: 1,
        voice: { chars: 300, failures: 1 },
      });
      expect(other.bySession.map((s) => s.sessionId)).toEqual([guestSession]);
    }
    expect((await readAiUsagePanel(home)).child.callsToday).toBe(1);
  });

  it("무료 글자는 모든 집이 나눠 쓴다. 저마다 무료분 안이어도 합이 넘으면 그날 쓴 만큼 나눠 낸다", async () => {
    await voice(HOME_FAMILY_ID, FREE - 1_000, { calledAt: YESTERDAY });
    await voice(HOME_FAMILY_ID, 1_000);
    await voice(guest, 3_000);
    const ours = await readAiUsage(await parentOf(HOME_FAMILY_ID), "month");
    const other = await readAiUsage(await parentOf(guest), "month");
    expect(ours.voice.costMicros).toBe(750 * PRICE);
    expect(other.voice.costMicros).toBe(2_250 * PRICE);
  });

  it("다른 집에는 저장 공간의 크기를 주지 않는다", async () => {
    const home = await readStorage(await parentOf(HOME_FAMILY_ID));
    expect(home.size?.usedMb).toBeGreaterThan(0);
    expect(await readStorage(await parentOf(guest))).toEqual({
      size: null,
      talks: 0,
    });
  });
});

describe("'가족' 탭의 자료(C366)", () => {
  const LAST_MONTH = new Date("2026-09-15T19:00:00+09:00");
  const EARLIER = new Date("2026-10-05T19:00:00+09:00");

  it("집마다의 비용을 더하면 전체와 같고, 지운 집의 비용은 따로 센다. 이름과 글은 없다", async () => {
    await spend(homeChild, 1.234567);
    await spend(guestChild, 2.5);
    await spend(guestChild, 9, { calledAt: LAST_MONTH });
    await insertAiCall(db, {
      profileId: null,
      familyId: HOME_FAMILY_ID,
      ...callFacts({ purpose: "probe", costUsd: "0.100000" }),
    });
    await voice(HOME_FAMILY_ID, FREE);
    await voice(guest, 777);
    const done = { status: "completed" as const, learningDay: dayOf(EARLIER) };
    await addSession(db, guestChild, "talk", {
      ...done,
      startedAt: EARLIER,
      completedAt: EARLIER,
    });
    await addSession(db, guestChild, "talk", {
      ...done,
      learningDay: dayOf(LAST_MONTH),
      startedAt: LAST_MONTH,
      completedAt: LAST_MONTH,
    });
    const home = await parentOf(HOME_FAMILY_ID);
    const before = await readFamiliesUsage(home);
    expect(before?.month).toBe(MONTH);
    expect(before?.families.map((f) => f.familyId).sort()).toEqual(
      [HOME_FAMILY_ID, guest].sort(),
    );
    const of = (id: string) => before?.families.find((f) => f.familyId === id);
    expect(of(HOME_FAMILY_ID)?.lessonsDone).toBe(0);
    expect(of(guest)).toMatchObject({
      lessonsDone: 1,
      lastUsedDay: dayOf(NOW),
    });
    // 따로 더한 전체: Claude 3.734567달러와, 무료분을 넘은 777자
    const total = 3_734_567 + 777 * PRICE;
    expect(before?.totalMicros).toBe(total);
    expect(before?.erasedMicros).toBe(0);
    expect(
      before?.families.reduce((n, family) => n + family.costMicros, 0),
    ).toBe(total);
    expect(JSON.stringify(before)).not.toMatch(/하나|두리|Hana|Duri/);

    const guestCost = of(guest)?.costMicros;
    await eraseGuest();
    const after = await readFamiliesUsage(home);
    expect(after?.families.map((f) => f.familyId)).toEqual([HOME_FAMILY_ID]);
    expect(after?.erasedMicros).toBe(guestCost);
    expect(after?.totalMicros).toBe(total);
  });

  it("쓴 적이 없는 집은 비용 0 이고 마지막 쓴 날이 없으며, 요청자의 집이 아니면 아무것도 주지 않는다", async () => {
    const usage = await readFamiliesUsage(await parentOf(HOME_FAMILY_ID));
    expect(usage?.families).toContainEqual({
      familyId: guest,
      costMicros: 0,
      lessonsDone: 0,
      lastUsedDay: null,
    });
    expect(await readFamiliesUsage(await parentOf(guest))).toBeNull();
  });
});

// ── 목소리 요청 ──

describe("목소리 요청의 세션 주인(C366)", () => {
  const settings = testSettingValues();
  const rate = () =>
    allowedTtsRates(
      "teacher_en",
      ttsServerConfigOf((key) => settings[key], rosterOf()).rateInputs,
    )[0];
  const request = (sessionId?: string) =>
    new NextRequest("http://localhost/api/tts/speak", {
      method: "POST",
      headers: { origin: "http://localhost", host: "localhost" },
      body: JSON.stringify({
        text: "Hello.",
        use: "teacher_en",
        lang: "en-US",
        teacher: rosterOf()[0]?.key,
        rate: rate(),
        kind: "fixed",
        ...(sessionId === undefined ? {} : { sessionId }),
      }),
    });
  const speak = async (familyId: string, sessionId?: string) => {
    const tasks: Promise<unknown>[] = [];
    await enter(familyId);
    // 끝점과 같은 차례다. 가족과 세션의 주인은 이 기기의 쿠키로 읽는다
    const access = await requireAccess(() => readTtsSpeak(request(sessionId)));
    const response = await handleTtsSpeak(access, {
      db,
      fetch: fake.fetch,
      env: { GOOGLE_TTS_KEY: fake.credentialsJson },
      now: () => NOW,
      schedule: (task) => {
        tasks.push(task());
      },
    });
    await Promise.all(tasks);
    return response.status;
  };

  it("다른 집의 세션이면 403 이고 Google 을 부르지 않으며 기록도 없다", async () => {
    const homeSession = await addSession(db, homeChild, "talk");
    expect(await speak(guest, homeSession)).toBe(403);
    // 끝점은 지금 기기의 쿠키로 가족을 정한다
    await enter(guest);
    expect((await speakRoute(request(homeSession))).status).toBe(403);
    expect(fake.synthCalls).toEqual([]);
    expect(await db.select().from(ttsCalls)).toEqual([]);
  });

  it("제 세션과 세션 없는 요청은 소리를 받고, 그 집의 기록으로 남는다", async () => {
    const guestSession = await addSession(db, guestChild, "talk");
    expect(await speak(guest, guestSession)).toBe(200);
    expect(await speak(guest)).toBe(200);
    // 이미 지운 세션은 소리를 막지 않고 세션 칸만 비운다
    expect(await speak(guest, randomUUID())).toBe(200);
    const rows = await db.select().from(ttsCalls);
    expect(rows.map((r) => r.familyId)).toEqual([guest, guest, guest]);
    expect(rows.map((r) => r.sessionId).filter(Boolean)).toEqual([
      guestSession,
    ]);
    expect(rows.map((r) => r.profileId).filter(Boolean)).toEqual([guestChild]);
  });

  it("세션의 주인을 읽지 못하면 소리를 만들지 않는다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const real = db.select.bind(db);
    // 설정과 상태는 그대로 읽히고 세션의 주인을 함께 읽는 접근 확인만 실패한다
    await speak(guest);
    fake.synthCalls.length = 0;
    vi.spyOn(db, "select").mockImplementation(((
      ...args: Parameters<typeof real>
    ) => {
      const query = real(...args);
      return {
        from: (table: never) => {
          if ((table as unknown) === families) throw new Error("읽지 못했다");
          return query.from(table);
        },
      };
    }) as never);
    await expect(speak(guest, randomUUID())).rejects.toThrow("읽지 못했다");
    expect(fake.synthCalls).toEqual([]);
  });

  it("부모 화면의 '듣기'도 그 집의 기록이 된다", async () => {
    const tasks: Promise<unknown>[] = [];
    const [teacher] = rosterOf();
    if (!teacher) throw new Error("선생님이 없다");
    const [choice = ""] = voiceChoiceKeysOf(teacher, "chirp3_hd");
    const { status } = await speakVoiceSample(
      await parentOf(guest),
      {
        teacher: teacher.key,
        voice: choice,
        speed: "normal",
        lang: "en",
        childId: guestChild,
      },
      {
        fetch: fake.fetch,
        env: { GOOGLE_TTS_KEY: fake.credentialsJson },
        now: () => NOW,
        schedule: (task) => {
          tasks.push(task());
        },
      },
    );
    await Promise.all(tasks);
    expect(status).toBe(200);
    expect(await db.select().from(ttsCalls)).toMatchObject([
      { familyId: guest, profileId: null, sessionId: null },
    ]);
  });
});
