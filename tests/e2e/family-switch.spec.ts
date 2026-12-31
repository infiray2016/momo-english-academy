// 수업을 열어 둔 채 다른 탭에서 기기의 집을 바꾼 때(다른 가족 13절 C366 · 여러 자녀 spec 설계 4): 쓰던 초고는 어느 집에도 적히지 않고 기기에 남아,
// 우리 집으로 돌아오면 그대로 이어 쓴다. 아이는 두 집에 한 명씩이고 이름은 지어낸 값이다.
import type { BrowserContext } from "@playwright/test";
import { eq } from "drizzle-orm";
import { ACCESS_COOKIE_NAME } from "../../src/core/access-token";
import { issueFamilyToken } from "../../src/core/family/token";
import { profiles, sessions } from "../../src/db/schema/learning";
import { families } from "../../src/db/schema/operations";
import { ATTEMPT_QUEUE_KEY } from "../../src/lib/attempt-queue";
import { addAccessCookie } from "./access-cookie";
import { closeE2eDb, e2eDb, resetHousehold } from "./db";
import { pushFakeAi, resetFakeAi, ruleFor, thinkoutReply } from "./fake-ai";
import { expect, test } from "./fixtures";
import {
  atLevel,
  compositionSample,
  insertSampleLesson,
  openLessonSession,
} from "./lessons";
import { insertSibling } from "./siblings";

const DRAFT = "I have a dog. We play in the park.";
const COOKIE_SECONDS = 3600;
const NONCE_BYTES = 16;
const GENERATION = 1;

const removeGuests = () =>
  e2eDb().delete(families).where(eq(families.isHome, false));
test.beforeEach(async () => {
  await resetHousehold();
  await removeGuests();
  await resetFakeAi();
});
test.afterEach(async () => {
  await resetHousehold();
  await removeGuests();
  await resetFakeAi();
});
test.afterAll(closeE2eDb);

/** 아이가 한 명인 다른 집. */
async function insertGuest(): Promise<string> {
  const now = new Date();
  const [row] = await e2eDb()
    .insert(families)
    .values({
      label: "시험용 별명",
      status: "active",
      codeGeneration: GENERATION,
      ownCodeSetAt: now,
      createdAt: now,
      startedAt: now,
    })
    .returning({ id: families.id });
  if (!row) throw new Error("가족을 넣지 못했다");
  const { profileId } = await insertSibling({ startLevels: { writing: 1 } });
  await e2eDb()
    .update(profiles)
    .set({ familyId: row.id })
    .where(eq(profiles.id, profileId));
  return row.id;
}
/** 이 기기를 그 집으로 바꾼다(다른 탭에서 그 집의 코드를 넣은 것과 같은 쿠키). */
async function enterGuest(
  context: BrowserContext,
  familyId: string,
  url: string,
): Promise<void> {
  await context.addCookies([
    {
      name: ACCESS_COOKIE_NAME,
      value: await issueFamilyToken({
        keyMaterial: process.env.E2E_ACCESS_CODE_HASH ?? "",
        familyId,
        generation: GENERATION,
        now: new Date(),
        ttlSeconds: COOKIE_SECONDS,
        nonce: crypto.getRandomValues(new Uint8Array(NONCE_BYTES)),
      }),
      url,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

test("열어 둔 초고: 다른 탭에서 집을 바꾼 뒤 내도 쓴 글이 사라지지 않고, 우리 집으로 돌아오면 그대로 이어진다", async ({
  page,
  context,
  baseURL,
}) => {
  if (!baseURL) throw new Error("baseURL 이 없다");
  await pushFakeAi([ruleFor("thinkout", thinkoutReply({ done: true }))]);
  const sample = compositionSample();
  await atLevel({ area: "writing", level: sample.level }, async (home) => {
    const guest = await insertGuest();
    const lesson = await insertSampleLesson({ sample });
    const sessionId = await openLessonSession(home, lesson, {
      writingPart: "draft",
    });
    await page.goto(`/session/${sessionId}`);
    await expect(page.locator("[data-activity][data-hydrated]")).toHaveCount(1);
    await page.getByRole("button", { name: "다음" }).click(); // 미리보기
    await page.getByRole("button", { name: "다음" }).click(); // 과제
    const activity = page.locator("[data-activity]");
    await expect(activity).toHaveAttribute("data-activity", "draft");
    // 앞 활동의 답이 서버에 닿은 뒤에 바꾼다. 그 전에 바꾸면 그 답이 거절되며 홈이 먼저 열린다
    await expect
      .poll(() =>
        page.evaluate(
          (key) =>
            (
              JSON.parse(localStorage.getItem(key) ?? '{"items":[]}') as {
                items: unknown[];
              }
            ).items.length,
          ATTEMPT_QUEUE_KEY,
        ),
      )
      .toBe(0);

    await enterGuest(context, guest, baseURL);
    await page.locator("[data-draft-text]").fill(DRAFT);
    await page.getByRole("button", { name: "다 썼어요" }).click();
    // 글 칸을 벗어나는 순간의 자동 저장이 지금 아이의 것이 아니라는 답을 받아, 확인 쪽지보다 홈이 먼저 열린다
    await expect(page).not.toHaveURL(new RegExp(`/session/${sessionId}`));
    const [open] = await e2eDb()
      .select({ status: sessions.status })
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    expect(open?.status).toBe("in_progress");

    await addAccessCookie(context, baseURL);
    await page.goto(`/session/${sessionId}`);
    await expect(page.locator("[data-activity][data-hydrated]")).toHaveCount(1);
    await expect(activity).toHaveAttribute("data-activity", "draft");
    await expect(page.locator("[data-draft-text]")).toHaveValue(DRAFT);
  });
});
