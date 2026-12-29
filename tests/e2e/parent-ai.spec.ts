// 'AI 쉬는 중'의 아이 화면 표지와 부모 화면 안내 e2e(정본 4절 'AI 쉬는 중' 행 · AC-8b · AC-8h · AC-8p, 부모 화면 1차 묶음 가). 실제 e2e DB 와 가짜
// Anthropic 서버를 쓴다. 기다리는 시간(확인 간격)은 다음 확인 시각을 지난 때로 물려 대신한다. 쓰기 5단계(모든 수업에 AI 가 필요함)로 본다.
import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import {
  ACCOUNT_PROBE_MODEL,
  AI_STATUS_CLEAR,
  type AiStatus,
} from "../../src/core/ai/down";
import { DOOR_TEXT } from "../../src/core/parent/text/door";
import {
  AI_REST_TEXT,
  instantText,
  restNotice,
  USAGE_AI_TEXT,
} from "../../src/core/parent/text/usage-ai";
import { LEVEL_MAX } from "../../src/core/seed/structure";
import { aiCalls, aiStatus } from "../../src/db/schema/operations";
import { messageBody } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  closeE2eDb,
  countRows,
  e2eDb,
  resetHousehold,
  withHouseholdSetting,
  withLessonLevels,
} from "./db";
import { fakeAiRequests, pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";

const TZ = TEST_SETTINGS["app.timezone"].value;
const INTERVAL = TEST_SETTINGS["ai.probe_interval_minutes"].value;
const MS_PER_MINUTE = 60_000;
const REST_MARK = "선생님이 잠깐 쉬어요";
const REST_LINE = "선생님이 잠깐 쉬어요. 다른 공부를 해 볼까요";

async function clearStatus() {
  await e2eDb().delete(aiStatus);
}
test.beforeEach(async () => {
  await resetHousehold();
  await clearStatus();
  await resetFakeAi();
});
test.afterEach(async () => {
  await clearStatus();
  await resetFakeAi();
});
test.afterAll(closeE2eDb);

/** 쓰기 5단계에서 시작한 집(그 동안만 시드 범위 끝을 마지막 단계로 하고 5단계 수업을 둔다. 수업이 없는 카드에는 표지가 붙지 않는다). */
const atWritingFive = (fn: (pin: string) => Promise<void>) =>
  withHouseholdSetting("seed.complete_through_level", LEVEL_MAX, () =>
    withLessonLevels("writing", [5], async () => {
      const { pin } = await insertHousehold({
        startLevels: { reading: 1, writing: 5 },
      });
      await fn(pin);
    }),
  );

async function rest(over: Partial<AiStatus>) {
  const now = Date.now();
  await e2eDb()
    .insert(aiStatus)
    .values({
      id: 1,
      ...AI_STATUS_CLEAR,
      resting: true,
      reason: "console_limit",
      startedAt: new Date(now),
      nextCheckAt: new Date(now + INTERVAL * MS_PER_MINUTE),
      checkModel: ACCOUNT_PROBE_MODEL,
      ...over,
    });
}
const nextCheckPassed = () =>
  e2eDb()
    .update(aiStatus)
    .set({ nextCheckAt: new Date(Date.now() - MS_PER_MINUTE) })
    .where(eq(aiStatus.id, 1));
const resting = async () =>
  (await e2eDb().select().from(aiStatus))[0]?.resting ?? false;
const probeOk = () =>
  pushFakeAi([
    {
      reply: {
        kind: "message",
        body: messageBody({
          model: ACCOUNT_PROBE_MODEL,
          json: "o",
          stopReason: "max_tokens",
        }),
      },
    },
  ]);

async function openUsage(page: Page, pin: string) {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
  await page.goto("/parent/usage");
  await expect(
    page.getByRole("heading", { name: USAGE_AI_TEXT.title, exact: true }),
  ).toBeVisible();
}

test("AC-8b 쉬는 동안 홈의 쓰기 5단계 카드에 표지가 붙고 누르면 홈에 머문 채 안내가 보이며, 읽기 카드는 그대로 열린다. 다음 확인 시각이 지난 뒤 첫 홈 진입에서 확인 호출이 하나 나가 풀리고, 그 카드를 누르면 수업 목록이 열린다", async ({
  page,
}) => {
  await atWritingFive(async () => {
    await rest({ resumesAt: new Date(Date.now() + 24 * 60 * MS_PER_MINUTE) });
    await page.goto("/");
    const mark = page.locator("[data-ai-rest-mark]");
    await expect(mark).toHaveCount(1);
    await expect(mark).toHaveText(REST_MARK);
    const writing = page.getByRole("button").filter({ has: mark });
    await writing.click();
    await expect(page.locator("[data-ai-rest-line]")).toContainText(REST_LINE);
    await expect(page).toHaveURL(/\/$/);
    expect(await fakeAiRequests()).toHaveLength(0);
    await page.locator('a[href="/reading/lessons"]').click();
    await expect(page).toHaveURL(/\/reading\/lessons$/);

    await probeOk();
    await nextCheckPassed();
    await page.goto("/");
    await expect.poll(resting).toBe(false);
    expect(await fakeAiRequests()).toHaveLength(1);
    // 그 홈 화면은 쉬는 때 그린 것이라 표지가 남아 있어도, 누르면 다시 읽어 목록을 연다
    await page.getByRole("button").filter({ has: mark }).click();
    await expect(page).toHaveURL(/\/writing\/lessons$/);
    await expect(page.locator("[data-ai-rest-mark]")).toHaveCount(0);
  });
});

test("AC-8b 부모 화면 사용량 탭에 까닭 · 풀리는 시각 · 다음 확인 시각과 안내가 있고 버튼이 없으며, 다음 확인 시각이 지난 뒤 부모 화면을 먼저 열어도 확인 호출이 하나 나간다", async ({
  page,
}) => {
  const { pin } = await insertHousehold();
  const resumesAt = new Date(Date.now() + 24 * 60 * MS_PER_MINUTE);
  await rest({ resumesAt });
  await openUsage(page, pin);
  const notice = page.locator('[data-ai-rest-reason="console_limit"]');
  await expect(notice).toContainText(AI_REST_TEXT.title);
  await expect(notice).toContainText(
    restNotice("console_limit", {
      until: instantText(resumesAt, TZ),
      probeIntervalMinutes: INTERVAL,
    }),
  );
  await expect(notice.locator("[data-next-check-at]")).not.toBeEmpty();
  await expect(notice.getByRole("button")).toHaveCount(0);
  expect(await fakeAiRequests()).toHaveLength(0);

  await probeOk();
  await nextCheckPassed();
  await page.goto("/parent/usage");
  await expect.poll(resting).toBe(false);
  expect(await fakeAiRequests()).toHaveLength(1);
  await page.reload();
  await expect(notice).toHaveCount(0);
});

test("AC-8h · AC-8p 까닭마다 안내가 다르고, 연결 장애 · 계정 확인 필요는 풀리는 시각 칸이 비며 모든 까닭에 다음 확인 시각이 있다", async ({
  page,
}) => {
  const { pin } = await insertHousehold();
  const until = new Date(Date.now() + 60 * MS_PER_MINUTE);
  await rest({ reason: "connection", resumesAt: null, nextCheckAt: until });
  await openUsage(page, pin);
  for (const reason of ["connection", "account"] as const) {
    await clearStatus();
    await rest({ reason, resumesAt: null, nextCheckAt: until });
    await page.reload();
    const notice = page.locator(`[data-ai-rest-reason="${reason}"]`);
    await expect(notice).toContainText(
      restNotice(reason, {
        until: instantText(until, TZ),
        probeIntervalMinutes: INTERVAL,
      }),
    );
    await expect(notice.locator("[data-resumes-at]")).toHaveText("");
    await expect(notice.locator("[data-next-check-at]")).toHaveText(
      instantText(until, TZ),
    );
  }
});

test("AC-O11 없앤 하루 상한으로 쉬는 중이라고 적힌 지난 행은 풀리는 시각 전이어도 첫 홈 요청에서 AI 호출 없이 풀린다", async ({
  page,
}) => {
  await atWritingFive(async () => {
    const later = new Date(Date.now() + 60 * MS_PER_MINUTE);
    await rest({ reason: "daily_cap", resumesAt: later, nextCheckAt: later });
    const probes = () => countRows(aiCalls, eq(aiCalls.purpose, "probe"));
    const before = await probes();
    await page.goto("/");
    await expect(page.locator('a[href="/writing/lessons"]')).toHaveCount(1);
    await expect(page.locator("[data-ai-rest-mark]")).toHaveCount(0);
    expect(await resting()).toBe(false);
    expect(await fakeAiRequests()).toHaveLength(0);
    expect(await probes()).toBe(before);
  });
});
