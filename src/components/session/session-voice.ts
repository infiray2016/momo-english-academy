// 말하기 · 쓰기 세션의 Google 소리 길(13절 C378 (2)). tts.session_from_level 단계부터, 회화가 이 기기 · 설정에서 Google 음성을 쓰는 때에만 연다.
// 길 고르기와 사슬은 회화와 같은 것이다(lib/tts/lesson-voice). 회화와 다른 것은 둘이다.
// - 한국어 줄과 글 자료(듣기 대본 · 이야기)도 고른 선생님의 목소리로 읽는다. 한 문서에서 기기 음성과 섞지 않으려는 것이다. 회화의 줄은 선생님 영어뿐이다.
// - 버리는 듣기 층은 세션의 규칙(speech.discard_session)대로 두고, 첫 버림은 열지 않는다(lead 를 모름으로 넘긴다).
// 소리를 받지 못한 문장은 회화와 같이 소리 없음(not_played)으로 끝나, 세션에 이미 있는 안내가 글로 보인다.
import {
  type DiscardSettings,
  discardOnDevice,
} from "@/core/speech/discard-settings";
import type { SpeechSettings } from "@/core/speech/listen";
import { isKoreanLang } from "@/core/teacher/voice";
import { iosAudioStateOf, iosScopeSettingsOf } from "@/core/tts/ios-voice";
import type { VoiceNoteEvent } from "@/core/tts/voice-note";
import { readDeviceVerdict } from "@/lib/mic-state";
import { pacedSpeech } from "@/lib/speech/paced";
import type {
  SpeakOptions,
  SpeechPort,
  SpeechTraceSink,
} from "@/lib/speech/types";
import {
  deviceVoiceCalled,
  googleSessionOf,
  markGoogleSession,
} from "@/lib/tts/doc-marks";
import { ttsDocumentFor } from "@/lib/tts/document";
import { ttsGate, ttsLineFor } from "@/lib/tts/gate";
import type { IosSwitch } from "@/lib/tts/ios-voice";
import {
  beginTalkVoice,
  dropRestingParam,
  switchHeldSpeech,
  talkOpenWhyOf,
  talkVoiceChainOf,
} from "@/lib/tts/lesson-voice";
import { restPrefetched } from "@/lib/tts/sentence-prefetch";
import { holdVoiceNoter } from "@/lib/tts/voice-note";
import type { SessionTtsView } from "@/server/tts/config";

/** 한 번 지은 Google 소리 사슬. createSessionSpeech 가 음성 접점 대신 쓴다. */
export type SessionVoiceChain = {
  /** 버림 층 바로 아래. */
  port: SpeechPort;
  /** 못 들은 듣기를 사슬이 세는가(범위 안 iPad). 참이면 듣기의 결과에 표지(iosUnheardOf)가 붙고, 띠 감지를 쓰지 않는다. */
  counts: boolean;
  /** 버림 층의 started 미루기(범위 안 iPad 만). */
  startedOnAudio: { waitMs: number } | undefined;
  /** 버림 층 위에 놓는 것: 소리를 기다리는 감싸개와 줄 꾸밈. */
  over(base: SpeechPort): SpeechPort;
  /** 뒤 문장의 소리를 미리 받는다. */
  prefetch(text: string, options: SpeakOptions | undefined): void;
  /** 끝내기 · 홈이 서버를 기다리는 동안 새로 불러오기를 미룬다. */
  hold(on: boolean): void;
  /** 더는 새로 불러오지 않는다(결과 화면). 그 뒤로 들려주지 못한 줄은 소리 없음으로 끝난다. */
  settle(): void;
  /** 떠남. 접점을 닫기 전에 부른다(그 뒤에는 새로 불러오지 않는다). */
  dispose(): void;
};

export type SessionVoice =
  /** 기기 음성(지금 그대로). */
  | { kind: "device" }
  /** 쪽을 새로 불러오는 중이라 아무것도 짓지 않는다. */
  | { kind: "reload" }
  | { kind: "google"; chain(onTrace: SpeechTraceSink): SessionVoiceChain };

/** 어느 줄인지 화면이 적지 않은 읽기의 표지. 열쇠를 기록에 남기지 않는 갈래다. */
const LINE = { kind: "made", named: false } as const;

type VoiceInput = {
  sessionId: string;
  tts: SessionTtsView | null;
  /** 고른 선생님. 없으면 자료의 선생님이다. */
  teacherKey: string | undefined;
  speech: SpeechSettings;
  discard: DiscardSettings;
  /** 이 단계의 빠르기(빠르기를 넘기지 않은 영어 줄에 쓴다). */
  rate: number;
};

type VoiceDeps = {
  begin?: typeof beginTalkVoice;
  documentFor?: typeof ttsDocumentFor;
  holdNoter?: (
    lesson: Parameters<typeof holdVoiceNoter>[0],
  ) => ReturnType<typeof holdVoiceNoter>;
  switcherOf?: (sessionId: string) => IosSwitch;
  googleSession?: () => string | undefined;
  markGoogleSession?: (sessionId: string) => void;
  reload?: () => void;
};

/**
 * 세션을 열 때의 길(효과 안에서만 부른다 — 쪽을 새로 불러올 수 있다). tts 는 서버가 이 수업에 준 자료이고 없으면 기기 음성이다. onReload 는 쪽을
 * 새로 불러오기 바로 앞에 부른다(아직 보내지 못한 것을 둔다). deps 는 시험이 넘긴다.
 */
export function openSessionVoice(
  {
    sessionId,
    tts,
    teacherKey,
    speech,
    discard,
    rate,
    onReload,
  }: VoiceInput & { onReload(): void },
  deps: VoiceDeps = {},
): SessionVoice {
  // 결과 화면에서 새로 불러오지 않고 온 문서에는 앞 세션의 Google 소리가 남아 있다. 기기 음성으로 열 수업이면 섞지 않게 새로 불러온다
  if (
    (tts === null || !tts.on || tts.resting) &&
    (deps.googleSession ?? googleSessionOf)() !== undefined
  ) {
    (deps.reload ?? (() => window.location.reload()))();
    return { kind: "reload" };
  }
  if (tts === null) return { kind: "device" };
  const verdict = readDeviceVerdict();
  const layerPlaced = discardOnDevice(discard.mode, verdict);
  const note = (event: VoiceNoteEvent) => {
    const noter = (deps.holdNoter ?? holdVoiceNoter)({
      sessionId,
      browser: verdict.name,
    });
    noter.note(event);
    noter.release();
  };
  const openedOnDevice = (
    flag: Parameters<typeof talkOpenWhyOf>[0]["flag"],
  ): SessionVoice => {
    const why = talkOpenWhyOf({ tts, verdict, flag, lead: null, layerPlaced });
    if (tts.settings.keepAi && why !== null) note({ did: "open_device", why });
    return { kind: "device" };
  };
  // 자료를 쓸 수 없으면 회화와 달리 쪽을 새로 불러오지 않는다: 기기 음성으로 여는 세션은 지금 그대로여야 한다
  if (!tts.on || tts.resting) {
    dropRestingParam();
    return openedOnDevice(null);
  }

  const { start, sw, flag } = (deps.begin ?? beginTalkVoice)({
    sessionId,
    tts,
    verdict,
    discardMode: discard.mode,
    layerPlaced,
    lead: null,
  });
  if (start.reload) return { kind: "reload" };
  const { path } = start;
  const doc = start.ttsDoc
    ? (deps.documentFor ?? ttsDocumentFor)(
        tts.settings.mode,
        verdict,
        path === "ai" ? { iosScope: true } : {},
      )
    : undefined;
  if (doc === undefined)
    // 떠나는 문서(곧 새로 불러옴)는 남기지 않는다
    return start.ttsDoc || path !== null
      ? openedOnDevice(flag)
      : { kind: "device" };
  if (path === "ai") (deps.markGoogleSession ?? markGoogleSession)(sessionId);

  return {
    kind: "google",
    chain(onTrace) {
      const noter = tts.settings.keepAi
        ? (deps.holdNoter ?? holdVoiceNoter)({
            sessionId,
            browser: verdict.name,
          })
        : undefined;
      const noteVoice = (event: VoiceNoteEvent) => {
        const ae = event.ae ?? iosAudioStateOf(doc.output.state());
        noter?.note({ ...event, ...(ae === undefined ? {} : { ae }) });
      };
      noteVoice({ did: "open_ai", ...(sw === null ? {} : { why: sw }) });
      const { port, switcher, startedOnAudio } = talkVoiceChainOf({
        path,
        doc,
        sessionId,
        speech,
        ttsSettings: tts.settings,
        sw,
        lead: null,
        onTrace,
        onVoice: noteVoice,
        ...(deps.switcherOf ? { switcherOf: deps.switcherOf } : {}),
      });
      const unsubscribe = switcher?.subscribe((state) => {
        if (state.why === null || state.reloading) return;
        noteVoice({ did: "reload", why: state.why });
        onReload();
      });
      const teacher = teacherKey ?? tts.teacherKey;
      const korean = { rate: speech.rateKo };
      /** 화면이 넘긴 읽기를 Google 이 읽을 줄로 꾸민다. */
      const dressed = (options: SpeakOptions | undefined): SpeakOptions => ({
        ...options,
        rate: options?.rate ?? rate,
        tts: options?.tts ?? LINE,
      });
      return {
        port,
        counts: path === "ai",
        startedOnAudio,
        over(base) {
          const gate = ttsGate(base, {
            document: doc,
            settings: tts.settings,
            teacherKey: teacher,
            voices: tts.voices,
            korean,
            verdict,
            speech,
            sessionId,
          });
          const held = switchHeldSpeech(gate, switcher);
          return {
            ...held,
            speak: (text, options) =>
              isKoreanLang(options?.lang) && !speech.readKo
                ? Promise.resolve({ kind: "skipped", reason: "read_ko_off" })
                : held.speak(text, dressed(options)),
          };
        },
        prefetch(text, options) {
          if (isKoreanLang(options?.lang) && !speech.readKo) return;
          const line = ttsLineFor(text, dressed(options), {
            teacherKey: teacher,
            voices: tts.voices,
            korean,
            settings: tts.settings,
            speech,
          });
          if (line) doc.prefetch(line);
        },
        hold: (on) => switcher?.serverWait(on),
        settle: () => switcher?.closing(),
        dispose() {
          switcher?.dispose();
          unsubscribe?.();
          noter?.release();
        },
      };
    },
  };
}

export type ResultVoice =
  | { kind: "device" }
  | { kind: "reload" }
  | { kind: "google"; port: SpeechPort; dispose(): void };

/**
 * 결과 화면이 되짚기를 읽을 길(효과 안에서만 부른다). 그 세션이 Google 길로 열리는 수업이면 같은 소리로 읽는다. 기기 음성으로 읽으면 다음 수업이
 * 쪽을 새로 불러오게 되고, 누름이 없는 새 문서에서는 되짚기의 소리도 나지 않는다. 결과 화면은 듣지 않으므로 버림 층이 없고, 새로 불러오지도
 * 않는다. 이 문서에서 Google 길로 끝난 세션이면 그사이 목소리가 쉬게 되어도 기기 음성으로 넘기지 않는다(C363). 목소리 기록은 세션의 것이라 남기지
 * 않는다. 기기 음성을 부른 문서이면 섞지 않으려고 기기 음성으로 읽는데, 범위 설정(iPad)에서만 그렇다. 그 밖의 기기에서는 수업을 연 누름이 소리
 * 없는 기기 음성으로 잠금을 풀어 두므로 그 표지로는 길을 가를 수 없고, 섞여도 되어 세션도 보지 않는다.
 */
export function openResultVoice(
  { tts, ...input }: VoiceInput,
  deps: VoiceDeps & { deviceVoiceCalled?: () => boolean } = {},
): ResultVoice {
  const scoped =
    tts !== null &&
    iosScopeSettingsOf({
      verdict: readDeviceVerdict(),
      ttsMode: tts.settings.mode,
      discardMode: input.discard.mode,
    });
  if (scoped && (deps.deviceVoiceCalled ?? deviceVoiceCalled)())
    return { kind: "device" };
  const carried = (deps.googleSession ?? googleSessionOf)() === input.sessionId;
  const opened = openSessionVoice(
    {
      ...input,
      tts: tts && carried ? { ...tts, on: true, resting: false } : tts,
      onReload() {},
    },
    { ...deps, holdNoter: () => ({ note() {}, release() {} }) },
  );
  if (opened.kind !== "google") return opened;
  const chain = opened.chain(() => {});
  chain.settle();
  const port = restPrefetched(
    pacedSpeech(chain.over(chain.port), {
      rate: input.rate,
      pauseMs: input.speech.sentencePauseMs,
    }),
    chain.prefetch,
  );
  return {
    kind: "google",
    port,
    dispose() {
      chain.dispose();
      port.dispose();
    },
  };
}
