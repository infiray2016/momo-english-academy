// iPad 회화 선생님 목소리를 Google 음성으로(iPad AI 음성 켜기 plan 묶음 사 · 증명 표의 e2e 줄 — 15절 AC-31a · AC-31b · AC-31c · AC-31d ·
// AC-31f · AC-31g · AC-31h · AC-31i · AC-N40 · AC-N41, 13절 C260 · C262 · C263 · C264). e2e 기기는 iPad 꼴(playwright.config tablet-10-9-webkit)이고
// 이 파일은 test.use({ discardMode: "ios" })로 돈다 — tts.mode all 을 시험 동안만 두면 범위 설정(all · iOS WebKit · 버리는 듣기 켬)이다.
// 범위 안 수업은 이야기 방식(talk.lead_mode chat) 수업뿐이다(13절 C264) — 범위 안 · 범위 밖 시험은 이야기 방식 수업(3단계 단원 1 견본, 짧은 준비
// 건너뜀 — talk-discard.spec openChatTalk 와 같은 꼴)으로 돌고, 이야기 방식이 아닌 수업은 '범위 밖' 묶음의 한 시험이 기존 방식 견본으로 본다.
// 조용함 요청(talk.chat_quiet_seconds)은 시험 동안 끈다(기다리는 시험이 대화 호출을 더 내지 않게). 가짜는 지금 e2e 의 것 그대로다: 가짜 합성
// 끝점(page.route) · 가짜 소리 출력(installFakeAudio 초기 스크립트) · 가짜 인식(진짜 · 버림 차례를 적은 대본, discard.ts) · 가짜 Anthropic SSE.
// 새로 불러온 쪽은 window 기록이 비므로 떠난 문서의 기록을 세션 저장소에 남겨 읽는다(tts.ts installDocRecords). 숫자는 시험용 설정에서 읽는다.
// 녹음하지 않는다. 이 Mac 에서 돌리지 않는다(CI 몫 — 묶음 사 보고에 기대값이 서는 코드 경로를 적음).
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import { and, asc, eq } from "drizzle-orm";
import type { TalkLesson } from "../../src/core/seed/schema/lesson";
import { TalkShortLinesFileSchema } from "../../src/core/seed/schema/reference";
import type { TalkCard } from "../../src/core/seed/schema/talk";
import { bandOf, LEVEL_MAX } from "../../src/core/seed/structure";
import { DISCARD_MODE_KEY } from "../../src/core/speech/discard-settings";
import { MIC_REOPEN_TEXT } from "../../src/core/speech/mic-reopen-text";
import type { RecognitionRun } from "../../src/core/speech/script";
import {
  IOS_SWITCH_WHYS,
  IOS_VOICE_STORE_KEY,
} from "../../src/core/tts/ios-voice";
import {
  type UnheardNote,
  VOICE_NOTE_KIND,
  type VoiceNote,
} from "../../src/core/tts/voice-note";
import { lessons } from "../../src/db/schema/content";
import { sessions } from "../../src/db/schema/learning";
import { parentAlerts } from "../../src/db/schema/operations";
import { MIC_NOTICE_KEY } from "../../src/lib/mic-state";
import { LISTEN_STASH_KEY } from "../../src/lib/speech/listen-stash";
import type { FakeAudioConfig } from "../../src/lib/tts/fake-audio";
import { type FakeRule, messageBody } from "../fixtures/ai/fake-anthropic";
import { testSettingValues } from "../fixtures/settings";
import {
  closeE2eDb,
  e2eDb,
  insertSessions,
  resetHousehold,
  withHouseholdSetting,
} from "./db";
import {
  captureSent,
  childRowsOf,
  type DiscardScript,
  dead,
  discardScript,
  listensOf,
  pageNow,
  real,
  realsThenDead,
  recognizersOf,
  type ScriptStep,
  type Sent,
  startsOf,
  turnBodyCore,
} from "./discard";
import { fakeAiRequests, pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, speechPage, test } from "./fixtures";
import { insertHousehold } from "./household";
import {
  deafRun,
  greetingTalkLesson,
  insertTalkLesson,
  openTalkSession,
  saidRun,
  skipStartPrep,
  speechRecord,
  TALK_MODEL_LOW,
  talkHousehold,
  talkLessonCard,
  talkLessonReply,
  talkScript,
  webkitSilentRun,
  withoutSceneOpener,
} from "./talk";
import {
  DESKTOP_USER_AGENT,
  type DocRequest,
  deviceSpoken,
  docRecords,
  fakeAudioRecord,
  installAudioHandles,
  installDocRecords,
  installSwitchedSpeech,
  installTts,
  interruptAudio,
  iosVoiceMarkOf,
  requestsByDoc,
  setFakeAudio,
  synthCancels,
  TTS_KEEP_KEY,
  TTS_MODE_KEY,
  type TtsAnswer,
  type TtsRequestSeen,
  trackLoads,
} from "./tts";

test.use({ discardMode: "ios" });

/** 화면 글(정본 밖 문구 표 — 화면 TALK_TEXT · CHILD_TURN_TEXT · SPEAK_BUTTON_TEXT · CLOSING_TEXT · SILENT_MODE_TEXT 와 같은 글). */
const T = {
  start: "시작!",
  micOk: "알겠어요",
  send: "보내기",
  home: "홈",
  next: "다음",
  stopYes: "그만할래요",
  nextStory: "다음 이야기",
  preparing: "준비 중이에요",
  listening: "듣고 있어요",
  micRecover: "잠깐만요, 마이크를 다시 켤게요",
  micDeaf: "마이크가 안 잡혔어요. 한 번 더 눌러 주세요",
} as const;
const LONG = 240_000;
const STREAM_END_MS = 30_000;
const LEVEL = 3;
/** 새로 불러오기가 더 일어나지 않음을 볼 때 기다리는 시간(ms, 시험 값 — 지킴 조각 · 바꿈 관리자의 새로 불러오기는 효과 한 번 안). */
const NO_RELOAD_MS = 3000;
const LEAD_MODE_KEY = "talk.lead_mode";
const QUIET_SECONDS_KEY = "talk.chat_quiet_seconds";
const WAIT_LINE_KEY = "talk.wait_line_seconds";
const FETCH_TIMEOUT_KEY = "tts.fetch_timeout_ms";
const SAFETY_TURNS_KEY = "talk.safety_max_turns";
/** 이야기 방식 대화 호출을 가르는 글(talk-chat.spec CHAT_MARK 와 같은 글 — 안내문 마지막 문단). */
const CHAT_MARK = "Output JSON only, with the fields in this order.";
/**
 * 이야기 방식 선생님 말(가짜 대화 호출의 say — 문장마다 말풍선 한 줄 · 읽기 한 번). 수업 첫 말 · 인사 끝 물음(문장 하나 — 대화 첫 물음 자리의
 * 소리 계기를 거는 글) · 대화 한 차례.
 */
const SAY = {
  opening: ["Hello!", "I went to the lake today."],
  question: "What do you see?",
  talk: "Nice! Do you like it?",
} as const;
/**
 * 아이가 말한 친구 이름이 든 선생님 문장(talk-discard REPLIES 꼴). 13절 C265 뒤에는 이름이 들어 있어도 다른 문장과 같이 합성을 요청한다.
 * 섞지 않기 시험에서는 이 문장의 소리를 오류로 답해 한 턴의 첫 문장에서 바꿈 계기를 만든다.
 */
const FRIEND_LINE = "Wow, Jimin!";
/** 친구 문장 뒤의 남은 문장(바꿈 뒤 읽기 줄에 넣지 않음 — 검토 review-sa M-1). */
const FRIEND_AFTER = "Who do you like?";
const FRIEND_REPLY = `${FRIEND_LINE} ${FRIEND_AFTER}`;
/**
 * 친구 문장과 남은 문장 사이를 벌리는 흘려 받기(조각 수 · 조각 사이 늦춤 ms, 시험 값 — 응답 글 약 90자를 조각 서른으로 나눠 남은 문장이 친구
 * 문장보다 1초 넘게 늦게 오고, 흘려 받기 전체는 ai.timeout_seconds.realtime 안이다).
 */
const FRIEND_STREAM = { chunks: 30, delayMs: 200 } as const;
/** 친구 문장의 소리만 오류로 답하는 가짜 합성 끝점(한 턴의 첫 문장에서 합성 오류 계기를 만든다). */
const friendLineFails = (r: TtsRequestSeen): TtsAnswer =>
  r.text === FRIEND_LINE ? { kind: "error" } : { kind: "audio" };
/** 첫 듣기 기다림의 진짜 audiostart(ms — spec AC-4 의 표본 값 2,054ms). */
const LATE_AUDIOSTART_MS = 2054;
/**
 * audiostart 전 '준비 중이에요'를 확인하는 때(ms, 진짜 start 를 알아챈 뒤 — 시험 값). 알아채는 데 걸리는 시간과 이 값의 합이
 * LATE_AUDIOSTART_MS 보다 넉넉히 짧아야 한다(CI 51277827006: 알아챔이 늦어 1,000ms 뒤에는 이미 '듣고 있어요'였다).
 */
const BEFORE_AUDIO_MS = 500;
/** 진짜 start 를 알아채는 물음 간격(ms, 시험 값 — 기본 간격은 1초까지 벌어져 위 확인이 audiostart 뒤로 밀린다). */
const START_POLL_MS = 50;
/** 단추로 끝낸 긴 무음의 길이(ms — speech.deaf_button_min_ms 를 넉넉히 넘김) · 바뀐 수업에서 안내까지의 수(시험용 설정). */
const LONG_SILENCE_MS =
  (testSettingValues()["speech.deaf_button_min_ms"] as number) + 1500;
const DEAF_SKIP_AFTER = testSettingValues()["speech.deaf_skip_after"] as number;
/** 합성 시간 넘김 계기: tts.fetch_timeout_ms 를 시험 동안 줄이고 그보다 늦게 답한다(ms, 시험 값). */
const SHORT_FETCH_TIMEOUT_MS = 1500;
const LATE_ANSWER_MS = 6000;
/**
 * 맞장구 계기 시험의 talk.wait_line_seconds(시험 값 — 앞 차례들의 첫 소리가 이 안에 넉넉히 나서 맞장구가 그 시험이 늦춘 차례에서만 낀다,
 * 검토 review-sa M-2)와 그 차례를 늦추는 시간(ms — 맞장구 뒤 넉넉히).
 */
const SLOW_WAIT_LINE_SECONDS = 10;
const SLOW_TURN_MS = SLOW_WAIT_LINE_SECONDS * 1000 + 4000;
/** 화면의 회화 턴 요청 길(lib/talk-stream TALK_TURN_PATH). */
const TURN_URL = "**/api/talk/turn";

const SHORT_LINES = TalkShortLinesFileSchema.parse(
  JSON.parse(readFileSync("seed/lists/talk-short-lines.json", "utf8")),
);
/** 그 자리 · 그 단계 구간의 짧은 말 글(seed/lists/talk-short-lines.json). */
const shortEns = (place: "again" | "mic"): string[] =>
  (SHORT_LINES[place]?.[bandOf(LEVEL)] ?? []).map((l) => l.en);
const firstQuestionOf = (card: TalkCard) => card.required[0]?.en ?? "";

test.beforeEach(async () => {
  await resetHousehold();
  await resetFakeAi();
});
test.afterEach(resetFakeAi);
test.afterAll(closeE2eDb);

/** 이야기 방식 대화 호출 응답(네 칸 — wrap_up 거짓, 흘려 받기). stream 은 조각 수 · 조각 사이 늦춤. */
function chatSayReply(
  say: string,
  stream: { chunks?: number; delayMs?: number } = {},
): FakeRule {
  return {
    when: { bodyIncludes: CHAT_MARK },
    reply: {
      kind: "stream",
      body: messageBody({
        model: TALK_MODEL_LOW,
        json: { listen_sentence: "", say, say_ko: "", wrap_up: false },
      }),
      chunks: stream.chunks ?? 4,
      ...(stream.delayMs === undefined ? {} : { delayMs: stream.delayMs }),
    },
    times: 1,
  };
}

/** 가짜 AI 가 받은 이야기 방식 대화 호출 수(힌트 · 평가 호출은 뺀다). */
async function chatCalls(): Promise<number> {
  return (await fakeAiRequests()).filter((r) => r.bodyText.includes(CHAT_MARK))
    .length;
}

/** 이야기 방식 수업을 처음 열 때 쓰이게 하고(처음 스냅숏) 조용함 요청을 끈다 — 시험 몸 전체를 감싼다. */
const withChat = <R>(fn: () => Promise<R>) =>
  withHouseholdSetting(LEAD_MODE_KEY, "chat", () =>
    withHouseholdSetting(QUIET_SECONDS_KEY, 0, fn),
  );

/** tts.mode 를 시험 동안만 둔다. */
const withMode = <R>(mode: "all" | "non_ios", fn: () => Promise<R>) =>
  withHouseholdSetting(TTS_MODE_KEY, mode, fn);

/** 범위 설정(tts.mode all) · 이야기 방식 수업. */
const withScope = <R>(fn: () => Promise<R>) =>
  withChat(() => withMode("all", fn));

/**
 * 기기 음성으로 바꾸는 규칙의 범위 안 수업: tts.keep_ai 를 시험 동안만 끈다(AC-31r — 끄면 C363 앞의 동작이고, 그 시험들의 기대는 고치지 않는다).
 */
const withSwitchScope = <R>(fn: () => Promise<R>) =>
  withHouseholdSetting(TTS_KEEP_KEY, false, () => withScope(fn));

type Lead = "chat" | "app";

type Opened = {
  page: Page;
  profileId: string;
  sessionId: string;
  card: TalkCard;
  lead: Lead;
  sent: Sent;
  seen: TtsRequestSeen[];
  loads: ReturnType<typeof trackLoads>;
  byDoc: { tts: DocRequest[]; turns: DocRequest[] };
  /** '시작!' 누르기 전의 소리 출력 수와 누른 때(쪽 시계 ms). */
  beforeStart: { contexts: number; pressAt: number };
};

/** 그 방식의 견본 수업(이야기 방식은 3단계 단원 1 배정 수업, 기존 방식은 인사 → 대화 견본). */
const lessonOf = (lead: Lead, lessonNo = 1): TalkLesson =>
  lead === "chat"
    ? talkLessonCard(LEVEL, { lessonNo })
    : withoutSceneOpener(greetingTalkLesson(LEVEL, { lessonNo }));

/**
 * 쪽에 가짜를 건다(쪽을 열기 전에 부른다): 음성 대본 · 새로 불러온 쪽의 대본 · 문서 기록 · 가짜 합성 끝점 · 쪽 불러오기 셈 · 요청 모음.
 */
async function preparePage(
  context: BrowserContext,
  script: DiscardScript["script"],
  {
    switched,
    answer,
    audio,
  }: {
    switched?: DiscardScript["script"];
    answer?: (request: TtsRequestSeen, index: number) => TtsAnswer;
    audio?: Partial<FakeAudioConfig>;
  },
) {
  const page = await speechPage(context, script);
  if (switched) await installSwitchedSpeech(page, switched);
  await page.addInitScript(installDocRecords);
  const seen = await installTts(page, {
    ...(answer ? { answer } : {}),
    ...(audio ? { audio } : {}),
  });
  await page.addInitScript(installAudioHandles);
  const loads = trackLoads(page);
  const byDoc = requestsByDoc(page, loads);
  const sent = captureSent(page);
  return { page, seen, loads, byDoc, sent };
}

/** '시작!' → 처음 마이크 안내 '알겠어요'. 누르기 전의 소리 출력 수와 누른 때를 돌려준다. */
async function pressStart(page: Page) {
  await expect(page.locator("[data-talk-start]")).toBeVisible({
    timeout: STREAM_END_MS,
  });
  const contexts = (await fakeAudioRecord(page)).contexts;
  const pressAt = await pageNow(page);
  await page.getByRole("button", { name: T.start }).click();
  await expect(page.locator("[data-mic-notice]")).toBeVisible();
  await page.getByRole("button", { name: T.micOk }).click();
  return { contexts, pressAt };
}

/**
 * 견본을 넣고 회화 쪽을 연다(처음 마이크 안내 '알겠어요'까지). 방식 · tts.mode 는 부르는 쪽이 그 동안 둔다(이야기 방식이면 withChat 안에서
 * 부른다). 이야기 방식이면 수업 첫 말 · 인사 끝 물음의 대화 호출 응답을 넣는다. switched 는 새로 불러온 쪽(주소에 voice=)의 대본, answer ·
 * audio 는 가짜 합성 끝점 · 가짜 소리 출력, nextLesson 이면 같은 단원 둘째 수업도 넣는다('다음 이야기').
 */
async function openTalk(
  context: BrowserContext,
  script: DiscardScript["script"],
  {
    lead = "chat",
    switched,
    answer,
    audio,
    nextLesson = false,
    init,
  }: {
    lead?: Lead;
    switched?: DiscardScript["script"];
    answer?: (request: TtsRequestSeen, index: number) => TtsAnswer;
    audio?: Partial<FakeAudioConfig>;
    nextLesson?: boolean;
    /** 쪽을 열기 전에 쪽에 거는 것(그 세션 id 를 받는다). */
    init?: (page: Page, sessionId: string) => Promise<unknown>;
  } = {},
): Promise<Opened> {
  const profileId = await talkHousehold(LEVEL);
  await skipStartPrep(profileId, LEVEL);
  const lesson = lessonOf(lead);
  const row = await insertTalkLesson({ level: LEVEL, lesson });
  if (nextLesson)
    await insertTalkLesson({ level: LEVEL, lesson: lessonOf(lead, 2) });
  const sessionId = await openTalkSession(profileId, row);
  if (lead === "chat")
    await pushFakeAi([
      chatSayReply(SAY.opening.join(" ")),
      chatSayReply(SAY.question),
    ]);
  const ready = await preparePage(context, script, {
    ...(switched ? { switched } : {}),
    ...(answer ? { answer } : {}),
    ...(audio ? { audio } : {}),
  });
  await init?.(ready.page, sessionId);
  await ready.page.goto(`/session/${sessionId}`);
  const beforeStart = await pressStart(ready.page);
  return {
    ...ready,
    profileId,
    sessionId,
    card: lesson.card,
    lead,
    beforeStart,
  };
}

const bubble = (page: Page) => page.locator("[data-tori-bubble]");
const speakButton = (page: Page) =>
  page.locator("[data-child-turn] [data-speak]");
const discardLine = (page: Page) =>
  page.locator("[data-child-turn] [data-discard-line]");

async function untilChildTurn(page: Page) {
  await expect(page.locator("[data-child-turn]")).toBeVisible({
    timeout: STREAM_END_MS,
  });
  await expect(
    page.locator("[data-talk-panel][data-talk-reading]"),
  ).toHaveCount(0, { timeout: STREAM_END_MS });
}

/** 이 턴의 회화 턴 요청이 나갈 때까지: 인식 확인 칸이 뜨면 '보내기'(그 사이 저절로 보내졌으면 그대로). */
async function sendWhenAsked(o: Opened, before: number) {
  const confirm = o.page.locator("[data-child-turn] [data-child-confirm]");
  const sent = () => o.sent.turns.length > before;
  await expect
    .poll(async () => sent() || (await confirm.isVisible()), {
      timeout: STREAM_END_MS,
    })
    .toBe(true);
  if (!sent())
    await confirm
      .getByRole("button", { name: T.send })
      .click({ timeout: 1000 })
      .catch(() => undefined);
  await expect.poll(sent, { timeout: STREAM_END_MS }).toBe(true);
}

/** 말하기 한 번 → 보냄(진짜가 열릴 때까지 '준비 중이에요'를 기다린다). */
async function sayTurn(o: Opened) {
  const before = o.sent.turns.length;
  await speakButton(o.page).click();
  await expect(speakButton(o.page)).toHaveAttribute("data-listening", "", {
    timeout: STREAM_END_MS,
  });
  await sendWhenAsked(o, before);
}

/** 대화 첫 물음(이야기 방식은 인사 끝 물음, 기존 방식은 카드 첫 필수 질문). */
const questionOf = (o: Pick<Opened, "lead" | "card">) =>
  o.lead === "chat" ? SAY.question : firstQuestionOf(o.card);

/**
 * 인사 한 턴 → 대화 첫 물음까지. 이야기 방식: 수업 첫 말 → 아이 차례 → 인사 끝 물음(대화 호출) → 대화 토막(토막 넘김, AI 없음). 기존 방식:
 * 인사 끝 반응(가짜 AI) 뒤 카드 첫 필수 질문.
 */
async function throughGreeting(o: Opened) {
  if (o.lead === "chat")
    for (const line of SAY.opening)
      await expect(bubble(o.page)).toContainText(line, {
        timeout: STREAM_END_MS,
      });
  await untilChildTurn(o.page);
  if (o.lead === "app")
    await pushFakeAi([talkLessonReply({ tori_en: "Great! Let's talk." })]);
  await sayTurn(o);
  await expect(bubble(o.page)).toContainText(questionOf(o), {
    timeout: STREAM_END_MS,
  });
  await untilChildTurn(o.page);
}

/** 쪽 숨김 · 돌아옴(talk-discard.spec setHidden 과 같은 꼴). */
async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", {
      value,
      configurable: true,
    });
    Object.defineProperty(document, "visibilityState", {
      value: value ? "hidden" : "visible",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

/** 쪽 불러오기가 n 번이 될 때까지(그 뒤 NO_RELOAD_MS 동안 더 늘지 않음). */
async function expectLoads(o: Pick<Opened, "page" | "loads">, n: number) {
  await expect.poll(() => o.loads.count(), { timeout: STREAM_END_MS }).toBe(n);
  await o.page.waitForTimeout(NO_RELOAD_MS);
  expect(o.loads.count(), "쪽 불러오기 수").toBe(n);
}

/** 지금 쪽 주소의 voice 칸(없으면 null). */
const voiceParamOf = (page: Page) =>
  new URL(page.url()).searchParams.get("voice");

/** 그 회화 턴 요청만 ms 늦춘다(쪽이 보낸 뒤 서버에 닿기 전 — 서버 차례 기다림이 길어진다). 늦추는 턴은 지금부터 n 번째(1 부터). */
async function delayTurn(page: Page, ms: number, nth = 1) {
  let turns = 0;
  await page.route(TURN_URL, async (route) => {
    turns += 1;
    if (turns === nth) await new Promise((resolve) => setTimeout(resolve, ms));
    // 그 사이 쪽이 요청을 거두었으면(홈 · 떠남) 이어 보내지 못해도 된다
    await route.continue().catch(() => undefined);
  });
}

/**
 * 바꿈 뒤 새로 불러온 쪽(spec 설계 7 · AC-31h): 쪽 불러오기가 정확히 둘이고, 주소와 기기 저장소에 그 세션 · 그 까닭의 표지가 서며, 새 쪽은
 * 합성 요청 0 · 소리 출력 만들기 0 이다. '시작!' 뒤 지금 수업 다시 열기가 마지막 선생님 말(lastLine)을 기기 음성으로 읽고, 그동안 회화 턴
 * 요청 · 대화 호출이 없다(AC-N40). why 가 없으면 까닭은 IOS_SWITCH_WHYS 가운데 하나다.
 */
async function expectSwitchedReopen(
  o: Opened,
  { why, lastLine }: { why?: string; lastLine: string },
) {
  await expectLoads(o, 2);
  const param = voiceParamOf(o.page);
  if (why === undefined)
    expect(IOS_SWITCH_WHYS as readonly (string | null)[]).toContain(param);
  else expect(param).toBe(why);
  const mark = await iosVoiceMarkOf(o.page);
  expect(mark?.s).toBe(o.sessionId);
  expect(mark?.w).toBe(param);
  const ai = await chatCalls();
  await expect(o.page.locator("[data-talk-start]")).toBeVisible();
  await o.page.getByRole("button", { name: T.start }).click();
  // 다시 열기는 마지막 선생님 행의 글을 한 줄로 읽는다(문장마다 나누지 않음 — CI 49221312800)
  await expect
    .poll(async () => (await speechRecord(o.page)).spoken, {
      timeout: STREAM_END_MS,
    })
    .toEqual(expect.arrayContaining([expect.stringContaining(lastLine)]));
  await untilChildTurn(o.page);
  expect(
    o.byDoc.tts.filter((r) => r.doc === 2),
    "새 쪽의 합성 요청",
  ).toEqual([]);
  expect((await fakeAudioRecord(o.page)).contexts, "새 쪽의 소리 출력").toBe(0);
  expect(
    o.byDoc.turns.filter((r) => r.doc === 2),
    "다시 열기의 회화 턴 요청",
  ).toEqual([]);
  expect(await chatCalls()).toBe(ai);
}

test.describe("iPad 범위 안 수업 — 소리 요청 · 소리 출력 · 섞지 않기", () => {
  test("AC-31a · AC-31b · AC-31f 범위 안 iPad 의 이야기 방식 수업에서 선생님 문장 · 짧은 말이 소리 요청을 내고 Web Audio 로 읽히며, 소리 출력은 '시작!' 누름 안에서 하나만 만들어지고 재우기 · 닫기 0, 그 문서의 기기 음성 호출은 0 이다. 숨김 → 보임 뒤 누름 밖 깨우기가 한 번 불린다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script);
      await throughGreeting(o);
      const texts = o.seen.map((r) => r.text);
      for (const line of [SAY.opening[1], SAY.question])
        expect(texts).toContain(line);
      for (const r of o.seen) expect(r.use).toBe("teacher_en");
      // 버림 안 짧은 말(층이 스스로 부르는 줄)은 두 자리 목록 전부를 수업을 열 때 받는다(talkShortPrefetchOf)
      for (const line of [...shortEns("again"), ...shortEns("mic")])
        expect(texts).toContain(line);
      const audio = await fakeAudioRecord(o.page);
      expect(o.beforeStart.contexts, "'시작!' 전 소리 출력").toBe(0);
      expect(audio.contexts).toBe(1);
      expect(audio.createdAt[0] ?? 0).toBeGreaterThanOrEqual(
        o.beforeStart.pressAt,
      );
      expect(audio.sounded).toBeGreaterThanOrEqual(2);
      expect({ suspends: audio.suspends, closes: audio.closes }).toEqual({
        suspends: 0,
        closes: 0,
      });
      // 첫 누름 · 마이크 안내 누름 · 선생님 문장 · 듣기 모두 기기 음성을 부르지도 끊지도 않았다(speak · cancel 0 — 묶음 마 고침 1)
      expect((await speechRecord(o.page)).spoken).toEqual([]);
      expect(await synthCancels(o.page)).toBe(0);
      expect(o.loads.count()).toBe(1);
      expect(await iosVoiceMarkOf(o.page)).toBeNull();
      // 숨김 → 보임: 누름 밖 깨우기 한 번(깨우는 중으로 셈). 숨긴 동안 OS 가 소리 출력을 멈춘 것을 시험이 흉내 낸다(가짜는 숨겨도 running 이고,
      // 앱은 running 이 아닐 때만 깨운다 — CI 49221312800). 앱의 재우기 · 닫기는 0(시험이 낸 재우기 하나 밖)
      const resumes = (await fakeAudioRecord(o.page)).resumes;
      await setHidden(o.page, true);
      await interruptAudio(o.page);
      await setHidden(o.page, false);
      await expect
        .poll(async () => (await fakeAudioRecord(o.page)).resumes)
        .toBe(resumes + 1);
      const after = await fakeAudioRecord(o.page);
      expect(after.contexts).toBe(1);
      expect(
        { suspends: after.suspends, closes: after.closes },
        "시험이 낸 재우기 하나 밖의 재우기 · 닫기",
      ).toEqual({ suspends: 1, closes: 0 });
      expect(await synthCancels(o.page)).toBe(0);
    });
  });

  test("AC-31a · AC-28s 아이가 말한 친구 이름이 든 선생님 문장도 범위 안 문서에서 다른 문장과 같이 소리 요청이 나가 Web Audio 로 읽히고, 그 문서의 기기 음성 · 표지 · 쪽 새로 불러오기가 없다(13절 C265)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(() =>
      // 맞장구가 친구 문장 몫의 소리를 대신 채우지 않게(검토 M-2 — 아래 섞지 않기 시험과 같은 길)
      withHouseholdSetting(WAIT_LINE_KEY, SLOW_WAIT_LINE_SECONDS, async () => {
        const s = discardScript(
          realsThenDead([saidRun("I'm good."), saidRun("I like jimin")]),
        );
        const o = await openTalk(context, s.script);
        await throughGreeting(o);
        await pushFakeAi([chatSayReply(FRIEND_REPLY)]);
        const sounded = (await fakeAudioRecord(o.page)).sounded;
        await sayTurn(o);
        await expect(bubble(o.page)).toContainText(FRIEND_AFTER, {
          timeout: STREAM_END_MS,
        });
        await untilChildTurn(o.page);
        await expectLoads(o, 1);
        expect(voiceParamOf(o.page)).toBeNull();
        expect(await iosVoiceMarkOf(o.page)).toBeNull();
        for (const line of [FRIEND_LINE, FRIEND_AFTER])
          expect(
            o.byDoc.tts.filter((r) => r.doc === 1 && r.text === line).length,
            `'${line}' 의 합성 요청`,
          ).toBeGreaterThanOrEqual(1);
        expect(
          (await fakeAudioRecord(o.page)).sounded,
          "친구 문장과 남은 문장의 Web Audio 재생",
        ).toBeGreaterThanOrEqual(sounded + 2);
        expect(
          (await speechRecord(o.page)).spoken,
          "범위 안 문서의 기기 음성",
        ).toEqual([]);
        expect(await synthCancels(o.page)).toBe(0);
      }),
    );
  });

  test("AC-31f · AC-31h 섞지 않기: 한 턴의 첫 문장 소리가 오류면 그 문서에서 기기 음성으로 읽지 않고 바꿈(error)으로 가서, 끝 줄 뒤 쪽을 한 번 새로 불러온다. 계기 뒤 그 문서의 Web Audio 재생 · 기기 음성 호출 · 합성 요청(그 턴의 남은 문장 포함)은 0 이고, 새 쪽은 '시작!' 뒤 그 차례를 기기 음성으로 다시 읽는다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(() =>
      // 첫 문장이 늦게 흘러와도 맞장구가 앞에 끼지 않게(검토 review-sa M-2 와 같은 길)
      withHouseholdSetting(WAIT_LINE_KEY, SLOW_WAIT_LINE_SECONDS, async () => {
        const s = discardScript(
          realsThenDead([saidRun("I'm good."), saidRun("I like jimin")]),
        );
        const o = await openTalk(context, s.script, {
          answer: friendLineFails,
        });
        await throughGreeting(o);
        // 첫 문장 뒤 남은 문장을 계기보다 넉넉히 늦게 흘린다(그 턴의 남은 문장이 바꿈 뒤에 온다 — 검토 review-sa M-1)
        await pushFakeAi([chatSayReply(FRIEND_REPLY, FRIEND_STREAM)]);
        await sayTurn(o);
        await expectSwitchedReopen(o, { why: "error", lastLine: FRIEND_LINE });
        const [old] = await docRecords(o.page);
        if (!old) throw new Error("떠난 문서의 기록이 없다");
        expect(old.spoken, "범위 안 문서의 기기 음성").toEqual([]);
        expect(old.cancels, "범위 안 문서의 기기 음성 끊기").toBe(0);
        const mark = await iosVoiceMarkOf(o.page);
        const markAt = Date.parse(mark?.at ?? "");
        expect(
          (old.audio?.starts ?? []).filter((t) => old.origin + t > markAt),
          "계기 뒤 Web Audio 재생",
        ).toEqual([]);
        expect(
          o.byDoc.tts.filter((r) => r.doc === 1 && r.at > markAt),
          "계기 뒤 옛 문서의 합성 요청",
        ).toEqual([]);
      }),
    );
  });

  test("AC-31a '선생님을 골라요'의 인사 듣기도 범위 안 iPad 에서 소리 요청을 내고 Web Audio 로 읽히며 기기 음성은 0 이다(수업의 방식이 아직 정해지지 않은 그림은 고치기 전과 같다)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const profileId = await talkHousehold(LEVEL, { teacherKey: null });
      await skipStartPrep(profileId, LEVEL);
      const row = await insertTalkLesson({
        level: LEVEL,
        lesson: lessonOf("chat"),
      });
      const sessionId = await openTalkSession(profileId, row);
      const page = await speechPage(context, talkScript([]));
      const seen = await installTts(page);
      await page.goto(`/session/${sessionId}`);
      const cards = page.locator("[data-teacher-card]");
      await expect(cards.first()).toBeVisible();
      await expect.poll(() => seen.length).toBeGreaterThan(0);
      for (const r of seen) expect(r.use).toBe("teacher_en");
      const greet = cards.first().locator("[data-teacher-greet]");
      await greet.click();
      await expect
        .poll(async () => (await fakeAudioRecord(page)).sounded, {
          timeout: STREAM_END_MS,
        })
        .toBeGreaterThan(0);
      expect((await speechRecord(page)).spoken).toEqual([]);
    });
  });
});

/** 첫 세션의 늦은 audiostart(ms — 12-21 iPad 수업에서 잰 값). speech.discard_live_as_ms 를 넘고 tts.ios_open_wait_ms 안이다. */
const FIRST_AS_MS = 1934;
/** 첫 인사 앞의 버림: audiostart 가 늦게 오고 앱이 stop 하면 end. */
const slowFirst: ScriptStep = {
  role: "discard",
  run: {
    events: [
      { at: 10, type: "start" },
      { at: FIRST_AS_MS, type: "audiostart" },
    ],
    onStop: [{ at: 20, type: "end" }],
  },
};

test.describe("iPad 범위 안 수업 — 첫 인사 앞의 버림(13절 C267)", () => {
  test("AC-31f 첫 마이크 안내를 지난 기기의 범위 안 수업은 '시작!' 누름에서 인식 start(버림)를 먼저 부르고 audiostart 가 늦어도 닫지 않고 첫 인사를 그 버림 안에서 Web Audio 로 읽으며, 그 뒤 말하기는 새 버림 · 짧은 말 없이 진짜로 이어지고 첫 진짜의 dc 에 rw first 가 남는다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const profileId = await talkHousehold(LEVEL);
      await skipStartPrep(profileId, LEVEL);
      const lesson = lessonOf("chat");
      const row = await insertTalkLesson({ level: LEVEL, lesson });
      const sessionId = await openTalkSession(profileId, row);
      await pushFakeAi([
        chatSayReply(SAY.opening.join(" ")),
        chatSayReply(SAY.question),
      ]);
      const s = discardScript([
        slowFirst,
        ...realsThenDead([saidRun("I'm good.")]),
      ]);
      const ready = await preparePage(context, s.script, {});
      await ready.page.addInitScript(
        (key) => window.localStorage.setItem(key, new Date(0).toISOString()),
        MIC_NOTICE_KEY,
      );
      await ready.page.goto(`/session/${sessionId}`);
      await expect(ready.page.locator("[data-talk-start]")).toBeVisible({
        timeout: STREAM_END_MS,
      });
      expect(await startsOf(ready.page), "'시작!' 전 인식 start").toBe(0);
      const beforeStart = {
        contexts: (await fakeAudioRecord(ready.page)).contexts,
        pressAt: await pageNow(ready.page),
      };
      await ready.page.getByRole("button", { name: T.start }).click();
      await expect
        .poll(async () => (await fakeAudioRecord(ready.page)).sounded, {
          timeout: STREAM_END_MS,
        })
        .toBeGreaterThan(0);
      const [use] = await recognizersOf(ready.page, s);
      const [soundAt] = (await fakeAudioRecord(ready.page)).starts;
      if (!use || soundAt === undefined)
        throw new Error("인식 start 또는 Web Audio 재생이 없다");
      expect(use.startAt).toBeGreaterThanOrEqual(beforeStart.pressAt);
      expect(
        soundAt - use.startAt,
        "첫 재생은 늦은 audiostart 뒤",
      ).toBeGreaterThanOrEqual(FIRST_AS_MS);
      expect(await startsOf(ready.page), "인사 앞 버림은 하나").toBe(1);
      // 그 뒤 말하기는 진짜로 열려 턴이 나간다
      const o: Opened = {
        ...ready,
        profileId,
        sessionId,
        card: lesson.card,
        lead: "chat",
        beforeStart,
      };
      await throughGreeting(o);
      expect((await speechRecord(o.page)).spoken).toEqual([]);
      const [child] = await childRowsOf(sessionId);
      expect(child ? listensOf(child)[0]?.dc : undefined).toMatchObject({
        g: "reopen",
        rw: "first",
        sk: "teacher",
        ql: true,
      });
    });
  });
});

test.describe("iPad 범위 밖 — 지금 그대로", () => {
  const cases = [
    { name: "tts.mode non_ios", mode: "non_ios" as const, discard: true },
    { name: "tts.mode off(처음 적재 값)", mode: undefined, discard: true },
    { name: "버리는 듣기 끔", mode: "all" as const, discard: false },
  ];
  for (const c of cases)
    test(`AC-31a · AC-N41 · AC-31g ${c.name} iPad 의 이야기 방식 수업은 소리 요청 0 · 소리 출력 0 · 선생님 문장 기기 음성이고, 표지 · 새로 불러오기가 없으며 회화를 떠나도 쪽 불러오기 수가 지금과 같다`, async ({
      context,
    }) => {
      test.setTimeout(LONG);
      const run = async () => {
        const said = [saidRun("I'm good."), saidRun("I like it.")];
        const script = c.discard
          ? discardScript(realsThenDead(said)).script
          : talkScript(said);
        const o = await openTalk(context, script);
        await throughGreeting(o);
        expect(o.seen).toEqual([]);
        expect((await fakeAudioRecord(o.page)).contexts).toBe(0);
        expect((await speechRecord(o.page)).spoken).toContain(SAY.question);
        expect(voiceParamOf(o.page)).toBeNull();
        expect(await iosVoiceMarkOf(o.page)).toBeNull();
        // 회화를 떠남('홈' — 참여 완료 전이라 곧바로 홈): 지킴 조각이 새로 불러오지 않는다(scopeTalkOpened 가 서지 않음)
        await o.page
          .locator("[data-paper-band]")
          .getByRole("button", { name: T.home })
          .click();
        await expect(o.page).toHaveURL(/\/$/, { timeout: STREAM_END_MS });
        await expectLoads(o, 1);
      };
      const withDiscard = () =>
        c.discard ? run() : withHouseholdSetting(DISCARD_MODE_KEY, "off", run);
      await withChat(() =>
        c.mode === undefined ? withDiscard() : withMode(c.mode, withDiscard),
      );
    });

  test("AC-31a · AC-N41 이야기 방식이 아닌 회화 수업은 tts.mode all 인 iPad 꼴에서도 소리 요청 0 · 소리 출력 0 · 선생님 문장 기기 음성이고 표지가 없다. 범위 설정의 문서 경계는 그대로라 회화를 떠나면 쪽을 한 번 새로 불러온다(13절 C264 (1))", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script, { lead: "app" });
      await throughGreeting(o);
      expect(o.seen, "합성 요청").toEqual([]);
      expect((await fakeAudioRecord(o.page)).contexts, "소리 출력").toBe(0);
      expect((await speechRecord(o.page)).spoken).toContain(questionOf(o));
      expect(voiceParamOf(o.page)).toBeNull();
      expect(await iosVoiceMarkOf(o.page)).toBeNull();
      expect(o.loads.count()).toBe(1);
      await o.page
        .locator("[data-paper-band]")
        .getByRole("button", { name: T.home })
        .click();
      await expect(o.page).toHaveURL(/\/$/, { timeout: STREAM_END_MS });
      await expectLoads(o, 2);
    });
  });
});

test.describe("iOS 밖 기기 — tts.mode all 이어도 지금 그대로", () => {
  test.use({ userAgent: DESKTOP_USER_AGENT });

  test("AC-N41 · AC-31g 데스크톱 판정은 tts.mode all 에서 지금처럼 AI 음성이고(소리 요청 · Web Audio), 표지 · 새로 불러오기가 없으며 회화를 떠나도 쪽 불러오기 수가 지금과 같다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      // 데스크톱은 discard_mode ios 에서 버림이 켜지지 않는다(진짜만)
      const o = await openTalk(
        context,
        talkScript([saidRun("I'm good."), saidRun("I like it.")]),
      );
      await throughGreeting(o);
      expect(o.seen.map((r) => r.text)).toContain(SAY.question);
      expect((await speechRecord(o.page)).spoken).not.toContain(SAY.question);
      expect(voiceParamOf(o.page)).toBeNull();
      expect(await iosVoiceMarkOf(o.page)).toBeNull();
      await o.page
        .locator("[data-paper-band]")
        .getByRole("button", { name: T.home })
        .click();
      await expect(o.page).toHaveURL(/\/$/, { timeout: STREAM_END_MS });
      await expectLoads(o, 1);
    });
  });
});

test.describe("iPad 범위 안 수업 — 듣기 · 첫 듣기 기다림", () => {
  test("AC-31c · AC-31h · AC-31i audiostart 만 오고 'No speech detected' 로 끝난 진짜가 이어지면 첫째는 말소리 없음 길, 둘째는 '마이크 안 잡힘' 회복, 셋째는 바꿈(mic)으로 쪽을 한 번 새로 불러오고(주소 voice=mic), 새 쪽의 첫 진짜 항목에만 tv 의 sw mic 가 실린다(범위 안 진짜의 tv 는 p ai)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(async () => {
      const s = discardScript([
        real(saidRun("I'm good.")),
        dead(),
        real(webkitSilentRun()),
        dead(),
        real(webkitSilentRun()),
        dead(),
        real(webkitSilentRun()),
        dead(),
      ]);
      const switched = discardScript(
        realsThenDead([saidRun("I like it."), saidRun("Yes.")]),
      );
      const o = await openTalk(context, s.script, {
        switched: switched.script,
      });
      await throughGreeting(o);
      const ai = await chatCalls();
      // 첫째: 말소리 없음 → 누름 없이 짧은 말(again) 한 줄, 다시 누를 차례
      await speakButton(o.page).click();
      // 말소리 없는 진짜는 앱이 멈출 때 끝난다(조용함 상한 — 기본 5초 기다림보다 길 수 있다, CI 49221312800)
      await expect
        .poll(() => startsOf(o.page), { timeout: STREAM_END_MS })
        .toBeGreaterThanOrEqual(4);
      await expect(speakButton(o.page)).not.toHaveAttribute(
        "data-listening",
        "",
        { timeout: STREAM_END_MS },
      );
      // 둘째: '마이크 안 잡힘' 회복(누름 없이 다시 듣기) → 셋째 진짜도 아무것도 듣지 못함 → 바꿈(mic)
      await speakButton(o.page).click();
      await expect(discardLine(o.page)).toHaveText(T.micRecover, {
        timeout: STREAM_END_MS,
      });
      await expectLoads(o, 2);
      expect(voiceParamOf(o.page)).toBe("mic");
      expect((await iosVoiceMarkOf(o.page))?.w).toBe("mic");
      // 셋은 회화 턴을 보내지 않았다(둘째부터는 '마이크 안 잡힘'이라 말소리 없음 셈 · '모름'에 들지 않음)
      expect(await chatCalls()).toBe(ai);
      const [old] = await docRecords(o.page);
      expect(old?.spoken ?? ["(기록 없음)"]).toEqual([]);
      expect(old?.cancels).toBe(0);
      // 새 쪽: '시작!' → 대화 첫 물음을 기기 음성으로 → 말하기 → 턴을 보냄
      await expect(o.page.locator("[data-talk-start]")).toBeVisible();
      await o.page.getByRole("button", { name: T.start }).click();
      await untilChildTurn(o.page);
      expect((await speechRecord(o.page)).spoken).toEqual(
        expect.arrayContaining([expect.stringContaining(SAY.question)]),
      );
      await pushFakeAi([chatSayReply(SAY.talk)]);
      await sayTurn(o);
      await expect(bubble(o.page)).toContainText("Nice!", {
        timeout: STREAM_END_MS,
      });
      const rows = await childRowsOf(o.sessionId);
      const tvOf = (row: { clientListen: unknown } | undefined) =>
        (row ? listensOf(row) : []).map(
          (e) => (e as { tv?: { p?: string; ac?: string; sw?: string } }).tv,
        );
      // 인사 턴(범위 안)의 진짜 항목은 p ai · ac running
      const greetingTv = tvOf(rows[0]).filter((tv) => tv !== undefined);
      expect(greetingTv.length).toBeGreaterThan(0);
      for (const tv of greetingTv) {
        expect(tv?.p).toBe("ai");
        expect(tv?.ac).toBe("running");
      }
      // 새 쪽의 첫 진짜에만 sw mic(p device)
      const lastTv = tvOf(rows.at(-1)).filter((tv) => tv !== undefined);
      // 바꿈 직전의 요약(셈 · 단계)이 새로 불러온 뒤의 첫 기록 앞에 붙는다(13절 C292).
      // 못 들은 듣기에는 그 듣기를 연 때(ac · ck — 13절 C378)와 끝난 때(ae — C301 보완 1)의 소리 출력 상태가 함께 실린다
      const sound = { ac: "running", ck: true, ae: "running" };
      expect(lastTv.filter((tv) => tv?.p === "ai")).toEqual([
        { p: "ai", ...sound, dn: 1 },
        { p: "ai", ...sound, dn: 2, dr: "recover" },
        { p: "ai", ...sound, dn: 3, dr: "switch" },
      ]);
      const switchedTv = lastTv.filter((tv) => tv?.p === "device");
      expect(switchedTv[0]).toEqual({ p: "device", sw: "mic" });
      for (const tv of switchedTv.slice(1)) expect(tv).toEqual({ p: "device" });
    });
  });

  test("AC-31c · AC-31h 단추로 끝낸 긴 무음도 센다(13절 C292): 긴 무음 → 짧은 누름 → 긴 무음은 '모름' 없이 회복으로, 셋째 긴 무음은 바꿈(mic)으로 가고, 새 쪽에서도 마이크가 이어 안 잡히면 '이 탭을 닫고 새로 열기' 안내가 '홈' 하나와 함께 보이며, 다시 연 수업은 이어서 시작한다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(async () => {
      const s = discardScript([
        real(saidRun("I'm good.")),
        dead(),
        ...realsThenDead([
          webkitSilentRun(),
          webkitSilentRun(),
          webkitSilentRun(),
          webkitSilentRun(),
        ]),
      ]);
      const switched = discardScript(
        realsThenDead(Array.from({ length: DEAF_SKIP_AFTER }, () => deafRun())),
      );
      const o = await openTalk(context, s.script, {
        switched: switched.script,
      });
      await throughGreeting(o);
      const ai = await chatCalls();
      const turns = o.sent.turns.length;
      // 인사까지의 아이 턴 행 수(보낸 요청 수와 다르다 — 여는 요청은 아이 행을 만들지 않는다)
      const rows = (await childRowsOf(o.sessionId)).length;
      expect(rows).toBeGreaterThan(0);
      const button = speakButton(o.page);
      const listening = () =>
        expect(button).toHaveAttribute("data-listening", "", {
          timeout: STREAM_END_MS,
        });
      const ended = () =>
        expect(button).not.toHaveAttribute("data-listening", "", {
          timeout: STREAM_END_MS,
        });
      /** 열린 진짜를 speech.deaf_button_min_ms 넘게 두었다가 단추로 끝낸다('듣고 있어요'는 audiostart 가 온 뒤다). */
      const endLong = async () => {
        await listening();
        await o.page.waitForTimeout(LONG_SILENCE_MS);
        await button.click();
      };
      // 첫째 긴 무음(셈 1)
      await button.click();
      await endLong();
      await ended();
      // 짧은 누름(셈 그대로, 말소리 없음 하나 — '모름'에 닿지 않는다)
      await button.click();
      await listening();
      await button.click();
      await ended();
      // 둘째 긴 무음(셈 2) → 회복: 누름 없이 다시 듣는다
      await button.click();
      await endLong();
      await expect(discardLine(o.page)).toHaveText(T.micRecover, {
        timeout: STREAM_END_MS,
      });
      // 셋째 긴 무음(셈 3) → 바꿈
      await endLong();
      await expectLoads(o, 2);
      expect(voiceParamOf(o.page)).toBe("mic");
      // 새 쪽: 띠 감지가 speech.deaf_skip_after 번 이어지면 안내
      await expect(o.page.locator("[data-talk-start]")).toBeVisible();
      await o.page.getByRole("button", { name: T.start }).click();
      await untilChildTurn(o.page);
      await speakButton(o.page).click();
      const guide = o.page.locator("[data-mic-reopen]");
      await expect(guide).toBeVisible({ timeout: STREAM_END_MS });
      await expect(guide).toContainText(MIC_REOPEN_TEXT.title);
      await expect(guide).toContainText(
        `${MIC_REOPEN_TEXT.body} ${MIC_REOPEN_TEXT.resume}`,
      );
      await expect(guide.getByRole("button")).toHaveCount(1);
      await expect(o.page.locator("[data-child-turn]")).toHaveCount(0);
      // 알아챈 무음은 '모름' 턴도 대화 호출도 만들지 않았다
      expect(o.sent.turns.length).toBe(turns);
      expect(await chatCalls()).toBe(ai);
      expect((await childRowsOf(o.sessionId)).length).toBe(rows);
      // 바꿈 · 안내까지의 듣기 요약이 다음 기록을 기다린다(셈 · 단계만, 글 없음)
      const stash = await o.page.evaluate(
        (key) => localStorage.getItem(key),
        LISTEN_STASH_KEY,
      );
      const kept = JSON.parse(stash ?? "{}") as {
        s?: string;
        l?: { tv?: { dr?: string } }[];
      };
      expect(kept.s).toBe(o.sessionId);
      expect(kept.l?.flatMap((e) => e.tv?.dr ?? [])).toEqual([
        "recover",
        "switch",
        ...Array.from({ length: DEAF_SKIP_AFTER - 1 }, () => "recover"),
        "guide",
      ]);
      await guide.getByRole("button", { name: T.home }).click();
      await expect(o.page).toHaveURL(/\/$/, { timeout: STREAM_END_MS });
      // 회화를 떠나는 지킴 조각의 새로 불러오기까지 끝난 뒤
      await expectLoads(o, 3);
      // 다시 열면 하던 수업이 이어진다
      await o.page.goto(`/session/${o.sessionId}`);
      await expect(o.page.locator("[data-talk-start]")).toBeVisible({
        timeout: STREAM_END_MS,
      });
      await o.page.getByRole("button", { name: T.start }).click();
      await expect(bubble(o.page)).toContainText(SAY.question, {
        timeout: STREAM_END_MS,
      });
    });
  });

  test("AC-31d 범위 안 진짜의 audiostart 가 2,054ms 에 오면 그때까지 단추가 '준비 중이에요'이고 그 뒤 '듣고 있어요'다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const late: RecognitionRun = {
        events: [
          { at: 5, type: "start" },
          { at: LATE_AUDIOSTART_MS, type: "audiostart" },
          { at: LATE_AUDIOSTART_MS + 50, type: "speechstart" },
          {
            at: LATE_AUDIOSTART_MS + 250,
            type: "result",
            results: [{ transcript: "I like it.", isFinal: true }],
          },
        ],
        onStop: [{ at: 20, type: "end" }],
      };
      const s = discardScript([
        real(saidRun("I'm good.")),
        dead(),
        real(late),
        dead(),
      ]);
      const o = await openTalk(context, s.script);
      await throughGreeting(o);
      const button = speakButton(o.page);
      const label = button.locator("[data-speak-label]");
      await button.click();
      await expect
        .poll(() => startsOf(o.page), { intervals: [START_POLL_MS] })
        .toBeGreaterThanOrEqual(3);
      await o.page.waitForTimeout(BEFORE_AUDIO_MS);
      await expect(button).not.toHaveAttribute("data-listening", "");
      await expect(label).toHaveText(T.preparing);
      await expect(button).toHaveAttribute("data-listening", "", {
        timeout: STREAM_END_MS,
      });
      await expect(label).toHaveText(T.listening);
    });
  });
});

test.describe("iPad 범위 안 수업 — 계기 넷의 새로 불러오기", () => {
  test("AC-31h 합성 오류 계기: 대화 첫 물음의 소리가 오류면 그 문서는 기기 음성을 부르지 않고 바꿈(error)으로 끝 줄 뒤 한 번 새로 불러오며, 새 쪽은 기기 음성으로 다시 연다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script, {
        answer: (r) =>
          r.text === SAY.question ? { kind: "error" } : { kind: "audio" },
      });
      await untilChildTurn(o.page);
      await sayTurn(o);
      await expectSwitchedReopen(o, { why: "error", lastLine: SAY.question });
      const [old] = await docRecords(o.page);
      expect(old?.spoken ?? ["(기록 없음)"]).toEqual([]);
    });
  });

  test("AC-31h 합성 시간 넘김 계기: 대화 첫 물음의 소리가 tts.fetch_timeout_ms 안에 오지 않으면 바꿈(timeout)으로 끝 줄 뒤 한 번 새로 불러온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(() =>
      withHouseholdSetting(
        FETCH_TIMEOUT_KEY,
        SHORT_FETCH_TIMEOUT_MS,
        async () => {
          const s = discardScript(
            realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
          );
          const o = await openTalk(context, s.script, {
            answer: (r) =>
              r.text === SAY.question
                ? { kind: "audio", delayMs: LATE_ANSWER_MS }
                : { kind: "audio" },
          });
          await untilChildTurn(o.page);
          await sayTurn(o);
          await expectSwitchedReopen(o, {
            why: "timeout",
            lastLine: SAY.question,
          });
        },
      ),
    );
  });

  test("AC-31h 기계가 부른 줄 계기: 받아 두지 못한 짧은 말(층이 스스로 부름)은 걸린 것 없는 줄이라 바꿈(plain)으로 한 번 새로 불러온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(async () => {
      const s = discardScript([
        real(saidRun("I'm good.")),
        dead(),
        real(webkitSilentRun()),
        dead(),
      ]);
      const shorts = new Set([...shortEns("again"), ...shortEns("mic")]);
      const o = await openTalk(context, s.script, {
        answer: (r) =>
          shorts.has(r.text) ? { kind: "error" } : { kind: "audio" },
      });
      await throughGreeting(o);
      // 말소리 없음 → 층이 짧은 말(again)을 부른다 → 받은 소리가 없어 plain
      await speakButton(o.page).click();
      await expectSwitchedReopen(o, { why: "plain", lastLine: SAY.question });
    });
  });

  test("AC-31b · AC-31h 소리 출력 계기: 누름으로도 깨지 않는 소리 출력(가짜 resume never)이면 그 문서는 Web Audio · 기기 음성을 내지 않고 바꿈(잠김 · ctx)으로 한 번 새로 불러온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script, {
        audio: { initial: "suspended", resume: "never" },
      });
      // 수업 첫 말이 깨지 않은 소리 출력에 닿아 바꾼다 — 까닭은 감싸개의 잠김(locked) 또는 세션 열기 확인(ctx)
      await expectLoads(o, 2);
      expect(["locked", "ctx"]).toContain(voiceParamOf(o.page));
      const [old] = await docRecords(o.page);
      if (!old) throw new Error("떠난 문서의 기록이 없다");
      expect(old.spoken).toEqual([]);
      expect(old.audio?.starts ?? []).toEqual([]);
      expect(old.audio?.contexts).toBe(1);
      expect({
        suspends: old.audio?.suspends,
        closes: old.audio?.closes,
      }).toEqual({ suspends: 0, closes: 0 });
      await expect(o.page.locator("[data-talk-start]")).toBeVisible();
      expect(o.byDoc.tts.filter((r) => r.doc === 2)).toEqual([]);
    });
  });

  test("AC-31h 바뀐 수업은 나갔다 다시 열어도 기기 음성(기기 저장소 표지)이고, 다음 세션은 다시 범위 안이다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like jimin")]),
      );
      // 바꿈을 만드는 계기: 대화 한 차례의 첫 문장 소리가 오류(13절 C265 뒤에는 이름이 계기가 아니다)
      const o = await openTalk(context, s.script, {
        nextLesson: true,
        answer: friendLineFails,
      });
      await throughGreeting(o);
      await pushFakeAi([chatSayReply(FRIEND_REPLY)]);
      await sayTurn(o);
      await expectLoads(o, 2);
      // 주소 표지 없이 같은 세션을 다시 연다: 기기 저장소 표지로 바뀐 수업(소리 요청 0)
      await o.page.goto(`/session/${o.sessionId}`);
      await expect(o.page.locator("[data-talk-start]")).toBeVisible();
      await o.page.getByRole("button", { name: T.start }).click();
      await untilChildTurn(o.page);
      expect(o.byDoc.tts.filter((r) => r.doc === 3)).toEqual([]);
      expect((await fakeAudioRecord(o.page)).contexts).toBe(0);
      // 다음 세션(셋째 수업)은 표지가 없어 범위 안(소리 요청 · Web Audio). 이야기 방식이라 수업 첫 말은 대화 호출이다. 한 프로필 · 영역에
      // 진행 세션은 하나라(sessions_one_in_progress_unique — CI 49221312800) 바뀐 세션을 먼저 그만둔 것으로 둔다
      await e2eDb()
        .update(sessions)
        .set({ status: "aborted", learningDay: "2026-12-14" })
        .where(eq(sessions.id, o.sessionId));
      const next = await insertTalkLesson({
        level: LEVEL,
        lesson: lessonOf("chat", 3),
      });
      const nextId = await openTalkSession(o.profileId, next);
      await pushFakeAi([chatSayReply(SAY.opening.join(" "))]);
      await o.page.goto(`/session/${nextId}`);
      await expect(o.page.locator("[data-talk-start]")).toBeVisible();
      await o.page.getByRole("button", { name: T.start }).click();
      await untilChildTurn(o.page);
      expect(o.byDoc.tts.filter((r) => r.doc === 4).length).toBeGreaterThan(0);
      expect((await fakeAudioRecord(o.page)).contexts).toBe(1);
    });
  });
});

test.describe("iPad 범위 안 수업 — 마무리 카드 · 문서 경계", () => {
  test("AC-31f 마무리 단계(끝 줄 close 뒤)에서 기기 음성이 필요한 줄은 쪽 불러오기 없이 곧바로 '들려주지 못함'이고, 다음 누름(다시 듣기) 안에서 기기 음성으로 읽힌다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(() =>
      withHouseholdSetting(SAFETY_TURNS_KEY, 2, async () => {
        const s = discardScript(
          realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
        );
        // 마지막 턴(대화 안전 상한 — 이야기 방식은 그 차례의 말을 모두 닫는 줄로 낸다)부터의 합성은 오류: 닫는 줄의 줄마다 기기 음성이 필요하다
        const armed = { on: false };
        const o = await openTalk(context, s.script, {
          answer: () => (armed.on ? { kind: "error" } : { kind: "audio" }),
        });
        await throughGreeting(o);
        await pushFakeAi([chatSayReply(SAY.talk)]);
        armed.on = true;
        await sayTurn(o);
        await expect(o.page.locator("[data-talk-closed]")).toBeVisible({
          timeout: STREAM_END_MS,
        });
        await o.page.waitForTimeout(NO_RELOAD_MS);
        expect(o.loads.count()).toBe(1);
        expect(voiceParamOf(o.page)).toBeNull();
        expect(await iosVoiceMarkOf(o.page)).toBeNull();
        expect(
          (await speechRecord(o.page)).spoken,
          "누름 전 기기 음성",
        ).toEqual([]);
        await bubble(o.page).click();
        // 빈 글(마무리 단계 누름의 소리 없는 풀기 발화)은 세지 않는다: 닫는 줄의 글(전체 또는 그 문장 하나)이 기기 음성으로 읽혀야 한다
        // (재검토 review-sa-2 N-1 — 읽기 수만 세면 풀기 발화만으로도 통과한다)
        await expect
          .poll(
            async () =>
              (await speechRecord(o.page)).spoken
                .map((text) => text.trim())
                .filter((text) => text !== "")
                .some((text) => SAY.talk.includes(text)),
            { timeout: STREAM_END_MS },
          )
          .toBe(true);
        expect(o.loads.count()).toBe(1);
      }),
    );
  });

  test("AC-31f · AC-31h 바꿈을 기다리는 중(서버 차례 동안 맞장구의 소리 오류) 닫는 줄을 받으면 마무리 단계가 먼저라 쪽을 새로 불러오지 않고 끝인사 화면이 보인다(관리자의 차례 약속)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(() =>
      withHouseholdSetting(SAFETY_TURNS_KEY, 2, () =>
        // 맞장구는 늦춘 마지막 턴에서만 낀다(앞 차례의 첫 소리 시간에 기대지 않음 — 검토 review-sa M-2)
        withHouseholdSetting(
          WAIT_LINE_KEY,
          SLOW_WAIT_LINE_SECONDS,
          async () => {
            const s = discardScript(
              realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
            );
            const shorts = new Set([...shortEns("again"), ...shortEns("mic")]);
            // 수업을 열 때 받는 고정 글 가운데 짧은 말 밖(맞장구)은 오류 — 맞장구를 읽는 때 기기 음성이 필요해져 계기(error)가 선다
            const o = await openTalk(context, s.script, {
              answer: (r) =>
                r.kind === "fixed" && !shorts.has(r.text)
                  ? { kind: "error" }
                  : { kind: "audio" },
            });
            await throughGreeting(o);
            expect(await iosVoiceMarkOf(o.page), "앞 차례의 계기").toBeNull();
            // 마지막 턴(대화 안전 상한)의 요청을 맞장구가 끼는 때 뒤로 늦춘다
            await pushFakeAi([chatSayReply(SAY.talk)]);
            await delayTurn(o.page, SLOW_TURN_MS);
            await sayTurn(o);
            await expect(o.page.locator("[data-talk-closed]")).toBeVisible({
              timeout: STREAM_END_MS,
            });
            expect(
              (await iosVoiceMarkOf(o.page))?.w,
              "서버 차례 동안 선 계기",
            ).toBe("error");
            await expectLoads(o, 1);
            expect(voiceParamOf(o.page)).toBeNull();
            await expect(o.page.locator("[data-talk-closed]")).toBeVisible();
          },
        ),
      ),
    );
  });

  test("AC-31g · AC-31h 바꿈을 기다리는 중 '홈'을 누르면 관리자를 먼저 거두어 세션 쪽으로 되돌아가지 않고 홈에 닿는다(지킴 조각의 새로 불러오기 한 번)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withSwitchScope(() =>
      withHouseholdSetting(WAIT_LINE_KEY, SLOW_WAIT_LINE_SECONDS, async () => {
        const s = discardScript(
          realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
        );
        const shorts = new Set([...shortEns("again"), ...shortEns("mic")]);
        const o = await openTalk(context, s.script, {
          answer: (r) =>
            r.kind === "fixed" && !shorts.has(r.text)
              ? { kind: "error" }
              : { kind: "audio" },
        });
        await throughGreeting(o);
        expect(await iosVoiceMarkOf(o.page), "앞 차례의 계기").toBeNull();
        await pushFakeAi([chatSayReply(SAY.talk)]);
        await delayTurn(o.page, SLOW_TURN_MS);
        await sayTurn(o);
        // 맞장구 때 계기가 서고(서버 차례를 기다리는 중이라 새로 불러오기는 끝 줄 뒤로 미뤄짐) 그 사이 '홈'
        await expect
          .poll(async () => (await iosVoiceMarkOf(o.page))?.w, {
            timeout: STREAM_END_MS,
          })
          .toBe("error");
        await o.page
          .locator("[data-paper-band]")
          .getByRole("button", { name: T.home })
          .click();
        await expect(o.page).toHaveURL(/\/$/, { timeout: STREAM_END_MS });
        await expectLoads(o, 2);
        await expect(o.page).toHaveURL(/\/$/);
        expect(voiceParamOf(o.page)).toBeNull();
      }),
    );
  });

  test("AC-31g 범위 안 회화를 떠나면('홈') 지킴 조각이 쪽을 한 번 새로 불러온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script);
      await throughGreeting(o);
      await o.page
        .locator("[data-paper-band]")
        .getByRole("button", { name: T.home })
        .click();
      await expect(o.page).toHaveURL(/\/$/, { timeout: STREAM_END_MS });
      await expectLoads(o, 2);
    });
  });

  test("AC-31g 범위 설정에서 다른 영역 수업(기기 음성을 부름)을 연 문서로 회화 수업에 들어가면 그 회화 쪽을 한 번 더 새로 불러오고, 새 문서에서 Web Audio 로 읽힌다(spec 설계 6 (2))", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      // 회화 3단계 · 읽기 1단계 집(읽기 1단계 견본 수업은 적재된 시드)
      const { profileId } = await withHouseholdSetting(
        "seed.complete_through_level",
        LEVEL_MAX,
        () =>
          insertHousehold({
            startLevels: { talk: LEVEL, reading: 1 },
            teacherKey: "mina",
          }),
      );
      await skipStartPrep(profileId, LEVEL);
      const talkRow = await insertTalkLesson({
        level: LEVEL,
        lesson: lessonOf("chat"),
      });
      // 하던 회화 수업(수업 목록 맨 위 '하던 수업 이어 하기' — 고르기 누름의 소리 없는 발화 없이 클라이언트 이동으로 연다)
      const talkId = await openTalkSession(profileId, talkRow);
      const [reading] = await e2eDb()
        .select()
        .from(lessons)
        .where(
          and(
            eq(lessons.area, "reading"),
            eq(lessons.level, 1),
            eq(lessons.unit, 1),
            eq(lessons.kind, "assigned"),
            eq(lessons.lessonNo, 1),
          ),
        );
      if (!reading) throw new Error("읽기 수업 행 없음");
      const [readingId] = await insertSessions([
        {
          profileId,
          area: "reading",
          level: 1,
          unit: 1,
          lessonId: reading.id,
          kind: "regular",
          status: "in_progress",
          startedAt: new Date(),
          seedRevision: reading.revision,
          seedCorrection: reading.correction,
        },
      ]);
      if (!readingId) throw new Error("읽기 세션 없음");
      await pushFakeAi([chatSayReply(SAY.opening.join(" "))]);
      const s = discardScript(realsThenDead([saidRun("I'm good.")]));
      const o = await preparePage(context, s.script, {});
      // 읽기 세션(첫 쪽): 첫 누름이 기기 음성으로 잠금을 푼다(그 문서의 '기기 음성을 부름')
      await o.page.goto(`/session/${readingId}`);
      await expect(
        o.page.locator("[data-activity][data-hydrated]"),
      ).toHaveCount(1);
      await o.page.getByRole("button", { name: T.next }).click();
      await expect(o.page.locator("[data-activity]")).toHaveAttribute(
        "data-activity",
        "reading-passage",
      );
      // 홈 → 회화 수업 목록 → 하던 수업 이어 하기(모두 클라이언트 이동 — 쪽 불러오기는 아직 하나)
      await o.page.getByRole("button", { name: T.home }).click();
      await expect(o.page).toHaveURL(/\/$/, { timeout: STREAM_END_MS });
      await o.page
        .locator("a")
        .filter({ has: o.page.locator('[data-home-card="talk"]') })
        .click();
      await o.page.waitForURL((url) => url.pathname === "/talk/lessons");
      await expect(
        o.page.locator("[data-lesson-board][data-hydrated]"),
      ).toHaveCount(1);
      expect(o.loads.count(), "회화에 들어가기 전 쪽 불러오기").toBe(1);
      await o.page
        .getByRole("button")
        .filter({ has: o.page.locator('[data-top-item="resume"]') })
        .click();
      await o.page.waitForURL((url) => url.pathname === `/session/${talkId}`);
      // 기기 음성을 부른 문서가 표지 없는 회화를 처음 그림 → 한 번 새로 불러옴 → 새 문서는 범위 안
      await expectLoads(o, 2);
      expect(new URL(o.page.url()).pathname).toBe(`/session/${talkId}`);
      expect(
        o.byDoc.tts.filter((r) => r.doc === 1),
        "기기 음성을 부른 문서의 합성 요청",
      ).toEqual([]);
      await pressStart(o.page);
      for (const line of SAY.opening)
        await expect(bubble(o.page)).toContainText(line, {
          timeout: STREAM_END_MS,
        });
      await untilChildTurn(o.page);
      expect(o.byDoc.tts.filter((r) => r.doc === 2).length).toBeGreaterThan(0);
      const audio = await fakeAudioRecord(o.page);
      expect(audio.contexts).toBe(1);
      expect(audio.sounded).toBeGreaterThan(0);
      expect(
        (await speechRecord(o.page)).spoken,
        "새 문서의 기기 음성",
      ).toEqual([]);
    });
  });

  test("AC-31g 마무리 카드 '다음 이야기'로 다른 회화 세션에 가면 옛 문서에서 합성 요청이 나가지 않고(떠나는 문서는 AI 음성 사슬 · 미리 받기를 만들지 않음) 쪽을 한 번 새로 불러온 새 문서가 범위 안으로 연다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script, { nextLesson: true });
      await throughGreeting(o);
      // '그만하기' → 확인 쪽지(대화에서 말한 차례가 없음) → 끝인사(이야기 방식은 정리 따라 말하기가 없다) → 마무리 첫 장 → 셋째 장
      await o.page.locator("[data-paper-band] [data-talk-stop]").click();
      await o.page.getByRole("button", { name: T.stopYes }).click();
      await expect(o.page.locator('[data-closing-card="1"]')).toBeVisible({
        timeout: STREAM_END_MS,
      });
      await o.page.getByRole("button", { name: T.next, exact: true }).click();
      const third = o.page.locator('[data-closing-card="3"]');
      await expect(third).toBeVisible();
      const oldDoc = o.loads.count();
      const before = o.byDoc.tts.filter((r) => r.doc === oldDoc).length;
      // '다음 이야기'는 수업 목록과 같은 시작 재판정을 지난다. e2e DB 의 시드 범위 끝은 1 이라(talk.ts talkHousehold) 3단계 수업은 그대로면
      // '시드 범위 밖'으로 거부돼 수업 목록으로 돌아간다(CI 49433035246 — 서버 응답 beyond_seed). 누름부터 새 세션 주소까지 범위 끝을 마지막
      // 단계로 둔다. 지금 주소도 세션 주소라 꼴만 보면 곧바로 맞으므로 다른 세션 주소가 될 때까지 기다린다(CI 49221312800)
      await withHouseholdSetting(
        "seed.complete_through_level",
        LEVEL_MAX,
        async () => {
          await third.getByRole("button", { name: T.nextStory }).click();
          await o.page.waitForURL(
            (url) =>
              /^\/session\/[0-9a-f-]+$/.test(url.pathname) &&
              url.pathname !== `/session/${o.sessionId}`,
            { timeout: STREAM_END_MS },
          );
        },
      );
      await expectLoads(o, oldDoc + 1);
      expect(
        o.byDoc.tts.filter((r) => r.doc === oldDoc).length,
        "옛 문서의 합성 요청",
      ).toBe(before);
      await expect(o.page.locator("[data-talk-start]")).toBeVisible();
      expect(
        o.byDoc.tts.filter((r) => r.doc === oldDoc + 1).length,
      ).toBeGreaterThan(0);
    });
  });
});

/** 그 세션의 목소리 기록(넣은 차례대로 [한 일, 까닭]). 같은 길로 오는 못 들은 듣기(did unheard, 13절 C378)는 뺀다. */
async function voiceNotesOf(sessionId: string): Promise<string[]> {
  const rows = await e2eDb()
    .select({ value: parentAlerts.value, seen: parentAlerts.acknowledgedAt })
    .from(parentAlerts)
    .where(eq(parentAlerts.kind, VOICE_NOTE_KIND))
    .orderBy(asc(parentAlerts.createdAt));
  for (const row of rows) expect(row.seen, "확인 시각").not.toBeNull();
  return rows
    .map((row) => row.value as VoiceNote | UnheardNote)
    .filter((note) => note.did !== "unheard")
    .filter((note) => note.s === sessionId)
    .map((note) => [note.did, note.why].filter(Boolean).join(" "));
}

/**
 * 쪽을 새로 불러온 수업의 기록. 새로 불러오기 직전에 보낸 줄(reload)은 쪽이 바뀌며 끊길 수 있어 있든 없든 받고, 그 까닭은 새 쪽이 연 줄로 본다.
 * 보내는 차례(reload 를 먼저 알린 뒤 새로 불러옴)는 단위 시험(tts-ios-voice-port)이 지킨다.
 */
async function keptNotesOf(sessionId: string): Promise<string[]> {
  const notes = await voiceNotesOf(sessionId);
  return notes.filter((note) => !note.startsWith("reload "));
}

/** 새로 불러온 쪽 · 다시 연 쪽에서 '시작!'을 누르고 아이 차례까지. */
async function restart(page: Page) {
  await expect(page.locator("[data-talk-start]")).toBeVisible({
    timeout: STREAM_END_MS,
  });
  await page.getByRole("button", { name: T.start }).click();
  await untilChildTurn(page);
}

/** 그 글의 n 번째 요청까지 오류로 답하고 그 뒤에는 lateMs 늦게 소리로 답한다. */
function failTimes(text: string, n: number, lateMs = 0) {
  let asked = 0;
  return (r: TtsRequestSeen): TtsAnswer => {
    if (r.text !== text) return { kind: "audio" };
    asked += 1;
    return asked <= n
      ? { kind: "error" }
      : { kind: "audio", ...(lateMs > 0 ? { delayMs: lateMs } : {}) };
  };
}

/** 셋째 요청의 늦춤(ms, 시험 값 — tts.fetch_timeout_ms 안이고, 그동안 선생님 창의 모습을 볼 틈). */
const THIRD_ANSWER_MS = 1500;
/** 문장 하나의 요청 상한(처음 하나와 tts.keep_retry_waits_ms 의 수만큼 다시). */
const KEEP_TRIES =
  1 + (testSettingValues()["tts.keep_retry_waits_ms"] as number[]).length;

test.describe("iPad 범위 안 수업 — 끝까지 AI 음성(tts.keep_ai 켬, 13절 C363)", () => {
  test("AC-31k 첫 물음의 소리가 두 번 실패하고 셋째에 오면 그 문장이 Web Audio 로 읽히고, 기다리는 동안 선생님은 생각하는 모습이다. 기기 음성 0 · 쪽 불러오기 하나", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(() =>
      withHouseholdSetting(WAIT_LINE_KEY, SLOW_WAIT_LINE_SECONDS, async () => {
        const s = discardScript(
          realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
        );
        const o = await openTalk(context, s.script, {
          answer: failTimes(SAY.question, KEEP_TRIES - 1, THIRD_ANSWER_MS),
        });
        await untilChildTurn(o.page);
        const sounded = (await fakeAudioRecord(o.page)).sounded;
        await sayTurn(o);
        await expect(bubble(o.page)).toContainText(SAY.question, {
          timeout: STREAM_END_MS,
        });
        const asked = () =>
          o.seen.filter((r) => r.text === SAY.question).length;
        await expect
          .poll(asked, { timeout: STREAM_END_MS, intervals: [START_POLL_MS] })
          .toBe(KEEP_TRIES);
        await expect(
          o.page.locator('[data-teacher-state="thinking"]').first(),
        ).toBeAttached();
        await untilChildTurn(o.page);
        expect(asked()).toBe(KEEP_TRIES);
        expect((await fakeAudioRecord(o.page)).sounded).toBeGreaterThan(
          sounded,
        );
        expect(await deviceSpoken(o.page)).toEqual([]);
        await expectLoads(o, 1);
        expect(await voiceNotesOf(o.sessionId)).toEqual(["open_ai"]);
      }),
    );
  });

  test("AC-31k 한 문장의 소리를 끝내 받지 못하면 그 문장만 글로 보이고 다음 문장은 Web Audio 로 읽힌다. 기기 음성 0 · 쪽 불러오기 하나", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(() =>
      withHouseholdSetting(WAIT_LINE_KEY, SLOW_WAIT_LINE_SECONDS, async () => {
        const s = discardScript(
          realsThenDead([saidRun("I'm good."), saidRun("I like jimin")]),
        );
        const o = await openTalk(context, s.script, {
          answer: friendLineFails,
        });
        await throughGreeting(o);
        await pushFakeAi([chatSayReply(FRIEND_REPLY)]);
        const sounded = (await fakeAudioRecord(o.page)).sounded;
        await sayTurn(o);
        await expect(bubble(o.page)).toContainText(FRIEND_LINE, {
          timeout: STREAM_END_MS,
        });
        await expect(bubble(o.page)).toContainText(FRIEND_AFTER, {
          timeout: STREAM_END_MS,
        });
        await untilChildTurn(o.page);
        // 읽을 차례가 온 뒤 KEEP_TRIES 번까지이고, 차례 전에 미리 받으려던 요청이 하나 더 있을 수 있다(AC-31l)
        const asked = o.seen.filter((r) => r.text === FRIEND_LINE).length;
        expect(asked).toBeGreaterThanOrEqual(KEEP_TRIES);
        expect(asked).toBeLessThanOrEqual(KEEP_TRIES + 1);
        expect((await fakeAudioRecord(o.page)).sounded).toBe(sounded + 1);
        expect(await deviceSpoken(o.page)).toEqual([]);
        await expectLoads(o, 1);
        expect(voiceParamOf(o.page)).toBeNull();
        expect(await voiceNotesOf(o.sessionId)).toEqual([
          "open_ai",
          "silent error",
        ]);
      }),
    );
  });

  test("AC-31m 멈춘 소리 출력이 말하기 누름에서 깨지 않으면 '한 번 더 눌러 주세요'가 보이고, 다음 누름에서 소리 출력을 새로 만들어 듣기가 열린다. 쪽을 새로 불러오지 않는다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script);
      await throughGreeting(o);
      await pushFakeAi([chatSayReply(SAY.talk)]);
      await setFakeAudio(o.page, { resume: "never" });
      await interruptAudio(o.page);
      const contexts = (await fakeAudioRecord(o.page)).contexts;
      const turns = o.sent.turns.length;
      await speakButton(o.page).click();
      await expect(o.page.locator("[data-child-turn]")).toContainText(
        T.micDeaf,
        { timeout: STREAM_END_MS },
      );
      expect(o.sent.turns.length).toBe(turns);
      await sayTurn(o);
      await expect(bubble(o.page)).toContainText("Nice!", {
        timeout: STREAM_END_MS,
      });
      await untilChildTurn(o.page);
      expect((await fakeAudioRecord(o.page)).contexts).toBe(contexts + 1);
      expect(await deviceSpoken(o.page)).toEqual([]);
      await expectLoads(o, 1);
      expect(await voiceNotesOf(o.sessionId)).toEqual(["open_ai", "press ctx"]);
    });
  });

  test("AC-31n · AC-31o 못 들은 듣기 셋이면 쪽을 한 번 새로 불러오되 새 쪽도 AI 음성이고(주소 voice=mic, 기기 저장소 표지 없음), 그 쪽에서 또 셋이면 '이 탭을 닫고 새로 열기' 안내로 끝난다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const silent = [webkitSilentRun(), webkitSilentRun(), webkitSilentRun()];
      const s = discardScript([
        real(saidRun("I'm good.")),
        dead(),
        ...realsThenDead(silent),
      ]);
      // 새 쪽은 첫 마이크 안내를 지난 기기라 '시작!'에서 버림을 먼저 연다(13절 C267)
      const switched = discardScript([dead(), ...realsThenDead(silent)]);
      const o = await openTalk(context, s.script, {
        switched: switched.script,
      });
      await throughGreeting(o);
      const ai = await chatCalls();
      /** 첫째는 말소리 없음, 둘째 누름은 회복(누름 없이 셋째)까지 간다. */
      const twoPresses = async () => {
        const button = speakButton(o.page);
        const before = await startsOf(o.page);
        await button.click();
        await expect
          .poll(() => startsOf(o.page), { timeout: STREAM_END_MS })
          .toBeGreaterThanOrEqual(before + 2);
        await expect(button).not.toHaveAttribute("data-listening", "", {
          timeout: STREAM_END_MS,
        });
        await button.click();
        await expect(discardLine(o.page)).toHaveText(T.micRecover, {
          timeout: STREAM_END_MS,
        });
      };
      await twoPresses();
      await expectLoads(o, 2);
      expect(voiceParamOf(o.page)).toBe("mic");
      expect(await iosVoiceMarkOf(o.page)).toBeNull();
      await restart(o.page);
      expect(o.byDoc.tts.filter((r) => r.doc === 2).length).toBeGreaterThan(0);
      expect((await fakeAudioRecord(o.page)).sounded).toBeGreaterThan(0);
      await twoPresses();
      const guide = o.page.locator("[data-mic-reopen]");
      await expect(guide).toBeVisible({ timeout: STREAM_END_MS });
      await expect(guide).toContainText(MIC_REOPEN_TEXT.title);
      await expectLoads(o, 2);
      expect(await deviceSpoken(o.page)).toEqual([]);
      const [old] = await docRecords(o.page);
      expect(old?.spoken ?? ["(기록 없음)"]).toEqual([]);
      expect(await chatCalls()).toBe(ai);
      expect(await keptNotesOf(o.sessionId)).toEqual([
        "open_ai",
        "open_ai mic",
        "guide mic",
      ]);
    });
  });

  test("AC-31n 전에 기기 음성으로 바뀌었던 기기(기기 저장소에 옛 표지)도 AI 음성으로 열리고 표지가 지워진다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const s = discardScript(realsThenDead([saidRun("I'm good.")]));
      const o = await openTalk(context, s.script, {
        init: (page, sessionId) =>
          page.addInitScript(([key, mark]) => localStorage.setItem(key, mark), [
            IOS_VOICE_STORE_KEY,
            JSON.stringify({
              s: sessionId,
              w: "length",
              at: "2026-12-28T09:00:00.000Z",
            }),
          ] as const),
      });
      await throughGreeting(o);
      expect(o.seen.map((r) => r.text)).toContain(SAY.question);
      expect((await fakeAudioRecord(o.page)).sounded).toBeGreaterThan(0);
      expect(await deviceSpoken(o.page)).toEqual([]);
      expect(await iosVoiceMarkOf(o.page)).toBeNull();
    });
  });

  test("AC-31l 합성이 쉬는 중이면 한 번 새로 불러와 기기 음성으로 잇고 주소에 표지를 남기지 않으며, 쉬는 상태가 풀린 뒤 새로 고치면 AI 음성이다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const rest = { on: true };
      const o = await openTalk(context, s.script, {
        answer: (r) =>
          rest.on && r.text === SAY.question
            ? { kind: "resting" }
            : { kind: "audio" },
      });
      await untilChildTurn(o.page);
      await sayTurn(o);
      await expectLoads(o, 2);
      expect(voiceParamOf(o.page)).toBeNull();
      expect(await iosVoiceMarkOf(o.page)).toBeNull();
      await restart(o.page);
      expect((await deviceSpoken(o.page)).join(" ")).toContain(SAY.question);
      expect(o.byDoc.tts.filter((r) => r.doc === 2)).toEqual([]);
      await expectLoads(o, 2);
      rest.on = false;
      await o.page.reload();
      await restart(o.page);
      expect((await fakeAudioRecord(o.page)).sounded).toBeGreaterThan(0);
      expect(await deviceSpoken(o.page)).toEqual([]);
      expect(await keptNotesOf(o.sessionId)).toEqual([
        "open_ai",
        "open_device resting",
        "open_ai",
      ]);
    });
  });

  test("AC-31q 아이가 말하지 않고 나간 수업에도 어떤 음성으로 열었는지가 남는다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const o = await openTalk(context, discardScript([dead()]).script);
      await untilChildTurn(o.page);
      await o.page
        .locator("[data-paper-band]")
        .getByRole("button", { name: T.home })
        .click();
      await expect(o.page).toHaveURL(/\/$/, { timeout: STREAM_END_MS });
      expect(await childRowsOf(o.sessionId)).toEqual([]);
      expect(await voiceNotesOf(o.sessionId)).toEqual(["open_ai"]);
    });
  });

  test("AC-31k · AC-31q 수업 가운데 화면을 세 번 다시 열어도 열 때마다 AI 음성이다: '시작!' 전에는 아무것도 읽지 않고, 누른 뒤 첫 문장이 Web Audio 로 나며 기기 음성은 0 이다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withScope(async () => {
      const s = discardScript(realsThenDead([saidRun("I'm good.")]));
      const o = await openTalk(context, s.script);
      await throughGreeting(o);
      const REOPENS = 3;
      for (let i = 1; i <= REOPENS; i += 1) {
        await o.page.goto(`/session/${o.sessionId}`);
        await expect(o.page.locator("[data-talk-start]")).toBeVisible({
          timeout: STREAM_END_MS,
        });
        expect((await fakeAudioRecord(o.page)).starts).toEqual([]);
        expect(await deviceSpoken(o.page)).toEqual([]);
        await restart(o.page);
        expect((await fakeAudioRecord(o.page)).sounded).toBeGreaterThan(0);
        expect(await deviceSpoken(o.page)).toEqual([]);
        await expect
          .poll(() => voiceNotesOf(o.sessionId))
          .toEqual(Array.from({ length: i + 1 }, () => "open_ai"));
      }
      await expectLoads(o, 1 + REOPENS);
    });
  });
});

test.describe("iPad 범위 안 수업 — Claude 호출 같음", () => {
  test("AC-N40 같은 고정 표본 한 수업(인사 → 대화 한 턴)에서 회화 턴 요청의 수와 본문(듣기 요약 밖)이 범위 안 · 끔에서 같다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const run = async (on: boolean) => {
      await resetHousehold();
      await resetFakeAi();
      const lesson = async () => {
        const s = discardScript(
          realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
        );
        const o = await openTalk(context, s.script);
        await throughGreeting(o);
        await pushFakeAi([chatSayReply(SAY.talk)]);
        await sayTurn(o);
        await expect(bubble(o.page)).toContainText("Nice!", {
          timeout: STREAM_END_MS,
        });
        await untilChildTurn(o.page);
        const out = {
          turns: o.sent.turns.map(turnBodyCore),
          seen: o.seen.length,
          loads: o.loads.count(),
        };
        // 첫 마이크 안내는 브라우저 맥락마다 한 번 — 다음 실행도 같은 차례로 돌게 쪽 저장소를 비운다(talk-tts.spec AC-N34 와 같은 꼴)
        await o.page.evaluate(() => localStorage.clear());
        await o.page.close();
        return out;
      };
      return withChat(() => (on ? withMode("all", lesson) : lesson()));
    };
    const off = await run(false);
    const on = await run(true);
    expect(off.seen).toBe(0);
    expect(on.seen).toBeGreaterThan(0);
    expect(on.loads).toBe(1);
    expect(on.turns).toHaveLength(off.turns.length);
    expect(on.turns).toEqual(off.turns);
  });
});
