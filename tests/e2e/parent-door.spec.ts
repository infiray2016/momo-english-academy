// 부모 화면 문과 탭 틀 e2e(AC-12a · AC-12f 의 '아이 화면으로' · AC-N5, 부모 화면 1차 묶음 0). 실제 e2e DB 를 쓴다.
// 복구 코드 환경 변수는 e2e 서버에 없으므로 여기서는 복구 길이 보이지 않는 것만 본다(나머지는 통합 시험 parent-door).
import type { Page } from "@playwright/test";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import { TEST_SETTINGS } from "../fixtures/settings";
import { CHILD_VIEWPORTS } from "./child-size";
import { closeE2eDb, resetHousehold } from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";

const PARENT_COOKIE = "momo_parent";
const TABS = Object.entries(TAB_TEXT.tabs).map(([id, name]) => ({
  id,
  name,
  path: id === "home" ? "/parent" : `/parent/${id}`,
}));
/** 이름이 보이는 탭. 분석은 만들기 전이라 이름이 없다(tabs.tsx 의 unbuilt). */
const SHOWN = TABS.filter(({ id }) => id !== "analysis");

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

const pinInput = (page: Page) =>
  page.getByLabel(DOOR_TEXT.pin, { exact: true });
const tabBody = (page: Page, id: string) =>
  page.locator(`[data-parent-tab="${id}"]`);
const otherPin = (pin: string) => `${(Number(pin[0]) + 1) % 10}${pin.slice(1)}`;

async function enterPin(page: Page, pin: string) {
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await pinInput(page).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
}

test("AC-12a · AC-12f 홈의 부모 메뉴에서 PIN 으로 열면 학습 현황이 보이고 탭 여섯을 옮겨 다니며, '아이 화면으로'를 누르면 세션이 닫혀 뒤로 가도 PIN 화면이다", async ({
  page,
  context,
}) => {
  const { pin } = await insertHousehold({ startLevels: { reading: 1 } });
  await page.goto("/");
  await page.locator("[data-parent-menu]").click();
  await expect(page).toHaveURL(/\/parent$/);
  await expect(pinInput(page)).toBeVisible();
  await expect(page.locator("[data-parent-tab]")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: DOOR_TEXT.forgot }),
  ).toHaveCount(0);

  // 부모 쿠키는 /parent 경로에만 붙으므로 서버 액션도 그 아래 주소로 나가야 한다
  const actionPaths: string[] = [];
  page.on("request", (request) => {
    if (request.headers()["next-action"])
      actionPaths.push(new URL(request.url()).pathname);
  });
  await enterPin(page, pin);
  await expect(tabBody(page, "home")).toHaveCount(1);
  const cookie = (await context.cookies()).find(
    ({ name }) => name === PARENT_COOKIE,
  );
  expect(cookie).toMatchObject({ httpOnly: true, path: "/parent" });

  const nav = page.getByRole("navigation", { name: TAB_TEXT.nav });
  await expect(nav.getByRole("link")).toHaveCount(SHOWN.length);
  for (const { id, name, path } of [...SHOWN.slice(1), SHOWN[0]]) {
    // '기록'에는 확인하지 않은 알림 수가 늦게 붙어(시험 DB 는 1단계도 범위 끝이라 늘 하나 있다) 이름이 '기록'에서 '기록 1 …'로 바뀐다. 주소로 찾고 앞 글만 본다
    await nav.locator(`a[href="${path}"]`).click();
    await expect(tabBody(page, id)).toHaveCount(1);
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(nav.locator('[aria-current="page"]')).toContainText(name);
  }

  await page.getByRole("button", { name: DOOR_TEXT.toChild }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(actionPaths.length).toBeGreaterThan(0);
  for (const path of actionPaths) expect(path).toMatch(/^\/parent(\/|$)/);
  expect(
    (await context.cookies()).some(({ name }) => name === PARENT_COOKIE),
  ).toBe(false);
  await page.goBack();
  await expect(pinInput(page)).toBeVisible();
  await expect(page.locator("[data-parent-tab]")).toHaveCount(0);
});

test("AC-12a PIN 세션 없이 탭 주소를 바로 열면 모두 PIN 화면으로 간다", async ({
  page,
}) => {
  await insertHousehold();
  for (const { path } of TABS) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/parent$/);
    await expect(pinInput(page)).toBeVisible();
    await expect(page.locator("[data-parent-tab]")).toHaveCount(0);
  }
});

test("AC-12a PIN 을 parent.pin_max_attempts 번 틀리면 잠겨 맞는 PIN 도 받지 않고, 다시 열어도 잠긴 안내가 보인다", async ({
  page,
}) => {
  const { pin } = await insertHousehold();
  const max = TEST_SETTINGS["parent.pin_max_attempts"].value;
  await page.goto("/parent");
  const status = page.getByRole("status");
  for (let left = max - 1; left > 0; left -= 1) {
    await enterPin(page, otherPin(pin));
    await expect(status).toContainText(`${left}번 더 틀리면`);
  }
  await enterPin(page, otherPin(pin));
  await expect(status).toHaveText(/^\d{2}:\d{2}까지 잠김$/);
  await enterPin(page, pin);
  await expect(status).toHaveText(/^\d{2}:\d{2}까지 잠김$/);
  await expect(page.locator("[data-parent-tab]")).toHaveCount(0);
  await page.reload();
  await expect(status).toHaveText(/^\d{2}:\d{2}까지 잠김$/);
});

test("AC-P1 설정 탭에서 PIN 을 바꾸면 이 화면은 열려 있고 다른 기기의 부모 화면은 닫히며, 다음에는 새 PIN 으로 연다", async ({
  page,
  context,
}) => {
  const { pin } = await insertHousehold();
  const next = otherPin(pin);
  await page.goto("/parent");
  await enterPin(page, pin);
  await expect(tabBody(page, "home")).toHaveCount(1);
  // 다른 기기에 열린 세션 대신 지금 쿠키를 적어 둔다
  const old = (await context.cookies()).find(
    ({ name }) => name === PARENT_COOKIE,
  );
  if (!old) throw new Error("부모 쿠키가 없다");

  await page.goto("/parent/settings");
  const form = page.locator("[data-pin-change][data-hydrated]");
  const field = (label: string) => form.getByLabel(label, { exact: true });
  const fill = async (now: string, first: string, again: string) => {
    await field(DOOR_TEXT.nowPin).fill(now);
    await field(DOOR_TEXT.newPin).fill(first);
    await field(DOOR_TEXT.newPinAgain).fill(again);
  };
  const submit = form.getByRole("button", {
    name: DOOR_TEXT.changePin,
    exact: true,
  });
  const status = form.getByRole("status");
  await form
    .getByRole("button", {
      name: `${DOOR_TEXT.parentPin} ${DOOR_TEXT.change}`,
      exact: true,
    })
    .click();
  await expect(field(DOOR_TEXT.nowPin)).toBeFocused();
  await fill(pin, next, pin);
  await submit.click();
  await expect(status).toHaveText(DOOR_TEXT.mismatch);
  // 지금 PIN 이 틀리면 남은 횟수를 알리고 세 칸을 비운다
  await fill(next, next, next);
  await submit.click();
  await expect(status).toContainText("번 더 틀리면");
  for (const label of [
    DOOR_TEXT.nowPin,
    DOOR_TEXT.newPin,
    DOOR_TEXT.newPinAgain,
  ])
    await expect(field(label)).toHaveValue("");
  await fill(pin, next, next);
  // 두 번 눌러도 한 번만 바뀐다(둘째 번이 나가면 옛 PIN 이라 '불일치'가 보인다)
  await submit.dblclick();
  await expect(status).toHaveText(DOOR_TEXT.changed);
  await expect(form.locator("input")).toHaveCount(0);

  await page.reload();
  await expect(tabBody(page, "settings")).toHaveCount(1);
  await context.addCookies([old]);
  await page.goto("/parent/settings");
  await expect(pinInput(page)).toBeVisible();
  await enterPin(page, next);
  await expect(page.locator("[data-parent-tab]")).toHaveCount(1);
});

test("AC-N5 접근 쿠키가 없으면 부모 주소는 401 이다", async ({
  page,
  context,
}) => {
  await insertHousehold();
  await context.clearCookies();
  for (const { path } of TABS) {
    expect((await page.goto(path))?.status(), path).toBe(401);
    await expect(pinInput(page)).toHaveCount(0);
  }
});

test("부모 화면은 가로 · 세로에서 화면이 옆으로 넘치지 않는다", async ({
  page,
}) => {
  const { pin } = await insertHousehold();
  await page.goto("/parent");
  for (const size of Object.values(CHILD_VIEWPORTS)) {
    await page.setViewportSize(size);
    if (await pinInput(page).isVisible()) await enterPin(page, pin);
    await expect(tabBody(page, "home")).toHaveCount(1);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  }
});
