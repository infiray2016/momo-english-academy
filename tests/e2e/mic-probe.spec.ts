// 마이크 점검 쪽(/dev/mic-probe, 브리프 task-mic-probe 2026-11-06)이 접근 쿠키 뒤에서 뜨고 '자동 W 라운드 2'(fix 8) · '자동 W 라운드'(fix 7) · 전략 단추 전부 · '지금 눌러 말하기'(꺼짐) · 지금 한 일 고르기 · 기록 복사 단추가 있다(fix 1 F · G, fix 2 H~M).
// 실제 듣기 확인은 요청자 iPad 몫이다(이 시험은 가짜 음성으로 쪽이 뜨는지만 본다).
import { BUTTON_STRATEGIES } from "../../src/app/dev/mic-probe/probe-log";
import {
  MIC_TEXT,
  S_ARM_TEXT,
  S_TEXT,
  sAgainText,
} from "../../src/app/dev/mic-probe/probe-text";
import { expect, test } from "./fixtures";

test("마이크 점검 쪽이 뜨고 전략 단추 전부와 지금 한 일 고르기 · 기록 복사 단추가 있다", async ({
  page,
}) => {
  await page.goto("/dev/mic-probe");
  await expect(page.getByTestId("mic-probe")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await expect(page.getByText(MIC_TEXT.guide)).toBeVisible();
  // A 라운드(브리프 task-probe): '자동 A 라운드(받아 온 소리)' 단추(맨 위) · 안내 글 · 횟수 고르기(누르지 않는다 — 라운드는 요청자 iPad 몫).
  // 새로 연 쪽은 speechSynthesis 를 부른 적이 없어 새로 고침 안내가 없다
  await expect(
    page.getByRole("button", { name: MIC_TEXT.roundAStart, exact: true }),
  ).toBeEnabled();
  await expect(page.getByText(MIC_TEXT.roundAGuide)).toBeVisible();
  await expect(page.getByTestId("mic-round-a-count-3")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("mic-round-a-synth-used")).toHaveCount(0);
  // fix 8: '자동 W 라운드 2' 단추(맨 위)와 요청자 안내 글(누르지 않는다)
  await expect(
    page.getByRole("button", { name: MIC_TEXT.round2Start, exact: true }),
  ).toBeEnabled();
  await expect(page.getByText(MIC_TEXT.round2Guide)).toBeVisible();
  // fix 7: '자동 W 라운드' 단추와 요청자 안내 글(라운드는 요청자 iPad 몫이라 누르지 않는다)
  await expect(
    page.getByRole("button", { name: MIC_TEXT.roundStart, exact: true }),
  ).toBeEnabled();
  await expect(page.getByText(MIC_TEXT.roundGuide)).toBeVisible();
  for (const strategy of BUTTON_STRATEGIES) {
    await expect(
      page.getByRole("button", { name: MIC_TEXT.strategy[strategy] }),
    ).toBeVisible();
  }
  // F · G 의 '지금 눌러 말하기'는 읽기 전에는 꺼져 있다
  await expect(
    page.getByRole("button", { name: MIC_TEXT.pressNow }),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: MIC_TEXT.copy })).toBeVisible();
  await expect(page.getByTestId("mic-reset")).toHaveValue("as-is");
});

// S 라운드의 연기 시험(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-keep): 한 번 누르면 실제 쪽에서 혼자 돌며 기록을 보내고, 기기에 남긴 기록을 쪽을
// 새로 열 때 스스로 다시 보내는지만 본다(무음 상태와 되살림은 단위 시험과 iPad 몫). 갈래 둘 · 묶음 하나 · 다시 보내기 간격 0.6초로 줄인다.
test("'혼자 도는 점검'은 시작 한 번으로 갈래를 넘기며 기록을 보내고, 쪽을 새로 열면 끝난 판을 다시 보낸다", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  type Line = {
    kind?: string;
    part?: string;
    run?: string;
    seq?: number;
    resent?: number;
    edge?: string;
    sent?: number;
    failed?: number;
  };
  const logs: Line[] = [];
  const statuses: number[] = [];
  const isLog = (url: string) => url.endsWith("/api/dev/mic-probe-log");
  page.on("request", (request) => {
    if (!isLog(request.url())) return;
    const line = JSON.parse(request.postData() ?? "{}") as Line;
    if (line.kind === "roundS") logs.push(line);
  });
  page.on("response", (response) => {
    if (isLog(response.url())) statuses.push(response.status());
  });
  const url =
    "/dev/mic-probe?arms=ga,na&n=1&min=1&hold=2500&short=0&long=0&src=out&keep=0.01&keepn=0";
  await page.goto(url);
  const section = page.getByTestId("mic-round-s");
  await page.getByTestId("mic-round-s-start").click();
  await expect(section).toHaveAttribute("data-step", "gate");
  const status = page.getByTestId("mic-round-s-status");
  await expect(status).toContainText(S_ARM_TEXT.ga, { timeout: 40_000 });
  await expect(status).toContainText(S_ARM_TEXT.na, { timeout: 20_000 });
  await page.getByTestId("mic-round-s-stop").click();
  await expect(section).toHaveAttribute("data-step", "done");
  await expect.poll(() => logs.at(-1)?.part).toBe("end");
  const first = [...logs];
  expect(first.map((line) => line.part)).toEqual(
    expect.arrayContaining(["begin", "gate", "lines", "end"]),
  );
  expect(first.map((line) => line.seq)).toEqual(first.map((_, i) => i + 1));
  expect(first.filter((line) => "resent" in line)).toEqual([]);

  await page.waitForTimeout(1_000);
  expect(logs).toHaveLength(first.length);
  await page.goto(url);
  await expect(page.getByTestId("mic-round-s-again")).toHaveText(
    sAgainText(first.length),
    { timeout: 20_000 },
  );
  const again = logs.slice(first.length);
  expect(again.map((line) => [line.part, line.seq, line.resent])).toEqual([
    ["resent", undefined, 1],
    ...first.map((line) => [line.part, line.seq, 1]),
    ["resent", undefined, 1],
  ]);
  expect(new Set(logs.map((line) => line.run)).size).toBe(1);
  expect(again.at(-1)).toMatchObject({
    edge: "end",
    sent: first.length,
    failed: 0,
  });

  // 앞 판이 남아 있어도 새 판은 곧바로 시작하고, 앞 판은 뒤에서 다시 보낸다(간격이 지났으므로)
  await page.waitForTimeout(1_000);
  const before = logs.length;
  await page.getByTestId("mic-round-s-start").click();
  await expect(section).toHaveAttribute("data-step", "gate");
  await expect(page.getByTestId("mic-round-s-together")).toHaveText(
    S_TEXT.sendTogether,
  );
  await expect(page.getByTestId("mic-round-s-together")).toHaveCount(0, {
    timeout: 20_000,
  });
  const second = logs.slice(before);
  expect(second[0]).toMatchObject({ part: "begin", seq: 1 });
  expect(second[0]).not.toHaveProperty("resent");
  const behind = second.filter((line) => line.resent === 2);
  expect(behind).toHaveLength(first.length + 2);
  expect(new Set(behind.map((line) => line.run))).toEqual(
    new Set([first[0]?.run]),
  );
  expect(behind.at(-1)).toMatchObject({ edge: "end", sent: first.length });
  await page.getByTestId("mic-round-s-stop").click();
  await expect(section).toHaveAttribute("data-step", "done");
  await expect.poll(() => statuses.length).toBe(logs.length);
  expect(new Set(statuses)).toEqual(new Set([204]));
  expect(errors).toEqual([]);
});
