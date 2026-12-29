// 부모 화면 '사용량' · '기록' 탭 e2e(부모 화면 1차 묶음 바 — AC-P2 · AC-P4 · AC-P11 의 저장 공간 몫). 실제 e2e DB 에 오늘 기록을 넣고 PIN 으로 들어가 본다.
import type { Page } from "@playwright/test";
import { learningDayOf } from "../../src/core/learning-day";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import { USAGE_LEARNING_TEXT as TEXT } from "../../src/core/parent/text/usage-learning";
import { attempts, sessions } from "../../src/db/schema/learning";
import { TEST_SETTINGS } from "../fixtures/settings";
import { closeE2eDb, e2eDb, resetHousehold } from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";

const MS_PER_MINUTE = 60_000;
const DRAFT = "I have a red bag. It is new.";
const FEEDBACK = {
  praise: "가방의 색을 잘 썼어요.",
  corrections: [
    {
      original: "It is new.",
      corrected: "It is a new bag.",
      reason: "무엇이 새것인지 함께 써요.",
    },
  ],
  modelAnswer: "I have a red bag. It is a new bag.",
  rubric: { task: 3, grammar: 3, vocabulary: 3 },
};

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

async function openTab(page: Page, pin: string, tab: "usage" | "records") {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
  await goTab(page, tab);
}
async function goTab(page: Page, tab: "usage" | "records") {
  await page
    .getByRole("navigation", { name: TAB_TEXT.nav })
    .getByRole("link", { name: new RegExp(`^${TAB_TEXT.tabs[tab]}`) })
    .click();
  await expect(page.locator(`[data-parent-tab="${tab}"]`)).toHaveCount(1);
}
const tableOf = (page: Page, name: string) => page.getByRole("table", { name });

/** 3분 전에 시작해 지금 끝낸 쓰기 첫 글과 그 첨삭. 아직 고쳐 쓰지 않았다. */
async function insertWriting(profileId: string): Promise<string> {
  const now = new Date();
  const startedAt = new Date(now.getTime() - 3 * MS_PER_MINUTE);
  const [session] = await e2eDb()
    .insert(sessions)
    .values({
      profileId,
      area: "writing",
      level: 1,
      unit: 1,
      kind: "regular",
      writingPart: "draft",
      status: "completed",
      startedAt,
      completedAt: now,
      learningDay: learningDayOf(
        now,
        TEST_SETTINGS["app.timezone"].value,
        TEST_SETTINGS["app.day_start_hour"].value,
      ),
    })
    .returning({ id: sessions.id });
  if (!session) throw new Error("세션을 넣지 못했다");
  const [attempt] = await e2eDb()
    .insert(attempts)
    .values({
      sessionId: session.id,
      clientAttemptId: `parent-records-${session.id}`,
      activityNo: 1,
      input: { v: 2, kind: "draft", step: "final", text: DRAFT },
      attemptedAt: startedAt,
      aiFeedback: { state: "ready", value: FEEDBACK },
      status: "done",
    })
    .returning({ id: attempts.id });
  if (!attempt) throw new Error("시도를 넣지 못했다");
  return attempt.id;
}

test("AC-P2 · AC-P11 사용량 탭에 이번 주 학습 시간과 저장 공간이 있고, 지난주로 바꿔 볼 수 있다", async ({
  page,
}) => {
  const { profileId, pin } = await insertHousehold({
    startLevels: { writing: 1 },
  });
  await insertWriting(profileId);
  await openTab(page, pin, "usage");
  const thisWeek = page.locator('[data-week="this"]');
  const lastWeek = page.locator('[data-week="last"]');
  await expect(thisWeek.locator("[data-week-minutes]")).toHaveText("3분");
  await expect(tableOf(page, TEXT.byArea)).toBeVisible();
  await expect(thisWeek).toContainText(TEXT.basis);
  await expect(lastWeek).toBeHidden();
  await expect(page.locator("[data-storage-used]")).toHaveText(/MB/);

  await page.getByRole("radio", { name: TEXT.lastWeek, exact: true }).check();
  await expect(thisWeek).toBeHidden();
  await expect(lastWeek).toBeVisible();
  await expect(lastWeek).toContainText(TEXT.noRecord);
});

test("기록 탭에서 글을 열어 전체와 첨삭을 보고 돌아오며, 이 아이의 기록이 아닌 id 는 열리지 않는다", async ({
  page,
}) => {
  const { profileId, pin } = await insertHousehold({
    startLevels: { writing: 1 },
  });
  await insertWriting(profileId);
  await openTab(page, pin, "records");
  const table = tableOf(page, TEXT.records);
  await expect(table).toContainText("I have a red bag.");
  await expect(table).not.toContainText("It is new.");
  await table.getByRole("link").click();
  await expect(page).toHaveURL(/\/parent\/records\/item\//);
  await expect(page.getByRole("table").first()).toContainText(DRAFT);
  const feedback = page.locator("[data-record-feedback]");
  await expect(feedback).toContainText(FEEDBACK.praise);
  await expect(tableOf(page, TEXT.fixes)).toContainText("It is a new bag.");
  await expect(tableOf(page, TEXT.fixes)).toContainText(
    "무엇이 새것인지 함께 써요.",
  );
  // 모범 답안은 고쳐 쓴 뒤에만 보인다
  await expect(page.getByText(FEEDBACK.modelAnswer)).toHaveCount(0);
  await page.getByRole("link", { name: TEXT.back, exact: true }).click();
  await expect(page.locator('[data-parent-tab="records"]')).toHaveCount(1);

  // 다른 아이의 id 를 거부하는 것은 통합 시험이 본다. 여기서는 없는 id 로 같은 갈래를 본다
  await page.goto("/parent/records/item/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText(DRAFT)).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("AC-P4 기록이 없는 집의 사용량 · 기록 탭은 기록 없음을 보이고 조각이 실패하지 않는다", async ({
  page,
}) => {
  const { pin } = await insertHousehold({ startLevels: {} });
  await openTab(page, pin, "usage");
  await expect(page.locator('[data-week="this"]')).toContainText(TEXT.noRecord);
  await expect(page.locator("[data-bar]")).toHaveCount(0);
  await expect(page.locator("[data-panel-trouble]")).toHaveCount(0);
  await goTab(page, "records");
  const records = page.locator("section").filter({
    has: page.getByRole("heading", { name: TEXT.records, exact: true }),
  });
  await expect(records).toContainText(TEXT.noRecord);
  await expect(page.locator("[data-panel-trouble]")).toHaveCount(0);
});
