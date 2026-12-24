// 마이크 점검 쪽 'S 라운드'의 AI 음성 길(브리프 2026-12-23-AI-수업-구조-재검토/task10-impl-probe2 요구사항 1 · 13절 C301). 실제 회화 수업은 iPad 에서 기기
// 음성이 아니라 받아 온 소리를 Web Audio 로 낸다. 그 길의 소리 내기(createAiSound)와 갈래 ba 의 접점(aiChatPort)이 여기 있다.
// - 소리는 수업의 재생 모듈(src/lib/tts/web-audio.ts)을 그대로 부른다. 소리 출력(AudioContext)은 문서에 하나이고, 판이 끝날 때까지 닫지도 재우지도
//   않는다. 수업과 다른 점은 받아 오는 곳뿐이다: Google 음성 합성을 부르지 않고 점검용 소리 파일 하나를 되풀이해 낸다.
// - ba 는 talk-frame 의 iPad AI 음성 길과 같은 층을 쌓는다: 음성 접점 → iosVoicePort(path ai) → 버림 층. 틈과 문턱은 모두 수업의 설정값에서 온다.
//   수업이 기기 음성으로 바꾸며 쪽을 새로 불러오는 자리(바꿈)에서는 까닭만 적고 그대로 이어 간다.
// - React · DOM 없는 모듈이다. 단위 시험(tests/unit/mic-probe-round-s-sound.test.ts)이 가짜 소리 출력으로 돌린다. 녹음하지 않는다.
import { speakHeardOf } from "@/core/speech/pace";
import type { TtsClientSettings } from "@/core/tts/settings";
import { discardLayerFor } from "@/lib/speech/discard-layer";
import type { SpeakOutcome, SpeechPort } from "@/lib/speech/types";
import { createTtsDocument } from "@/lib/tts/document";
import { type IosSwitch, iosVoicePort } from "@/lib/tts/ios-voice";
import {
  type AudioContextLike,
  createTtsAudioOutput,
  type FrameScheduler,
  type TtsAudioOutput,
  type TtsPlayback,
} from "@/lib/tts/web-audio";
import { SPEAK_SENTENCE } from "./probe-log";
import {
  foldTrace,
  portOf,
  ruleOf,
  type SAiSound,
  type SPlayed,
  type SPort,
  type SPortParts,
  type SSound,
  type STimers,
  switchWhyOf,
} from "./s-round";
import { tryCall } from "./w-round";

/** 소리 파일을 기다리는 상한. 넘으면 no-file 로 적는다. */
const LOAD_WAIT_MS = 10_000;

type Context = AudioContextLike & {
  close?(): Promise<void>;
  addEventListener?(type: "statechange", listener: () => void): void;
};

export function createAiSound(
  deps: STimers & {
    createContext(): AudioContextLike | undefined;
    load(): Promise<ArrayBuffer>;
    /** 수업의 시작 상한(tts.start_timeout_ms) · 끝 여유(speech.speak_end_timeout_extra_seconds). */
    startTimeoutMs: number;
    endExtraMs: number;
    frame?: FrameScheduler;
  },
): SAiSound {
  const { now } = deps;
  const watchers = new Set<(state: string) => void>();
  let context: Context | undefined;
  let made: TtsAudioOutput | null = null;
  let bytes: Promise<ArrayBuffer> | null = null;

  const output = () => {
    made ??= createTtsAudioOutput({
      createContext: () => {
        const next: Context | undefined = deps.createContext();
        context = next;
        next?.addEventListener?.("statechange", () => {
          if (next !== context) return;
          for (const fn of watchers) fn(next.state);
        });
        return next;
      },
      ...(deps.frame === undefined ? {} : { frame: deps.frame }),
    });
    return made;
  };
  const load = () => {
    bytes ??= deps.load().catch((error: unknown) => {
      // 다음 차례에 다시 받아 본다
      bytes = null;
      throw error;
    });
    return bytes;
  };
  const state = () => made?.state() ?? null;

  return {
    output,
    state,
    wake() {
      output().wake("gesture");
      load().catch(() => undefined);
    },
    ready(done) {
      const from = now();
      const stop = new AbortController();
      const out = output();
      load().catch(() => undefined);
      // 새로 불러온 문서에는 소리 출력이 없다. 누름 밖에서도 만들어 보고, 깨지 않으면 부르는 쪽이 누름을 청한다
      if (state() === null) out.wake("open");
      out.wake("resume");
      void out.whenAwake(deps.startTimeoutMs, stop.signal).then((awake) => {
        if (!stop.signal.aborted) done(awake, Math.round(now() - from));
      });
      return () => stop.abort();
    },
    play(on) {
      const out = output();
      let over = false;
      let playback: TtsPlayback | null = null;
      let startAt: number | null = null;
      let clock: number | undefined;
      let from = state();
      const finish = (how: SPlayed["how"]) => {
        if (over) return;
        over = true;
        deps.cancelLater(cap);
        const end = out.clock();
        const flowMs =
          clock === undefined || end === undefined
            ? null
            : Math.round((end - clock) * 1_000);
        on.done({ startAt, endAt: now(), how, flowMs, from });
      };
      const cap = deps.later(() => finish("no-file"), LOAD_WAIT_MS);
      load().then(
        (data) => {
          if (over) return;
          deps.cancelLater(cap);
          from = state();
          playback = out.play(data, {
            startTimeoutMs: deps.startTimeoutMs,
            endExtraMs: deps.endExtraMs,
            onStart: () => {
              if (over) return;
              startAt = now();
              on.start?.();
            },
          });
          clock = out.clock();
          void playback.result.then(finish);
        },
        () => finish("no-file"),
      );
      return () => {
        over = true;
        deps.cancelLater(cap);
        playback?.stop();
      };
    },
    watch(fn) {
      watchers.add(fn);
      return () => watchers.delete(fn);
    },
    close() {
      const old = context;
      context = undefined;
      made = null;
      if (old !== undefined) {
        tryCall(() => void old.close?.().catch(() => undefined));
      }
    },
  };
}

/** 낸 소리를 음성 접점의 읽기 결과로 옮긴다(browser.ts 의 AI 음성 읽기와 같은 갈래). */
function outcomeOf({ how }: SPlayed): SpeakOutcome {
  if (how === "ended" || how === "no-end") {
    const heard = speakHeardOf({ started: true, endNotified: how === "ended" });
    return { kind: "ended", heard };
  }
  if (how === "stopped") return { kind: "cancelled" };
  return { kind: "error", code: how, started: false };
}

/** 갈래 ba: 회화의 iPad AI 음성 길(talk-frame 의 path ai)과 같은 층. 버림을 열 수 없는 브라우저면 null. */
export function aiChatPort(
  parts: SPortParts & { sound: SAiSound; tts: TtsClientSettings },
): SPort | null {
  const { speech, rate, sound, tts } = parts;
  const fold = foldTrace();
  let last: Omit<SSound, "wakeMs"> | null = null;
  let sw: string | null = null;
  let playing: { stop(): void } | null = null;

  const created = parts.create(fold.add);
  const openDiscard = created.openDiscard?.bind(created);
  if (openDiscard === undefined) {
    created.dispose();
    return null;
  }
  const speak: SpeechPort["speak"] = (_text, options) => {
    playing?.stop();
    return new Promise((resolve) => {
      let inside = false;
      const stop = sound.play({
        start: () => {
          inside = fold.openDiscards() > 0;
          options?.onStart?.();
        },
        done: (played) => {
          playing = null;
          last = { ...played, inside, open: null, sw: null };
          sw ??= switchWhyOf(played.how);
          resolve(outcomeOf(played));
        },
      });
      playing = {
        stop() {
          playing = null;
          stop();
          resolve({ kind: "cancelled" });
        },
      };
    });
  };
  const voiced: SpeechPort = {
    device: () => created.device(),
    // 소리 출력은 러너가 누름 안에서 깨운다. 수업의 AI 음성 길처럼 소리 없는 기기 발화를 하지 않는다
    unlockFromGesture: () => undefined,
    speak,
    cancelSpeaking: () => playing?.stop(),
    listen(rule, on) {
      if (last !== null) last.open = sound.state();
      return created.listen(rule, on);
    },
    checkMicrophone: () => created.checkMicrophone(),
    openDiscard,
    synthState: () => ({
      speaking: sound.output().playing(),
      pending: sound.output().preparing(),
    }),
    dispose() {
      playing?.stop();
      created.dispose();
    },
  };
  const switcher: IosSwitch = {
    // 수업의 바꿈 관리자처럼 첫 까닭만 남긴다
    trigger: (why) => {
      sw ??= why;
    },
    serverWait: () => undefined,
    closing: () => undefined,
    dispose: () => undefined,
    state: () => ({ why: null, closing: false, reloading: false }),
    subscribe: () => () => undefined,
  };
  const wrapped = iosVoicePort(voiced, {
    path: "ai",
    // 소리 출력의 상태와 깨우기만 쓴다. 합성 요청은 나가지 않는다
    doc: createTtsDocument({
      output: sound.output(),
      openWake: false,
      request: () => Promise.reject(new Error("no-request")),
    }),
    switcher,
    settings: {
      ...tts,
      deafButtonMinMs: speech.deafButtonMinMs,
      deafSkipAfter: speech.deafSkipAfter,
    },
    onTrace: fold.add,
  });
  const line = { text: SPEAK_SENTENCE, sound: "short" } as const;
  const wait = { waitMs: tts.iosOpenWaitMs };
  const layer = discardLayerFor(wrapped, {
    discard: { ...parts.discard, mode: "all" },
    speech,
    verdict: created.device(),
    fallbackLines: { again: line, mic: line },
    onTrace: fold.add,
    startedOnAudio: wait,
    // 수업의 첫 인사처럼 첫 소리도 버림 안에서 낸다
    firstDiscard: { when: () => true, ...wait },
  });
  if (layer === null) {
    wrapped.dispose();
    return null;
  }
  return portOf(parts, fold, {
    // 여기서 풀면 층이 첫 버림을 곧바로 열어 소리 재기의 듣기와 겹친다. 첫 소리 바로 앞에서 푼다
    unlock: () => undefined,
    async speak(text) {
      last = null;
      sw = null;
      layer.port.unlockFromGesture();
      const spoken = await layer.port.speak(text, { rate });
      layer.soundEnd();
      return spoken;
    },
    async listen(_text, hooks) {
      layer.port.cancelSpeaking();
      const handle = layer.port.listen(ruleOf(speech), {
        started: hooks.opened,
      });
      hooks.handle(handle);
      await handle.outcome;
      return false;
    },
    sound: () => last && { ...last, sw, wakeMs: null },
    leave() {
      layer.port.cancelSpeaking();
      layer.leave();
    },
    dispose: () => layer.port.dispose(),
  });
}
