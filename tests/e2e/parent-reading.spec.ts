// 부모 화면의 학습 기록에 보이는 AI 읽기 수업(정본 4절 '최근 기록' · AC-R21). 가짜 선생님과 수업을 실제로 걷다가 나와 기록을 보고, 돌아가 끝낸 뒤 다시 본다.
// 갈래의 규칙은 tests/unit/parent-reading-record.test.ts, 다른 아이의 수업을 거부하는 것은 tests/integration/parent-reading-record.test.ts 가 본다.
import type { Page } from "@playwright/test";
import { DOOR_TEXT } from "../../src/core/parent/text/door";
import {
  outcomeText,
  READING_RECORD_TEXT as TEXT,
} from "../../src/core/parent/text/reading-record";
import { USAGE_LEARNING_TEXT } from "../../src/core/parent/text/usage-learning";
import { closeE2eDb, resetHousehold } from "./db";
import { pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, test } from "./fixtures";
import { PHOTOS_DIR, PHOTOS_ENV } from "./photos";
import {
  DONE,
  dropTutorLessons,
  openKit,
  packOf,
  putReadingLevel,
  STORY_FILE,
  teacherRule,
  viewOf,
  withTutorHome,
} from "./tutor-kit";

const pack = packOf(STORY_FILE);
const CHECKS = ["c1", "c3"] as const;
const [c1, c3] = CHECKS.map((id) => {
  const item = pack.checks.find((c) => c.id === id);
  if (!item?.askEn) throw new Error(`영어 물음이 있는 문항이 아니다: ${id}`);
  return { ...item, askEn: item.askEn };
});
const QUESTION = "저는 Momo인데 고양이는 왜 하얘요?";
/** iPad 가로 · 세로와 휴대폰. 가로를 마지막에 두어 그 크기로 이어 간다. */
const SIZES = [
  { name: "phone", width: 390, height: 844 },
  { name: "portrait", width: 820, height: 1180 },
  { name: "landscape", width: 1180, height: 820 },
];
let undo = async () => {};

test.use({ viewport: viewOf(1180, 820) });
test.beforeAll(async () => {
  undo = await putReadingLevel(pack.level);
});
test.beforeEach(async () => {
  await resetHousehold();
  await resetFakeAi();
});
test.afterEach(async () => {
  await resetHousehold();
  await dropTutorLessons();
  await resetFakeAi();
});
test.afterAll(async () => {
  await undo();
  await closeE2eDb();
});

/** 세 크기에서 쪽이 옆으로 넘치지 않는지 보고, 청하면 그림을 남긴다. */
async function look(page: Page, scene: string) {
  for (const { name, ...size } of SIZES) {
    await page.setViewportSize(size);
    const over = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(over, `${scene} ${name}`).toBeLessThanOrEqual(0);
    if (process.env[PHOTOS_ENV])
      await page.screenshot({
        path: `${PHOTOS_DIR}/parent-reading/${scene}-${name}.png`,
        fullPage: true,
      });
  }
}
/** 기록 탭의 표. PIN 을 물으면 넣는다. */
async function openRecords(page: Page, pin: string) {
  await page.goto("/parent");
  const form = page.locator("[data-pin-form][data-hydrated]");
  const home = page.locator('[data-parent-tab="home"]');
  await expect(form.or(home)).toHaveCount(1);
  if (await form.count()) {
    await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
    await page
      .getByRole("button", { name: DOOR_TEXT.open, exact: true })
      .click();
    await expect(home).toHaveCount(1);
  }
  await page.goto("/parent/records");
  return page.getByRole("table", { name: USAGE_LEARNING_TEXT.records });
}

test("AC-R21 하던 수업과 끝낸 수업이 학습 기록에 한 줄로 있고, 열면 읽은 글 · 푼 문제 · 물은 것이 있다", async ({
  page,
  hasTouch,
}) => {
  test.setTimeout(180_000);
  await withTutorHome({ files: [STORY_FILE] }, async ({ pin }) => {
    await pushFakeAi([teacherRule({ file: STORY_FILE, checks: CHECKS })]);
    const kit = await openKit(page, {
      pack,
      name: "parent",
      isTouch: hasTouch,
      canHear: false,
    });
    const solve = async (item: typeof c1) => {
      expect((await kit.deskOf()).id).toBe(item.id);
      await kit.pick(item, false);
      await kit.send(item.id, () => kit.press(kit.button(DONE[item.kind])));
    };
    await kit.openLesson();
    const lessonUrl = page.url();
    await kit.send("계속해요", () => kit.press(kit.main()));
    await kit.sayTo(QUESTION);
    await solve(c1);

    // 하다가 나온 수업
    const table = await openRecords(page, pin);
    const row = table.getByRole("row").filter({ hasText: pack.titleKo });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("문제 1개");
    await expect(row).toContainText("진행 중");
    await expect(row).toContainText(QUESTION);
    await look(page, "list-going");
    await row.getByRole("link").click();
    await expect(page).toHaveURL(/\/parent\/records\/reading\/[0-9a-f-]+$/);
    const problems = page.getByRole("table", { name: TEXT.problems });
    await expect(problems).toContainText(c1.askEn);
    await expect(problems).not.toContainText(c3.askEn);
    await look(page, "going");

    // 돌아가 끝낸 수업
    await page.goto(lessonUrl);
    await page.waitForSelector('.live-shell[data-phase="child"]');
    await kit.settle();
    await solve(c3);
    await kit.checkSlip("마치는 쪽지");
    await kit.endBySlip();
    await openRecords(page, pin);
    await expect(row).toContainText("문제 2개");
    await expect(row).not.toContainText("진행 중");
    await look(page, "list-done");
    await row.getByRole("link").click();
    await expect(problems.getByRole("row")).toHaveCount(1 + CHECKS.length);
    for (const item of [c1, c3]) {
      const line = problems.getByRole("row").filter({ hasText: item.askEn });
      await expect(line).toHaveCount(1);
    }
    const card = page.locator("section").filter({
      has: page.getByRole("heading", { name: pack.titleKo, exact: true }),
    });
    await expect(card).toContainText(pack.story.title);
    await expect(card).toContainText(TEXT.practice);
    // 끝 종이가 있으면 '설명이나 도움'으로 뭉뚱그리지 않는다
    await expect(card).not.toContainText(outcomeText("aided"));
    const asked = page.locator("[data-reading-question]");
    await expect(asked).toHaveCount(1);
    await expect(asked).toContainText(QUESTION);
    await expect(asked).toContainText("(가짜 선생님)");
    await expect(page.locator("body")).not.toContainText("{NAME}");
    await look(page, "done");
    await page
      .getByRole("link", { name: USAGE_LEARNING_TEXT.back, exact: true })
      .click();
    await expect(page.locator('[data-parent-tab="records"]')).toHaveCount(1);

    // 없는 id 는 열리지 않는다
    await page.goto(
      "/parent/records/reading/00000000-0000-4000-8000-000000000000",
    );
    await expect(page.getByText(pack.titleKo)).toHaveCount(0);
  });
});
