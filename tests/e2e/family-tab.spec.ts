// 요청자의 '가족' 탭과 초대받은 집의 부모 화면(다른 가족 spec 설계 2 · 5 · 6 그림 1 ~ 5 · 10, 13절 C366 ~ C370)을 화면으로 본다. 집 이름과 아이 이름은
// 지어낸 값이고 링크는 실행 때 만들어진다.

import { hash } from "@node-rs/argon2";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { eq, inArray, sql } from "drizzle-orm";
import { ACCESS_COOKIE_NAME } from "../../src/core/access-token";
import { CONSENT_VERSION } from "../../src/core/family/consent";
import {
  FAMILY_SELF_TEXT,
  PAUSED_TEXT,
  FAMILY_TEXT as TEXT,
} from "../../src/core/family/text";
import { issueFamilyToken } from "../../src/core/family/token";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import { profiles } from "../../src/db/schema/learning";
import {
  aiCalls,
  aiStatus,
  families,
  familyConsents,
  parentAuth,
} from "../../src/db/schema/operations";
import { closeE2eDb, e2eDb, resetHousehold, withHouseholdSetting } from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold, randomPin } from "./household";
import { PHOTOS_DIR, PHOTOS_ENV } from "./photos";

const HOME_CHILD = "첫째";
const GUEST = "바다네";
const GUEST_CHILD = "다른집아이";
const INVITED = "구름네";
const COST_USD = "22.100000";
const SIZES = {
  ipad: { width: 1180, height: 820 },
  phone: { width: 390, height: 844 },
} as const;
const COOKIE_SECONDS = 60 * 60;
const NONCE_BYTES = 16;

test.use({ viewport: SIZES.ipad });
test.beforeAll(async () => {
  // 앱 전체에 PIN 하나이던 색인이다. 다른 집이 시작하기 전에 마이그레이션 B 가 없앤다
  await e2eDb().execute(sql`DROP INDEX IF EXISTS parent_auth_one_pin_unique`);
});
const clear = async () => {
  await resetHousehold();
  await e2eDb().delete(aiCalls);
  await e2eDb().delete(families).where(eq(families.isHome, false));
};
test.beforeEach(clear);
test.afterAll(async () => {
  // 뒤의 시험 파일은 집이 하나라고 본다
  await clear();
  await closeE2eDb();
});

// ── 재료 ──

/** 우리 집과 부모 PIN. */
const ourHome = () =>
  insertHousehold({ displayName: HOME_CHILD, avatar: "yellow" });

/** 쓰고 있는 다른 집: 아이 하나, PIN, 동의, 이번 달 비용. */
async function guestHome(): Promise<{ id: string; pin: string }> {
  const db = e2eDb();
  const at = new Date();
  const [row] = await db
    .insert(families)
    .values({ label: GUEST, status: "active", createdAt: at, startedAt: at })
    .returning({ id: families.id });
  const id = row?.id ?? "";
  const { profileId, pin } = await insertHousehold({
    displayName: GUEST_CHILD,
    avatar: "sky",
  });
  await db
    .update(profiles)
    .set({ familyId: id })
    .where(eq(profiles.id, profileId));
  // insertHousehold 는 PIN 을 우리 집에 넣는다
  await db.delete(parentAuth);
  await db.insert(parentAuth).values({
    kind: "pin",
    familyId: id,
    pinHash: await hash(pin),
    updatedAt: at,
  });
  await db
    .insert(familyConsents)
    .values({ familyId: id, noticeVersion: CONSENT_VERSION, agreedAt: at });
  await db.insert(aiCalls).values({
    familyId: id,
    profileId,
    calledAt: at,
    learningDay: at.toISOString().slice(0, 10),
    purpose: "talk_turn",
    requestedModel: "시험",
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    costUsd: COST_USD,
    status: "success",
  });
  return { id, pin };
}

/** 그 집의 접근 쿠키만 있는 다른 기기. */
async function deviceOf(
  browser: Browser,
  baseURL: string | undefined,
  familyId: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL, viewport: SIZES.ipad });
  const value = await issueFamilyToken({
    familyId,
    generation: 1,
    keyMaterial: process.env.E2E_ACCESS_CODE_HASH ?? "",
    now: new Date(),
    ttlSeconds: COOKIE_SECONDS,
    nonce: crypto.getRandomValues(new Uint8Array(NONCE_BYTES)),
  });
  await context.addCookies([
    { name: ACCESS_COOKIE_NAME, value, url: baseURL, httpOnly: true },
  ]);
  return { context, page: await context.newPage() };
}

async function openParent(page: Page, pin: string): Promise<void> {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
}
const tab = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: TAB_TEXT.nav })
    .getByRole("link", { name });
const view = (page: Page, at: string) =>
  page.locator(`[data-family-view="${at}"][data-hydrated]`);
const line = (page: Page, id: string) =>
  page.locator(`[data-family-line="${id}"]`);
const rowOf = (page: Page, name: string) =>
  page.locator("[data-family-row]").filter({ hasText: name });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function openFamilies(page: Page, pin: string): Promise<void> {
  await openParent(page, pin);
  await tab(page, TAB_TEXT.tabs.family).click();
  await expect(view(page, "list")).toHaveCount(1);
}
async function openHome(page: Page, name: string): Promise<void> {
  await button(page, `${name} ${TEXT.open}`).click();
  await expect(view(page, "home")).toHaveCount(1);
}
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
        path: `${PHOTOS_DIR}/family-tab-${name}-${size}.png`,
        fullPage: true,
      });
  }
  await page.setViewportSize(SIZES.ipad);
}
/** 복사한 글을 받아 둔다(브라우저의 클립보드는 시험에서 막혀 있다). */
const keepCopies = (page: Page, works = true) =>
  page.addInitScript((ok) => {
    const copies: string[] = [];
    Object.assign(window, { copies });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          if (!ok) throw new Error("막힘");
          copies.push(text);
        },
      },
    });
  }, works);
const copiesOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { copies: string[] }).copies);
const statusOf = async (id: string) =>
  (
    await e2eDb()
      .select({ status: families.status })
      .from(families)
      .where(eq(families.id, id))
  )[0]?.status;
const linkIn = (message: string) =>
  new URL(message.split("\n").find((l) => l.startsWith("http")) ?? "");

test("초대가 닫혀 있으면 준비 중이라고 알리고 초대할 단추가 없다", async ({
  page,
}) => {
  const { pin } = await ourHome();
  await openFamilies(page, pin);
  await expect(page.locator("[data-invites-closed]")).toHaveText(
    TEXT.invitesClosed,
  );
  await expect(button(page, TEXT.invite)).toHaveCount(0);
  await expect(rowOf(page, TEXT.home)).toHaveCount(1);
  await expect(button(page, `${TEXT.home} ${TEXT.open}`)).toHaveCount(0);
  await look(page, "closed");
});

test("초대하면 링크가 든 글이 한 번만 보이고, 그 링크를 열면 집 이름을 묻는다. 거두면 통하지 않는다", async ({
  page,
  browser,
  baseURL,
}) => {
  const { pin } = await ourHome();
  await keepCopies(page);
  await withHouseholdSetting("family.invites_open", true, () =>
    withHouseholdSetting("family.invite_days", 14, async () => {
      await openFamilies(page, pin);
      await button(page, TEXT.invite).click();
      await button(page, TEXT.makeInvite).click();
      await expect(page.getByText(TEXT.labelInvalid)).toBeVisible();
      await page.getByLabel(TEXT.label).fill(INVITED);
      await look(page, "invite");
      await button(page, TEXT.makeInvite).click();
      await expect(view(page, "message")).toHaveCount(1);
      const shown = await page.locator("[data-family-message]").innerText();
      const link = linkIn(shown);
      expect(link.pathname).toBe("/join");
      expect(link.hash.length).toBeGreaterThan(1);
      await button(page, TEXT.copy).click();
      await expect(page.getByText(TEXT.copied, { exact: true })).toBeVisible();
      expect(await copiesOf(page)).toEqual([shown]);
      await look(page, "message");

      // 다시 열면 링크가 없다
      await page.reload();
      await expect(view(page, "list")).toHaveCount(1);
      expect(await page.content()).not.toContain(link.hash.slice(1));
      await expect(rowOf(page, INVITED)).toHaveCount(1);
      await look(page, "invited-list");

      const context = await browser.newContext({ baseURL });
      const device = await context.newPage();
      await device.goto(link.href);
      await expect(device.getByRole("heading")).toContainText(INVITED);
      await context.close();

      await openHome(page, INVITED);
      await look(page, "invited");
      await line(page, "link").getByRole("button").click();
      await expect(view(page, "message")).toHaveCount(1);
      const again = linkIn(
        await page.locator("[data-family-message]").innerText(),
      );
      expect(again.hash).not.toBe(link.hash);
      await button(page, TEXT.back).click();
      await openHome(page, INVITED);
      // 한 번 눌러서는 거두지 않는다
      await line(page, "revoke").getByRole("button").click();
      await expect(page.getByText(TEXT.revokeWarn)).toBeVisible();
      await look(page, "revoke");
      expect(await e2eDb().$count(families)).toBe(2);
      await line(page, "revoke")
        .getByRole("button", { name: TEXT.revoke, exact: true })
        .click();
      await expect(view(page, "list")).toHaveCount(1);
      await expect(rowOf(page, INVITED)).toHaveCount(0);
      expect(await e2eDb().$count(families)).toBe(1);
    }),
  );
});

test("쓰는 집: 이름 고치기 · PIN 링크 · 멈추기와 다시 열기. 아이의 이름은 어디에도 없다", async ({
  page,
  browser,
  baseURL,
}) => {
  const guest = await guestHome();
  const { pin } = await ourHome();
  await keepCopies(page);
  const bodies: string[] = [];
  page.on("response", async (response) => {
    if (response.url().includes("/parent/family"))
      bodies.push(await response.text().catch(() => ""));
  });
  await withHouseholdSetting("family.recovery_hours", 24, async () => {
    await openFamilies(page, pin);
    await expect(rowOf(page, GUEST)).toContainText("22.10달러");
    await expect(rowOf(page, GUEST)).toContainText("아이 1명");
    await look(page, "list");
    await openHome(page, GUEST);
    await look(page, "home");

    await line(page, "consent").getByRole("button").click();
    await expect(line(page, "consent").getByRole("status")).toHaveText(
      TEXT.copied,
    );
    expect((await copiesOf(page))[0]).toContain("동의해 주신 것을 확인했어요");

    await line(page, "name").getByRole("button").click();
    await page.getByLabel(TEXT.label, { exact: true }).fill("파도네");
    await look(page, "rename");
    await button(page, TEXT.save).click();
    await expect(page.getByRole("heading", { name: "파도네" })).toBeVisible();

    await line(page, "pin").getByRole("button").click();
    const link = linkIn(
      await page.locator("[data-family-message]").innerText(),
    );
    expect(link.pathname).toBe("/parent");
    await expect(button(page, TEXT.revokeInvite)).toHaveCount(0);
    await button(page, TEXT.back).click();

    const device = await deviceOf(browser, baseURL, guest.id);
    await openHome(page, "파도네");
    // 한 번 눌러서는 바뀌지 않고, 취소하면 단추로 돌아온다
    await button(page, TEXT.pause).click();
    await expect(page.getByText(TEXT.pauseWarn)).toBeVisible();
    await expect(button(page, TEXT.cancel)).toBeFocused();
    await look(page, "pause-confirm");
    await button(page, TEXT.cancel).click();
    await expect(page.getByText(TEXT.pauseWarn)).toHaveCount(0);
    await expect(button(page, TEXT.pause)).toBeFocused();
    expect(await statusOf(guest.id)).toBe("active");
    await button(page, TEXT.pause).click();
    await line(page, "pause").getByRole("button", { name: TEXT.pause }).click();
    await expect(page.locator('[data-family-state="paused"]')).toHaveCount(1);
    await expect(button(page, TEXT.resume)).toBeFocused();
    await expect(line(page, "link")).toHaveCount(0);
    await look(page, "paused");
    const paused = await device.page.goto("/");
    expect(paused?.status()).toBe(403);
    await expect(device.page.getByText(PAUSED_TEXT.title)).toBeVisible();
    await button(page, TEXT.resume).click();
    await expect(page.locator('[data-family-state="active"]')).toHaveCount(1);
    expect((await device.page.goto("/"))?.status()).toBe(200);

    // 새 링크도 다시 묻고, 만들기 전에는 그 집의 기기가 그대로 열린다
    await button(page, TEXT.newLink).click();
    await expect(page.getByText(TEXT.entryWarn)).toBeVisible();
    await look(page, "link-confirm");
    expect((await device.page.goto("/"))?.status()).toBe(200);
    await button(page, TEXT.makeSure).click();
    await expect(view(page, "message")).toHaveCount(1);
    const entry = linkIn(
      await page.locator("[data-family-message]").innerText(),
    );
    expect(entry.pathname).toBe("/join");
    expect((await device.page.goto("/"))?.status()).toBe(401);
    await device.context.close();
  });
  expect(bodies.join("").length).toBeGreaterThan(0);
  expect(bodies.join("")).not.toContain(GUEST_CHILD);
});

test("지우기: 집 이름이 맞아야 지워지고, 그 집의 기기는 코드 화면으로 가며, 우리 집은 그대로다", async ({
  page,
  browser,
  baseURL,
}) => {
  const guest = await guestHome();
  const { pin } = await ourHome();
  await openFamilies(page, pin);
  await openHome(page, GUEST);
  await line(page, "erase").getByRole("button").click();
  const sure = button(page, TEXT.eraseSure);
  await expect(sure).toBeDisabled();
  await page.getByLabel(TEXT.eraseLabel).fill("바다");
  await sure.click();
  await expect(line(page, "erase").getByRole("status")).toHaveText(
    TEXT.eraseMismatch,
  );
  await look(page, "erase");
  await page.getByLabel(TEXT.eraseLabel).fill(GUEST);
  await sure.click();
  await expect(view(page, "list")).toHaveCount(1);
  await expect(rowOf(page, GUEST)).toHaveCount(0);
  await expect(rowOf(page, TEXT.erased)).toContainText("22.10달러");
  await look(page, "erased");
  const device = await deviceOf(browser, baseURL, guest.id);
  expect((await device.page.goto("/"))?.status()).toBe(401);
  await device.context.close();
  const left = await e2eDb()
    .select({ name: profiles.displayName })
    .from(profiles);
  expect(left).toEqual([{ name: HOME_CHILD }]);
});

test("복사가 막힌 브라우저에서는 확인 문자 글을 보인다", async ({ page }) => {
  await guestHome();
  const { pin } = await ourHome();
  await keepCopies(page, false);
  await openFamilies(page, pin);
  await openHome(page, GUEST);
  await line(page, "consent").getByRole("button").click();
  await expect(page.locator("[data-family-message]")).toContainText(
    "동의해 주신 것을 확인했어요",
  );
  await expect(page.getByText(TEXT.linkOnce)).toHaveCount(0);
  await button(page, TEXT.copy).click();
  await expect(page.getByText(TEXT.copyFailed)).toBeVisible();
});

test("초대받은 집의 부모 화면: 가족 탭과 비용이 없고, 쉬는 중에는 돌보는 사람이 본다고 알린다", async ({
  browser,
  baseURL,
}) => {
  const guest = await guestHome();
  const at = new Date();
  await e2eDb()
    .insert(aiStatus)
    .values({ id: 1, resting: true, reason: "account", startedAt: at })
    .onConflictDoNothing();
  const { context, page } = await deviceOf(browser, baseURL, guest.id);
  await openParent(page, guest.pin);
  await expect(tab(page, TAB_TEXT.tabs.settings)).toHaveCount(1);
  await expect(tab(page, TAB_TEXT.tabs.family)).toHaveCount(0);
  await tab(page, TAB_TEXT.tabs.usage).click();
  await expect(page.locator('[data-parent-tab="usage"]')).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  const usage = page.locator('[data-parent-tab="usage"]');
  await expect(usage.locator("section").first()).toBeVisible();
  await expect(usage).not.toContainText(/달러|콘솔|저장 공간|MB/);
  await look(page, "guest-usage");
  await tab(page, TAB_TEXT.tabs.settings).click();
  await expect(page.locator("[data-guest-rest]")).toContainText(
    FAMILY_SELF_TEXT.aiRest,
  );
  await expect(page.locator('[data-parent-tab="settings"]')).not.toContainText(
    /달러|콘솔|계정/,
  );
  await page.goto("/parent/family");
  await expect(page.locator("[data-family-view]")).toHaveCount(0);
  await context.close();
});

test("초대받은 집의 부모가 PIN 을 넣고 두 번 확인해 자기 집의 기록을 모두 지운다", async ({
  browser,
  baseURL,
}) => {
  const guest = await guestHome();
  await ourHome();
  // ourHome 이 넣은 PIN 은 우리 집의 것이고, 이 집의 PIN 은 그대로다
  const { context, page } = await deviceOf(browser, baseURL, guest.id);
  await openParent(page, guest.pin);
  await tab(page, TAB_TEXT.tabs.settings).click();
  const erase = (step: string) =>
    page.locator(`[data-family-erase="${step}"][data-hydrated]`);
  await expect(erase("closed")).toHaveCount(1);
  await line(page, "erase").getByRole("button").click();
  const wrong = randomPin() === guest.pin ? "000000" : randomPin();
  await page.getByLabel(FAMILY_SELF_TEXT.erasePin, { exact: true }).fill(wrong);
  await look(page, "guest-erase-pin");
  await button(page, FAMILY_SELF_TEXT.eraseNext).click();
  await expect(page.getByText(FAMILY_SELF_TEXT.eraseWarn)).toBeVisible();
  await button(page, FAMILY_SELF_TEXT.eraseSure).click();
  await expect(line(page, "erase").getByRole("status")).toContainText(
    "PIN 불일치",
  );
  await page
    .getByLabel(FAMILY_SELF_TEXT.erasePin, { exact: true })
    .fill(guest.pin);
  await button(page, FAMILY_SELF_TEXT.eraseNext).click();
  await look(page, "guest-erase-sure");
  await button(page, FAMILY_SELF_TEXT.eraseSure).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.locator("[data-parent-screen]")).toHaveCount(0);
  await expect(page.locator("input")).toHaveCount(1);
  expect(await context.cookies()).toEqual([]);
  expect(
    await e2eDb()
      .select({ id: families.id })
      .from(families)
      .where(inArray(families.id, [guest.id])),
  ).toEqual([]);
  await context.close();
});
