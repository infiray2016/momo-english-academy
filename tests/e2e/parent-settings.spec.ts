// 설정 탭의 '읽기 수업' 칸과 알림 기준(13절 C287 · C333 · C343)을 화면으로 본다: 고르고 저장한 뒤 다시 열어도 그대로인지, 다른 아이의 값은 그대로인지,
// iPad 가로와 휴대폰 너비에서 옆으로 넘치지 않는지. 이름은 지어낸 값이다.
import type { Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import {
  ALERT_LIMIT_FIELD,
  ALERT_LIMIT_NAME,
  alertLimitRange,
  alertLimitText,
  SETTINGS_TEXT,
} from "../../src/core/parent/text/settings";
import { settings } from "../../src/db/schema/operations";
import { TEST_SETTINGS } from "../fixtures/settings";
import { closeE2eDb, e2eDb, resetHousehold, withHouseholdSetting } from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";
import { PHOTOS_DIR, PHOTOS_ENV } from "./photos";
import { insertSibling } from "./siblings";

const FIRST = "첫째";
const SECOND = "둘째";
const MONTHLY_KEY = "ai.monthly_cost_alert_usd";
const IPAD = { width: 1180, height: 820 };
const SIZES = {
  landscape: IPAD,
  portrait: { width: 820, height: 1180 },
  phone: { width: 390, height: 844 },
} as const;

test.use({ viewport: IPAD });
test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

const reading = (page: Page) =>
  page.locator("[data-reading-form][data-hydrated]");
const choice = (page: Page, name: string) =>
  reading(page).getByRole("button", { name, exact: true });
const submit = (page: Page) =>
  choice(page, `${SETTINGS_TEXT.reading} ${SETTINGS_TEXT.change}`);
const isPicked = (page: Page, name: string) =>
  expect(choice(page, name)).toHaveAttribute("aria-pressed", "true");
const limit = (page: Page, kind: "monthlyCost" | "dailyCalls") =>
  page.locator(`[data-alert-limit="${kind}"][data-hydrated]`);

async function openSettings(page: Page, pin: string): Promise<void> {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
  await page
    .getByRole("navigation", { name: TAB_TEXT.nav })
    .getByRole("link", { name: TAB_TEXT.tabs.settings })
    .click();
  await expect(reading(page)).toHaveCount(1);
}

/** 세 크기에서 옆으로 넘치지 않는지 보고, 사진을 남긴다. */
async function look(page: Page, name: string): Promise<void> {
  await page.waitForLoadState("networkidle");
  for (const [size, viewport] of Object.entries(SIZES)) {
    await page.setViewportSize(viewport);
    const spill = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(spill, `${name} ${size}`).toBeLessThanOrEqual(0);
    if (process.env[PHOTOS_ENV])
      await page.screenshot({
        path: `${PHOTOS_DIR}/parent-settings-${name}-${size}.png`,
        fullPage: true,
      });
  }
  await page.setViewportSize(IPAD);
}

for (const size of ["landscape", "phone"] as const)
  test(`읽기 수업의 두 값을 고르고 '변경'을 누르면 다시 열어도 그대로이고, 다른 아이의 값은 바뀌지 않는다(${size})`, async ({
    page,
  }) => {
    await insertHousehold({ displayName: FIRST, avatar: "yellow" });
    const { pin } = await insertSibling({
      displayName: SECOND,
      avatar: "sky",
    });
    await page.setViewportSize(SIZES[size]);
    await openSettings(page, pin);
    await isPicked(page, "3문제");
    await isPicked(page, SETTINGS_TEXT.on);
    await expect(submit(page)).toBeDisabled();

    await choice(page, "7문제").click();
    await choice(page, SETTINGS_TEXT.off).click();
    await submit(page).click();
    await expect(reading(page).getByRole("status")).toHaveText(
      SETTINGS_TEXT.changed,
    );
    await expect(submit(page)).toBeDisabled();

    await page.reload();
    await isPicked(page, "7문제");
    await isPicked(page, SETTINGS_TEXT.off);
    if (size === "landscape") await look(page, "two");

    await page
      .locator("[data-child-row]")
      .getByRole("button", { name: new RegExp(`^${SECOND}`) })
      .click();
    await isPicked(page, "3문제");
    await isPicked(page, SETTINGS_TEXT.on);
  });

test("저장한 뒤 다른 기기에서 바꾼 값이 오면 그 값을 보이고, 새 값이 오기 전에 앞의 값이 비치지 않는다", async ({
  page,
}) => {
  const { profileId, pin } = await insertHousehold({ displayName: FIRST });
  await openSettings(page, pin);
  await choice(page, "7문제").click();
  // 이제부터 '3문제'가 다시 눌린 꼴이 되면 남긴다
  await choice(page, "3문제").evaluate((button) => {
    new MutationObserver(() => {
      if (button.getAttribute("aria-pressed") === "true")
        button.dataset.pressedAgain = "";
    }).observe(button, { attributeFilter: ["aria-pressed"] });
  });
  await submit(page).click();
  await expect(reading(page).getByRole("status")).toHaveText(
    SETTINGS_TEXT.changed,
  );
  await page.waitForLoadState("networkidle");
  await isPicked(page, "7문제");
  await expect(choice(page, "3문제")).not.toHaveAttribute("data-pressed-again");

  // 다른 기기에서 5문제로 바꾼 뒤, 이 화면에서 알림 기준을 저장해 새 값이 온다
  const own = await e2eDb()
    .update(settings)
    .set({ value: 5 })
    .where(
      and(
        eq(settings.key, "lesson.check_items.reading"),
        eq(settings.profileId, profileId),
      ),
    )
    .returning({ id: settings.id });
  expect(own).toHaveLength(1);
  const form = limit(page, "dailyCalls");
  await form.getByRole("button").click();
  await form.getByRole("textbox").fill("90");
  await form.getByRole("textbox").press("Enter");
  await expect(form.getByRole("status")).toHaveText(SETTINGS_TEXT.changed);
  await isPicked(page, "5문제");
  await expect(submit(page)).toBeDisabled();
});

test("비용 알림 기준과 일일 호출 알림을 바꾸면 다시 열어도 그대로이고, 받지 않는 값에는 범위를 알린다", async ({
  page,
}) => {
  const { value: monthly } = TEST_SETTINGS[MONTHLY_KEY];
  await withHouseholdSetting(MONTHLY_KEY, monthly, async () => {
    const { pin } = await insertHousehold({ displayName: FIRST });
    await openSettings(page, pin);
    await look(page, "one");
    const now = (kind: "monthlyCost" | "dailyCalls") =>
      limit(page, kind).locator("[data-alert-limit-now]");
    await expect(now("monthlyCost")).toHaveText(
      alertLimitText("monthlyCost", monthly, false),
    );

    for (const [kind, wrong, right] of [
      ["monthlyCost", "0", 40],
      ["dailyCalls", "1.5", 80],
    ] as const) {
      const form = limit(page, kind);
      await form
        .getByRole("button", {
          name: `${ALERT_LIMIT_NAME[kind]} ${SETTINGS_TEXT.change}`,
        })
        .click();
      const field = form.getByLabel(ALERT_LIMIT_FIELD[kind], { exact: true });
      await expect(field).toBeFocused();
      await field.fill(wrong);
      await field.press("Enter");
      await expect(form.getByRole("status")).toHaveText(alertLimitRange(kind));
      if (kind === "monthlyCost") await look(page, "alert-edit");
      await field.fill(String(right));
      await form
        .getByRole("button", { name: SETTINGS_TEXT.save, exact: true })
        .click();
      await expect(form.getByRole("status")).toHaveText(SETTINGS_TEXT.changed);
      await expect(now(kind)).toHaveText(alertLimitText(kind, right, false));
    }

    await page.reload();
    await expect(now("monthlyCost")).toHaveText("월 40달러");
    await expect(now("dailyCalls")).toHaveText("80회");
  });
});
