// 'AI 쉬는 중'의 통합 몫(정본 8절 표 · 6.1 확인 호출 · AC-8b · AC-8g · AC-8h · AC-8l · AC-8m · AC-8n · AC-8p, 부모 화면 1차 묶음 가): 호출 흐름이
// ai_status 한 행과 ai_rest 알림을 고치고, 확인 호출(probeAiIfDue)이 푼다. 순수 판정은 tests/unit/ai-down.test.ts 가 본다. 가짜 Anthropic 만
// 부른다. 이어진 실패는 서로 다른 때로 세므로(13절 C18 보완 1) 시험의 시계를 간격 넘게 옮긴다. 콘솔 한도 · 계정 오류 본문은 손으로 만든 고정값이다(실제 표본 대기 — H12).
import { eq, sql } from "drizzle-orm";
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
import { TALK_LEAD_TEXT_L3U1 } from "@/core/ai/calls/talk-lead";
import {
  ACCOUNT_PROBE_MODEL,
  AI_STATUS_CLEAR,
  type AiStatus,
} from "@/core/ai/down";
import { talkMoveOf } from "@/core/conversation/move";
import { sessions, talkTurns } from "@/db/schema/learning";
import { aiCalls, aiStatus, parentAlerts } from "@/db/schema/operations";
import { type AiDeps, checkWriting, writeFeedback } from "@/server/ai";
import { createAnthropicClient } from "@/server/ai/client";
import { probeAiIfDue } from "@/server/ai/probe";
import {
  AI_STATUS_ROW_ID,
  type AiRestAlertValue,
  readAiStatus,
} from "@/server/ai/status";
import { dailyUsage } from "@/server/ai/store";
import { readAiRest, readAiUsagePanel } from "@/server/ai/usage";
import {
  loadTalkLessonView,
  revealTalkLessonHint,
} from "@/server/conversation";
import type { TalkLessonLine } from "@/server/conversation/lesson-turn";
import { runTalkTurnRequest } from "@/server/conversation/turn";
import type { Db } from "@/server/db";
import { readHome } from "@/server/home";
import { aiRestingToday } from "@/server/session/ai-gate";
import {
  consoleLimitBody,
  createFakeAnthropic,
  errorBody,
  type FakeReply,
  type FakeRule,
  messageBody,
} from "../fixtures/ai/fake-anthropic";
import {
  SAMPLE_FORBIDDEN,
  WRITING_CHECK_SAMPLE,
  writingFeedbackSample,
} from "../fixtures/ai/sample-inputs";
import { TEST_SETTINGS } from "../fixtures/settings";
import { chatSayBody } from "./talk-chat-requests";
import {
  capAtCurrentCalls,
  harnessOf,
  MS_PER_MINUTE,
  NEXT_DAY,
  NOW,
  resetHousehold,
  setHouseholdSetting,
  setupTalkDb,
  type TalkDb,
  type TalkHarness,
} from "./talk-fixture";

const DOWN_AFTER = TEST_SETTINGS["ai.down_after_failures"].value;
const GAP_SECONDS = TEST_SETTINGS["ai.down_failure_gap_seconds"].value;
const RETRY = TEST_SETTINGS["ai.down_retry_minutes"].value;
const INTERVAL = TEST_SETTINGS["ai.probe_interval_minutes"].value;
const FEEDBACK_MODEL = TEST_SETTINGS["ai.model.writing_feedback"].value;
/** NOW(2026-10-22 19:00) 의 다음 학습일 시작(한국 시간 새벽 4시). */
const NEXT_LEARNING_DAY = new Date("2026-10-23T04:00:00+09:00");
const TODAY = "2026-10-22";

const minutesAfter = (at: Date, minutes: number) =>
  new Date(at.getTime() + minutes * MS_PER_MINUTE);
const secondsAfter = (at: Date, seconds: number) =>
  new Date(at.getTime() + seconds * 1000);
/** 간격을 막 넘긴 초. */
const APART_SECONDS = GAP_SECONDS + 1;

let talk: TalkDb;
let db: Db;
let profileId: string;

beforeAll(async () => {
  talk = await setupTalkDb();
  db = talk.db;
});
afterAll(async () => {
  await talk?.testDb.drop();
});
beforeEach(async () => {
  profileId = await resetHousehold(db, 1);
  await db.delete(aiStatus);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const OK_PROBE: FakeReply = {
  kind: "message",
  body: messageBody({
    model: ACCOUNT_PROBE_MODEL,
    json: "o",
    stopReason: "max_tokens",
  }),
};
const httpError = (status: number, type: string): FakeReply => ({
  kind: "error",
  status,
  body: errorBody(status, type, "test"),
});
const consoleLimit = (): FakeReply => ({
  kind: "error",
  ...consoleLimitBody("workspace"),
});

function harness(rules: FakeRule[], at: Date = NOW) {
  const fake = createFakeAnthropic(rules);
  const client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: fake.fetch,
  });
  const clock = { now: at };
  const deps: AiDeps = {
    db,
    clock: () => clock.now,
    client: () => client,
    lists: () => ({ forbidden: SAMPLE_FORBIDDEN }),
  };
  return {
    fake,
    clock,
    check: () =>
      checkWriting(
        WRITING_CHECK_SAMPLE,
        { profileId, sessionId: null, level: 4 },
        deps,
      ),
    feedback: () =>
      writeFeedback(
        writingFeedbackSample(6),
        { profileId, sessionId: null, level: 6 },
        deps,
      ),
  };
}
/** 그 시각의 확인 호출 하나. */
async function probeAt(at: Date, reply: FakeReply = OK_PROBE) {
  const fake = createFakeAnthropic([{ reply }]);
  const client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: fake.fetch,
  });
  const outcome = await probeAiIfDue({
    db,
    client: () => client,
    now: () => at,
  });
  return { outcome, requests: fake.requests };
}

async function rest(over: Partial<AiStatus>): Promise<void> {
  await db.insert(aiStatus).values({
    id: AI_STATUS_ROW_ID,
    ...AI_STATUS_CLEAR,
    resting: true,
    reason: "connection",
    startedAt: NOW,
    nextCheckAt: minutesAfter(NOW, RETRY[0] ?? 0),
    checkModel: FEEDBACK_MODEL,
    ...over,
  });
}
const restAlerts = async () =>
  (
    await db.select().from(parentAlerts).where(eq(parentAlerts.kind, "ai_rest"))
  ).map((row) => ({ ...row, value: row.value as AiRestAlertValue }));
const LEAD_MODE_KEY = "talk.lead_mode";
/** 선생님이 막 물은 이야기 방식 회화 수업(1단계 단원 1). */
async function chatSession(h: TalkHarness): Promise<string> {
  const lesson = await db.query.lessons.findFirst({
    where: (l, { and, eq: is }) =>
      and(
        is(l.area, "talk"),
        is(l.level, 1),
        is(l.unit, 1),
        is(l.kind, "assigned"),
        is(l.lessonNo, 1),
      ),
  });
  if (!lesson) throw new Error("회화 수업이 없다");
  const [session] = await db
    .insert(sessions)
    .values({
      profileId,
      area: "talk",
      level: 1,
      unit: 1,
      lessonId: lesson.id,
      kind: "regular",
      status: "in_progress",
      startedAt: NOW,
      seedRevision: lesson.revision,
      seedCorrection: 0,
    })
    .returning({ id: sessions.id });
  if (!session) throw new Error("세션을 넣지 못했다");
  // 첫 진입이 방식(chat)을 세션에 굳힌다
  await loadTalkLessonView(
    { sessionId: session.id },
    { ...h.deps(), leadText: () => TALK_LEAD_TEXT_L3U1 },
  );
  await db
    .update(sessions)
    .set({ talkSegment: "talk" })
    .where(eq(sessions.id, session.id));
  const say = "What do you like?";
  await db.insert(talkTurns).values({
    sessionId: session.id,
    turnNo: 1,
    segment: "talk",
    speaker: "tori",
    text: say,
    toriRewrite: JSON.stringify({
      listen_sentence: "",
      say,
      say_ko: "",
      wrap_up: false,
    }),
    move: talkMoveOf({
      kind: "ai",
      chat: { level: {}, madeUp: [], facts: [], run: 0 },
    }),
    recordedAt: NOW,
  });
  return session.id;
}
const probeRows = () =>
  db.select().from(aiCalls).where(eq(aiCalls.purpose, "probe"));

describe("콘솔 한도", () => {
  it("AC-8b 콘솔 지출 한도 오류를 한 번 받으면 쉬고, 그 뒤 확인 호출 밖의 AI 호출이 0회이며, 부모 알림이 하나 생긴다", async () => {
    const h = harness([{ reply: consoleLimit() }]);
    expect(await h.check()).toMatchObject({
      ok: false,
      reason: "console_limit",
    });
    const status = await readAiStatus(db, NOW);
    expect(status).toMatchObject({
      resting: true,
      reason: "console_limit",
      nextCheckAt: minutesAfter(NOW, INTERVAL),
    });
    expect(status.resumesAt).not.toBeNull();
    for (const call of [h.check, h.feedback])
      expect(await call()).toMatchObject({ ok: false, reason: "safety_cap" });
    expect(h.fake.requests).toHaveLength(1);
    // 상한으로 막은 것이 아니므로 safety_cap 행은 남기지 않는다
    expect((await db.select().from(aiCalls)).map((r) => r.status)).toEqual([
      "limit",
    ]);
    const alerts = await restAlerts();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      profileId: null,
      learningDay: TODAY,
      acknowledgedAt: null,
      value: {
        reason: "console_limit",
        until: status.resumesAt?.toISOString(),
        clearedAt: null,
      },
    });
  });

  it("AC-8b 확인 간격 전에는 확인 호출이 없고, 지난 뒤 첫 확인 호출이 성공하면 풀리며 알림에 풀린 시각이 붙고 점이 내려간다", async () => {
    await harness([{ reply: consoleLimit() }]).check();
    const early = await probeAt(minutesAfter(NOW, INTERVAL - 1));
    expect(early.outcome).toBe("not_due");
    expect(early.requests).toHaveLength(0);
    const at = minutesAfter(NOW, INTERVAL);
    const due = await probeAt(at);
    expect(due.outcome).toBe("ok");
    expect(due.requests).toHaveLength(1);
    expect(await readAiStatus(db, at)).toEqual(AI_STATUS_CLEAR);
    expect(await aiRestingToday({ profileId, at }, { db })).toBe(false);
    const [alert] = await restAlerts();
    expect(alert?.value.clearedAt).toBe(at.toISOString());
    expect(alert?.acknowledgedAt).toEqual(at);
    const again = harness([{ reply: { kind: "network-error" } }], at);
    await again.feedback();
    expect(again.fake.requests).toHaveLength(1);
  });

  it("AC-8b 쉬는 동안 홈의 AI 가 필요한 카드에만 쉬는 표지가 서고, 풀리면 없어진다", async () => {
    const restOf = async () =>
      (await readHome({ db, now: NOW }))?.cards
        .filter((card) => card.aiRest)
        .map((card) => card.area);
    expect(await restOf()).toEqual([]);
    await rest({ reason: "console_limit" });
    // 이 아이의 쓰기 · 말하기는 AI 없는 낮은 단계다
    expect(await restOf()).toEqual(["talk"]);
    await db.delete(aiStatus);
    expect(await restOf()).toEqual([]);
  });

  it("AC-8b 부모 화면 자료에 까닭 · 풀리는 시각 · 다음 확인 시각 · 오늘 호출 수가 있다", async () => {
    await harness([{ reply: consoleLimit() }]).check();
    const data = await readAiUsagePanel({
      db,
      profileId,
      now: NOW,
      today: TODAY,
    });
    expect(data.rest).toMatchObject({
      reason: "console_limit",
      nextCheckAt: minutesAfter(NOW, INTERVAL),
      probeIntervalMinutes: INTERVAL,
    });
    expect(data.child.callsToday).toBe(1);
    expect(data.day.byPurpose.map((p) => p.purpose)).toEqual(["writing_check"]);
  });
});

describe("연결 장애", () => {
  /** 첨삭을 간격 넘게 떨어진 때마다 하나씩, 끝 것이 NOW 가 되게 부른다. */
  const apart = async (
    h: ReturnType<typeof harness>,
    times: number,
    each: (nth: number) => Promise<void> = async () => {},
  ) => {
    for (let i = 1; i <= times; i += 1) {
      h.clock.now = secondsAfter(NOW, (i - times) * APART_SECONDS);
      await h.feedback();
      await each(i);
    }
  };
  const down = (h: ReturnType<typeof harness>) => apart(h, DOWN_AFTER);

  it("AC-8g 연결 오류가 이어져 설정 수에 닿으면 쉬고, 확인 호출이 실패할 때마다 다음 확인이 설정 차례로 미뤄지며, 성공하면 풀린다", async () => {
    const h = harness([{ reply: { kind: "network-error" } }]);
    await apart(h, DOWN_AFTER, async (nth) => {
      expect(await readAiStatus(db, NOW)).toMatchObject({
        resting: nth === DOWN_AFTER,
        consecutiveFailures: nth,
        lastFailureAt: h.clock.now,
      });
    });
    let at = NOW;
    for (const [step, minutes] of RETRY.entries()) {
      const { nextCheckAt } = await readAiStatus(db, at);
      expect(nextCheckAt).toEqual(minutesAfter(at, minutes));
      at = minutesAfter(at, minutes);
      if (step === RETRY.length - 1) break;
      const failed = await probeAt(at, { kind: "network-error" });
      expect(failed.outcome).toBe("failed");
    }
    expect((await probeAt(at)).outcome).toBe("ok");
    expect(await readAiStatus(db, at)).toEqual(AI_STATUS_CLEAR);
    expect(await restAlerts()).toHaveLength(1);
  });

  it("AC-8g 빈 상태에서 실패 셋이 동시에 끝나면 행은 하나이고 셈은 1 이며, 쉬지 않고 알림이 없다(C18 보완 1)", async () => {
    const h = harness([{ reply: { kind: "network-error" } }]);
    await Promise.all(Array.from({ length: DOWN_AFTER }, () => h.feedback()));
    expect(h.fake.requests).toHaveLength(DOWN_AFTER);
    expect(await db.select().from(aiStatus)).toMatchObject([
      { resting: false, consecutiveFailures: 1, lastFailureAt: NOW },
    ]);
    expect(await db.select().from(parentAlerts)).toEqual([]);
  });

  it("AC-8g 첨삭 타임아웃 셋으로 든 상태의 확인 호출은 첨삭 모델 · low · adaptive · 1토큰이고, 행은 profile_id 없이 남아 하루 호출 수에 들지 않는다", async () => {
    const key = "ai.timeout_seconds.feedback";
    await setHouseholdSetting(db, key, 0.05);
    try {
      await down(harness([{ reply: { kind: "hang" } }]));
    } finally {
      await setHouseholdSetting(db, key, TEST_SETTINGS[key].value);
    }
    const before = await dailyUsage(db, { profileId, learningDay: TODAY });
    const { outcome, requests } = await probeAt(
      minutesAfter(NOW, RETRY[0] ?? 0),
    );
    // max_tokens 로 끝난 200 응답도 성공이다
    expect(outcome).toBe("ok");
    expect(requests[0]?.body).toMatchObject({
      model: FEEDBACK_MODEL,
      max_tokens: 1,
      thinking: { type: "adaptive" },
      output_config: { effort: "low" },
    });
    const rows = await probeRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ profileId: null, status: "success" });
    expect(await dailyUsage(db, { profileId, learningDay: TODAY })).toEqual(
      before,
    );
  });

  it("AC-8g 두 요청이 같은 때 와도 확인 호출은 하나다", async () => {
    await rest({});
    const at = minutesAfter(NOW, RETRY[0] ?? 0);
    const both = await Promise.all([
      probeAt(at, { kind: "network-error" }),
      probeAt(at, { kind: "network-error" }),
    ]);
    expect(both.flatMap((one) => one.requests)).toHaveLength(1);
    expect(await probeRows()).toHaveLength(1);
  });

  it("AC-8n 확인 호출이 401 을 받으면 까닭이 계정으로 바뀌고 다음 확인은 확인 간격 뒤 계정용 모델로 나간다", async () => {
    await down(harness([{ reply: { kind: "network-error" } }]));
    const at = minutesAfter(NOW, RETRY[0] ?? 0);
    await probeAt(at, httpError(401, "authentication_error"));
    const next = minutesAfter(at, INTERVAL);
    expect(await readAiStatus(db, at)).toMatchObject({
      resting: true,
      reason: "account",
      resumesAt: null,
      nextCheckAt: next,
      checkModel: ACCOUNT_PROBE_MODEL,
    });
    const alerts = await restAlerts();
    expect(
      alerts.map((a) => [a.value.reason, a.value.clearedAt === null]).sort(),
    ).toEqual([
      ["account", true],
      ["connection", false],
    ]);
    const { outcome, requests } = await probeAt(next);
    expect(outcome).toBe("ok");
    expect(requests[0]?.body).toMatchObject({ model: ACCOUNT_PROBE_MODEL });
    expect(await readAiStatus(db, next)).toEqual(AI_STATUS_CLEAR);
  });

  it("AC-8n 앱의 다시 부름까지 함께 실패해도 이어진 실패 수는 1 늘고, 답을 받으면 0 이 된다", async () => {
    const failing = harness([{ reply: { kind: "network-error" } }]);
    await failing.check();
    expect(failing.fake.requests).toHaveLength(2);
    expect((await readAiStatus(db, NOW)).consecutiveFailures).toBe(1);
    // 거절도 서버가 답한 것이다
    await harness([
      {
        reply: {
          kind: "message",
          body: messageBody({
            model: FEEDBACK_MODEL,
            json: {},
            stopReason: "refusal",
            stopDetails: { category: "cyber" },
          }),
        },
      },
    ]).feedback();
    expect(await readAiStatus(db, NOW)).toEqual(AI_STATUS_CLEAR);
  });

  it("AC-8n 404 는 이어져도 쉬는 상태에 들지 않고 '호출 설정 확인 필요' 알림이 하나다", async () => {
    const h = harness([{ reply: httpError(404, "not_found_error") }]);
    await apart(h, DOWN_AFTER + 1);
    expect((await readAiStatus(db, NOW)).resting).toBe(false);
    const alerts = await db.select().from(parentAlerts);
    expect(alerts.map((a) => a.kind)).toEqual(["call_config_check"]);
  });
});

describe("계정 확인 필요", () => {
  it("AC-8l 401 한 번으로 쉬고 알림이 하나 생기며, 확인 호출은 확인 간격마다 계정용 모델로 나간다. SDK 는 스스로 다시 보내지 않는다", async () => {
    const h = harness([{ reply: httpError(401, "authentication_error") }]);
    await h.check();
    expect(h.fake.requests).toHaveLength(1);
    expect(await readAiStatus(db, NOW)).toMatchObject({
      resting: true,
      reason: "account",
      resumesAt: null,
    });
    expect(await restAlerts()).toHaveLength(1);
    const first = minutesAfter(NOW, INTERVAL);
    const failed = await probeAt(first, httpError(401, "authentication_error"));
    expect(failed.requests).toHaveLength(1);
    expect(failed.requests[0]?.body).toMatchObject({
      model: ACCOUNT_PROBE_MODEL,
    });
    expect((await readAiStatus(db, first)).nextCheckAt).toEqual(
      minutesAfter(first, INTERVAL),
    );
    expect(await restAlerts()).toHaveLength(1);
  });

  it("AC-8l 콘솔 한도가 아닌 429 는 이어진 실패 수에 1 을 더한다", async () => {
    await harness([{ reply: httpError(429, "rate_limit_error") }]).feedback();
    expect(await readAiStatus(db, NOW)).toMatchObject({
      resting: false,
      consecutiveFailures: 1,
    });
  });
});

describe("하루 안전 상한", () => {
  async function capped() {
    await harness([{ reply: { kind: "network-error" } }]).feedback();
    await capAtCurrentCalls(db, profileId);
    expect(await aiRestingToday({ profileId, at: NOW }, { db })).toBe(true);
  }

  it("AC-8p 풀리는 시각과 다음 확인 시각이 같은 다음 학습일 시작이고, 그 뒤 첫 홈 요청에서 AI 호출 없이 풀린다", async () => {
    await capped();
    expect(await readAiRest({ db, now: NOW })).toMatchObject({
      reason: "daily_cap",
      resumesAt: NEXT_LEARNING_DAY,
      nextCheckAt: NEXT_LEARNING_DAY,
    });
    const [alert] = await restAlerts();
    expect(alert?.value).toMatchObject({
      reason: "daily_cap",
      until: NEXT_LEARNING_DAY.toISOString(),
    });
    // 하루 안전 상한은 확인 호출로 풀지 않는다
    const late = await probeAt(new Date(NEXT_LEARNING_DAY.getTime() - 1));
    expect(late.outcome).toBe("not_due");
    const home = await readHome({ db, now: NEXT_DAY });
    expect(home?.cards.some((card) => card.aiRest)).toBe(false);
    expect(await readAiStatus(db, NEXT_DAY)).toEqual(AI_STATUS_CLEAR);
    expect(late.requests).toHaveLength(0);
    expect(await probeRows()).toHaveLength(0);
  });

  it("AC-8h 상한 설정을 올려도 그 학습일 안에는 풀리지 않는다", async () => {
    await capped();
    await db.delete(aiCalls);
    const end = new Date(NEXT_LEARNING_DAY.getTime() - 1);
    expect(await aiRestingToday({ profileId, at: end }, { db })).toBe(true);
  });

  it("AC-8h 6.6 의 '많이' 하루(높은 단계, 월 약 104달러 ÷ 30일)만큼 기록해도 쉬지 않는다", async () => {
    const calls = 200;
    const costUsd = (104 / 30 / calls).toFixed(6);
    await db.insert(aiCalls).values(
      Array.from({ length: calls }, () => ({
        profileId,
        calledAt: NOW,
        learningDay: TODAY,
        purpose: "talk_turn" as const,
        requestedModel: FEEDBACK_MODEL,
        answeredModel: FEEDBACK_MODEL,
        inputTokens: 0,
        outputTokens: 0,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        costUsd,
        status: "success" as const,
      })),
    );
    expect(await aiRestingToday({ profileId, at: NOW }, { db })).toBe(false);
    expect((await readAiStatus(db, NOW)).resting).toBe(false);
  });
});

describe("상태 한 행을 읽지 못함", () => {
  // 새 코드가 마이그레이션 0013 보다 먼저 배포된 때와 같은 꼴: 칸이 없어 읽기가 던진다
  const breakRead = () =>
    db.execute(
      sql`alter table ai_status rename column last_failure_at to last_failure_at_gone`,
    );
  afterEach(async () => {
    await db.execute(
      sql`alter table ai_status rename column last_failure_at_gone to last_failure_at`,
    );
  });

  it("홈이 열리고 관문과 AI 호출이 쉬지 않음으로 이어지며, 로그에는 오류 이름과 코드만 남는다", async () => {
    await rest({ reason: "console_limit" });
    await breakRead();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readAiStatus(db, NOW)).toEqual(AI_STATUS_CLEAR);
    expect(log.mock.calls).toEqual([["AI 쉬는 중 읽기 실패(Error 42703)"]]);
    const home = await readHome({ db, now: NOW });
    expect(home?.cards.length).toBeGreaterThan(0);
    expect(home?.cards.some((card) => card.aiRest)).toBe(false);
    expect(await aiRestingToday({ profileId, at: NOW }, { db })).toBe(false);
    // 관문을 지나 요청이 실제로 나간다(답은 연결 오류로 둔다)
    const h = harness([{ reply: { kind: "network-error" } }]);
    expect(await h.feedback()).toMatchObject({ ok: false });
    expect(h.fake.requests).toHaveLength(1);
  });

  it("하루 안전 상한은 사용량으로 그대로 막는다", async () => {
    await harness([{ reply: { kind: "network-error" } }]).feedback();
    await capAtCurrentCalls(db, profileId);
    await breakRead();
    expect(await aiRestingToday({ profileId, at: NOW }, { db })).toBe(true);
    const h = harness([{ reply: { kind: "network-error" } }]);
    expect(await h.feedback()).toMatchObject({
      ok: false,
      reason: "safety_cap",
    });
    expect(h.fake.requests).toHaveLength(0);
  });
});

describe("회화 중에 쉬게 됨", () => {
  it("AC-8g 회화 한 턴의 힌트 실패 · 다시 받기 실패 · 다음 턴 실패가 간격 안에 이어져도 쉬지 않는다(C18 보완 1)", async () => {
    await setHouseholdSetting(db, LEAD_MODE_KEY, "chat");
    try {
      const h = harnessOf(db);
      h.fake.push({ reply: httpError(529, "overloaded_error") });
      const sessionId = await chatSession(h);
      const hint = (retry?: number) =>
        revealTalkLessonHint(
          { sessionId, tier: 0, ...(retry === undefined ? {} : { retry }) },
          h.deps(),
        );
      const lines: TalkLessonLine[] = [];
      const steps = [
        [0, async () => expect((await hint()).ok).toBe(false)],
        [5, async () => expect((await hint(1)).ok).toBe(false)],
        [
          15,
          () =>
            runTalkTurnRequest(chatSayBody(sessionId, "I like cats."), {
              ...h.deps(),
              write: (line) => lines.push(line),
              chatTopic: () => TALK_LEAD_TEXT_L3U1.chatTopicEn ?? null,
            }),
        ],
      ] as const;
      for (const [seconds, step] of steps) {
        h.clock.now = secondsAfter(NOW, seconds);
        const before = h.fake.requests.length;
        await step();
        expect(h.fake.requests.length).toBeGreaterThan(before);
        expect(await readAiStatus(db, h.clock.now)).toMatchObject({
          resting: false,
          consecutiveFailures: 1,
          lastFailureAt: NOW,
        });
      }
      expect(lines).not.toContainEqual(
        expect.objectContaining({ t: "close", reason: "resting" }),
      );
      expect(await restAlerts()).toEqual([]);
      expect(await aiRestingToday({ profileId, at: h.clock.now }, { db })).toBe(
        false,
      );
    } finally {
      await setHouseholdSetting(
        db,
        LEAD_MODE_KEY,
        TEST_SETTINGS[LEAD_MODE_KEY].value,
      );
    }
  });

  it("AC-8m 참여 완료 뒤 이야기하다 쉬게 되면 다음 턴은 AI 를 부르지 않고 쉬는 중으로 닫는다", async () => {
    const h = harnessOf(db);
    const [lesson] = await db.query.lessons.findMany({
      where: (l, { and, eq: is }) =>
        and(is(l.area, "talk"), is(l.level, 1), is(l.unit, 1)),
      orderBy: (l, { asc }) => asc(l.lessonNo),
      limit: 1,
    });
    if (!lesson) throw new Error("회화 수업이 없다");
    const [session] = await db
      .insert(sessions)
      .values({
        profileId,
        area: "talk",
        level: 1,
        unit: 1,
        lessonId: lesson.id,
        kind: "regular",
        status: "completed",
        talkSegment: "talk",
        startedAt: NOW,
        completedAt: NOW,
        seedRevision: lesson.revision,
        seedCorrection: 0,
      })
      .returning({ id: sessions.id });
    if (!session) throw new Error("세션을 넣지 못했다");
    await db.insert(talkTurns).values({
      sessionId: session.id,
      turnNo: 1,
      segment: "talk",
      speaker: "tori",
      text: "What do you like?",
      recordedAt: NOW,
    });
    await rest({});
    const lines: TalkLessonLine[] = [];
    await runTalkTurnRequest(chatSayBody(session.id, "I like cats."), {
      ...h.deps(),
      write: (line) => lines.push(line),
    });
    expect(lines.at(-1)).toMatchObject({ t: "close", reason: "resting" });
    await h.runTasks();
    expect(h.fake.requests).toHaveLength(0);
  });
});
