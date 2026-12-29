// 읽기 6단계 이야기 수업을 홈에서 시작해 끝 종이까지 걷고, 목록 · 홈 · 부모 화면으로 돌아온다(읽기 수업을 앱으로 AC-R1 · R5 · R7 · R13 · R17).
// 세로 iPad 로 본다. 가로는 비문학 수업(tutor-walk-fact.spec.ts)이 본다.
import { eq } from "drizzle-orm";
import { DOOR_TEXT, TAB_TEXT } from "../../src/core/parent/text/door";
import {
  attempts,
  sessions,
  unitProgress,
  vocabProgress,
} from "../../src/db/schema/learning";
import { closeE2eDb, countRows, e2eDb, resetHousehold } from "./db";
import { pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, test } from "./fixtures";
import {
  dropTutorLessons,
  FACT_FILE,
  openKit,
  packOf,
  putReadingLevel,
  STORY_FILE,
  teacherRule,
  viewOf,
  withTutorHome,
} from "./tutor-kit";
import { teachOf, type WalkPlan, walkLesson } from "./tutor-walk";

const PLAN: WalkPlan = {
  checks: ["c1", "c3", "c4", "c2", "c7"],
  words: { s4: "hurried", s8: "surprised", s14: "laughed" },
  cutAt: null,
  twice: "c3",
  missed: "same",
  isBack: true,
};
const pack = packOf(STORY_FILE);
let undo = async () => {};

test.use({ viewport: viewOf(820, 1180) });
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

test("AC-R1 · AC-R5 · AC-R13 · AC-R17 이야기 수업을 홈에서 시작해 끝까지 하면 별과 학습 시간만 늘고 점수 · 숙달 · 단원은 그대로다", async ({
  page,
  hasTouch,
}) => {
  test.setTimeout(420_000);
  await withTutorHome(
    { files: [STORY_FILE, FACT_FILE], checkBase: 5 },
    async ({ profileId, pin }) => {
      await pushFakeAi([
        teacherRule({
          file: STORY_FILE,
          checks: PLAN.checks,
          teach: teachOf(PLAN),
        }),
      ]);
      const unitsOf = () =>
        e2eDb()
          .select()
          .from(unitProgress)
          .where(eq(unitProgress.profileId, profileId));
      const units = await unitsOf();
      const kit = await openKit(page, {
        pack,
        name: "story",
        isTouch: hasTouch,
      });

      await page.goto("/");
      const card = page
        .locator("a, button")
        .filter({ has: page.locator('[data-home-card="reading"]') });
      await expect(card).toBeEnabled();
      await expect(page.locator("[data-star-total]")).toHaveCount(0);
      await kit.shot("home");
      await kit.press(card);
      await page.waitForURL(/\/reading\/lessons$/);
      await kit.enterFromList();
      await walkLesson(kit, PLAN);
      const id = kit.sessionId();

      // 공식 점수 · 숙달 · 단원 통과의 표에는 아무것도 적히지 않는다
      const [session] = await e2eDb()
        .select()
        .from(sessions)
        .where(eq(sessions.id, id));
      expect(session).toMatchObject({ status: "completed", score: null });
      expect(await countRows(attempts)).toBe(0);
      expect(await countRows(vocabProgress)).toBe(0);
      expect(await unitsOf()).toEqual(units);

      await kit.press(kit.main());
      await page.waitForURL(/\/reading\/lessons$/);
      await expect(page.locator('[data-top-item="resume"]')).toHaveCount(0);
      await expect(
        page
          .locator("[data-tutor-lessons]")
          .getByRole("button", { name: pack.titleKo }),
      ).toBeVisible();
      await kit.shot("list-after");
      await page.goto("/");
      await expect(page.locator("[data-star-total]")).toBeVisible();
      await kit.shot("home-after");

      await page.goto("/parent");
      await expect(page.locator("[data-pin-form][data-hydrated]")).toHaveCount(
        1,
      );
      await page.getByLabel(DOOR_TEXT.pin, { exact: true }).fill(pin);
      await page
        .getByRole("button", { name: DOOR_TEXT.open, exact: true })
        .click();
      await expect(page.locator('[data-parent-tab="home"]')).toHaveCount(1);
      const tabs = page.getByRole("navigation", { name: TAB_TEXT.nav });
      for (const [tab, ko] of Object.entries(TAB_TEXT.tabs)) {
        const link = tabs.getByRole("link", { name: new RegExp(`^${ko}`) });
        // 아직 조각이 없는 탭은 보이지 않는다
        if ((await link.count()) === 0) continue;
        await link.click();
        await expect(page.locator(`[data-parent-tab="${tab}"]`)).toHaveCount(1);
        await kit.shot(`parent-${tab}`);
        if (tab === "usage")
          await expect(
            page.locator('[data-week="this"] [data-week-minutes]'),
          ).toHaveText(/[1-9]\d*분/);
      }
      await kit.finish();
    },
  );
});
