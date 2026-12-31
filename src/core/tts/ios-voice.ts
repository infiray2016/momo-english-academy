// iPad 회화 Google 음성의 순수 판정과 꼴(iPad AI 음성 켜기 spec 설계 1 · 3 · 7 · 9, plan 접점 표의 묶음 다, 13절 C260 · C262 · C263).
// 범위 설정 · 수업 길(범위 안 ai · 바뀐 수업 device · 그 밖), 아무것도 듣지 못한 진짜의 셈(deaf · 바꿈), 바꿈의 때, '이 수업은 기기 음성'
// 표지의 꼴(주소 검색 칸 · 기기 저장소 글 ↔ 값), 진짜 듣기 요약의 tv 칸 꼴을 둔다. DB · 시각 · 브라우저 객체를 읽지 않는다. 셈의 문턱은
// 설정값(tts.ios_deaf_after · tts.ios_switch_after · speech.deaf_button_min_ms · speech.deaf_skip_after)을 인자로 받는다. 저장소 · 주소에 쓰고 읽는 일은 lib(lib/tts/ios-voice)의 몫이다.
import { z } from "zod";
import type { DeviceVerdict } from "@/core/speech/device";
import {
  type DiscardMode,
  discardOnDevice,
} from "@/core/speech/discard-settings";
import {
  isIosWebkit,
  type ListenOutcome,
  NO_SPEECH_CODE,
} from "@/core/speech/listen";
import type { TtsMode } from "./settings";

/**
 * 합성 쪽 계기의 까닭 일곱(core/tts/path 의 TtsFallbackWhy 가운데 감싸개가 기기 음성으로 정하는 까닭, spec 설계 7-1 — 이름 확인은 13절 C265 로
 * 걷었다). path 를 가져오지 않는다(시드 검증 명령의 가져오기 그래프 검사가 path 의 ttsMayPrefetch 글을 fetch 호출로 읽는다) — 같은 값인지는
 * 단위 시험이 형으로 맞댄다.
 */
const TTS_SWITCH_WHYS = [
  "length",
  "timeout",
  "error",
  "resting",
  "decode",
  "start",
  "locked",
] as const;

/**
 * 수업을 바꾼 까닭(spec 설계 7-1 · 기록 sw): 합성 쪽 일곱 + plain(기계가 부른 줄의 소리가 준비되지 않음) · mic(아무것도 듣지 못한 진짜가
 * tts.ios_switch_after 번 이어짐) · ctx(인식 세션을 열 때 소리 출력이 tts.start_timeout_ms 안에 깨지 않음).
 */
export const IOS_SWITCH_WHYS = [
  ...TTS_SWITCH_WHYS,
  "plain",
  "mic",
  "ctx",
] as const;
export type IosSwitchWhy = (typeof IOS_SWITCH_WHYS)[number];

/** 진짜 start 때 소리 출력(AudioContext) 상태(기록 ac — interrupted 는 WebKit 의 상태). */
export const IOS_AUDIO_STATES = [
  "running",
  "suspended",
  "interrupted",
  "closed",
] as const;
export type IosAudioState = (typeof IOS_AUDIO_STATES)[number];

/** 소리 출력 상태 글 → 기록 값(순수). 소리 출력이 없거나 목록 밖 값이면 없음. */
export function iosAudioStateOf(
  raw: string | undefined,
): IosAudioState | undefined {
  return IOS_AUDIO_STATES.find((state) => state === raw);
}

/** 수업 길: ai 는 범위 안 수업(Google 음성), device 는 바뀐 수업(표지가 선 수업 — 지금 iPad 동작). */
export type IosVoicePath = "ai" | "device";

/**
 * 못 들은 듣기의 되살림 단계(13절 C292 (3), 기록 dr): recover 회복 · switch 기기 음성으로 바꿈 · guide '이 탭을 닫고 새로 열기' 안내.
 * 첫째 못 들은 듣기처럼 셈만 오른 때는 단계가 없다. press 는 tts.keep_ai 가 참일 때만이다(C363): 소리 출력이 깨지 않아 열지 못한 듣기 —
 * 화면이 '한 번 더 눌러 주세요'를 보이고 다음 누름이 깨운다.
 */
export const IOS_REVIVE_STAGES = [
  "recover",
  "switch",
  "guide",
  "press",
] as const;
export type IosReviveStage = (typeof IOS_REVIVE_STAGES)[number];

/**
 * 진짜 듣기 요약의 tv 칸(spec 설계 9). p 는 수업 길, ac 는 진짜 start 때 소리 출력 상태(소리 출력이 없는 바뀐 수업은 없음), ck 는 ac 가
 * running 일 때만 — 소리 출력의 시계가 앞 진짜 start(첫 진짜는 깨운 때) 뒤로 나아갔는가, sw 는 새로 불러온 쪽의 첫 진짜에만 — 바꾼 까닭.
 * 글 · 소리 칸은 없다. 서버 꼴은 core/conversation/client-listen 의 IosVoiceNoteSchema 다(같은 칸 — 단위 시험이 형으로 맞댄다).
 */
export type IosVoiceNote = {
  p: IosVoicePath;
  ac?: IosAudioState;
  ck?: boolean;
  sw?: IosSwitchWhy;
  /** 이 듣기를 못 들은 듣기로 셌을 때만: 센 뒤의 이어진 수(감싸개가 듣기 끝에 남긴다, 13절 C292). */
  dn?: number;
  /** 못 들은 듣기 뒤의 되살림 단계(셈만 오른 때는 없다). */
  dr?: IosReviveStage;
  /** 못 들은 듣기가 끝난 때의 소리 출력 상태(dn 과 함께만 — 13절 C301 보완 1). */
  ae?: IosAudioState;
};

// ── 범위 판정(spec 설계 1 · 설계 6 (나)) ──

/**
 * 범위 설정(순수): tts.mode 가 all 이고, iOS · iPadOS WebKit 이며(isIosWebkit — 버리는 듣기 · 마이크 감지와 같은 판정), 버리는 듣기가 그
 * 기기에서 켜짐(discardOnDevice). 셋 다 참일 때만 참이다. 문서 경계(설계 6 (나))와 수업 길의 앞 조건이 같이 쓴다.
 */
export function iosScopeSettingsOf(input: {
  verdict: Pick<DeviceVerdict, "name">;
  ttsMode: TtsMode;
  discardMode: DiscardMode;
}): boolean {
  const { verdict, ttsMode, discardMode } = input;
  return (
    ttsMode === "all" &&
    isIosWebkit(verdict) &&
    discardOnDevice(discardMode, verdict)
  );
}

/**
 * 회화 수업 하나의 길(순수, spec 설계 1 다섯 조건 · 설계 7-4). 범위 설정이 아니면 null(지금 그대로). 범위 설정이고 그 세션의 표지(flag —
 * 주소 검색 칸 또는 기기 저장소에서 읽은 까닭)가 있으면 device(바뀐 수업 — 그 밖 조건과 상관없이 끝까지 지금 iPad 동작). 표지가 없고
 * AI 음성 쓸 자료(ttsUsable) · 층이 실제로 놓임(layerPlaced) · 그 문서가 기기 음성을 부른 적 없음(deviceVoiceCalled 거짓)이 모두 참이면
 * ai(범위 안), 하나라도 빠지면 null(지금 iPad 동작).
 */
export function iosVoicePathOf(input: {
  scopeSettings: boolean;
  ttsUsable: boolean;
  layerPlaced: boolean;
  deviceVoiceCalled: boolean;
  flag: IosSwitchWhy | null;
}): IosVoicePath | null {
  if (!input.scopeSettings) return null;
  if (input.flag !== null) return "device";
  if (input.ttsUsable && input.layerPlaced && !input.deviceVoiceCalled)
    return "ai";
  return null;
}

// ── 못 들음 셈(spec 설계 3) ──

/**
 * 진짜 하나에서 본 것(감싸개가 접점 알림 · 손잡이에서 모은다): sound 는 소리 들어옴 알림(ListenCallbacks.sound — soundstart · speechstart,
 * WebKit 은 speechstart 만), text 는 빈 글이 아닌 모은 글을 받았는가(ListenCallbacks.text 가 한 번이라도 빈 글 아닌 값으로 옴 — 결과),
 * button 은 말하기 단추로 끝냄(ListenHandle.press), openMs 는 audiostart 부터 그 누름까지(ms — audiostart 가 오지 않았으면 없음). 음성 접점은 걸음마다 on.text 를 빈 글로도 부르므로 알림이 온 것만으로 참으로 두면 모든
 * 진짜가 heard 가 된다.
 */
export type IosHeard = {
  sound: boolean;
  text: boolean;
  button: boolean;
  openMs?: number | undefined;
};

/** 진짜 하나의 갈래: heard(들은 진짜 — 셈 0) · silent(아무것도 듣지 못한 진짜 — 셈 + 1) · other(셈 그대로). */
export type IosHeardKind = "heard" | "silent" | "other";

/**
 * 진짜 하나의 갈래(순수, spec 설계 3 규칙 3 — 단추 끝은 13절 C292 (1) 로 바꿈). speechstart · 결과가 하나라도 있으면(결과로 끝남 · 모은
 * 글이 있는 끝 포함) heard. 단추로 끝낸 듣기는 audiostart 뒤 buttonMinMs(speech.deaf_button_min_ms) 넘게 열려 있었을 때만 아래로 가고, 그보다
 * 짧은 누름은 other. 결과 없음 · 모은 글 없는 말소리 없음 오류(listen.ts 의 조용함과 같은 뜻) · deaf(띠 감지 — 바뀐 수업에서만 온다)면
 * silent. 끊김 · 멈춤 · 마이크를 쓸 수 없음 · 그 밖 오류는 other.
 */
export function iosHeardOf(
  outcome: ListenOutcome,
  heard: IosHeard,
  buttonMinMs: number,
): IosHeardKind {
  if (heard.sound || heard.text || outcome.kind === "result") return "heard";
  if (
    (outcome.kind === "error" ||
      outcome.kind === "stalled" ||
      outcome.kind === "interrupted") &&
    outcome.partialText !== ""
  )
    return "heard";
  // 인식이 답하지 않아 audiostart 도 없으면 듣기를 연 때부터 잰다(C378)
  const openMs =
    heard.openMs ??
    (outcome.kind === "no-result" ? outcome.unanswered : undefined);
  if (heard.button && (openMs === undefined || openMs <= buttonMinMs))
    return "other";
  if (outcome.kind === "no-result" || outcome.kind === "deaf") return "silent";
  if (outcome.kind === "error" && outcome.code === NO_SPEECH_CODE)
    return "silent";
  return "other";
}

/**
 * 셈 한 걸음(순수, spec 설계 3 표). n 은 그 수업에서 아무것도 듣지 못한 진짜가 이어진 수(감싸개 하나 = 수업 하나). heard 면 0, other 면
 * 그대로, silent 면 n + 1 이고 그 수가 deafAfter(tts.ios_deaf_after) 이상이면 deaf('마이크 안 잡힘' — 회복), switchAfter(tts.ios_switch_after)
 * 이상이면 deaf 이면서 switchNow(회복 대신 바꿈, 까닭 mic). 문턱은 설정값을 인자로 받는다.
 */
export function iosListenStep(
  n: number,
  kind: IosHeardKind,
  at: { deafAfter: number; switchAfter: number },
): { n: number; deaf: boolean; switchNow: boolean } {
  if (kind === "heard") return { n: 0, deaf: false, switchNow: false };
  if (kind === "other") return { n, deaf: false, switchNow: false };
  const next = n + 1;
  return {
    n: next,
    deaf: next >= at.deafAfter,
    switchNow: next >= at.switchAfter,
  };
}

/**
 * 바뀐 수업(기기 음성)의 듣기 갈래(순수, 13절 C292 (3)). 알아챈 무음만 silent 다: 띠 감지가 끝낸 deaf 와 단추로 끝낸 긴 무음. 단추 없이 저절로
 * 끝난 결과 없음 · 말소리 없음은 띠 감지가 이미 멀쩡하다고 본 마이크라 셈을 바꾸지 않고 지금 동작(말소리 없음 갈래)으로 간다.
 */
export function iosSwitchedHeardOf(
  outcome: ListenOutcome,
  heard: IosHeard,
  buttonMinMs: number,
): IosHeardKind {
  const kind = iosHeardOf(outcome, heard, buttonMinMs);
  return kind === "silent" && outcome.kind !== "deaf" && !heard.button
    ? "other"
    : kind;
}

/**
 * 바뀐 수업의 셈 한 걸음(순수, 13절 C292 (3)). 바꾼 뒤에도 못 들은 듣기가 guideAfter(speech.deaf_skip_after) 번 이어지면 guide('이 탭을 닫고 새로
 * 열기' 안내), 그 전은 deaf(지금 버림 층의 회복)다. heard 면 0, other 면 그대로.
 */
export function iosSwitchedStep(
  n: number,
  kind: IosHeardKind,
  guideAfter: number,
): { n: number; deaf: boolean; guide: boolean } {
  if (kind === "heard") return { n: 0, deaf: false, guide: false };
  if (kind === "other") return { n, deaf: false, guide: false };
  const next = n + 1;
  return { n: next, deaf: true, guide: next >= guideAfter };
}

/**
 * tts.keep_ai 가 참인 범위 안 수업의 셈 한 걸음(순수, 13절 C363). heard 면 0, other 면 그대로, silent 면 n + 1 이다. 그 수가 switchAfter 이상이면
 * 이 쪽이 못 들은 듣기 때문에 이미 한 번 새로 불러온 쪽이고 아직 한 번도 듣지 못했을 때(reloaded) guide, 아니면 switch(AI 음성인 채로 새로
 * 불러옴)다. 그 전에는 소리 출력이 깨지 않아 열지 못한 듣기(opened 거짓)면 press, deafAfter 이상이면 recover, 나머지는 단계가 없다.
 */
export function iosKeepStep(
  n: number,
  kind: IosHeardKind,
  at: {
    deafAfter: number;
    switchAfter: number;
    opened: boolean;
    reloaded: boolean;
  },
): { n: number; stage?: IosReviveStage } {
  if (kind === "heard") return { n: 0 };
  if (kind === "other") return { n };
  const next = n + 1;
  if (next >= at.switchAfter)
    return { n: next, stage: at.reloaded ? "guide" : "switch" };
  if (!at.opened) return { n: next, stage: "press" };
  return next >= at.deafAfter ? { n: next, stage: "recover" } : { n: next };
}

/** 못 들은 듣기의 표지: 센 뒤의 이어진 수와 되살림 단계(기록 dn · dr 과 같은 값). */
export type IosUnheard = { n: number; stage?: IosReviveStage };

/** 감싸개가 못 들은 듣기의 결과에 다는 표지를 붙인다(순수 — 결과의 다른 칸은 그대로). */
export function withIosUnheard(
  outcome: ListenOutcome,
  unheard: IosUnheard,
): ListenOutcome {
  const marked: ListenOutcome & { unheard: IosUnheard } = {
    ...outcome,
    unheard,
  };
  return marked;
}

/**
 * 듣기 결과에 달린 못 들은 듣기 표지(순수, 13절 C292 (2)). 있으면 기기 쪽 일이라 화면은 아이의 말소리 없음 · 실패 · '모름'으로 세지 않는다.
 * 짧은 누름 · 들은 듣기 · 감싸개가 없는 수업의 결과에는 없다.
 */
export function iosUnheardOf(outcome: ListenOutcome): IosUnheard | undefined {
  return (outcome as { unheard?: IosUnheard }).unheard;
}

// ── 바꿈의 때(spec 설계 7-3 · 7-7) ──

/**
 * 계기가 걸린 때 새로 불러오는 때(순수). 마무리 카드 단계(closing)면 closing — 새로 불러오지 않고 그 줄은 '들려주지 못함', 다음 누름이 기기
 * 음성을 푼다(7-7). 보낸 턴의 끝 줄을 아직 받지 않았으면(serverWaiting) after-end — 끝 줄을 받은 뒤. 아니면 now — 곧바로.
 */
export function iosSwitchWhen(input: {
  closing: boolean;
  serverWaiting: boolean;
}): "closing" | "after-end" | "now" {
  if (input.closing) return "closing";
  if (input.serverWaiting) return "after-end";
  return "now";
}

// ── '이 수업은 기기 음성' 표지 꼴(spec 설계 7-4, plan 접점 표 '표지 꼴') ──

/** 새로 불러오는 주소의 검색 칸 이름(값은 까닭 하나 — 세션 id 는 주소 길 /session/<id> 에 있다). */
export const IOS_VOICE_PARAM = "voice";

/** 기기 저장소(localStorage) 열쇠 하나 — 세션 하나만 둔다(쌓이지 않음, 다른 세션 id 면 맞지 않음). */
export const IOS_VOICE_STORE_KEY = "momo.talkvoice.v1";

/** 기기 저장소 표지 값: s 세션 id · w 까닭 · at 쓴 때(ISO 시각). 소리 · 글은 두지 않는다. */
export type IosVoiceMark = { s: string; w: IosSwitchWhy; at: string };

const IosSwitchWhySchema = z.enum(IOS_SWITCH_WHYS);
const IosVoiceMarkSchema = z.strictObject({
  s: z.string().min(1),
  w: IosSwitchWhySchema,
  at: z.iso.datetime(),
});

/** 새로 불러오는 주소의 검색 글(순수) — '?voice=<까닭>'. 부르는 쪽이 같은 길 뒤에 붙인다. */
export function iosVoiceSearchOf(why: IosSwitchWhy): string {
  return `?${new URLSearchParams({ [IOS_VOICE_PARAM]: why }).toString()}`;
}

/** 주소 검색 글에서 표지 까닭을 읽는다(순수). 칸이 없거나 모르는 값이면 null. 앞의 '?' 는 있어도 없어도 된다. */
export function iosVoiceParamOf(search: string): IosSwitchWhy | null {
  const raw = new URLSearchParams(search).get(IOS_VOICE_PARAM);
  const parsed = IosSwitchWhySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** 기기 저장소에 둘 글(순수) — 세 칸만 쓴다(섞여 온 다른 칸은 버림). */
export function iosVoiceMarkText(mark: IosVoiceMark): string {
  return JSON.stringify({ s: mark.s, w: mark.w, at: mark.at });
}

/**
 * 기기 저장소 글에서 그 세션의 표지를 읽는다(순수). 글이 없거나 깨졌거나 꼴이 다르거나(칸 빠짐 · 더함 · 모르는 까닭 · ISO 시각 아님) 다른
 * 세션 id 면 null.
 */
export function iosVoiceMarkOf(
  text: string | null | undefined,
  sessionId: string,
): IosVoiceMark | null {
  if (text === null || text === undefined || text === "") return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = IosVoiceMarkSchema.safeParse(value);
  if (!parsed.success || parsed.data.s !== sessionId) return null;
  return parsed.data;
}
