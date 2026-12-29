// '누가 공부해요?' 와 '사람 바꾸기'(여러 자녀 spec 설계 2 ~ 4 · 그림 1 · 5, AC-K2 · AC-K3 · AC-K6, 13절 C356). 아이가 둘인 집에서 고르기 · 다시 묻는 때 ·
// 바꾸기, 끊긴 채 낸 답과 쓰던 글이 형제 사이에서 지워지지 않는 것, 두 창으로 열어 둔 때를 본다. 이름은 지어낸 값이다.
import type { BrowserContext, Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { lessons } from "../../src/db/schema/content";
import { attempts, sessions } from "../../src/db/schema/learning";
import { ATTEMPT_QUEUE_KEY } from "../../src/lib/attempt-queue";
import { CHILD_MARK_KEY } from "../../src/lib/child-mark";
import { childSizeProblems } from "./child-size";
import {
  closeE2eDb,
  countRows,
  e2eDb,
  insertSessions,
  resetHousehold,
} from "./db";
import { expect, speechPage, test } from "./fixtures";
import { insertHousehold } from "./household";
import { openLessonSession } from "./lessons";
import { PHOTOS_DIR, PHOTOS_ENV, photo } from "./photos";
import { insertSibling } from "./siblings";

const T = {
  title: "누가 공부해요?",
  change: "사람 바꾸기",
  first: "첫째",
  second: "둘째",
  next: "다음",
} as const;
const CHILD_COOKIE = "momo_child";
/** 휴대폰 너비(그림의 390). */
const PHONE = { width: 390, height: 844 } as const;
/** 같은 줄로 보는 가운데 높이의 차이(px, 시험 값). */
const SAME_ROW_PX = 14;

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

async function twoChildren() {
  const { profileId: first } = await insertHousehold({
    displayName: T.first,
    englishName: "Hana",
    avatar: "yellow",
    startLevels: { reading: 1 },
  });
  const { profileId: second } = await insertSibling({
    displayName: T.second,
    englishName: "Duri",
    avatar: "sky",
    startLevels: { reading: 1, writing: 1 },
  });
  return { first, second };
}
const card = (page: Page, name: string) =>
  page.locator("[data-who][data-hydrated]").getByRole("button", {
    name,
    exact: true,
  });
const board = (page: Page, name: string) =>
  page.getByRole("heading", { name: `${name}의 공부 보드` });
async function choose(page: Page, name: string): Promise<void> {
  await card(page, name).click();
  await expect(board(page, name)).toBeVisible();
}
const childCookie = async (context: BrowserContext) =>
  (await context.cookies()).find(({ name }) => name === CHILD_COOKIE);
/** 고른 날을 어제로 되돌린다(다음 학습일에 다시 연 기기). */
async function pickedYesterday(context: BrowserContext): Promise<void> {
  const cookie = await childCookie(context);
  if (!cookie) throw new Error("고른 아이가 없다");
  const [id] = cookie.value.split(".");
  await context.addCookies([{ ...cookie, value: `${id}.2020-01-06` }]);
}
async function phonePhoto(page: Page, name: string): Promise<void> {
  if (!process.env[PHOTOS_ENV]) return;
  await page.screenshot({ path: `${PHOTOS_DIR}/${name}-phone.png` });
}
async function firstReadingLesson() {
  const [row] = await e2eDb()
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.area, "reading"),
        eq(lessons.level, 1),
        eq(lessons.unit, 1),
        eq(lessons.kind, "assigned"),
        eq(lessons.lessonNo, 1),
        eq(lessons.topicVariant, 1),
      ),
    );
  if (!row) throw new Error("읽기 수업 없음");
  return row;
}
/** 바뀐 아이의 표지를 읽지 못하는 창(표지가 늦게 닿는 틈을 흉내 낸다). */
async function blindPage(context: BrowserContext): Promise<Page> {
  const blind = await speechPage(context, "default-ok");
  await blind.addInitScript((key) => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function getItem(name: string) {
      return name === key ? null : read.call(this, name);
    };
  }, CHILD_MARK_KEY);
  return blind;
}

/** 기기에 남은 답: [세션, 아이 표시]. */
const queued = (page: Page) =>
  page.evaluate(
    (key) =>
      (
        JSON.parse(localStorage.getItem(key) ?? '{"items":[]}') as {
          items: { sessionId: string; child?: string }[];
        }
      ).items.map((a) => [a.sessionId, a.child]),
    ATTEMPT_QUEUE_KEY,
  );
const savedIn = (sessionId: string) =>
  countRows(attempts, eq(attempts.sessionId, sessionId));

test("AC-K2 아이가 둘이면 홈이 누가 공부하는지 묻고, 이름과 아바타만 보인다. 고르면 그날은 다시 묻지 않고 다음 학습일에 한 번 묻는다", async ({
  page,
  context,
}) => {
  const { first } = await twoChildren();
  await page.goto("/");
  await expect(page).toHaveURL(/\/who$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(T.title);
  await expect(page.locator("[data-who] li")).toHaveText([/첫째$/, /둘째$/]);
  await expect(page.locator("main")).not.toContainText(/단계|별|연속/);
  await expect(card(page, T.first)).toBeVisible();
  expect(await childSizeProblems(page)).toEqual([]);
  await photo(page, "who");
  await page.setViewportSize(PHONE);
  expect(await childSizeProblems(page)).toEqual([]);
  // 휴대폰에서도 두 카드가 한 줄에 놓인다
  const tops = await page
    .locator("[data-who] li")
    .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top));
  expect(Math.abs((tops[0] ?? 0) - (tops[1] ?? 0))).toBeLessThan(SAME_ROW_PX);
  await phonePhoto(page, "who");

  await choose(page, T.first);
  expect((await childCookie(context))?.value).toMatch(new RegExp(`^${first}`));
  await page.goto("/");
  await expect(board(page, T.first)).toBeVisible();

  const going = await openLessonSession(first, await firstReadingLesson());
  await pickedYesterday(context);
  await page.goto(`/session/${going}`);
  await expect(page.locator("[data-activity][data-hydrated]")).toHaveCount(1);
  await page.goto("/");
  await expect(page).toHaveURL(/\/who$/);
  await choose(page, T.first);
  await page.reload();
  await expect(board(page, T.first)).toBeVisible();
});

test("AC-K3 '사람 바꾸기'로 둘째를 고르면 이름과 단계가 둘째의 것이다", async ({
  page,
}) => {
  const { first } = await twoChildren();
  const lesson = await firstReadingLesson();
  // 별이 있는 홈(그림 5 — 끝낸 수업 하나)
  await insertSessions([
    {
      profileId: first,
      area: "reading",
      level: 1,
      unit: 1,
      lessonId: lesson.id,
      kind: "regular",
      status: "completed",
      startedAt: new Date("2020-01-06T03:00:00Z"),
      completedAt: new Date("2020-01-06T03:00:00Z"),
      learningDay: "2020-01-06",
      score: 1,
      seedRevision: lesson.revision,
      seedCorrection: lesson.correction,
    },
  ]);
  await page.goto("/");
  await choose(page, T.first);
  const writing = page.locator('[data-home-card="writing"]');
  await expect(writing).toContainText("내 단계 찾기");
  const change = page.getByRole("link", { name: T.change });
  await expect(change).toBeVisible();
  expect(await childSizeProblems(page)).toEqual([]);
  await photo(page, "home-switch");

  // 휴대폰: 첫 줄에 제목과 '부모'(알림 점이 붙어도), 둘째 줄에 '사람 바꾸기'와 별
  await page.setViewportSize(PHONE);
  await phonePhoto(page, "home-switch");
  const middleOf = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`${selector} 없음`);
    return box.y + box.height / 2;
  };
  const title = await middleOf("[data-paper-band] h1");
  expect(Math.abs(title - (await middleOf("[data-parent-menu]")))).toBeLessThan(
    SAME_ROW_PX,
  );
  const switchRow = await middleOf("[data-child-switch]");
  expect(switchRow).toBeGreaterThan(title + SAME_ROW_PX);
  expect(
    Math.abs(switchRow - (await middleOf("[data-star-total]"))),
  ).toBeLessThan(SAME_ROW_PX);
  await expect(page.locator("[data-parent-dot]")).toBeVisible();

  await change.click();
  await choose(page, T.second);
  await expect(writing).toContainText("1단계");
});

test("AC-K3 아이가 한 명이면 단추가 없고, 고르는 화면은 홈으로 보내며, 기기에 표지를 두지 않는다", async ({
  page,
}) => {
  await insertHousehold({ displayName: T.first });
  await page.goto("/who");
  await expect(board(page, T.first)).toBeVisible();
  await expect(page.getByText(T.change)).toHaveCount(0);
  expect(
    await page.evaluate((key) => localStorage.getItem(key), CHILD_MARK_KEY),
  ).toBeNull();
});

test("AC-K6 끊긴 채 낸 첫째의 답과 고른 보기는 둘째가 수업을 해도 남고, 첫째로 돌아오면 첫째의 기록에 저장된다", async ({
  page,
}) => {
  const { first, second } = await twoChildren();
  const lesson = await firstReadingLesson();
  const firstSession = await openLessonSession(first, lesson);
  const secondSession = await openLessonSession(second, lesson);
  const questions = (
    lesson.content as { content: { questions: { answerNo: number }[] } }
  ).content.questions;
  const wrong = questions[0]?.answerNo === 1 ? 2 : 1;
  const activity = page.locator("[data-activity][data-hydrated]");
  const stage = page.locator("[data-question-stage]");

  await page.goto("/");
  await choose(page, T.first);
  await page.goto(`/session/${firstSession}`);
  await expect(activity).toHaveCount(1);
  // 답을 보내는 요청만 끊는다(쪽 읽기와 아이 고르기는 된다)
  let cut = true;
  await page.route("**/*", (route) =>
    cut &&
    route.request().method() === "POST" &&
    route.request().postData()?.includes("clientAttemptId")
      ? route.abort("internetdisconnected")
      : route.fallback(),
  );
  await page.getByRole("button", { name: T.next }).click();
  await page.getByRole("button", { name: T.next }).click();
  await page.locator(`[data-answer-choice="${wrong}"]`).click();
  await expect(stage).toHaveAttribute("data-question-stage", "wrong");
  const left = [
    [firstSession, first],
    [firstSession, first],
  ];
  expect(await queued(page)).toEqual(left);

  await page.goto("/who");
  await choose(page, T.second);
  cut = false;
  await page.goto(`/session/${secondSession}`);
  await expect(activity).toHaveCount(1);
  await page.getByRole("button", { name: T.next }).click();
  await expect.poll(() => savedIn(secondSession)).toBe(1);
  expect(await queued(page)).toEqual(left);
  expect(await savedIn(firstSession)).toBe(0);

  await page.goto("/who");
  await choose(page, T.first);
  await page.goto(`/session/${firstSession}`);
  await expect(stage).toHaveAttribute("data-question-stage", "wrong");
  await expect(page.locator(`[data-answer-choice="${wrong}"]`)).toHaveAttribute(
    "data-choice-state",
    "picked-wrong",
  );
  await expect.poll(() => savedIn(firstSession)).toBe(2);
  await expect.poll(() => queued(page)).toEqual([]);
});

test("AC-K6 두 창: 첫째의 수업을 연 채 다른 창에서 둘째로 바꾸면, 그 뒤에 낸 답은 누구에게도 적히지 않고 기기에 남아 첫째로 돌아왔을 때 저장된다", async ({
  page,
  context,
}) => {
  const { first } = await twoChildren();
  const session = await openLessonSession(first, await firstReadingLesson());
  await page.goto("/");
  await choose(page, T.first);
  const blind = await blindPage(context);
  await blind.goto(`/session/${session}`);
  await expect(blind.locator("[data-activity][data-hydrated]")).toHaveCount(1);
  await blind.getByRole("button", { name: T.next }).click();
  await expect.poll(() => savedIn(session)).toBe(1);

  await page.getByRole("link", { name: T.change }).click();
  await choose(page, T.second);
  await expect(blind).toHaveURL(new RegExp(`/session/${session}$`));
  await blind.getByRole("button", { name: T.next }).click();
  await expect(board(blind, T.second)).toBeVisible();
  expect(await savedIn(session)).toBe(1);
  expect(await queued(blind)).toEqual([[session, first]]);

  await page.goto("/who");
  await choose(page, T.first);
  await page.goto(`/session/${session}`);
  await expect.poll(() => savedIn(session)).toBe(2);
  await expect.poll(() => queued(page)).toEqual([]);
});

test("두 창: 한쪽에서 아이를 바꾸면 다른 창은 홈을 새로 열고, 표지를 읽지 못하는 창에서 누른 수업도 둘째에게 시작되지 않는다", async ({
  page,
  context,
}) => {
  const { second } = await twoChildren();
  await page.goto("/");
  await choose(page, T.first);
  const stale = await speechPage(context, "default-ok");
  await stale.goto("/reading/lessons");
  const blind = await blindPage(context);
  await blind.goto("/reading/lessons");
  const start = blind
    .locator("[data-lesson-board][data-hydrated] [data-lesson]")
    .first();
  await expect(start).toBeVisible();

  await page.getByRole("link", { name: T.change }).click();
  await choose(page, T.second);
  await expect(board(stale, T.second)).toBeVisible();

  await expect(blind).toHaveURL(/\/reading\/lessons$/);
  await start.click();
  await expect(board(blind, T.second)).toBeVisible();
  expect(await countRows(sessions, eq(sessions.profileId, second))).toBe(0);
});
