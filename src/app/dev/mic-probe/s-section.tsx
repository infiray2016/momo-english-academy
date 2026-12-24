"use client";

// 마이크 점검 쪽 'S 라운드'(혼자 도는 점검)의 화면 몫(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-s). 요청자는 한 번만 누른다. 러너와 판정은
// s-round.ts 에 있고, 여기서는 브라우저의 마이크 · 오디오 맥락 · 화면 꺼짐 막기 · sessionStorage 와 수업 코드의 접점을 잇는다.
// 음성 설정은 정본 시드(seed/settings.json)에서 읽는다(쪽 몸이 설정을 넘기지 않는다). 이 쪽은 운영 빌드에서 빠진다(page.preview.tsx).
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { MicPage } from "@/components/session/session-discard";
import {
  discardSessionFrom,
  discardSettingsFrom,
} from "@/core/speech/discard-settings";
import { speechSettingsFrom } from "@/core/speech/listen";
import { speakRateOf } from "@/core/speech/pace";
import { ttsClientSettingsOf, ttsSettingsFrom } from "@/core/tts/settings";
import { createBrowserSpeech } from "@/lib/speech/browser";
import type { AudioContextLike } from "@/lib/tts/web-audio";
import settingsSeed from "../../../../seed/settings.json";
import { readAudioSession } from "../speech-probe/probe-browser";
import { type DMeterDeps, openDirect } from "./d-round";
import {
  A_AUDIO_URL,
  type ProbeEnv,
  UNLOCK_TEXT,
  UNLOCK_VOLUME,
} from "./probe-log";
import { S_TEXT, sAgainText, sErrorText, sStatusText } from "./probe-text";
import { SKeeper, type SKeeperDeps, sKeepOptionsOf } from "./s-keep";
import {
  chatPort,
  lessonPort,
  openHold,
  S_LEVEL,
  type SAiSound,
  type SDevices,
  SRunner,
  type SRunnerDeps,
  type SView,
  sDeviceGroupOf,
  sOptionsOf,
  sSavedOf,
} from "./s-round";
import { aiChatPort, createAiSound } from "./s-sound";
import { errorFields, tryCall } from "./w-round";

const SAVE_KEY = "momo.mic-probe.s-round";
/** 마지막 판의 기록(localStorage — 탭 · 사파리 종료를 넘어 남음). */
const KEPT_KEY = "momo.mic-probe.s-kept";
/** 새로 불러온 뒤 쪽의 환경을 읽고 자리를 잡을 때까지. */
const RESUME_AFTER_MS = 500;
/** 새 오디오 맥락이 도는지 보는 시간. */
const AUDIO_CHECK_MS = 300;
const PROBE_PATH = "/dev/mic-probe";
/** 첫 듣기의 되풀이(hop)에서 잠깐 가 있는 화면과 거기 머무는 시간. */
const AWAY_PATH = `${PROBE_PATH}/away`;
const AWAY_MS = 1_000;

const values = new Map<string, unknown>(
  settingsSeed.settings.map((row) => [row.key, row.value]),
);
const setting = (key: string) => values.get(key);

const timers = {
  now: () => performance.now(),
  later: (fn: () => void, ms: number) => window.setTimeout(fn, ms),
  cancelLater: (id: number) => window.clearTimeout(id),
};

function meterDeps(): DMeterDeps {
  const media = navigator.mediaDevices as MediaDevices | undefined;
  return {
    ...timers,
    getUserMedia:
      typeof media?.getUserMedia === "function"
        ? (constraints) => media.getUserMedia(constraints)
        : null,
    createContext:
      typeof window.AudioContext === "function"
        ? () => new window.AudioContext()
        : null,
    groupOf: sDeviceGroupOf,
  };
}

/** 소리 입력 장치의 수와 갈래. 이름은 여기서 갈래로 바꾸고 버린다. 마이크를 열지 않으므로 허용 전에는 모름으로 나온다. */
async function inputDevices(): Promise<SDevices> {
  const none = (error: string) => ({ count: null, groups: [], error });
  const media = navigator.mediaDevices as MediaDevices | undefined;
  if (typeof media?.enumerateDevices !== "function") return none("unsupported");
  try {
    const all = await media.enumerateDevices();
    const inputs = all.filter((d) => d.kind === "audioinput");
    return {
      count: inputs.length,
      groups: inputs.map((d) => sDeviceGroupOf(d.label)),
      error: null,
    };
  } catch (error) {
    return none(errorFields(error).code);
  }
}

/** 쪽 · 장치 · 권한의 사건을 도는 러너에 넘긴다. shown 은 쪽이 다시 보일 때 러너 다음에 부른다. 돌려준 함수로 그만 듣는다. */
export function watchBrowser(
  runner: () =>
    | Pick<
        SRunner,
        "hide" | "show" | "leave" | "pageShow" | "permission" | "devicesChanged"
      >
    | undefined,
  shown: () => void,
): () => void {
  const over = new AbortController();
  const { signal } = over;
  const media = navigator.mediaDevices as MediaDevices | undefined;
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) runner()?.hide();
      else {
        runner()?.show();
        shown();
      }
    },
    { signal },
  );
  window.addEventListener("pagehide", (e) => runner()?.leave(e.persisted), {
    signal,
  });
  window.addEventListener("pageshow", (e) => runner()?.pageShow(e.persisted), {
    signal,
  });
  media?.addEventListener?.("devicechange", () => runner()?.devicesChanged(), {
    signal,
  });
  // 이 이름을 모르는 브라우저는 거절하거나 던진다
  tryCall(() => {
    const { permissions } = navigator as { permissions?: Permissions };
    void permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((status) => {
        status.addEventListener(
          "change",
          () => runner()?.permission(status.state),
          { signal },
        );
      })
      .catch(() => undefined);
  });
  return () => over.abort();
}

/** 이 문서에서 연 인식 세션 · 직접 입력의 수. 화면을 옮겨도 이어진다. */
const docCount = { sessions: 0, directs: 0 };
/** AI 음성 길의 소리. 수업처럼 문서에 하나이고, 화면을 옮겨도 소리 출력이 이어진다. 소리 출력은 갈래 ma · ba 를 돌 때 처음 만든다. */
let documentSound: SAiSound | null = null;
function aiSound(): SAiSound {
  documentSound ??= createAiSound({
    ...timers,
    createContext: () => {
      const { AudioContext: Ctor } = window as unknown as {
        AudioContext?: new () => AudioContextLike;
      };
      return Ctor === undefined ? undefined : new Ctor();
    },
    // 수업이 받는 것과 같은 형식(tts.audio_encoding)의 점검용 소리
    load: async () => {
      const response = await fetch(A_AUDIO_URL.mp3, {
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error(`http ${response.status}`);
      return response.arrayBuffer();
    },
    startTimeoutMs: ttsSettingsFrom(setting).startTimeoutMs,
    endExtraMs: speechSettingsFrom(setting).speakEndExtraMs,
  });
  return documentSound;
}

/** 쪽이 들고 있는 오디오 맥락 하나. 잠금만 풀고 재워 둔다(도는 채로 두면 수업과 소리 통로가 달라진다). */
function soundKeeper() {
  let context: AudioContext | null = null;
  const close = () => {
    void context?.close().catch(() => undefined);
    context = null;
  };
  /** 새로 만들어 깨우고, 잠깐 뒤 돌았는지 알린 다음 재운다. */
  const open = (done?: (running: boolean) => void) => {
    close();
    if (typeof window.AudioContext !== "function") {
      const id = timers.later(() => done?.(false), 0);
      return () => timers.cancelLater(id);
    }
    const made = new window.AudioContext();
    context = made;
    void made.resume().catch(() => undefined);
    const id = timers.later(() => {
      const running = made.state === "running";
      if (running) void made.suspend().catch(() => undefined);
      done?.(running);
    }, AUDIO_CHECK_MS);
    return () => timers.cancelLater(id);
  };
  return { open, close, state: () => context?.state ?? null };
}

/**
 * 화면 꺼짐 막기(되는 브라우저만). 도는 점검(run)과 기록 다시 보내기(keep) 가운데 하나라도 바라면 켜 둔다. 가려지면 브라우저가 스스로 풀므로 다시 보일
 * 때 같은 쪽이 다시 부르면 다시 건다.
 */
export function wakeKeeper() {
  type Sentinel = { release(): Promise<void> };
  const lock = (
    navigator as {
      wakeLock?: { request(type: "screen"): Promise<Sentinel> };
    }
  ).wakeLock;
  const wanted = new Set<"run" | "keep">();
  let held: Sentinel | null = null;
  const free = () => {
    void held?.release().catch(() => undefined);
    held = null;
  };
  return (who: "run" | "keep", on: boolean) => {
    if (!on) {
      wanted.delete(who);
      if (wanted.size === 0) free();
      return;
    }
    const joins = wanted.size > 0 && !wanted.has(who);
    wanted.add(who);
    // 다시 보내기는 이미 잡힌 것에 얹히기만 한다. 점검(run)은 시작 누름 안에서 부르므로 늘 새로 건다(앞서 건 것이 거절됐거나 풀렸을 수 있다)
    if (who === "keep" && joins) return;
    free();
    lock
      ?.request("screen")
      .then((sentinel) => {
        free();
        held = sentinel;
        if (wanted.size === 0) free();
      })
      .catch(() => undefined);
  };
}

/** 쪽 본체가 주는 것: 인식 · 읽기(다른 라운드와 같은 것) · 환경 · 서버 로그 보내기. */
export type SRoundHost = Pick<SRunnerDeps, "createRecognition" | "speech"> & {
  env(): ProbeEnv | null;
  send(body: string, reply: (ok: boolean) => void): void;
};

const forgetSaved = () =>
  tryCall(() => window.sessionStorage.removeItem(SAVE_KEY));

/** 기기 저장소(마지막 판의 기록). 쓸 수 없으면(개인 정보 보호 모드 · 한도 넘음) 던지지 않고 null · 거짓이다. */
export function keepStore(): SKeeperDeps["store"] {
  return {
    read: () => {
      try {
        return window.localStorage.getItem(KEPT_KEY);
      } catch {
        return null;
      }
    },
    write: (raw) => {
      try {
        window.localStorage.setItem(KEPT_KEY, raw);
        return true;
      } catch {
        return false;
      }
    },
    clear: () => tryCall(() => window.localStorage.removeItem(KEPT_KEY)),
  };
}

/** 러너가 쪽과 함께 쓰는 것: 화면 켜 두기 · 보내는 줄을 기기에 남기기. */
type SShared = {
  wake: ReturnType<typeof wakeKeeper>;
  record(body: string): void;
};

/** 러너 한 판의 몫. '시작'마다 새로 만든다. */
export function runnerDeps(
  host: () => SRoundHost,
  shared: SShared = { wake: wakeKeeper(), record: () => undefined },
  /** 다른 화면으로 옮긴다(Next 의 화면 이동). */
  go: (href: string) => void = () => undefined,
): SRunnerDeps & { close(moved?: boolean): void } {
  const speech = speechSettingsFrom(setting);
  const discard = discardSettingsFrom(setting);
  const rate = speakRateOf(S_LEVEL, speech);
  const tts = ttsClientSettingsOf(ttsSettingsFrom(setting));
  const sound = soundKeeper();
  const ai = aiSound();
  const meter = meterDeps();
  // 갈래 나의 쪽 상태. 넘기지 않으면 문서 하나에서 이어져, 앞 판이 무음이었을 때 둘째 판이 버림 층이 켜진 채 시작한다
  const page: MicPage = { silent: false };
  /** 새로 불러오거나 돌아온 쪽이 이어 갈 상태. 저장할 수 없으면 거짓. */
  let closed = false;
  const saveThen = (state: string, leave: () => void) => {
    try {
      window.sessionStorage.setItem(
        SAVE_KEY,
        JSON.stringify({ at: Date.now(), state }),
      );
      leave();
    } catch {
      forgetSaved();
      return false;
    }
    return true;
  };
  return {
    ...timers,
    wall: () => Date.now(),
    rate,
    aiGapMs: discard.gapMs,
    ai,
    doc: docCount,
    createRecognition: () => host().createRecognition(),
    speech: () => host().speech(),
    direct: (echo, on) => openDirect(echo, meter, on),
    hold: (done) => openHold(meter, done),
    renewAudio: (done) => sound.open(done),
    port: (arm) => {
      const parts = {
        ...timers,
        create: (
          onTrace: Parameters<Parameters<typeof lessonPort>[0]["create"]>[0],
        ) => createBrowserSpeech({ settings: speech, onTrace }),
        speech,
        discard,
        rate,
      };
      if (arm === "ba") return aiChatPort({ ...parts, sound: ai, tts });
      return arm === "na"
        ? lessonPort({
            ...parts,
            discardWhen: discardSessionFrom(setting),
            page,
          })
        : chatPort(parts);
    },
    unlock: (which) => {
      if (which.ai) ai.wake();
      else sound.open();
      if (!which.device) return;
      host()
        .speech()
        ?.speak(
          { text: UNLOCK_TEXT, volume: UNLOCK_VOLUME },
          {
            start: () => undefined,
            end: () => undefined,
            error: () => undefined,
          },
        );
    },
    awake: (on) => shared.wake("run", on),
    reload: (state) => saveThen(state, () => window.location.reload()),
    hop: (state) =>
      saveThen(state, () => go(`${AWAY_PATH}${window.location.search}`)),
    forget: forgetSaved,
    env: () => {
      const env = host().env();
      return env === null
        ? null
        : {
            device: env.device,
            userAgent: env.userAgent,
            micPermission: env.micPermission,
            tabId: env.tabId,
            navigationType: env.navigationType,
          };
    },
    audioSession: () => {
      const { type, state } = readAudioSession();
      return type === undefined && state === undefined
        ? null
        : { type: type ?? null, state: state ?? null };
    },
    output: () => ai.state() ?? sound.state(),
    devices: inputDevices,
    send: (body, reply) => {
      tryCall(() => shared.record(body));
      host().send(body, reply);
    },
    close: (moved = false) => {
      // AI 음성의 소리 출력은 문서에 하나라 다음 판도 쓴다. 끝난 판의 늦은 답이 새 판의 것을 닫지 않게 판마다 한 번만 닫는다
      if (closed) return;
      closed = true;
      sound.close();
      // 다른 화면에 갔다 오는 동안에도 수업처럼 소리 출력을 그대로 둔다
      if (!moved) ai.close();
    },
  };
}

/** 러너가 스스로 새로 불러온 뒤면 저장한 상태를 꺼내고 지운다(한 번만 쓴다). */
function takeSaved(): ReturnType<typeof sSavedOf> {
  try {
    const raw = window.sessionStorage.getItem(SAVE_KEY);
    if (raw === null) return null;
    window.sessionStorage.removeItem(SAVE_KEY);
    const saved = JSON.parse(raw) as { at?: unknown; state?: unknown };
    return typeof saved.at === "number" && typeof saved.state === "string"
      ? sSavedOf(saved.state, Date.now() - saved.at)
      : null;
  } catch {
    return null;
  }
}

/** S 라운드의 상태. 다른 라운드가 도는 동안 화면에서 빠져도 이어지게 쪽 본체가 든다. */
export function useSRound(host: SRoundHost) {
  const [view, setView] = useState<SView | null>(null);
  /** 지난 판에서 다시 보낸 줄 수. */
  const [again, setAgain] = useState<number | null>(null);
  const hostRef = useRef(host);
  hostRef.current = host;
  const router = useRouter();
  const live = useRef<{
    runner: SRunner;
    close(moved?: boolean): void;
  } | null>(null);
  /** 개발 모드는 효과를 두 번 돌리므로 꺼낸 상태를 들고 있는다. */
  const saved = useRef<ReturnType<typeof sSavedOf> | undefined>(undefined);
  const keep = useRef<(SShared & { keeper: SKeeper }) | null>(null);
  const keepOf = useRef(() => {
    if (keep.current !== null) return keep.current;
    const wake = wakeKeeper();
    const keeper = new SKeeper({
      ...timers,
      wall: () => Date.now(),
      options: () => sKeepOptionsOf(window.location.search),
      store: keepStore(),
      send: (body, reply) => hostRef.current.send(body, reply),
      awake: (on) => wake("keep", on),
      shown: setAgain,
      together: setTogether,
    });
    keep.current = { wake, keeper, record: (body) => keeper.record(body) };
    return keep.current;
  });
  /** 새 판 뒤에서 앞 판의 기록을 보내는 중인가. */
  const [together, setTogether] = useState(false);
  const make = useRef((from: ConstructorParameters<typeof SRunner>[2]) => {
    const deps = runnerDeps(
      () => hostRef.current,
      keepOf.current(),
      (href) => router.push(href),
    );
    const runner = new SRunner(
      deps,
      (next) => {
        setView(next);
        if (next.step === "done") deps.close();
      },
      from,
    );
    live.current = { runner, close: deps.close };
    return runner;
  });

  useEffect(() => {
    saved.current ??= takeSaved();
    const from = saved.current;
    const id =
      from === null
        ? null
        : window.setTimeout(() => {
            saved.current = null;
            make.current(from).resume();
          }, RESUME_AFTER_MS);
    const { keeper } = keepOf.current();
    // 이어 갈 판이 있으면 그 판이 끝난 뒤에 다시 보낸다
    keeper.open(from === null);
    const unwatch = watchBrowser(
      () => live.current?.runner,
      () => keeper.show(),
    );
    return () => {
      if (id !== null) window.clearTimeout(id);
      unwatch();
      const moved = live.current?.runner.moving;
      live.current?.runner.leave();
      tryCall(() => live.current?.close(moved));
      live.current = null;
      keeper.close();
    };
  }, []);

  return {
    view,
    again,
    together,
    /** 다른 라운드를 막는가. */
    holds: view !== null && view.step !== "done",
    start: () => make.current(sOptionsOf(window.location.search)).start(),
    stop: () => live.current?.runner.stop(),
    press: () => live.current?.runner.press(),
  };
}

/** 첫 듣기의 되풀이(hop)에서 잠깐 가 있는 화면. 곧 점검 화면으로 돌아간다. */
export function SAway() {
  const router = useRouter();
  useEffect(() => {
    const id = window.setTimeout(
      () => router.replace(`${PROBE_PATH}${window.location.search}`),
      AWAY_MS,
    );
    return () => window.clearTimeout(id);
  }, [router]);
  return (
    <main
      data-testid="mic-probe-away"
      className="mx-auto max-w-4xl bg-neutral-50 p-5 text-2xl text-neutral-900"
    >
      <p role="status">{S_TEXT.away}</p>
    </main>
  );
}

const primary =
  "min-h-28 w-full rounded-2xl border-2 border-neutral-700 bg-neutral-900 px-5 py-4 text-center font-bold text-4xl text-white disabled:opacity-40";
const quiet =
  "min-h-20 w-full rounded-2xl border-2 border-neutral-700 bg-white px-5 py-4 text-center font-bold text-2xl";

export function SSection({
  round,
  ready,
  canListen,
}: {
  round: ReturnType<typeof useSRound>;
  /** 다른 점검이 돌지 않아 시작해도 되는가 · 이 브라우저에 음성 인식이 있는가. */
  ready: boolean;
  canListen: boolean;
}) {
  const { view, holds, again, together } = round;
  const errorText = view === null ? null : sErrorText(view);
  const needsPress =
    holds && view !== null && (view.step === "press" || view.readBlocked);
  return (
    <section
      className="space-y-4 rounded-2xl border-4 border-neutral-900 bg-white p-5"
      data-testid="mic-round-s"
      data-step={view?.step}
      data-listens={view?.listens}
    >
      <h2 className="font-bold text-2xl">{S_TEXT.title}</h2>
      {!holds && <p className="text-xl leading-relaxed">{S_TEXT.guide}</p>}
      {view !== null && view.step !== "press" && (
        <p
          role="status"
          data-testid="mic-round-s-status"
          className="font-bold text-2xl leading-relaxed"
        >
          {sStatusText(view)}
        </p>
      )}
      {holds && view?.askMic && (
        <p
          data-testid="mic-round-s-ask-mic"
          className="text-xl leading-relaxed"
        >
          {S_TEXT.askMic}
        </p>
      )}
      {errorText !== null && (
        <p data-testid="mic-round-s-error" className="text-lg leading-relaxed">
          {errorText}
        </p>
      )}
      {holds && together && (
        <p
          data-testid="mic-round-s-together"
          className="text-xl leading-relaxed"
        >
          {S_TEXT.sendTogether}
        </p>
      )}
      {!holds && again !== null && (
        <p
          role="status"
          data-testid="mic-round-s-again"
          className="text-xl leading-relaxed"
        >
          {sAgainText(again)}
        </p>
      )}
      {needsPress && (
        <button
          type="button"
          data-testid="mic-round-s-press"
          className={primary}
          onClick={round.press}
        >
          {S_TEXT.pressHere}
        </button>
      )}
      {holds ? (
        <button
          type="button"
          data-testid="mic-round-s-stop"
          className={quiet}
          onClick={round.stop}
        >
          {S_TEXT.stop}
        </button>
      ) : (
        <button
          type="button"
          data-testid="mic-round-s-start"
          className={primary}
          disabled={!ready || !canListen}
          onClick={round.start}
        >
          {S_TEXT.start}
        </button>
      )}
    </section>
  );
}
