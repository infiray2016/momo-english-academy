// 회화 수업의 AI 음성(읽어 주기 AI 음성 켜는 판 1 — plan 정한 것 9 · 증명 AC-28a · AC-28e · AC-28h (가) · AC-28k · AC-28m · AC-28n · AC-28s,
// 묶음 마). 가짜 합성 끝점(page.route)과 가짜 소리 출력(installFakeAudio 초기 스크립트)으로 돈다 — 실제 Google · 서버 합성 끝점은 부르지 않는다.
// 수업은 talk-chat.spec 과 같은 3단계 단원 1 견본을 이야기 방식(프리뷰 기본, C253)으로 연다. 켜는 시험은 tts.mode non_ios 를 시험 동안만 두고
// 사용자 에이전트를 데스크톱으로 바꾼다(e2e 기본 기기는 iPad 꼴 — 그대로면 iOS 판정이라 켜지지 않는다, 그것이 AC-28h (가) 시험이다).
// 이 Mac 은 e2e DB 가 뜨지 않아 CI 에서 돈다(로컬에서 돌려 보지 않은 시험 — 묶음 마 보고에 기대값이 서는 코드 경로를 적음).
import type { Page } from "@playwright/test";
import type { LessonVoice } from "../../src/core/tts/choice";
import { ttsRateOf } from "../../src/core/tts/rate";
import { type FakeRule, messageBody } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";
import { closeE2eDb, resetHousehold, withHouseholdSetting } from "./db";
import { pushFakeAi, resetFakeAi } from "./fake-ai";
import { expect, speechPage, test } from "./fixtures";
import {
  insertTalkLesson,
  openTalkSession,
  saidRun,
  skipStartPrep,
  speechRecord,
  TALK_MODEL_LOW,
  talkHousehold,
  talkLessonCard,
  talkScript,
} from "./talk";
import {
  cacheStorageNames,
  DESKTOP_USER_AGENT,
  deviceSpoken,
  failNextStarts,
  fakeAudioRecord,
  installTts,
  setFakeAudio,
  TTS_MODE_KEY,
  type TtsAnswer,
  type TtsRequestSeen,
} from "./tts";

const T = { start: "시작!", micOk: "알겠어요" } as const;
const LONG = 240_000;
const STREAM_END_MS = 30_000;
const LEVEL = 3;
const LEAD_MODE_KEY = "talk.lead_mode";
/** 화면의 턴 요청 길(talk-stream TALK_TURN_PATH). */
const TURN_PATH = "/api/talk/turn";
/** 이야기 방식 대화 호출을 가르는 글(talk-chat.spec CHAT_MARK 와 같은 글). */
const CHAT_MARK = "Output JSON only, with the fields in this order.";
/**
 * 점 셋 시험: 첫 문장 소리의 늦춤(ms, 시험 값)은 ui.wait_hint_seconds 둘째 값(시험 설정 5초)을 넘긴다 — 글이 온 뒤에는 그 시간이 지나도
 * '생각하고 있어요' 줄이 뜨지 않음을 본다(spec:656 (나), 검토 rev-ma M-6). 그동안 대신 음성 · 맞장구가 끼지 않게 tts.fetch_timeout_ms 와
 * talk.wait_line_seconds 를 시험 동안만 늘린다.
 */
const LATE_SOUND_DELAY_MS = 6500;
const LATE_FETCH_TIMEOUT_MS = 15_000;
const LATE_WAIT_LINE_SECONDS = 60;
/** '생각하고 있어요' 줄이 뜰 때(ui.wait_hint_seconds 둘째 값 5초)보다 넉넉히 뒤(ms, 시험 값). */
const PAST_WAIT_HINT_MS = 5500;
/**
 * 맞장구 끼우기 시험: 첫 문장 소리를 talk.wait_line_seconds(시험 설정 3초)보다 늦게, 늘린 기다림 상한 안에 답한다(ms, 시험 값 — spec:656 (다)).
 */
const CUT_SOUND_DELAY_MS = 5000;
const CUT_FETCH_TIMEOUT_MS = 9000;
/** 인사 듣기 시험: 인사 소리의 늦춤(ms, 시험 값 — tts.fetch_timeout_ms 2500 안, 눌린 표시가 보일 틈). */
const GREET_DELAY_MS = 1500;
const FETCH_TIMEOUT_KEY = "tts.fetch_timeout_ms";
const WAIT_LINE_KEY = "talk.wait_line_seconds";
const KEEP_WAIT_KEY = "tts.keep_wait_ms";
/** 소리 하나를 기다리는 상한을 시험 동안 늘린다(끝까지 AI 음성인 수업의 상한도 함께 — tts.keep_wait_ms 는 tts.fetch_timeout_ms 보다 작을 수 없다). */
const withFetchTimeout = <R>(ms: number, fn: () => Promise<R>) =>
  withHouseholdSetting(KEEP_WAIT_KEY, ms, () =>
    withHouseholdSetting(FETCH_TIMEOUT_KEY, ms, fn),
  );

/** 화면에 보이는 문장(문장 하나씩 단언 — talk-chat.spec SHOWN 과 같은 꼴). */
const SHOWN = {
  opening: ["Hi Momo!", "I went to the lake today."],
  friend: ["You play with Jimin!", "That is fun."],
} as const;

test.beforeEach(async () => {
  await resetHousehold();
  await resetFakeAi();
});
test.afterEach(resetFakeAi);
test.afterAll(closeE2eDb);

/** 이야기 방식 대화 호출 응답(talk-chat.spec chatReply 와 같은 꼴). */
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

const bubble = (page: Page) => page.locator("[data-tori-bubble]");

async function expectLines(page: Page, lines: readonly string[]) {
  for (const line of lines)
    await expect(bubble(page)).toContainText(line, { timeout: STREAM_END_MS });
}

async function untilChildTurn(page: Page) {
  await expect(page.locator("[data-child-turn]")).toBeVisible({
    timeout: STREAM_END_MS,
  });
  await expect(
    page.locator("[data-talk-panel][data-talk-reading]"),
  ).toHaveCount(0, { timeout: STREAM_END_MS });
}

/** 이야기 방식 수업을 열어 '시작!' · 마이크 안내까지(설정 tts.mode 는 부르는 쪽이 그 동안 둔다). */
async function openChatLesson(page: Page, sessionId: string): Promise<void> {
  await withHouseholdSetting(LEAD_MODE_KEY, "chat", async () => {
    await page.goto(`/session/${sessionId}`);
    await expect(page.locator("[data-talk-start]")).toBeVisible();
  });
  await page.getByRole("button", { name: T.start }).click();
  await expect(page.locator("[data-mic-notice]")).toBeVisible();
  await page.getByRole("button", { name: T.micOk }).click();
}

async function chatLessonSession(
  teacherKey: string | null = "mina",
  voice: LessonVoice | null = null,
): Promise<string> {
  const profileId = await talkHousehold(LEVEL, { teacherKey });
  await skipStartPrep(profileId, LEVEL);
  const row = await insertTalkLesson({
    level: LEVEL,
    lesson: talkLessonCard(LEVEL),
  });
  return openTalkSession(profileId, row, { voice });
}

const requestTexts = (seen: readonly TtsRequestSeen[]) =>
  seen.map((r) => r.text);

/** 화면이 보낸 회화 턴 요청 본문(talk-chat.spec turnRequestsOf 와 같은 꼴). */
function turnBodiesOf(page: Page): Record<string, unknown>[] {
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

/** 켬 · 끔에서 달라도 되는 칸: 세션마다 · 시도마다 · 문서를 불러올 때마다(듣기 기록의 dt, 13절 C378) 새 값, 체감 대기 · 끝 조용함(시각). */
const RUN_FIELDS = new Set([
  "sessionId",
  "clientAttemptId",
  "prevPerceivedWaitMs",
  "listenEndSeconds",
  "dt",
]);
/**
 * 듣기 요약에서 빼는 칸(묶음 라 검토 rev-ra 3절 5 · M-1): 읽기와 듣기 사이의 시간 칸 k0 · ks · kd · tc 와 읽기 상태 ts 는 AI 길에서 값이 다르다
 * (판정 · 승급에 쓰이지 않는 관찰 값).
 */
const LISTEN_TIME_FIELDS = new Set(["k0", "ks", "kd", "tc", "ts"]);
/** 남은 숫자 가운데 셈 값(그대로 견줌). 그 밖 숫자는 시각 · 길이라 '#' 로 바꾼다. */
const COUNT_FIELDS = new Set(["kn", "rs", "mf", "np", "n", "na", "opened"]);

/** 본문을 켬 · 끔에서 견줄 꼴로(위 칸을 빼고 시간 숫자를 지운다). */
function comparableBody(value: unknown, key = ""): unknown {
  if (Array.isArray(value)) return value.map((v) => comparableBody(v, key));
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !RUN_FIELDS.has(k) && !LISTEN_TIME_FIELDS.has(k))
        .map(([k, v]) => [k, comparableBody(v, k)]),
    );
  if (typeof value === "number" && !COUNT_FIELDS.has(key)) return "#";
  return value;
}

test.describe("회화 AI 음성 — 켬(iOS 밖 기기, 이야기 방식)", () => {
  test.use({ userAgent: DESKTOP_USER_AGENT });

  test("AC-28a · AC-28e · AC-28k · AC-28m · AC-28s 선생님 문장마다 선생님 영어 소리 요청(고른 선생님 키 · 화면 글과 같은 글)이 나가 AI 음성으로 읽히고, 아이가 말한 친구 이름이 든 문장도 다른 문장과 같이 요청이 나가 AI 음성으로 읽힌다(13절 C265)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession();
    const page = await speechPage(
      context,
      talkScript([saidRun("I play with jimin"), saidRun("Yes")]),
    );
    const seen = await installTts(page);
    await pushFakeAi([
      chatReply(SHOWN.opening.join(" "), "안녕 모모! 나는 오늘 호수에 갔어."),
      chatReply(SHOWN.friend.join(" "), "지민이랑 노는구나! 재밌겠다."),
    ]);
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", async () => {
      await openChatLesson(page, sessionId);
      // 수업 첫 말(입구 start — 그때 만든 글): 문장마다 요청 하나, 글은 화면 글과 글자까지 같다
      await expectLines(page, SHOWN.opening);
      await untilChildTurn(page);
      for (const line of SHOWN.opening) {
        const asked = seen.filter((r) => r.text === line);
        expect(asked.length).toBeGreaterThanOrEqual(1);
        expect(asked.length).toBeLessThanOrEqual(2);
        for (const r of asked) {
          expect(r.use).toBe("teacher_en");
          expect(r.teacher).toBe("mina");
          expect(["made", "named"]).toContain(r.kind);
          expect(r.sessionId).toBe(sessionId);
        }
      }
      // AI 음성으로 읽혔다: 소리 출력이 돌았고 기기 음성은 그 문장을 읽지 않았다
      const audio = await fakeAudioRecord(page);
      expect(audio.contexts).toBeGreaterThanOrEqual(1);
      expect(audio.sounded).toBeGreaterThanOrEqual(SHOWN.opening.length);
      const spokenBefore = (await speechRecord(page)).spoken;
      for (const line of SHOWN.opening)
        expect(spokenBefore).not.toContain(line);

      // 아이가 'I play with jimin' → 선생님 'You play with Jimin! That is fun.': 친구 이름이 든 문장도 다른 문장과 같이 요청이 나가고
      // 기기 음성은 두 문장 모두 읽지 않는다(13절 C265)
      const soundedBefore = (await fakeAudioRecord(page)).sounded;
      await page.locator("[data-child-turn] [data-speak]").click();
      await expectLines(page, SHOWN.friend);
      await untilChildTurn(page);
      const spokenAfter = (await speechRecord(page)).spoken;
      for (const line of SHOWN.friend) {
        expect(requestTexts(seen)).toContain(line);
        expect(spokenAfter).not.toContain(line);
      }
      // 요청만 나가고 소리 없이 끝난 줄이 없다: 두 문장 몫의 소리가 소리 출력으로 났다(검토 M-1)
      expect(
        (await fakeAudioRecord(page)).sounded,
        "친구 문장과 다음 문장의 AI 음성 재생",
      ).toBeGreaterThanOrEqual(soundedBefore + SHOWN.friend.length);

      // 받은 소리를 기기 저장소에 두지 않는다
      expect(await cacheStorageNames(page)).toEqual([]);
    });
  });

  test("수업에 적힌 목소리와 말 빠르기로 선생님의 모든 문장을 청하고, 다른 선생님의 후보는 싣지 않는다(13절 C362)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession("mina", {
      voices: { mina: "leda", leo: "fenrir" },
      speed: "slow",
    });
    const page = await speechPage(
      context,
      talkScript([saidRun("I play with jimin"), saidRun("Yes")]),
    );
    const seen = await installTts(page);
    await pushFakeAi([
      chatReply(SHOWN.opening.join(" "), "안녕 모모! 나는 오늘 호수에 갔어."),
      chatReply(SHOWN.friend.join(" "), "지민이랑 노는구나! 재밌겠다."),
    ]);
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", async () => {
      await openChatLesson(page, sessionId);
      await expectLines(page, SHOWN.opening);
      await untilChildTurn(page);
      await page.locator("[data-child-turn] [data-speak]").click();
      await expectLines(page, SHOWN.friend);
      await untilChildTurn(page);
    });
    const rate = ttsRateOf(
      TEST_SETTINGS["speech.rate.1-3"].value,
      TEST_SETTINGS["tts.rate_factor"].value *
        TEST_SETTINGS["tts.speed_factor.slow"].value,
    );
    for (const text of [...SHOWN.opening, ...SHOWN.friend])
      expect(seen.find((r) => r.text === text)).toMatchObject({
        teacher: "mina",
        voice: "leda",
        rate,
      });
    // 미리 받는 맞장구와 짧은 말도 같은 목소리다
    expect(new Set(seen.map((r) => `${r.teacher} ${r.voice}`))).toEqual(
      new Set(["mina leda"]),
    );
    expect((await speechRecord(page)).spoken).not.toContain(SHOWN.friend[1]);
  });

  test("AC-28e 글이 온 뒤에도 그 차례의 첫 소리까지 말풍선 글 끝의 점 셋이 남고, 소리가 시작하면 사라진다('생각하고 있어요' 줄 없음)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession();
    const page = await speechPage(context, talkScript([saidRun("Yes")]));
    // 수업 첫 문장의 소리만 늦게 답한다(가져오는 중 — 늘린 기다림 상한 안)
    const answer = (r: TtsRequestSeen): TtsAnswer =>
      r.text === SHOWN.opening[0]
        ? { kind: "audio", delayMs: LATE_SOUND_DELAY_MS }
        : { kind: "audio" };
    await installTts(page, { answer });
    await pushFakeAi([chatReply(SHOWN.opening.join(" "))]);
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", () =>
      withFetchTimeout(LATE_FETCH_TIMEOUT_MS, () =>
        withHouseholdSetting(
          WAIT_LINE_KEY,
          LATE_WAIT_LINE_SECONDS,
          async () => {
            await openChatLesson(page, sessionId);
            await expect(bubble(page)).toContainText(SHOWN.opening[0], {
              timeout: STREAM_END_MS,
            });
            const dots = bubble(page).locator("[data-tori-sound-wait]");
            await expect(dots).toBeVisible();
            // ui.wait_hint_seconds 둘째 값이 지나도 글이 온 뒤에는 '생각하고 있어요' 줄이 없고 점 셋만 남는다
            await page.waitForTimeout(PAST_WAIT_HINT_MS);
            await expect(dots).toBeVisible();
            await expect(page.locator("[data-wait-line]")).toHaveCount(0);
            await expect(dots).toHaveCount(0, { timeout: STREAM_END_MS });
            await untilChildTurn(page);
          },
        ),
      ),
    );
  });

  test("AC-28e (다) 첫 문장 소리가 talk.wait_line_seconds 뒤에도 가져오는 중이면 맞장구가 앞에 끼어 새 요청 없이(필수 목록으로 받은 소리) AI 음성으로 나고, 그 뒤 첫 문장이 AI 음성으로 읽힌다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession();
    const page = await speechPage(context, talkScript([saidRun("Yes")]));
    const answer = (r: TtsRequestSeen): TtsAnswer =>
      r.text === SHOWN.opening[0]
        ? { kind: "audio", delayMs: CUT_SOUND_DELAY_MS }
        : { kind: "audio" };
    const seen = await installTts(page, { answer });
    await pushFakeAi([chatReply(SHOWN.opening.join(" "))]);
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", () =>
      withFetchTimeout(CUT_FETCH_TIMEOUT_MS, async () => {
        await openChatLesson(page, sessionId);
        await expectLines(page, SHOWN.opening);
        await untilChildTurn(page);
      }),
    );
    const shown = new Set<string>(SHOWN.opening);
    const others = seen.filter((r) => !shown.has(r.text));
    // 맞장구 · 짧은 준비 같은 고정 글은 글마다 한 번만 요청했다(끼운 맞장구도 새 요청이 없다)
    const fixedTexts = others
      .filter((r) => r.kind === "fixed")
      .map((r) => r.text);
    expect(new Set(fixedTexts).size).toBe(fixedTexts.length);
    // 맞장구 하나 · 첫 말 두 문장이 모두 AI 음성으로 났고 기기 음성은 그 어느 것도 읽지 않았다
    expect((await fakeAudioRecord(page)).sounded).toBeGreaterThanOrEqual(
      SHOWN.opening.length + 1,
    );
    const spoken = (await speechRecord(page)).spoken;
    for (const text of [...SHOWN.opening, ...fixedTexts])
      expect(spoken).not.toContain(text);
    // 첫 문장의 요청은 두 번을 넘지 않는다(미리 받기 · 차례 뒤 한 번)
    expect(
      seen.filter((r) => r.text === SHOWN.opening[0]).length,
    ).toBeLessThanOrEqual(2);
  });

  test("AC-N34 같은 고정 표본 한 수업(수업 첫 말 → 아이 말 → 선생님 말)에서 회화 턴 요청의 수와 본문이 켬 · 끔에서 같다(시간 칸 k0 · ks · kd · tc · ts 와 시각 숫자를 뺌)", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    /** 한 수업을 돌려 턴 요청 본문을 모은다(켬이면 그 동안 tts.mode non_ios). */
    const run = async (on: boolean) => {
      await resetHousehold();
      await resetFakeAi();
      const sessionId = await chatLessonSession();
      const page = await speechPage(
        context,
        talkScript([saidRun("I like ducks"), saidRun("Yes")]),
      );
      const seen = await installTts(page);
      const bodies = turnBodiesOf(page);
      await pushFakeAi([
        chatReply(SHOWN.opening.join(" ")),
        chatReply("Me too! Ducks are cute."),
      ]);
      const lesson = async () => {
        await openChatLesson(page, sessionId);
        await expectLines(page, SHOWN.opening);
        await untilChildTurn(page);
        await page.locator("[data-child-turn] [data-speak]").click();
        await expectLines(page, ["Me too!", "Ducks are cute."]);
        await untilChildTurn(page);
      };
      if (on) await withHouseholdSetting(TTS_MODE_KEY, "non_ios", lesson);
      else await lesson();
      // 첫 마이크 안내는 브라우저 맥락마다 한 번(MIC_NOTICE_KEY) — 같은 맥락의 다음 실행도 안내 → '알겠어요' 차례로 돌게 쪽 저장소를 비운다
      // (CI 47714547627 — talk-discard.spec.ts 의 AC-N25 와 같은 꼴)
      await page.evaluate(() => localStorage.clear());
      await page.close();
      return { bodies: bodies.map((b) => comparableBody(b)), seen };
    };
    const off = await run(false);
    const on = await run(true);
    expect(off.seen).toHaveLength(0);
    expect(on.seen.length).toBeGreaterThan(0);
    expect(on.bodies).toHaveLength(off.bodies.length);
    expect(on.bodies).toEqual(off.bodies);
  });
});

test.describe("회화 AI 음성 — 끝까지 AI 음성(tts.keep_ai 켬, 13절 C363)", () => {
  test.use({ userAgent: DESKTOP_USER_AGENT });

  /** 문장마다 소리를 끝내 받지 못하는 첫 말 · 친구 이름 대답 뒤, 소리가 다시 오는 대답. */
  const AFTER = "I like it too.";
  const failing = new Set<string>([...SHOWN.opening, ...SHOWN.friend]);

  test("AC-31p 네 문장이 이어서 소리를 받지 못해도 기기 음성은 0 이고(그 문장들은 글로 보임), 다섯째 문장은 AI 음성이다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession();
    const page = await speechPage(
      context,
      talkScript([saidRun("I play with jimin"), saidRun("Yes")]),
    );
    await installTts(page, {
      answer: (r) =>
        failing.has(r.text) ? { kind: "error" } : { kind: "audio" },
    });
    await pushFakeAi([
      chatReply(SHOWN.opening.join(" ")),
      chatReply(SHOWN.friend.join(" ")),
      chatReply(AFTER),
    ]);
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", () =>
      withHouseholdSetting(WAIT_LINE_KEY, LATE_WAIT_LINE_SECONDS, async () => {
        await openChatLesson(page, sessionId);
        await expectLines(page, SHOWN.opening);
        await untilChildTurn(page);
        await page.locator("[data-child-turn] [data-speak]").click();
        await expectLines(page, SHOWN.friend);
        await untilChildTurn(page);
        expect((await fakeAudioRecord(page)).sounded).toBe(0);
        await page.locator("[data-child-turn] [data-speak]").click();
        await expectLines(page, [AFTER]);
        await untilChildTurn(page);
      }),
    );
    expect((await fakeAudioRecord(page)).sounded).toBe(1);
    expect(await deviceSpoken(page)).toEqual([]);
  });

  test("AC-31p 수업 가운데 화면을 다시 열고 '시작!'을 눌렀을 때 소리 출력이 깨지 않으면 그 문장은 글로만 보이고 기기 음성은 0 이며, 다음 누름 뒤의 읽기는 AI 음성이다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession();
    const page = await speechPage(context, talkScript([saidRun("Yes")]));
    await installTts(page, { audio: { initial: "suspended" } });
    await pushFakeAi([chatReply(SHOWN.opening.join(" "))]);
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", async () => {
      await openChatLesson(page, sessionId);
      await expectLines(page, SHOWN.opening);
      await untilChildTurn(page);
      // 다시 연 쪽의 소리 출력은 처음부터 깨지 않는다(수업을 열 때의 깨워 보기에서도)
      await page.addInitScript(() => {
        const w = window as unknown as {
          __fakeAudio: { config: { resume: string } };
        };
        w.__fakeAudio.config.resume = "never";
      });
      await page.reload();
      await expect(page.locator("[data-talk-start]")).toBeVisible();
      await page.getByRole("button", { name: T.start }).click();
      await expectLines(page, [SHOWN.opening[1]]);
      await untilChildTurn(page);
      expect((await fakeAudioRecord(page)).sounded).toBe(0);
      expect(await deviceSpoken(page)).toEqual([]);
      await setFakeAudio(page, { resume: "ok" });
      await bubble(page).click();
      await expect
        .poll(async () => (await fakeAudioRecord(page)).sounded, {
          timeout: STREAM_END_MS,
        })
        .toBeGreaterThan(0);
      expect(await deviceSpoken(page)).toEqual([]);
    });
  });

  test("AC-31p 재생 시작이 한 번 실패하면 같은 문장이 AI 음성으로 다시 나고, 두 번 실패하면 그 문장만 글로 보인다. 기기 음성은 0 이다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession();
    const page = await speechPage(
      context,
      talkScript([saidRun("I play with jimin"), saidRun("Yes")]),
    );
    await installTts(page);
    await pushFakeAi([
      chatReply(SHOWN.opening.join(" ")),
      chatReply(AFTER),
      chatReply(SHOWN.friend.join(" ")),
    ]);
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", () =>
      withHouseholdSetting(WAIT_LINE_KEY, LATE_WAIT_LINE_SECONDS, async () => {
        await openChatLesson(page, sessionId);
        await expectLines(page, SHOWN.opening);
        await untilChildTurn(page);
        const once = await fakeAudioRecord(page);
        await failNextStarts(page, 1);
        await page.locator("[data-child-turn] [data-speak]").click();
        await expectLines(page, [AFTER]);
        await untilChildTurn(page);
        const again = await fakeAudioRecord(page);
        expect(again.starts.length).toBe(once.starts.length + 2);
        expect(again.sounded).toBe(once.sounded + 1);
        await failNextStarts(page, 2);
        await page.locator("[data-child-turn] [data-speak]").click();
        await expectLines(page, SHOWN.friend);
        await untilChildTurn(page);
        // 첫 문장은 두 번 시작해 소리가 나지 않고, 다음 문장은 한 번에 난다
        const last = await fakeAudioRecord(page);
        expect(last.starts.length).toBe(
          again.starts.length + 2 + (SHOWN.friend.length - 1),
        );
        expect(last.sounded).toBe(again.sounded + SHOWN.friend.length - 1);
      }),
    );
    expect(await deviceSpoken(page)).toEqual([]);
  });
});

test.describe("회화 AI 음성 — '선생님을 골라요'의 인사 듣기(켬)", () => {
  test.use({ userAgent: DESKTOP_USER_AGENT });

  test("AC-28a '인사 듣기'는 화면이 뜰 때 후보마다 그 후보의 선생님 키로 인사를 받고, 누르면 그 소리로 읽으며 누른 단추에 소리 시작까지 눌린 표시", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession(null);
    const page = await speechPage(context, talkScript([]));
    // 인사 소리를 늦게 답해 누른 단추의 눌린 표시가 소리 시작 전에 보이게 한다
    const seen = await installTts(page, {
      answer: () => ({ kind: "audio", delayMs: GREET_DELAY_MS }),
    });
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", async () => {
      await page.goto(`/session/${sessionId}`);
      const cards = page.locator("[data-teacher-card]");
      await expect(cards.first()).toBeVisible();
      const keys = await cards.evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-teacher-card") ?? ""),
      );
      await expect
        .poll(() => new Set(seen.map((r) => r.teacher)).size)
        .toBe(keys.length);
      for (const r of seen) {
        expect(r.use).toBe("teacher_en");
        expect(keys).toContain(r.teacher);
        expect(r.kind).toBe("fixed");
      }
      const before = (await fakeAudioRecord(page)).sounded;
      const greet = cards.first().locator("[data-teacher-greet]");
      await greet.click();
      await expect(greet).toHaveAttribute("data-tts-pressed", "");
      await expect
        .poll(async () => (await fakeAudioRecord(page)).sounded)
        .toBeGreaterThan(before);
      await expect(page.locator("[data-tts-pressed]")).toHaveCount(0);
      // 인사는 기기 음성으로 읽지 않았다(받아 둔 소리)
      const greeting = seen.find((r) => r.teacher === keys[0])?.text ?? "";
      expect((await speechRecord(page)).spoken).not.toContain(greeting);
    });
  });
});

test.describe("회화 AI 음성 — 끔(iOS 밖 기기, 지금 그대로)", () => {
  // 데스크톱 판정에서 본다(iPad 판정은 off 가 아니어도 요청이 0 이라 off 길을 가르지 못한다 — 검토 rev-ma I-2)
  test.use({ userAgent: DESKTOP_USER_AGENT });

  test("AC-28n tts.mode off(처음 적재 값)이면 소리 요청이 0 이고 소리 출력을 만들지 않으며 선생님 문장은 기기 음성으로 읽는다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession();
    const page = await speechPage(context, talkScript([saidRun("Yes")]));
    const seen = await installTts(page);
    await pushFakeAi([chatReply(SHOWN.opening.join(" "))]);
    await openChatLesson(page, sessionId);
    await expectLines(page, SHOWN.opening);
    await untilChildTurn(page);
    expect(seen).toHaveLength(0);
    expect((await fakeAudioRecord(page)).contexts).toBe(0);
    const spoken = (await speechRecord(page)).spoken;
    for (const line of SHOWN.opening) expect(spoken).toContain(line);
    await expect(page.locator("[data-tori-sound-wait]")).toHaveCount(0);
  });
});

test.describe("회화 AI 음성 — iOS 판정(지금 그대로)", () => {
  test("AC-28h (가) tts.mode non_ios 여도 iPad 판정(e2e 기본 기기)이면 소리 요청이 0 이고 기기 음성 그대로다", async ({
    context,
  }) => {
    test.setTimeout(LONG);
    const sessionId = await chatLessonSession();
    const page = await speechPage(context, talkScript([saidRun("Yes")]));
    const seen = await installTts(page);
    await pushFakeAi([chatReply(SHOWN.opening.join(" "))]);
    await withHouseholdSetting(TTS_MODE_KEY, "non_ios", async () => {
      await openChatLesson(page, sessionId);
      await expectLines(page, SHOWN.opening);
      await untilChildTurn(page);
    });
    expect(seen).toHaveLength(0);
    expect((await fakeAudioRecord(page)).contexts).toBe(0);
    const spoken = (await speechRecord(page)).spoken;
    for (const line of SHOWN.opening) expect(spoken).toContain(line);
  });
});
