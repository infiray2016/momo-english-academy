// 부모 화면 '알림 내역' · '기기와 알림' e2e(부모 화면 1차 묶음 사 — AC-5c 부모 몫 · AC-8e 확인 몫 · AC-24d 부모 몫 · AC-P9). 실제 e2e DB 와
// 가짜 Web Speech 를 쓴다. 부모 줄이 첫 실행의 글과 같은지는 tests/unit/parent-alert-text 가 본다.
import type { Page } from "@playwright/test";
import { HOME_FAMILY_ID } from "../../src/core/family/home";
import {
  ALERT_TEXT,
  badgeText,
  DEVICE_TEXT,
  MIC_HELP,
  micDiscardLine,
  recheckFailedText,
} from "../../src/core/parent/text/alerts";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import { parentAlerts } from "../../src/db/schema/operations";
import { closeE2eDb, e2eDb, resetHousehold } from "./db";
import { expect, loadSpeechScript, test } from "./fixtures";
import { insertHousehold } from "./household";
import { DESKTOP_USER_AGENT } from "./tts";

const MIC_STATE_KEY = "momo.mic.v1";
const NARROW = { width: 390, height: 844 };

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

async function openTab(page: Page, pin: string, tab: "records" | "settings") {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
  await page.goto(`/parent/${tab}`);
  await expect(page.locator(`[data-parent-tab="${tab}"]`)).toHaveCount(1);
}
/** 마이크 알림과 비용 알림 하나씩. */
async function insertAlerts(profileId: string) {
  const at = new Date();
  await e2eDb()
    .insert(parentAlerts)
    .values([
      {
        familyId: HOME_FAMILY_ID,
        profileId,
        kind: "mic_unavailable",
        value: { code: "not-allowed", browser: "iPad Safari 26.1" },
        learningDay: "2026-12-22",
        createdAt: at,
      },
      {
        familyId: HOME_FAMILY_ID,
        kind: "cost",
        thresholdKey: "ai.daily_cost_alert_usd",
        value: { threshold: 2_000_000, actual: 2_100_000 },
        learningDay: "2026-12-22",
        createdAt: new Date(at.getTime() - 1000),
      },
    ]);
}
const badge = (page: Page) => page.locator("[data-alert-badge]");
const recheck = (page: Page) =>
  page.getByRole("button", { name: DEVICE_TEXT.recheck, exact: true });
/** 이 브라우저에 '쓸 수 없음'이 저장된 기기(한 번만 넣는다 — 지운 뒤 다시 넣지 않는다). */
async function blockMic(page: Page) {
  await page.goto("/");
  await page.evaluate(
    ([key, at]) =>
      localStorage.setItem(
        key ?? "",
        JSON.stringify({ state: "unavailable", code: "not-allowed", at }),
      ),
    [MIC_STATE_KEY, new Date().toISOString()],
  );
}

test("AC-8e · AC-P9 확인하지 않은 알림의 수가 기록 탭 이름 옆에 보이고, 모두 확인하면 수와 홈 부모 메뉴의 점이 사라진다. 기기와 비용 알림만 있으면 확인 필요 칸이 없다", async ({
  page,
}) => {
  const { profileId, pin } = await insertHousehold();
  await insertAlerts(profileId);
  await page.setViewportSize(NARROW);
  await openTab(page, pin, "records");
  const nav = page.getByRole("navigation", { name: TAB_TEXT.nav });
  await expect(
    nav.getByRole("link", { name: `${TAB_TEXT.tabs.records} ${badgeText(2)}` }),
  ).toBeVisible();
  await expect(page.locator("[data-alert-list][data-hydrated]")).toHaveCount(1);
  const open = page.locator("[data-alert-open]");
  await expect(open).toHaveCount(2);
  await expect(open.first()).toContainText("iPad Safari 26.1");
  // 폭 390 에서 '확인'이 옆으로 밀리지 않는다
  for (const button of await open.getByRole("button").all()) {
    const box = await button.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= NARROW.width).toBe(true);
  }

  await open.first().getByRole("button").click();
  await expect(open).toHaveCount(1);
  await expect(badge(page)).toHaveAttribute("data-alert-badge", "1");
  await open.first().getByRole("button").click();
  await expect(open).toHaveCount(0);
  await expect(badge(page)).toHaveCount(0);
  await expect(
    page.locator("[data-alert-list]").getByRole("status"),
  ).toHaveText(ALERT_TEXT.acknowledged);

  await page.goto("/parent");
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
  await expect(page.getByText("확인 필요")).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator("[data-parent-menu]")).toBeVisible();
  await expect(page.locator("[data-parent-dot]")).toHaveCount(0);
});

test("AC-5c 마이크 알림의 '해결 방법'을 누르면 설정 탭의 기기 칸이 화면에 보인다", async ({
  page,
}) => {
  const { profileId, pin } = await insertHousehold();
  await insertAlerts(profileId);
  await page.setViewportSize(NARROW);
  await openTab(page, pin, "records");
  await page
    .locator("[data-alert-open]")
    .first()
    .getByRole("link", { name: DEVICE_TEXT.howTo, exact: true })
    .click();
  await expect(page).toHaveURL(/\/parent\/settings#devices$/);
  await expect(page.locator('[data-mic-row="ready"]')).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: DEVICE_TEXT.title, exact: true }),
  ).toBeInViewport();
});

test("알림 확인을 저장하지 못하면 누른 줄에 알리고, 그 줄의 단추로 다시 누를 수 있다", async ({
  page,
}) => {
  const { profileId, pin } = await insertHousehold();
  await insertAlerts(profileId);
  await openTab(page, pin, "records");
  await expect(page.locator("[data-alert-list][data-hydrated]")).toHaveCount(1);
  await page.route("**/parent/records", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  const open = page.locator("[data-alert-open]");
  await open.last().getByRole("button").click();
  await expect(open.last()).toContainText(ALERT_TEXT.failed);
  await expect(open.first()).not.toContainText(ALERT_TEXT.failed);
  await page.unroute("**/parent/records");
  await open.last().getByRole("button").click();
  await expect(open).toHaveCount(1);
});

test("마이크 행을 불러오지 못하면 그 자리에만 알리고, 다시 누르면 실제로 다시 불러온다", async ({
  page,
}) => {
  const { pin } = await insertHousehold();
  let blocked = true;
  // 마이크 행의 코드 조각만 막는다(그 조각에만 있는 표지로 찾는다)
  await page.route("**/_next/static/chunks/**", async (route) => {
    const response = await route.fetch();
    const mic = (await response.text()).includes("data-mic-recheck");
    await (mic && blocked ? route.abort() : route.fulfill({ response }));
  });
  await openTab(page, pin, "settings");
  const trouble = page.locator('[data-mic-row="failed"]');
  await expect(trouble).toContainText(DEVICE_TEXT.loadFailed);
  await expect(page.locator('[data-device="ai"]')).toBeVisible();
  blocked = false;
  await trouble.getByRole("button", { name: DEVICE_TEXT.reload }).click();
  await expect(page.locator('[data-mic-row="ready"]')).toHaveCount(1);
});

test("AC-5c 막힌 기기에서 '마이크 다시 확인'이 되면 '사용 불가' 기록이 지워진다. 홈의 말하기 · 회화 카드는 앞뒤로 열려 있다(C364)", async ({
  page,
}) => {
  const { pin } = await insertHousehold({
    startLevels: { speaking: 1, talk: 1 },
  });
  await blockMic(page);
  await page.goto("/");
  await expect(
    page.locator('a[href="/speaking/lessons"]').first(),
  ).toBeVisible();

  await openTab(page, pin, "settings");
  const row = page.locator('[data-mic-row="ready"]');
  await expect(row.locator("[data-mic-state]")).toContainText(
    DEVICE_TEXT.blocked,
  );
  // 막힌 기기에서는 해결 방법이 펼쳐져 있다
  await expect(row.getByText(MIC_HELP[0]?.name ?? "")).toBeVisible();
  await recheck(page).click();
  await expect(row.getByRole("status")).toHaveText(DEVICE_TEXT.recheckOk);
  await expect(row.locator("[data-mic-state]")).toContainText(
    DEVICE_TEXT.noTrouble,
  );

  await page.goto("/");
  await expect(
    page.locator('a[href="/speaking/lessons"]').first(),
  ).toBeVisible();
  await expect(page.locator('a[href="/talk/lessons"]').first()).toBeVisible();
});

test.describe("권한 거부", () => {
  test.use({ speechScript: loadSpeechScript("not-allowed") });
  test("AC-5c 권한을 거부하면 까닭과 할 일을 알리고, 이 기기가 '사용 불가'로 남는다. 홈의 말하기 카드는 열려 있다(C364)", async ({
    page,
  }) => {
    const { pin } = await insertHousehold({ startLevels: { speaking: 1 } });
    await openTab(page, pin, "settings");
    const row = page.locator('[data-mic-row="ready"]');
    await expect(row.locator("[data-mic-state]")).toContainText(
      DEVICE_TEXT.noTrouble,
    );
    await recheck(page).click();
    await expect(row.getByRole("status")).toHaveText(
      recheckFailedText("not-allowed"),
    );
    await expect(row.locator("[data-mic-state]")).toContainText(
      DEVICE_TEXT.blocked,
    );
    await expect(row.getByText(MIC_HELP[0]?.name ?? "")).toBeVisible();
    expect(
      await page.evaluate((key) => localStorage.getItem(key), MIC_STATE_KEY),
    ).toContain("not-allowed");
    await page.goto("/");
    await expect(page.locator("[data-parent-menu]")).toBeVisible();
    await expect(
      page.locator('a[href="/speaking/lessons"]').first(),
    ).toBeVisible();
  });
});

test.describe("음성 인식 API 없음", () => {
  test.use({ speechScript: loadSpeechScript("no-recognition-api") });
  test("AC-5c 음성 인식이 없는 브라우저에도 설정 경로와 '마이크 다시 확인'이 보인다", async ({
    page,
  }) => {
    const { pin } = await insertHousehold();
    await openTab(page, pin, "settings");
    const row = page.locator('[data-mic-row="ready"]');
    await expect(row).toContainText(DEVICE_TEXT.unsupported);
    await expect(row.getByText(MIC_HELP[1]?.name ?? "")).toBeVisible();
    await expect(recheck(page)).toBeEnabled();
  });
});

test.describe("iPad 부모 줄(켬)", () => {
  test.use({ discardMode: "ios" });
  test("AC-24d iPad 의 마이크 행에 첫 실행과 같은 부모 줄이 있다", async ({
    page,
  }) => {
    const { pin } = await insertHousehold();
    await openTab(page, pin, "settings");
    await expect(page.locator("[data-mic-discard]")).toHaveText(
      micDiscardLine("ios", { name: "iPad Safari" }) ?? "",
    );
  });
});
test.describe("iPad 부모 줄(끔)", () => {
  test.use({ discardMode: "off" });
  test("AC-24d discard_mode off 에서는 iPad 에도 부모 줄이 없다", async ({
    page,
  }) => {
    const { pin } = await insertHousehold();
    await openTab(page, pin, "settings");
    await expect(page.locator('[data-mic-row="ready"]')).toHaveCount(1);
    await expect(page.locator("[data-mic-discard]")).toHaveCount(0);
  });
});
test.describe("iPad 부모 줄(데스크톱)", () => {
  test.use({ discardMode: "ios", userAgent: DESKTOP_USER_AGENT });
  test("AC-24d 데스크톱 판정에는 부모 줄이 없다", async ({ page }) => {
    const { pin } = await insertHousehold();
    await openTab(page, pin, "settings");
    await expect(page.locator('[data-mic-row="ready"]')).toHaveCount(1);
    await expect(page.locator("[data-mic-discard]")).toHaveCount(0);
  });
});
