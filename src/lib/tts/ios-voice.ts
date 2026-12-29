// iPad 회화 Google 음성의 바꿈 관리자 · 범위 안 감싸개(iPad AI 음성 켜기 spec 설계 2 · 3 · 7 · 9, plan 접점 표의
// 묶음 마 · '범위 안 접점 · 감싸개 · 틀이 하는 일' 표, 13절 C260 · C262 · C263).
// - createIosSwitch: 한 수업(회화 틀 하나)의 바꿈 관리자. 첫 계기의 까닭을 남기고 '이 수업은 기기 음성' 표지 둘(기기 저장소 열쇠 하나 ·
//   새로 불러오는 주소의 검색 칸)을 쓴 뒤, 서버 차례를 기다리지 않는 때 같은 길로 쪽을 새로 불러온다(7-3). 마무리 카드 단계면 불러오지 않는다(7-7).
// - iosVoicePort: 음성 접점(browser.ts) 바로 위 · 버리는 듣기 층 아래의 감싸개. 범위 안(p ai)에서 진짜 규칙의 deaf 를 빼고, 진짜 · 버림을
//   열기 전에 소리 출력이 깨어 있는지 보고(아니면 누름 밖 깨우기 → tts.start_timeout_ms 기다림 → 깨지 않으면 바꿈 ctx), 진짜 listen 바로
//   앞에 voice-note 를 남기며, 아무것도 듣지 못한 진짜의 셈(core/tts/ios-voice iosListenStep)으로 deaf · 바꿈(mic)을 가른다. 쪽이 다시
//   보이면 소리 출력을 누름 밖에서 깨운다. 바뀐 수업(p device)은 voice-note 를 남기고, 바꾼 뒤에도 못 들은 듣기가 이어지는지 세어 안내(onStuck)를
//   알린다(13절 C292 (3)). 못 들은 듣기의 결과에는 표지(iosUnheardOf)를 달고, 그 셈 · 단계를 듣기 끝의 voice-note 로 남긴다.
// - tts.keep_ai 가 참이면(13절 C363) 바꿈은 resting · mic · ctx 만 받고 표지를 기기 저장소에 쓰지 않는다. 새로 불러온 쪽도 AI 음성이고(resting 말고),
//   소리 출력이 깨지 않아 열지 못한 듣기는 바꿈 대신 '한 번 더 눌러 주세요'(단계 press)로 돌려준다.
// 버리는 듣기 기계(core/speech/discard) · 한 번 듣기 판정(core/speech/listen)은 고치지 않는다. 감싸개의 늦은 열기는 기계에는 늦게 온
// audiostart 와 같은 꼴이다(plan 어긋남 5). 녹음하지 않는다(마이크 · 녹음 API 를 쓰지 않음). 기기 저장소에는 표지 열쇠 하나(세션 id · 까닭 ·
// 시각)만 쓰고 소리 · 글은 쓰지 않는다 — 저장소 접근은 ./voice-mark 한 곳이다. 소리 통로 꼴은 건드리지 않는다. 설정 숫자는 settings 로 받는다.
import type {
  CancelReason,
  ListenOutcome,
  SpeechSettings,
} from "@/core/speech/listen";
import {
  IOS_SWITCH_WHYS,
  type IosAudioState,
  type IosHeard,
  type IosHeardKind,
  type IosReviveStage,
  type IosSwitchWhy,
  type IosUnheard,
  type IosVoiceNote,
  type IosVoicePath,
  iosAudioStateOf,
  iosHeardOf,
  iosKeepStep,
  iosListenStep,
  iosSwitchedHeardOf,
  iosSwitchedStep,
  iosSwitchWhen,
  iosVoiceSearchOf,
  withIosUnheard,
} from "@/core/tts/ios-voice";
import type { TtsFallbackWhy } from "@/core/tts/path";
import type { TtsClientSettings } from "@/core/tts/settings";
import type { VoiceNoteEvent } from "@/core/tts/voice-note";
import type {
  DiscardCallbacks,
  DiscardHandle,
  ListenCallbacks,
  ListenHandle,
  MicrophoneCheck,
  SpeechPort,
  SpeechTraceEntry,
} from "@/lib/speech/types";
import type { TtsDocument } from "./document";
import { type IosVoiceStore, writeIosVoiceMark } from "./voice-mark";

/**
 * 감싸개 · 음성 접점이 받은 대신 음성의 까닭을 바꿈의 까닭으로 옮긴다(컨트롤러 판정 — 묶음 마 브리프). 범위 안에서는 첫 기기 음성 결정이 곧바로
 * 바꿈이라 path 의 streak(이어진 대신 음성) · ios_lesson(iOS 수업 단위)은 첫 까닭으로 오지 않는다. 그래도 오면 error 로 옮긴다.
 */
export function iosSwitchWhyOf(why: TtsFallbackWhy | "plain"): IosSwitchWhy {
  return (IOS_SWITCH_WHYS as readonly string[]).includes(why)
    ? (why as IosSwitchWhy)
    : "error";
}

// ── 바꿈 관리자(spec 설계 7-3 · 7-7) ──

/**
 * 관리자 상태. why 는 첫 계기의 까닭(없으면 바꿈 아님), closing 은 마무리 카드 단계(계기가 와도 새로 불러오지 않음 — 7-7), reloading 은
 * 새로 불러오기를 부름.
 */
export type IosSwitchState = Readonly<{
  why: IosSwitchWhy | null;
  closing: boolean;
  reloading: boolean;
}>;

/**
 * 부르는 쪽(회화 틀)의 차례 약속(검토 rev-ipad-ma I-2): serverWait(false) 는 기다리던 새로 불러오기를 곧바로 한다. 그래서
 * - 닫는 줄(마무리 카드로 넘어가는 서버 끝 줄 · 쉬는 안내 · 마무리 카드 보이기)이면 closing() 을 serverWait(false) 앞에 부른다
 *   (거꾸로면 마지막 턴에서 걸린 바꿈이 쪽을 새로 불러와 마무리 카드를 잃는다 — spec 7-3 의 2 · 7-7).
 * - 떠날 때(홈 · 그만하기 · 언마운트)는 dispose() 를 먼저 부르고 그 뒤에 진행 중 요청 거둠(serverWait(false))을 한다
 *   (거꾸로면 떠나려는 아이가 세션 쪽으로 되돌려진다).
 */
export interface IosSwitch {
  /**
   * 계기(처음 한 번만 받고 첫 까닭을 남긴다). 마무리 카드 단계면 아무 일도 하지 않는다. 받으면 표지 둘을 쓰고(기기 저장소는 지금, 주소는
   * 새로 불러오는 주소의 검색 칸), 서버 차례를 기다리지 않으면 곧바로, 기다리면 serverWait(false) 가 온 때 같은 길로 새로 불러온다.
   */
  trigger(why: IosSwitchWhy): void;
  /** 서버 차례 기다림(턴을 보낸 뒤 끝 줄 전 — 회화 틀이 버림 층의 serverWait 와 같은 자리에서 알린다). */
  serverWait(on: boolean): void;
  /**
   * 마무리 카드 단계로 넘어감(그 뒤의 계기 · 기다리던 새로 불러오기는 불러오지 않는다). 닫는 줄이면 serverWait(false) 보다 먼저 부른다
   * (위 차례 약속).
   */
  closing(): void;
  /**
   * 관리자를 거둔다(떠날 때 — 홈 · 그만하기 · 언마운트에서 serverWait(false) 보다 먼저 부른다). 기다리던 새로 불러오기를 버리고, 그 뒤의
   * trigger · serverWait · closing 은 아무 일도 하지 않는다. 이미 쓴 기기 저장소 표지는 지우지 않는다(그 세션을 다시 열면 기기 음성 길 —
   * spec 7-4). 상태(state)와 알림은 바꾸지 않는다. 두 번 불러도 같다.
   */
  dispose(): void;
  state(): IosSwitchState;
  /** 상태가 바뀔 때마다 부른다(걸 때는 부르지 않는다). 돌려준 함수로 끊는다. */
  subscribe(fn: (state: IosSwitchState) => void): () => void;
}

/**
 * 한 수업의 바꿈 관리자. store · reload · at 은 시험이 넘긴다(기본: 이 브라우저의 기기 저장소 · `window.location.replace(<같은 길>?voice=<까닭>)`
 * · 지금 ISO 시각).
 */
export function createIosSwitch(options: {
  sessionId: string;
  store?: IosVoiceStore | undefined;
  reload?: (search: string) => void;
  at?: () => string;
  /** tts.keep_ai 참(C363): resting · mic · ctx 만 받고 기기 저장소에 표지를 쓰지 않는다. */
  keep?: boolean;
}): IosSwitch {
  const reload =
    options.reload ??
    ((search: string) =>
      window.location.replace(`${window.location.pathname}${search}`));
  let state: IosSwitchState = { why: null, closing: false, reloading: false };
  let serverWaiting = false;
  let disposed = false;
  const listeners = new Set<(state: IosSwitchState) => void>();

  function set(next: IosSwitchState) {
    state = next;
    for (const fn of [...listeners]) fn(state);
  }

  /** 기다리던 새로 불러오기를 지금 할 수 있으면 한다(바꿈이고 마무리 카드 단계가 아니며 서버 차례를 기다리지 않음). */
  function reloadIfDue() {
    if (disposed || state.why === null || state.reloading) return;
    if (iosSwitchWhen({ closing: state.closing, serverWaiting }) !== "now")
      return;
    const why = state.why;
    set({ ...state, reloading: true });
    reload(iosVoiceSearchOf(why));
  }

  return {
    trigger(why) {
      if (disposed || state.closing || state.why !== null) return;
      if (options.keep === true) {
        if (why !== "resting" && why !== "mic" && why !== "ctx") return;
      } else
        writeIosVoiceMark(options.sessionId, why, {
          store: options.store,
          ...(options.at === undefined ? {} : { at: options.at() }),
        });
      set({ ...state, why });
      reloadIfDue();
    },
    serverWait(on) {
      if (disposed) return;
      serverWaiting = on;
      if (!on) reloadIfDue();
    },
    closing() {
      if (disposed || state.closing) return;
      set({ ...state, closing: true });
    },
    dispose() {
      disposed = true;
      listeners.clear();
    },
    state: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

// ── 범위 안 감싸개(spec 설계 2 · 3 · 9) ──

/** 쪽 숨김 알림(기본은 document visibilitychange — 시험이 가짜를 넘긴다). */
export type IosVoiceVisibility = {
  hidden(): boolean;
  subscribe(fn: () => void): () => void;
};

function documentVisibility(): IosVoiceVisibility | undefined {
  if (typeof document === "undefined") return undefined;
  return {
    hidden: () => document.hidden,
    subscribe(fn) {
      document.addEventListener("visibilitychange", fn);
      return () => document.removeEventListener("visibilitychange", fn);
    },
  };
}

export type IosVoicePortOptions = {
  /** 수업 길(core/tts/ios-voice iosVoicePathOf): ai 범위 안 · device 바뀐 수업. */
  path: IosVoicePath;
  /** 문서 단위 객체(범위 안만 — 소리 출력 상태 · 시계 · 누름 밖 깨우기 · 깨어남 기다림). */
  doc?: TtsDocument | undefined;
  switcher: IosSwitch;
  settings: Pick<
    TtsClientSettings,
    "iosDeafAfter" | "iosSwitchAfter" | "startTimeoutMs"
  > &
    Pick<SpeechSettings, "deafButtonMinMs" | "deafSkipAfter">;
  /**
   * 바뀐 수업에서 못 들은 듣기가 speech.deaf_skip_after 번 이어짐(되살림 차례의 끝, 13절 C292 (3)) — 화면이 '이 탭을 닫고 새로 열기' 안내를 보인다.
   * 그 듣기의 결과를 돌려주기 전에 부른다. keepAi 면 못 들은 듣기 때문에 새로 불러온 범위 안 쪽에서도 부른다(C363).
   */
  onStuck?: (() => void) | undefined;
  /** tts.keep_ai(13절 C363) — 범위 안(path ai)에서만 뜻이 있다. */
  keepAi?: boolean | undefined;
  /** keepAi 에서 화면이 한 일을 알린다(새로 불러오기 · 안내 앞에 부른다). 글은 없다. */
  onVoice?: ((note: VoiceNoteEvent) => void) | undefined;
  /** 주소 표지의 까닭(새로 불러온 쪽 — iosVoiceFlagOf 의 sw). 이 감싸개의 첫 진짜 voice-note 에만 싣는다. */
  sw?: IosSwitchWhy | null | undefined;
  /** 음성 접점과 같은 기록 통로(회화 틀은 listenLog.record). voice-note 를 남긴다. */
  onTrace?: ((entry: SpeechTraceEntry) => void) | undefined;
  visibility?: IosVoiceVisibility | undefined;
  now?: () => number;
};

const interrupted = (reason: CancelReason): ListenOutcome => ({
  kind: "interrupted",
  reason,
  partialText: "",
});

/** 열기를 기다리는 진짜 하나(소리 출력 확인 중). */
type WaitingReal = { end(outcome: ListenOutcome): void };
/** 열기를 기다리는 버림 하나(소리 출력 확인 중). */
type WaitingDiscard = { end(): void };

/**
 * 범위 안 감싸개(plan '범위 안 접점 · 감싸개 · 틀이 하는 일' 표의 iosVoicePort 줄). 회화 틀이 음성 접점 위 · 버리는 듣기 층 아래에 놓는다.
 * 감싸개 하나가 수업 하나다(셈 n 은 이 감싸개 안에서 센다). 바뀐 수업(path device)은 진짜 listen 바로 앞에 voice-note(p device, 첫 진짜에만
 * sw)를 남기고, 못 들은 듣기의 셈(listenDevice) 밖은 그대로 넘긴다.
 */
export function iosVoicePort(
  inner: SpeechPort,
  options: IosVoicePortOptions,
): SpeechPort {
  const { path, doc, switcher, settings } = options;
  const now = options.now ?? (() => performance.now());
  const trace = (entry: SpeechTraceEntry) => options.onTrace?.(entry);
  const openDiscardInner = inner.openDiscard?.bind(inner);
  const synthStateInner = inner.synthState?.bind(inner);

  /** 이 감싸개의 진짜 수(sw 는 첫 진짜에만). */
  let reals = 0;
  /** 아무것도 듣지 못한 진짜가 이어진 수(spec 설계 3 규칙 4 — 수업 단위). */
  let silentRun = 0;
  const keepAi = options.keepAi === true;
  /** 이 쪽에서 들은 듣기가 있었는가(keepAi — 새로 불러온 뒤 마이크가 살아났는가). */
  let heardHere = false;
  /** 앞 진짜 start(첫 진짜는 소리 출력을 깨운 때)의 소리 출력 시계와 그 시각(ck 의 기준). */
  let clockMark: { clock: number; at: number } | undefined;
  let disposed = false;
  const waitingReals = new Set<WaitingReal>();
  const waitingDiscards = new Set<WaitingDiscard>();

  const switched = () => {
    const s = switcher.state();
    return s.why !== null && !s.closing;
  };

  function note(tv: IosVoiceNote, ae?: IosAudioState) {
    trace({
      at: now(),
      kind: "voice-note",
      tv,
      ...(ae === undefined ? {} : { ae }),
    });
  }

  /** 지금 소리 출력 상태(기록 칸 ac · ae). 소리 출력이 없거나 목록 밖 값이면 없음. */
  const audioStateOf = () => iosAudioStateOf(doc?.output.state());

  /**
   * 범위 안 진짜의 tv(spec 설계 9): ac 는 소리 출력 상태 그대로(목록 밖 · 없음이면 칸 없음). ck 는 ac 가 running 이고 견줄 앞 시각이 있으며
   * 그 뒤 시간이 흘렀을 때만 싣는다: 깨운 적이 없거나 깨운 누름 · 앞 진짜와 같은 차례에 연 진짜는 시계가 나아갈 틈이 없어 견주지 않는다
   * (기록을 읽는 사람이 '시계 멈춤'으로 잘못 읽지 않게 — 컨트롤러 판정).
   */
  function aiNote(): IosVoiceNote {
    const ac = audioStateOf();
    const clock = doc?.output.clock();
    const at = now();
    const ck =
      ac === "running" &&
      clock !== undefined &&
      clockMark !== undefined &&
      at > clockMark.at &&
      // 소리 출력을 새로 만들면(keepAi) 시계가 0 에서 다시 시작한다: 앞 소리 출력의 시계와 견주지 않는다
      !(keepAi && clock < clockMark.clock)
        ? clock > clockMark.clock
        : undefined;
    if (clock !== undefined) clockMark = { clock, at };
    return {
      p: "ai",
      ...(ac === undefined ? {} : { ac }),
      ...(ck === undefined ? {} : { ck }),
    };
  }

  /** 못 들은 듣기의 셈 · 되살림 단계를 그 듣기가 끝난 때 남긴다(기록 dn · dr · ae — 듣기 기록이 방금 끝난 듣기에 붙인다). */
  function noteUnheard(n: number, stage: IosReviveStage | undefined) {
    note(
      { p: path, dn: n, ...(stage === undefined ? {} : { dr: stage }) },
      audioStateOf(),
    );
  }

  /** 진짜 하나에서 본 것을 모은다: 화면 알림을 그대로 넘기면서 소리 · 글 · audiostart 를 적고, 첫 누름 때 열려 있던 길이를 잰다. */
  function watchReal(on: ListenCallbacks | undefined) {
    const seen: IosHeard = { sound: false, text: false, button: false };
    let audioAt: number | undefined;
    const callbacks: ListenCallbacks = {
      ...on,
      sound() {
        seen.sound = true;
        on?.sound?.();
      },
      text(text) {
        if (text !== "") seen.text = true;
        on?.text?.(text);
      },
      audio() {
        audioAt ??= now();
        on?.audio?.();
      },
    };
    return {
      seen,
      callbacks,
      audioAt: () => audioAt,
      press() {
        if (seen.button) return;
        seen.button = true;
        if (audioAt !== undefined) seen.openMs = now() - audioAt;
      },
    };
  }

  /** '마이크 안 잡힘' 결과(audiostart 가 오지 않았으면 0). */
  const deafOf = (
    openedAt: number,
    audioAt: number | undefined,
  ): ListenOutcome => ({
    kind: "deaf",
    audiostartMs: audioAt === undefined ? 0 : Math.round(audioAt - openedAt),
    retries: 0,
  });

  /** 첫 진짜에만 주소 표지의 까닭을 단다. */
  function withSw(tv: IosVoiceNote): IosVoiceNote {
    reals += 1;
    const sw = options.sw ?? undefined;
    return reals === 1 && sw !== undefined ? { ...tv, sw } : tv;
  }

  /**
   * 인식 세션을 열기 전 소리 출력 확인(spec 설계 2 '인식 세션을 열 때'). 깨어 있으면(또는 문서 단위 객체가 없거나 이미 바꿈이면 — 바꿈 상태의
   * 음성 접점은 마이크를 열지 않고 끝낸다) 곧바로 open 을 부른다. 아니면 누름 밖 깨우기(wake resume — 깨우는 중으로 셈)를 부르고
   * tts.start_timeout_ms 까지 기다린 뒤, 깨면 open, 깨지 않으면 start 하지 않고 바꿈(ctx)을 건 뒤 fail 을 부른다(keepAi 면 fail 만). signal 로 끊으면 아무것도
   * 부르지 않는다. 첫 누름 전이면 소리 출력이 없어 기다림이 곧바로 거짓이고 바꿈이다(묶음 라 검토 넘길 조건 1 · 2).
   */
  function whenOutputReady(
    open: () => void,
    fail: () => void,
    signal: AbortSignal,
  ): void {
    if (doc === undefined || switched() || doc.output.isAwake()) {
      open();
      return;
    }
    doc.output.wake("resume");
    void doc.whenAwake(settings.startTimeoutMs, signal).then((awake) => {
      if (signal.aborted || disposed) return;
      if (awake) {
        open();
        return;
      }
      if (!keepAi) switcher.trigger("ctx");
      fail();
    });
  }

  function endWaitingReals(reason: CancelReason) {
    for (const waiting of [...waitingReals]) waiting.end(interrupted(reason));
  }

  function endWaitingDiscards() {
    for (const waiting of [...waitingDiscards]) waiting.end();
  }

  /** keepAi 의 셈 한 걸음. 새로 불러온 쪽(주소의 까닭이 mic · ctx)에서 아직 한 번도 듣지 못했으면 끝이 안내다. */
  function keepStep(kind: IosHeardKind, opened: boolean): IosUnheard {
    const next = iosKeepStep(silentRun, kind, {
      deafAfter: settings.iosDeafAfter,
      switchAfter: settings.iosSwitchAfter,
      opened,
      reloaded: (options.sw === "mic" || options.sw === "ctx") && !heardHere,
    });
    silentRun = next.n;
    return next;
  }

  /** keepAi 의 단계마다 하는 일(why 는 mic 연 듣기 · ctx 열지 못한 듣기). 새로 불러오기 전에 알림을 먼저 보낸다. */
  function endKept(stage: IosReviveStage | undefined, why: "mic" | "ctx") {
    const ae = audioStateOf();
    const tell = (did: VoiceNoteEvent["did"]) =>
      options.onVoice?.({ did, why, ...(ae === undefined ? {} : { ae }) });
    if (stage === "press") tell("press");
    else if (stage === "switch") {
      tell("reload");
      switcher.trigger(why);
    } else if (stage === "guide") {
      tell("guide");
      if (!disposed) options.onStuck?.();
    }
  }

  function listenAi(
    asked: Parameters<SpeechPort["listen"]>[0],
    on: ListenCallbacks | undefined,
  ): ListenHandle {
    // 감지 띠를 쓰지 않는다(spec 설계 3 규칙 1): 진짜 규칙에서 deaf 를 빼고 연다(감지를 켜지 않은 기기와 같은 꼴)
    const { deaf: _band, ...rule } = asked;
    // 음성 접점 listen 이 앞 듣기 · 버림을 닫는 것과 같은 뜻으로, 열기를 기다리는 앞 진짜 · 버림을 거둔다
    endWaitingReals("leave");
    endWaitingDiscards();
    let resolve: (outcome: ListenOutcome) => void = () => {};
    const outcome = new Promise<ListenOutcome>((r) => {
      resolve = r;
    });
    const watch = watchReal(on);
    let openedAt = 0;
    let real: ListenHandle | undefined;
    let settled = false;
    const controller = new AbortController();
    const waiting: WaitingReal = {
      end(early) {
        // 열기 전에 끝남(stop · abort · cancel · 숨김 · 새 듣기): 열지 않고 끝을 알린다(셈 그대로)
        waitingReals.delete(waiting);
        controller.abort();
        if (settled) return;
        settled = true;
        resolve(early);
      },
    };
    const open = () => {
      waitingReals.delete(waiting);
      if (settled) return;
      if (!switched()) note(withSw(aiNote()));
      openedAt = now();
      real = inner.listen(rule, watch.callbacks);
      void real.outcome.then((ended) => {
        if (settled) return;
        settled = true;
        const kind = iosHeardOf(ended, watch.seen, settings.deafButtonMinMs);
        if (kind === "heard") heardHere = true;
        if (keepAi) {
          const next = keepStep(kind, true);
          if (kind !== "silent") {
            resolve(ended);
            return;
          }
          // 기록을 새로 불러오기 · 안내보다 먼저 남긴다
          noteUnheard(next.n, next.stage);
          endKept(next.stage, "mic");
          resolve(
            withIosUnheard(
              next.stage === undefined
                ? ended
                : deafOf(openedAt, watch.audioAt()),
              next,
            ),
          );
          return;
        }
        const step = iosListenStep(silentRun, kind, {
          deafAfter: settings.iosDeafAfter,
          switchAfter: settings.iosSwitchAfter,
        });
        silentRun = step.n;
        if (kind !== "silent") {
          resolve(ended);
          return;
        }
        const stage = step.switchNow
          ? "switch"
          : step.deaf
            ? "recover"
            : undefined;
        // 기록을 바꿈보다 먼저 남긴다(바꿈은 곧바로 쪽을 새로 불러올 수 있다)
        noteUnheard(step.n, stage);
        // 바꿈(mic)은 deaf 로 돌려주기 전에 건다(spec 설계 3 표 셋째 줄)
        if (step.switchNow) switcher.trigger("mic");
        resolve(
          withIosUnheard(
            step.deaf ? deafOf(openedAt, watch.audioAt()) : ended,
            { n: step.n, ...(stage === undefined ? {} : { stage }) },
          ),
        );
      });
    };
    /** 소리 출력이 깨지 않아 열지 못함(keepAi): 못 들은 듣기로 함께 세고 다음 누름을 청한다. 연 듣기가 없으므로 듣기 기록(voice-note)은 남기지 않는다. */
    const failKept = () => {
      const next = keepStep("silent", false);
      endKept(next.stage, "ctx");
      waiting.end(withIosUnheard(deafOf(0, undefined), next));
    };
    waitingReals.add(waiting);
    whenOutputReady(
      open,
      keepAi ? failKept : () => waiting.end(interrupted("leave")),
      controller.signal,
    );
    return {
      press() {
        // 단추로 끝낸 진짜는 audiostart 뒤 열려 있던 길이로 가른다(13절 C292 (1) — 짧은 누름은 셈을 바꾸지 않음)
        watch.press();
        if (real !== undefined) {
          real.press();
          return;
        }
        waiting.end({ kind: "no-result" });
      },
      cancel() {
        if (real !== undefined) {
          real.cancel();
          return;
        }
        waiting.end(interrupted("leave"));
      },
      outcome,
      get capAt() {
        return real?.capAt;
      },
    };
  }

  /**
   * 바뀐 수업의 진짜(13절 C292 (1) · (3)): 감지 띠는 그대로 두고 여는 규칙 · 때도 지금과 같다. 끝난 뒤 알아챈 무음만 세어 단추로 끝낸 긴 무음도
   * deaf(회복)로 돌려주고, speech.deaf_skip_after 번 이어지면 onStuck 을 알린다.
   */
  function listenDevice(
    rule: Parameters<SpeechPort["listen"]>[0],
    on: ListenCallbacks | undefined,
  ): ListenHandle {
    note(withSw({ p: "device" }));
    const watch = watchReal(on);
    const openedAt = now();
    const real = inner.listen(rule, watch.callbacks);
    return {
      press() {
        watch.press();
        real.press();
      },
      cancel: () => real.cancel(),
      outcome: real.outcome.then((ended) => {
        const kind = iosSwitchedHeardOf(
          ended,
          watch.seen,
          settings.deafButtonMinMs,
        );
        const step = iosSwitchedStep(silentRun, kind, settings.deafSkipAfter);
        silentRun = step.n;
        if (!step.deaf) return ended;
        const stage = step.guide ? "guide" : "recover";
        noteUnheard(step.n, stage);
        if (step.guide && !disposed) options.onStuck?.();
        return withIosUnheard(
          ended.kind === "deaf" ? ended : deafOf(openedAt, watch.audioAt()),
          { n: step.n, stage },
        );
      }),
      get capAt() {
        return real.capAt;
      },
    };
  }

  function openDiscardAi(on: DiscardCallbacks): DiscardHandle {
    if (openDiscardInner === undefined) return { stop() {}, abort() {} };
    // 음성 접점 openDiscard 가 앞 버림을 stop 으로 닫는 것과 같은 뜻으로, 열기를 기다리는 앞 버림을 거둔다
    endWaitingDiscards();
    let handle: DiscardHandle | undefined;
    let ended = false;
    const controller = new AbortController();
    const waiting: WaitingDiscard = {
      end() {
        // 열기 전에 끝남: 열지 않고 end 를 같은 차례 밖에서 알린다(음성 접점의 열기 실패와 같은 꼴)
        waitingDiscards.delete(waiting);
        controller.abort();
        if (ended) return;
        ended = true;
        globalThis.setTimeout(() => {
          if (!disposed) on.end?.();
        }, 0);
      },
    };
    const open = () => {
      waitingDiscards.delete(waiting);
      if (ended) return;
      ended = true;
      handle = openDiscardInner(on);
    };
    waitingDiscards.add(waiting);
    whenOutputReady(open, () => waiting.end(), controller.signal);
    return {
      stop() {
        if (handle !== undefined) handle.stop();
        else waiting.end();
      },
      abort() {
        if (handle !== undefined) handle.abort();
        else waiting.end();
      },
    };
  }

  function unlockFromGesture() {
    inner.unlockFromGesture();
    // ck 의 첫 기준: 소리 출력을 깨운 때의 시계(첫 누름 안에서 만든 소리 출력은 0 근처)
    if (path === "ai" && clockMark === undefined) {
      const clock = doc?.output.clock();
      if (clock !== undefined) clockMark = { clock, at: now() };
    }
  }

  function checkMicrophone(): Promise<MicrophoneCheck> {
    endWaitingReals("leave");
    endWaitingDiscards();
    return inner.checkMicrophone();
  }

  // 쪽 숨김: 열기를 기다리는 진짜 · 버림을 끊는다(음성 접점이 열린 것을 끊는 것과 같은 뜻). 다시 보임: 소리 출력을 누름 밖에서 깨운다
  // (깨우는 중으로 셈 — 그사이 온 읽기는 감싸개의 C255 보완 4 기다림을 받는다, spec 설계 2 '다시 보임')
  const visibility = options.visibility ?? documentVisibility();
  const unsubscribeVisibility =
    path === "ai"
      ? visibility?.subscribe(() => {
          if (visibility.hidden()) {
            endWaitingReals("hidden");
            endWaitingDiscards();
          } else if (!switched()) {
            doc?.output.wake("resume");
          }
        })
      : undefined;

  if (path === "device") {
    return {
      device: () => inner.device(),
      unlockFromGesture: () => inner.unlockFromGesture(),
      speak: (text, speakOptions) => inner.speak(text, speakOptions),
      cancelSpeaking: () => inner.cancelSpeaking(),
      listen: listenDevice,
      checkMicrophone: () => inner.checkMicrophone(),
      dispose() {
        disposed = true;
        inner.dispose();
      },
      ...(openDiscardInner === undefined
        ? {}
        : { openDiscard: openDiscardInner }),
      ...(synthStateInner === undefined ? {} : { synthState: synthStateInner }),
    };
  }

  return {
    device: () => inner.device(),
    unlockFromGesture,
    speak: (text, speakOptions) => inner.speak(text, speakOptions),
    cancelSpeaking: () => inner.cancelSpeaking(),
    listen: (rule, on) => {
      if (disposed) return inner.listen(rule, on);
      return listenAi(rule, on);
    },
    checkMicrophone,
    dispose() {
      if (!disposed) {
        disposed = true;
        endWaitingReals("leave");
        endWaitingDiscards();
        unsubscribeVisibility?.();
      }
      inner.dispose();
    },
    ...(openDiscardInner === undefined
      ? {}
      : {
          openDiscard: (on: DiscardCallbacks) =>
            disposed ? openDiscardInner(on) : openDiscardAi(on),
        }),
    ...(synthStateInner === undefined ? {} : { synthState: synthStateInner }),
  };
}
