// 수업 안 한국어로 묻기 장면 2(화면 고침 2 — b5-fix2): 실제 수업 틀 · 기록 칸 · 곁 말풍선을 가짜 음성 · 가짜 서버 응답으로 돌린다.
// (가) 이어 하기로 되살린 1~3단계 표현 도움의 '알려 준 말 듣기'가 소리를 못 내도 다음 영어 턴 koHelp 의 '들었음'이 참으로 남는다(코드 검토 rev-b5b I-2).
// (나) 4단계부터 지난 한국어 도움 말풍선을 누르면 가르친 표현 하나만 다시 읽고(한국어 답은 읽지 않음), 답이 빈 행은 물은 말만 그리며 다시 부르지
// 않는다. 1~3단계도 글로 보인 도움은 같고(C266), 소리로만 준 옛 행은 누를 것도 표현 글도 없다(rev-b5b I-1, 정본 03 대화 기록). (다) 표현 답의 소리가 시작 알림 전에 '끊김'으로 끝나도 아이 차례가
// 열린다(재검토 rev-b5a-2 N-1).
// (라) 지금 차례의 답이 빈 행(이어 하기 — 열린 행)은 곁 말풍선 자리에 질문만 그리고 딱지 · 한국어 답이 없으며, 한국어 질문 요청을 다시 보내지 않고
// 다음 영어 턴 요청의 koHelp 에 들지 않는다(재검토 rev-b5b-2 N-1 — 화면 고침 3 '다').
// (마) C266 고침 1: 되묻는 차례 뒤 이어받은 도움은 영어 글 · 뜻 옆에 듣기 단추가 있고, 지난 도움 말풍선은 영어 글과 뜻이 한 묶음이며 스피커 그림 ·
// '다시 듣기' 이름이 있다. 세로 · 가로 · 낮은 가로에서 네 단추가 화면 안이다. 사진은 KO_ASK_SHOTS 폴더(없으면 임시 폴더)에 남긴다.
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  run as advance,
  LANDSCAPE,
  openChat,
  PORTRAIT,
  phaseOf,
  recordOf,
  untilChild,
} from "../pages/talk-chat/drive.mjs";

export const page = "talk-chat";

const SHOTS =
  process.env.KO_ASK_SHOTS || join(tmpdir(), "browser-check-ko-ask");
const TAUGHT = "I like ducks.";
const TAUGHT_KO = "나는 오리를 좋아해.";
const FISH = "I like fish.";
const FISH_KO = "나는 물고기를 좋아해.";
const SAY = "'오리를 좋아해요'는 이렇게 말해요. 잘 듣고 따라 해 봐요.";
const SAY_FISH = "'물고기를 좋아해요'는 이렇게 말해요.";
const ASKED_ONLY = "수영은 영어로 뭐라고 해요";
const SPEAK = "[data-speak-stack] [data-speak]";

const KO_RECOGNITION = {
  events: [
    { at: 50, type: "start" },
    { at: 80, type: "audiostart" },
    { at: 300, type: "soundstart" },
    { at: 400, type: "speechstart" },
    {
      at: 1200,
      type: "result",
      results: [
        {
          transcript: "오리 좋아한다는 말은 영어로 뭐라고 해요",
          isFinal: true,
        },
      ],
    },
    { at: 1300, type: "speechend" },
  ],
};
const EN_RECOGNITION = {
  events: [
    { at: 50, type: "start" },
    { at: 80, type: "audiostart" },
    { at: 300, type: "soundstart" },
    { at: 400, type: "speechstart" },
    {
      at: 900,
      type: "result",
      results: [{ transcript: "I like ducks", isFinal: true }],
    },
    { at: 950, type: "speechend" },
  ],
};

/** 화면 자료 koHelps 의 답이 있는 행. */
const answered = (
  turnNo,
  seq,
  open,
  { teachEn = TAUGHT, sayKo = SAY, teachKo, textShown = false } = {},
) => ({
  turnNo,
  seq,
  question: "오리 좋아한다는 말은 영어로 뭐라고 해요",
  kind: "expression",
  sayKo,
  teachEn,
  teachKo,
  textShown,
  fallback: "none",
  replay: "taught",
  open,
});
/** 답이 빈 행(호출 중에 끊긴 것). open 은 지금 차례에 열린 행인가(이어 하기의 live). */
const pending = (turnNo, seq, open = false) => ({
  turnNo,
  seq,
  question: ASKED_ONLY,
  kind: null,
  sayKo: null,
  textShown: false,
  fallback: null,
  replay: "teacher_line",
  open,
});
/** 쪽의 지금 선생님 행 번호(entry.tsx turnNo — 처음 기록 칸의 지난 차례 쌍 3 뒤). */
const CURRENT_TURN = 4;

async function until(p, test, limit = 8000, step = 100) {
  for (let t = 0; t < limit; t += step) {
    if (await test()) return true;
    await advance(p, step);
  }
  return test();
}

const spokenOf = (p) =>
  p.evaluate(() => [...(window.__fakeSpeech?.spoken ?? [])]);

/** '말하기'를 눌러 다음 영어 턴 요청을 보내고 그 본문을 돌려준다. */
async function sendEnglish(p) {
  await p.locator(SPEAK).click();
  await until(
    p,
    async () => (await recordOf(p)).requests.some((b) => b.input !== undefined),
    8000,
  );
  const send = p.locator("[data-confirm-send], [data-send]");
  if ((await send.count()) > 0) await send.first().click();
  await until(
    p,
    async () => (await recordOf(p)).requests.some((b) => b.input !== undefined),
    8000,
  );
  return (await recordOf(p)).requests.find((b) => b.input !== undefined);
}

/** (가) I-2: 이어 연 차례의 '알려 준 말 듣기'가 소리를 못 냄 → 안내는 뜨고 다음 턴 koHelp 의 heard 는 참. */
async function resumeReplayFail(browser, url, check) {
  const p = await openChat(browser, url, {
    viewport: PORTRAIT,
    config: {
      level: 3,
      recognitions: [EN_RECOGNITION],
      resumeKoHelps: [answered(4, 1, true)],
      speakFails: [{ text: TAUGHT, error: "synthesis-failed", times: 1 }],
    },
  });
  const opened = await untilChild(p);
  const replay = p.locator("[data-ko-replay]");
  const buttons = await replay.count();
  if (buttons > 0) await replay.first().click();
  await advance(p, 1500);
  const retry = await p
    .locator("[data-ko-retry]")
    .first()
    .getAttribute("data-ko-retry")
    .catch(() => null);
  const failed = await p.evaluate(() => window.__chat.failedReads.length);
  const req = await sendEnglish(p);
  const koHelp = req?.koHelp ?? null;
  const errors = (await recordOf(p)).pageErrors;
  check(
    "이어 연 차례의 '알려 준 말 듣기'가 소리를 못 냄 → '소리가 안 나왔어요'는 뜨고 다음 턴 koHelp 의 들었음은 참(rev-b5b I-2)",
    opened &&
      buttons >= 1 &&
      failed === 1 &&
      retry !== null &&
      Array.isArray(koHelp) &&
      koHelp.length === 1 &&
      koHelp[0].heard === true &&
      errors.length === 0,
    `열림 ${opened} · 듣기 단추 ${buttons} · 실패시킨 읽기 ${failed} · 안내 ${retry} · 다음 턴 koHelp ${JSON.stringify(koHelp)} · 쪽 오류 ${errors.join(" | ")}`,
  );
  await p.context().close();
}

/** (나) I-1: 지난 한국어 문답 — 4단계는 눌러 표현만 다시 읽음, 답이 빈 행은 물은 말만, 1~3단계의 옛 행은 누를 것 없음(글로 보인 새 행 shown 은 같음, C266). */
async function pastHelps(browser, url, check, level, shown = level >= 4) {
  const p = await openChat(browser, url, {
    viewport: PORTRAIT,
    config: {
      level,
      resumeKoHelps: [
        answered(2, 1, false, {
          teachEn: FISH,
          sayKo: SAY_FISH,
          ...(shown ? { teachKo: FISH_KO, textShown: true } : {}),
        }),
        pending(3, 1),
      ],
    },
  });
  const opened = await untilChild(p);
  const rows = p.locator("[data-ko-log]");
  const count = await rows.count();
  const texts = [];
  for (let i = 0; i < count; i++) texts.push(await rows.nth(i).innerText());
  const askedRow = rows.filter({ hasText: ASKED_ONLY });
  const askedOnly =
    (await askedRow.count()) === 1 &&
    (await askedRow.locator("[data-ko-say], [data-ko-badge]").count()) === 0;
  const replay = p.locator("[data-ko-log-replay]");
  const buttons = await replay.count();
  let heard = "";
  if (buttons > 0) {
    const before = (await spokenOf(p)).length;
    await replay.first().click();
    await advance(p, 1500);
    heard = (await spokenOf(p)).slice(before).join(" / ");
  }
  const body = await p.evaluate(() => document.body.innerText);
  const koCalls = await p.evaluate(() => window.__chat.koCalls.length);
  const errors = (await recordOf(p)).pageErrors;
  if (shown)
    check(
      `${level}단계 지난 한국어 도움은 영어 글 · 한국어 뜻이 남고(C266) 말풍선을 누르면 가르친 표현 하나만 다시 읽고 한국어 답은 읽지 않음 · 답이 빈 행은 물은 말만 · 다시 부르지 않음(rev-b5b I-1)`,
      opened &&
        count === 2 &&
        askedOnly &&
        buttons === 1 &&
        body.includes(FISH) &&
        body.includes(FISH_KO) &&
        heard === FISH &&
        !heard.includes("물고기") &&
        koCalls === 0 &&
        errors.length === 0,
      `열림 ${opened} · 기록의 문답 ${count}(${texts.map((t) => t.replaceAll("\n", " ")).join(" | ")}) · 물은 말만 ${askedOnly} · 누를 말풍선 ${buttons} · 누른 뒤 읽음 '${heard}' · 질문 요청 ${koCalls} · 쪽 오류 ${errors.join(" | ")}`,
    );
  else
    check(
      "3단계 옛 행(소리로만 준 도움)은 누를 것도 표현 글도 없음 · 답이 빈 행은 물은 말만(rev-b5b I-1 · T2)",
      opened &&
        count === 2 &&
        askedOnly &&
        buttons === 0 &&
        !body.includes(FISH) &&
        koCalls === 0 &&
        errors.length === 0,
      `열림 ${opened} · 기록의 문답 ${count} · 물은 말만 ${askedOnly} · 누를 말풍선 ${buttons} · 쪽에 표현 글 ${body.includes(FISH)} · 질문 요청 ${koCalls} · 쪽 오류 ${errors.join(" | ")}`,
    );
  await p.context().close();
}

/** (다) N-1: 표현 답의 소리가 시작 알림 전에 '끊김'으로 끝나도 아이 차례가 열리고 단추가 켜진다. */
async function cancelledBeforeStart(browser, url, check) {
  const p = await openChat(browser, url, {
    viewport: PORTRAIT,
    config: {
      level: 3,
      recognitions: [KO_RECOGNITION, EN_RECOGNITION],
      speakFails: [{ text: TAUGHT, error: "canceled", times: 1 }],
    },
  });
  await untilChild(p);
  await p.locator("[data-ko-ask]").click();
  await advance(p, 700);
  const confirmed = await until(
    p,
    async () => (await p.locator("[data-ko-send]").count()) > 0,
  );
  if (confirmed) await p.locator("[data-ko-send]").click();
  const back = await until(p, async () => (await phaseOf(p)) === "child");
  await advance(p, 2000);
  const still = await phaseOf(p);
  const speakOn = await p
    .locator(SPEAK)
    .first()
    .evaluate((el) => el.disabled === false)
    .catch(() => null);
  const failed = await p.evaluate(() => window.__chat.failedReads);
  const errors = (await recordOf(p)).pageErrors;
  check(
    "표현 답의 소리가 시작 전에 '끊김'으로 끝남 → 아이 차례가 열리고 '말하기'가 켜짐(재검토 rev-b5a-2 N-1)",
    confirmed &&
      back &&
      still === "child" &&
      speakOn === true &&
      failed.length === 1 &&
      errors.length === 0,
    `확인 ${confirmed} · 열림 ${back} · 2초 뒤 차례 ${still} · 말하기 켜짐 ${speakOn} · 실패시킨 읽기 ${JSON.stringify(failed.map((f) => f.error))} · 쪽 오류 ${errors.join(" | ")}`,
  );
  await p.context().close();
}

/** (라) N-1: 지금 차례의 열린 빈 행 — 곁 말풍선 자리에 질문만, 딱지 없음, 질문 요청 0, 다음 턴 koHelp 에 없음. */
async function liveEmptyRow(browser, url, check) {
  const p = await openChat(browser, url, {
    viewport: PORTRAIT,
    config: {
      level: 3,
      recognitions: [EN_RECOGNITION],
      resumeKoHelps: [pending(CURRENT_TURN, 1, true)],
    },
  });
  const opened = await untilChild(p);
  const live = p.locator("[data-ko-exchange]").filter({ hasText: ASKED_ONLY });
  const shown = await live.count();
  const inLog = await p
    .locator("[data-ko-log]")
    .filter({ hasText: ASKED_ONLY })
    .count();
  const questionOnly =
    shown === 1 &&
    (await live.locator("[data-ko-question]").innerText()) === ASKED_ONLY &&
    (await live
      .locator(
        "[data-ko-badge], [data-ko-say], [data-ko-help], [data-ko-replay]",
      )
      .count()) === 0;
  await advance(p, 1500);
  const koCallsBefore = await p.evaluate(() => window.__chat.koCalls.length);
  const req = await sendEnglish(p);
  const koHelp = req?.koHelp;
  const koCalls = await p.evaluate(() => window.__chat.koCalls.length);
  const errors = (await recordOf(p)).pageErrors;
  check(
    "지금 차례의 답이 빈 행(이어 하기): 곁 말풍선 자리에 질문만 · 딱지 없음 · 한국어 질문 요청 0 · 다음 턴 koHelp 에 없음(rev-b5b-2 N-1)",
    opened &&
      questionOnly &&
      inLog === 0 &&
      koCallsBefore === 0 &&
      koCalls === 0 &&
      req !== undefined &&
      (koHelp === undefined ||
        (Array.isArray(koHelp) && koHelp.length === 0)) &&
      errors.length === 0,
    `열림 ${opened} · 곁 말풍선 ${shown} · 질문만 ${questionOnly} · 기록 칸에 ${inLog} · 질문 요청 ${koCallsBefore} → ${koCalls} · 다음 턴 koHelp ${JSON.stringify(koHelp)} · 쪽 오류 ${errors.join(" | ")}`,
  );
  await p.context().close();
}

/** (마): 이어받은 도움(carry) · 지난 도움 말풍선의 꼴과 네 단추의 자리. */
async function carryAndPast(browser, browserName, url, check, view, tag) {
  const p = await openChat(browser, url, {
    viewport: view,
    config: {
      level: 3,
      resumeKoHelps: [
        answered(2, 1, false, {
          teachEn: FISH,
          sayKo: SAY_FISH,
          teachKo: FISH_KO,
          textShown: true,
        }),
        answered(3, 1, true, { teachKo: TAUGHT_KO, textShown: true }),
      ],
    },
  });
  const opened = await untilChild(p);
  const m = await p.evaluate(() => {
    const boxOf = (el) => {
      const r = el?.getBoundingClientRect();
      return r
        ? { x: r.x, y: r.y, right: r.right, bottom: r.bottom, h: r.height }
        : null;
    };
    const carry = document.querySelector("[data-ko-carry]");
    const past = document.querySelector("[data-ko-log-replay]");
    const at = (root, s) => boxOf(root?.querySelector(s));
    return {
      carry: {
        en: at(carry, "[data-ko-taught]"),
        ko: at(carry, "[data-ko-taught-ko]"),
        button: at(carry, "[data-ko-replay]"),
      },
      past: {
        say: at(past, "[data-ko-say]"),
        en: at(past, "[data-ko-log-taught]"),
        ko: at(past, "[data-ko-taught-ko]"),
        icon: at(past, "svg"),
        name: past?.textContent ?? "",
      },
      buttons: [
        "[data-speak-stack] [data-speak]",
        "[data-ko-ask]",
        "[data-hint-button]",
        "[data-dont-know]",
      ].map((s) => boxOf(document.querySelector(s))),
      height: window.innerHeight,
      scrollY: window.scrollY,
    };
  });
  const { carry, past } = m;
  const path = join(SHOTS, `${browserName}-${tag}-carry.png`);
  await p.screenshot({ path });
  await p
    .locator("[data-ko-log-replay]")
    .first()
    .evaluate((el) => {
      const log = el.closest("[data-talk-log]");
      log.scrollTop +=
        el.getBoundingClientRect().top - log.getBoundingClientRect().top - 40;
    });
  await advance(p, 300);
  await p.screenshot({ path: join(SHOTS, `${browserName}-${tag}-past.png`) });
  const errors = (await recordOf(p)).pageErrors;
  check(
    `${view.width}×${view.height} · 이어받은 도움: 뜻이 영어 바로 아래 4px, 듣기 단추(56px 이상)가 그 오른쪽 · 네 단추가 화면 안 · 쪽 넘김 0(C266 고침 1)`,
    opened &&
      Math.abs(carry.ko?.y - carry.en?.bottom - 4) <= 1 &&
      carry.button?.h >= 56 &&
      carry.button.x > carry.en.right &&
      carry.button.y < carry.ko.bottom &&
      m.buttons.every((b) => b !== null && b.y >= 0 && b.bottom <= m.height) &&
      m.scrollY === 0 &&
      errors.length === 0,
    `${JSON.stringify(carry)} · 단추 아래 끝 ${m.buttons.map((b) => Math.round(b?.bottom)).join("/")} · 쪽 넘김 ${m.scrollY} · 쪽 오류 ${errors.join(" | ")}`,
  );
  check(
    `${view.width}×${view.height} · 지난 도움: 영어 ↔ 뜻 4px 이 설명 ↔ 영어보다 가깝고, 스피커 그림과 '다시 듣기' 이름이 있음(C266 고침 1)`,
    Math.abs(past.ko?.y - past.en?.bottom - 4) <= 1 &&
      past.en?.y - past.say?.bottom >= 8 &&
      past.icon?.right <= past.en?.x &&
      past.name.endsWith("다시 듣기"),
    JSON.stringify(past),
  );
  await p.context().close();
}

export async function run({ browserType, browserName, url, check }) {
  mkdirSync(SHOTS, { recursive: true });
  const browser = await browserType.launch();
  try {
    for (const [view, tag] of [
      [PORTRAIT, "l3-portrait"],
      [LANDSCAPE, "l3-landscape"],
      [{ width: 1180, height: 746 }, "l3-low-landscape"],
    ])
      await carryAndPast(browser, browserName, url, check, view, tag);
    await resumeReplayFail(browser, url, check);
    await pastHelps(browser, url, check, 4);
    await pastHelps(browser, url, check, 3);
    await pastHelps(browser, url, check, 3, true);
    await cancelledBeforeStart(browser, url, check);
    await liveEmptyRow(browser, url, check);
  } finally {
    await browser.close();
  }
}
