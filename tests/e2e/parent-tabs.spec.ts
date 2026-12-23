// 부모 화면 '학습 현황' 탭 e2e(부모 화면 1차 묶음 나 — AC-12f · AC-12g · AC-12h). 실제 e2e DB 에 오늘 기록을 넣고 PIN 으로 들어가 본다.
import type { Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { learningDayOf } from "../../src/core/learning-day";
import { DOOR_TEXT } from "../../src/core/parent/text/door";
import { HOME_TEXT, topicTitle } from "../../src/core/parent/text/home";
import { lessons } from "../../src/db/schema/content";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  closeE2eDb,
  e2eDb,
  insertSessions,
  resetHousehold,
  withHouseholdSetting,
} from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";

const MS_PER_MINUTE = 60_000;
const PHRASES = 2;

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

async function openHome(page: Page, pin: string) {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
}
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

test("AC-12f 기록이 없는 집의 학습 현황은 기록 없음과 시작 전을 보이고 대화 거리 칸이 없다", async ({
  page,
}) => {
  const { pin } = await insertHousehold({ startLevels: { reading: 1 } });
  await openHome(page, pin);
  await expect(page.getByText(HOME_TEXT.noRecord, { exact: true })).toHaveCount(
    2,
  );
  await expect(page.locator('[data-progress-area="reading"]')).toContainText(
    "1단계",
  );
  await expect(page.locator('[data-progress-area="writing"]')).toContainText(
    HOME_TEXT.notStarted,
  );
  await expect(heading(page, topicTitle("today"))).toHaveCount(0);
});

test("AC-12g 오늘 회화를 끝낸 집은 영역 줄 · 말한 문장(AC-12h) · 대화 거리를 보이고, 줄을 펼치면 종류와 상태가 있다", async ({
  page,
}) => {
  await withHouseholdSetting("parent.today_phrases", PHRASES, async () => {
    const { profileId, pin } = await insertHousehold({
      startLevels: { reading: 1 },
    });
    const [lesson] = await e2eDb()
      .select({ id: lessons.id, title: lessons.listTitle })
      .from(lessons)
      .where(
        and(
          eq(lessons.area, "talk"),
          eq(lessons.level, 1),
          eq(lessons.unit, 1),
          eq(lessons.kind, "assigned"),
        ),
      )
      .orderBy(lessons.lessonNo)
      .limit(1);
    if (!lesson) throw new Error("회화 수업이 없다");
    const now = new Date();
    await insertSessions([
      {
        profileId,
        area: "talk",
        level: 1,
        unit: 1,
        lessonId: lesson.id,
        kind: "regular",
        status: "completed",
        englishSentences: 19,
        startedAt: new Date(now.getTime() - 3 * MS_PER_MINUTE),
        completedAt: now,
        learningDay: learningDayOf(
          now,
          TEST_SETTINGS["app.timezone"].value,
          TEST_SETTINGS["app.day_start_hour"].value,
        ),
      },
    ]);
    await openHome(page, pin);
    await expect(page.locator("[data-spoken]").first()).toHaveText("19개");
    const row = page.locator('[data-today-area="talk"]');
    await expect(row.locator("summary")).toContainText(lesson.title ?? "");
    await row.locator("summary").click();
    await expect(row.getByRole("cell", { name: "새 수업" })).toBeVisible();
    await expect(row.getByRole("cell", { name: "완료" })).toBeVisible();
    await expect(page.locator('[data-today-area="reading"]')).toContainText(
      HOME_TEXT.notDone,
    );
    await expect(heading(page, topicTitle("today"))).toBeVisible();
    await expect(page.locator("[data-topic-phrase]")).toHaveCount(PHRASES);
    await expect(page.getByText(HOME_TEXT.ask, { exact: true })).toHaveCount(1);
  });
});
