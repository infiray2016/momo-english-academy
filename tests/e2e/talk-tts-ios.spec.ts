// iPad 회화 선생님 목소리를 Google 음성으로(iPad AI 음성 켜기 plan 묶음 사 · 증명 표의 e2e 줄 — 15절 AC-31a · AC-31b · AC-31c · AC-31d ·
// AC-31f · AC-31g · AC-31h · AC-31i · AC-N40 · AC-N41, 13절 C260 · C262 · C263). e2e 기기는 iPad 꼴(playwright.config tablet-10-9-webkit)이고
// 이 파일은 test.use({ discardMode: "ios" })로 돈다 — tts.mode all 을 시험 동안만 두면 범위 설정(all · iOS WebKit · 버리는 듣기 켬)이다.
// 가짜는 지금 e2e 의 것 그대로다: 가짜 합성 끝점(page.route) · 가짜 소리 출력(installFakeAudio 초기 스크립트) · 가짜 인식(진짜 · 버림 차례를 적은
// 대본, discard.ts) · 가짜 Anthropic SSE. 새로 불러온 쪽은 window 기록이 비므로 떠난 문서의 기록을 세션 저장소에 남겨 읽는다(tts.ts
// installDocRecords). 견본은 3단계 인사 → 대화(짧은 준비 없음 — talk-discard.spec 의 openTalk 와 같은 꼴). 숫자는 시험용 설정에서 읽는다.
// 녹음하지 않는다. 이 Mac 에서 돌리지 않는다(CI 몫 — 묶음 사 보고에 기대값이 서는 코드 경로를 적음).
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import type { TalkLesson } from "../../src/core/seed/schema/lesson";
import { TalkShortLinesFileSchema } from "../../src/core/seed/schema/reference";
import type { TalkCard } from "../../src/core/seed/schema/talk";
import { bandOf } from "../../src/core/seed/structure";
import { DISCARD_MODE_KEY } from "../../src/core/speech/discard-settings";
import type { RecognitionRun } from "../../src/core/speech/script";
import { IOS_SWITCH_WHYS } from "../../src/core/tts/ios-voice";
import type { FakeAudioConfig } from "../../src/lib/tts/fake-audio";
import { TEST_SETTINGS } from "../fixtures/settings";
import { closeE2eDb, resetHousehold, withHouseholdSetting } from "./db";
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
  type Sent,
  startsOf,
  turnBodyCore,
} from "./discard";
import { pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, speechPage, test } from "./fixtures";
import {
  greetingTalkLesson,
  insertTalkLesson,
  openTalkSession,
  saidRun,
  skipStartPrep,
  speechRecord,
  talkHousehold,
  talkLessonReply,
  talkScript,
  talkTurnRequests,
  webkitSilentRun,
  withoutSceneOpener,
} from "./talk";
import {
  DESKTOP_USER_AGENT,
  type DocRequest,
  docRecords,
  fakeAudioRecord,
  installDocRecords,
  installSwitchedSpeech,
  installTts,
  iosVoiceMarkOf,
  requestsByDoc,
  synthCancels,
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
  stopYes: "그만할래요",
  next: "다음",
  nextStory: "다음 이야기",
  preparing: "준비 중이에요",
  listening: "듣고 있어요",
  micRecover: "잠깐만요, 마이크를 다시 켤게요",
} as const;
const LONG = 240_000;
const STREAM_END_MS = 30_000;
const LEVEL = 3;
/** 새로 불러오기가 더 일어나지 않음을 볼 때 기다리는 시간(ms, 시험 값 — 지킴 조각 · 바꿈 관리자의 새로 불러오기는 효과 한 번 안). */
const NO_RELOAD_MS = 3000;
/** 인사 끝 반응(가짜 AI — 짧은 준비 없는 견본은 그 뒤 대화 첫 질문, talk-discard.spec 과 같은 글). */
const GREETING_REPLY = "Great! Let's talk.";
/** 아이가 말한 친구 이름이 첫머리가 아닌 자리에 대문자로 온 선생님 문장(이름 확인 계기 — 질문은 3단계 시험 나무 안, talk-discard REPLIES 꼴). */
const NAME_LINE = "Wow, Jimin!";
const NAME_REPLY = `${NAME_LINE} Who do you like?`;
/** 첫 듣기 기다림의 진짜 audiostart(ms — spec AC-4 의 표본 값 2,054ms). */
const LATE_AUDIOSTART_MS = 2054;
/** audiostart 전 '준비 중이에요'를 확인하는 때(ms, 진짜 start 뒤 — 시험 값). */
const BEFORE_AUDIO_MS = 1000;
/** 합성 시간 넘김 계기: tts.fetch_timeout_ms 를 시험 동안 줄이고 그보다 늦게 답한다(ms, 시험 값). */
const SHORT_FETCH_TIMEOUT_MS = 1500;
const LATE_ANSWER_MS = 6000;
const FETCH_TIMEOUT_KEY = "tts.fetch_timeout_ms";
const SAFETY_TURNS_KEY = "talk.safety_max_turns";
/** 맞장구가 끼는 때(talk.wait_line_seconds — 시험용 설정)보다 넉넉히 서버 차례를 늦춘다(ms, 시험 값). */
const WAIT_LINE_MS = TEST_SETTINGS["talk.wait_line_seconds"].value * 1000;
const SLOW_TURN_MS = WAIT_LINE_MS + 4000;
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

type Opened = {
  page: Page;
  profileId: string;
  sessionId: string;
  card: TalkCard;
  sent: Sent;
  seen: TtsRequestSeen[];
  loads: ReturnType<typeof trackLoads>;
  byDoc: { tts: DocRequest[]; turns: DocRequest[] };
  /** '시작!' 누르기 전의 소리 출력 수와 누른 때(쪽 시계 ms). */
  beforeStart: { contexts: number; pressAt: number };
};

/**
 * 견본을 넣고 회화 쪽을 연다(처음 마이크 안내 '알겠어요'까지). tts.mode 는 부르는 쪽이 그 동안 둔다. switched 는 새로 불러온 쪽(주소에
 * voice=)의 대본, answer · audio 는 가짜 합성 끝점 · 가짜 소리 출력, nextLesson 이면 같은 단원 둘째 수업도 넣는다('다음 이야기').
 */
async function openTalk(
  context: BrowserContext,
  script: DiscardScript["script"],
  {
    switched,
    answer,
    audio,
    nextLesson = false,
  }: {
    switched?: DiscardScript["script"];
    answer?: (request: TtsRequestSeen, index: number) => TtsAnswer;
    audio?: Partial<FakeAudioConfig>;
    nextLesson?: boolean;
  } = {},
): Promise<Opened> {
  const profileId = await talkHousehold(LEVEL);
  await skipStartPrep(profileId, LEVEL);
  const lesson: TalkLesson = withoutSceneOpener(greetingTalkLesson(LEVEL));
  const row = await insertTalkLesson({ level: LEVEL, lesson });
  if (nextLesson)
    await insertTalkLesson({
      level: LEVEL,
      lesson: withoutSceneOpener(greetingTalkLesson(LEVEL, { lessonNo: 2 })),
    });
  const sessionId = await openTalkSession(profileId, row);
  const page = await speechPage(context, script);
  if (switched) await installSwitchedSpeech(page, switched);
  await page.addInitScript(installDocRecords);
  const seen = await installTts(page, {
    ...(answer ? { answer } : {}),
    ...(audio ? { audio } : {}),
  });
  const loads = trackLoads(page);
  const byDoc = requestsByDoc(page, loads);
  const sent = captureSent(page);
  await page.goto(`/session/${sessionId}`);
  await expect(page.locator("[data-talk-start]")).toBeVisible();
  const contexts = (await fakeAudioRecord(page)).contexts;
  const pressAt = await pageNow(page);
  await page.getByRole("button", { name: T.start }).click();
  await expect(page.locator("[data-mic-notice]")).toBeVisible();
  await page.getByRole("button", { name: T.micOk }).click();
  return {
    page,
    profileId,
    sessionId,
    card: lesson.card,
    sent,
    seen,
    loads,
    byDoc,
    beforeStart: { contexts, pressAt },
  };
}

/** tts.mode 를 시험 동안만 둔다. */
const withMode = <R>(mode: "all" | "non_ios", fn: () => Promise<R>) =>
  withHouseholdSetting(TTS_MODE_KEY, mode, fn);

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

/** 인사 한 턴(가짜 AI 반응) → 대화 첫 질문까지. */
async function throughGreeting(o: Opened) {
  await untilChildTurn(o.page);
  await pushFakeAi([talkLessonReply({ tori_en: GREETING_REPLY })]);
  await sayTurn(o);
  await expect(bubble(o.page)).toContainText(firstQuestionOf(o.card), {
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
async function expectLoads(o: Opened, n: number) {
  await expect.poll(() => o.loads.count(), { timeout: STREAM_END_MS }).toBe(n);
  await o.page.waitForTimeout(NO_RELOAD_MS);
  expect(o.loads.count(), "쪽 불러오기 수").toBe(n);
}

/** 지금 쪽 주소의 voice 칸(없으면 null). */
const voiceParamOf = (page: Page) =>
  new URL(page.url()).searchParams.get("voice");

/**
 * 바꿈 뒤 새로 불러온 쪽(spec 설계 7 · AC-31h): 쪽 불러오기가 정확히 둘이고, 주소와 기기 저장소에 그 세션 · 그 까닭의 표지가 서며, 새 쪽은
 * 합성 요청 0 · 소리 출력 만들기 0 이다. '시작!' 뒤 지금 수업 다시 열기가 마지막 선생님 말(lastLine)을 기기 음성으로 읽고, 그동안 회화 턴
 * 요청 · AI 호출이 없다(AC-N40). why 가 없으면 까닭은 IOS_SWITCH_WHYS 가운데 하나다.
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
  const ai = await talkTurnRequests();
  await expect(o.page.locator("[data-talk-start]")).toBeVisible();
  await o.page.getByRole("button", { name: T.start }).click();
  await expect
    .poll(async () => (await speechRecord(o.page)).spoken, {
      timeout: STREAM_END_MS,
    })
    .toContain(lastLine);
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
  expect(await talkTurnRequests()).toBe(ai);
}

test.describe("iPad 범위 안 수업 — 소리 요청 · 소리 출력 · 섞지 않기", () => {
  test("AC-31a · AC-31b · AC-31f 범위 안 iPad 의 선생님 문장 · 짧은 말이 소리 요청을 내고 Web Audio 로 읽히며, 소리 출력은 '시작!' 누름 안에서 하나만 만들어지고 재우기 · 닫기 0, 그 문서의 기기 음성 호출은 0 이다. 숨김 → 보임 뒤 누름 밖 깨우기가 한 번 불린다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script);
      await throughGreeting(o);
      const texts = o.seen.map((r) => r.text);
      expect(texts).toContain(firstQuestionOf(o.card));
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
      // 숨김 → 보임: 누름 밖 깨우기 한 번(깨우는 중으로 셈), 재우기 · 닫기 0
      const resumes = (await fakeAudioRecord(o.page)).resumes;
      await setHidden(o.page, true);
      await setHidden(o.page, false);
      await expect
        .poll(async () => (await fakeAudioRecord(o.page)).resumes)
        .toBe(resumes + 1);
      const after = await fakeAudioRecord(o.page);
      expect(after.contexts).toBe(1);
      expect({ suspends: after.suspends, closes: after.closes }).toEqual({
        suspends: 0,
        closes: 0,
      });
      expect(await synthCancels(o.page)).toBe(0);
    });
  });

  test("AC-31f · AC-31h 섞지 않기: 아이가 말한 친구 이름이 든 선생님 문장은 그 문서에서 기기 음성으로 읽지 않고 바꿈(name)으로 가서, 끝 줄 뒤 쪽을 한 번 새로 불러온다. 계기 뒤 그 문서의 Web Audio 재생 · 기기 음성 호출은 0 이고, 새 쪽은 '시작!' 뒤 그 차례를 기기 음성으로 다시 읽는다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like jimin")]),
      );
      const o = await openTalk(context, s.script);
      await throughGreeting(o);
      await pushFakeAi([talkLessonReply({ tori_en: NAME_REPLY })]);
      await sayTurn(o);
      await expectSwitchedReopen(o, { why: "name", lastLine: NAME_LINE });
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
        o.byDoc.tts.filter((r) => /jimin/i.test(r.text ?? "")),
        "이름이 든 합성 요청",
      ).toEqual([]);
    });
  });

  test("AC-31a '선생님을 골라요'의 인사 듣기도 범위 안 iPad 에서 소리 요청을 내고 Web Audio 로 읽히며 기기 음성은 0 이다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
      const profileId = await talkHousehold(LEVEL, { teacherKey: null });
      await skipStartPrep(profileId, LEVEL);
      const row = await insertTalkLesson({
        level: LEVEL,
        lesson: withoutSceneOpener(greetingTalkLesson(LEVEL)),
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

test.describe("iPad 범위 밖 넷 — 지금 그대로", () => {
  const cases = [
    { name: "tts.mode non_ios", mode: "non_ios" as const, discard: true },
    { name: "tts.mode off(처음 적재 값)", mode: undefined, discard: true },
    { name: "버리는 듣기 끔", mode: "all" as const, discard: false },
  ];
  for (const c of cases)
    test(`AC-31a · AC-N41 · AC-31g ${c.name} iPad 는 소리 요청 0 · 소리 출력 0 · 선생님 문장 기기 음성이고, 표지 · 새로 불러오기가 없으며 회화를 떠나도 쪽 불러오기 수가 지금과 같다`, async ({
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
        expect((await speechRecord(o.page)).spoken).toContain(
          firstQuestionOf(o.card),
        );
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
      if (c.mode === undefined) await withDiscard();
      else await withMode(c.mode, withDiscard);
    });
});

test.describe("iOS 밖 기기 — tts.mode all 이어도 지금 그대로", () => {
  test.use({ userAgent: DESKTOP_USER_AGENT });

  test("AC-N41 · AC-31g 데스크톱 판정은 tts.mode all 에서 지금처럼 AI 음성이고(소리 요청 · Web Audio), 표지 · 새로 불러오기가 없으며 회화를 떠나도 쪽 불러오기 수가 지금과 같다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
      // 데스크톱은 discard_mode ios 에서 버림이 켜지지 않는다(진짜만)
      const o = await openTalk(
        context,
        talkScript([saidRun("I'm good."), saidRun("I like it.")]),
      );
      await throughGreeting(o);
      expect(o.seen.map((r) => r.text)).toContain(firstQuestionOf(o.card));
      expect((await speechRecord(o.page)).spoken).not.toContain(
        firstQuestionOf(o.card),
      );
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
    await withMode("all", async () => {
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
      const ai = await talkTurnRequests();
      // 첫째: 말소리 없음 → 누름 없이 짧은 말(again) 한 줄, 다시 누를 차례
      await speakButton(o.page).click();
      await expect.poll(() => startsOf(o.page)).toBeGreaterThanOrEqual(4);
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
      expect(await talkTurnRequests()).toBe(ai);
      const [old] = await docRecords(o.page);
      expect(old?.spoken ?? ["(기록 없음)"]).toEqual([]);
      expect(old?.cancels).toBe(0);
      // 새 쪽: '시작!' → 대화 첫 질문을 기기 음성으로 → 말하기 → 턴을 보냄
      await expect(o.page.locator("[data-talk-start]")).toBeVisible();
      await o.page.getByRole("button", { name: T.start }).click();
      await untilChildTurn(o.page);
      expect((await speechRecord(o.page)).spoken).toContain(
        firstQuestionOf(o.card),
      );
      await pushFakeAi([
        talkLessonReply({
          tori_en: "Nice! Do you like it?",
          next_move: "follow_up",
        }),
      ]);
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
      const switchedTv = tvOf(rows.at(-1)).filter((tv) => tv !== undefined);
      expect(switchedTv[0]).toEqual({ p: "device", sw: "mic" });
      for (const tv of switchedTv.slice(1)) expect(tv).toEqual({ p: "device" });
    });
  });

  test("AC-31d 범위 안 진짜의 audiostart 가 2,054ms 에 오면 그때까지 단추가 '준비 중이에요'이고 그 뒤 '듣고 있어요'다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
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
      await expect.poll(() => startsOf(o.page)).toBeGreaterThanOrEqual(3);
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

test.describe("iPad 범위 안 수업 — 계기 다섯의 새로 불러오기", () => {
  test("AC-31h 합성 오류 계기: 대화 첫 질문의 소리가 오류면 그 문서는 기기 음성을 부르지 않고 바꿈(error)으로 끝 줄 뒤 한 번 새로 불러오며, 새 쪽은 기기 음성으로 다시 연다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const card = withoutSceneOpener(greetingTalkLesson(LEVEL)).card;
      const question = firstQuestionOf(card);
      const o = await openTalk(context, s.script, {
        answer: (r) =>
          r.text === question ? { kind: "error" } : { kind: "audio" },
      });
      await untilChildTurn(o.page);
      await pushFakeAi([talkLessonReply({ tori_en: GREETING_REPLY })]);
      await sayTurn(o);
      await expectSwitchedReopen(o, { why: "error", lastLine: question });
      const [old] = await docRecords(o.page);
      expect(old?.spoken ?? ["(기록 없음)"]).toEqual([]);
    });
  });

  test("AC-31h 합성 시간 넘김 계기: 대화 첫 질문의 소리가 tts.fetch_timeout_ms 안에 오지 않으면 바꿈(timeout)으로 끝 줄 뒤 한 번 새로 불러온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", () =>
      withHouseholdSetting(
        FETCH_TIMEOUT_KEY,
        SHORT_FETCH_TIMEOUT_MS,
        async () => {
          const s = discardScript(
            realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
          );
          const card = withoutSceneOpener(greetingTalkLesson(LEVEL)).card;
          const question = firstQuestionOf(card);
          const o = await openTalk(context, s.script, {
            answer: (r) =>
              r.text === question
                ? { kind: "audio", delayMs: LATE_ANSWER_MS }
                : { kind: "audio" },
          });
          await untilChildTurn(o.page);
          await pushFakeAi([talkLessonReply({ tori_en: GREETING_REPLY })]);
          await sayTurn(o);
          await expectSwitchedReopen(o, { why: "timeout", lastLine: question });
        },
      ),
    );
  });

  test("AC-31h 기계가 부른 줄 계기: 받아 두지 못한 짧은 말(층이 스스로 부름)은 걸린 것 없는 줄이라 바꿈(plain)으로 한 번 새로 불러온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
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
      await expectSwitchedReopen(o, {
        why: "plain",
        lastLine: firstQuestionOf(o.card),
      });
    });
  });

  test("AC-31b · AC-31h 소리 출력 계기: 누름으로도 깨지 않는 소리 출력(가짜 resume never)이면 그 문서는 Web Audio · 기기 음성을 내지 않고 바꿈(잠김 · ctx)으로 한 번 새로 불러온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
      );
      const o = await openTalk(context, s.script, {
        audio: { initial: "suspended", resume: "never" },
      });
      // 수업 첫 말(인사)이 깨지 않은 소리 출력에 닿아 바꾼다 — 까닭은 감싸개의 잠김(locked) 또는 세션 열기 확인(ctx)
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
    await withMode("all", async () => {
      const s = discardScript(
        realsThenDead([saidRun("I'm good."), saidRun("I like jimin")]),
      );
      const o = await openTalk(context, s.script, { nextLesson: true });
      await throughGreeting(o);
      await pushFakeAi([talkLessonReply({ tori_en: NAME_REPLY })]);
      await sayTurn(o);
      await expectLoads(o, 2);
      // 주소 표지 없이 같은 세션을 다시 연다: 기기 저장소 표지로 바뀐 수업(소리 요청 0)
      await o.page.goto(`/session/${o.sessionId}`);
      await expect(o.page.locator("[data-talk-start]")).toBeVisible();
      await o.page.getByRole("button", { name: T.start }).click();
      await untilChildTurn(o.page);
      expect(o.byDoc.tts.filter((r) => r.doc === 3)).toEqual([]);
      expect((await fakeAudioRecord(o.page)).contexts).toBe(0);
      // 다음 세션(둘째 수업)은 표지가 없어 범위 안(소리 요청 · Web Audio)
      const next = await insertTalkLesson({
        level: LEVEL,
        lesson: withoutSceneOpener(greetingTalkLesson(LEVEL, { lessonNo: 3 })),
      });
      const nextId = await openTalkSession(o.profileId, next);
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
    await withMode("all", () =>
      withHouseholdSetting(SAFETY_TURNS_KEY, 2, async () => {
        const s = discardScript(
          realsThenDead([saidRun("I'm good."), saidRun("I like it.")]),
        );
        const card = withoutSceneOpener(greetingTalkLesson(LEVEL)).card;
        const farewell = card.safetyFarewell.en;
        const o = await openTalk(context, s.script, {
          answer: (r) =>
            r.text === farewell ? { kind: "error" } : { kind: "audio" },
        });
        await throughGreeting(o);
        await sayTurn(o);
        await expect(bubble(o.page)).toContainText(farewell, {
          timeout: STREAM_END_MS,
        });
        await expect(o.page.locator("[data-talk-closed]")).toBeVisible();
        await o.page.waitForTimeout(NO_RELOAD_MS);
        expect(o.loads.count()).toBe(1);
        expect(voiceParamOf(o.page)).toBeNull();
        expect(await iosVoiceMarkOf(o.page)).toBeNull();
        expect((await speechRecord(o.page)).spoken).not.toContain(farewell);
        await bubble(o.page).click();
        await expect
          .poll(async () => (await speechRecord(o.page)).spoken, {
            timeout: STREAM_END_MS,
          })
          .toContain(farewell);
        expect(o.loads.count()).toBe(1);
      }),
    );
  });

  test("AC-31f · AC-31h 바꿈을 기다리는 중(서버 차례 동안 맞장구의 소리 오류) 닫는 줄을 받으면 마무리 단계가 먼저라 쪽을 새로 불러오지 않고 끝인사 화면이 보인다(관리자의 차례 약속)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", () =>
      withHouseholdSetting(SAFETY_TURNS_KEY, 2, async () => {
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
        const card = o.card;
        // 마지막 턴(대화 안전 상한)의 응답을 맞장구가 끼는 때 뒤로 늦춘다
        let turns = 0;
        await o.page.route(TURN_URL, async (route) => {
          turns += 1;
          if (turns === 1)
            await new Promise((resolve) => setTimeout(resolve, SLOW_TURN_MS));
          await route.continue();
        });
        await sayTurn(o);
        await expect(bubble(o.page)).toContainText(card.safetyFarewell.en, {
          timeout: STREAM_END_MS,
        });
        await expect(o.page.locator("[data-talk-closed]")).toBeVisible();
        expect(
          (await iosVoiceMarkOf(o.page))?.w,
          "서버 차례 동안 선 계기",
        ).toBe("error");
        await expectLoads(o, 1);
        expect(voiceParamOf(o.page)).toBeNull();
        await expect(o.page.locator("[data-talk-closed]")).toBeVisible();
      }),
    );
  });

  test("AC-31g · AC-31h 바꿈을 기다리는 중 '홈'을 누르면 관리자를 먼저 거두어 세션 쪽으로 되돌아가지 않고 홈에 닿는다(지킴 조각의 새로 불러오기 한 번)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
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
      await pushFakeAi([
        talkLessonReply(
          { tori_en: "Wow! Who do you like?", next_move: "follow_up" },
          { firstDelayMs: SLOW_TURN_MS },
        ),
      ]);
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
    });
  });

  test("AC-31g 범위 안 회화를 떠나면('홈') 지킴 조각이 쪽을 한 번 새로 불러온다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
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

  test("AC-31g 마무리 카드 '다음 이야기'로 다른 회화 세션에 가면 옛 문서에서 합성 요청이 나가지 않고(떠나는 문서는 AI 음성 사슬 · 미리 받기를 만들지 않음) 쪽을 한 번 새로 불러온 새 문서가 범위 안으로 연다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    await withMode("all", async () => {
      const card = withoutSceneOpener(greetingTalkLesson(LEVEL)).card;
      const closingLine = card.closingLines[0]?.en ?? "";
      const s = discardScript([
        real(saidRun("I'm good.")),
        dead(),
        real(saidRun(closingLine)),
        dead(),
        dead(),
        dead(),
      ]);
      const o = await openTalk(context, s.script, { nextLesson: true });
      await throughGreeting(o);
      // '그만하기' → 정리(되짚을 말 따라 말하기) → 마무리 첫 장 → 셋째 장(required-recovery N-7 과 같은 길)
      await o.page.locator("[data-paper-band] [data-talk-stop]").click();
      await o.page.getByRole("button", { name: T.stopYes }).click();
      await expect(o.page.locator("[data-talk-wrap]").first()).toBeVisible({
        timeout: STREAM_END_MS,
      });
      await o.page
        .locator("[data-talk-wrap] [data-speak]:not([data-speak-waiting])")
        .first()
        .click({ timeout: STREAM_END_MS });
      await expect(o.page.locator('[data-closing-card="1"]')).toBeVisible({
        timeout: STREAM_END_MS,
      });
      await o.page.getByRole("button", { name: T.next, exact: true }).click();
      const third = o.page.locator('[data-closing-card="3"]');
      await expect(third).toBeVisible();
      const oldDoc = o.loads.count();
      const before = o.byDoc.tts.filter((r) => r.doc === oldDoc).length;
      await third.getByRole("button", { name: T.nextStory }).click();
      await expect(o.page).toHaveURL(/\/session\/[0-9a-f-]+$/, {
        timeout: STREAM_END_MS,
      });
      expect(new URL(o.page.url()).pathname).not.toBe(
        `/session/${o.sessionId}`,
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
        await pushFakeAi([
          talkLessonReply({
            tori_en: "Wow! Who do you like?",
            next_move: "follow_up",
          }),
        ]);
        await sayTurn(o);
        await expect(bubble(o.page)).toContainText("Wow!", {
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
      return on ? withMode("all", lesson) : lesson();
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
