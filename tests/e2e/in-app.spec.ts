// 앱 안 브라우저(카카오톡)로 연 때(13절 C364): 안내 띠가 보이고, 카드는 막히지 않으며, 닫으면 그 창에서는 다시 보이지 않는다.
// 카카오톡 앱이 없는 시험 기계에서는 옮기는 주소가 열리지 않으므로 주소와 표시만 본다.

import type { BrowserContext } from "@playwright/test";
import { IN_APP_KEY, IN_APP_TEXT } from "../../src/components/in-app-notice";
import { addAccessCookie } from "./access-cookie";
import { closeE2eDb, resetHousehold } from "./db";
import { expect, speechPage, test } from "./fixtures";
import { insertHousehold } from "./household";
import { photo } from "./photos";

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

const KAKAO =
  "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 KAKAOTALK 11.0.0";

/**
 * 이미 한 번 저절로 옮긴 창으로 시작한다. 시험 기계에는 카카오톡이 없어 옮기는 주소가 열리지 않은 채 남고, 그 뒤의 화면 찍기와 쪽 열기가
 * 끝나지 않는 때가 있다(리눅스 WebKit). 저절로 옮기는 것은 바로 아래 시험이 따로 본다.
 */
const startOpened = (context: BrowserContext) =>
  context.addInitScript((key) => {
    if (sessionStorage.getItem(key) === null)
      sessionStorage.setItem(key, "opened");
  }, IN_APP_KEY);

test("AC-5c 카카오톡 안에서 처음 열면 저절로 한 번 옮기고 그 표시를 창에 남긴다", async ({
  browser,
  baseURL,
}) => {
  await insertHousehold();
  const context = await browser.newContext({ baseURL, userAgent: KAKAO });
  await addAccessCookie(context, baseURL);
  const page = await speechPage(context, "default-ok");
  // 옮기는 주소가 쪽 열기를 끊을 수 있어 쪽이 온 것까지만 기다린다
  await page.goto("/", { waitUntil: "commit" });
  await expect
    .poll(() => page.evaluate((key) => sessionStorage.getItem(key), IN_APP_KEY))
    .toBe("opened");
  await context.close();
});

test("AC-5c 카카오톡 안에서 열면 브라우저로 여는 띠가 보이고 네 카드는 열려 있으며, 닫으면 다시 보이지 않는다", async ({
  browser,
  baseURL,
}) => {
  await insertHousehold({
    startLevels: { reading: 1, writing: 1, speaking: 1, talk: 1 },
  });
  const context = await browser.newContext({ baseURL, userAgent: KAKAO });
  await addAccessCookie(context, baseURL);
  await startOpened(context);
  const page = await speechPage(context, "default-ok");
  await page.goto("/");
  const notice = page.locator('[data-in-app-notice="kakaotalk"]');
  await expect(notice).toContainText(IN_APP_TEXT.title);
  await expect(
    notice.getByRole("link", { name: IN_APP_TEXT.openDefault }),
  ).toHaveAttribute(
    "href",
    `kakaotalk://web/openExternal?url=${encodeURIComponent(page.url())}`,
  );
  await photo(page, "in-app-notice");
  for (const area of ["reading", "writing", "speaking", "talk"])
    await expect(
      page.locator(`a[href="/${area}/lessons"]`).first(),
    ).toBeVisible();

  // 휴대폰 너비에서도 띠가 화면 안에 있고, 맨 아래 카드는 넘기면 띠 위로 올라온다
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(notice).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const last = await page.locator('a[href="/talk/lessons"]').boundingBox();
  const bar = await notice.boundingBox();
  expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
  await page.screenshot({ path: "test-results/in-app-phone.png" });

  await notice.getByRole("button", { name: IN_APP_TEXT.close }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(page.locator("[data-home-cards][data-hydrated]")).toHaveCount(1);
  await expect(notice).toHaveCount(0);
  await context.close();
});

test("AC-5c 보통 브라우저에는 띠가 없다", async ({ page }) => {
  await insertHousehold();
  await page.goto("/");
  await expect(page.locator("[data-home-cards][data-hydrated]")).toHaveCount(1);
  await expect(page.locator("[data-in-app-notice]")).toHaveCount(0);
});

test("AC-5c 네이버 앱에서는 마이크를 먼저 써 보므로 띠가 없고 네 카드가 열려 있다", async ({
  browser,
  baseURL,
}) => {
  await insertHousehold({
    startLevels: { reading: 1, writing: 1, speaking: 1, talk: 1 },
  });
  const context = await browser.newContext({
    baseURL,
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.0.0)",
  });
  await addAccessCookie(context, baseURL);
  const page = await speechPage(context, "default-ok");
  await page.goto("/");
  await expect(page.locator("[data-home-cards][data-hydrated]")).toHaveCount(1);
  for (const area of ["speaking", "talk"])
    await expect(
      page.locator(`a[href="/${area}/lessons"]`).first(),
    ).toBeVisible();
  await expect(page.locator("[data-in-app-notice]")).toHaveCount(0);
  await context.close();
});

test("카카오톡 안에서 초대 링크를 열면 다른 브라우저로 넘기는 주소에 # 뒤의 코드가 함께 간다(13절 C367)", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL, userAgent: KAKAO });
  await startOpened(context);
  const page = await context.newPage();
  await page.route("**/access/submit", (route) =>
    route.fulfill({ status: 200, json: { result: "confirm", home: "구름네" } }),
  );
  const link = new URL("/join#ABCDEFGH2345", baseURL).href;
  await page.goto(link);
  await expect(
    page.getByRole("heading", { name: "이 이름으로 초대받으셨나요?" }),
  ).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await expect(
    page.getByRole("link", { name: IN_APP_TEXT.openDefault }),
  ).toHaveAttribute(
    "href",
    `kakaotalk://web/openExternal?url=${encodeURIComponent(link)}`,
  );
  await context.close();
});

test("이미 들어와 있는 기기에서 초대 링크를 열어도 집 이름을 묻고, '아니요'면 홈으로 돌아간다(13절 C367)", async ({
  page,
}) => {
  await insertHousehold();
  await page.route("**/access/submit", (route) =>
    route.fulfill({ status: 200, json: { result: "confirm", home: "구름네" } }),
  );
  await page.goto("/join#ABCDEFGH2345");
  await expect(
    page.getByRole("heading", { name: "이 이름으로 초대받으셨나요?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "아니요" }).click();
  await expect(page.locator("[data-home-cards][data-hydrated]")).toHaveCount(1);
  // 링크 없이 열면 바로 홈이다
  await page.goto("/join");
  await expect(page.locator("[data-home-cards][data-hydrated]")).toHaveCount(1);
});
