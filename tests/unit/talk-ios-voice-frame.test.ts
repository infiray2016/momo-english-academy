// iPad 회화 Google 음성의 회화 틀 이음(iPad AI 음성 켜기 plan 묶음 사 · '회화 틀 이음' 1 ~ 6, spec 설계 1 · 6 (2) · 7 · 9). 틀이 처음 그릴 때
// 정하는 것(범위 설정 · markScopeTalk · 회화로 들어갈 때의 새로 불러오기 · 떠나는 문서 · 같은 문서에서 범위 안이 아니게 됨 · 수업 길)과 길 셋의
// 사슬 꼴(ai: 바꿈 관리자 · 범위 안 감싸개 · started 미루기 / device: 감싸개만 / null: 지금 그대로), 바뀐 수업의 이어짐 안내 아래 무음 모드
// 한 줄을 고정한다. 틀 시험의 꼴(discard-screen.test — 화면 순수 함수를 꺼내 시험)을 따른다. 시험 이름은 정본 15절 번호(AC-31a ~ AC-31j ·
// AC-N39 ~ AC-N43)로 시작한다. 설계 숫자는 시험용 설정에서 읽는다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/server/actions/conversation", () => ({}));
vi.mock("@/server/actions/session", () => ({}));

import {
  CHILD_TURN_TEXT,
  voiceSwitchNoteOf,
} from "@/components/conversation/child-turn";
import {
  beginTalkVoice,
  type TalkFrameDoc,
  talkShortPrefetchOf,
  talkVoiceChainOf,
  talkVoiceStartOf,
} from "@/components/conversation/talk-frame";
import type { EndRule } from "@/core/speech/listen";
import type { RecognitionRun } from "@/core/speech/script";
import type { TtsMode } from "@/core/tts/settings";
import type { SpeechTraceEntry } from "@/lib/speech/types";
import { createIosSwitch } from "@/lib/tts/ios-voice";
import {
  cleanupDevice,
  fakeAudio,
  fakeEndpoint,
  fakeSpeech,
  IPAD,
  installDevice,
  makeDocument,
  speech,
  ttsClient,
} from "./tts-device-harness";

const IPAD_VERDICT = { name: "iPad Safari" } as const;
const DESKTOP_VERDICT = { name: "Desktop Chrome" } as const;
const RULE: EndRule = {
  endSilenceMs: 1000,
  chunkMs: 60000,
  deaf: { audiostartMs: 200, silenceMs: 1500, retryMax: 1 },
};
/** 진짜 하나가 끝나기까지 넉넉히(ms, 시험 값 — 결과 뒤 끝 조용함 RULE.endSilenceMs 를 넘김). */
const LISTEN_MS = 3000;
/** 결과를 내는 진짜(소리 · 결과 — 끝 조용함 뒤 앱이 멈춘다). */
const SAID: RecognitionRun = {
  events: [
    { at: 5, type: "start" },
    { at: 12, type: "audiostart" },
    { at: 30, type: "speechstart" },
    {
      at: 60,
      type: "result",
      results: [{ transcript: "apple", isFinal: true }],
    },
  ],
};

const ttsOf = (
  mode: TtsMode,
  extra: { on?: boolean; resting?: boolean } = {},
) => ({
  on: extra.on ?? true,
  resting: extra.resting ?? false,
  settings: { ...ttsClient, mode },
});

const CLEAN = {
  deviceVoiceCalled: false,
  leaving: false,
  aiMade: false,
  firstFrame: true,
} as const;

/** 범위 설정(all · iPad · 버림 켬)의 깨끗한 문서 입력. 덮어쓸 칸만 넘긴다. */
function scopeInput(
  over: Partial<Parameters<typeof talkVoiceStartOf>[0]> = {},
): Parameters<typeof talkVoiceStartOf>[0] {
  return {
    tts: ttsOf("all"),
    verdict: IPAD_VERDICT,
    discardMode: "ios",
    layerPlaced: true,
    flag: null,
    marks: CLEAN,
    ...over,
  };
}

describe("회화 틀이 처음 그릴 때 정하는 길(talkVoiceStartOf)", () => {
  it("AC-31a 범위 설정(tts.mode all · iPad 판정 · 버리는 듣기 켬)의 깨끗한 문서 · 표지 없음이면 범위 설정이 서고 길은 ai, 새로 불러오기는 없다", () => {
    expect(talkVoiceStartOf(scopeInput())).toEqual({
      scopeTalk: true,
      reload: false,
      path: "ai",
      ttsDoc: true,
    });
  });

  it("AC-31a 범위 밖 넷(non_ios · off(자료 없음) · 버리는 듣기 끔 · iOS 밖 기기)은 범위 설정이 서지 않고 길이 없으며 새로 불러오기도 없다 — 문서 단위 객체는 지금처럼 판정에 맡긴다", () => {
    const outs = [
      scopeInput({ tts: ttsOf("non_ios") }),
      scopeInput({ tts: null }),
      scopeInput({ discardMode: "off" }),
      scopeInput({ verdict: DESKTOP_VERDICT }),
      // 기기 음성을 부른 문서 · 표지가 있어도 범위 밖이면 그대로
      scopeInput({
        tts: ttsOf("non_ios"),
        flag: "name",
        marks: { ...CLEAN, deviceVoiceCalled: true, aiMade: true },
      }),
    ].map(talkVoiceStartOf);
    for (const out of outs)
      expect(out).toEqual({
        scopeTalk: false,
        reload: false,
        path: null,
        ttsDoc: true,
      });
  });

  it("AC-31a 범위 설정이어도 쉬는 중 · 목소리 없음 · 층이 놓이지 않음(짧은 말 목록 빔)이면 범위 설정은 서고(떠날 때 새로 불러오기) 길은 없다", () => {
    for (const over of [
      { tts: ttsOf("all", { resting: true }) },
      { tts: ttsOf("all", { on: false }) },
      { layerPlaced: false },
    ])
      expect(talkVoiceStartOf(scopeInput(over))).toEqual({
        scopeTalk: true,
        reload: false,
        path: null,
        ttsDoc: true,
      });
  });

  it("AC-31g 기기 음성을 부른 문서가 표지 없는 회화 세션을 처음 그리면 사슬 없이 한 번 새로 불러오고, 표지가 있거나 이 문서에서 두 번째 그림이면 새로 불러오지 않는다", () => {
    const called = { ...CLEAN, deviceVoiceCalled: true };
    expect(talkVoiceStartOf(scopeInput({ marks: called }))).toEqual({
      scopeTalk: true,
      reload: true,
      path: null,
      ttsDoc: false,
    });
    // 쉬는 중이어도(새 문서에서 다시 정한다) 한 번
    expect(
      talkVoiceStartOf(
        scopeInput({ marks: called, tts: ttsOf("all", { resting: true }) }),
      ).reload,
    ).toBe(true);
    // 그 세션의 표지가 있으면 바뀐 수업 그대로(되풀이 없음)
    expect(
      talkVoiceStartOf(scopeInput({ marks: called, flag: "mic" })),
    ).toEqual({
      scopeTalk: true,
      reload: false,
      path: "device",
      ttsDoc: false,
    });
    // 같은 문서의 두 번째 그림(판이 바뀌어 틀을 새로 그림)은 새로 불러오지 않는다
    expect(
      talkVoiceStartOf(scopeInput({ marks: { ...called, firstFrame: false } })),
    ).toEqual({ scopeTalk: true, reload: false, path: null, ttsDoc: true });
  });

  it("AC-31g 지킴 조각이 새로 불러오기를 건 문서(docLeaving)에서는 AI 음성 사슬 · 문서 단위 객체 · 새로 불러오기를 만들지 않는다(검토 review-ba 조건 1)", () => {
    const leaving = { ...CLEAN, leaving: true };
    expect(talkVoiceStartOf(scopeInput({ marks: leaving }))).toEqual({
      scopeTalk: true,
      reload: false,
      path: null,
      ttsDoc: false,
    });
    expect(
      talkVoiceStartOf(
        scopeInput({ marks: { ...leaving, deviceVoiceCalled: true } }),
      ).reload,
    ).toBe(false);
  });

  it("AC-31g 같은 문서에서 범위 안(ai)이었다가 범위 안이 아니게 되면(쉬는 중 · 표지) 객체를 버리고 다시 만들지 않고 새로 불러오기로만 한다(검토 review-ra 넘길 조건 4)", () => {
    const made = { ...CLEAN, aiMade: true, firstFrame: false };
    // 다시 범위 안이면 같은 객체로 그대로
    expect(talkVoiceStartOf(scopeInput({ marks: made })).path).toBe("ai");
    for (const over of [
      { tts: ttsOf("all", { resting: true }) },
      { flag: "error" as const },
    ])
      expect(talkVoiceStartOf(scopeInput({ ...over, marks: made }))).toEqual({
        scopeTalk: true,
        reload: true,
        path: null,
        ttsDoc: false,
      });
  });

  it("AC-31h 그 세션의 '이 수업은 기기 음성' 표지가 있으면 바뀐 수업(device)이고 문서 단위 객체를 만들지 않는다 — 다른 조건과 상관없음", () => {
    for (const over of [
      {},
      { tts: ttsOf("all", { resting: true }) },
      { layerPlaced: false },
    ])
      expect(talkVoiceStartOf(scopeInput({ ...over, flag: "ctx" }))).toEqual({
        scopeTalk: true,
        reload: false,
        path: "device",
        ttsDoc: false,
      });
  });
});

describe("처음 그릴 때의 일(beginTalkVoice — 효과 안에서 부른다)", () => {
  function deps(over: { flag?: string; sw?: string } = {}) {
    const calls: string[] = [];
    const doc: TalkFrameDoc = { framed: new Set(), ai: false };
    return {
      calls,
      doc,
      deps: {
        flagOf: (sessionId: string) => {
          calls.push(`flag:${sessionId}`);
          return {
            flag: (over.flag ?? null) as never,
            sw: (over.sw ?? null) as never,
          };
        },
        deviceVoiceCalled: () => calls.includes("device-voice"),
        docLeaving: () => false,
        markScopeTalk: () => calls.push("mark"),
        reload: () => calls.push("reload"),
        frameDoc: doc,
      },
    };
  }
  const input = (
    over: Partial<Parameters<typeof beginTalkVoice>[0]> = {},
  ): Parameters<typeof beginTalkVoice>[0] => ({
    sessionId: "s-1",
    tts: ttsOf("all"),
    verdict: IPAD_VERDICT,
    discardMode: "ios",
    layerPlaced: true,
    ...over,
  });

  it("AC-31g markScopeTalk 는 범위 설정일 때만 세우고(검토 review-ba 조건 2), 범위 밖 넷에서는 세우지도 새로 불러오지도 않는다", () => {
    const inScope = deps();
    expect(beginTalkVoice(input(), inScope.deps).start.path).toBe("ai");
    expect(inScope.calls).toEqual(["flag:s-1", "mark"]);
    expect(inScope.doc).toEqual({ framed: new Set(["s-1"]), ai: true });
    for (const over of [
      { tts: ttsOf("non_ios") },
      { tts: null },
      { discardMode: "off" as const },
      { verdict: DESKTOP_VERDICT },
    ]) {
      const outside = deps();
      const out = beginTalkVoice(input(over), outside.deps);
      expect(out.start.scopeTalk).toBe(false);
      expect(outside.calls).toEqual(["flag:s-1"]);
      expect(outside.doc).toEqual({ framed: new Set(["s-1"]), ai: false });
    }
  });

  it("AC-31g · AC-31i 표지는 그 세션 id 로 읽고, flag 는 iosVoiceFlagOf 가 돌려준 값을 길에, sw(주소 표지에서 읽은 것만)는 감싸개에 넘긴다(검토 review-da '사' 줄)", () => {
    const fromUrl = deps({ flag: "mic", sw: "mic" });
    const out = beginTalkVoice(input(), fromUrl.deps);
    expect(out.start.path).toBe("device");
    expect(out.sw).toBe("mic");
    // 기기 저장소 표지(나갔다 다시 연 쪽)는 길만 바꾸고 sw 는 싣지 않는다
    const fromStore = deps({ flag: "name" });
    const stored = beginTalkVoice(input(), fromStore.deps);
    expect(stored.start.path).toBe("device");
    expect(stored.sw).toBeNull();
  });

  it("AC-31g 기기 음성을 부른 문서가 그 세션 쪽을 처음 그리면 새로 불러오기 한 번(사슬 없음), 같은 세션의 두 번째 그림은 하지 않고 다른 세션 쪽을 처음 그리면 다시 한 번", () => {
    const d = deps();
    d.calls.push("device-voice");
    expect(beginTalkVoice(input(), d.deps).start.reload).toBe(true);
    expect(d.calls.filter((c) => c === "reload")).toHaveLength(1);
    expect(beginTalkVoice(input(), d.deps).start.reload).toBe(false);
    expect(d.calls.filter((c) => c === "reload")).toHaveLength(1);
    expect(
      beginTalkVoice(input({ sessionId: "s-2" }), d.deps).start.reload,
    ).toBe(true);
    expect(d.calls.filter((c) => c === "reload")).toHaveLength(2);
  });
});

describe("길 셋의 사슬 꼴(talkVoiceChainOf)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  });
  afterEach(cleanupDevice);

  function chain(
    path: "ai" | "device" | null,
    { sw = null }: { sw?: "mic" | null } = {},
  ) {
    installDevice({ device: IPAD, recognitions: [SAID, SAID] });
    const trace: SpeechTraceEntry[] = [];
    const reloads: string[] = [];
    const doc =
      path === "ai"
        ? makeDocument(fakeEndpoint(), { openWake: false })
        : undefined;
    const built = talkVoiceChainOf({
      path,
      doc,
      sessionId: "s-1",
      speech,
      ttsSettings: ttsClient,
      sw,
      onTrace: (e) => trace.push(e),
      switcherOf: (sessionId) =>
        createIosSwitch({
          sessionId,
          store: {
            getItem: () => null,
            setItem: () => {},
            removeItem: () => {},
          },
          reload: (search) => reloads.push(search),
        }),
    });
    return { built, trace, reloads };
  }
  const notes = (trace: SpeechTraceEntry[]) =>
    trace.flatMap((e) => (e.kind === "voice-note" ? [e.tv] : []));

  it("AC-31a · AC-31f ai 길은 바꿈 관리자 · 범위 안 감싸개를 놓고 층의 started 를 tts.ios_open_wait_ms 까지 미루며, 첫 누름은 기기 음성 0 · 진짜 앞에 voice-note(p ai)", async () => {
    const { built, trace } = chain("ai");
    expect(built.switcher).toBeDefined();
    expect(built.startedOnAudio).toEqual({ waitMs: ttsClient.iosOpenWaitMs });
    expect(built.port).not.toBe(built.created);
    built.port.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(50);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(fakeAudio().contexts).toBe(1);
    const handle = built.port.listen(RULE, {});
    await vi.advanceTimersByTimeAsync(LISTEN_MS);
    expect((await handle.outcome).kind).toBe("result");
    expect(notes(trace).map((tv) => tv.p)).toEqual(["ai"]);
    expect(built.switcher?.state().why).toBeNull();
  });

  it("AC-31h · AC-31i device 길은 문서 단위 객체 없이 감싸개(device)만 놓아 첫 진짜에만 sw 를 싣고, 층의 started 는 지금처럼(미루지 않음)", async () => {
    const { built, trace } = chain("device", { sw: "mic" });
    expect(built.switcher).toBeDefined();
    expect(built.startedOnAudio).toBeUndefined();
    built.port.unlockFromGesture();
    for (let i = 0; i < 2; i++) {
      const handle = built.port.listen(RULE, {});
      await vi.advanceTimersByTimeAsync(LISTEN_MS);
      await handle.outcome;
    }
    expect(notes(trace)).toEqual([{ p: "device", sw: "mic" }, { p: "device" }]);
    expect(fakeAudio().contexts).toBe(0);
  });

  it("AC-N41 길이 없으면(범위 밖) 감싸개 · 바꿈 관리자 없이 음성 접점 그대로이고 voice-note 가 없다", async () => {
    const { built, trace } = chain(null);
    expect(built.switcher).toBeUndefined();
    expect(built.startedOnAudio).toBeUndefined();
    expect(built.port).toBe(built.created);
    built.port.unlockFromGesture();
    const handle = built.port.listen(RULE, {});
    await vi.advanceTimersByTimeAsync(LISTEN_MS);
    await handle.outcome;
    expect(notes(trace)).toEqual([]);
  });
});

describe("수업을 열 때 미리 받는 짧은 말(talkShortPrefetchOf)", () => {
  const lines = {
    again: [
      { en: "Okay, it's your turn.", ko: "" },
      { en: "Okay, let's try it.", ko: "" },
    ],
    mic: [
      { en: "Oops! Let me turn it on.", ko: "" },
      { en: "Oops! It's not on.", ko: "" },
    ],
  };
  it("AC-31f 범위 안(ai)은 두 자리 목록 전부를 미리 받아 층이 돌려 고른 짧은 말이 걸린 것 없는 줄(plain 계기)이 되지 않게 하고, 범위 밖 · 바뀐 수업은 지금처럼 자리마다 첫 줄이다", () => {
    expect(talkShortPrefetchOf(lines, "ai")).toEqual([
      "Okay, it's your turn.",
      "Okay, let's try it.",
      "Oops! Let me turn it on.",
      "Oops! It's not on.",
    ]);
    for (const path of [null, "device"] as const)
      expect(talkShortPrefetchOf(lines, path)).toEqual([
        "Okay, it's your turn.",
        "Oops! Let me turn it on.",
      ]);
    expect(talkShortPrefetchOf({ again: [], mic: [] }, "ai")).toEqual([]);
  });
});

describe("바뀐 수업의 이어짐 안내 아래 무음 모드 한 줄(voiceSwitchNoteOf)", () => {
  it("AC-31h 바뀐 수업(p device)에서 speech.deaf_skip_after 이어짐 안내(대화 차례 · 쪽지 · 정리)일 때만 참이고, 범위 안 · 범위 밖 · 다른 안내는 거짓이다", () => {
    expect(voiceSwitchNoteOf(CHILD_TURN_TEXT.micDeafStuck, true)).toBe(true);
    expect(voiceSwitchNoteOf(CHILD_TURN_TEXT.micDeafSkip, true)).toBe(true);
    expect(voiceSwitchNoteOf(CHILD_TURN_TEXT.micDeafStuck, false)).toBe(false);
    expect(voiceSwitchNoteOf(CHILD_TURN_TEXT.micDeafSkip, false)).toBe(false);
    for (const other of [
      CHILD_TURN_TEXT.micDeaf,
      CHILD_TURN_TEXT.notHeard,
      "",
      undefined,
    ])
      expect(voiceSwitchNoteOf(other, true)).toBe(false);
  });
});
