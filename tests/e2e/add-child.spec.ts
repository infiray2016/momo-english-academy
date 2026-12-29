// 아이 더하기(여러 자녀 spec 설계 5 · 그림 2, AC-K7, 13절 C356): PIN 을 연 부모가 다섯 화면으로 아이를 더하고 설정으로 돌아가거나 이 기기에서 바로 시작한다.
// 거절하는 때(같은 이름 · 쓰는 색 · 다 참 · 세션 없음)와 답이 끊긴 뒤 다시 눌러도 한 명인 것을 본다. 이름은 지어낸 값이다.
import type { Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { DOOR_TEXT } from "../../src/core/parent/text/door";
import { TOPIC_BUNDLES } from "../../src/core/profile/start";
import { INPUT_VERSION } from "../../src/core/session/attempt";
import { lessons } from "../../src/db/schema/content";
import { attempts, profiles } from "../../src/db/schema/learning";
import { parentAuth } from "../../src/db/schema/operations";
import { ATTEMPT_QUEUE_KEY } from "../../src/lib/attempt-queue";
import { childContrastProblems, childSizeProblems } from "./child-size";
import {
  closeE2eDb,
  countRows,
  e2eDb,
  resetHousehold,
  withHouseholdSetting,
} from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";
import { openLessonSession } from "./lessons";
import { PHOTOS_DIR, PHOTOS_ENV, photo } from "./photos";
import { insertSibling } from "./siblings";

const T = {
  title: "아이 더하기",
  displayName: "홈에 보일 이름(한글)",
  englishName: "영어 이름(로마자)",
  sameName: "같은 이름이 있어요. 다르게 적어 주세요",
  taken: "노랑 · 첫째",
  next: "다음",
  back: "이전",
  cancel: "취소",
  done: "아이를 더했어요",
  failed: "지금은 저장할 수 없어요. 잠시 뒤에 다시 해 주세요",
  toSettings: "설정으로 돌아가기",
  startHere: "이 기기에서 바로 시작",
} as const;
const PATH = "/parent/children/new";
/** 휴대폰 너비(그림의 390). */
const PHONE = { width: 390, height: 844 } as const;
const TABLET = { width: 820, height: 1180 } as const;

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

const step = (page: Page, name: string) =>
  page.locator(`[data-add-child="${name}"][data-hydrated]`);
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const next = (page: Page) => button(page, T.next);
const board = (page: Page, name: string) =>
  page.getByRole("heading", { name: `${name}의 공부 보드` });

const firstChild = () =>
  insertHousehold({
    displayName: "첫째",
    englishName: "Hana",
    avatar: "yellow",
    startLevels: { reading: 1 },
  });

const childCookie = async (page: Page) =>
  (await page.context().cookies())
    .find(({ name }) => name === "momo_child")
    ?.value.split(".")[0];

/** 첫째가 쓰던 기기: 홈을 열어 이 기기에 첫째가 적힌 뒤까지 기다린다. */
async function openAsFirst(page: Page, profileId: string) {
  await page.goto("/");
  await expect(board(page, "첫째")).toBeVisible();
  await expect.poll(() => childCookie(page)).toBe(profileId);
}

async function openDoor(page: Page, pin: string) {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await button(page, DOOR_TEXT.open).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
}

/** 이름 화면부터 시작 단계 화면까지 지난다. each 는 화면마다 부른다. */
async function fillToLevel(
  page: Page,
  name = "둘째",
  each: (step: string) => Promise<void> = async () => {},
) {
  await expect(step(page, "name")).toHaveCount(1);
  await page.getByLabel(T.displayName).fill(name);
  await each("name");
  await next(page).click();
  await expect(step(page, "avatar")).toHaveCount(1);
  await button(page, "하늘").click();
  await each("avatar");
  await next(page).click();
  await button(page, "알아요").click();
  await each("alphabet");
  await next(page).click();
  await button(page, TOPIC_BUNDLES[0].label).click();
  await each("topic");
  await next(page).click();
  await expect(step(page, "level")).toHaveCount(1);
  await each("level");
}

/** 그림 셋(가로 · 세로 · 휴대폰)을 찍고, 셋 모두에서 글 크기 · 누르는 곳 · 가로 넘침 · 대비를 본다. */
async function look(page: Page, name: string) {
  await photo(page, `add-child-${name}`);
  for (const size of [PHONE, { width: 1180, height: 820 }, TABLET]) {
    await page.setViewportSize(size);
    // 쪽의 넘침은 바탕이 가리므로, 글이 제 칸 밖으로 나오지 않는지를 따로 본다
    expect(
      await page.locator("section, section button").evaluateAll((boxes) =>
        boxes.flatMap((box) => {
          const { left, right } = box.getBoundingClientRect();
          const words = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
          const out: string[] = [];
          for (let at = words.nextNode(); at; at = words.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(at);
            const text = range.getBoundingClientRect();
            if (text.width > 1 && (text.left < left || text.right > right))
              out.push(at.textContent ?? "");
          }
          return out;
        }),
      ),
      `${name} ${size.width} 넘침`,
    ).toEqual([]);
    expect(await childSizeProblems(page), `${name} ${size.width}`).toEqual([]);
    expect(await childContrastProblems(page), name).toEqual([]);
    if (size === PHONE && process.env[PHOTOS_ENV])
      await page.screenshot({
        path: `${PHOTOS_DIR}/add-child-${name}-phone.png`,
        fullPage: true,
      });
  }
}

test("AC-K7 부모가 다섯 화면으로 아이를 더하고 설정으로 돌아간다. PIN · 마이크 화면이 없고, 이 기기의 아이는 그대로다", async ({
  page,
}) => {
  const { pin, profileId } = await firstChild();
  await openAsFirst(page, profileId);
  await openDoor(page, pin);
  await page.goto(PATH);
  await expect(page.getByText(T.title, { exact: true })).toBeVisible();
  const seen: string[] = [];
  await fillToLevel(page, "둘째", async (name) => {
    seen.push(name);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await look(page, name);
  });
  expect(seen).toEqual(["name", "avatar", "alphabet", "topic", "level"]);
  // 이전으로 돌아가도 고른 값이 남는다
  await button(page, T.back).click();
  await expect(button(page, TOPIC_BUNDLES[0].label)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await next(page).click();
  expect(await countRows(profiles)).toBe(1);
  await button(page, T.title).dblclick();
  await expect(step(page, "done")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(T.done);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await look(page, "done");
  expect(await countRows(profiles)).toBe(2);
  await page.getByRole("link", { name: T.toSettings }).click();
  await expect(page.locator('[data-parent-tab="settings"]')).toHaveCount(1);
  // 이 기기의 아이는 첫째 그대로다
  expect(await childCookie(page)).toBe(profileId);
  await button(page, DOOR_TEXT.toChild).click();
  await expect(board(page, "첫째")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "사람 바꾸기", exact: true }),
  ).toBeVisible();
});

test("AC-K7 '이 기기에서 바로 시작': 첫째의 남은 답을 먼저 보내고 부모 화면을 닫은 뒤 새 아이의 홈을 연다", async ({
  page,
}) => {
  const { pin, profileId } = await firstChild();
  const [lesson] = await e2eDb()
    .select()
    .from(lessons)
    .where(and(eq(lessons.area, "reading"), eq(lessons.level, 1)))
    .limit(1);
  if (!lesson) throw new Error("수업 없음");
  const sessionId = await openLessonSession(profileId, lesson);
  await openAsFirst(page, profileId);
  await openDoor(page, pin);
  await page.goto(PATH);
  await fillToLevel(page);
  await button(page, T.title).click();
  await expect(step(page, "done")).toHaveCount(1);
  // 아이가 한 명일 때 낸 답에는 아이 표시가 없다
  await page.evaluate(
    ([key, session, v]) =>
      localStorage.setItem(
        String(key),
        JSON.stringify({
          items: [
            {
              clientAttemptId: crypto.randomUUID(),
              sessionId: session,
              activityNo: 1,
              input: { v, kind: "preview", step: "final", shownWords: [] },
            },
          ],
        }),
      ),
    [ATTEMPT_QUEUE_KEY, sessionId, INPUT_VERSION] as const,
  );
  const documents: string[] = [];
  page.on("request", (r) => {
    if (r.isNavigationRequest()) documents.push(new URL(r.url()).pathname);
  });
  await button(page, T.startHere).dblclick();
  await expect(board(page, "둘째")).toBeVisible();
  // 홈이 한 번만, 문서째 열렸다(PIN 화면을 거치지 않음)
  expect(documents).toEqual(["/"]);
  expect(await countRows(attempts, eq(attempts.sessionId, sessionId))).toBe(1);
  // 다시 열어도 새 아이이고, 부모 화면은 PIN 을 묻는다
  await page.reload();
  await expect(board(page, "둘째")).toBeVisible();
  await page.goto(PATH);
  await expect(page).toHaveURL(/\/parent$/);
  await expect(page.locator("[data-pin-form]")).toHaveCount(1);
});

test("AC-K7 같은 이름과 다른 아이가 쓰는 색은 고를 수 없고, 그 사이 같은 아이가 생겼으면 이름 화면으로 돌아간다", async ({
  page,
}) => {
  const { pin } = await firstChild();
  await openDoor(page, pin);
  await page.goto(PATH);
  await expect(step(page, "name")).toHaveCount(1);
  await page.getByLabel(T.displayName).fill("첫 째");
  await expect(page.getByRole("status").first()).toHaveText(T.sameName);
  await expect(next(page)).toBeDisabled();
  await look(page, "same-name");
  await page.getByLabel(T.displayName).fill("둘째");
  await expect(page.getByText(T.sameName)).toHaveCount(0);
  await next(page).click();
  await expect(button(page, T.taken)).toBeDisabled();
  await button(page, T.back).click();
  await fillToLevel(page);
  // 그 사이 다른 기기에서 같은 이름의 아이가 더해졌다(도우미가 새로 정한 PIN 은 되돌려 부모 세션을 그대로 둔다)
  const pinRows = await e2eDb().select().from(parentAuth);
  await insertSibling({
    displayName: "둘째",
    englishName: "Duri",
    avatar: "sky",
  });
  await e2eDb().delete(parentAuth);
  await e2eDb().insert(parentAuth).values(pinRows);
  await button(page, T.title).click();
  await expect(step(page, "name")).toHaveCount(1);
  await expect(page.getByRole("status").first()).toHaveText(T.sameName);
  // 이름을 고치면 이제 쓰는 색이 된 하늘을 다시 고르게 한다
  await page.getByLabel(T.displayName).fill("셋째");
  await next(page).click();
  await expect(button(page, "하늘 · 둘째")).toBeDisabled();
  await expect(next(page)).toBeDisabled();
  await look(page, "avatar-taken");
  await button(page, "분홍").click();
  for (let i = 0; i < 3; i += 1) await next(page).click();
  await button(page, T.title).click();
  await expect(step(page, "done")).toHaveCount(1);
  expect(await countRows(profiles)).toBe(3);
});

test("AC-K7 저장은 됐는데 답이 끊기면 안내가 보이고, 다시 눌러도 아이는 한 명만 더해진다", async ({
  page,
}) => {
  const { pin } = await firstChild();
  await openDoor(page, pin);
  await page.goto(PATH);
  await fillToLevel(page);
  await page.route(`**${PATH}`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    return route.abort();
  });
  await button(page, T.title).click();
  await expect(page.getByRole("status")).toHaveText(T.failed);
  expect(await countRows(profiles)).toBe(2);
  await page.unroute(`**${PATH}`);
  await button(page, T.title).click();
  await expect(step(page, "done")).toHaveCount(1);
  expect(await countRows(profiles)).toBe(2);
});

test("AC-K7 부모 세션이 없으면 PIN 화면으로 가고, 집에 아이가 다 찼으면 안내와 돌아가는 단추만 있다. 취소는 설정으로 간다", async ({
  page,
}) => {
  const { pin } = await firstChild();
  await page.goto(PATH);
  await expect(page).toHaveURL(/\/parent$/);
  await openDoor(page, pin);
  await page.goto(PATH);
  await expect(step(page, "name")).toHaveCount(1);
  await page.getByRole("link", { name: T.cancel }).click();
  await expect(page.locator('[data-parent-tab="settings"]')).toHaveCount(1);
  await withHouseholdSetting("profile.max_count", 1, async () => {
    await page.goto(PATH);
    await expect(step(page, "full")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "아이는 1명까지 쓸 수 있어요",
    );
    await expect(page.locator("input")).toHaveCount(0);
    await look(page, "full");
    await page.getByRole("link", { name: T.toSettings }).click();
    await expect(page.locator('[data-parent-tab="settings"]')).toHaveCount(1);
  });
});
