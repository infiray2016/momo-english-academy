// 부모 화면의 아이 단추 줄과 '아이 정보' 칸(여러 자녀 spec 설계 6 · 8 · 그림 3 · 4, 13절 C356 — AC-K8 · AC-K9). 고르지 않은 기기에서 들어오기,
// 볼 아이 바꾸기, 다른 창에서 아이를 바꾼 뒤 남은 창에서 누르기, 이름과 아바타 고치기를 화면으로 본다. 이름은 지어낸 값이다.
import type { Page } from "@playwright/test";
import { and, eq, isNull } from "drizzle-orm";
import { ADD_CHILD_TEXT } from "../../src/app/(setup)/parent/children/new/text";
import { HOME_FAMILY_ID } from "../../src/core/family/home";
import { ALERT_TEXT } from "../../src/core/parent/text/alerts";
import { CHILD_TEXT } from "../../src/core/parent/text/child";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import { PROGRESS_TEXT } from "../../src/core/parent/text/progress";
import { AVATARS } from "../../src/core/profile/start";
import { profiles, profileTracks } from "../../src/db/schema/learning";
import { parentAlerts } from "../../src/db/schema/operations";
import {
  closeE2eDb,
  countRows,
  e2eDb,
  resetHousehold,
  withHouseholdSetting,
  withLessonLevels,
} from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";
import { PHOTOS_DIR, PHOTOS_ENV } from "./photos";
import { insertSibling } from "./siblings";

const FIRST = "첫째";
const SECOND = "둘째";
/** 부모 화면의 두 크기: iPad 가로와 휴대폰(그림의 390). */
const SIZES = {
  ipad: { width: 1180, height: 820 },
  phone: { width: 390, height: 844 },
} as const;
const THROUGH = 6;
type Tab = keyof typeof TAB_TEXT.tabs;

test.use({ viewport: SIZES.ipad });
test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

const oneChild = () =>
  insertHousehold({
    displayName: FIRST,
    englishName: "Hana",
    avatar: "yellow",
    startLevels: { reading: 1 },
  });
async function twoChildren() {
  const { profileId: first } = await oneChild();
  const { profileId: second, pin } = await insertSibling({
    displayName: SECOND,
    englishName: "Duri",
    avatar: "sky",
    startLevels: { reading: 1 },
  });
  return { first, second, pin };
}

const row = (page: Page) => page.locator("[data-child-row]");
const kid = (page: Page, name: string) =>
  row(page).getByRole("button", { name: new RegExp(`^${name}`) });
const seen = (page: Page, name: string) =>
  expect(kid(page, name)).toHaveAttribute("aria-pressed", "true");
const info = (page: Page, childId: string) =>
  page.locator(`[data-child-info="${childId}"][data-hydrated]`);

async function openDoor(page: Page, pin: string): Promise<void> {
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
}
async function openTab(page: Page, tab: Tab): Promise<void> {
  await page
    .getByRole("navigation", { name: TAB_TEXT.nav })
    .getByRole("link", { name: new RegExp(`^${TAB_TEXT.tabs[tab]}`) })
    .click();
  await expect(page.locator(`[data-parent-tab="${tab}"]`)).toHaveCount(1);
}
/** 두 크기에서 가로로 넘치지 않는지 보고, 사진을 남긴다. */
async function look(page: Page, name: string): Promise<void> {
  // 칸은 따로따로 도착한다. 모두 그려진 뒤에 본다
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
        path: `${PHOTOS_DIR}/parent-children-${name}-${size}.png`,
        fullPage: true,
      });
  }
  await page.setViewportSize(SIZES.ipad);
}

test("AC-K8 아이를 고르지 않은 기기에서 '누가 공부해요?'의 '부모'로 들어오면 첫 아이가 보이고, 볼 아이를 바꿔도 아이 화면은 그대로다", async ({
  page,
}) => {
  const { second, pin } = await twoChildren();
  await e2eDb()
    .insert(parentAlerts)
    .values({
      familyId: HOME_FAMILY_ID,
      profileId: second,
      kind: "mic_unavailable",
      value: { code: "not-allowed", browser: "iPad Safari 26.1" },
      learningDay: "2026-12-22",
      createdAt: new Date("2026-12-22T09:00:00+09:00"),
    });
  await page.goto("/");
  await expect(page).toHaveURL(/\/who$/);
  await page.locator("[data-parent-menu]").click();
  await openDoor(page, pin);
  await seen(page, FIRST);
  // 집을 넣는 도우미가 아이마다 '준비된 범위의 끝' 알림을 하나씩 둔다. 둘째에게는 마이크 알림이 하나 더 있다
  await expect(kid(page, FIRST).locator("[data-child-alerts]")).toHaveAttribute(
    "data-child-alerts",
    "1",
  );
  await expect(
    kid(page, SECOND).locator("[data-child-alerts]"),
  ).toHaveAttribute("data-child-alerts", "2");
  await look(page, "row");

  await kid(page, SECOND).click();
  await seen(page, SECOND);
  await expect(kid(page, FIRST)).toHaveAttribute("aria-pressed", "false");
  for (const tab of ["progress", "records", "settings", "usage"] as const) {
    await openTab(page, tab);
    await seen(page, SECOND);
  }
  await page.getByRole("button", { name: DOOR_TEXT.toChild }).click();
  // 이 기기에서는 아직 아무도 고르지 않았다
  await expect(page).toHaveURL(/\/who$/);
});

test("AC-K8 다른 창에서 아이를 바꾸면, 남은 창에서 누른 단계 바꾸기와 알림 확인은 아무것도 바꾸지 않고 안내가 나온다", async ({
  page,
  context,
}) => {
  await withHouseholdSetting("seed.complete_through_level", THROUGH, () =>
    withLessonLevels("reading", [2], async () => {
      const { first, second, pin } = await twoChildren();
      await e2eDb()
        .insert(parentAlerts)
        .values({
          familyId: HOME_FAMILY_ID,
          profileId: first,
          kind: "mic_unavailable",
          value: { code: "not-allowed", browser: "iPad Safari 26.1" },
          learningDay: "2026-12-22",
          createdAt: new Date("2026-12-22T09:00:00+09:00"),
        });
      const levels = () =>
        e2eDb()
          .select({
            child: profileTracks.profileId,
            area: profileTracks.area,
            level: profileTracks.level,
          })
          .from(profileTracks)
          .orderBy(profileTracks.id);
      const before = await levels();

      await page.goto("/parent");
      await openDoor(page, pin);
      await openTab(page, "progress");
      const form = page.locator("[data-level-change][data-hydrated]");
      await page
        .locator('[data-position-area="reading"]')
        .getByRole("button")
        .click();
      await form.getByRole("button", { name: "2단계", exact: true }).click();

      const records = await context.newPage();
      await records.goto("/parent/records");
      await seen(records, FIRST);
      const other = await context.newPage();
      await other.goto("/parent");
      await kid(other, SECOND).click();
      await seen(other, SECOND);

      await form
        .getByRole("button", { name: PROGRESS_TEXT.submit, exact: true })
        .click();
      await expect(form.getByRole("status")).toHaveText(CHILD_TEXT.otherChild);
      await look(page, "other-window");
      expect(await levels()).toEqual(before);

      const alerts = records.locator('[data-parent-tab="records"]');
      await alerts
        .getByRole("button", { name: new RegExp(`${ALERT_TEXT.acknowledge}$`) })
        .click();
      await expect(alerts).toContainText(CHILD_TEXT.otherChild);
      expect(
        await countRows(
          parentAlerts,
          and(
            eq(parentAlerts.profileId, first),
            isNull(parentAlerts.acknowledgedAt),
          ),
        ),
      ).toBe(1);

      // 안내대로 새로 열면 둘째의 화면이고, 거기서 바꾸면 둘째의 단계가 바뀐다
      await page.reload();
      await seen(page, SECOND);
      await page
        .locator('[data-position-area="reading"]')
        .getByRole("button")
        .click();
      await form.getByRole("button", { name: "2단계", exact: true }).click();
      await form
        .getByRole("button", { name: PROGRESS_TEXT.submit, exact: true })
        .click();
      const changed = before.map((track) =>
        track.child === second && track.area === "reading"
          ? { ...track, level: 2 }
          : track,
      );
      await expect.poll(levels).toEqual(changed);
    }),
  );
});

test("AC-K9 '아이 정보'에서 이름과 아바타를 고치면 단추 줄과 아이 화면에 바로 보이고, 형제의 아바타는 고를 수 없다", async ({
  page,
}) => {
  const { first, second, pin } = await twoChildren();
  await page.goto("/parent");
  await openDoor(page, pin);
  await openTab(page, "settings");
  const card = info(page, second);
  await expect(card).toContainText("Duri");
  await look(page, "info-two");
  await card.getByRole("button", { name: `${SECOND} 고치기` }).click();
  await expect(card.getByRole("textbox").first()).toBeFocused();
  await expect(
    card.getByRole("button", { name: new RegExp(`· ${FIRST}$`) }),
  ).toBeDisabled();
  await look(page, "info-edit");

  // 첫째와 같은 이름은 까닭이 나오고 저장되지 않는다
  await card.getByRole("textbox").first().fill(FIRST);
  await card
    .getByRole("button", { name: CHILD_TEXT.save, exact: true })
    .click();
  await expect(card.locator('[aria-invalid="true"]')).toHaveCount(1);
  await look(page, "info-same-name");

  // 다른 창에서 형제가 가져간 색을 고르면 까닭이 나온다
  await card.getByRole("textbox").first().fill(SECOND);
  const taken = card.locator("fieldset button:enabled").last();
  await taken.click();
  await e2eDb()
    .update(profiles)
    .set({ avatar: AVATARS.at(-1)?.id })
    .where(eq(profiles.id, first));
  await card
    .getByRole("button", { name: CHILD_TEXT.save, exact: true })
    .click();
  await expect(card.locator("fieldset").getByRole("status")).toHaveText(
    ADD_CHILD_TEXT.avatarTaken,
  );
  await e2eDb()
    .update(profiles)
    .set({ avatar: "yellow" })
    .where(eq(profiles.id, first));

  await card.getByRole("textbox").first().fill("새별");
  await card.getByRole("textbox").nth(1).fill("Saebyeol");
  await card.locator("fieldset button:enabled").last().click();
  await card
    .getByRole("button", { name: CHILD_TEXT.save, exact: true })
    .click();
  await expect(card.getByText(CHILD_TEXT.saved, { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "새별 고치기" })).toBeFocused();
  await expect(kid(page, "새별")).toBeVisible();
  // 보고 있던 아이는 첫째 그대로이고, 첫째의 줄도 그대로다
  await seen(page, FIRST);
  await expect(info(page, first)).toContainText("Hana");
  const [saved] = await e2eDb()
    .select({ avatar: profiles.avatar, name: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.id, second));
  expect(saved?.name).toBe("새별");
  expect(["yellow", "sky"]).not.toContain(saved?.avatar);

  await page.getByRole("button", { name: DOOR_TEXT.toChild }).click();
  await expect(page.locator("[data-who] li")).toHaveText([/첫째$/, /새별$/]);
});

test("AC-K9 아이가 한 명인 집에는 단추 줄이 없고, '아이 정보'에 '아이 더하기'가 있다", async ({
  page,
}) => {
  const { profileId, pin } = await oneChild();
  await page.goto("/parent");
  await openDoor(page, pin);
  await expect(row(page)).toHaveCount(0);
  await look(page, "one-home");
  await openTab(page, "settings");
  await expect(row(page)).toHaveCount(0);
  await expect(info(page, profileId)).toContainText("Hana");
  await look(page, "info-one");
  await page.getByRole("link", { name: CHILD_TEXT.add }).click();
  await expect(page).toHaveURL(/\/parent\/children\/new$/);
});
