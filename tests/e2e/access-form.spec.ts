// 접근 코드 폼의 응답별 문구 · 동작(4절 접근 코드 행 · C57 · 7절 네트워크 행, plan-p03b 값 8, 검토 M-4), 초대 링크와 집 이름 확인(13절 C367).
// 제출 끝점은 page.route 로 흉내 내므로 DB 가 필요 없다.
import { expect, type Page, test } from "@playwright/test";

const SUBMIT_ROUTE = "**/access/submit";
const ACCESS_LABEL = "가족 코드";
const ACCESS_BUTTON = "들어가기";
const MESSAGES = {
  wrong: "코드가 맞지 않아요. 다시 넣어 주세요",
  locked: "잠시 뒤에 다시 넣어 주세요",
  offline: "인터넷이 끊겼어요. 연결되면 다시 해요",
  other: "지금은 들어갈 수 없어요. 잠시 뒤에 다시 해 주세요",
} as const;
/** 견본 입력(접근 코드 꼴만 맞춘 가짜, 끝점은 흉내다). */
const SAMPLE_CODE = "SampleCode0000";

async function openForm(page: Page) {
  const response = await page.goto("/access");
  expect(response?.status()).toBe(401);
  return page.getByLabel(ACCESS_LABEL);
}

async function submitWith(
  page: Page,
  respond: Parameters<Page["route"]>[1],
): Promise<number> {
  let calls = 0;
  await page.route(SUBMIT_ROUTE, async (route, request) => {
    calls += 1;
    await respond(route, request);
  });
  const input = await openForm(page);
  await input.fill(SAMPLE_CODE);
  await page.getByRole("button", { name: ACCESS_BUTTON }).click();
  return calls;
}

test("접근 코드 폼: 틀리면(401) 틀림 문구를 보이고 입력칸을 비운 뒤 초점을 돌린다", async ({
  page,
}) => {
  await submitWith(page, (route) =>
    route.fulfill({ status: 401, json: { result: "wrong" } }),
  );
  await expect(page.getByRole("status")).toHaveText(MESSAGES.wrong);
  const input = page.getByLabel(ACCESS_LABEL);
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
});

test("접근 코드 폼: 잠기면(429) 잠김 문구를 보이고 남은 분을 보이지 않는다", async ({
  page,
}) => {
  await submitWith(page, (route) =>
    route.fulfill({
      status: 429,
      json: { result: "locked" },
      headers: { "retry-after": "900" },
    }),
  );
  await expect(page.getByRole("status")).toHaveText(MESSAGES.locked);
  await expect(page.getByLabel(ACCESS_LABEL)).toBeFocused();
});

test("접근 코드 폼: 그 밖(503)은 '지금은 들어갈 수 없어요' 문구다", async ({
  page,
}) => {
  await submitWith(page, (route) =>
    route.fulfill({ status: 503, json: { result: "not_configured" } }),
  );
  await expect(page.getByRole("status")).toHaveText(MESSAGES.other);
  await expect(page.getByLabel(ACCESS_LABEL)).toBeFocused();
});

test("접근 코드 폼: 연결이 끊기면 끊김 문구다", async ({ page }) => {
  await submitWith(page, (route) => route.abort("internetdisconnected"));
  await expect(page.getByRole("status")).toHaveText(MESSAGES.offline);
  await expect(page.getByLabel(ACCESS_LABEL)).toBeFocused();
});

test("접근 코드 폼: 맞으면(204) 홈으로 간다", async ({ page }) => {
  const calls = await submitWith(page, (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.waitForURL((url) => url.pathname === "/");
  expect(calls).toBe(1);
});

test("접근 코드 폼: 빈 칸(공백만 포함)이면 요청 없이 입력칸에 초점만 둔다", async ({
  page,
}) => {
  let calls = 0;
  await page.route(SUBMIT_ROUTE, async (route) => {
    calls += 1;
    await route.fulfill({ status: 401, json: { result: "wrong" } });
  });
  const input = await openForm(page);
  for (const value of ["", "   "]) {
    await input.fill(value);
    await page.getByRole("button", { name: ACCESS_BUTTON }).click();
    await expect(input).toBeFocused();
    await expect(page.getByRole("status")).toHaveText("");
  }
  expect(calls).toBe(0);
});

// ── 집 이름 확인 · 초대 링크 ──

/** 견본 링크의 코드와 집 이름(지어낸 것, 끝점은 흉내다). */
const LINK_CODE = "ABCDEFGH2345";
const HOME_NAME = "구름네";
const ASK = "이 집이 맞나요?";
/** 링크로 온 때의 물음(C372). */
const LINK_ASK = "이 이름으로 초대받으셨나요?";

/** 집 이름을 먼저 주고 '네'를 누른 요청에 204 를 주는 끝점. 받은 본문을 모은다. */
async function askingEndpoint(page: Page) {
  const bodies: unknown[] = [];
  await page.route(SUBMIT_ROUTE, async (route, request) => {
    const body = request.postDataJSON();
    bodies.push(body);
    await route.fulfill(
      body.confirmed
        ? { status: 204 }
        : { status: 200, json: { result: "confirm", home: HOME_NAME } },
    );
  });
  return bodies;
}

test("접근 코드 폼: 넣는 글자가 보이고, 집 이름에 '네'를 눌러야 들어간다", async ({
  page,
}) => {
  const bodies = await askingEndpoint(page);
  const input = await openForm(page);
  await expect(input).toHaveAttribute("type", "text");
  await expect(input).toHaveAttribute("autocomplete", "current-password");
  await input.fill("gureum1");
  await page.getByRole("button", { name: ACCESS_BUTTON }).click();
  const heading = page.getByRole("heading", { name: ASK });
  await expect(heading).toContainText(HOME_NAME);
  await expect(heading).toBeFocused();
  await page.screenshot({ path: "test-results/access-ask.png" });
  expect(bodies).toEqual([{ code: "gureum1", confirmed: false }]);
  await page.getByRole("button", { name: "네", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toEqual({ code: "gureum1", confirmed: true });
});

test("초대 링크: # 뒤의 코드를 읽어 보내고 주소에서 지운다. '아니요'면 더 보내지 않고 코드 화면으로 돌아온다", async ({
  page,
}) => {
  const bodies = await askingEndpoint(page);
  const response = await page.goto(`/join#${LINK_CODE}`);
  expect(response?.status()).toBe(401);
  const heading = page.getByRole("heading", { name: LINK_ASK });
  await expect(heading).toContainText(HOME_NAME);
  await expect(heading).toContainText("모모 잉글리시 아카데미에 초대받았어요");
  expect(new URL(page.url()).hash).toBe("");
  expect(bodies.at(-1)).toEqual({ code: LINK_CODE, confirmed: false });
  const sent = bodies.length;
  await page.getByRole("button", { name: "아니요" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "들어가지 않았어요. 링크를 보낸 분에게 확인해 주세요",
  );
  await expect(page.getByLabel(ACCESS_LABEL)).toHaveValue("");
  await expect(page.getByLabel(ACCESS_LABEL)).toBeFocused();
  expect(bodies).toHaveLength(sent);
});

test("초대 링크: 확인하는 동안에는 코드 칸을 보이지 않고, 통하지 않으면 정한 가족 코드를 넣는 길과 새 링크를 부탁하는 길을 알린다", async ({
  page,
}) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(SUBMIT_ROUTE, async (route) => {
    await held;
    await route.fulfill({ status: 401, json: { result: "wrong" } });
  });
  await page.goto(`/join#${LINK_CODE}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "확인하고 있어요",
  );
  await expect(page.getByLabel(ACCESS_LABEL)).toHaveCount(0);
  answer();
  await expect(page.getByRole("status")).toHaveText(
    "이 링크는 이제 쓸 수 없어요. 가족 코드를 정했다면 아래 칸에 넣어 주세요. 정한 적이 없으면 보낸 분에게 새 링크를 부탁해 주세요",
  );
  const field = page.getByLabel(ACCESS_LABEL);
  await expect(field).toBeFocused();
  // '아래 칸'이라고 하므로 칸보다 위에 있다
  const [noteBox, fieldBox] = await Promise.all([
    page.getByRole("status").boundingBox(),
    field.boundingBox(),
  ]);
  expect(noteBox?.y).toBeLessThan(fieldBox?.y ?? 0);
});

test("집 이름 확인: '네'를 누를 때 끊기면 그 자리에서 다시 누를 수 있다", async ({
  page,
}) => {
  let offline = true;
  await page.route(SUBMIT_ROUTE, async (route, request) => {
    if (!request.postDataJSON().confirmed)
      return route.fulfill({
        status: 200,
        json: { result: "confirm", home: HOME_NAME },
      });
    if (offline) return route.abort("internetdisconnected");
    return route.fulfill({ status: 204 });
  });
  await page.goto(`/join#${LINK_CODE}`);
  const yes = page.getByRole("button", { name: "네", exact: true });
  await yes.click();
  await expect(page.getByRole("status")).toHaveText(MESSAGES.offline);
  offline = false;
  await yes.click();
  await page.waitForURL((url) => url.pathname === "/");
});
