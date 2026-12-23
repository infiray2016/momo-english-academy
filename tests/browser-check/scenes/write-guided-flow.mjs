// 문장 틀 쓰기 여섯 자리의 흐름(13절 C270 · C271 · C273): 실제 세션 틀을 가짜 서버로 처음부터 끝내기까지 지나간다.
// 모두 맞음 · 한 칸 틀림 · 두 칸 틀림(이웃한 칸 · 떨어진 칸) · 셋 다 틀림 · AI 를 두 번 다 못 부름 · AI 가 앱의 판정과 어긋난 답을 함.
// 칭찬 · 고칠 곳 · 고친 뒤 까닭, 활동 차례와 내 문장 듣고 따라 말하기에 나온 문장들, 쓰기 확인 호출 수, 쪽 넘침(가로)을 본다. 사진은 WRITE_SHOTS
// 폴더가 있을 때만 남긴다.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const page = "write-guided";

const SHOTS = process.env.WRITE_SHOTS;
const VIEWS = { 가로: [1180, 820], 세로: [820, 1180] };
const RIGHT = [
  ["am", "singer"],
  ["is", "artist"],
  ["mom", "is"],
];
const SAID = [
  "I am a good singer.",
  "My friend is a good artist.",
  "My mom is a good driver.",
];
const put = (at, words) => RIGHT.map((row, i) => (i === at ? words : row));
const AI = {
  praise: "낱말을 끝까지 골라 넣었어요.",
  reason: "누구를 말하는지 보고 골라요.",
};
/** 못 부르거나 어긋난 답이면 쓰는 정해진 칭찬(고칠 곳이 남음 — core FIX_LEFT_LINE_KO)과 시드 '왜'. */
const SAFE = "끝까지 잘 썼어요!";
const WHY_FRIEND = "My friend 는 다른 한 사람이에요. 뒤에 is 를 써요.";
const PAIR = { 0: ["am", "friend"], 1: ["is", "cook"], 2: ["aunt", "is"] };

/**
 * ai: 확인마다의 AI 응답(혼자 · 짝) · pick: 고칠 곳에서 고를 바른 말 · options: 보기 모두 · praise · reason: 화면에 나올 글 ·
 * pairs: 짝으로 나올 문장 · own: 따라 말하기에 차례로 나올 문장.
 */
const FLOWS = [
  { name: "모두 맞음", fill: RIGHT, ai: [AI], pairs: [], own: SAID },
  {
    name: "한 칸 틀림",
    fill: put(1, ["am", "artist"]),
    ai: [AI, AI],
    pick: "is",
    options: ["am", "is"],
    pairs: [1],
    own: SAID,
  },
  {
    name: "이웃한 두 칸 틀림",
    fill: put(2, ["is", "mom"]),
    ai: [AI, AI],
    pick: "mom is",
    options: ["is mom", "mom am", "mom is"],
    pairs: [2],
    own: SAID,
  },
  {
    name: "떨어진 두 칸 틀림",
    fill: put(0, ["singer", "am"]),
    ai: [AI, AI],
    pick: "am a good singer",
    options: ["singer a good am", "is a good singer", "am a good singer"],
    pairs: [0],
    own: SAID,
  },
  {
    name: "셋 다 틀림",
    fill: [
      ["is", "singer"],
      ["am", "artist"],
      ["mom", "am"],
    ],
    ai: [AI, AI],
    pick: "am",
    options: ["is", "am"],
    pairs: [0, 1, 2],
    own: SAID.slice(0, 1),
  },
  {
    name: "AI 실패",
    fill: put(1, ["am", "artist"]),
    ai: ["fail", "fail"],
    praise: SAFE,
    reason: WHY_FRIEND,
    pick: "is",
    options: ["am", "is"],
    pairs: [1],
    own: SAID,
  },
  {
    name: "AI 가 어긋난 답",
    fill: put(1, ["am", "artist"]),
    ai: [{ praise: "세 문장이 모두 맞았어요!", contrary: true }, AI],
    praise: SAFE,
    reason: WHY_FRIEND,
    pick: "is",
    options: ["am", "is"],
    pairs: [1],
    own: SAID,
  },
];

const exact = (p, name) => p.getByRole("button", { name, exact: true });
const callsOf = (p, name) =>
  p.evaluate(
    (n) => window.__write.calls.filter((c) => c.name === n).map((c) => c.input),
    name,
  );

/** 문장마다 단어 상자의 말을 빈칸 차례로 누른다. */
async function fill(p, rows) {
  for (const [i, words] of rows.entries())
    for (const word of words)
      await p
        .locator(`[data-guided-sentence="${i}"] [data-word-chip="${word}"]`)
        .first()
        .click();
  await exact(p, "다 썼어요").click();
}

/** 오늘 배울 것부터 문장 틀 쓰기 앞까지(같이 해 보기는 정답 is 를 누르면 저절로 넘어간다). */
async function toSolo(p) {
  for (let i = 0; i < 12; i++) {
    const card = p.locator("[data-activity]");
    const kind = await card.getAttribute("data-activity");
    if (kind === "writing-guided") return;
    const no = await card.getAttribute("data-activity-no");
    await p
      .getByRole("button", {
        name: kind === "together" ? /^is$/ : /^(시작|다음)$/,
      })
      .last()
      .click();
    await p
      .waitForFunction(
        (before) =>
          document
            .querySelector("[data-activity]")
            ?.getAttribute("data-activity-no") !== before,
        no,
      )
      .catch(() => {
        throw new Error(`${kind} 에서 다음으로 넘어가지 않았어요`);
      });
  }
  throw new Error("문장 틀 쓰기에 닿지 못했어요");
}

export async function run({ browserType, url, check }) {
  const browser = await browserType.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const [view, [width, height]] of Object.entries(VIEWS)) {
    for (const flow of FLOWS) {
      const label = `${view} · ${flow.name}`;
      const context = await browser.newContext({ viewport: { width, height } });
      const p = await context.newPage();
      p.setDefaultTimeout(15000);
      await p.addInitScript(
        ([checks, heard]) => {
          window.__writeChecks = checks;
          window.__writeHeard = heard;
        },
        [flow.ai, flow.own],
      );
      const shot = async (name) => {
        if (SHOTS)
          await p.screenshot({
            path: join(SHOTS, `${label.replaceAll(" ", "")}-${name}.png`),
          });
      };
      const shown = (text) => p.getByText(text, { exact: true }).isVisible();
      await p.goto(url());
      await toSolo(p);
      await shot("쓰기");
      await fill(p, flow.fill);
      const next = exact(p, "다음");
      await p.locator('[data-guided-writing="result"]').waitFor();
      check(
        `${label}: 칭찬 한 줄`,
        await shown(flow.praise ?? AI.praise),
        flow.praise ?? AI.praise,
      );
      if (flow.pick) {
        await p.locator("[data-fix-spot]").click();
        const options = await p
          .locator("[data-fix-option]")
          .evaluateAll((list) =>
            list.map((e) => e.getAttribute("data-fix-option")),
          );
        check(
          `${label}: 보기`,
          [...options].sort().join() === [...flow.options].sort().join(),
          options.join(" | "),
        );
        await shot("고칠곳");
        // 틀린 보기를 먼저 고르면 다시 고르게 하고, 바른 보기를 고른 뒤에만 '잘 고쳤어요!'
        await p.locator(`[data-fix-option="${flow.options[0]}"]`).click();
        check(
          `${label}: 틀린 보기는 '잘 고쳤어요!' 없음`,
          !(await shown("잘 고쳤어요!")) && (await next.count()) === 0,
        );
        await p.locator(`[data-fix-option="${flow.pick}"]`).click();
        await p.locator("[data-fix-done]").waitFor();
        check(
          `${label}: '잘 고쳤어요!'와 까닭`,
          (await shown("잘 고쳤어요!")) &&
            (await shown(flow.reason ?? AI.reason)),
          flow.reason ?? AI.reason,
        );
        await shot("고친뒤");
      } else {
        check(
          `${label}: 고칠 곳 · '잘 고쳤어요!' 없음`,
          (await p.locator("[data-fix-spot], [data-fix-done]").count()) === 0,
        );
        await shot("결과");
      }
      const wide = await p.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      check(`${label}: 결과 화면 가로 넘침 없음`, wide <= 0, `${wide}px`);
      await next.click();
      const want = [...(flow.pairs.length > 0 ? ["spare"] : []), "own"];
      const seen = [];
      const own = [];
      if (flow.pairs.length > 0) {
        await p.locator('[data-activity="spare"]').waitFor();
        seen.push("spare");
        await fill(
          p,
          flow.pairs.map((i) => PAIR[i]),
        );
        await p.locator('[data-guided-writing="result"]').waitFor();
        check(
          `${label}: 짝이 모두 맞으면 '혼자 해냈어요!'`,
          await shown("혼자 해냈어요!"),
        );
        await shot("짝결과");
        await next.click();
      }
      await p.locator('[data-activity="writing-own-repeat"]').waitFor();
      seen.push("own");
      // 문장마다 보이는 글을 모으고 말하기를 누른다(가짜 인식이 그 문장을 차례로 돌려준다)
      for (let i = 0; ; i++) {
        const card = p.locator(`[data-own-repeat="${i}"]`);
        const gone = await p.waitForFunction(
          (n) =>
            window.__write.calls.some((c) => c.name === "finishSession") ||
            document.querySelector(`[data-own-repeat="${n}"]`) !== null,
          i,
        );
        await gone.dispose();
        if ((await card.count()) === 0) break;
        own.push(
          (await card.locator('[lang="en"]').first().innerText()).trim(),
        );
        // 화면이 뜨며 그 문장을 읽어 준 뒤에 누른다(뜨는 순간의 누름은 읽기 시작에 묻힌다)
        await p.waitForFunction(
          (text) => window.__fakeSpeech.spoken.at(-1) === text,
          own[i],
        );
        await p.waitForTimeout(300);
        await exact(p, "말하기").click();
      }
      await p.waitForFunction(() =>
        window.__write.calls.some((c) => c.name === "finishSession"),
      );
      check(
        `${label}: 활동 차례`,
        seen.join() === want.join(),
        seen.join(" → "),
      );
      check(
        `${label}: 들려준 문장`,
        own.join() === flow.own.join(),
        own.join(" "),
      );
      const asked = await callsOf(p, "checkGuidedWriting");
      check(
        `${label}: 쓰기 확인 호출 ${flow.ai.length}번`,
        asked.length === flow.ai.length,
        `${asked.length}`,
      );
      await context.close();
    }
  }
  await browser.close();
}
