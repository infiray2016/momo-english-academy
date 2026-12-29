// 수업이 없는 단계와 단원의 화면 e2e(운영 열기 spec 설계 3 — AC-O3 · AC-O4). 시험용 시드는 1단계뿐이라, 회화 3단계에만 수업을 두고 그 사이의
// 2단계를 닫힌 단계로 본다.
import type { Page } from "@playwright/test";
import { learningDayOf } from "../../src/core/learning-day";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import {
  areaChangeName,
  levelPreparingName,
  PROGRESS_TEXT,
} from "../../src/core/parent/text/progress";
import { lessons } from "../../src/db/schema/content";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  closeE2eDb,
  e2eDb,
  insertSessions,
  levelsWithLessons,
  resetHousehold,
  withHouseholdSetting,
  withLessonLevels,
  withoutLessonLevel,
} from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";
import { photo } from "./photos";
import { dropTutorLessons } from "./tutor-kit";

const OPEN = 3;
const CLOSED = 2;
const EMPTY_LIST = "이 단계 수업을 준비하고 있어요";
const EMPTY_NEXT = "다음 단원을 준비하고 있어요";

test.beforeEach(resetHousehold);
test.afterEach(async () => {
  await dropTutorLessons();
});
test.afterAll(closeE2eDb);

const withTalkOpen = (fn: () => Promise<void>) =>
  withHouseholdSetting("seed.complete_through_level", OPEN, () =>
    withLessonLevels("talk", [OPEN], async () => {
      // 앞 파일이 넣고 간 수업이 있으면 이 시험의 전제가 깨진다
      expect(await levelsWithLessons("talk")).not.toContain(CLOSED);
      await fn();
    }),
  );

async function openList(page: Page, area: string) {
  await page.goto(`/${area}/lessons`);
  await expect(page.locator("[data-lesson-board][data-hydrated]")).toHaveCount(
    1,
  );
}

test("AC-O4 수업이 없는 단계의 목록은 빈 채로 두지 않고 준비 중이라고 알리며, 다음 단원이 비면 '더 하면 열려요'가 아니라 준비 중이다", async ({
  page,
}) => {
  await withTalkOpen(async () => {
    await insertHousehold({ startLevels: { talk: CLOSED, reading: 1 } });
    await openList(page, "talk");
    await expect(page.locator('[data-notice="empty"]')).toHaveText(EMPTY_LIST);
    await expect(page.locator("[data-lesson]")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("더 하면 열려요");
    await photo(page, "open-levels-empty-list");

    // 수업이 있는 1단계에는 새 안내가 없다
    await openList(page, "reading");
    await expect(page.locator('[data-notice="empty"]')).toHaveCount(0);
    await expect(page.locator("body")).toContainText("더 하면 열려요");
    await expect(page.locator("body")).not.toContainText(EMPTY_NEXT);

    await resetHousehold();
    await insertHousehold({ startLevels: { talk: OPEN } });
    await openList(page, "talk");
    await expect(page.locator("[data-lesson]").first()).toBeVisible();
    await expect(page.locator('[data-notice="empty"]')).toHaveCount(0);
    await expect(page.locator("body")).toContainText(EMPTY_NEXT);
    await photo(page, "open-levels-empty-next");
  });
});

test("AC-O3 부모 화면의 단계 바꾸기에서 수업이 없는 단계는 '수업 준비 중'으로 흐리게 보이고 눌리지 않으며, AI 읽기 수업만 있는 단계에는 정규 수업과 학습일 줄이 없다", async ({
  page,
}) => {
  const withTutorOn = (fn: () => Promise<void>) =>
    withHouseholdSetting("lesson.tutor_mode", "on", () => withTalkOpen(fn));
  await withTutorOn(async () => {
    expect(await levelsWithLessons("reading")).not.toContain(CLOSED);
    await e2eDb().insert(lessons).values({
      area: "reading",
      level: CLOSED,
      unit: 1,
      kind: "tutor",
      lessonNo: 1,
      listTitle: "이야기",
      content: {},
      newWords: [],
      unitWords: [],
      generation: {},
      revision: 1,
      correction: 0,
    });
    const { pin } = await insertHousehold({
      startLevels: { talk: 1, reading: CLOSED, writing: 1 },
    });
    await page.goto("/parent");
    await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
    await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
    await page
      .getByRole("button", { name: DOOR_TEXT.open, exact: true })
      .click();
    await page
      .getByRole("navigation", { name: TAB_TEXT.nav })
      .getByRole("link", { name: TAB_TEXT.tabs.progress, exact: true })
      .click();
    const conditions = (area: string) =>
      page.locator(`[data-position-area="${area}"] [data-condition]`);
    await expect(conditions("writing")).toHaveCount(2);
    await expect(page.locator('[data-position-area="reading"]')).toBeVisible();
    await expect(conditions("reading")).toHaveCount(0);
    const form = page.locator("[data-level-change][data-hydrated]");
    await expect(form).toHaveCount(1);
    await page
      .locator('[data-position-area="talk"]')
      .getByRole("button", { name: areaChangeName("talk"), exact: true })
      .click();
    const closed = form.getByRole("button", {
      name: levelPreparingName(CLOSED),
      exact: true,
    });
    await expect(closed).toBeDisabled();
    await expect(closed).toContainText(PROGRESS_TEXT.preparing);
    await photo(page, "open-levels-parent");
    await form
      .getByRole("button", { name: `${OPEN}단계`, exact: true })
      .click();
    await expect(page.locator(`[data-level-confirm="${OPEN}"]`)).toBeVisible();
  });
});

test("AC-O4 회화가 빈 1단계인 아이의 홈: 회화 카드는 준비 중이라고 알리고, 나머지 셋을 마쳐도 '여기부터 해요'가 가지 않으며, 누르면 목록이 열린다", async ({
  page,
}) => {
  await withoutLessonLevel("talk", 1, async () => {
    const { profileId } = await insertHousehold({
      startLevels: { reading: 1, writing: 1, speaking: 1 },
    });
    const card = (area: string) => page.locator(`[data-home-card="${area}"]`);
    const openHome = async () => {
      await page.goto("/");
      await expect(
        page.locator("[data-home-cards][data-hydrated]"),
      ).toHaveCount(1);
    };
    await openHome();
    await expect(card("talk")).toContainText("1단계");
    await expect(card("talk")).toContainText(EMPTY_LIST);
    await expect(card("talk")).not.toContainText(
      /첫 수업을 해 봐요|이야기 고르기/,
    );
    for (const area of ["reading", "writing", "speaking"]) {
      await expect(card(area)).toContainText("첫 수업을 해 봐요");
      await expect(card(area)).toContainText("시작!");
    }
    await expect(page.locator("[data-start-here]")).toHaveCount(1);
    await photo(page, "open-levels-home");

    // 나머지 셋을 오늘 마친 뒤
    const now = new Date();
    const learningDay = learningDayOf(
      now,
      TEST_SETTINGS["app.timezone"].value,
      TEST_SETTINGS["app.day_start_hour"].value,
    );
    await insertSessions(
      (["reading", "writing", "speaking"] as const).map((area) => ({
        profileId,
        area,
        level: 1,
        unit: 1,
        kind: "regular" as const,
        status: "completed" as const,
        startedAt: now,
        completedAt: now,
        learningDay,
      })),
    );
    await openHome();
    await expect(page.locator('[data-today="done"]')).toHaveCount(3);
    await expect(page.locator("[data-start-here]")).toHaveCount(0);
    await photo(page, "open-levels-home-done");
    await card("talk").click();
    await expect(page).toHaveURL(/\/talk\/lessons$/);
    await expect(page.locator('[data-notice="empty"]')).toHaveText(EMPTY_LIST);
  });
});
