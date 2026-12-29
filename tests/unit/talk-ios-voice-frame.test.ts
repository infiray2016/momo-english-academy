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
  followListenOf,
  lessonWrapFollowOf,
} from "@/components/conversation/follow-along";
import {
  beginTalkVoice,
  closedWrapStageOf,
  lessonCloseActionOf,
  lessonResumableOf,
  switchHeldSpeech,
  type TalkFrameDoc,
  talkLeadOf,
  talkOpenWhyOf,
  talkShortPrefetchOf,
  talkStopHoldOf,
  talkSwitchHoldsOf,
  talkVoiceChainOf,
  talkVoiceStartOf,
} from "@/components/conversation/talk-frame";
import { greetOptionsOf } from "@/components/teacher/teacher-choice";
import { discardSettingsFrom } from "@/core/speech/discard-settings";
import type { EndRule } from "@/core/speech/listen";
import type { RecognitionRun } from "@/core/speech/script";
import { withIosUnheard } from "@/core/tts/ios-voice";
import type { TtsMode } from "@/core/tts/settings";
import type { VoiceNoteEvent } from "@/core/tts/voice-note";
import {
  MIC_NOTICE_KEY,
  MIC_STATE_KEY,
  markMicNoticeSeen,
  markMicUnavailable,
  micUsedBefore,
} from "@/lib/mic-state";
import {
  type DiscardSoundLine,
  discardLayerFor,
} from "@/lib/speech/discard-layer";
import { createListenLog } from "@/lib/speech/listen-log";
import type {
  SpeakOutcome,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import { ttsGate } from "@/lib/tts/gate";
import { createIosSwitch } from "@/lib/tts/ios-voice";
import {
  lessonRestCloseLineOf,
  lessonWrapLinesOf,
} from "@/server/conversation/lesson-turn";
import { testSettingValues } from "../fixtures/settings";
import {
  cleanupDevice,
  fakeAudio,
  fakeEndpoint,
  fakeSpeech,
  IPAD,
  installDevice,
  makeDocument,
  scopeChain,
  speech,
  ttsClient,
  ttsKeepClient,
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
/** 소리를 받지 못하는 버림(audiostart 가 speech.discard_live_as_ms 안). */
const DEAD_DISCARD: RecognitionRun = {
  events: [
    { at: 5, type: "start" },
    { at: 12, type: "audiostart" },
  ],
  onStop: [{ at: 20, type: "end" }],
};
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

/** 범위 설정(all · iPad · 버림 켬)의 깨끗한 문서 · 이야기 방식 수업 입력. 덮어쓸 칸만 넘긴다. */
function scopeInput(
  over: Partial<Parameters<typeof talkVoiceStartOf>[0]> = {},
): Parameters<typeof talkVoiceStartOf>[0] {
  return {
    tts: ttsOf("all"),
    verdict: IPAD_VERDICT,
    discardMode: "ios",
    layerPlaced: true,
    lead: "chat",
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
        flag: "length",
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
    lead: "chat",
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
    const fromStore = deps({ flag: "length" });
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

describe("끝까지 AI 음성일 때의 처음(tts.keep_ai 참 — 13절 C363)", () => {
  const keepTts = (extra: { on?: boolean; resting?: boolean } = {}) => ({
    ...ttsOf("all", extra),
    settings: { ...ttsKeepClient, mode: "all" as const },
  });
  function open(
    read: { flag?: "resting"; sw?: "resting" | "mic" | "ctx" },
    doc: TalkFrameDoc = { framed: new Set(), ai: false },
  ) {
    const dropped = vi.fn();
    const asked: boolean[] = [];
    const out = beginTalkVoice(
      {
        sessionId: "s-1",
        tts: keepTts(),
        verdict: IPAD_VERDICT,
        discardMode: "ios",
        layerPlaced: true,
        lead: "chat",
      },
      {
        flagOf: (_id, keep) => {
          asked.push(keep);
          return { flag: read.flag ?? null, sw: read.sw ?? null };
        },
        deviceVoiceCalled: () => false,
        docLeaving: () => false,
        markScopeTalk: () => {},
        reload: () => {},
        dropVoiceParam: dropped,
        frameDoc: doc,
      },
    );
    return { out, dropped, asked, doc };
  }

  it("AC-31n 못 들어서(mic) · 소리 출력 때문에(ctx) 새로 불러온 쪽도 범위 안(ai)이고, 까닭은 감싸개에 넘긴다", () => {
    for (const sw of ["mic", "ctx"] as const) {
      const { out, dropped, asked } = open({ sw });
      expect(asked).toEqual([true]);
      expect(out.start.path).toBe("ai");
      expect(out.sw).toBe(sw);
      expect(dropped).not.toHaveBeenCalled();
    }
  });

  it("AC-31l 쉬는 중(resting)으로 새로 불러온 쪽은 기기 음성이고 주소의 표지를 지운다. 같은 문서에서 다시 그려도 기기 음성이고, 새 문서는 AI 음성이다", () => {
    const first = open({ flag: "resting", sw: "resting" });
    expect(first.out.start.path).toBe("device");
    expect(first.dropped).toHaveBeenCalledTimes(1);
    const again = open({}, first.doc);
    expect(again.out.start.path).toBe("device");
    expect(again.dropped).not.toHaveBeenCalled();
    expect(open({}).out.start.path).toBe("ai");
  });

  it("AC-31q 기기 음성으로 연 까닭: 쉬는 중 → AI 음성 없음 → 이야기 방식 아님 → 층 없음 → 이 문서가 기기 음성을 부름. AI 음성을 쓰지 않는 설정이면 없음", () => {
    const why = (over: Partial<Parameters<typeof talkOpenWhyOf>[0]>) =>
      talkOpenWhyOf({
        tts: keepTts(),
        verdict: IPAD_VERDICT,
        flag: null,
        lead: "chat",
        layerPlaced: true,
        ...over,
      });
    expect(why({ tts: keepTts({ resting: true, on: false }) })).toBe("resting");
    expect(why({ flag: "resting" })).toBe("resting");
    expect(why({ tts: keepTts({ on: false }), lead: "other" })).toBe(
      "no_voice",
    );
    expect(why({ lead: "other", layerPlaced: false })).toBe("lead");
    expect(why({ layerPlaced: false })).toBe("no_layer");
    expect(why({})).toBe("device_called");
    expect(why({ tts: ttsOf("non_ios") })).toBeNull();
  });
});

describe("선생님 고르기 그림 뒤의 길(13절 C264 — 방식이 정해지기 전 · 뒤)", () => {
  function run(lead: "chat" | "other") {
    const calls: string[] = [];
    const doc: TalkFrameDoc = { framed: new Set(), ai: false };
    const deps = {
      flagOf: () => ({ flag: null, sw: null }),
      deviceVoiceCalled: () => false,
      docLeaving: () => false,
      markScopeTalk: () => calls.push("mark"),
      reload: () => calls.push("reload"),
      frameDoc: doc,
    };
    const base = {
      sessionId: "s-1",
      tts: ttsOf("all"),
      verdict: IPAD_VERDICT,
      discardMode: "ios" as const,
      layerPlaced: true,
    };
    // 선생님을 고르는 그림(시작 스냅숏 전 — 방식 모름) → 고른 뒤 판이 바뀌어 다시 그림(방식이 정해짐)
    const choosing = beginTalkVoice({ ...base, lead: null }, deps);
    const chosen = beginTalkVoice({ ...base, lead }, deps);
    return { choosing, chosen, reloads: calls.filter((c) => c === "reload") };
  }

  it("AC-31a · AC-31g 선생님을 고르는 그림은 고치기 전처럼 범위 안(ai)이고, 고른 뒤 이야기 방식 수업이면 새로 불러오기 0 · 그대로 범위 안이다", () => {
    const { choosing, chosen, reloads } = run("chat");
    expect(choosing.start.path).toBe("ai");
    expect(chosen.start).toEqual({
      scopeTalk: true,
      reload: false,
      path: "ai",
      ttsDoc: true,
    });
    expect(reloads).toEqual([]);
  });

  it("AC-31g 고른 뒤 이야기 방식이 아닌 수업이면 같은 문서에서 범위 안이 아니게 되어 한 번 새로 불러온다(받아들인 대가 — 처음 선생님을 고르는 수업만)", () => {
    const { chosen, reloads } = run("other");
    expect(chosen.start).toEqual({
      scopeTalk: true,
      reload: true,
      path: null,
      ttsDoc: false,
    });
    expect(reloads).toHaveLength(1);
  });
});

describe("길 셋의 사슬 꼴(talkVoiceChainOf)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  });
  afterEach(cleanupDevice);

  function chain(
    path: "ai" | "device" | null,
    {
      sw = null,
      lead = "chat",
      closed = false,
      recognitions = [SAID, SAID],
      onStuck,
      keep = false,
    }: {
      keep?: boolean;
      sw?: "mic" | null;
      lead?: "chat" | "other" | null;
      closed?: boolean;
      recognitions?: RecognitionRun[];
      onStuck?: () => void;
    } = {},
  ) {
    installDevice({ device: IPAD, recognitions });
    const trace: SpeechTraceEntry[] = [];
    const reloads: string[] = [];
    const voice: VoiceNoteEvent[] = [];
    const doc =
      path === "ai"
        ? makeDocument(fakeEndpoint(), { openWake: false })
        : undefined;
    const built = talkVoiceChainOf({
      path,
      doc,
      sessionId: "s-1",
      speech,
      ttsSettings: keep ? ttsKeepClient : ttsClient,
      sw,
      lead,
      closed,
      onTrace: (e) => trace.push(e),
      onVoice: (n) => voice.push(n),
      ...(onStuck === undefined ? {} : { onStuck }),
      switcherOf: (sessionId) =>
        createIosSwitch({
          sessionId,
          store: {
            getItem: () => null,
            setItem: () => {},
            removeItem: () => {},
          },
          reload: (search) => reloads.push(search),
          keep,
        }),
    });
    return { built, trace, reloads, voice };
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

  it("AC-31a 선생님을 고르는 그림(방식 모름)의 길은 범위 안(ai)이라, 범위 안 사슬에서 '인사 듣기'는 받은 소리(Web Audio)로 읽히고 기기 음성(speak · cancel)은 0 이다", async () => {
    expect(talkVoiceStartOf(scopeInput({ lead: null })).path).toBe("ai");
    const scope = scopeChain();
    const greeting = "Hi! I'm Mina. Nice to meet you!";
    const options = greetOptionsOf(
      {
        key: "mina",
        greetingEn: greeting,
        voice: { pitch: 1, prefer: [] },
      } as never,
      1,
      true,
    );
    scope.gate.unlockFromGesture();
    const said = scope.gate.speak(greeting, options);
    await vi.advanceTimersByTimeAsync(LISTEN_MS);
    await said;
    expect(scope.endpoint.bodies.map((b) => b.text)).toContain(greeting);
    expect(fakeAudio().starts.length).toBeGreaterThan(0);
    expect(fakeSpeech().spoken).toEqual([]);
    expect(scope.synth.speak).not.toHaveBeenCalled();
    expect(scope.synth.cancel).not.toHaveBeenCalled();
  });

  it("AC-31f 첫 인사 앞의 버림(13절 C267)은 길이 ai 이고 방식을 아는 수업에만 켜진다 — 바뀐 수업 · 범위 밖 · 선생님을 고르는 그림은 끔", () => {
    expect(chain("ai").built.firstDiscard).toEqual({
      when: micUsedBefore,
      waitMs: ttsClient.iosOpenWaitMs,
    });
    cleanupDevice();
    for (const [path, lead] of [
      ["device", "chat"],
      [null, "chat"],
      [null, "other"],
      ["ai", null],
    ] as const) {
      expect(
        chain(path, { lead }).built.firstDiscard,
        `${path} · ${lead}`,
      ).toBeUndefined();
      cleanupDevice();
    }
    // 닫힌 수업을 다시 열면 정리만 보이므로 '시작!'에 마이크를 열지 않는다
    expect(chain("ai", { closed: true }).built.firstDiscard).toBeUndefined();
  });

  it("AC-31f 첫 인사 앞의 버림을 켜면 범위 안 사슬에서 '시작!' 누름이 인식 start 를 부르고, 그 버림이 소리를 받지 못하면 첫 인사가 그 안에서 Web Audio 로 읽힌다(기기 음성 0)", async () => {
    installDevice({ device: IPAD, recognitions: [DEAD_DISCARD] });
    const doc = makeDocument(fakeEndpoint(), { openWake: false });
    const trace: SpeechTraceEntry[] = [];
    const onTrace = (e: SpeechTraceEntry) => trace.push(e);
    const built = talkVoiceChainOf({
      path: "ai",
      doc,
      sessionId: "s-1",
      speech,
      ttsSettings: ttsClient,
      sw: null,
      lead: "chat",
      onTrace,
    });
    const line: DiscardSoundLine = { text: "Okay.", sound: "short" };
    const layer = discardLayerFor(built.port, {
      discard: discardSettingsFrom((key) => testSettingValues()[key]),
      speech,
      verdict: built.created.device(),
      fallbackLines: { again: line, mic: line },
      onTrace,
      firstDiscard: { when: () => true, waitMs: ttsClient.iosOpenWaitMs },
    });
    if (layer === null) throw new Error("층이 없다");
    const starts = () =>
      trace.filter((e) => e.kind === "discard-call" && e.call === "start");
    layer.port.unlockFromGesture();
    expect(starts()).toHaveLength(1);
    const key = greetOptionsOf(
      {
        key: "mina",
        greetingEn: "Hello!",
        voice: { pitch: 1, prefer: [] },
      } as never,
      1,
      true,
    );
    const gate = ttsGate(layer.port, {
      document: doc,
      settings: ttsClient,
      teacherKey: "mina",
      verdict: built.created.device(),
      speech,
      sessionId: "s-1",
    });
    const said = gate.speak("Hello!", key);
    await vi.advanceTimersByTimeAsync(LISTEN_MS);
    expect((await said).kind).toBe("ended");
    expect(fakeAudio().starts.length).toBeGreaterThan(0);
    const audioAt = trace.find(
      (e) => e.kind === "discard-event" && e.event.type === "audiostart",
    )?.at;
    const soundAt = trace.find(
      (e) => e.kind === "speak-event" && e.type === "start",
    )?.at;
    expect(audioAt).toBeDefined();
    expect(soundAt).toBeGreaterThanOrEqual(audioAt ?? Infinity);
    expect(fakeSpeech().spoken).toEqual([]);
    layer.dispose();
  });

  /** iPad WebKit 의 죽은 진짜: audiostart 만 빨리 오고, 앱이 멈추면 'No speech detected'(12-23 밤의 꼴 — 13절 C292). */
  const SILENT: RecognitionRun = {
    events: [
      { at: 5, type: "start" },
      { at: 12, type: "audiostart" },
    ],
    onStop: [
      {
        at: 10,
        type: "error",
        error: "aborted",
        message: "No speech detected",
      },
      { at: 20, type: "end" },
    ],
  };
  const LONG_PRESS_MS = speech.deafButtonMinMs + 1000;
  async function pressed(
    built: ReturnType<typeof chain>["built"],
    ms: number,
    rule: EndRule = RULE,
  ) {
    const handle = built.port.listen(rule, {});
    await vi.advanceTimersByTimeAsync(ms);
    handle.press();
    await vi.advanceTimersByTimeAsync(200);
    return handle.outcome;
  }

  it("C292 ai 길의 실제 음성 접점: 단추로 끝낸 긴 무음 셋(둘째는 한국어 듣기)이 셈 → 회복 → 바꿈(mic)이고, 사이의 짧은 누름은 세지 않는다. 듣기 요약에 셈 · 단계가 남는다", async () => {
    const { built, trace, reloads } = chain("ai", { recognitions: [SILENT] });
    built.port.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(50);
    const first = await pressed(built, LONG_PRESS_MS);
    expect(first).toMatchObject({ kind: "error", code: "no-speech" });
    expect((await pressed(built, 227)).kind).toBe("error");
    const ko = await pressed(built, LONG_PRESS_MS, { ...RULE, lang: "ko-KR" });
    expect(ko.kind).toBe("deaf");
    expect(built.switcher?.state().why).toBeNull();
    expect((await pressed(built, LONG_PRESS_MS)).kind).toBe("deaf");
    expect(reloads).toEqual(["?voice=mic"]);
    const log = createListenLog();
    for (const e of trace) log.record(e);
    const out = log.take();
    expect(out.map((e) => [e.by, e.tv?.dn, e.tv?.dr])).toEqual([
      ["button", 1, undefined],
      ["button", undefined, undefined],
      ["button", 2, "recover"],
      ["button", 3, "switch"],
    ]);
    expect(out[2]?.lg).toBe("ko-KR");
  });

  it("C292 바뀐 수업에서도 못 들은 듣기(띠 감지 · 단추로 끝낸 긴 무음)가 speech.deaf_skip_after 번 이어지면 onStuck 을 한 번 부르고 마지막 듣기의 단계가 guide 다. ai 길은 부르지 않는다", async () => {
    const onStuck = vi.fn();
    const { built, trace } = chain("device", {
      sw: "mic",
      recognitions: [SILENT],
      onStuck,
    });
    for (let i = 1; i <= speech.deafSkipAfter; i += 1) {
      expect(onStuck).not.toHaveBeenCalled();
      const handle = built.port.listen(RULE, {});
      await vi.advanceTimersByTimeAsync(
        RULE.deaf ? RULE.deaf.silenceMs * 3 : 0,
      );
      expect((await handle.outcome).kind).toBe("deaf");
    }
    expect(onStuck).toHaveBeenCalledTimes(1);
    const log = createListenLog();
    for (const e of trace) log.record(e);
    const out = log.take();
    expect(out[0]?.tv).toEqual({
      p: "device",
      sw: "mic",
      dn: 1,
      dr: "recover",
    });
    expect(out.at(-1)?.tv).toEqual({
      p: "device",
      dn: speech.deafSkipAfter,
      dr: "guide",
    });
  });

  it("C292 따라 말하기(짧은 준비 · 정리): 첫 긴 무음은 unheard(실패로 세지 않음), 둘째는 deaf, 짧은 누름은 지금처럼 말소리 없음이다", async () => {
    const { built } = chain("ai", { recognitions: [SILENT] });
    built.port.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(50);
    expect(followListenOf(await pressed(built, LONG_PRESS_MS))).toEqual({
      kind: "unheard",
    });
    expect(followListenOf(await pressed(built, 227))).toEqual({
      kind: "event",
      event: { type: "error", code: "no-speech" },
    });
    expect(followListenOf(await pressed(built, LONG_PRESS_MS))).toEqual({
      kind: "deaf",
    });
  });

  it("C292 따라 말하기: 안내가 뜨는 듣기(guide)는 stuck 이다 — 건너뜀 저장 · 회복 없이 멈춘다", async () => {
    const { built } = chain("device", { sw: "mic", recognitions: [SILENT] });
    const kinds: string[] = [];
    for (let i = 1; i <= speech.deafSkipAfter; i += 1) {
      const handle = built.port.listen(RULE, {});
      await vi.advanceTimersByTimeAsync(
        RULE.deaf ? RULE.deaf.silenceMs * 3 : 0,
      );
      kinds.push(followListenOf(await handle.outcome).kind);
    }
    expect(kinds.at(-1)).toBe("stuck");
    expect(kinds.slice(0, -1).every((k) => k === "deaf")).toBe(true);
  });

  it("AC-31n · AC-31o tts.keep_ai 참의 실제 음성 접점: 긴 무음 셋이면 AI 음성인 채로 한 번 새로 불러오고, 그렇게 연 쪽에서 또 셋이면 안내만 보인다", async () => {
    const first = chain("ai", { recognitions: [SILENT], keep: true });
    first.built.port.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(50);
    for (let i = 0; i < ttsKeepClient.iosSwitchAfter; i += 1)
      await pressed(first.built, LONG_PRESS_MS);
    expect(first.reloads).toEqual(["?voice=mic"]);
    expect(first.voice.map((v) => [v.did, v.why])).toEqual([["reload", "mic"]]);
    cleanupDevice();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });

    const onStuck = vi.fn();
    const next = chain("ai", {
      recognitions: [SILENT],
      keep: true,
      sw: "mic",
      onStuck,
    });
    next.built.port.unlockFromGesture();
    await vi.advanceTimersByTimeAsync(50);
    const kinds: string[] = [];
    for (let i = 0; i < ttsKeepClient.iosSwitchAfter; i += 1)
      kinds.push(followListenOf(await pressed(next.built, LONG_PRESS_MS)).kind);
    expect(kinds).toEqual(["unheard", "deaf", "stuck"]);
    expect(onStuck).toHaveBeenCalledTimes(1);
    expect(next.reloads).toEqual([]);
    expect(next.voice.map((v) => v.did)).toEqual(["guide"]);
    expect(notes(next.trace)[0]).toMatchObject({ p: "ai", sw: "mic" });
    expect(fakeSpeech().spoken).toEqual([]);
  });

  it("AC-31m 따라 말하기: 소리 출력이 깨지 않아 열지 못한 듣기는 press 다 — 실패 · 회복으로 세지 않고 다음 누름을 기다린다", () => {
    expect(
      followListenOf(
        withIosUnheard(
          { kind: "deaf", audiostartMs: 0, retries: 0 },
          { n: 1, stage: "press" },
        ),
      ),
    ).toEqual({ kind: "press" });
  });

  it("C292 감싸개가 없는 수업의 따라 말하기 듣기는 지금 그대로다(말소리 없음 · 마이크 안 잡힘 · 멈춤)", () => {
    expect(
      followListenOf({ kind: "deaf", audiostartMs: 5, retries: 0 }),
    ).toEqual({ kind: "deaf" });
    expect(
      followListenOf({ kind: "interrupted", reason: "leave", partialText: "" }),
    ).toEqual({ kind: "none" });
    expect(
      followListenOf({
        kind: "error",
        code: "no-speech",
        group: "retry",
        partialText: "",
      }),
    ).toEqual({
      kind: "event",
      event: { type: "error", code: "no-speech" },
    });
  });

  it("C292 안내의 '이어서 할 수 있어요'는 참여 완료 전에만 참이다", () => {
    const talk = {
      stage: "talk",
      segment: "talk",
      closingAsked: false,
      choice: null,
    } as const;
    expect(lessonResumableOf(talk)).toBe(true);
    expect(lessonResumableOf({ ...talk, segment: "prep" })).toBe(true);
    // 마무리 제안은 참여 완료가 아니고, 마무리 물음은 답해야 참여 완료다
    expect(lessonResumableOf({ ...talk, choice: "suggestion" })).toBe(true);
    const asked = { ...talk, closingAsked: true } as const;
    expect(lessonResumableOf({ ...asked, choice: "closing" })).toBe(true);
    expect(lessonResumableOf(asked)).toBe(false);
    expect(lessonResumableOf({ ...asked, segment: "more_talk" })).toBe(false);
    // 정리 토막 · 정리 화면(닫힌 수업)
    expect(lessonResumableOf({ ...talk, segment: "wrap_up" })).toBe(false);
    expect(lessonResumableOf({ ...talk, stage: "wrap" })).toBe(false);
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

describe("첫 인사 앞의 버림을 켜는 기기(micUsedBefore — 13절 C267)", () => {
  afterEach(cleanupDevice);

  it("AC-31f 첫 마이크 안내를 아직 보지 않았거나 '쓸 수 없음'이 남은 기기는 거짓, 안내를 지났고 쓸 수 있으면 참이다", () => {
    const stored = new Map<string, string>();
    installDevice({ device: IPAD, recognitions: [] });
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, v),
      removeItem: (k: string) => stored.delete(k),
    });
    expect(micUsedBefore()).toBe(false);
    markMicNoticeSeen();
    expect([...stored.keys()]).toEqual([MIC_NOTICE_KEY]);
    expect(micUsedBefore()).toBe(true);
    markMicUnavailable("not-allowed");
    expect(stored.has(MIC_STATE_KEY)).toBe(true);
    expect(micUsedBefore()).toBe(false);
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

// ── 고침 1(13절 C264 · 검토 review-sa I-1 · I-2 · M-1) ──

describe("수업의 방식으로 좁힌 범위(talkLeadOf · talkVoiceStartOf 의 lead — 13절 C264)", () => {
  it("AC-31a 틀이 읽는 수업의 방식: 서버가 실은 이야기 방식 표지(chat)가 있으면 chat, 없으면 other, 선생님을 고르는 중(시작 스냅숏 전 — 표지 없음)이면 모름(null)이다", () => {
    expect(talkLeadOf({ chat: true, step: { kind: "child" } })).toBe("chat");
    expect(talkLeadOf({ chat: true, step: { kind: "advance" } })).toBe("chat");
    expect(talkLeadOf({ step: { kind: "child" } })).toBe("other");
    expect(talkLeadOf({ step: { kind: "advance" } })).toBe("other");
    expect(talkLeadOf({ step: { kind: "closed" } })).toBe("other");
    expect(talkLeadOf({ step: { kind: "choose_teacher" } })).toBeNull();
  });

  it("AC-31a 이야기 방식이 아닌 수업(other)은 범위 설정이어도 길이 없고(지금 iPad 동작) 기기 음성을 부른 문서에서 처음 그려도 새로 불러오지 않으며, 범위 설정 표지(떠날 때 새로 불러오기)는 그대로 선다", () => {
    for (const marks of [
      CLEAN,
      { ...CLEAN, deviceVoiceCalled: true },
      { ...CLEAN, deviceVoiceCalled: true, firstFrame: false },
    ])
      expect(talkVoiceStartOf(scopeInput({ lead: "other", marks }))).toEqual({
        scopeTalk: true,
        reload: false,
        path: null,
        ttsDoc: true,
      });
    // 표지가 있어도(이야기 방식이 아닌 수업은 바뀔 길이 없다) 길은 없다
    expect(
      talkVoiceStartOf(scopeInput({ lead: "other", flag: "length" })).path,
    ).toBeNull();
    // 범위 밖은 방식과 상관없이 지금 그대로
    expect(
      talkVoiceStartOf(scopeInput({ lead: "other", tts: ttsOf("non_ios") })),
    ).toEqual({ scopeTalk: false, reload: false, path: null, ttsDoc: true });
  });

  it("AC-31g 같은 문서에서 범위 안 사슬을 지은 뒤(방식을 모르는 선생님 고르기 그림) 이야기 방식이 아닌 수업을 그리면 새로 불러오기로만 바꾸고(한 문서에서 섞지 않음), 새 문서에서는 되풀이하지 않는다", () => {
    const made = { ...CLEAN, aiMade: true, firstFrame: false };
    expect(
      talkVoiceStartOf(scopeInput({ lead: "other", marks: made })),
    ).toEqual({ scopeTalk: true, reload: true, path: null, ttsDoc: false });
    // 새로 불러온 문서(모듈 표지가 비고 기기 음성도 부르지 않음)
    expect(talkVoiceStartOf(scopeInput({ lead: "other" })).reload).toBe(false);
  });

  it("AC-31a 방식을 모르는 그림(선생님을 고르는 중 — 시작 스냅숏 전)은 고치기 전과 같다", () => {
    for (const over of [
      {},
      { marks: { ...CLEAN, deviceVoiceCalled: true } },
      { flag: "mic" as const },
      { tts: ttsOf("all", { resting: true }) },
    ])
      expect(talkVoiceStartOf(scopeInput({ ...over, lead: null }))).toEqual(
        talkVoiceStartOf(scopeInput({ ...over, lead: "chat" })),
      );
  });

  it("AC-31g 이야기 방식이 아닌 수업을 그릴 때도 범위 설정이면 markScopeTalk 를 세우고, 기기 음성을 부른 문서여도 새로 불러오지 않는다(beginTalkVoice)", () => {
    const calls: string[] = ["device-voice"];
    const doc: TalkFrameDoc = { framed: new Set(), ai: false };
    const out = beginTalkVoice(
      {
        sessionId: "s-1",
        tts: ttsOf("all"),
        verdict: IPAD_VERDICT,
        discardMode: "ios",
        layerPlaced: true,
        lead: "other",
      },
      {
        flagOf: () => ({ flag: null, sw: null }),
        deviceVoiceCalled: () => calls.includes("device-voice"),
        docLeaving: () => false,
        markScopeTalk: () => calls.push("mark"),
        reload: () => calls.push("reload"),
        frameDoc: doc,
      },
    );
    expect(out.start).toEqual({
      scopeTalk: true,
      reload: false,
      path: null,
      ttsDoc: true,
    });
    expect(calls).toEqual(["device-voice", "mark"]);
    expect(doc.ai).toBe(false);
  });
});

describe("이야기 방식 수업의 마무리 단계에는 진짜 듣기가 없다(13절 C258 FR-4 — C264 의 전제)", () => {
  const card = {
    todayWords: [{ word: "duck" }],
    closingLines: [{ en: "Bye!", ko: "안녕!" }],
    farewell: { en: "Bye, {name}! See you soon.", ko: "안녕!" },
  };
  const stateOf = (start: { leadMode?: "chat" } | null) =>
    ({
      rows: [],
      card,
      spec: { koMeaning: false },
      lemmaOf: (w: string) => w.toLowerCase(),
      level: 3,
      start,
    }) as unknown as Parameters<typeof lessonRestCloseLineOf>[0];

  it("AC-31f 범위 안 길(ai)은 이야기 방식 수업에만 서고, 그 수업의 정리 줄(그만하기 · 마무리 자료 · 쉬는 중 닫기)은 되짚을 말이 없어 정리 따라 말하기(마무리 단계에서 진짜를 여는 자리)가 없다 — 끝인사부터다. 다른 방식(1 ~ 3단계)은 되짚을 말 따라 말하기가 있어 범위 밖이다", () => {
    expect(talkVoiceStartOf(scopeInput({ lead: "chat" })).path).toBe("ai");
    expect(talkVoiceStartOf(scopeInput({ lead: "other" })).path).toBeNull();
    const chat = stateOf({ leadMode: "chat" });
    // 마무리 자료 · 그만하기의 정리 줄
    expect(lessonWrapLinesOf(chat)).toEqual([]);
    expect(lessonWrapFollowOf(lessonWrapLinesOf(chat), true)).toBeNull();
    // 쉬는 중 닫기 · 닫힌 채 열기: 표지 farewellOnly 로 끝인사부터(정리 줄 없음)
    const rest = lessonRestCloseLineOf(chat);
    expect(rest.lines).toEqual([]);
    expect(rest.farewellOnly).toBe(true);
    expect(lessonCloseActionOf(rest)).toBe("wrap");
    expect(closedWrapStageOf({ farewellOnly: true } as never)).toBe("wrap");
    // 다른 방식은 되짚을 말을 따라 말한다(1 ~ 3단계 — 진짜를 연다)
    const other = stateOf(null);
    expect(lessonWrapLinesOf(other).length).toBeGreaterThan(0);
    expect(lessonWrapFollowOf(lessonWrapLinesOf(other), true)).not.toBeNull();
  });
});

describe("그만하기 응답을 기다리는 동안의 서버 기다림 끝(talkStopHoldOf — 검토 review-sa I-2 · 13절 C264 (3))", () => {
  function target() {
    const calls: string[] = [];
    return {
      calls,
      of: () => ({
        serverWait: (on: boolean) => {
          calls.push(`serverWait:${on}`);
        },
      }),
    };
  }

  it("AC-31h 그만하기를 기다리지 않으면 서버 기다림 끝을 곧바로 관리자에 넘긴다(관리자가 없으면 아무 일도 없다)", () => {
    const t = target();
    const hold = talkStopHoldOf(t.of);
    hold.done();
    expect(t.calls).toEqual(["serverWait:false"]);
    expect(() => talkStopHoldOf(() => undefined).done()).not.toThrow();
  });

  it("AC-31h 그만하기를 기다리는 동안 온 턴의 끝(끝 줄 · submit 끝)은 넘기지 않고, 그만하기가 받아들여지면(떠남 — closing · dispose 차례) 끝내 넘기지 않는다", () => {
    const t = target();
    const hold = talkStopHoldOf(t.of);
    hold.begin();
    hold.done();
    hold.done();
    expect(t.calls).toEqual([]);
    hold.settle({ accepted: true, turnInFlight: false });
    expect(t.calls).toEqual([]);
    // 떠난 뒤가 아닌 다음 턴부터는 다시 곧바로
    hold.done();
    expect(t.calls).toEqual(["serverWait:false"]);
  });

  it("AC-31h 확인 쪽지 · 실패로 돌아오면 진행 중 턴이 없을 때 관리자에 한 번 넘기고, 진행 중 턴이 있으면 넘기지 않아 그 턴의 끝이 넘긴다", () => {
    const back = target();
    const hold = talkStopHoldOf(back.of);
    hold.begin();
    hold.done();
    hold.settle({ accepted: false, turnInFlight: false });
    expect(back.calls).toEqual(["serverWait:false"]);

    const busy = target();
    const held = talkStopHoldOf(busy.of);
    held.begin();
    held.settle({ accepted: false, turnInFlight: true });
    expect(busy.calls).toEqual([]);
    held.done();
    expect(busy.calls).toEqual(["serverWait:false"]);
  });

  it("AC-31h 관리자와 함께: 서버 턴 동안 걸린 바꿈은 그만하기를 기다리는 사이 끝 줄이 와도 새로 불러오지 않고, 받아들여지면 거두어 끝내 불러오지 않으며, 확인 쪽지로 돌아오면 그때 한 번 새로 불러온다", () => {
    const run = (accepted: boolean) => {
      const reloads: string[] = [];
      const switcher = createIosSwitch({
        sessionId: "s-1",
        store: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        reload: (search) => reloads.push(search),
      });
      const hold = talkStopHoldOf(() => switcher);
      switcher.serverWait(true);
      switcher.trigger("length");
      hold.begin();
      // 그만하기 응답 전에 진행 중 턴의 끝 줄(waitDone)과 submit 끝
      hold.done();
      hold.done();
      expect(reloads).toEqual([]);
      if (accepted) {
        // 받아들여진 그만하기는 떠남: closing · dispose 뒤 진행 중 요청 거둠
        switcher.closing();
        switcher.dispose();
      }
      hold.settle({ accepted, turnInFlight: false });
      return reloads;
    };
    expect(run(true)).toEqual([]);
    expect(run(false)).toHaveLength(1);
  });
});

describe("바꿈 뒤 남은 문장(talkSwitchHoldsOf · switchHeldSpeech — 검토 review-sa M-1)", () => {
  it("AC-31f 바꿈이 걸렸고 마무리 단계가 아니면 참이고, 바꿈 없음 · 마무리 단계(7-7) · 관리자 없음은 거짓이다", () => {
    expect(talkSwitchHoldsOf({ why: "length", closing: false })).toBe(true);
    expect(talkSwitchHoldsOf({ why: null, closing: false })).toBe(false);
    expect(talkSwitchHoldsOf({ why: "length", closing: true })).toBe(false);
    expect(talkSwitchHoldsOf(undefined)).toBe(false);
  });

  it("AC-31f 바꿈이 걸린 뒤의 읽기는 감싸개에 닿지 않아(합성 요청 0) 곧바로 끊김으로 끝나고, 바꿈 전 · 마무리 단계 · 관리자 없는 길은 그대로 넘긴다", async () => {
    const spoken: string[] = [];
    const done: SpeakOutcome = {
      kind: "error",
      code: "inner",
      started: false,
    };
    const inner = {
      speak: async (text: string) => {
        spoken.push(text);
        return done;
      },
      cancelSpeaking: () => {},
    } as unknown as SpeechPort;
    let state = { why: null as "length" | null, closing: false };
    const held = switchHeldSpeech(inner, { state: () => state as never });
    expect(await held.speak("Hello!")).toBe(done);
    state = { why: "length", closing: false };
    expect(await held.speak("Who do you like?")).toEqual({
      kind: "cancelled",
    });
    state = { why: "length", closing: true };
    expect(await held.speak("Bye!")).toBe(done);
    expect(spoken).toEqual(["Hello!", "Bye!"]);
    expect(switchHeldSpeech(inner, undefined)).toBe(inner);
  });
});
