// 초대받은 집이 처음 보는 화면과 PIN 다시 정하기 링크, 설정의 '우리 가족' 칸(다른 가족 spec 설계 2 · 5 · 8 그림 7 ~ 11, 13절 C366 ~ C371)을 화면으로 본다.
// 링크와 코드는 실행 때 만들고, 집 이름과 아이 이름은 지어낸 값이다.
import { randomBytes } from "node:crypto";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { eq, sql } from "drizzle-orm";
import {
  FAMILY_CODE_RANDOM_BYTES,
  type FamilyCode,
  familyCodeLookup,
  makeFamilyCode,
  recoveryCodeLookup,
} from "../../src/core/family/code";
import {
  CONSENT_CHECKS,
  CONSENT_TEXT,
  CONSENT_VERSION,
} from "../../src/core/family/consent";
import { HOME_FAMILY_ID } from "../../src/core/family/home";
import { inviteLink, pinResetLink } from "../../src/core/family/link";
import { SELF_TEXT, SETUP_TEXT } from "../../src/core/family/setup-text";
import {
  FAMILY_SELF_TEXT,
  OWN_CODE_MESSAGE,
  PAUSED_TEXT,
} from "../../src/core/family/text";
import { DOOR_TEXT } from "../../src/core/parent/text/door";
import { AVATARS, TOPIC_BUNDLES } from "../../src/core/profile/start";
import { profiles } from "../../src/db/schema/learning";
import {
  families,
  familyConsents,
  parentAuth,
} from "../../src/db/schema/operations";
import { closeE2eDb, e2eDb, resetHousehold } from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold, randomPin } from "./household";
import { PHOTOS_DIR, PHOTOS_ENV } from "./photos";

const GUEST = "바다네";
const GUEST_CHILD = "나래";
const SIZES = {
  ipad: { width: 1180, height: 820 },
  phone: { width: 390, height: 844 },
} as const;
/** 부모가 누르는 것의 가장 작은 크기(정본 03). */
const MIN_TARGET_PX = 44;
const MS_PER_HOUR = 3_600_000;

let link: FamilyCode;
let guest = "";

const newCode = () =>
  makeFamilyCode(new Uint8Array(randomBytes(FAMILY_CODE_RANDOM_BYTES)));
const plainCode = () => randomBytes(4).toString("hex");
const keyMaterial = () => process.env.E2E_ACCESS_CODE_HASH ?? "";

test.use({ viewport: SIZES.ipad });
test.beforeAll(async () => {
  // 앱 전체에 PIN 하나이던 색인이다. 다른 집이 시작하기 전에 마이그레이션 B 가 없앤다
  await e2eDb().execute(sql`DROP INDEX IF EXISTS parent_auth_one_pin_unique`);
});
const clear = async () => {
  await resetHousehold();
  await e2eDb().delete(families).where(eq(families.isHome, false));
  await e2eDb()
    .update(families)
    .set({ keptRecoveryLookup: null, recoveryLookup: null });
};
test.beforeEach(async () => {
  await clear();
  link = newCode();
  const [row] = await e2eDb()
    .insert(families)
    .values({
      label: GUEST,
      status: "invited",
      codeLookup: await familyCodeLookup(link, keyMaterial()),
      inviteExpiresAt: new Date(Date.now() + MS_PER_HOUR),
      createdAt: new Date(),
    })
    .returning({ id: families.id });
  guest = row?.id ?? "";
});
test.afterAll(async () => {
  // 뒤의 시험 파일은 집이 하나라고 본다
  await clear();
  await closeE2eDb();
});

// ── 재료 ──

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const pinInput = (page: Page) =>
  page.getByLabel(DOOR_TEXT.pin, { exact: true });
const stepIs = (page: Page, step: string) =>
  expect(
    page.locator(`[data-welcome-step="${step}"][data-hydrated]`),
  ).toHaveCount(1);
const line = (page: Page, id: string) =>
  page.locator(`[data-family-line="${id}"]`);
const shownCode = async (page: Page) =>
  (await page.locator("[data-recovery-code]").innerText()).trim();

/** 쿠키가 없는 새 기기. */
async function newDevice(
  browser: Browser,
  baseURL: string | undefined,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL, viewport: SIZES.ipad });
  return { context, page: await context.newPage() };
}

/** 두 너비에서 옆으로 넘치지 않고 누르는 것이 충분히 큰지 보고, 켜 두었으면 그림을 남긴다. */
async function look(page: Page, name: string): Promise<void> {
  for (const [size, viewport] of Object.entries(SIZES)) {
    await page.setViewportSize(viewport);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => resolve(0))),
    );
    const { over, small } = await page.evaluate((min) => {
      const root = document.documentElement;
      return {
        over: root.scrollWidth - root.clientWidth,
        small: [
          ...document.querySelectorAll<HTMLElement>(
            "main button, main a, main label:has([type=checkbox])",
          ),
        ]
          .map((el) => ({ el, box: el.getBoundingClientRect() }))
          .filter(({ box }) => box.height > 0 && box.height < min)
          .map(({ el }) => el.innerText),
      };
    }, MIN_TARGET_PX);
    expect(over, `${name} ${size}`).toBeLessThanOrEqual(0);
    expect(small, `${name} ${size}`).toEqual([]);
    if (process.env[PHOTOS_ENV])
      await page.screenshot({
        path: `${PHOTOS_DIR}/family-welcome-${name}-${size}.png`,
        fullPage: true,
      });
  }
  await page.setViewportSize(SIZES.ipad);
}

/** 링크를 열고 집 이름에 '네'를 눌러 처음 시작 화면까지 온다. */
async function openInvite(
  page: Page,
  baseURL: string | undefined,
  askPhoto?: string,
) {
  await page.goto(inviteLink(baseURL ?? "", link));
  await expect(page.getByRole("heading", { level: 1 })).toContainText(GUEST);
  if (askPhoto) await look(page, askPhoto);
  await button(page, "네").click();
  await page.waitForURL((url) => url.pathname === "/welcome");
  await stepIs(page, "consent");
}
async function agree(page: Page) {
  for (const { label } of CONSENT_CHECKS) await page.getByLabel(label).check();
  await button(page, CONSENT_TEXT.start).click();
  await stepIs(page, "pin");
}
async function choosePin(page: Page, pin: string) {
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  await page.getByLabel("한 번 더 넣어 주세요").fill(pin);
  await button(page, "다음").click();
  await stepIs(page, "recovery");
}
async function makeChild(page: Page) {
  const step = page.locator("[data-first-run-step]");
  const next = button(page, "다음");
  await expect(
    page.locator('[data-first-run-step="name"][data-hydrated]'),
  ).toHaveCount(1);
  await page.getByLabel("홈에 보일 이름(한글)").fill(GUEST_CHILD);
  await next.click();
  await button(page, AVATARS[1].label).click();
  await next.click();
  await button(page, "알아요").click();
  await next.click();
  await button(page, TOPIC_BUNDLES[0].label).click();
  await next.click();
  await expect(step).toHaveAttribute("data-first-run-step", "level");
  await next.click();
  await expect(step).toHaveAttribute("data-first-run-step", "mic");
  await next.click();
  await button(page, "아이에게 넘기기").click();
  await page.waitForURL((url) => url.pathname === "/");
}
async function openParent(page: Page, pin: string) {
  await page.goto("/parent");
  await enterPin(page, pin);
}
async function enterPin(page: Page, pin: string) {
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await pinInput(page).fill(pin);
  await button(page, DOOR_TEXT.open).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
}
/** 새 PIN 두 칸을 채우고 바꾼다. */
async function resetTo(page: Page, pin: string) {
  await page.getByLabel(DOOR_TEXT.newPin, { exact: true }).fill(pin);
  await page.getByLabel(DOOR_TEXT.newPinAgain, { exact: true }).fill(pin);
  await button(page, DOOR_TEXT.changePin).click();
}
const giveResetLink = async (familyId: string, hours = 1) => {
  const code = newCode();
  await e2eDb()
    .update(families)
    .set({
      recoveryLookup: await recoveryCodeLookup(code, keyMaterial()),
      recoveryExpiresAt: new Date(Date.now() + hours * MS_PER_HOUR),
    })
    .where(eq(families.id, familyId));
  return code;
};

// ── 처음 시작 ──

test("초대 링크를 열면 안내와 동의, PIN, 복구 코드, 자기 코드, 아이 만들기로 한 화면씩 이어지고, 다음에는 자기 코드로 들어온다", async ({
  browser,
  baseURL,
}) => {
  test.slow();
  const { context, page } = await newDevice(browser, baseURL);
  const pin = randomPin();
  await openInvite(page, baseURL, "0-ask");
  // 두 칸에 모두 표시해야 넘어간다
  const start = button(page, CONSENT_TEXT.start);
  await expect(start).toBeDisabled();
  await look(page, "1-consent");
  await page.getByLabel(CONSENT_CHECKS[0].label).check();
  await expect(start).toBeDisabled();
  await agree(page);
  await look(page, "2-pin");
  await choosePin(page, pin);
  const recovery = await shownCode(page);
  expect(recovery.length).toBeGreaterThan(10);
  await look(page, "3-recovery");
  // 주소와 이 기기의 저장소에는 남지 않는다
  const kept = await page.evaluate(() =>
    JSON.stringify([location.href, { ...localStorage }, { ...sessionStorage }]),
  );
  expect(kept).not.toContain(recovery);
  await button(page, SETUP_TEXT.noted).click();

  await stepIs(page, "own-code");
  await expect(page.getByText(recovery)).toHaveCount(0);
  const save = button(page, SETUP_TEXT.codeSave);
  const field = page.getByLabel(SETUP_TEXT.codeLabel);
  await field.fill("ab12");
  await save.click();
  await expect(page.getByRole("status")).toHaveText(OWN_CODE_MESSAGE.invalid);
  await look(page, "4-own-code");
  const code = plainCode();
  await field.fill(code);
  await save.dblclick();
  await page.waitForURL((url) => url.pathname === "/first-run");
  await makeChild(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    GUEST_CHILD,
  );
  const children = await e2eDb().select().from(profiles);
  expect(children.map(({ familyId }) => familyId)).toEqual([guest]);

  // 다른 기기: 링크는 더 통하지 않고 자기 코드로 들어온다
  const other = await newDevice(browser, baseURL);
  await other.page.goto(inviteLink(baseURL ?? "", link));
  await expect(other.page.getByRole("status")).toContainText(
    "가족 코드를 정했다면 아래 칸에 넣어 주세요",
  );
  // 어느 집의 링크였는지는 알리지 않는다
  await expect(other.page.getByText(GUEST)).toHaveCount(0);
  await look(other.page, "0-used-link");
  await other.page.goto("/");
  await look(other.page, "0-code");
  // 이미 쓴 링크를 연 그 화면에서 바로 자기 코드를 넣는다
  await other.page.goto(inviteLink(baseURL ?? "", link));
  await expect(other.page.getByRole("status")).toContainText("가족 코드");
  await other.page.getByLabel("가족 코드").fill(code);
  await button(other.page, "들어가기").click();
  await button(other.page, "네").click();
  await expect(other.page.getByRole("heading", { level: 1 })).toContainText(
    GUEST_CHILD,
  );
  await other.context.close();

  // PIN 과 복구 코드를 모두 잃은 때에 할 일도 알린다
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await button(page, DOOR_TEXT.forgot).click();
  await expect(page.getByText(SELF_TEXT.noRecoveryCode)).toBeVisible();
  await look(page, "8-recover-guest");

  // 멈춘 집
  await e2eDb()
    .update(families)
    .set({ status: "paused" })
    .where(eq(families.id, guest));
  expect((await page.goto("/"))?.status()).toBe(403);
  await expect(page.getByText(PAUSED_TEXT.parentNote)).toBeVisible();
  await look(page, "0-paused");
  await context.close();
});

test("중간에 닫았다가 다시 열면 멈춘 자리에서 이어지고, 적지 못한 복구 코드는 PIN 을 넣어 새로 만든다", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await newDevice(browser, baseURL);
  const pin = randomPin();
  await openInvite(page, baseURL);
  await agree(page);
  await page.goto("/");
  await stepIs(page, "pin");
  await choosePin(page, pin);
  const lost = await shownCode(page);

  // 같은 링크로 들어온 다른 기기에서는 새로 만들 수 없다
  const other = await newDevice(browser, baseURL);
  await other.page.goto(inviteLink(baseURL ?? "", link));
  await button(other.page, "네").click();
  await stepIs(other.page, "recovery-check");
  await expect(other.page.getByText(SETUP_TEXT.checkElsewhere)).toBeVisible();
  await expect(button(other.page, SETUP_TEXT.remake)).toHaveCount(0);
  await look(other.page, "5-recovery-elsewhere");
  await other.context.close();

  await page.goto("/");
  await stepIs(page, "recovery-check");
  await look(page, "5-recovery-check");
  const pinField = page.getByLabel("PIN", { exact: true });
  await pinField.fill(`${(Number(pin[0]) + 1) % 10}${pin.slice(1)}`);
  await button(page, SETUP_TEXT.remake).click();
  await expect(page.getByRole("status")).toHaveText(SETUP_TEXT.pinWrong);
  await pinField.fill(pin);
  await button(page, SETUP_TEXT.remake).click();
  await stepIs(page, "recovery");
  expect(await shownCode(page)).not.toBe(lost);
  await button(page, SETUP_TEXT.noted).click();
  await page.getByLabel(SETUP_TEXT.codeLabel).fill(plainCode());
  await button(page, SETUP_TEXT.codeSave).click();
  await page.waitForURL((url) => url.pathname === "/first-run");

  await page.goto("/");
  await page.waitForURL((url) => url.pathname === "/first-run");
  await expect(page.locator('[data-first-run-step="name"]')).toHaveCount(1);
  await context.close();
});

// ── PIN 다시 정하기 ──

test("PIN 다시 정하기 링크를 열면 새 PIN 만 묻고 새 복구 코드를 한 번 보인다. 이미 쓴 링크는 통하지 않는다", async ({
  page,
  baseURL,
}) => {
  await insertHousehold();
  const reset = pinResetLink(
    baseURL ?? "",
    await giveResetLink(HOME_FAMILY_ID),
  );
  const pin = randomPin();
  await page.goto(reset);
  await expect(page.getByText(DOOR_TEXT.recoveryTitle)).toBeVisible();
  await expect(page.getByLabel(DOOR_TEXT.recoveryCode)).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe("");
  await look(page, "6-pin-link");
  await resetTo(page, pin);
  await expect(page.locator("[data-recovery-code]")).toBeVisible();
  const recovery = await shownCode(page);
  await look(page, "7-new-recovery");
  await button(page, SELF_TEXT.noted).click();
  await expect(page.getByText(recovery)).toHaveCount(0);
  await enterPin(page, pin);
  // 쪽을 다시 그린 뒤에도 링크의 값이 주소에 되살아나지 않는다
  expect(new URL(page.url()).hash).toBe("");
  await expect(page.locator("[data-family-notice]")).toHaveCount(0);

  // 열려 있는 부모 화면에서 이미 쓴 링크를 열어도 PIN 은 바뀌지 않고, 그만두면 원래 화면이 나온다
  await page.goto("/parent/settings");
  await page.goto(reset);
  await resetTo(page, randomPin());
  await expect(page.getByText(SELF_TEXT.linkFailed)).toBeVisible();
  await button(page, DOOR_TEXT.back).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
});

test("들어와 있지 않은 기기에서 PIN 링크를 열면 값을 주소에서 지우고, 가족 코드로 들어온 뒤 PIN 다시 정하기로 이어진다", async ({
  browser,
  baseURL,
}) => {
  await insertHousehold();
  const value = await giveResetLink(HOME_FAMILY_ID);
  const { context, page } = await newDevice(browser, baseURL);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await page.goto(pinResetLink(baseURL ?? "", value));
  const field = page.getByLabel("가족 코드");
  await expect(field).toBeVisible();
  await expect.poll(() => new URL(page.url()).hash).toBe("");
  // 다른 집의 코드를 넣어 '아니요'를 눌러도 링크를 잊지 않는다
  await field.fill(link);
  await button(page, "들어가기").click();
  await button(page, "아니요").click();
  // 요청자의 집은 환경 변수의 코드라 이름을 묻지 않는다
  await field.fill(process.env.E2E_ACCESS_CODE ?? "");
  await button(page, "들어가기").click();
  await expect(page.getByText(DOOR_TEXT.recoveryTitle)).toBeVisible();
  await expect(page.getByLabel(DOOR_TEXT.recoveryCode)).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).hash).toBe("");
  const pin = randomPin();
  await resetTo(page, pin);
  await expect(page.locator("[data-recovery-code]")).toBeVisible();
  // 값은 서버로 가는 주소에도, 기기의 저장소에도 없다
  const kept = await page.evaluate(() =>
    JSON.stringify([location.href, { ...localStorage }, { ...sessionStorage }]),
  );
  expect(kept).not.toContain(value);
  expect(asked.filter((url) => url.split("#")[0]?.includes(value))).toEqual([]);
  await button(page, SELF_TEXT.noted).click();
  await enterPin(page, pin);
  await context.close();
});

test("부모 화면이 열려 있는 기기에서 링크로 PIN 을 바꿔도 새 복구 코드를 적을 때까지 보이고, 그 뒤 PIN 화면이 나온다", async ({
  page,
  baseURL,
}) => {
  const { pin } = await insertHousehold();
  await openParent(page, pin);
  await page.goto("/parent/settings");
  const code = await giveResetLink(HOME_FAMILY_ID);
  await page.goto(pinResetLink(baseURL ?? "", code));
  const next = randomPin();
  await resetTo(page, next);
  await expect(page.locator("[data-recovery-code]")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator("[data-recovery-code]")).toBeVisible();
  await button(page, SELF_TEXT.noted).click();
  await enterPin(page, next);
});

test("여러 번 틀려 잠긴 때에도 복구 코드로 PIN 을 다시 정한다", async ({
  page,
}) => {
  const { pin } = await insertHousehold();
  await openParent(page, pin);
  await page.goto("/parent/settings");
  const recovery = await makeRecovery(page, pin);
  await e2eDb()
    .update(parentAuth)
    .set({ lockedUntil: new Date(Date.now() + MS_PER_HOUR) });
  await page.context().clearCookies({ name: "momo_parent" });
  await page.goto("/parent");
  await expect(page.getByRole("status")).toHaveText(/까지 잠김$/);
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await button(page, DOOR_TEXT.forgot).click();
  await page.getByLabel(DOOR_TEXT.recoveryCode).fill(recovery.toLowerCase());
  // 요청자의 집에는 부탁할 분이 없다
  await expect(page.getByText(SELF_TEXT.noRecoveryCode)).toHaveCount(0);
  await look(page, "8-recover");
  const next = randomPin();
  await resetTo(page, next);
  await expect(page.locator("[data-recovery-code]")).toBeVisible();
  await button(page, SELF_TEXT.noted).click();
  await enterPin(page, next);
});

// ── 설정의 '우리 가족' 칸 ──

/** 설정에서 복구 코드를 만들어 그 값을 준다. 보이는 채로 둔다. */
async function makeRecovery(page: Page, pin: string): Promise<string> {
  await expect(page.locator("[data-recovery-line][data-hydrated]")).toHaveCount(
    1,
  );
  const recovery = line(page, "recovery");
  await recovery.getByRole("button").click();
  await recovery.getByLabel(SELF_TEXT.pinField).fill(pin);
  await recovery.getByRole("button").first().click();
  await expect(recovery.locator("[data-recovery-code]")).toBeVisible();
  return shownCode(page);
}

test("요청자의 집: 복구 코드가 없으면 학습 현황에 한 줄이 나오고, 설정에서 만들면 사라진다. 지우기와 동의는 묻지 않는다", async ({
  page,
}) => {
  const { pin } = await insertHousehold();
  await openParent(page, pin);
  const notice = page.locator('[data-family-notice="recovery"]');
  await expect(notice).toContainText(SELF_TEXT.noRecoveryLine);
  await look(page, "9-home-line");
  await notice.getByRole("link").click();
  await expect(page.locator('[data-parent-tab="settings"]')).toHaveCount(1);
  await expect(line(page, "recovery")).toContainText(SELF_TEXT.recoveryNone);
  await expect(line(page, "erase")).toHaveCount(0);
  const recovery = await makeRecovery(page, pin);
  await look(page, "10-settings-recovery");
  await button(page, SELF_TEXT.noted).click();
  await expect(page.getByText(recovery)).toHaveCount(0);
  await expect(line(page, "recovery")).toContainText(SELF_TEXT.recoveryMade);
  await line(page, "notice").getByRole("link").click();
  await expect(page).toHaveURL(/\/parent\/notice$/);
  await expect(page.getByText(CONSENT_TEXT.title)).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await look(page, "11-notice");
  await page.goto("/parent");
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
  await expect(notice).toHaveCount(0);
});

test("초대받은 집: 설정에서 코드를 바꾸면 이 기기는 남고 다른 기기는 나가며, 안내가 바뀌면 부모 화면에서 다시 동의한다", async ({
  browser,
  baseURL,
}) => {
  test.slow();
  const { context, page } = await newDevice(browser, baseURL);
  const pin = randomPin();
  await openInvite(page, baseURL);
  await agree(page);
  await choosePin(page, pin);
  await button(page, SETUP_TEXT.noted).click();
  await page.getByLabel(SETUP_TEXT.codeLabel).fill(plainCode());
  await button(page, SETUP_TEXT.codeSave).click();
  await page.waitForURL((url) => url.pathname === "/first-run");
  await makeChild(page);
  // 같은 쿠키를 가진 다른 기기
  const other = await newDevice(browser, baseURL);
  await other.context.addCookies(await context.cookies());

  await openParent(page, pin);
  await page.goto("/parent/settings");
  await expect(page.locator("[data-own-code][data-hydrated]")).toHaveCount(1);
  const code = line(page, "code");
  await code.getByRole("button").click();
  // 저장하기 전에 다른 기기가 나간다는 것을 알린다
  await expect(code).toContainText(SELF_TEXT.codeWarn);
  await look(page, "12-family-self");
  const field = code.getByLabel(SELF_TEXT.codeField);
  await field.fill("abc");
  await code.getByRole("button", { name: SELF_TEXT.codeSave }).click();
  await expect(code.getByRole("status")).toHaveText(
    SELF_TEXT.codeFailed.invalid,
  );
  const next = plainCode();
  await field.fill(next);
  await code.getByRole("button", { name: SELF_TEXT.codeSave }).dblclick();
  await expect(code.getByRole("status")).toHaveText(SELF_TEXT.codeChanged);
  expect((await other.page.goto("/"))?.status()).toBe(401);
  await other.page.getByLabel("가족 코드").fill(next);
  await button(other.page, "들어가기").click();
  await expect(other.page.getByRole("heading", { level: 1 })).toContainText(
    GUEST,
  );
  await other.context.close();

  await e2eDb()
    .update(familyConsents)
    .set({ noticeVersion: CONSENT_VERSION - 1 })
    .where(eq(familyConsents.familyId, guest));
  await page.goto("/parent");
  const notice = page.locator('[data-family-notice="consent"]');
  await expect(notice).toContainText(SELF_TEXT.noticeLine);
  await notice.getByRole("link").click();
  await expect(page.getByText(CONSENT_TEXT.again)).toBeVisible();
  await look(page, "13-agree-again");
  for (const { label } of CONSENT_CHECKS) await page.getByLabel(label).check();
  await button(page, CONSENT_TEXT.agree).click();
  await expect(page.getByText(CONSENT_TEXT.again)).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.goto("/parent/settings");
  await expect(page.getByText(FAMILY_SELF_TEXT.erase)).toBeVisible();
  await context.close();
});
