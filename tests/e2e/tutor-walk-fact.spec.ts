// 읽기 6단계 비문학 수업을 목록에서 시작해 끝 종이까지 걷는다(읽기 수업을 앱으로 AC-R7 · R17). 가로 iPad 로 본다.
// 듣다가 낱말을 눌러 끊기고, 이어 듣다가 멈추고, 소리를 끈 채 선생님과 읽는 길과 새 글을 바로 멈추고 '문제 풀래요'로 가는 길이다.
import { closeE2eDb, resetHousehold } from "./db";
import { pushFakeAi, resetFakeAi } from "./fake-ai";
import { test } from "./fixtures";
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
  checks: ["c1", "c3", "c6", "c2", "c7"],
  words: { s4: "hurries", s10: "because", s14: "clever" },
  cutAt: "s3",
  twice: "c2",
  missed: "new",
  isBack: false,
};
const pack = packOf(FACT_FILE);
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

test("AC-R17 비문학 수업을 듣다가 끊고 멈춘 뒤 이어서 끝까지 걷는다", async ({
  page,
  hasTouch,
}) => {
  test.setTimeout(420_000);
  await withTutorHome(
    { files: [STORY_FILE, FACT_FILE], checkBase: 5 },
    async () => {
      await pushFakeAi([
        teacherRule({
          file: FACT_FILE,
          checks: PLAN.checks,
          teach: teachOf(PLAN),
        }),
      ]);
      const kit = await openKit(page, {
        pack,
        name: "fact",
        isTouch: hasTouch,
      });
      await kit.openLesson();
      await walkLesson(kit, PLAN);
      await kit.finish();
    },
  );
});
