// AI 읽기 수업이 곧게 가지 않는 때(읽기 수업을 앱으로 물음 5 의 표 · AC-R4 · R6 · R12 · R18): 중간에 끝냄, 응답이 늦거나 오지 않음, 듣다가 새로 고침, 맺은 뒤 새로 고침.
// 곧게 끝까지 가는 걷기는 tutor-walk-story · tutor-walk-fact 가 본다.

import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { HEARD_ALL_KO } from "../../src/core/tutor/reading/heard";
import { sessions, tutorLessons } from "../../src/db/schema/learning";
import { errorBody, type FakeRule } from "../fixtures/ai/fake-anthropic";
import { closeE2eDb, e2eDb, resetHousehold, withHouseholdSetting } from "./db";
import { pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, test } from "./fixtures";
import {
  DONE,
  dropTutorLessons,
  openKit,
  packOf,
  plain,
  putReadingLevel,
  STORY_FILE,
  SWAP_WAIT_MS,
  T,
  type TutorKit,
  teacherCalls,
  teacherRule,
  turnsOf,
  viewOf,
  withTutorHome,
} from "./tutor-kit";
import { traceRead } from "./tutor-look";

const pack = packOf(STORY_FILE);
const lineIds = pack.story.sentences.map((s) => s.id);
/** '계속해요' 한 번 뒤에 문제 둘을 내고 마치자고 하는 짧은 수업. */
const SHORT = { file: STORY_FILE, checks: ["c1", "c3"] };
const itemOf = (id: string) => {
  const item = pack.checks.find((c) => c.id === id);
  if (!item) throw new Error(`수업 파일에 없는 문항: ${id}`);
  return item;
};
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

/** 이야기 수업의 첫 종이까지 연 뒤에 go 를 한다. */
async function walk(
  page: Page,
  {
    name,
    isTouch,
    canHear = false,
    rules = [teacherRule(SHORT)],
  }: {
    name: string;
    isTouch: boolean;
    canHear?: boolean;
    rules?: readonly FakeRule[];
  },
  go: (kit: TutorKit) => Promise<void>,
) {
  test.setTimeout(120_000);
  await withTutorHome({ files: [STORY_FILE] }, async () => {
    await pushFakeAi(rules);
    const kit = await openKit(page, { pack, name, isTouch, canHear });
    await kit.openLesson();
    await go(kit);
    await kit.finish();
  });
}
async function rowsOf(kit: TutorKit) {
  const [row] = await e2eDb()
    .select({
      status: sessions.status,
      phase: tutorLessons.phase,
      state: tutorLessons.state,
      closedAt: tutorLessons.closedAt,
      baseDoneAt: tutorLessons.baseDoneAt,
    })
    .from(sessions)
    .innerJoin(tutorLessons, eq(tutorLessons.sessionId, sessions.id))
    .where(eq(sessions.id, kit.sessionId()));
  if (!row) throw new Error("수업의 행이 없다");
  return row;
}
const listUrl = /\/reading\/lessons$/;
/** 두 번 이어 실패한다. 서버가 스스로 한 번 다시 보낸 것까지 실패해야 아이에게 알린다. */
const FAILS: FakeRule = {
  ...teacherRule(SHORT),
  reply: {
    kind: "error",
    status: 500,
    body: errorBody(500, "api_error", "가짜 실패"),
  },
  times: 2,
};
const stalled = (page: Page) => page.locator(".stalled:not(.close-slip)");

test("AC-R6 중간에 끝내면 한 데까지만 적힌 끝 종이가 보이고, 별 없이 목록으로 돌아간다", async ({
  page,
  hasTouch,
}) => {
  await walk(page, { name: "end", isTouch: hasTouch }, async (kit) => {
    await kit.send("계속해요", () => kit.press(kit.main()));
    await kit.press(kit.button("그만할래요"));
    await expect(kit.slip()).toContainText("어떻게 할까요?");
    // 하던 문제가 있으므로 돌아갈 수 있다
    await expect(
      kit.slip().getByRole("button", { name: T.goOn, exact: true }),
    ).toBeVisible();
    await kit.look("asked");
    await kit.endBySlip();
    await kit.look("recap");
    await expect(page.locator(".kind-recap")).toContainText(pack.story.title);
    expect(await rowsOf(kit)).toMatchObject({
      status: "aborted",
      phase: "closed",
      baseDoneAt: null,
    });
    const url = page.url();
    await kit.press(kit.main());
    await page.waitForURL(listUrl);
    await expect(page.locator('[data-top-item="resume"]')).toHaveCount(0);
    // 맺지 못한 채 닫힌 수업의 주소는 목록으로 간다
    await page.goto(url);
    await page.waitForURL(listUrl);
    await page.goto("/");
    await expect(page.locator('[data-home-card="reading"]')).toBeVisible();
    await expect(page.locator("[data-star-total]")).toHaveCount(0);
  });
});

test("AC-R6 휴대폰 너비에서도 윗줄의 단추가 한 줄에 들고 화면 밖으로 넘치지 않는다", async ({
  page,
  hasTouch,
}) => {
  // 소리가 나는 아이로 연다. 소리를 낼 수 없으면 그 알림이 제 줄을 차지한다
  const asked = { name: "narrow", isTouch: hasTouch, canHear: true };
  await walk(page, asked, async (kit) => {
    await kit.press(kit.button("소리 끄기"));
    await kit.send("계속해요", () => kit.press(kit.main()));
    for (const width of [430, 390, 375, 360]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator('[data-layout="phone"]')).toHaveCount(1);
      await kit.settle();
      const row = await page.evaluate(() => {
        const boxes = [...document.querySelectorAll(".top > *")]
          .map((n) => n.getBoundingClientRect())
          .filter((b) => b.width > 0);
        return {
          count: boxes.length,
          // 누르는 자리끼리 겹친 폭
          overlap: Math.max(
            ...boxes
              .toSorted((a, b) => a.left - b.left)
              .map((b, i, all) => (all[i - 1]?.right ?? -1) - b.left),
          ),
          left: Math.min(...boxes.map((b) => b.left)),
          right: Math.max(...boxes.map((b) => b.right)),
          spread:
            Math.max(...boxes.map((b) => b.top + b.height / 2)) -
            Math.min(...boxes.map((b) => b.top + b.height / 2)),
          page: document.scrollingElement?.scrollWidth ?? 0,
        };
      });
      // 홈 · 오늘 배울 것 · 소리 · 지나온 종이 · 그만할래요
      expect(row.count, `${width}`).toBe(5);
      expect(row.left, `${width}`).toBeGreaterThanOrEqual(0);
      expect(row.right, `${width}`).toBeLessThanOrEqual(width - 8);
      expect(row.overlap, `${width}`).toBeLessThan(0.5);
      expect(row.spread, `${width}`).toBeLessThan(6);
      expect(row.page, `${width}`).toBeLessThanOrEqual(width);
      await kit.shot(`${width}`);
    }
  });
});

test("AC-R6 응답이 오지 않으면 낸 답을 지키고, 다시 물어보거나 그냥 이어서 할 수 있다", async ({
  page,
  hasTouch,
}) => {
  await walk(
    page,
    { name: "fail", isTouch: hasTouch, rules: [FAILS, teacherRule(SHORT)] },
    async (kit) => {
      await kit.press(kit.main());
      await expect(page.locator(".waiting")).toContainText(
        "선생님께 다시 물어보고 있어요",
      );
      await expect(stalled(page)).toContainText("선생님이 대답하지 못했어요.", {
        timeout: 20_000,
      });
      await expect(stalled(page)).toContainText(
        "내가 낸 것은 그대로 남아 있어요.",
      );
      await kit.look("stalled");
      expect(await turnsOf(kit.sessionId())).toEqual([]);
      // 새로 고쳐도 낸 것이 남아 있다
      await page.reload();
      await expect(stalled(page)).toBeVisible();
      await kit.press(stalled(page).getByRole("button", { name: T.retry }));
      await kit.childTurn();
      await kit.settle();
      const { turn, desk } = await kit.stateOf();
      expect([turn, desk?.id]).toEqual([1, "c1"]);
      expect(await turnsOf(kit.sessionId())).toHaveLength(1);

      await resetFakeAi();
      await pushFakeAi([FAILS, teacherRule(SHORT)]);
      await kit.pick(itemOf("c1"), false);
      await kit.press(kit.button(DONE.find));
      await expect(stalled(page)).toBeVisible({ timeout: 20_000 });
      await kit.look("stalled-answer");
      await kit.press(stalled(page).getByRole("button", { name: T.skip }));
      await kit.childTurn();
      await kit.settle();
      expect((await kit.stateOf()).turn).toBe(2);
      const turns = await turnsOf(kit.sessionId());
      expect(turns.map((t) => t.noReply)).toEqual([null, "failed"]);
      expect(turns[1]?.result).toBe("unaided");
      await kit.look("skipped");
    },
  );
});

test("AC-R6 오래 걸리면 그만 기다릴 수 있고, 늦게 온 응답은 화면을 바꾸지 않는다", async ({
  page,
  hasTouch,
}) => {
  await withHouseholdSetting("lesson.tutor_slow_seconds", 1, () =>
    walk(
      page,
      {
        name: "slow",
        isTouch: hasTouch,
        rules: [
          { ...teacherRule(SHORT, { firstDelayMs: 6000 }), times: 1 },
          teacherRule(SHORT),
        ],
      },
      async (kit) => {
        await kit.press(kit.main());
        await expect(page.locator(".waiting")).toContainText(
          "조금 오래 걸리고 있어요",
        );
        await kit.look("slow");
        await kit.press(kit.button("그만 기다리기"));
        await expect(stalled(page)).toContainText(
          "선생님의 대답을 그만 기다렸어요.",
        );
        await kit.look("cancelled");
        // 늦은 응답이 온 뒤에도 그대로다
        await page.waitForTimeout(7000);
        await expect(stalled(page)).toBeVisible();
        expect((await kit.stateOf()).phase).toBe("stalled");
        await kit.press(stalled(page).getByRole("button", { name: T.retry }));
        await kit.childTurn();
        const { turn, desk } = await kit.stateOf();
        expect([turn, desk?.id]).toEqual([1, "c1"]);
      },
    ),
  );
});

test("AC-R18 설명을 듣다가 새로 고치면 듣던 문장부터 잇고, 끝까지 들은 것은 새로 고쳐도 남는다", async ({
  page,
  hasTouch,
}) => {
  const isOn = (id: string) =>
    page.waitForFunction(
      (id) => window.__trace?.now().lines.at(-1)?.id === id,
      id,
      { timeout: 60_000, polling: 20 },
    );
  await walk(
    page,
    { name: "reload", isTouch: hasTouch, canHear: true },
    async (kit) => {
      const paper = page.locator('.room .paper[data-paper="m1"]');
      await page.evaluate(traceRead);
      await kit.press(kit.main());
      await isOn(lineIds[5] ?? "");
      await page.reload();
      await paper.waitFor();
      await expect(kit.main()).toHaveText(T.resume);
      await expect(kit.button(T.solve)).toBeVisible();
      await kit.settle();
      await kit.look("reloaded");
      await page.evaluate(traceRead);
      await kit.press(kit.main());
      await page.waitForFunction(
        () => (window.__trace?.now().lines.length ?? 0) > 0,
      );
      const first = await page.evaluate(
        () => window.__trace?.now().lines[0]?.id,
      );
      expect(first).toBe(lineIds[5]);
      await expect(kit.main()).toHaveText(T.pass, { timeout: 90_000 });
      await page.reload();
      await paper.waitFor();
      await expect(kit.main()).toHaveText(T.pass);
      await expect(kit.button(T.solve)).toHaveCount(0);
      await kit.look("reloaded-done");
      const { act } = await kit.send("계속해요", () => kit.press(kit.main()));
      const parts = lineIds.length;
      expect(act.readAll).toEqual({
        parts,
        played: parts,
        withKo: true,
        taught: parts,
      });
      const [call] = await teacherCalls();
      expect(JSON.stringify(call?.body)).toContain(HEARD_ALL_KO);
    },
  );
});

test("AC-R6 문제를 풀다가 새로 고치면 하던 문제가, 맺은 뒤 새로 고치면 끝 종이가 보인다", async ({
  page,
  hasTouch,
}) => {
  await walk(page, { name: "return", isTouch: hasTouch }, async (kit) => {
    await kit.send("계속해요", () => kit.press(kit.main()));
    await kit.pick(itemOf("c1"), true);
    await kit.send("틀린 답", () => kit.press(kit.button(DONE.find)));
    await page.reload();
    await page.waitForSelector('.room .paper[data-paper="c1"]');
    await kit.childTurn();
    await expect(page.locator(".trouble.is-back")).toHaveText(
      "하던 수업을 이어서 열었어요.",
    );
    await kit.settle();
    await kit.look("back");
    await kit.mainIs("새로 고친 뒤", T.again);
    await kit.press(kit.main());
    await kit.pick(itemOf("c1"), false);
    await kit.send("맞는 답", () => kit.press(kit.button(DONE.find)));
    await kit.pick(itemOf("c3"), false);
    await kit.send("맞는 답", () => kit.press(kit.button(DONE.choose)));
    await kit.checkSlip("마치는 쪽지");
    expect(await rowsOf(kit)).toMatchObject({
      status: "completed",
      phase: "child",
      closedAt: null,
    });
    const calls = (await teacherCalls()).length;
    await page.reload();
    await page.waitForSelector(".kind-recap");
    await kit.look("recap");
    const row = await rowsOf(kit);
    expect(row).toMatchObject({ status: "completed", phase: "closed" });
    expect([row.state, row.closedAt === null]).toEqual([null, false]);
    expect((await teacherCalls()).length).toBe(calls);
    // 한 번 더 새로 고쳐도 끝 종이다
    await page.reload();
    await page.waitForSelector(".kind-recap");
    await kit.press(kit.main());
    await page.waitForURL(listUrl);
  });
});

test("AC-R4 · AC-R12 선생님의 말은 다 오기 전에 첫 문장부터 보이고, 이름표는 호칭으로만 보인다", async ({
  page,
  hasTouch,
}) => {
  const [first, last] = ["{NAME}, 첫 문장이에요.", "{NAME}, 끝 문장이에요."];
  await walk(
    page,
    {
      name: "stream",
      isTouch: hasTouch,
      canHear: true,
      rules: [
        {
          ...teacherRule(
            { file: STORY_FILE, sayKo: [first, last] },
            { chunks: 150, delayMs: 30 },
          ),
          times: 1,
        },
        teacherRule(SHORT),
      ],
    },
    async (kit) => {
      // 말풍선에 보인 글을 바뀔 때마다 모은다
      await page.evaluate(() => {
        const seen: string[] = [];
        Object.assign(window, { __bubbles: seen });
        const mark = () => {
          const phase = document
            .querySelector(".live-shell")
            ?.getAttribute("data-phase");
          const ko = [...document.querySelectorAll(".bubble-text")]
            .map((n) => n.textContent)
            .join(" ");
          if (seen.at(-1) !== `${phase} ${ko}`) seen.push(`${phase} ${ko}`);
        };
        new MutationObserver(mark).observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
        });
      });
      const from = kit.soundsNow().length;
      await kit.press(kit.button(T.ask));
      await page.getByLabel("선생님께 물어볼 말").fill("이게 뭐예요?");
      await kit.press(kit.button(T.send));
      await expect
        .poll(async () => (await kit.stateOf()).turn, { timeout: 30_000 })
        .toBe(1);
      await kit.childTurn();
      await kit.settle();
      const seen = await page.evaluate(
        () => (window as unknown as { __bubbles: string[] }).__bubbles,
      );
      const isEarly = seen.some(
        (s) =>
          s.startsWith("teacher") &&
          s.includes("첫 문장이에요") &&
          !s.includes("끝 문장이에요"),
      );
      expect(isEarly, seen.join("\n")).toBe(true);
      expect(seen.filter((s) => /[{}]/.test(s))).toEqual([]);
      const said = plain(await kit.bubbleKo());
      expect(said).toMatch(/(\S+), 첫 문장이에요/);
      const name = /(\S+), 첫 문장이에요/.exec(said)?.[1] ?? "?";
      const sounds = kit.soundsNow().slice(from);
      expect(sounds).toContain(`${name}, 첫 문장이에요.`);
      expect(sounds.filter((s) => /[{}]/.test(s))).toEqual([]);

      // DB 와 다음에 보내는 글에는 이름이 없다
      const [turn] = await turnsOf(kit.sessionId());
      expect(JSON.stringify(turn?.output)).toContain(first);
      expect(JSON.stringify(turn?.output)).not.toContain(name);
      await kit.press(kit.button("소리 끄기"));
      await kit.send("계속해요", () => kit.press(kit.main()));
      const sent = JSON.stringify((await teacherCalls()).at(-1)?.body);
      expect(sent).toContain(first);
      expect(sent).not.toContain(name);
      await page.waitForTimeout(SWAP_WAIT_MS);
      await kit.press(kit.button("그만할래요"));
      await kit.endBySlip();
      await expect(page.locator(".kind-recap")).not.toContainText("{");
    },
  );
});
