// 수업 화면의 목소리 길과 사슬(iPad AI 음성 켜기 plan '회화 틀 이음' 1 ~ 3, spec 설계 1 · 6 (2) · 7, 13절 C262 · C263 · C363). 회화 틀
// (components/conversation/talk-frame)이 쓰던 것을 그대로 옮겨, 말하기 · 쓰기 세션(components/session/session-voice, 13절 C378 (2))도 같은 바탕을 쓴다.
// 이름의 talk 는 옮기기 전 그대로다. 한 문서에서 두 화면이 문서 표지(talkFrameDoc)를 함께 본다.
import type { DeviceVerdict } from "@/core/speech/device";
import type { DiscardMode } from "@/core/speech/discard-settings";
import type { SpeechSettings } from "@/core/speech/listen";
import {
  IOS_VOICE_PARAM,
  type IosSwitchWhy,
  type IosVoicePath,
  iosScopeSettingsOf,
  iosVoiceParamOf,
  iosVoicePathOf,
} from "@/core/tts/ios-voice";
import { ttsOnDevice } from "@/core/tts/mode";
import type { TtsClientSettings } from "@/core/tts/settings";
import type { VoiceNoteEvent, VoiceNoteWhy } from "@/core/tts/voice-note";
import { micUsedBefore } from "@/lib/mic-state";
import { createBrowserSpeech } from "@/lib/speech/browser";
import type {
  SpeakOutcome,
  SpeechPort,
  SpeechTraceSink,
} from "@/lib/speech/types";
import { deviceVoiceCalled, docLeaving, markScopeTalk } from "./doc-marks";
import type { TtsDocument } from "./document";
import {
  createIosSwitch,
  type IosSwitch,
  type IosSwitchState,
  iosVoicePort,
} from "./ios-voice";
import { iosVoiceFlagOf } from "./voice-mark";

/**
 * 이 문서(쪽을 불러온 뒤 새로 불러올 때까지)의 회화 틀 표지: 틀이 그린 세션 id(framed — 회화로 들어갈 때의 새로 불러오기는 그 세션 쪽을 처음
 * 그릴 때만, 판이 바뀌어 틀을 새로 그리면 아님) · 범위 안 사슬(문서 단위 객체)을 지은 적이 있는가(ai — 같은 문서에서 범위 안이 아니게 되면 새로
 * 불러오기로만) · '쉬는 중'으로 새로 불러온 세션 id(resting — tts.keep_ai 참일 때만. 주소의 표지를 지운 뒤 틀을 다시 그려도 이 문서에서는 기기
 * 음성을 잇는다, 13절 C363). 모듈 메모리라 새로 불러오면 없어진다(lib/tts/doc-marks 와 같은 뜻 — 수업 틀만 쓰는 표지라 여기 둔다).
 */
export type TalkFrameDoc = {
  framed: Set<string>;
  ai: boolean;
  resting?: string;
};
const talkFrameDoc: TalkFrameDoc = { framed: new Set(), ai: false };

/**
 * 처음 그릴 때 정한 것: scopeTalk 범위 설정(markScopeTalk 를 세움), reload 이 문서를 새로 불러옴(사슬을 짓지 않음), path 수업 길(ai 범위 안 ·
 * device 바뀐 수업 · null 지금 그대로), ttsDoc 문서 단위 객체를 판정에 맡겨도 되는가(떠나는 문서 · 바뀐 수업 · 새로 불러옴이면 거짓).
 */
export type TalkVoiceStart = Readonly<{
  scopeTalk: boolean;
  reload: boolean;
  path: IosVoicePath | null;
  ttsDoc: boolean;
}>;

/** 수업의 방식(13절 C264 — 범위 안 수업은 이야기 방식 chat 만, 그 밖 두 방식은 other). */
export type TalkLead = "chat" | "other";

/** 처음 그릴 때 읽는 세션 AI 음성 자료의 몫(쉬는 중 · 목소리 없음이어도 자료가 있으면 tts.mode 를 본다). */
type TalkVoiceTts = Readonly<{
  on: boolean;
  resting: boolean;
  settings: Pick<TtsClientSettings, "mode" | "keepAi">;
}>;

/**
 * 처음 그릴 때의 길(순수, plan '회화 틀 이음' 1 · 2 · 3). 범위 설정은 tts 자료가 있고(off 이면 없음) core/tts/ios-voice iosScopeSettingsOf 가
 * 참일 때다. 떠나는 문서(지킴 조각이 새로 불러오기를 건 문서 — docLeaving)면 AI 음성 사슬 · 문서 단위 객체 · 새로 불러오기를 만들지 않는다(검토
 * review-ba 조건 1). 범위 설정에서는 iosVoicePathOf 로 길을 정하되, 같은 문서에서 범위 안 사슬을 지은 뒤 범위 안이 아니게 되거나(검토 review-ra
 * 넘길 조건 4 · spec 설계 7 — 객체를 버리고 다시 만들지 않음), 기기 음성을 부른 문서가 그 세션 표지 없이 회화를 처음 그리면(설계 6 (2)) 새로
 * 불러온다. 범위 밖은 지금 그대로다. 이야기 방식이 아닌 수업(lead other — 13절 C264)은 범위 설정이어도 길이 없고(지금 iPad 동작) 회화로
 * 들어갈 때의 새로 불러오기도 하지 않는다. 범위 설정 표지(떠날 때 새로 불러오기)는 방식과 상관없이 세운다. 같은 문서에서 범위 안 사슬을 지은
 * 뒤라면(방식을 모르는 선생님 고르기 그림) 새로 불러오기로만 바꾼다(한 문서에서 섞지 않음, 검토 review-ra 조건 4와 같은 규칙). 방식을 모르면
 * (null) 고치기 전과 같다.
 */
export function talkVoiceStartOf({
  tts,
  verdict,
  discardMode,
  layerPlaced,
  lead,
  flag,
  marks,
}: {
  tts: TalkVoiceTts | null;
  verdict: Pick<DeviceVerdict, "name">;
  discardMode: DiscardMode;
  /** 버리는 듣기 층이 실제로 놓이는가(이 기기에서 켬 · 대비 줄 있음 — plan 어긋남 2). */
  layerPlaced: boolean;
  /** 수업의 방식(talkLeadOf — null 은 선생님을 고르는 중이라 모름). */
  lead: TalkLead | null;
  /** 그 세션의 표지 까닭(lib/tts/voice-mark iosVoiceFlagOf 의 flag). */
  flag: IosSwitchWhy | null;
  marks: {
    deviceVoiceCalled: boolean;
    leaving: boolean;
    aiMade: boolean;
    firstFrame: boolean;
  };
}): TalkVoiceStart {
  const scopeTalk =
    tts !== null &&
    iosScopeSettingsOf({ verdict, ttsMode: tts.settings.mode, discardMode });
  if (marks.leaving)
    return { scopeTalk, reload: false, path: null, ttsDoc: false };
  if (!scopeTalk || tts === null)
    return { scopeTalk, reload: false, path: null, ttsDoc: true };
  if (lead === "other")
    return marks.aiMade
      ? { scopeTalk, reload: true, path: null, ttsDoc: false }
      : { scopeTalk, reload: false, path: null, ttsDoc: true };
  const path = iosVoicePathOf({
    scopeSettings: true,
    ttsUsable: tts.on && !tts.resting,
    layerPlaced,
    deviceVoiceCalled: marks.deviceVoiceCalled,
    flag,
  });
  const reload =
    (marks.aiMade && path !== "ai") ||
    (marks.firstFrame && marks.deviceVoiceCalled && flag === null);
  if (reload) return { scopeTalk, reload: true, path: null, ttsDoc: false };
  return { scopeTalk, reload: false, path, ttsDoc: path !== "device" };
}

/**
 * 처음 그릴 때의 일(사슬 효과 안에서만 부른다 — 그리는 때에는 부르지 않는다, plan '회화 틀 이음' 1 · 2): 그 세션 id 로 표지를 읽고(flag 는 길에,
 * sw 는 주소 표지에서 읽은 것만 — 검토 review-da '사' 줄), 문서 표지를 읽어 talkVoiceStartOf 로 정한 뒤, 범위 설정이면 markScopeTalk, 새로
 * 불러올 때면 쪽을 한 번 새로 불러온다. deps 는 시험이 넘긴다(기본: 이 브라우저의 주소 · 기기 저장소 · 문서 표지 · window.location.reload).
 * tts.keep_ai 가 참이면(13절 C363) 기기 저장소의 표지는 지우고, 주소의 표지는 resting 만 기기 음성이다. 그 표지는 읽은 뒤 주소에서 지워, 손으로
 * 새로 고치면 AI 음성으로 돌아온다. sw(mic · ctx)는 AI 음성인 길에도 넘긴다: 감싸개가 '이미 한 번 새로 불러온 쪽'으로 본다.
 */
export function beginTalkVoice(
  input: {
    sessionId: string;
    tts: TalkVoiceTts | null;
    verdict: Pick<DeviceVerdict, "name">;
    discardMode: DiscardMode;
    layerPlaced: boolean;
    lead: TalkLead | null;
  },
  deps: {
    flagOf?: (
      sessionId: string,
      keep: boolean,
    ) => {
      flag: IosSwitchWhy | null;
      sw: IosSwitchWhy | null;
    };
    deviceVoiceCalled?: () => boolean;
    docLeaving?: () => boolean;
    markScopeTalk?: () => void;
    reload?: () => void;
    dropVoiceParam?: () => void;
    frameDoc?: TalkFrameDoc;
  } = {},
): {
  start: TalkVoiceStart;
  sw: IosSwitchWhy | null;
  flag: IosSwitchWhy | null;
} {
  const frameDoc = deps.frameDoc ?? talkFrameDoc;
  const keep = input.tts?.settings.keepAi === true;
  const read = (
    deps.flagOf ??
    ((id: string, keepAi: boolean) => iosVoiceFlagOf(id, { keep: keepAi }))
  )(input.sessionId, keep);
  const { sw } = read;
  let { flag } = read;
  if (keep && flag === "resting") {
    frameDoc.resting = input.sessionId;
    (deps.dropVoiceParam ?? dropVoiceParam)();
  } else if (keep && frameDoc.resting === input.sessionId) flag = "resting";
  const start = talkVoiceStartOf({
    ...input,
    flag,
    marks: {
      deviceVoiceCalled: (deps.deviceVoiceCalled ?? deviceVoiceCalled)(),
      leaving: (deps.docLeaving ?? docLeaving)(),
      aiMade: frameDoc.ai,
      firstFrame: !frameDoc.framed.has(input.sessionId),
    },
  });
  frameDoc.framed.add(input.sessionId);
  if (start.path === "ai") frameDoc.ai = true;
  if (start.scopeTalk) (deps.markScopeTalk ?? markScopeTalk)();
  if (start.reload) (deps.reload ?? (() => window.location.reload()))();
  return {
    start,
    sw: start.path === "device" || (keep && start.path === "ai") ? sw : null,
    flag,
  };
}

/**
 * 주소의 목소리 표지(voice 칸)를 지운다. Next 가 history 를 이어받은 뒤에 부르도록 다음 차례로 미룬다(효과는 라우터보다 먼저 돈다): 라우터가
 * 모르는 채 지우면 다음 갱신 때 옛 주소를 되살린다.
 */
function dropVoiceParam(): void {
  window.setTimeout(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(IOS_VOICE_PARAM)) return;
    url.searchParams.delete(IOS_VOICE_PARAM);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, 0);
}

/** 주소의 표지가 '쉬는 중'이면 지운다. 남겨 두면 목소리가 돌아온 뒤 손으로 새로 고쳐도 그 수업이 기기 음성으로 열린다. */
export function dropRestingParam(): void {
  if (iosVoiceParamOf(window.location?.search ?? "") === "resting")
    dropVoiceParam();
}

/**
 * 회화 화면이 기기 음성으로 열린 까닭(순수, 목소리 기록 open_device 의 까닭 — 13절 C363). 차례: 쉬는 중(서버의 상태 · 주소의 표지) → 그
 * 선생님의 AI 음성이 없음 → 이야기 방식이 아닌 수업 → 버리는 듣기 층이 없음 → 이 문서가 이미 기기 음성을 부름. 이 기기에서 AI 음성을 쓰지 않는
 * 설정(tts.mode)이면 없음(기록하지 않는다).
 */
export function talkOpenWhyOf({
  tts,
  verdict,
  flag,
  lead,
  layerPlaced,
}: {
  tts: TalkVoiceTts;
  verdict: Pick<DeviceVerdict, "name">;
  flag: IosSwitchWhy | null;
  lead: TalkLead | null;
  layerPlaced: boolean;
}): VoiceNoteWhy | null {
  if (!ttsOnDevice(tts.settings.mode, verdict)) return null;
  if (tts.resting || flag === "resting") return "resting";
  if (!tts.on) return "no_voice";
  if (lead === "other") return "lead";
  return layerPlaced ? "device_called" : "no_layer";
}

/**
 * 길 셋의 음성 사슬(층 아래까지, plan '회화 틀 이음' 3 · 묶음 마 보고 '묶음 사가 알아야 할 꼴'). ai 는 바꿈 관리자 → 음성 접점(문서 단위 객체 ·
 * iosAi) → 범위 안 감싸개(path ai)이고 층은 started 를 tts.ios_open_wait_ms 까지 미룬다. device 는 문서 단위 객체 없이 음성 접점 → 감싸개(path
 * device, 주소 표지의 sw)이고 층은 지금처럼. null(또는 자료가 모자람)은 지금 그대로 음성 접점 하나(문서 단위 객체가 있으면 넘긴다). switcherOf 는
 * 시험이 넘긴다(기본: 이 브라우저의 기기 저장소 · 같은 길 새로 불러오기). tts.keep_ai 가 참이면(13절 C363) 음성 접점 · 감싸개 · 바꿈 관리자가 그
 * 규칙으로 돌고, ai 길도 sw(이미 새로 불러온 쪽인가)와 onStuck 을 받는다. onVoice 는 소리 없음 · 안내 · 새로 불러오기를 알린다.
 */
export function talkVoiceChainOf({
  path,
  doc,
  sessionId,
  speech,
  ttsSettings,
  sw,
  lead,
  closed = false,
  onTrace,
  onStuck,
  onVoice,
  switcherOf,
}: {
  path: IosVoicePath | null;
  doc: TtsDocument | undefined;
  sessionId: string;
  speech: SpeechSettings;
  ttsSettings: TtsClientSettings | undefined;
  sw: IosSwitchWhy | null;
  /** 수업의 방식(talkLeadOf). 모르면(null — 선생님을 고르는 그림) 첫 버림을 켜지 않는다('인사 듣기'가 마이크를 열지 않게). */
  lead: TalkLead | null;
  /** 닫힌 수업을 다시 연 때(정리만 보인다). 들을 것이 없으므로 '시작!'에 마이크를 열지 않는다. */
  closed?: boolean;
  onTrace: SpeechTraceSink;
  /** 바꾼 뒤에도 못 들은 듣기가 이어짐(되살림 차례의 끝 — 13절 C292 (3)). */
  onStuck?: () => void;
  /** tts.keep_ai 참에서 화면이 한 일(목소리 기록 — 글 없음). */
  onVoice?: (note: VoiceNoteEvent) => void;
  switcherOf?: (sessionId: string) => IosSwitch;
}): {
  /** 음성 접점(기기 판정 · 버림을 열 수 있는가를 읽는 자리). */
  created: SpeechPort;
  /** 층 바로 아래(감싸개 또는 음성 접점). */
  port: SpeechPort;
  switcher: IosSwitch | undefined;
  /** 층의 started 미루기(범위 안만). */
  startedOnAudio: { waitMs: number } | undefined;
  /** 첫 인사 앞에 버림을 먼저 여는가(13절 C267 — 범위 안만, 첫 마이크 안내를 지난 기기에서). */
  firstDiscard: { when: () => boolean; waitMs: number } | undefined;
} {
  const keep = {
    keepAi: ttsSettings?.keepAi === true,
    ...(onVoice ? { onVoice } : {}),
  };
  if (
    path === null ||
    ttsSettings === undefined ||
    (path === "ai" && doc === undefined)
  ) {
    const created = createBrowserSpeech({
      settings: speech,
      onTrace,
      ...(doc ? { tts: doc } : {}),
      ...keep,
    });
    return {
      created,
      port: created,
      switcher: undefined,
      startedOnAudio: undefined,
      firstDiscard: undefined,
    };
  }
  const switcher = (
    switcherOf ??
    ((id: string) => createIosSwitch({ sessionId: id, keep: keep.keepAi }))
  )(sessionId);
  const portSettings = {
    ...ttsSettings,
    deafButtonMinMs: speech.deafButtonMinMs,
    deafSkipAfter: speech.deafSkipAfter,
  };
  if (path === "ai" && doc !== undefined) {
    const created = createBrowserSpeech({
      settings: speech,
      onTrace,
      tts: doc,
      iosAi: { switcher },
      ...keep,
    });
    return {
      created,
      port: iosVoicePort(created, {
        path: "ai",
        doc,
        switcher,
        settings: portSettings,
        onTrace,
        ...(keep.keepAi ? { ...keep, sw, onStuck } : {}),
      }),
      switcher,
      startedOnAudio: { waitMs: ttsSettings.iosOpenWaitMs },
      firstDiscard:
        lead === null || closed
          ? undefined
          : { when: micUsedBefore, waitMs: ttsSettings.iosOpenWaitMs },
    };
  }
  const created = createBrowserSpeech({ settings: speech, onTrace, ...keep });
  return {
    created,
    port: iosVoicePort(created, {
      path: "device",
      switcher,
      settings: portSettings,
      sw,
      onTrace,
      onStuck,
    }),
    switcher,
    startedOnAudio: undefined,
    firstDiscard: undefined,
  };
}

/** 바꿈이 걸렸고 마무리 단계가 아닌가(순수 — 그 턴의 남은 문장을 읽기 줄에 넣지 않고 합성 요청을 내지 않음, 검토 review-sa M-1). */
export function talkSwitchHoldsOf(
  state: Pick<IosSwitchState, "why" | "closing"> | undefined,
): boolean {
  return state !== undefined && state.why !== null && !state.closing;
}

/**
 * 바꿈 뒤 읽기 막음(검토 review-sa M-1): 바꿈이 걸린 뒤(마무리 단계 밖)의 읽기는 감싸개(lib/tts/gate)에 닿지 않고 곧바로 끊김으로 끝나 합성
 * 요청을 내지 않는다(읽기 줄에 이미 들어 있던 문장 포함). 마무리 단계 · 바꿈 전은 그대로 넘기고, 관리자가 없으면(길 null) 접점 그대로다.
 */
export function switchHeldSpeech(
  port: SpeechPort,
  switcher: Pick<IosSwitch, "state"> | undefined,
): SpeechPort {
  if (switcher === undefined) return port;
  return {
    ...port,
    speak: (text, options) =>
      talkSwitchHoldsOf(switcher.state())
        ? Promise.resolve<SpeakOutcome>({ kind: "cancelled" })
        : port.speak(text, options),
  };
}
