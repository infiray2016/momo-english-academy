// 부모 화면 '대화 기록' · '회화 선생님' e2e(부모 화면 1차 묶음 마 — AC-16c · AC-28q · AC-P7 의 화면 몫). 끝난 대화를 DB 에 넣고 PIN 으로 들어가 본다.
// 회화 턴(AI)은 부르지 않는다. 아이 이름과 말은 지어낸 값이다.
import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import {
  talkClosingAttemptId,
  talkStartAttemptId,
} from "../../src/core/conversation/attempt";
import { learningDayOf } from "../../src/core/learning-day";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import { PROGRESS_TEXT } from "../../src/core/parent/text/progress";
import { TALK_TEXT } from "../../src/core/parent/text/talk";
import { USAGE_LEARNING_TEXT } from "../../src/core/parent/text/usage-learning";
import { TEACHER_TEXT } from "../../src/core/teacher/name";
import {
  attempts,
  profiles,
  sessions,
  talkSummaries,
  talkTurns,
} from "../../src/db/schema/learning";
import { TEST_SETTINGS } from "../fixtures/settings";
import { closeE2eDb, e2eDb, resetHousehold } from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";
import { insertTalkLesson, openTalkSession } from "./talk";

const MS_PER_MINUTE = 60_000;
const SAID = "I like purple apples";
const SUMMARY = "보라색 사과를 좋아한다고 말함";

test.beforeEach(resetHousehold);
test.afterAll(closeE2eDb);

async function openTab(page: Page, pin: string, tab: "records" | "settings") {
  await page.goto("/parent");
  await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(1);
  await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
  await page.getByRole("button", { name: DOOR_TEXT.open, exact: true }).click();
  await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
  await page
    .getByRole("navigation", { name: TAB_TEXT.nav })
    .getByRole("link", { name: new RegExp(`^${TAB_TEXT.tabs[tab]}`) })
    .click();
  await expect(page.locator(`[data-parent-tab="${tab}"]`)).toHaveCount(1);
}

const household = () =>
  insertHousehold({ startLevels: { talk: 1 }, teacherKey: "mina" });

/** 미나와 한 대화. 끝난 대화면 요약과 끝맺음 기록도 있다. */
async function insertTalk(
  profileId: string,
  { done = true }: { done?: boolean } = {},
): Promise<string> {
  const db = e2eDb();
  const sessionId = await openTalkSession(
    profileId,
    await insertTalkLesson({ level: 1 }),
  );
  const now = new Date();
  const startedAt = new Date(now.getTime() - 5 * MS_PER_MINUTE);
  const learningDay = learningDayOf(
    now,
    TEST_SETTINGS["app.timezone"].value,
    TEST_SETTINGS["app.day_start_hour"].value,
  );
  const head = { v: 1, step: "final" };
  await db.insert(attempts).values({
    sessionId,
    clientAttemptId: talkStartAttemptId(sessionId),
    activityNo: 1,
    input: {
      ...head,
      kind: "talk-start",
      shownWords: [],
      metBefore: [],
      practiceOrder: [],
      teacherKey: "mina",
    },
    attemptedAt: startedAt,
    status: "done",
  });
  await db.insert(talkTurns).values([
    {
      sessionId,
      turnNo: 1,
      segment: "greeting",
      speaker: "tori",
      text: "Hello!",
      recordedAt: startedAt,
    },
    {
      sessionId,
      turnNo: 1,
      segment: "greeting",
      speaker: "child",
      text: SAID,
      inputMode: "speech",
      clientAttemptId: `parent-talk-${sessionId}`,
      wordCount: 4,
      recordedAt: now,
    },
  ]);
  if (!done) return sessionId;
  await db
    .update(sessions)
    .set({
      status: "completed",
      talkSegment: "wrap_up",
      startedAt,
      completedAt: now,
      learningDay,
    })
    .where(eq(sessions.id, sessionId));
  await db.insert(attempts).values({
    sessionId,
    clientAttemptId: talkClosingAttemptId(sessionId),
    activityNo: 0,
    input: { ...head, kind: "talk-closing", reason: "stop" },
    aiFeedback: { state: "skipped" },
    attemptedAt: now,
    status: "done",
  });
  await db.insert(talkSummaries).values({
    profileId,
    sessionId,
    learningDay,
    summary: SUMMARY,
    recordedAt: now,
  });
  return sessionId;
}

const textsOf = async (sessionId: string) =>
  (
    await e2eDb()
      .select({ text: talkTurns.text })
      .from(talkTurns)
      .where(eq(talkTurns.sessionId, sessionId))
  ).map((r) => r.text);

test("AC-16c 대화의 전문과 기억한 것을 보고, 지워지는 것을 읽은 뒤 한 번 더 눌러야 지워진다", async ({
  page,
}) => {
  const { profileId, pin } = await household();
  const sessionId = await insertTalk(profileId);
  await openTab(page, pin, "records");
  const table = page.getByRole("table", { name: TALK_TEXT.talks });
  await expect(table).toContainText(SUMMARY);
  await table.getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/parent/records/talk/${sessionId}`));
  const log = page.locator("[data-talk-log]");
  await expect(log).toContainText("미나");
  await expect(log).toContainText(SAID);
  await expect(page.locator("[data-talk-memory]")).toContainText(SUMMARY);

  const form = page.locator("[data-erase-talk][data-hydrated]");
  const open = form.getByRole("button", { name: TALK_TEXT.erase, exact: true });
  await open.click();
  await expect(form).toContainText(TALK_TEXT.eraseWarn);
  await expect(form).toContainText(TALK_TEXT.eraseGone);
  await expect(form).toContainText(TALK_TEXT.eraseKept);
  expect(await textsOf(sessionId)).toContain(SAID);
  // 취소하면 그대로다
  await form.getByRole("button", { name: TALK_TEXT.cancel }).click();
  await expect(open).toBeFocused();
  expect(await textsOf(sessionId)).toContain(SAID);

  await open.click();
  await form
    .getByRole("button", { name: TALK_TEXT.eraseSubmit, exact: true })
    .click();
  await expect(page.getByText(TALK_TEXT.erased, { exact: true })).toBeVisible();
  await expect(page.getByText(SAID)).toHaveCount(0);
  await expect(page.getByText(SUMMARY)).toHaveCount(0);
  expect(await textsOf(sessionId)).toEqual([null, null]);
});

test("AC-16c 휴대폰 폭에서 대화 기록 · 학습 기록 · 단계 이력은 옆으로 밀지 않아도 단추와 글이 다 보인다", async ({
  page,
}) => {
  const { profileId, pin } = await household();
  await insertTalk(profileId);
  await page.setViewportSize({ width: 390, height: 844 });
  await openTab(page, pin, "records");
  const fits = async (name: string) => {
    const table = page.getByRole("table", { name, exact: true });
    await expect(table).toBeVisible();
    const hidden = await table.evaluate((el) => {
      const box = el.parentElement;
      return box ? box.scrollWidth - box.clientWidth : -1;
    });
    expect(hidden, name).toBe(0);
    return table;
  };
  const talks = await fits(TALK_TEXT.talks);
  await expect(talks.getByRole("link")).toBeVisible();
  await expect(talks.getByText(SUMMARY)).toBeVisible();
  const records = await fits(USAGE_LEARNING_TEXT.records);
  await expect(records.getByRole("link")).toBeVisible();
  await page.goto("/parent/progress");
  await fits(PROGRESS_TEXT.history);
});

test("AC-16c 진행 중인 대화는 볼 수 있고 지우기 단추가 없다", async ({
  page,
}) => {
  const { profileId, pin } = await household();
  const sessionId = await insertTalk(profileId, { done: false });
  await openTab(page, pin, "records");
  await page.goto(`/parent/records/talk/${sessionId}`);
  await expect(page.locator("[data-talk-log]")).toContainText(SAID);
  await expect(page.locator('[data-erase-block="open"]')).toBeVisible();
  await expect(page.locator("[data-erase-talk]")).toHaveCount(0);
});

test("AC-P7 · AC-28q 회화 선생님을 바꾸고, 부르는 이름을 고치고 비우며, 거부한 값에는 첫 실행과 같은 글이 보인다", async ({
  page,
}) => {
  const { profileId, pin } = await household();
  const saved = async () =>
    (
      await e2eDb()
        .select({ key: profiles.teacherKey, nickname: profiles.toriNickname })
        .from(profiles)
        .where(eq(profiles.id, profileId))
    )[0];
  await openTab(page, pin, "settings");
  const teachers = page.locator("[data-teacher-form][data-hydrated]");
  await teachers.getByRole("button", { name: /리오/ }).click();
  expect((await saved())?.key).toBe("mina");
  await teachers
    .getByRole("button", { name: TALK_TEXT.change, exact: true })
    .click();
  await expect(teachers.getByRole("button", { name: /리오/ })).toContainText(
    TALK_TEXT.using,
  );
  expect((await saved())?.key).toBe("leo");

  const name = page.locator("[data-call-name][data-hydrated]");
  const edit = name.getByRole("button", { name: /수정$/ });
  const field = name.getByLabel(TALK_TEXT.callName, { exact: true });
  const save = name.getByRole("button", { name: TALK_TEXT.save, exact: true });
  await expect(name.locator("[data-call-name-now]")).toHaveText("Momo");
  // '수정'은 칸을 열기만 한다. 저장 요청은 아래에서 '저장'을 누른 세 번뿐이어야 한다
  let saves = 0;
  page.on("request", (r) => {
    if (r.method() === "POST") saves += 1;
  });
  await edit.click();
  await field.fill("Leo");
  await save.click();
  await expect(name).toContainText(TEACHER_TEXT.firstRunNameRejected);
  await field.fill("Sky");
  await save.click();
  await expect(name.locator("[data-call-name-now]")).toHaveText("Sky");
  expect((await saved())?.nickname).toBe("Sky");
  await edit.click();
  await field.fill("");
  await save.click();
  await expect(name.locator("[data-call-name-now]")).toHaveText("Momo");
  expect((await saved())?.nickname).toBeNull();
  expect(saves).toBe(3);
});
