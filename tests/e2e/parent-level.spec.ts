// 부모 화면 '진도·단계' 탭 e2e(부모 화면 1차 묶음 라 — AC-12b · AC-12f · AC-21a · AC-21b · AC-21c). 실제 e2e DB 에서 부모가 단계를 바꾸고 아이 홈을 연다.
import type { Page } from "@playwright/test";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import {
  areaChangeName,
  changedText,
  nowPlaceText,
  ownLevelText,
  PROGRESS_TEXT,
} from "../../src/core/parent/text/progress";
import {
  closeE2eDb,
  insertSessions,
  resetHousehold,
  withHouseholdSetting,
  withLessonLevels,
} from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";

const THROUGH = 6;
const START_LEVEL = 3;

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

/** 이 파일이 오가는 읽기 단계에 수업을 두고 시험한다(수업이 없는 단계는 고를 수 없다). */
const withLevels = (fn: () => Promise<void>) => () =>
  withLessonLevels(
    "reading",
    [START_LEVEL - 1, START_LEVEL, START_LEVEL + 1],
    fn,
  );
const area = (page: Page, name: string) =>
  page.locator(`[data-position-area="${name}"]`);
const form = (page: Page) => page.locator("[data-level-change]");
const button = (page: Page, name: string) =>
  form(page).getByRole("button", { name, exact: true });

async function openProgress(page: Page, pin: string) {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
  await page
    .getByRole("navigation", { name: TAB_TEXT.nav })
    .getByRole("link", { name: TAB_TEXT.tabs.progress, exact: true })
    .click();
  await expect(page.locator('[data-parent-tab="progress"]')).toHaveCount(1);
}

/** 진도 칸의 단추로 영역을 고르고 단계를 누른다. 초점이 영역 단추, 바뀌는 것을 읽는 글로 차례로 옮겨 간다. */
async function pickLevel(page: Page, level: number) {
  await expect(page.locator("[data-level-change][data-hydrated]")).toHaveCount(
    1,
  );
  await area(page, "reading")
    .getByRole("button", { name: areaChangeName("reading"), exact: true })
    .click();
  await expect(button(page, "읽기")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "읽기")).toBeFocused();
  await button(page, `${level}단계`).click();
  await expect(
    page.locator(`[data-level-confirm="${level}"]`).getByRole("paragraph"),
  ).toBeFocused();
}

async function changeTo(page: Page, level: number) {
  await pickLevel(page, level);
  await button(page, PROGRESS_TEXT.submit).click();
  await expect(form(page).getByRole("status")).toHaveText(
    changedText("reading", { level, unit: 1 }),
  );
  await expect(area(page, "reading")).toContainText(ownLevelText(level));
  await expect(form(page)).toContainText(nowPlaceText({ level, unit: 1 }));
}

async function toChild(page: Page) {
  await page.getByRole("button", { name: DOOR_TEXT.toChild }).click();
  await expect(page).toHaveURL(/\/$/);
}

test("AC-12b · AC-12f 부모가 단계를 올리고 내리면 진도와 이력이 바뀌고, 아이 홈에 안내가 한 번씩 보인다", async ({
  page,
}) => {
  await withHouseholdSetting(
    "seed.complete_through_level",
    THROUGH,
    withLevels(async () => {
      const { profileId, pin } = await insertHousehold({
        startLevels: { reading: START_LEVEL, writing: 1 },
      });
      await insertSessions([
        {
          profileId,
          area: "reading",
          level: START_LEVEL,
          unit: 1,
          kind: "regular",
          status: "in_progress",
          startedAt: new Date(),
        },
      ]);
      const notice = page.locator("[data-home-notice]");

      await openProgress(page, pin);
      await changeTo(page, START_LEVEL + 1);
      await toChild(page);
      await expect(notice).toHaveText(
        `부모님이 읽기를 ${START_LEVEL + 1}단계로 올려 줬어요`,
      );
      await page.reload();
      await expect(page.locator("[data-parent-menu]")).toBeVisible();
      await expect(notice).toHaveCount(0);

      await openProgress(page, pin);
      await changeTo(page, START_LEVEL - 1);
      await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(4);
      await toChild(page);
      await expect(notice).toHaveText(
        `읽기는 ${START_LEVEL - 1}단계를 조금 더 연습해요`,
      );
      await page.reload();
      await expect(page.locator("[data-parent-menu]")).toBeVisible();
      await expect(notice).toHaveCount(0);
    }),
  );
});

test("AC-12f 단계를 고른 뒤 취소를 누르면 초점이 영역 단추로 돌아가고 아무것도 바뀌지 않는다", async ({
  page,
}) => {
  await withHouseholdSetting(
    "seed.complete_through_level",
    THROUGH,
    withLevels(async () => {
      const { pin } = await insertHousehold({
        startLevels: { reading: START_LEVEL },
      });
      await openProgress(page, pin);
      const rows = page.getByRole("table").locator("tbody tr");
      await expect(rows.first()).toBeVisible();
      const before = await rows.count();
      await pickLevel(page, START_LEVEL + 1);
      await button(page, PROGRESS_TEXT.cancel).click();
      await expect(page.locator("[data-level-confirm]")).toHaveCount(0);
      await expect(button(page, "읽기")).toBeFocused();
      // 서버에서 다시 읽어도 그대로다
      await page.reload();
      await expect(area(page, "reading")).toContainText(
        ownLevelText(START_LEVEL),
      );
      await expect(form(page)).toContainText(
        nowPlaceText({ level: START_LEVEL, unit: 1 }),
      );
      await expect(rows).toHaveCount(before);
      await toChild(page);
      await expect(page.locator("[data-parent-menu]")).toBeVisible();
      await expect(page.locator("[data-home-notice]")).toHaveCount(0);
    }),
  );
});

test("AC-21a · AC-21b · AC-21c 단계는 앱 자체 단계로 적고 참고 범위 · 학년 · 추천 · 관리용 기준이 없으며, 배치 평가 전 영역에는 단추가 없다", async ({
  page,
}) => {
  const { pin } = await insertHousehold({ startLevels: { reading: 1 } });
  await openProgress(page, pin);
  await expect(area(page, "reading")).toContainText(ownLevelText(1));
  await expect(area(page, "writing")).toContainText(PROGRESS_TEXT.notPlaced);
  await expect(area(page, "writing").getByRole("button")).toHaveCount(0);
  await expect(page.locator("[data-gate-off]")).toHaveText(
    PROGRESS_TEXT.gateOff,
  );
  const body = page.locator('[data-parent-tab="progress"]');
  await expect(body).not.toContainText(
    /CEFR|참고 범위|학년|초등|초4|초5|추천|교과서/,
  );
});
