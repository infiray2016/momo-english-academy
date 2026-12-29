// 6단계가 아닌 단계 · 우리말로 묻는 수업도 수업 파일만으로 끝까지 돈다(읽기 수업을 앱으로 AC-R15). 4단계의 시험용 수업을 쓴다.
import { closeE2eDb, resetHousehold } from "./db";
import { pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, test } from "./fixtures";
import {
  DONE,
  dropTutorLessons,
  KO_FILE,
  openKit,
  packOf,
  plain,
  putReadingLevel,
  SWAP_WAIT_MS,
  T,
  teacherCalls,
  teacherRule,
  viewOf,
  withTutorHome,
} from "./tutor-kit";
import { traceRead } from "./tutor-look";

const pack = packOf(KO_FILE);
const CHECKS = ["c1", "c2", "c4"];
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

test("AC-R15 4단계 · 우리말 물음의 수업이 목록에서 끝 종이까지 돈다", async ({
  page,
  hasTouch,
}) => {
  test.setTimeout(240_000);
  await withTutorHome({ files: [KO_FILE] }, async () => {
    await pushFakeAi([teacherRule({ file: KO_FILE, checks: CHECKS })]);
    const kit = await openKit(page, { pack, name: "ko", isTouch: hasTouch });
    const items = new Map(
      [
        ...pack.checks,
        ...pack.more,
        ...pack.newStories.flatMap((n) => n.items),
      ].map((i) => [i.id, i]),
    );
    /** 지금 놓인 문제의 물음이 우리말인지 보고 맞힌다. */
    const solve = async () => {
      const { id } = await kit.deskOf();
      const item = items.get(id);
      if (!item) throw new Error(`책상의 ${id} 은 문제가 아니다`);
      await expect(page.locator(".paper .question-slip")).toContainText(
        item.askKo,
      );
      await kit.look(id);
      await kit.pick(item, false);
      const { now } = await kit.send(id, () =>
        kit.press(kit.button(DONE[item.kind])),
      );
      expect(now.mark?.verdict, id).toBe("right");
      return id;
    };
    /** 읽는 표시가 지나간 문장. 다 들을 때까지 둔다. */
    const listen = async (isPlain: boolean) => {
      await page.evaluate(traceRead);
      await kit.press(isPlain ? page.locator(".read-all") : kit.main());
      await kit.mainIs("듣는 동안", T.quit);
      await expect(kit.main()).toHaveText(T.pass, { timeout: 60_000 });
      const { lines } = await page.evaluate(
        () => window.__trace?.now() ?? { lines: [], mains: [] },
      );
      // 큰 단추가 바뀐 바로 뒤의 누름은 앞 누름의 되풀이로 보아 받지 않는다
      await page.waitForTimeout(SWAP_WAIT_MS);
      return lines.flatMap((l) => l.id ?? []);
    };

    await kit.openLesson();
    await kit.look("story");
    const all = pack.story.sentences.map((s) => s.id);
    expect(await listen(true)).toEqual(all);
    expect(await listen(false)).toEqual(all);
    expect(await kit.bubbleKo()).toBe(plain(pack.afterReadKo));
    await kit.look("read-done");
    await kit.send("계속해요", () => kit.press(kit.main()));
    await kit.press(kit.button("소리 끄기"));
    const solved: string[] = [];
    for (const _ of CHECKS) solved.push(await solve());
    expect(solved).toEqual(CHECKS);

    // 안내문에는 그 단계의 것이 들어가고, 영어로 물으라고 하지 않는다
    const [call] = await teacherCalls();
    const sent = JSON.stringify(call?.body);
    expect(sent).toContain(`${pack.level}단계`);
    expect(sent).not.toMatch(/6단계|빈칸 없는 영어 물음|물음은 영어로 보/);

    await kit.checkSlip("마치는 쪽지");
    for (const [i, ko] of ["same", "new"].entries()) {
      const paper = await kit.openAfter(T.more, ".after-more");
      await kit.look(`more-${ko}`);
      const { after } = await kit.stateOf();
      await kit.send(`묶음 ${ko}`, () =>
        kit.press(paper.locator(".more-side").nth(i)),
      );
      if (ko === "new") await kit.send("새 글", () => kit.press(kit.main()));
      const count = after?.more?.[ko === "same" ? "same" : "new"].count ?? 0;
      expect(count, ko).toBeGreaterThan(0);
      for (let n = 0; n < count; n += 1) await solve();
      await kit.checkSlip(`묶음 ${ko} 뒤`);
      if ((await kit.stateOf()).after?.more == null) break;
    }
    await kit.endBySlip();
    await kit.look("recap");
    await expect(page.locator(".kind-recap")).toContainText(pack.story.title);
    await kit.finish();
  });
});
