// 소리 하나를 받지 못했을 때(AC-R7 · AC-R19). 앱의 끝점이 주는 답을 그대로 흉내 내어, 화면이 실제로 쓰는 재생기로 본다.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS } from "@/components/tutor/voice/voice-kit";
import type { TtsPlayOptions, TtsPlayResult } from "@/lib/tts/web-audio";
import { viewOf } from "../fixtures/tutor/voice/views";

const audio = vi.hoisted(() => ({ wakes: 0, isAwake: false }));
vi.mock("@/lib/tts/web-audio", () => ({
  createTtsAudioOutput: () => ({
    wake: () => {
      audio.wakes += 1;
      audio.isAwake = true;
    },
    isAwake: () => audio.isAwake,
    waking: () => false,
    whenAwake: async () => audio.isAwake,
    play: (_: ArrayBuffer, { onStart }: TtsPlayOptions) => {
      onStart();
      return {
        result: Promise.resolve<TtsPlayResult>("ended"),
        stop: () => undefined,
      };
    },
  }),
}));

const sound = () =>
  new Response(new Uint8Array(8), {
    headers: { "content-type": "audio/mpeg" },
  });
const refusal = (status: number, t: string) => () =>
  new Response(JSON.stringify({ t }), { status });
const FAILED = refusal(502, "error");
const RESTING = refusal(503, "resting");

const speak = vi.fn();
const post = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
/** 앞에서부터 하나씩 줄 답. 다 주면 소리를 준다. */
let answers: (() => Response)[] = [];
const lessonId = "3f1f9f9e-64a4-4a4c-9d7e-0d4c0f6a1b11";
const view = viewOf({
  lessonId,
  voice: { mode: "real", isReady: true, rates: { en: 0.85, ko: 1 } },
});
const page = () => import("@/components/tutor/voice/voice-page");

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  Object.assign(audio, { wakes: 0, isAwake: false });
  answers = [];
  speak.mockClear();
  post.mockReset();
  post.mockImplementation(async () => (answers.shift() ?? sound)());
  vi.stubGlobal("fetch", post);
  vi.stubGlobal("speechSynthesis", { speak, cancel: speak, getVoices: speak });
  const { holdVoice, setTapLesson } = await page();
  holdVoice(LIMITS);
  setTapLesson(view);
  // 화면이 붙을 때 깨워 본 것은 세지 않는다
  Object.assign(audio, { wakes: 0, isAwake: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const onEnd = vi.fn();
const PARTS = [
  { text: "He runs.", lang: "en" },
  { text: "그는 달려요.", lang: "ko" },
] as const;
/** 아이가 한 번 눌러 두 토막을 듣는다. */
const listen = async () => {
  const { tap, player } = await page();
  onEnd.mockClear();
  tap("s1", PARTS, { onEnd });
  await vi.advanceTimersByTimeAsync(3000);
  return { ...onEnd.mock.calls[0]?.[0], hasFailed: player.state().hasFailed };
};
const bodies = () =>
  post.mock.calls.map(([, init]) => JSON.parse(String(init.body)));

describe("소리를 받지 못했을 때", () => {
  it("앱의 끝점에 서버가 준 빠르기와 세션 id 로 청한다", async () => {
    expect(await listen()).toMatchObject({ result: "ended", played: 2 });
    expect(post.mock.calls.map(([path]) => path)).toEqual([
      "/api/tts/speak",
      "/api/tts/speak",
    ]);
    expect(bodies()).toMatchObject([
      { text: "He runs.", use: "teacher_en", rate: 0.85, sessionId: lessonId },
      { text: "그는 달려요.", use: "teacher_ko", rate: 1, sessionId: lessonId },
    ]);
  });
  it.each([1, 2])(
    "%i번 실패해도 아이가 누르지 않아도 다시 청해 이어진다",
    async (times) => {
      const { tap, player } = await page();
      answers = Array.from({ length: times }, () => FAILED);
      tap("s1", PARTS.slice(0, 1), { onEnd });
      await vi.advanceTimersByTimeAsync(3000);
      expect(onEnd.mock.lastCall?.[0]).toMatchObject({
        result: "ended",
        played: 1,
      });
      expect(player.state().hasFailed).toBe(false);
      expect(post).toHaveBeenCalledTimes(times + 1);
    },
  );
  it("0.2초 뒤에 한 번, 다시 0.8초 뒤에 한 번 더 청하고 그만둔다", async () => {
    answers = [FAILED, FAILED, FAILED];
    const { tap } = await page();
    tap("s1", PARTS.slice(0, 1));
    for (const [ms, count] of [
      [199, 1],
      [1, 2],
      [799, 2],
      [1, 3],
      [5000, 3],
    ] as const) {
      await vi.advanceTimersByTimeAsync(ms);
      expect(post).toHaveBeenCalledTimes(count);
    }
  });
  it("세 번 실패하면 멈추고 알리며, 아이가 다시 누르면 새로 청해 들린다", async () => {
    const { tap, player } = await page();
    answers = [FAILED, FAILED, FAILED];
    tap("s1", PARTS.slice(0, 1), { onEnd });
    await vi.advanceTimersByTimeAsync(3000);
    expect(onEnd.mock.lastCall?.[0]).toMatchObject({
      result: "failed",
      played: 0,
    });
    expect(player.state()).toMatchObject({ playing: null, hasFailed: true });
    expect(post).toHaveBeenCalledTimes(3);
    expect(await listen()).toMatchObject({ result: "ended", hasFailed: false });
  });
  it("AI 음성이 쉬는 중(503)이면 다시 청하지 않는다", async () => {
    answers = [RESTING, RESTING];
    expect(await listen()).toMatchObject({ result: "failed", hasFailed: true });
    expect(post).toHaveBeenCalledTimes(2);
    expect(new Set(bodies().map(({ text }) => text)).size).toBe(2);
  });
  it("쉬는 사이에 읽기가 끊기면 다시 청하지 않는다", async () => {
    answers = [FAILED];
    const { tap, player } = await page();
    tap("s1", PARTS.slice(0, 1));
    await vi.advanceTimersByTimeAsync(100);
    player.stop();
    await vi.advanceTimersByTimeAsync(3000);
    expect(post).toHaveBeenCalledTimes(1);
  });
  it("다른 수업을 열면 실패했다는 표시와 앞 수업의 소리를 버린다", async () => {
    const { setTapLesson, player } = await page();
    await listen();
    await listen();
    expect(post).toHaveBeenCalledTimes(2);
    answers = [RESTING];
    const { tap } = await page();
    tap("s2", [{ text: "Hi.", lang: "en" }]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(player.state().hasFailed).toBe(true);
    setTapLesson({ ...view, lessonId: "other" });
    expect(player.state().hasFailed).toBe(false);
    post.mockClear();
    await listen();
    expect(post).toHaveBeenCalledTimes(2);
  });
});

describe("기기의 목소리", () => {
  it("실패해도 기기의 목소리를 부르지 않는다", async () => {
    for (const answer of [FAILED, RESTING]) {
      answers = Array.from({ length: 6 }, () => answer);
      expect(await listen()).toMatchObject({ result: "failed" });
    }
    expect(speak).not.toHaveBeenCalled();
  });
  it("수업 화면의 코드에 기기의 목소리를 부르거나 회화의 음성을 들여오는 자리가 없다", () => {
    const root = fileURLToPath(
      new URL("../../src/components/tutor/", import.meta.url),
    );
    const files = readdirSync(root, { recursive: true, encoding: "utf8" });
    const found = files
      .filter((name) => /\.tsx?$/.test(name))
      .filter((name) =>
        /speechSynthesis|SpeechSynthesisUtterance|@\/lib\/speech|@\/lib\/tts\/(ios-voice|document|gate)|core\/tts\/path/.test(
          readFileSync(`${root}${name}`, "utf8"),
        ),
      );
    expect(found).toEqual([]);
  });
});

describe("수업을 여는 누름", () => {
  it("누름을 처리하는 안에서 바로 소리를 깨우고, 연 때를 한 번만 준다", async () => {
    const { wakeTutorVoice, takeStart } = await import(
      "@/components/tutor/voice/wake"
    );
    expect(takeStart()).toBeNull();
    wakeTutorVoice();
    expect(audio.wakes).toBe(1);
    expect(takeStart()).toEqual(expect.any(Number));
    expect(takeStart()).toBeNull();
  });
});
