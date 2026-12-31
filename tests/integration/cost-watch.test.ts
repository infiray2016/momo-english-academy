// 비용 알림 만들기의 통합 몫(정본 6.6 · 8절 '비용 알림 기준 도달' · AC-8e · AC-28l, 부모 화면 1차 묶음 가): ai_calls 와 tts_calls 의 합으로 하루 ·
// 달 기준을 보고, 기준 · 기간마다 알림이 한 번만 생기며, 알림은 호출을 막지 않는다. 순수 판정은 tests/unit/cost-alert.test.ts 가 본다.
import { and, eq, isNull } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { learningDayOf } from "@/core/learning-day";
import {
  aiCalls,
  aiStatus,
  parentAlerts,
  settings,
} from "@/db/schema/operations";
import { ttsCalls } from "@/db/schema/tts";
import { raiseCostAlertsIfDue } from "@/server/ai/cost-watch";
import {
  type AiCallFacts,
  type AiCallRow,
  insertAiCall,
} from "@/server/ai/store";
import type { Db } from "@/server/db";
import { changeAlertLimit } from "@/server/parent/settings";
import { aiRestingToday } from "@/server/session/ai-gate";
import { insertTtsCall } from "@/server/tts/store";
import { TEST_SETTINGS } from "../fixtures/settings";
import { openLevels } from "./open-lessons";
import {
  NOW,
  resetHousehold,
  SONNET,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";

const DAILY = TEST_SETTINGS["ai.daily_cost_alert_usd"].value;
const MONTHLY = TEST_SETTINGS["ai.monthly_cost_alert_usd"].value;
const MULTIPLES = TEST_SETTINGS["ai.monthly_alert_multiples"].value;
/** 없앤 '콘솔 한도 근접' 알림의 기준이던 값(달러). */
const OLD_CONSOLE_NEAR = 56;
const CALL_ALERT = TEST_SETTINGS["ai.daily_call_alert"].value;
const VOICE_PRICE =
  TEST_SETTINGS["tts.price_usd_per_million_chars.chirp3_hd"].value;
const VOICE_FREE = TEST_SETTINGS["tts.free_chars_per_month.chirp3_hd"].value;
const CHARS_PER_PRICE = 1_000_000;
const MICROS_PER_USD = 1_000_000;
const MONTHLY_KEY = "ai.monthly_cost_alert_usd";
const CALLS_KEY = "ai.daily_call_alert";
/** 그달의 기준 금액마다의 표식. */
const monthKey = (usd: number, month = "2026-10") =>
  `${MONTHLY_KEY}:${usd * MICROS_PER_USD}:${month}`;

let talk: TalkDb;
let db: Db;
let profileId: string;

beforeAll(async () => {
  talk = await setupTalkDb();
  db = talk.db;
  // 회화 3단계에서 시작하는 집에 준비 범위 알림이 섞이지 않게 위 단계를 연다
  await openLevels(db, "talk", [6]);
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  profileId = await resetHousehold(db, 1);
  await db.delete(aiStatus);
  await db.delete(ttsCalls);
  await db
    .update(settings)
    .set({ value: MONTHLY })
    .where(
      and(
        eq(settings.key, "ai.monthly_cost_alert_usd"),
        isNull(settings.profileId),
      ),
    );
});

const dayOf = (at: Date) =>
  learningDayOf(
    at,
    TEST_SETTINGS["app.timezone"].value,
    TEST_SETTINGS["app.day_start_hour"].value,
  );
const callRow = (at: Date, over: Partial<AiCallFacts> = {}): AiCallRow => ({
  profileId,
  sessionId: null,
  calledAt: at,
  learningDay: dayOf(at),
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
const spend = (at: Date, usd: number, over: Partial<AiCallFacts> = {}) =>
  insertAiCall(db, callRow(at, { costUsd: usd.toFixed(6), ...over }));
const voice = (at: Date, chars: number) =>
  insertTtsCall(db, {
    familyId: HOME_FAMILY_ID,
    calledAt: at,
    learningDay: dayOf(at),
    use: "teacher_en",
    textKind: "fixed",
    family: "chirp3_hd",
    voice: "en-US-Test-HD-One",
    lang: "en-US",
    rate: "0.80",
    encoding: "mp3",
    chars,
    result: "ok",
  });
const watch = (at: Date) => raiseCostAlertsIfDue({ db, now: () => at });
const alertKeys = async () =>
  (await db.select().from(parentAlerts))
    .map((a) => a.thresholdKey ?? "")
    .sort();
const monthKeys = async () =>
  (await alertKeys()).filter((key) =>
    key.startsWith("ai.monthly_cost_alert_usd"),
  );
/** 부모가 설정 탭에서 기준을 바꾼다. */
const setLimit = async (kind: "monthlyCost" | "dailyCalls", value: number) =>
  expect(
    await changeAlertLimit(
      {
        db,
        familyId: HOME_FAMILY_ID,
        profileId,
        now: NOW,
        children: [],
        today: dayOf(NOW),
      },
      { kind, value },
    ),
  ).toEqual({ ok: true });
/** 만든 차례대로, 그 종류 알림의 기준 값. 달 비용은 달러로 읽는다. */
const thresholdsOf = async (key: string) =>
  (await db.select().from(parentAlerts))
    .filter((a) => a.thresholdKey?.startsWith(key))
    .map((a) => (a.value as { threshold: number }).threshold)
    .map((n) => (key === MONTHLY_KEY ? n / MICROS_PER_USD : n))
    .sort((a, b) => a - b);

describe("기준을 바꾼 때의 비용 알림(C343)", () => {
  const calls = (n: number, at = NOW) =>
    db.insert(aiCalls).values(
      Array.from({ length: n }, () => ({
        ...callRow(at),
        familyId: HOME_FAMILY_ID,
      })),
    );
  /** 앞 버전이 남긴 알림. */
  const oldAlert = (thresholdKey: string, threshold: number, of = {}) =>
    db.insert(parentAlerts).values({
      familyId: HOME_FAMILY_ID,
      kind: "cost",
      thresholdKey,
      value: { threshold, actual: threshold },
      learningDay: dayOf(NOW),
      createdAt: NOW,
      ...of,
    });

  it("한 달 비용 알림을 받은 달에 기준을 올리면 새 기준에 닿은 때 한 번 더 알린다", async () => {
    await spend(NOW, 26);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25]);
    await setLimit("monthlyCost", 40);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25]);
    await spend(NOW, 14);
    await watch(NOW);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25, 40]);
  });

  it("같은 금액에는 두 번 알리지 않는다(25달러의 2배와 새 기준 50달러)", async () => {
    await spend(NOW, 51);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25, 50]);
    await setLimit("monthlyCost", 50);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25, 50]);
    await spend(NOW, 49);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25, 50, 100]);
  });

  it("앞 버전의 표식(배수와 달)으로 남은 이번 달 알림과 같은 금액은 다시 알리지 않고, 앞 달의 것은 이번 달을 막지 않는다", async () => {
    await oldAlert(`${MONTHLY_KEY}:x1:2026-10`, 25 * MICROS_PER_USD);
    await oldAlert(`${MONTHLY_KEY}:x2:2026-09`, 50 * MICROS_PER_USD);
    await spend(NOW, 51);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25, 50, 50]);
    await setLimit("monthlyCost", 50);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25, 50, 50]);
  });

  it("앞 버전의 2배 알림과 새 기준의 금액이 같으면 다시 알리지 않는다", async () => {
    await oldAlert(`${MONTHLY_KEY}:x1:2026-10`, 25 * MICROS_PER_USD);
    await oldAlert(`${MONTHLY_KEY}:x2:2026-10`, 50 * MICROS_PER_USD);
    await setLimit("monthlyCost", 50);
    await spend(NOW, 51);
    await watch(NOW);
    expect(await thresholdsOf(MONTHLY_KEY)).toEqual([25, 50]);
  });

  it("하루 호출 알림을 받은 날 기준을 올리면 새 기준에서 한 번 더 알리고, 같은 기준에서는 그날 한 번이다", async () => {
    await setLimit("dailyCalls", 2);
    await calls(2);
    await watch(NOW);
    expect(await thresholdsOf(CALLS_KEY)).toEqual([2]);
    await setLimit("dailyCalls", 4);
    await calls(1);
    await watch(NOW);
    expect(await thresholdsOf(CALLS_KEY)).toEqual([2]);
    await calls(1);
    await watch(NOW);
    await watch(NOW);
    expect(await thresholdsOf(CALLS_KEY)).toEqual([2, 4]);
    const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
    await calls(4, tomorrow);
    await watch(tomorrow);
    expect(await thresholdsOf(CALLS_KEY)).toEqual([2, 4, 4]);
  });

  it("앞 버전의 표식으로 남은 오늘의 호출 알림은 같은 기준에서 다시 만들지 않는다", async () => {
    await setLimit("dailyCalls", 2);
    await oldAlert(CALLS_KEY, 2, { profileId });
    await calls(3);
    await watch(NOW);
    expect(await thresholdsOf(CALLS_KEY)).toEqual([2]);
    await setLimit("dailyCalls", 3);
    await watch(NOW);
    expect(await thresholdsOf(CALLS_KEY)).toEqual([2, 3]);
  });

  it("하루 비용 알림은 그대로 그날 한 번이다", async () => {
    await spend(NOW, DAILY);
    await watch(NOW);
    await setLimit("monthlyCost", 40);
    await spend(NOW, DAILY);
    await watch(NOW);
    expect(await thresholdsOf("ai.daily_cost_alert_usd")).toHaveLength(1);
  });
});

describe("비용 알림 만들기", () => {
  it("AC-8e 하루 비용 기준을 두 번 넘긴 날 알림은 하나이고, 다음 학습일에 넘기면 새로 하나다", async () => {
    await spend(NOW, DAILY);
    await watch(NOW);
    await spend(NOW, DAILY);
    await watch(NOW);
    const daily = async () =>
      (await alertKeys()).filter((key) => key === "ai.daily_cost_alert_usd");
    expect(await daily()).toHaveLength(1);
    const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
    await spend(tomorrow, DAILY);
    await watch(tomorrow);
    expect(await daily()).toHaveLength(2);
  });

  it("AC-8e 새로 만들 알림이 없으면 거래를 열지 않고, 하나만 새로 닿으면 하나만 연다(AI 호출마다 도는 길)", async () => {
    const opened = vi.spyOn(db, "transaction");
    const openedBy = async (at: Date) => {
      opened.mockClear();
      await watch(at);
      return opened.mock.calls.length;
    };
    try {
      expect(await openedBy(NOW)).toBe(0);
      await spend(NOW, MONTHLY);
      expect(await openedBy(NOW)).toBe((await alertKeys()).length);
      const made = await alertKeys();
      expect(made).toEqual(["ai.daily_cost_alert_usd", monthKey(MONTHLY)]);
      expect(await openedBy(NOW)).toBe(0);
      // 다음 학습일에는 하루 기준만 새 알림이다(달 알림은 이미 있다)
      const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
      await spend(tomorrow, DAILY);
      expect(await openedBy(tomorrow)).toBe(1);
      expect(await alertKeys()).toHaveLength(made.length + 1);
    } finally {
      opened.mockRestore();
    }
  });

  it("AC-8e 달 비용 알림은 기준의 배수마다 하나씩 생긴다", async () => {
    let spent = 0;
    for (const [i, multiple] of MULTIPLES.entries()) {
      await spend(NOW, MONTHLY * multiple - spent);
      spent = MONTHLY * multiple;
      await watch(NOW);
      await watch(NOW);
      expect(await monthKeys()).toEqual(
        MULTIPLES.slice(0, i + 1)
          .map((m) => monthKey(MONTHLY * m))
          .sort(),
      );
    }
  });

  it("AC-8e 한국 시간 1일 0시 30분의 호출은 새 달 합계에 든다(학습일은 앞 달의 끝날이다)", async () => {
    const at = new Date("2026-11-01T00:30:00+09:00");
    expect(dayOf(at)).toBe("2026-10-31");
    await spend(new Date("2026-10-31T23:30:00+09:00"), MONTHLY / 2);
    await spend(at, MONTHLY / 2);
    await watch(at);
    expect(await monthKeys()).toEqual([]);
    await spend(at, MONTHLY / 2);
    await watch(at);
    expect(await monthKeys()).toEqual([monthKey(MONTHLY, "2026-11")]);
  });

  it("AC-8e 하루 호출 수 알림은 그 아이의 알림이고, 확인 호출은 수와 비용에 들지 않는다", async () => {
    const calls = (n: number, over: Partial<AiCallFacts> = {}) =>
      db.insert(aiCalls).values(
        Array.from({ length: n }, () => ({
          ...callRow(NOW, over),
          familyId: HOME_FAMILY_ID,
        })),
      );
    await calls(CALL_ALERT - 1);
    await spend(NOW, DAILY, { purpose: "probe" });
    await watch(NOW);
    expect(await alertKeys()).toEqual([]);
    await calls(1);
    await watch(NOW);
    expect(await db.select().from(parentAlerts)).toMatchObject([
      {
        kind: "cost",
        profileId,
        thresholdKey: `${CALLS_KEY}:${CALL_ALERT}`,
        value: { threshold: CALL_ALERT, actual: CALL_ALERT },
      },
    ]);
  });

  it("AC-28l 하루와 달 알림은 Claude 와 목소리 비용의 합으로 한 번 생기고, 합성은 호출 수에 들지 않으며, 그 뒤에도 AI 는 쉬지 않는다", async () => {
    // 목소리만으로도 Claude 만으로도 기준에 못 미치고 합이 닿는다
    const overFree = (usd: number) =>
      Math.ceil((usd / VOICE_PRICE) * CHARS_PER_PRICE);
    await spend(NOW, MONTHLY / 2);
    await watch(NOW);
    expect(await monthKeys()).toEqual([]);
    await voice(NOW, VOICE_FREE + overFree(MONTHLY / 2));
    await watch(NOW);
    await watch(NOW);
    expect(await alertKeys()).toEqual([
      "ai.daily_cost_alert_usd",
      monthKey(MONTHLY),
    ]);
    expect(await aiRestingToday({ profileId, at: NOW }, { db })).toBe(false);
  });

  it("AC-O11 그달 Claude 비용이 56달러를 넘어도 '콘솔 한도 근접' 알림은 생기지 않고 비용 알림만 남는다", async () => {
    await spend(NOW, OLD_CONSOLE_NEAR + 1);
    await watch(NOW);
    const alerts = await db.select().from(parentAlerts);
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.every((a) => a.kind === "cost")).toBe(true);
  });
});
