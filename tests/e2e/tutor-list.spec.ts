// AI 읽기 수업의 목록과 이음매(읽기 수업을 앱으로 AC-R1 · AC-R3f · AC-R10): 묶음이 고정 수업 위에 놓이고, 카드에서 수업 화면으로 들어갔다가 홈을 거쳐
// 이어 하고, 다른 수업을 고르면 한 번 묻는다. 수업 안의 가르침은 이 파일이 보지 않는다. AI 를 부르지 않는다.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";
import { lessons } from "../../src/db/schema/content";
import { sessions, tutorLessons } from "../../src/db/schema/learning";
import { closeE2eDb, e2eDb, resetHousehold, withHouseholdSetting } from "./db";
import { expect, test } from "./fixtures";
import { insertHousehold } from "./household";
import { photo } from "./photos";
import { restAi } from "./talk";
import { putReadingLevel } from "./tutor-kit";

const LEVEL = 1;
const TITLES = ["첫 이야기", "둘째 이야기"] as const;
const T = {
  group: "미나와 함께 읽기",
  hereStart: "여기부터 해요",
  resume: "하던 수업 이어 하기",
  confirm: "하던 수업은 처음부터 다시 해야 해요. 새 수업을 할까요?",
  newLesson: "새 수업 할래요",
  keepGoing: "하던 수업 할래요",
} as const;
const content = JSON.parse(
  readFileSync("tests/fixtures/tutor/reading/4/1-1.json", "utf8"),
) as object;

test.beforeEach(resetHousehold);
test.afterEach(async () => {
  await resetHousehold();
  await e2eDb().delete(lessons).where(eq(lessons.kind, "tutor"));
});
test.afterAll(closeE2eDb);

/** 뒤 단원에 수업 둘을 놓는다. 단원과 관계없이 모두 열려야 한다. */
const insertTutorLessons = (level = LEVEL) =>
  e2eDb()
    .insert(lessons)
    .values(
      TITLES.map((listTitle, i) => ({
        area: "reading" as const,
        level,
        unit: i + 2,
        kind: "tutor" as const,
        lessonNo: 1,
        listTitle,
        content,
        newWords: [],
        unitWords: [],
        generation: {},
        revision: 1,
        correction: 0,
      })),
    );
const withTutor = (run: () => Promise<void>, level = LEVEL) =>
  withHouseholdSetting("lesson.tutor_mode", "on", async () => {
    await insertTutorLessons(level);
    await insertHousehold({ startLevels: { reading: level } });
    await run();
  });
/** 묶음의 이름과 카드의 표지 사이(px). 두 방향에서 잰다. 0 보다 작으면 표지가 이름을 덮은 것이다. */
async function gapsUnderName(page: Page, badge: string, name: string) {
  const gaps: number[] = [];
  for (const [width, height] of [
    [1180, 820],
    [820, 1180],
  ] as const) {
    await page.setViewportSize({ width, height });
    await openList(page);
    const label = group(page).getByText(T.group);
    const marks = group(page).locator(badge);
    await expect(marks.first()).toBeVisible();
    await photo(page, `${name}-${width}`);
    const nameBox = await label.boundingBox();
    for (const mark of await marks.all()) {
      const { over, ko } = await mark.evaluate((n) => ({
        over: n.scrollWidth - n.clientWidth,
        ko: n.textContent,
      }));
      expect(over, `${ko} ${width}`).toBeLessThanOrEqual(0);
      // 표지가 카드의 번호를 가리지 않는다
      const covers = await mark.evaluate((n) => {
        const no = n.parentElement?.querySelector("[data-lesson-no]");
        return (
          n.getBoundingClientRect().bottom -
          (no?.getBoundingClientRect().top ?? 0)
        );
      });
      expect.soft(covers, `${ko} ${width} 번호`).toBeLessThanOrEqual(2);
      const box = await mark.boundingBox();
      gaps.push((box?.y ?? 0) - (nameBox?.y ?? 0) - (nameBox?.height ?? 0));
    }
  }
  return gaps;
}
async function openList(page: Page) {
  await page.goto("/reading/lessons");
  await expect(page.locator("[data-lesson-board][data-hydrated]")).toHaveCount(
    1,
  );
}
const group = (page: Page) => page.locator("[data-tutor-lessons]");
const card = (page: Page, title: string) =>
  group(page).getByRole("button", { name: title });
const sessionPath = /\/session\/[0-9a-f-]+$/;

test("AC-R1 묶음이 고정 수업 위에 놓이고, '여기부터 해요'는 고정 수업에 그대로 있다", async ({
  page,
}) => {
  await withTutor(async () => {
    await openList(page);
    await expect(group(page)).toContainText(T.group);
    for (const title of TITLES) await expect(card(page, title)).toBeVisible();
    const tops = await Promise.all(
      [group(page), page.locator("[data-current-unit]")].map(
        async (part) => (await part.boundingBox())?.y ?? Number.NaN,
      ),
    );
    expect(tops[0]).toBeLessThan(tops[1] ?? 0);
    await expect(page.getByText(T.hereStart)).toHaveCount(1);
    await expect(group(page)).not.toContainText(T.hereStart);
    await photo(page, "tutor-list");
  });
});

test("AC-R1 카드의 표지가 묶음의 이름을 덮지 않는다", async ({ page }) => {
  await withTutor(async () => {
    await restAi();
    await openList(page);
    // 아이가 고른 회화 선생님이 아니라 이 묶음의 선생님이 쉰다
    await expect(card(page, TITLES[0])).toContainText("미나가 잠깐 쉬어요");
    await card(page, TITLES[0]).click();
    await expect(group(page).locator("[data-ai-rest-line]")).toContainText(
      "미나가 잠깐 쉬어요",
    );
    const gaps = await gapsUnderName(page, "[data-ai-rest-mark]", "tutor-rest");
    expect(gaps).toHaveLength(TITLES.length * 2);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(4);
  });
});

test("AC-R1 고정 수업이 없는 단계에서는 '여기부터 해요'가 묶음의 첫 카드에 붙고 이름을 덮지 않는다", async ({
  page,
}) => {
  const undo = await putReadingLevel(6);
  try {
    await withHouseholdSetting("seed.complete_through_level", 12, () =>
      withTutor(async () => {
        await openList(page);
        await expect(page.locator("[data-current-unit]")).toHaveCount(0);
        const gaps = await gapsUnderName(
          page,
          "[data-lesson-badge]",
          "tutor-here",
        );
        expect(gaps).toHaveLength(2);
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(4);
      }, 6),
    );
  } finally {
    await undo();
  }
});

test("AC-R10 스위치가 꺼져 있으면 수업이 DB 에 있어도 묶음이 없다", async ({
  page,
}) => {
  await insertTutorLessons();
  await insertHousehold({ startLevels: { reading: LEVEL } });
  await openList(page);
  await expect(group(page)).toHaveCount(0);
  await expect(page.locator("[data-current-unit]")).toBeVisible();
});

test("AC-R1 카드에서 수업 화면으로 들어가고, 목록에서 이어 하며, 다른 수업을 고르면 묻고 닫는다", async ({
  page,
}) => {
  await withTutor(async () => {
    await openList(page);
    await card(page, TITLES[0]).click();
    await page.waitForURL(sessionPath);
    const url = page.url();
    await expect(page.locator(".tutor-app main")).not.toBeEmpty();
    // 결과 주소로 와도 그 수업이다
    await page.goto(url.replace("/session/", "/result/"));
    await page.waitForURL(url);

    await openList(page);
    const resume = page.locator('[data-top-item="resume"]');
    await expect(resume).toContainText(T.resume);
    await expect(resume).toContainText(TITLES[0]);
    await photo(page, "tutor-list-resume");
    await resume.click();
    await page.waitForURL(url);

    await openList(page);
    await card(page, TITLES[1]).click();
    await expect(page.getByText(T.confirm)).toBeVisible();
    await page.getByRole("button", { name: T.keepGoing }).click();
    await expect(page.getByText(T.confirm)).toBeHidden();
    await page.locator("[data-current-unit] button").first().click();
    await page.getByRole("button", { name: T.newLesson }).click();
    await page.waitForURL((to) => sessionPath.test(to.href) && to.href !== url);

    const [first] = await e2eDb()
      .select({ status: sessions.status, phase: tutorLessons.phase })
      .from(sessions)
      .innerJoin(tutorLessons, eq(tutorLessons.sessionId, sessions.id));
    expect(first).toEqual({ status: "aborted", phase: "closed" });
    // 닫힌 수업의 주소는 수업 목록으로 간다
    await page.goto(url);
    await page.waitForURL(/\/reading\/lessons$/);
  });
});

/** 이 문서에서 기기 음성을 부른 수와 만든 소리 출력의 수를 센다. 문서가 새로 열리면 사라진다. */
const countSounds = (page: Page) =>
  page.evaluate(() => {
    const counts = { spoken: 0, outputs: 0 };
    Object.assign(window, { soundCounts: counts });
    const speak = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = (utterance) => {
      counts.spoken += 1;
      speak(utterance);
    };
    window.AudioContext = class extends window.AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        counts.outputs += 1;
      }
    };
  });
const soundsIn = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { soundCounts?: object }).soundCounts ?? "새 문서",
  );

test("AI 읽기 수업의 카드는 기기 음성을 부르지 않고 소리 출력을 깨운 채 같은 문서에서 수업으로 간다", async ({
  page,
}) => {
  await withTutor(async () => {
    await openList(page);
    await page.waitForLoadState("networkidle");
    await countSounds(page);
    await card(page, TITLES[0]).click();
    await page.waitForURL(sessionPath);
    await expect(page.locator(".tutor-app main")).not.toBeEmpty();
    expect(await soundsIn(page)).toEqual({ spoken: 0, outputs: 1 });
  });
});

test("같은 목록의 고정 수업 카드는 전과 같이 기기 음성을 부른다", async ({
  page,
}) => {
  await withTutor(async () => {
    await openList(page);
    await page.waitForLoadState("networkidle");
    await countSounds(page);
    await page.locator("[data-current-unit] button").first().click();
    await page.waitForURL(sessionPath);
    const sounds = (await soundsIn(page)) as { spoken: number };
    expect(sounds.spoken).toBeGreaterThan(0);
  });
});
