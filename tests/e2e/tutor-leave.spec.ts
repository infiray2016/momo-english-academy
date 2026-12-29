// AI 읽기 수업을 떠나고, 돌아오고, 여는 때(읽기 수업을 앱으로 AC-R6 · AC-R7): 떠나면 소리를 청하지 않고, 쓰던 글이 남고, 기다리던 응답이 저절로 보인다.
// 단위 시험은 화면을 한 번 그리기만 하므로, 떠날 때와 돌아온 때에 하는 일은 이 파일만 본다.
import type { Page } from "@playwright/test";
import type { FakeRule } from "../fixtures/ai/fake-anthropic";
import { closeE2eDb, resetHousehold } from "./db";
import { pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, test } from "./fixtures";
import {
  dropTutorLessons,
  openKit,
  packOf,
  putReadingLevel,
  STORY_FILE,
  T,
  type TutorKit,
  teacherCalls,
  teacherRule,
  viewOf,
  withTutorHome,
} from "./tutor-kit";
import { traceRead } from "./tutor-look";

const pack = packOf(STORY_FILE);
const lineIds = pack.story.sentences.map((s) => s.id);
const LESSON = { file: STORY_FILE, checks: ["c1", "c3"] };
const NO_SOUND = "지금은 소리를 낼 수 없어요.";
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

/** 6단계 이야기 수업이 있는 집에서 go 를 한다. 수업은 go 가 연다. */
async function atHome(
  page: Page,
  {
    name,
    isTouch,
    canHear = false,
    rules = [teacherRule(LESSON)],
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
    await go(kit);
    await kit.finish();
  });
}
/** 소리를 청한 수와, 주소가 홈으로 바뀐 순간의 그 수. 시험에 닿는 차례는 기계의 빠르기에 따라 바뀌므로 화면 안에서 센다. */
type AskCount = { sent: number; atHome: number | null };
const countAsks = () => {
  const count: AskCount = { sent: 0, atHome: null };
  Object.assign(window, { __asks: count });
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (String(input).includes("/api/tts/speak")) count.sent += 1;
    return realFetch(input, init);
  };
  const realPush = history.pushState.bind(history);
  history.pushState = (data, unused, url) => {
    realPush(data, unused, url);
    if (location.pathname === "/") count.atHome = count.sent;
  };
};
const asksOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { __asks: AskCount }).__asks);
const goHome = async (kit: TutorKit) => {
  await kit.press(kit.page.locator(".home-button"));
  await kit.page.waitForURL((url) => url.pathname === "/");
};

test("AC-R7 선생님이 읽는 중에 '홈'을 누르면 그 뒤로 새 소리를 청하지 않는다", async ({
  page,
  hasTouch,
}) => {
  await atHome(
    page,
    { name: "leave", isTouch: hasTouch, canHear: true },
    async (kit) => {
      await kit.openLesson();
      await page.evaluate(countAsks);
      await page.evaluate(traceRead);
      await kit.press(kit.main());
      await page.waitForFunction(
        (id) => window.__trace?.now().lines.at(-1)?.id === id,
        lineIds[2],
        { timeout: 60_000, polling: 20 },
      );
      await goHome(kit);
      // 아직 청하지 않은 문장이 있어야, 그 뒤로 청하지 않은 것을 볼 수 있다
      const last = pack.story.sentences.at(-1)?.en ?? "";
      expect(kit.soundsNow().some((text) => last.includes(text))).toBe(false);
      // 한 문장이 1초 안에 지나가므로, 이어 읽고 있었다면 그사이 여러 번 청한다
      await page.waitForTimeout(4000);
      const { sent, atHome } = await asksOf(page);
      expect(atHome).toBeGreaterThan(0);
      expect(sent).toBe(atHome);
    },
  );
});

test("AC-R6 질문 칸에 쓰던 글이 홈에 다녀오거나 새로 고쳐도 남는다", async ({
  page,
  hasTouch,
}) => {
  await atHome(page, { name: "draft", isTouch: hasTouch }, async (kit) => {
    await kit.openLesson();
    const box = page.getByLabel("선생님께 물어볼 말");
    const openBox = async () => {
      if (!(await box.isVisible())) await kit.press(kit.button(T.ask));
    };
    await openBox();
    await box.fill("doughnuts 가 뭐예요?");
    await goHome(kit);
    await kit.openLesson();
    await openBox();
    await expect(box).toHaveValue("doughnuts 가 뭐예요?");
    // 새로 고칠 때(pagehide)에도 마지막으로 쓴 글이 남는다
    await box.fill("doughnuts 가 무슨 뜻이에요?");
    await page.reload();
    await page.waitForSelector('.room .paper[data-paper="m1"]');
    await kit.settle();
    await openBox();
    await expect(box).toHaveValue("doughnuts 가 무슨 뜻이에요?");
    expect(await teacherCalls()).toHaveLength(0);
  });
});

test("AC-R6 응답을 기다리는 중에 새로 고쳐도 응답이 저절로 보이고 선생님을 다시 부르지 않는다", async ({
  page,
  hasTouch,
}) => {
  await atHome(
    page,
    {
      name: "wait",
      isTouch: hasTouch,
      rules: [teacherRule(LESSON, { firstDelayMs: 5000 })],
    },
    async (kit) => {
      await kit.openLesson();
      await kit.press(kit.main());
      await expect(page.locator(".waiting")).toBeVisible();
      await expect.poll(async () => (await teacherCalls()).length).toBe(1);
      await page.reload();
      // 돌아온 화면은 아직 기다리는 중이다
      await expect(
        page.locator('.live-shell[data-phase="teacher"]'),
      ).toBeVisible();
      await expect(page.locator(".waiting")).toBeVisible();
      await expect(page.locator('.room .paper[data-paper="c1"]')).toBeVisible({
        timeout: 15_000,
      });
      await kit.childTurn();
      expect((await kit.stateOf()).turn).toBe(1);
      expect(await teacherCalls()).toHaveLength(1);
    },
  );
});

/** 수업 화면의 코드 조각을 받을 때마다 hold 를 거친다. 거짓을 주면 망이 끊긴 것처럼 막는다. 청한 횟수를 준다. */
async function holdCode(page: Page, hold: () => Promise<boolean>) {
  let asks = 0;
  await page.route("**/_next/static/chunks/*.js*", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes("하던 수업을 이어서")) {
      asks += 1;
      if (!(await hold())) return route.abort("connectionfailed");
    }
    // 그사이 다른 쪽으로 떠났으면 답하지 못해도 된다
    return route.fulfill({ response, body }).catch(() => undefined);
  });
  return () => asks;
}
const pressCard = async (kit: TutorKit) => {
  await kit.page.goto("/reading/lessons");
  await expect(
    kit.page.locator("[data-lesson-board][data-hydrated]"),
  ).toHaveCount(1);
  await kit.press(
    kit.page
      .locator("[data-tutor-lessons]")
      .getByRole("button", { name: pack.titleKo }),
  );
};

test("AC-R6 수업 화면의 코드를 받지 못하면 알리고, '다시 해 볼래요'를 누르면 열린다", async ({
  page,
  hasTouch,
}) => {
  await atHome(page, { name: "code", isTouch: hasTouch }, async (kit) => {
    let isDown = true;
    const asks = await holdCode(page, async () => !isDown);
    await pressCard(kit);
    await expect(page.locator("[data-app-error]")).toBeVisible({
      timeout: 20_000,
    });
    // 한 번 막힌 것은 묶는 도구가 스스로 다시 받는다. 두 번 막혀야 아이에게 알린다
    expect(asks()).toBeGreaterThanOrEqual(2);
    await kit.shot("failed");
    isDown = false;
    await kit.press(page.locator("[data-app-retry]"));
    await page.waitForSelector('.room .paper[data-paper="m1"]');
    await expect(page.locator("[data-app-error]")).toHaveCount(0);
    await kit.childTurn();
  });
});

test("AC-R6 수업을 여는 동안 기다림 표시 하나가 그대로 있고 '홈'이 눌린다", async ({
  page,
  hasTouch,
}) => {
  await atHome(page, { name: "opening", isTouch: hasTouch }, async (kit) => {
    const late = () => new Promise<void>((done) => setTimeout(done, 1000));
    await holdCode(page, async () => {
      await late();
      return true;
    });
    // 첫 상태는 '홈'을 누른 뒤에 준다. 정한 시간만 붙들면 느린 기계에서 누르기 전에 수업이 열린다
    let giveState = () => {};
    const stateHeld = new Promise<void>((done) => {
      giveState = done;
    });
    await page.route(/\/api\/tutor\/[0-9a-f-]+\?enter=1/, async (route) => {
      await stateHeld;
      await route.continue().catch(() => undefined);
    });
    const opening = page.locator("[data-tutor-opening]");
    await pressCard(kit);
    await opening.waitFor();
    await opening.evaluate((node) => node.setAttribute("data-first", ""));
    // 코드가 와서 첫 상태를 읽는 동안에도 같은 표시다
    await page.waitForSelector(".tutor-app", { state: "attached" });
    await expect(opening).toHaveCount(1);
    await expect(opening).toHaveAttribute("data-first", "");
    await kit.shot("opening");
    await kit.press(opening.getByRole("link", { name: "홈" }));
    await page.waitForURL((url) => url.pathname === "/");
    // 다시 들어가면 표시가 걷히고 수업이 보인다
    giveState();
    await kit.openLesson();
    await expect(opening).toHaveCount(0);
  });
});

/** 문제를 내기 전에 끝내, 끝난 종이까지 간다. */
const endLesson = async (kit: TutorKit) => {
  await kit.press(kit.button("그만할래요"));
  await kit.endBySlip();
  await kit.settle();
};

test("AC-R7 끝난 종이에서도 소리를 낼 수 있으면 안내가 없고, 말풍선의 '듣기'와 영어 문장이 들린다", async ({
  page,
  hasTouch,
}) => {
  const [first] = pack.story.sentences;
  if (!first) throw new Error("글에 문장이 없다");
  const endLine = { en: first.en, ko: first.ko };
  await atHome(
    page,
    {
      name: "recap",
      isTouch: hasTouch,
      canHear: true,
      rules: [teacherRule({ ...LESSON, endLine })],
    },
    async (kit) => {
      await kit.openLesson();
      const hears = async (where: string) => {
        await expect(page.getByText(NO_SOUND), where).toHaveCount(0);
        for (const name of [`${endLine.en} 듣기`, "듣기"]) {
          const from = kit.soundsNow().length;
          await kit.press(kit.button(name));
          await expect
            .poll(() => kit.soundsNow().length, { message: `${where} ${name}` })
            .toBeGreaterThan(from);
          // 다 읽은 뒤라야 다음 누름이 멈춤이 아니라 새로 읽기가 된다
          await expect(
            page.locator(".bubble .is-playing, .bubble .is-reading"),
          ).toHaveCount(0);
        }
      };
      // 맺은 뒤라야 끝난 수업을 다시 열 수 있다
      await kit.press(kit.button("소리 끄기"));
      await kit.send("계속해요", () => kit.press(kit.main()));
      for (const id of LESSON.checks) {
        const item = pack.checks.find((c) => c.id === id);
        if (!item) throw new Error(`수업 파일에 없는 문항: ${id}`);
        await kit.pick(item, false);
        await kit.send(id, () => kit.press(kit.main()));
      }
      await kit.checkSlip("마치는 쪽지");
      await kit.press(kit.button("소리 켜기"));
      await kit.endBySlip();
      await kit.settle();
      await kit.shot("ended");
      await hears("방금 끝낸 때");
      await page.reload();
      await page.waitForSelector(".kind-recap");
      await kit.settle();
      await kit.shot("reopened");
      await hears("다시 연 때");
    },
  );
});

test("AC-R7 소리를 낼 수 없는 서버에서는 끝난 종이에도 안내가 나온다", async ({
  page,
  hasTouch,
}) => {
  await atHome(page, { name: "mute", isTouch: hasTouch }, async (kit) => {
    await kit.openLesson();
    await expect(page.getByText(NO_SOUND)).toBeVisible();
    await endLesson(kit);
    await expect(page.getByText(NO_SOUND)).toBeVisible();
    expect(kit.soundsNow()).toEqual([]);
  });
});
