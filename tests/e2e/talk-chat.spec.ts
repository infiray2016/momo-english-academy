// 회화 이야기 방식(talk.lead_mode chat — 회화 대화 구조 R spec 설계 6 · 7 · 11, plan 묶음 W) 수업 한 번의 화면 e2e. 3단계 단원 1 의 견본 수업을
// 넣고 처음 열 때 설정을 chat 으로 두어 처음 스냅숏이 이야기 방식이 되게 한다(talk-lead.spec 이 claude 를 넣는 길과 같음). 흐름: 수업 첫 말(입구
// start) → 아이가 아무것도 누르지 않음 → 기다림 시간(talk.chat_quiet_seconds) 뒤 조용함 요청(입구 quiet) → 아이 말풍선 없이 선생님 말풍선이
// 잇달아 쌓임 → 힌트 단추(점 셋 → 응답의 단 목록으로 단, 첫 단의 글) → '잘 모르겠어요'(앱이 아는 막힘) → 다음 선생님 차례의 끝 줄에 설명 기다림 →
// 막힌 뒤 한국어 설명이 말풍선 아래 늦은 글로 붙음. 가짜 Anthropic 은 요청 본문의 글로 대화 호출(안내문 마지막 문단) · 힌트 호출(힌트 안내문 첫
// 문단)을 가른다(통합 시험 talk-fixture CHAT_SYSTEM_MARK 와 같은 글). 화면 검토 사진은 E2E_PHOTOS 가 있을 때 test-results/photos/talk-chat-*.png
// (photos.ts, 아이패드 두 방향). 이 Mac 은 e2e DB 가 뜨지 않아 CI 에서 돈다(로컬에서 돌려 보지 않은 시험 — 묶음 W 보고).
// 회화 수업 다듬기 묶음 C(13절 C258 — AC-29a ~ AC-29e · AC-29g ~ AC-29k · AC-29n · AC-N37): 짧은 준비 없음 · 그만하기 뒤 되짚을 말 · 따라 말하기 없이
// 카드 끝인사만 보이고 마무리 첫 장 · 쉬는 중 닫기 · 조용함 한 번 · 조용함 차례의 wrap_up · 누름 뒤 조용함 없음 · 열린 수업 다시 열기는 아래 두 번째
// 묶음이다. 화면 동작은 로컬 브라우저 장면(tests/browser-check/scenes/chat-farewell.mjs)으로 먼저 보았다.
import type { BrowserContext, Locator, Page } from "@playwright/test";
import { eq, max } from "drizzle-orm";
import {
  parseTalkAttemptInput,
  talkStartAttemptId,
} from "../../src/core/conversation/attempt";
import { talkMoveOf } from "../../src/core/conversation/move";
import type { RecognitionRun } from "../../src/core/speech/script";
import { attempts, sessions, talkTurns } from "../../src/db/schema/learning";
import { type FakeRule, messageBody } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import { closeE2eDb, e2eDb, resetHousehold, withHouseholdSetting } from "./db";
import { NO_RESULT_RUN } from "./discard";
import { fakeAiRequests, pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, speechPage, test } from "./fixtures";
import { photo } from "./photos";
import {
  CLOSING_MARK,
  deafRun,
  failingRun,
  insertTalkLesson,
  openTalkSession,
  reachSafetyCap,
  saidRun,
  skipStartPrep,
  speechRecord,
  TALK_MODEL_LOW,
  talkHousehold,
  talkLessonAnswer,
  talkLessonCard,
  talkScript,
} from "./talk";

const T = {
  start: "시작!",
  micOk: "알겠어요",
} as const;
/** 화면 검토 사진 이름(보이는 것을 이름에). */
const PHOTO = {
  quiet:
    "talk-chat-quiet-teacher-bubbles-stacked-no-child-bubble-and-hint-loading-dots",
  hint: "talk-chat-hint-tier-from-reply",
  explain: "talk-chat-explain-after-stuck-under-bubble",
  /** 조용함 요청 뒤 첫 줄까지: 지금 말풍선 아래의 기다림 칸과 5초 뒤 한 줄(W fix 2 — 13절 C243 보완 7 (3), 사진은 S5 fix 9 · m-1 부터 그 줄이 뜬 뒤). */
  quietWaiting: "talk-chat-quiet-waiting-cell-under-current-bubble",
  /** 힌트 호출 실패: 그 단에 '힌트를 못 가져왔어요' 한 줄과 '다시 받기'(정본 03 4절 99줄). */
  hintFailed: "talk-chat-hint-tier-failed-line-and-retry",
} as const;
const LONG = 240_000;
const STREAM_END_MS = 30_000;
const LEVEL = 3;
const LEAD_MODE_KEY = "talk.lead_mode";
/** 화면의 턴 요청 길(talk-stream TALK_TURN_PATH). */
const TURN_PATH = "/api/talk/turn";
/** 이야기 방식 대화 호출을 가르는 글(talk-chat CHAT_SYSTEM_TEMPLATE 마지막 문단 — 통합 시험 talk-fixture CHAT_SYSTEM_MARK 와 같은 글). */
const CHAT_MARK = "Output JSON only, with the fields in this order.";
/** 힌트 호출을 가르는 글(talk-chat-hint 안내문 첫 문단). */
const HINT_MARK = "The child pressed the hint button";
/** 힌트 · 설명 호출의 늦음(ms, 시험 값 — 받는 동안의 점 셋이 사진에 찍히게). */
const HINT_DELAY_MS = 3000;
/** 기다림 시간(talk.chat_quiet_seconds 시드 값)보다 넉넉히 — 조용함 요청이 나갈 때까지 기다리는 상한(ms, 시험 값). */
const QUIET_WAIT_MS = 30_000;
/**
 * 조용함 차례 대화 호출의 첫 조각 늦춤(ms, 시험 값 — 기다림 칸과 둘째 값(ui.wait_hint_seconds 5초) 뒤 한 줄이 사진 · 단언에 잡히게. 시간 상한
 * ai.timeout_seconds.realtime 10초 안).
 */
const QUIET_REPLY_DELAY_MS = 7000;

/**
 * 선생님 차례마다 화면에 보이는 문장(말풍선 · 기록 칸은 문장마다 줄 하나로 그리고 줄 사이에 빈칸이 없다 — tori.tsx data-tori-line · talk-log.tsx.
 * 말풍선 줄은 흐르는 글과 화면 낭독기용 온 글을 함께 둔다). 그래서 단언은 문장 하나씩 한다(talk-lead.spec 의 LEAD_SCRIPT_SAY_COMMA_SHOWN 과 같은 꼴 —
 * 두 문장을 한 글로 찾으면 늘 실패한다, CI 43565405821). 응답의 say 는 이 문장들을 빈칸으로 이은 글이다.
 */
const SHOWN = {
  opening: ["Hi Momo!", "I went to the lake today."],
  quiet: ["The ducks were so cute."],
  afterStuck: ["That is okay.", "Do you like ducks?"],
} as const;
const SAY = {
  opening: SHOWN.opening.join(" "),
  quiet: SHOWN.quiet.join(" "),
  afterStuck: SHOWN.afterStuck.join(" "),
} as const;
const HINT_JSON = {
  hint_ko: "나도 오리가 좋아요.",
  hint_en: "I like ducks too.",
  explain_ko: "선생님이 오리를 좋아하는지 물었어요.",
};

test.beforeEach(async () => {
  await resetHousehold();
  await resetFakeAi();
});
test.afterEach(resetFakeAi);
test.afterAll(closeE2eDb);

/** 이야기 방식 대화 호출 응답(네 칸 — listen_sentence · say · say_ko · wrap_up, 흘려 받기). */
function chatReply(say: string, sayKo = ""): FakeRule {
  return {
    when: { bodyIncludes: CHAT_MARK },
    reply: {
      kind: "stream",
      body: messageBody({
        model: TALK_MODEL_LOW,
        json: { listen_sentence: "", say, say_ko: sayKo, wrap_up: false },
      }),
      chunks: 4,
    },
    times: 1,
  };
}

/** 첫 조각을 늦춘 대화 호출 응답(조용함 요청 뒤 기다림 칸 — W fix 2). */
function chatReplyLate(say: string, sayKo: string, firstDelayMs: number) {
  const rule = chatReply(say, sayKo);
  return {
    ...rule,
    reply: { ...(rule.reply as object), firstDelayMs },
  } as FakeRule;
}

/** 규격에 맞지 않는 힌트 호출 응답(만든 단 없음 — 'AI 호출 하나의 실패', 다시 받기가 남음). */
function hintBadReply(times = 3): FakeRule {
  return {
    when: { bodyIncludes: HINT_MARK },
    reply: {
      kind: "message",
      body: messageBody({ model: TALK_MODEL_LOW, json: { nothing: true } }),
    },
    times,
  };
}

/** 힌트 호출 응답(hint_ko · hint_en · explain_ko — 막힌 뒤 설명도 같은 호출). */
function hintReply(times = 2): FakeRule {
  return {
    when: { bodyIncludes: HINT_MARK },
    reply: {
      kind: "message",
      body: messageBody({ model: TALK_MODEL_LOW, json: HINT_JSON }),
      delayMs: HINT_DELAY_MS,
    },
    times,
  };
}

async function chatRequests() {
  return (await fakeAiRequests()).filter((r) => r.bodyText.includes(CHAT_MARK));
}

/**
 * 화면이 보낸 턴 요청 본문을 모은다(조용함 요청은 lead quiet 로 센다 — 대화 호출의 본문으로 세면 안내문에 든 같은 괄호 글 때문에 모든 대화 호출이
 * 걸린다, 코드 검토 rev-chat-w I-3).
 */
function turnRequestsOf(page: Page): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" || !request.url().endsWith(TURN_PATH))
      return;
    try {
      bodies.push(JSON.parse(request.postData() ?? "{}"));
    } catch {
      // 본문이 JSON 이 아니면 세지 않는다
    }
  });
  return bodies;
}
const quietCount = (bodies: Record<string, unknown>[]) =>
  bodies.filter((b) => b.lead === "quiet").length;

const bubble = (page: Page) => page.locator("[data-tori-bubble]");
const childTurn = (page: Page) => page.locator("[data-child-turn]");
const hintButton = (page: Page) =>
  page.locator("[data-child-turn] [data-hint-button]");

/** 그 차례의 문장이 차례대로 다 보일 때까지(첫 문장은 timeout 까지 기다리고, 뒤 문장은 앞 문장이 흐른 뒤 나온다). */
async function expectLines(
  target: Locator,
  lines: readonly string[],
  timeout = STREAM_END_MS,
) {
  for (const line of lines)
    await expect(target).toContainText(line, { timeout });
}

async function untilChildTurn(page: Page) {
  await expect(childTurn(page)).toBeVisible({ timeout: STREAM_END_MS });
  await expect(
    page.locator("[data-talk-panel][data-talk-reading]"),
  ).toHaveCount(0, { timeout: STREAM_END_MS });
}

test.describe("회화 이야기 방식 수업(3단계 단원 1)", () => {
  test("AC-27f · AC-27g · AC-27l(화면) 조용함 차례(아이 말풍선 없이 선생님 말풍선이 쌓임) → 힌트 단(점 셋 → 응답의 단 목록) → '잘 모르겠어요' → 막힌 뒤 설명(말풍선 아래 늦은 글)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const profileId = await talkHousehold(LEVEL);
    await skipStartPrep(profileId, LEVEL);
    const row = await insertTalkLesson({
      level: LEVEL,
      lesson: talkLessonCard(LEVEL),
    });
    const sessionId = await openTalkSession(profileId, row);
    const page = await speechPage(
      context,
      talkScript(Array.from({ length: 6 }, () => saidRun("I like ducks"))),
    );
    const turnBodies = turnRequestsOf(page);
    // 수업 첫 말 · 조용함 차례 · 막힌 뒤 차례의 대화 호출과 힌트 · 설명 호출(차례대로 하나씩 쓴다)
    await pushFakeAi([
      chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
      chatReply(SAY.quiet, "오리가 정말 귀여웠어."),
      chatReply(SAY.afterStuck, "괜찮아. 너는 오리 좋아해?"),
      hintReply(),
    ]);
    await withHouseholdSetting(LEAD_MODE_KEY, "chat", async () => {
      // 처음 열 때 처음 스냅숏에 이야기 방식이 적힌다
      await page.goto(`/session/${sessionId}`);
      await expect(page.locator("[data-talk-start]")).toBeVisible();
    });
    await page.getByRole("button", { name: T.start }).click();
    await expect(page.locator("[data-mic-notice]")).toBeVisible();
    await page.getByRole("button", { name: T.micOk }).click();

    // 수업 첫 말(입구 start) → 아이 차례. 끝 줄에 힌트 표지가 있어 질문 없는 말 뒤에도 힌트 단추가 있다
    await expectLines(bubble(page), SHOWN.opening);
    await untilChildTurn(page);
    await expect(hintButton(page)).toBeVisible();

    // 아무것도 누르지 않으면 기다림 시간 뒤 조용함 요청 하나 → 아이 말풍선 없이 선생님 말풍선이 이어 쌓인다
    await expectLines(bubble(page), SHOWN.quiet, QUIET_WAIT_MS);
    expect(quietCount(turnBodies)).toBe(1);
    // 대화 호출은 수업 첫 말과 조용함 차례 둘
    expect(await chatRequests()).toHaveLength(2);
    await expectLines(page.locator("[data-talk-log]"), SHOWN.opening);
    await expect(page.locator("[data-talk-log] [data-child-said]")).toHaveCount(
      0,
    );
    await untilChildTurn(page);

    // 힌트: 누르면 그 단 자리에 점 셋 → 응답의 첫 단(뜻) 글. 단 수는 응답이 정한다. 누름은 입력이라 이 차례의 조용함 타이머를 거둔다 — 사진을
    // 찍는 동안 둘째 조용함이 나가지 않게 사진보다 먼저 누른다
    await hintButton(page).click();
    const firstTier = page.locator("[data-hint-tier]").first();
    await expect(firstTier).toBeVisible();
    await expect(firstTier.locator("[data-hint-loading]")).toBeVisible();
    await photo(page, PHOTO.quiet);
    await expect(firstTier).toContainText(HINT_JSON.hint_ko, {
      timeout: STREAM_END_MS,
    });
    await photo(page, PHOTO.hint);

    // '잘 모르겠어요'(앱이 아는 막힘) → 다음 선생님 차례의 끝 줄에 설명 기다림 → 말풍선 아래 늦은 설명(읽지 않음)
    await page.locator("[data-child-turn] [data-dont-know]").click();
    await expectLines(bubble(page), SHOWN.afterStuck);
    await expect(page.locator("[data-tori-explanation]")).toContainText(
      HINT_JSON.explain_ko,
      { timeout: STREAM_END_MS },
    );
    await untilChildTurn(page);
    // 조용함 요청은 여전히 하나이고 아이 말 요청은 '잘 모르겠어요' 하나(사진 전에 센다 — 설명 뒤 기다림 시간이 지나면 이 차례의 조용함이 나갈 수 있음)
    expect(quietCount(turnBodies)).toBe(1);
    expect(turnBodies.filter((b) => b.input !== undefined)).toHaveLength(1);
    await photo(page, PHOTO.explain);
  });

  test("AC-27f · AC-27g(화면, W fix 2) 조용함 요청 뒤 첫 줄까지 지금 말풍선 아래 기다림 칸(5초 뒤 한 줄) → 첫 줄에서 칸이 사라짐 → 힌트 호출 실패의 한 줄과 '다시 받기'", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const profileId = await talkHousehold(LEVEL);
    await skipStartPrep(profileId, LEVEL);
    const row = await insertTalkLesson({
      level: LEVEL,
      lesson: talkLessonCard(LEVEL),
    });
    const sessionId = await openTalkSession(profileId, row);
    const page = await speechPage(
      context,
      talkScript(Array.from({ length: 6 }, () => saidRun("I like ducks"))),
    );
    const turnBodies = turnRequestsOf(page);
    await pushFakeAi([
      chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
      chatReplyLate(SAY.quiet, "오리가 정말 귀여웠어.", QUIET_REPLY_DELAY_MS),
      hintBadReply(),
    ]);
    await withHouseholdSetting(LEAD_MODE_KEY, "chat", async () => {
      await page.goto(`/session/${sessionId}`);
      await expect(page.locator("[data-talk-start]")).toBeVisible();
    });
    await page.getByRole("button", { name: T.start }).click();
    await expect(page.locator("[data-mic-notice]")).toBeVisible();
    await page.getByRole("button", { name: T.micOk }).click();
    await expectLines(bubble(page), SHOWN.opening);
    await untilChildTurn(page);

    // 아무것도 누르지 않음 → 조용함 요청 → 첫 줄이 늦는 동안 지금 말풍선은 그대로, 그 아래에 기다림 칸(점 셋)
    const waiting = page.locator("[data-tori-waiting-quiet]");
    await expect(waiting).toBeVisible({ timeout: QUIET_WAIT_MS });
    expect(quietCount(turnBodies)).toBe(1);
    await expect(bubble(page)).toHaveCount(1);
    await expect(bubble(page)).toContainText(SHOWN.opening[1]);
    await expect(waiting.locator("[data-wait-hint]")).toBeVisible();
    // 둘째 값(5초)이 넘으면 '[이름](이/가) 생각하고 있어요' — 그 줄을 먼저 기다린 뒤 칸과 줄이 함께 든 사진을 세로 · 가로 한 번씩 찍는다(코드
    // 검토 rev-chat-w-3 m-1: 사진을 먼저 찍으면 느린 CI 에서 첫 줄이 와 칸과 줄이 사라진 뒤에야 줄을 기다릴 수 있었다)
    await expect(waiting.locator("[data-wait-line]")).toBeVisible({
      timeout: QUIET_REPLY_DELAY_MS,
    });
    await photo(page, PHOTO.quietWaiting);
    // 첫 줄이 오면 칸이 사라지고 앞 말풍선은 기록으로
    await expectLines(bubble(page), SHOWN.quiet, STREAM_END_MS);
    await expect(waiting).toHaveCount(0);
    await expectLines(page.locator("[data-talk-log]"), SHOWN.opening);
    await untilChildTurn(page);

    // 힌트 호출 실패: 그 단 자리에 한 줄과 '다시 받기'(사진 전에 누름 — 누름은 입력이라 이 차례의 조용함이 나가지 않음)
    await hintButton(page).click();
    const firstTier = page.locator("[data-hint-tier]").first();
    await expect(firstTier.locator("[data-hint-failed]")).toBeVisible({
      timeout: STREAM_END_MS,
    });
    await expect(firstTier.locator("[data-hint-retry]")).toBeVisible();
    await photo(page, PHOTO.hintFailed);
    expect(quietCount(turnBodies)).toBe(1);
  });
});

// ── 회화 수업 다듬기 묶음 C(13절 C258 · plan 접점 사) ──

const STOP_T = {
  send: "보내기",
  stopYes: "그만할래요",
  stopNo: "더 이야기할래요",
  next: "다음",
} as const;
/** 앱 안 이름(talkHousehold) — 화면은 끝인사의 이름 자리를 채운다. */
const ENGLISH_NAME = "Momo";
const NAME_SLOT = "{NAME}";
/** 확인 칸 '보내기'를 누르는 상한(ms — 그 사이 talk.confirm_seconds 로 저절로 보내졌으면 누르지 않음, talk-discard 와 같은 값). */
const CLICK_MS = 1000;
const POLL_MS = 100;
/** 조용함 기다림 시간(ms — 시험 설정, check:ids 가 시드 값과 맞댐). */
const QUIET_MS = TEST_SETTINGS["talk.chat_quiet_seconds"].value * 1000;
/** 시각 견줌의 여유(ms, 시험 값 — CI 의 WebKit 타이머 · 렌더 지연). */
const TIME_SLACK_MS = 1500;
/** 조용함 한 번 뒤 더 기다리는 시간(ms, 시험 값 — AC-29h '그 뒤 더 기다려도 조용함 0'). */
const AFTER_QUIET_HOLD_MS = 30_000;
/** 끝맺음 응답의 첫 조각 늦춤(ms, 시험 값 — 화면이 그 응답을 기다리면 FAREWELL_FAST_MS 안에 끝인사가 보이지 않는다, AC-N37). */
const LATE_CLOSING_MS = 20_000;
/** 그만하기를 누른 뒤 끝인사 카드가 보일 때까지의 상한(ms, 시험 값 — LATE_CLOSING_MS 보다 짧게). */
const FAREWELL_FAST_MS = 5000;

/** 이 묶음의 선생님 차례 문장(말풍선은 문장마다 줄 하나 — expectLines). 수준 검사 · 지어낸 경험 꼴은 기록만 한다(chat-reply chatReplyOf). */
const C_SHOWN = {
  greetingEnd: ["Good job!", "What do you see?"],
  talk: ["Wow, that is cool!", "Tell me more."],
  talk2: ["I like it too.", "What else can you see?"],
} as const;
const C_SAY = {
  greetingEnd: C_SHOWN.greetingEnd.join(" "),
  talk: C_SHOWN.talk.join(" "),
  talk2: C_SHOWN.talk2.join(" "),
} as const;
/** 끝맺음 응답의 다른 끝인사(화면은 카드 끝인사만 보인다 — AC-29d). */
const OTHER_FAREWELL = "Great talk today, Momo! Have fun.";

/** wrap_up 참인 대화 호출 응답(AC-29i (1) — 조용함 입구 차례면 서버가 거짓으로 다룬다). */
function chatReplyWrapUp(say: string, sayKo = ""): FakeRule {
  return {
    when: { bodyIncludes: CHAT_MARK },
    reply: {
      kind: "stream",
      body: messageBody({
        model: TALK_MODEL_LOW,
        json: { listen_sentence: "", say, say_ko: sayKo, wrap_up: true },
      }),
      chunks: 4,
    },
    times: 1,
  };
}

/** 끝맺음 호출('Closing: yes') 응답 — 끝인사 · 요약(통합 talk-fixture lessonClosingRule 과 같은 꼴). */
function closingReply(farewell: string, firstDelayMs?: number): FakeRule {
  return {
    when: { bodyIncludes: CLOSING_MARK },
    reply: {
      kind: "stream",
      body: messageBody({
        model: TALK_MODEL_LOW,
        json: talkLessonAnswer({
          tori_en: "",
          farewell,
          farewell_ko: "",
          summary: "호수 이야기를 했어요.",
        }),
      }),
      chunks: 4,
      ...(firstDelayMs === undefined ? {} : { firstDelayMs }),
    },
    times: 1,
  };
}

const fillName = (text: string) => text.split(NAME_SLOT).join(ENGLISH_NAME);
/** 글을 문장마다 줄 하나로(정리 카드도 말풍선과 같이 문장마다 줄 — expectLines 와 같은 까닭). */
const sentencesOf = (text: string) =>
  fillName(text)
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s !== "");
const childSends = (bodies: Record<string, unknown>[]) =>
  bodies.filter((b) => b.input !== undefined).length;

type ChatLesson = {
  page: Page;
  profileId: string;
  sessionId: string;
  /** 카드 끝인사(이름 채움) — 문장마다 · 통째. */
  farewell: string[];
  farewellText: string;
  turnBodies: Record<string, unknown>[];
};

/**
 * 3단계 단원 1 견본으로 이야기 방식 수업을 열고(처음 열 때 설정 chat) 수업 첫 말 뒤 아이 차례까지 간다. prepAlways 면 짧은 준비 방식을 바꾸지
 * 않는다(1~3단계 always — AC-29b), 아니면 when_needed(지금 시험들과 같음).
 */
async function openChatLesson(
  context: BrowserContext,
  {
    runs,
    rules,
    prepAlways = false,
    teacherKey = "mina",
  }: {
    runs: RecognitionRun[];
    rules: FakeRule[];
    prepAlways?: boolean;
    teacherKey?: string;
  },
): Promise<ChatLesson> {
  const profileId = await talkHousehold(LEVEL, { teacherKey });
  if (!prepAlways) await skipStartPrep(profileId, LEVEL);
  const lesson = talkLessonCard(LEVEL);
  const row = await insertTalkLesson({ level: LEVEL, lesson });
  const sessionId = await openTalkSession(profileId, row);
  const page = await speechPage(context, talkScript(runs));
  const turnBodies = turnRequestsOf(page);
  await pushFakeAi(rules);
  await withHouseholdSetting(LEAD_MODE_KEY, "chat", async () => {
    await page.goto(`/session/${sessionId}`);
    await expect(page.locator("[data-talk-start]")).toBeVisible();
  });
  await page.getByRole("button", { name: T.start }).click();
  await expect(page.locator("[data-mic-notice]")).toBeVisible();
  await page.getByRole("button", { name: T.micOk }).click();
  await expectLines(bubble(page), SHOWN.opening);
  await untilChildTurn(page);
  return {
    page,
    profileId,
    sessionId,
    farewell: sentencesOf(lesson.card.farewell.en),
    farewellText: fillName(lesson.card.farewell.en),
    turnBodies,
  };
}

/** 말하기 한 번 → 인식 확인 칸이 뜨면 '보내기'(그 사이 저절로 보내졌으면 그대로) → 이 차례의 턴 요청이 나갈 때까지. */
async function sayOnce(o: ChatLesson) {
  const before = childSends(o.turnBodies);
  await o.page.locator("[data-child-turn] [data-speak]").click();
  const confirm = o.page.locator("[data-child-turn] [data-child-confirm]");
  const sent = () => childSends(o.turnBodies) > before;
  await expect
    .poll(async () => sent() || (await confirm.isVisible()), {
      message: "이 턴을 보냈거나 인식 확인이 떴다",
      intervals: [POLL_MS],
      timeout: STREAM_END_MS,
    })
    .toBe(true);
  if (!sent())
    await confirm
      .getByRole("button", { name: STOP_T.send })
      .click({ timeout: CLICK_MS })
      .catch(() => undefined);
  await expect
    .poll(sent, { message: "이 턴의 회화 턴 요청", timeout: STREAM_END_MS })
    .toBe(true);
}

/** 아이가 한 번 말하고 그 차례의 선생님 문장이 다 보인 뒤 다음 아이 차례까지. */
async function talkOnce(o: ChatLesson, shown: readonly string[]) {
  await sayOnce(o);
  await expectLines(bubble(o.page), shown);
  await untilChildTurn(o.page);
}

/** 인사 한 차례(아이 말 → 인사 끝 반응) 뒤 대화 토막의 아이 차례까지(토막 넘김은 AI 없음). */
async function throughGreeting(o: ChatLesson) {
  await talkOnce(o, C_SHOWN.greetingEnd);
}

/**
 * 정리 화면 관찰을 쪽에 건다(그만하기 · 닫는 줄 앞에 부른다): 되짚을 말 장(data-wrap-all) · 정리 안 말하기 단추가 한 번이라도 떴는지, 끝인사 장
 * (data-wrap-farewell)이 떴고 그때 대화 기록 칸(data-wrap-log)이 함께 있었는지. 끝인사 장은 읽은 뒤 저절로 넘어가므로 단언 대신 쪽 안에서 본다.
 */
async function watchWrap(page: Page) {
  await page.evaluate(() => {
    const seen = { all: false, speak: false, farewell: false, log: false };
    (window as unknown as { __wrapSeen: typeof seen }).__wrapSeen = seen;
    const look = () => {
      if (document.querySelector("[data-wrap-all]")) seen.all = true;
      if (document.querySelector("[data-talk-wrap] [data-speak]"))
        seen.speak = true;
      if (document.querySelector("[data-wrap-farewell]")) {
        seen.farewell = true;
        if (document.querySelector("[data-wrap-log]")) seen.log = true;
      }
    };
    new MutationObserver(look).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    });
    look();
  });
}

function wrapSeenOf(page: Page) {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __wrapSeen: {
            all: boolean;
            speak: boolean;
            farewell: boolean;
            log: boolean;
          };
        }
      ).__wrapSeen,
  );
}

/** 끝인사 장(카드 끝인사, 대화 기록 칸 그대로) → 마무리 첫 장. 그동안 되짚을 말 장 · 정리 따라 말하기 단추가 없다(AC-29c). */
async function expectFarewellOnly(o: ChatLesson): Promise<Locator> {
  const card = o.page.locator("[data-wrap-farewell]");
  await expect(card).toBeVisible({ timeout: STREAM_END_MS });
  await expectLines(card, o.farewell);
  const first = o.page.locator('[data-closing-card="1"]');
  await expect(first).toBeVisible({ timeout: STREAM_END_MS });
  expect(await wrapSeenOf(o.page)).toEqual({
    all: false,
    speak: false,
    farewell: true,
    log: true,
  });
  await expect(first.locator("[data-closing-farewell]")).toContainText(
    o.farewellText,
  );
  return first;
}

/**
 * 배포 전 판의 인사 토막을 흉내 낸다(통합 talk-chat-segments 의 writeOldPrepPlan · chatGreeted 와 같은 꼴): 처음 스냅숏에 준비 낱말을 적고, 선생님
 * 첫 말 → 아이 인사 → 인사 끝 선생님 행(move.chat 사실 줄 prep_next)을 넣는다. 카드 인사 차례 수는 견본 그대로(1).
 */
async function writeOldChatGreeting(
  sessionId: string,
  prepWords: readonly string[],
  { opening, greetingEnd }: { opening: string; greetingEnd: string },
) {
  const db = e2eDb();
  const startId = talkStartAttemptId(sessionId);
  const [start] = await db
    .select({ input: attempts.input })
    .from(attempts)
    .where(eq(attempts.clientAttemptId, startId));
  const input = parseTalkAttemptInput(start?.input);
  if (input?.kind !== "talk-start") throw new Error("처음 스냅숏이 없다");
  await db
    .update(attempts)
    .set({ input: { ...input, prepWords: [...prepWords] } })
    .where(eq(attempts.clientAttemptId, startId));
  const [top] = await db
    .select({ n: max(talkTurns.turnNo) })
    .from(talkTurns)
    .where(eq(talkTurns.sessionId, sessionId));
  let turnNo = Number(top?.n ?? 0);
  const at = new Date();
  const teacher = async (say: string, facts: "prep_next"[]) => {
    turnNo += 1;
    await db.insert(talkTurns).values({
      sessionId,
      turnNo,
      segment: "greeting",
      speaker: "tori",
      text: say,
      toriRewrite: JSON.stringify({
        listen_sentence: "",
        say,
        say_ko: "",
        wrap_up: false,
      }),
      move: talkMoveOf({
        kind: "ai",
        chat: { level: {}, madeUp: [], facts, run: 0 },
      }),
      recordedAt: at,
    });
  };
  await teacher(opening, []);
  turnNo += 1;
  await db.insert(talkTurns).values({
    sessionId,
    turnNo,
    segment: "greeting",
    speaker: "child",
    text: "I'm good.",
    inputMode: "speech",
    clientAttemptId: `e2e-chat-old-${sessionId}-${turnNo}`,
    sentUserMessage: `Child (speech-to-text): "I'm good."`,
    recordedAt: at,
  });
  await teacher(greetingEnd, ["prep_next"]);
}

/** 말하기를 누른 뒤 실패로 끝나는 가짜 인식 세 꼴(AC-29k — 타이머에게는 같은 사건 차례라 단위 시험이 가르지 못한다, 검토 m2). */
const FAILED_LISTENS: readonly { name: string; run: () => RecognitionRun }[] = [
  { name: "결과 없음", run: () => NO_RESULT_RUN },
  { name: "마이크 안 잡힘", run: deafRun },
  { name: "오류", run: () => failingRun("network") },
];

test.describe("회화 수업 다듬기 — 이야기 방식 수업(3단계 단원 1 · 13절 C258)", () => {
  test("AC-29a · AC-29b 짧은 준비 방식이 늘 모드(prep_mode always)여도 이야기 방식 수업에는 낱말 카드가 없고, 인사 끝 반응 뒤 곧바로 아이 차례이며 그 사이 대화 요청 · 돌아옴이 없다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const o = await openChatLesson(context, {
      runs: [saidRun("I'm good.")],
      rules: [
        chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
        chatReply(C_SAY.greetingEnd, "잘했어! 뭐가 보여?"),
      ],
      prepAlways: true,
    });
    await expect(o.page.locator("[data-prep-note]")).toHaveCount(0);
    await throughGreeting(o);
    await expect(o.page.locator("[data-prep-note]")).toHaveCount(0);
    await expect(o.page.locator("[data-prep-card]")).toHaveCount(0);
    await expect(hintButton(o.page)).toBeVisible();
    // 대화 호출은 수업 첫 말 · 인사 끝 둘(토막 넘김은 AI 없음), 아이 말 요청은 인사 하나, 돌아옴 입구 없음(AC-N37)
    expect(await chatRequests()).toHaveLength(2);
    expect(childSends(o.turnBodies)).toBe(1);
    expect(o.turnBodies.filter((b) => b.lead === "back")).toHaveLength(0);
  });

  test("AC-29c · AC-29d · AC-29g 그만하기가 받아들여지면 되짚을 말 · 따라 말하기 없이 카드 끝인사만 보이고(끝맺음 응답이 다른 끝인사를 곧바로 내도) 마무리 첫 장에는 대화에 나온 오늘 쓸 말만 듣기 단추 없이, 둘째 장 없이 셋째 장으로 간다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const o = await openChatLesson(context, {
      runs: [saidRun("I'm good."), saidRun("I see a pababa.")],
      rules: [
        chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
        chatReply(C_SAY.greetingEnd, "잘했어! 뭐가 보여?"),
        chatReply(C_SAY.talk, "와, 멋지다! 더 말해 줘."),
      ],
    });
    await throughGreeting(o);
    await talkOnce(o, C_SHOWN.talk);
    expect(await chatRequests()).toHaveLength(3);
    await pushFakeAi([closingReply(OTHER_FAREWELL)]);
    await watchWrap(o.page);
    await o.page.locator("[data-talk-stop]").click();
    const first = await expectFarewellOnly(o);
    // 끝맺음은 응답 뒤에 돌고(다른 끝인사), 화면은 그 상태를 묻지 않는다
    await expect
      .poll(
        async () =>
          (await fakeAiRequests()).filter((r) =>
            r.bodyText.includes(CLOSING_MARK),
          ).length,
        { timeout: STREAM_END_MS },
      )
      .toBe(1);
    await expect(first).toHaveAttribute("data-closing-end", "completed");
    await expect(first).not.toContainText(OTHER_FAREWELL);
    await expect(first.locator('[data-closing-word="pababa"]')).toBeVisible();
    await expect(first.locator('[data-closing-word="pebaba"]')).toHaveCount(0);
    await expect(first.locator("[data-word-listen]")).toHaveCount(0);
    await first.getByRole("button", { name: STOP_T.next }).click();
    await expect(o.page.locator('[data-closing-card="3"]')).toBeVisible();
    await expect(o.page.locator('[data-closing-card="2"]')).toHaveCount(0);
  });

  test("AC-29e 참여 완료 뒤 'AI 쉬는 중'으로 닫는 줄이 오면 되짚을 말 없이 카드 끝인사 → 마무리 첫 장(별)이고, 닫힌 차례는 대화 호출이 없다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const o = await openChatLesson(context, {
      runs: [saidRun("I'm good."), saidRun("I see a duck."), saidRun("Bye.")],
      rules: [
        chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
        chatReply(C_SAY.greetingEnd, "잘했어! 뭐가 보여?"),
        chatReply(C_SAY.talk, "와, 멋지다! 더 말해 줘."),
      ],
    });
    await throughGreeting(o);
    await talkOnce(o, C_SHOWN.talk);
    // 참여 완료(세션 완료) 뒤 하루 안전 상한 — 다음 턴 요청을 서버가 쉬는 중 닫기로 받는다(chat-turn.ts 쉬는 중 갈래)
    await e2eDb()
      .update(sessions)
      .set({ status: "completed", completedAt: new Date() })
      .where(eq(sessions.id, o.sessionId));
    await reachSafetyCap(o.profileId);
    await watchWrap(o.page);
    await sayOnce(o);
    const first = await expectFarewellOnly(o);
    await expect(first).toHaveAttribute("data-closing-end", "completed");
    expect(await chatRequests()).toHaveLength(3);
  });

  test("AC-29h 수업 첫 말을 읽은 뒤 기다림 시간에 조용함 요청 한 번, 그 뒤 더 기다려도 조용함이 없고, 아이가 말하면 보통 차례다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const o = await openChatLesson(context, {
      runs: [saidRun("I like ducks")],
      rules: [
        chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
        chatReply(SAY.quiet, "오리가 정말 귀여웠어."),
        chatReply(C_SAY.talk2, "나도 좋아. 또 뭐가 보여?"),
      ],
    });
    const readyAt = Date.now();
    await expect
      .poll(() => quietCount(o.turnBodies), { timeout: QUIET_WAIT_MS })
      .toBe(1);
    expect(Date.now() - readyAt).toBeGreaterThanOrEqual(
      QUIET_MS - TIME_SLACK_MS,
    );
    await expectLines(bubble(o.page), SHOWN.quiet);
    await untilChildTurn(o.page);
    await o.page.waitForTimeout(AFTER_QUIET_HOLD_MS);
    expect(quietCount(o.turnBodies)).toBe(1);
    await talkOnce(o, C_SHOWN.talk2);
    expect(quietCount(o.turnBodies)).toBe(1);
    expect(childSends(o.turnBodies)).toBe(1);
    expect(await chatRequests()).toHaveLength(3);
  });

  test("AC-29i (1) 조용함 차례 응답의 wrap_up 참에는 두 단추가 나오지 않고, 아이가 말한 차례의 wrap_up 참에는 지금처럼 두 단추가 나온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const o = await openChatLesson(context, {
      runs: [saidRun("I'm good."), saidRun("I like ducks.")],
      rules: [
        chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
        chatReply(C_SAY.greetingEnd, "잘했어! 뭐가 보여?"),
        chatReplyWrapUp(SAY.quiet, "오리가 정말 귀여웠어."),
        chatReplyWrapUp(C_SAY.talk, "와, 멋지다! 더 말해 줘."),
      ],
    });
    await throughGreeting(o);
    await expect
      .poll(() => quietCount(o.turnBodies), { timeout: QUIET_WAIT_MS })
      .toBe(1);
    await expectLines(bubble(o.page), SHOWN.quiet);
    await untilChildTurn(o.page);
    await expect(o.page.locator("[data-talk-choice]")).toHaveCount(0);
    await sayOnce(o);
    await expectLines(bubble(o.page), C_SHOWN.talk);
    await expect(o.page.locator("[data-talk-choice]")).toBeVisible({
      timeout: STREAM_END_MS,
    });
  });

  test("AC-29j · AC-N37 조용함 상한 뒤 기다리는 동안 위 띠 그만하기를 누르면 끝맺음 응답을 기다리지 않고 카드 끝인사가 곧바로 보이고 마무리 첫 장으로 간다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const o = await openChatLesson(context, {
      runs: [saidRun("I'm good."), saidRun("I see a duck.")],
      rules: [
        chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
        chatReply(C_SAY.greetingEnd, "잘했어! 뭐가 보여?"),
        chatReply(C_SAY.talk, "와, 멋지다! 더 말해 줘."),
        chatReply(SAY.quiet, "오리가 정말 귀여웠어."),
      ],
    });
    await throughGreeting(o);
    await talkOnce(o, C_SHOWN.talk);
    await expect
      .poll(() => quietCount(o.turnBodies), { timeout: QUIET_WAIT_MS })
      .toBe(1);
    await expectLines(bubble(o.page), SHOWN.quiet);
    await untilChildTurn(o.page);
    await pushFakeAi([closingReply(OTHER_FAREWELL, LATE_CLOSING_MS)]);
    await watchWrap(o.page);
    await o.page.locator("[data-talk-stop]").click();
    await expect(o.page.locator("[data-wrap-farewell]")).toBeVisible({
      timeout: FAREWELL_FAST_MS,
    });
    await expectFarewellOnly(o);
    expect(quietCount(o.turnBodies)).toBe(1);
    expect(await chatRequests()).toHaveLength(4);
  });

  test("AC-29j 말한 차례가 없는 수업의 그만하기는 확인 쪽지 — '더 이야기할래요'면 대화가 이어지고, 다시 그만하기 → '그만할래요'면 카드 끝인사 뒤 마무리 첫 장(중단)이다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const o = await openChatLesson(context, {
      runs: [saidRun("I'm good.")],
      rules: [
        chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어."),
        chatReply(C_SAY.greetingEnd, "잘했어! 뭐가 보여?"),
      ],
    });
    await throughGreeting(o);
    await o.page.locator("[data-talk-stop]").click();
    const keep = o.page.getByRole("button", { name: STOP_T.stopNo });
    await expect(keep).toBeVisible();
    await keep.click();
    await expect(keep).toBeHidden();
    await expect(childTurn(o.page)).toBeVisible();
    await expect(o.page.locator("[data-talk-wrap]")).toHaveCount(0);
    await expect(o.page.locator("[data-talk-stop]")).toBeEnabled();
    await watchWrap(o.page);
    await o.page.locator("[data-talk-stop]").click();
    await o.page.getByRole("button", { name: STOP_T.stopYes }).click();
    const first = await expectFarewellOnly(o);
    await expect(first).toHaveAttribute("data-closing-end", "aborted");
    expect(await chatRequests()).toHaveLength(2);
  });

  for (const failed of FAILED_LISTENS)
    test(`AC-29k 말하기를 누른 뒤 가짜 인식이 '${failed.name}'(으)로 끝나면 기다림 시간이 지나도 그 차례에 조용함 요청이 나가지 않는다`, async ({
      context,
    }) => {
      test.setTimeout(LONG);
      const o = await openChatLesson(context, {
        runs: [failed.run()],
        rules: [chatReply(SAY.opening, "안녕 모모! 나는 오늘 호수에 갔어.")],
      });
      await o.page.locator("[data-child-turn] [data-speak]").click();
      await expect
        .poll(
          async () =>
            (await speechRecord(o.page)).calls.filter(
              (c) => c.method === "start",
            ).length,
          { timeout: STREAM_END_MS },
        )
        .toBeGreaterThanOrEqual(1);
      await o.page.waitForTimeout(QUIET_MS + TIME_SLACK_MS * 2);
      expect(quietCount(o.turnBodies)).toBe(0);
      expect(childSends(o.turnBodies)).toBe(0);
      expect(await chatRequests()).toHaveLength(1);
    });

  for (const teacherKey of ["mina", "leo"] as const)
    test(`AC-29n 배포 전 판으로 연 이야기 방식 수업(처음 스냅숏의 준비 낱말 · 인사 끝 행의 prep_next)을 다시 열면 낱말 카드 없이 대화 아이 차례이고 힌트 단추가 있으며, 그만하기 뒤 카드 끝인사만 보인다(선생님 ${teacherKey})`, async ({
      context,
    }) => {
      test.setTimeout(LONG);
      const profileId = await talkHousehold(LEVEL, { teacherKey });
      const lesson = talkLessonCard(LEVEL);
      const row = await insertTalkLesson({ level: LEVEL, lesson });
      const sessionId = await openTalkSession(profileId, row);
      const page = await speechPage(
        context,
        talkScript([saidRun("I see a duck.")]),
      );
      const turnBodies = turnRequestsOf(page);
      // 처음 열기: 처음 스냅숏(이야기 방식)만 적는다 — '시작!'은 누르지 않는다
      await withHouseholdSetting(LEAD_MODE_KEY, "chat", async () => {
        await page.goto(`/session/${sessionId}`);
        await expect(page.locator("[data-talk-start]")).toBeVisible();
      });
      await writeOldChatGreeting(sessionId, lesson.card.prep ?? [], {
        opening: SAY.opening,
        greetingEnd: C_SAY.greetingEnd,
      });
      await pushFakeAi([chatReply(C_SAY.talk, "와, 멋지다! 더 말해 줘.")]);
      await page.goto(`/session/${sessionId}`);
      await page.getByRole("button", { name: T.start }).click();
      await expect(page.locator("[data-mic-notice]")).toBeVisible();
      await page.getByRole("button", { name: T.micOk }).click();
      await expectLines(bubble(page), C_SHOWN.greetingEnd);
      await untilChildTurn(page);
      await expect(page.locator("[data-prep-note]")).toHaveCount(0);
      await expect(hintButton(page)).toBeVisible();
      // 다시 열기 · 토막 넘김에는 AI 호출 · 돌아옴이 없다(AC-N37)
      expect(await chatRequests()).toHaveLength(0);
      expect(turnBodies.filter((b) => b.lead === "back")).toHaveLength(0);
      const o: ChatLesson = {
        page,
        profileId,
        sessionId,
        farewell: sentencesOf(lesson.card.farewell.en),
        farewellText: fillName(lesson.card.farewell.en),
        turnBodies,
      };
      await talkOnce(o, C_SHOWN.talk);
      await watchWrap(page);
      await page.locator("[data-talk-stop]").click();
      await expectFarewellOnly(o);
    });
});
