// 말하기 · 쓰기 세션의 음성 접점(13절 C292 (4), 분석 task-ana-mic-report 4절 다 안 1 · 라). 세션 틀이 렌더 뒤에 하나 만든다. 회화의 기기 음성
// 길이 쓰는 버리는 듣기 층과 띠 감지를 지금의 음성 접점 위에 놓고, 듣기 기록을 잇는다. 읽어 주기는 한 세션에서 한 길이다: 기기 음성이거나, 틀이
// google 을 넘긴 때의 Google 음성(session-voice, 13절 C378 (2) — 띠 감지를 쓰지 않고 못 들은 듣기의 셈은 회화의 것을 읽는다). 켜지 않은 기기(speech.discard_mode · speech.deaf_detect 의 ios 범위 밖)에서는 층도 감지도 없어 듣기 · 읽기가 지금 그대로다.
// - 켠 기기에서도 마이크가 멀쩡한 동안은 층이 쉬고(speech.discard_session after_silence), 말하지 않는 활동의 읽기는 층을 거치지 않는다(session-discard).
// - 차례: 음성 접점 → 버리는 듣기 층(session-discard 가 여닫음) → 문장 나눠 읽기(paced, 말하기만) → 읽기 끝 알림. 활동 조각은 맨 위 접점 하나만 받는다.
// - 소리 끝(층의 soundEnd): 활동마다 알리지 않고 걸린 읽기가 모두 끝나고 idleMs 안에 새 읽기가 없을 때 여기서 알린다. 끊어 읽기(pieces)의 조각
//   사이 쉼에 버림이 닫혀 뒤 조각이 세션 없이 나오지 않게 그 쉼보다 길게 기다린다. 누름은 버림 기계가 스스로 소리 끝으로 본다.
// - 버림 안 소리(다시 말할 차례 · 소리 없는 버림에서 누름 · 회복): 지금 활동의 영어 글(cue)을 다시 읽는다. 새 문구는 없다.
// - 녹음하지 않고, 버리는 듣기의 결과는 층이 버린다(C213 · C258).
import {
  type MicPage,
  sessionDiscardFor,
} from "@/components/session/session-discard";
import type { SessionVoiceChain } from "@/components/session/session-voice";
import type { ClientListenEntry } from "@/core/conversation/client-listen";
import {
  type HeardFacts,
  type SilenceKind,
  silenceKindOf,
  silenceStreakOf,
  uncountedOutcomeOf,
} from "@/core/speaking/mic-silence";
import type {
  DiscardSession,
  DiscardSettings,
} from "@/core/speech/discard-settings";
import {
  type DeafRule,
  deafDetectsOn,
  deafRuleOf,
  type EndRule,
  type ListenOutcome,
  type SpeechSettings,
} from "@/core/speech/listen";
import { iosUnheardOf } from "@/core/tts/ios-voice";
import type {
  DiscardLayerOptions,
  DiscardSoundLine,
} from "@/lib/speech/discard-layer";
import { createListenLog } from "@/lib/speech/listen-log";
import type { ListenPage } from "@/lib/speech/listen-page";
import { pacedSpeech } from "@/lib/speech/paced";
import type {
  ListenCallbacks,
  ListenHandle,
  SpeakOptions,
  SpeechPort,
  SpeechTraceEntry,
  SpeechTraceSink,
} from "@/lib/speech/types";
import { watchUnheard } from "@/lib/speech/unheard-watch";
import { restPrefetched, sentencePrefetch } from "@/lib/tts/sentence-prefetch";

/** 활동 조각이 듣기에 쓰는 마이크 보호. 켜지 않은 기기면 틀이 넘기지 않는다. */
export type SessionMic = {
  /** 띠 감지 규칙(이 기기에서 켰을 때만). */
  deaf: DeafRule | undefined;
  /** 버리는 듣기 층을 지금 쓸 때만: 누름 없이 다시 듣기(회복). 층은 수업 도중 켜지므로 쓸 때마다 읽는다. */
  readonly listenAuto:
    | ((rule: EndRule, on?: ListenCallbacks) => ListenHandle)
    | undefined;
  /** 버림 안 소리가 필요할 때 읽을 지금 활동의 영어 글. */
  setCue(text: string): void;
  /** 다시 말할 차례를 보임 — 그 글을 버림 안에서 다시 읽는다(층이 없으면 아무 일도 없음). */
  again(): void;
  /**
   * 듣기 하나를 무음 셈에 넣는다. over 는 speech.deaf_skip_after 번 이어진 때다: stop 이면 틀이 맡았으므로(안내) 조각은 멈추고, skip 이면 조각이
   * 한 줄 안내 뒤 그 활동만 기술 사유(no_mic)로 끝낸다.
   */
  count(facts: HeardFacts): {
    kind: SilenceKind;
    over: false | "stop" | "skip";
    /** 못 들은 듣기 뒤: 누름 없이 다시 듣기(relisten) · 다시 말할 차례(again) · 아무 소리도 내지 않고 다음 누름을 기다림(wait). */
    next: "relisten" | "again" | "wait";
  };
};

export type SessionSpeech = {
  port: SpeechPort;
  mic: SessionMic | undefined;
  /** Google 길에서만: 화면이 곧 읽을 글의 소리를 미리 받는다('선생님을 골라요'의 인사). */
  tts:
    | { prefetch(text: string, options: SpeakOptions | undefined): void }
    | undefined;
  /** 활동이 바뀜: 말로 답하는 활동인가. 새 조각의 읽기가 나가기 전에 부른다. */
  enter(spoken: boolean): void;
  /** 활동 하나가 바뀜(말하는 활동끼리도) — 듣기 기록의 sc 에만 쓴다. */
  scene(): void;
  /** 떠남(끝내기 · 홈 · 막힘 · 쉼) · '버림부터'로 돌림: 열린 버림을 닫는다. */
  leave(): void;
  /** 끝내기 · 홈이 서버를 기다리는가. 그동안 Google 길은 쪽을 새로 불러오지 않는다(기기 음성 길에서는 아무 일도 없음). */
  hold(on: boolean): void;
  /** 지난번 꺼낸 뒤 끝난 듣기의 요약(회화와 같은 꼴, 글 없음). */
  takeListens(): ClientListenEntry[];
  dispose(): void;
};

export type SessionSpeechOptions = {
  /** 음성 접점을 만든다(틀은 createBrowserSpeech, 시험은 가짜). */
  create(onTrace: SpeechTraceSink): SpeechPort;
  /** Google 소리 길(session-voice, 13절 C378 (2)). 있으면 create 대신 이 사슬을 쓴다. */
  google?: ((onTrace: SpeechTraceSink) => SessionVoiceChain) | undefined;
  speech: SpeechSettings;
  discard: DiscardSettings;
  /** speech.discard_session — 말하는 활동에서 버림 층을 켜는 때. */
  discardWhen: DiscardSession;
  /** 처음 활동이 말로 답하는 활동인가(그 뒤는 enter). */
  spoken: boolean;
  /** 문장 나눠 읽기(말하기 · 읽기 — 쓰기는 없음). */
  paced?: { rate: number; pauseMs: number } | undefined;
  /** 버림 안에서 다시 읽는 글의 빠르기 · 목소리(본보기와 같은 것). */
  cueOptions?: SpeakOptions | undefined;
  /**
   * 무음이 speech.deaf_skip_after 번 이어진 때 무엇을 하는가: guide '이 탭을 닫고 새로 열기' 안내(onGuide 를 부른다) · skip 그 활동만 건너뜀
   * (쓰기, 그리고 앞서 안내에 닿았던 말하기 활동 — 그 뒤 셈은 처음부터).
   */
  overAs(): "guide" | "skip";
  onGuide(): void;
  /** 듣기 기록에 적을 문서 표지와 시각(13절 C378 — 틀은 listenPage). */
  listenPage?: ListenPage;
  /** 못 들은 듣기가 끝난 그 자리에서 받는다(글 없음 — 틀은 unheard-send). */
  onUnheard?(entry: ClientListenEntry): void;
  /** 시험이 넘기는 문서 사실(기본은 이 문서). */
  page?: MicPage;
  /** 시험이 넘기는 쪽 숨김 알림. */
  visibility?: DiscardLayerOptions["visibility"];
};

/** 걸린 읽기가 모두 끝나고 idleMs 동안 새 읽기가 없으면 onIdle 을 한 번 부르는 접점. 그 밖은 그대로 넘긴다. */
function idleNotified(
  port: SpeechPort,
  { idleMs, onIdle }: { idleMs: number; onIdle: () => void },
): SpeechPort {
  let reading = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return {
    device: () => port.device(),
    unlockFromGesture: () => port.unlockFromGesture(),
    cancelSpeaking: () => port.cancelSpeaking(),
    listen: (rule, on) => port.listen(rule, on),
    checkMicrophone: () => port.checkMicrophone(),
    speak(text, options) {
      stop();
      reading += 1;
      return port.speak(text, options).finally(() => {
        reading -= 1;
        if (reading > 0) return;
        stop();
        timer = setTimeout(onIdle, idleMs);
      });
    },
    dispose() {
      stop();
      port.dispose();
    },
  };
}

export function createSessionSpeech(
  options: SessionSpeechOptions,
): SessionSpeech {
  const { speech, discard } = options;
  const log = createListenLog(
    options.listenPage ? { page: options.listenPage } : {},
  );
  const watch = watchUnheard(log, (entry) => options.onUnheard?.(entry));
  /**
   * 사슬이 적은 guide 단계의 셈. 사슬은 새로 불러온 쪽의 셋째부터 듣기마다 이 단계를 적는데, 단계가 남은 활동은 다시 연 뒤 '안내한 활동'
   * (micGuidedNos)으로 보아 곧바로 건너뛴다. 그래서 화면이 안내를 띄웠는지 정해진 뒤(countMarked)에 남긴다.
   */
  let guideNote: Extract<SpeechTraceEntry, { kind: "voice-note" }> | undefined;
  function recordGuideNote(shown: boolean) {
    if (guideNote === undefined) return;
    const { dr, ...tv } = guideNote.tv;
    watch.record({
      ...guideNote,
      tv: { ...tv, ...(shown && dr ? { dr } : {}) },
    });
    guideNote = undefined;
  }
  const chain = options.google?.((entry, opened) => {
    if (entry.kind === "voice-note" && entry.tv.dr === "guide")
      guideNote = entry;
    else watch.record(entry, opened);
  });
  const created = chain?.port ?? options.create(watch.record);
  const verdict = created.device();
  let cue = "";
  const line: DiscardSoundLine = {
    get text() {
      return cue;
    },
    sound: "word",
    ...(options.cueOptions ? { options: options.cueOptions } : {}),
  };
  const gate = sessionDiscardFor(created, {
    when: options.discardWhen,
    spoken: options.spoken,
    page: options.page,
    discard,
    speech,
    verdict,
    fallbackLines: { again: line, mic: line },
    onTrace: watch.record,
    ...(chain?.startedOnAudio ? { startedOnAudio: chain.startedOnAudio } : {}),
    ...(options.visibility ? { visibility: options.visibility } : {}),
  });
  const layered = gate?.port ?? created;
  const base = chain?.over(layered) ?? layered;
  const inTurn = options.paced ? pacedSpeech(base, options.paced) : base;
  const paced = chain ? restPrefetched(inTurn, chain.prefetch) : inTurn;
  const port = gate
    ? idleNotified(paced, {
        idleMs: speech.sentencePauseMs + discard.afterSoundMs,
        onIdle: () => gate.layer()?.soundEnd(),
      })
    : paced;
  // Google 길에서는 마이크가 곧바로 열려(audiostart 6 ~ 22ms) 띠 감지가 멀쩡한 듣기를 끝낸다. 회화처럼 띠를 쓰지 않고 사슬의 셈을 읽는다
  const chainCounts = chain?.counts === true;
  const detects = !chainCounts && deafDetectsOn(speech.deafDetect, verdict);
  let streak = 0;
  /** 활동을 건너뛴 때의 셈(사슬의 셈은 이어지므로 그 뒤 활동은 여기서부터 센다). */
  let skippedAt = 0;

  /** 사슬이 단 표지(iosUnheardOf)로 듣기 하나를 가른다. 셈의 기록(tv)은 guide 단계 말고는 사슬이 이미 남겼다. */
  function countMarked(facts: HeardFacts): ReturnType<SessionMic["count"]> {
    const mark = iosUnheardOf(facts.outcome);
    const plain = silenceKindOf(facts, { buttonMinMs: speech.deafButtonMinMs });
    const kind = mark ? "silent" : plain === "heard" ? "heard" : "other";
    if (kind === "heard" || (mark && mark.n <= skippedAt)) skippedAt = 0;
    gate?.listened(kind, facts.outcome);
    const stuck =
      mark?.stage === "guide" && mark.n - skippedAt >= speech.deafSkipAfter;
    const over = stuck && options.overAs();
    if (over === "skip" && mark) skippedAt = mark.n;
    // 틀이 안내를 띄우며 요약을 꺼내므로 그 앞에 적는다
    recordGuideNote(over === "guide");
    if (over === "guide") options.onGuide();
    return {
      kind,
      over: over === "guide" ? "stop" : over,
      next:
        mark?.stage === "recover"
          ? "relisten"
          : mark?.stage === "press" || mark?.stage === "switch"
            ? "wait"
            : "again",
    };
  }

  const mic: SessionMic | undefined =
    gate || detects || chainCounts
      ? {
          deaf: detects ? deafRuleOf(speech) : undefined,
          get listenAuto() {
            return gate?.layer()?.listenAuto;
          },
          setCue(text) {
            cue = text;
          },
          again: () => gate?.layer()?.again(),
          count(facts) {
            if (chainCounts) return countMarked(facts);
            // 감지를 켜지 않은 기기면 셈하지 않는다(지금 규칙대로)
            if (!detects) return { kind: "other", over: false, next: "again" };
            const kind = silenceKindOf(facts, {
              buttonMinMs: speech.deafButtonMinMs,
            });
            const run = silenceStreakOf(streak, kind, speech.deafSkipAfter);
            const over = run.over && options.overAs();
            // 건너뛴 뒤의 활동은 셈을 처음부터(한 번의 무음에 곧바로 안내가 뜨지 않게)
            streak = over === "skip" ? 0 : run.streak;
            // 층을 켜는 셈은 문이 따로 한다(들린 듣기는 그 셈을 0 으로)
            gate?.listened(kind, facts.outcome);
            if (kind === "silent") {
              // 이 듣기를 셌다는 것과 되살림 단계를 회화와 같은 칸(tv 의 dn · dr)으로 남긴다. 틀이 요약을 꺼내기 전에 적는다
              const stage = over
                ? over === "guide"
                  ? ("guide" as const)
                  : undefined
                : gate?.layer() && facts.outcome.kind === "deaf"
                  ? ("recover" as const)
                  : undefined;
              watch.record({
                at: performance.now(),
                kind: "voice-note",
                tv: {
                  p: "device",
                  dn: run.streak,
                  ...(stage ? { dr: stage } : {}),
                },
              });
            }
            if (over === "guide") options.onGuide();
            return {
              kind,
              over: over === "guide" ? "stop" : over,
              next: facts.outcome.kind === "deaf" ? "relisten" : "again",
            };
          },
        }
      : undefined;
  return {
    port,
    mic,
    tts: chain && { prefetch: sentencePrefetch(chain.prefetch) },
    enter: (spoken) => gate?.enter(spoken),
    scene: log.scene,
    leave: () => gate?.leave(),
    hold: (on) => chain?.hold(on),
    takeListens: log.take,
    dispose() {
      // 떠남을 먼저 알려야 닫으며 끊긴 읽기 · 듣기가 쪽을 새로 불러오지 않는다
      chain?.dispose();
      port.dispose();
      recordGuideNote(false);
      // 닫으며 끊긴 듣기까지 넘긴다(떠난 뒤에는 다음 기록이 없다)
      watch.flush();
    },
  };
}

/** 듣기 하나의 화면 알림. */
export type SessionListenOn = {
  /** 지금 손잡이(듣는 중 누름 · 떠남). 끝나면 없음. */
  handle(handle: ListenHandle | undefined): void;
  /** 누름이 진짜 듣기를 기다린다('준비 중이에요' — 층이 있을 때, 그리고 듣기 고침(EndRule.firm)이 걸린 단계). */
  preparing(): void;
  /**
   * 진짜 듣기가 열렸다. firm 이면 마이크가 정말 열린 때(audiostart · 소리 · 인식 글 · 기다림의 상한 firm.openWaitMs 가운데 먼저)이고, 아니면 듣기를
   * 시작한 때다.
   */
  opened(): void;
  sound(): void;
};

/**
 * 마이크가 정말 열린 것을 처음 안 때 한 번 opened 를 부르는 알림(EndRule.firm). 앞의 알림(before)도 그대로 부른다. 열렸다는 알림을 내지 않는 기기에서
 * '준비 중이에요'에 머물지 않게, 진짜 듣기를 시작한 때(begin)부터 waitMs 가 지나면 그때 부른다. 듣기가 끝나면 end 로 거둔다.
 */
function openedByMic(
  on: SessionListenOn,
  waitMs: number,
  before: ListenCallbacks,
): { callbacks: ListenCallbacks; begin(): void; end(): void } {
  let shown = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const show = () => {
    clearTimeout(timer);
    if (shown) return;
    shown = true;
    on.opened();
  };
  return {
    callbacks: {
      ...before,
      audio() {
        before.audio?.();
        show();
      },
      sound() {
        before.sound?.();
        show();
        on.sound();
      },
      text(text) {
        before.text?.(text);
        if (text.trim() !== "") show();
      },
    },
    begin() {
      if (!shown) timer ??= setTimeout(show, waitMs);
    },
    end: () => clearTimeout(timer),
  };
}

/**
 * 한 번 듣기. 보호가 없으면 지금 그대로 음성 접점의 듣기 하나다. 보호가 있으면 못 들은 듣기를 세고, 띠 감지가 가른 것은(층이 있을 때) 누름 없이 다시
 * 듣는다. silent 는 아이의 실패로 세지 않고 다시 말할 차례를 보일 듣기, over 는 틀이 안내를 맡은 듣기, skip 은 이 활동만 건너뛸 듣기다.
 */
export async function sessionListen({
  speech,
  mic,
  rule,
  cue,
  on,
}: {
  speech: SpeechPort;
  mic: SessionMic | undefined;
  rule: EndRule;
  /** 지금 활동의 영어 글(버림 안에서 다시 읽을 것). */
  cue: string;
  on: SessionListenOn;
}): Promise<
  | { kind: "outcome"; outcome: ListenOutcome }
  | { kind: "silent" }
  | { kind: "over" }
  | { kind: "skip" }
> {
  const { firm } = rule;
  if (!mic) {
    const shown = firm && openedByMic(on, firm.openWaitMs, {});
    if (shown) on.preparing();
    else on.opened();
    shown?.begin();
    const handle = speech.listen(rule, shown?.callbacks ?? { sound: on.sound });
    on.handle(handle);
    const outcome = await handle.outcome;
    shown?.end();
    on.handle(undefined);
    return { kind: "outcome", outcome };
  }
  mic.setCue(cue);
  const guarded: EndRule = mic.deaf ? { ...rule, deaf: mic.deaf } : rule;
  for (let auto = false; ; auto = true) {
    let open = false;
    let sound = false;
    let audioAt: number | undefined;
    let pressedAt: number | undefined;
    const opened = () => {
      open = true;
      if (shown) shown.begin();
      else on.opened();
    };
    const watched: ListenCallbacks = {
      sound: () => {
        sound = true;
        if (!firm) on.sound();
      },
      text: (text) => {
        if (text.trim() !== "") sound = true;
      },
      audio: () => {
        audioAt = performance.now();
      },
      started: opened,
    };
    const shown = firm && openedByMic(on, firm.openWaitMs, watched);
    const callbacks = shown?.callbacks ?? watched;
    if (shown || mic.listenAuto) on.preparing();
    if (!mic.listenAuto) opened();
    const inner =
      auto && mic.listenAuto
        ? mic.listenAuto(guarded, callbacks)
        : speech.listen(guarded, callbacks);
    on.handle({
      press() {
        // 진짜가 열리기 전 누름은 층이 걸린 누름 하나로 센다 — 듣기를 끝낸 누름만 적는다
        if (open) pressedAt ??= performance.now();
        inner.press();
      },
      cancel: () => inner.cancel(),
      outcome: inner.outcome,
      get capAt() {
        return inner.capAt;
      },
    });
    const outcome = await inner.outcome;
    shown?.end();
    on.handle(undefined);
    const { kind, over, next } = mic.count({
      outcome,
      audioAt,
      pressedAt,
      sound,
    });
    if (kind !== "silent")
      return { kind: "outcome", outcome: uncountedOutcomeOf(outcome) };
    if (over) return { kind: over === "skip" ? "skip" : "over" };
    if (next === "relisten" && mic.listenAuto) continue;
    if (next !== "wait") mic.again();
    return { kind: "silent" };
  }
}
