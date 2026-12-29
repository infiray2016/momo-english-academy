// 설정 탭의 '목소리' 칸(13절 C362)을 화면으로 본다: 고르고 듣고 저장한 뒤 다시 열어도 그대로인지, 듣는 중에 칸 밖을 누르면 멈추는지, 세 크기에서 옆으로
// 넘치지 않고 단추가 손가락 크기인지. 소리와 끝점은 가짜다. 이름은 지어낸 값이다.
import type { Page } from "@playwright/test";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import { SETTINGS_TEXT } from "../../src/core/parent/text/settings";
import { VOICE_SPEED_TEXT, VOICE_TEXT } from "../../src/core/parent/text/voice";
import {
  FAKE_AUDIO_DEFAULTS,
  installFakeAudio,
} from "../../src/lib/tts/fake-audio";
import { closeE2eDb, resetHousehold } from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";
import { PHOTOS_DIR, PHOTOS_ENV } from "./photos";
import { insertSibling } from "./siblings";
import { fakeAudioRecord } from "./tts";

const FIRST = "첫째";
const SECOND = "둘째";
const IPAD = { width: 1180, height: 820 };
const SIZES = {
  landscape: IPAD,
  portrait: { width: 820, height: 1180 },
  phone: { width: 390, height: 844 },
} as const;
const TOUCH = 44;

test.use({ viewport: IPAD });
test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

const voice = (page: Page) => page.locator("[data-voice-form][data-hydrated]");
const button = (page: Page, name: string) =>
  voice(page).getByRole("button", { name, exact: true });
const submit = (page: Page) =>
  button(page, `${VOICE_TEXT.title} ${SETTINGS_TEXT.change}`);
const listen = (page: Page, teacher = "미나") =>
  button(page, `${teacher} 목소리 ${VOICE_TEXT.listen}`);
const isPressed = (page: Page, name: string, pressed = true) =>
  expect(button(page, name)).toHaveAttribute("aria-pressed", String(pressed));

/** 가짜 소리 출력과 가짜 끝점. 받은 요청이 차례대로 쌓인다. */
async function installSample(
  page: Page,
  { durationMs, status = 200 }: { durationMs: number; status?: number },
) {
  await page.addInitScript(installFakeAudio, {
    ...FAKE_AUDIO_DEFAULTS,
    initial: "suspended" as const,
    durationMs,
  });
  const seen: Record<string, string>[] = [];
  await page.route("**/parent/voice-sample", async (route) => {
    seen.push(route.request().postDataJSON());
    await route.fulfill(
      status === 200
        ? { status, contentType: "audio/mpeg", body: Buffer.from([1, 2, 3]) }
        : { status, json: { t: "resting" } },
    );
  });
  return seen;
}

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
  await expect(voice(page)).toHaveCount(1);
}

/** 세 크기에서 옆으로 넘치지 않고 단추가 손가락 크기인지 보고, 사진을 남긴다. */
async function look(page: Page, name: string): Promise<void> {
  await page.waitForLoadState("networkidle");
  for (const [size, viewport] of Object.entries(SIZES)) {
    await page.setViewportSize(viewport);
    const { spill, small } = await voice(page).evaluate(
      (form, touch) => ({
        spill:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
        small: [...form.querySelectorAll("button")]
          .map((one) => one.getBoundingClientRect())
          .filter(({ width, height }) => width < touch || height < touch)
          .length,
      }),
      TOUCH,
    );
    expect([spill, small], `${name} ${size}`).toEqual([0, 0]);
    if (process.env[PHOTOS_ENV]) {
      await page.screenshot({
        path: `${PHOTOS_DIR}/parent-voice-${name}-${size}.png`,
        fullPage: true,
      });
      await voice(page).screenshot({
        path: `${PHOTOS_DIR}/parent-voice-${name}-${size}-card.png`,
      });
    }
  }
  await page.setViewportSize(IPAD);
}

for (const size of ["landscape", "phone"] as const)
  test(`목소리와 빠르기를 고르고 들어 본 뒤 '변경'을 누르면 다시 열어도 그대로이고, 다른 아이의 값은 바뀌지 않는다(${size})`, async ({
    page,
  }) => {
    const seen = await installSample(page, { durationMs: 200 });
    const { profileId } = await insertHousehold({
      displayName: FIRST,
      avatar: "yellow",
    });
    const { pin } = await insertSibling({
      displayName: SECOND,
      avatar: "sky",
    });
    await page.setViewportSize(SIZES[size]);
    await openSettings(page, pin);
    await isPressed(page, "미나 목소리 1");
    await isPressed(page, "리오 목소리 1");
    await isPressed(page, VOICE_SPEED_TEXT.normal);
    await expect(submit(page)).toBeDisabled();
    if (size === "landscape") await look(page, "first");

    await button(page, "미나 목소리 3").click();
    await button(page, VOICE_SPEED_TEXT.slow).click();
    await isPressed(page, "미나 목소리 1", false);
    // 저장하기 전에 고른 것으로 들린다
    await listen(page).click();
    await expect
      .poll(async () => (await fakeAudioRecord(page)).sounded)
      .toBe(2);
    await expect(listen(page)).toHaveAttribute("aria-pressed", "false");
    const ask = { teacher: "mina", voice: "aoede", speed: "slow" };
    expect(seen).toEqual([
      { ...ask, lang: "en", childId: profileId },
      { ...ask, lang: "ko", childId: profileId },
    ]);
    // 다 읽으면 소리 출력을 재운다
    expect((await fakeAudioRecord(page)).suspends).toBe(1);

    await submit(page).click();
    await expect(voice(page).getByRole("status")).toHaveText(
      SETTINGS_TEXT.changed,
    );
    await expect(submit(page)).toBeDisabled();
    await page.reload();
    await isPressed(page, "미나 목소리 3");
    await isPressed(page, "리오 목소리 1");
    await isPressed(page, VOICE_SPEED_TEXT.slow);

    await page
      .locator("[data-child-row]")
      .getByRole("button", { name: new RegExp(`^${SECOND}`) })
      .click();
    await isPressed(page, "미나 목소리 1");
    await isPressed(page, VOICE_SPEED_TEXT.normal);
  });

test("듣는 중에 다시 누르거나 다른 번호를 고르거나 칸 밖을 누르면 멈추고 소리 출력을 재운다", async ({
  page,
}) => {
  const seen = await installSample(page, { durationMs: 20_000 });
  const { pin } = await insertHousehold({ displayName: FIRST });
  await openSettings(page, pin);
  const playing = async () => (await fakeAudioRecord(page)).playing;
  const isListening = async () => {
    await expect(listen(page)).toHaveAttribute("aria-pressed", "true");
    await expect.poll(playing).toBe(1);
  };
  await listen(page).click();
  await isListening();
  await look(page, "listening");
  await listen(page).click();
  await expect(listen(page)).toHaveAttribute("aria-pressed", "false");
  expect(await playing()).toBe(0);

  await listen(page).click();
  await isListening();
  // 듣는 중에 다른 번호를 고르면 멈추고, 다시 누르면 새로 고른 것이 들린다
  await button(page, "미나 목소리 2").click();
  await expect(listen(page)).toHaveAttribute("aria-pressed", "false");
  expect(await playing()).toBe(0);
  await listen(page).click();
  await isListening();
  expect(seen.at(-1)).toMatchObject({ teacher: "mina", voice: "leda" });
  await page.getByRole("heading", { name: SETTINGS_TEXT.reading }).click();
  await expect(listen(page)).toHaveAttribute("aria-pressed", "false");
  expect(await playing()).toBe(0);
  expect((await fakeAudioRecord(page)).suspends).toBe(3);
});

test("소리를 받지 못하면 그 자리에서 알린다", async ({ page }) => {
  await installSample(page, { durationMs: 200, status: 503 });
  const { pin } = await insertHousehold({ displayName: FIRST });
  await openSettings(page, pin);
  await listen(page, "리오").click();
  await expect(voice(page).getByRole("status")).toHaveText(VOICE_TEXT.failed);
  await expect(listen(page, "리오")).toHaveAttribute("aria-pressed", "false");
  await look(page, "failed");
});
