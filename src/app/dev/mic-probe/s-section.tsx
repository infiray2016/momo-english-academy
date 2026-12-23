"use client";

// 마이크 점검 쪽 'S 라운드'(혼자 도는 점검)의 화면 몫(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-s). 요청자는 한 번만 누른다. 러너와 판정은
// s-round.ts 에 있고, 여기서는 브라우저의 마이크 · 오디오 맥락 · 화면 꺼짐 막기 · sessionStorage 와 수업 코드의 접점을 잇는다.
// 음성 설정은 정본 시드(seed/settings.json)에서 읽는다(쪽 몸이 설정을 넘기지 않는다). 이 쪽은 운영 빌드에서 빠진다(page.preview.tsx).
import { useEffect, useRef, useState } from "react";
import type { MicPage } from "@/components/session/session-discard";
import {
  discardSessionFrom,
  discardSettingsFrom,
} from "@/core/speech/discard-settings";
import { speechSettingsFrom } from "@/core/speech/listen";
import { speakRateOf } from "@/core/speech/pace";
import { createBrowserSpeech } from "@/lib/speech/browser";
import settingsSeed from "../../../../seed/settings.json";
import { type DMeterDeps, openDirect } from "./d-round";
import { type ProbeEnv, UNLOCK_TEXT, UNLOCK_VOLUME } from "./probe-log";
import { S_TEXT, sStatusText } from "./probe-text";
import {
  chatPort,
  lessonPort,
  openHold,
  S_LEVEL,
  SRunner,
  type SRunnerDeps,
  type SView,
  sOptionsOf,
  sSavedOf,
} from "./s-round";
import { tryCall } from "./w-round";

const SAVE_KEY = "momo.mic-probe.s-round";
/** 새로 불러온 뒤 쪽의 환경을 읽고 자리를 잡을 때까지. */
const RESUME_AFTER_MS = 500;
/** 새 오디오 맥락이 도는지 보는 시간. */
const AUDIO_CHECK_MS = 300;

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
  };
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
  return { open, close };
}

/** 화면 꺼짐 막기(되는 브라우저만). 가려지면 브라우저가 스스로 풀므로 다시 보일 때 다시 건다. */
function wakeKeeper() {
  type Sentinel = { release(): Promise<void> };
  const lock = (
    navigator as {
      wakeLock?: { request(type: "screen"): Promise<Sentinel> };
    }
  ).wakeLock;
  let wanted = false;
  let held: Sentinel | null = null;
  const free = () => {
    void held?.release().catch(() => undefined);
    held = null;
  };
  return (on: boolean) => {
    wanted = on;
    free();
    if (!on) return;
    lock
      ?.request("screen")
      .then((sentinel) => {
        free();
        held = sentinel;
        if (!wanted) free();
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

/** 러너 한 판의 몫. '시작'마다 새로 만든다. */
export function runnerDeps(
  host: () => SRoundHost,
): SRunnerDeps & { close(): void } {
  const speech = speechSettingsFrom(setting);
  const discard = discardSettingsFrom(setting);
  const rate = speakRateOf(S_LEVEL, speech);
  const sound = soundKeeper();
  const meter = meterDeps();
  // 갈래 나의 쪽 상태. 넘기지 않으면 문서 하나에서 이어져, 앞 판이 무음이었을 때 둘째 판이 버림 층이 켜진 채 시작한다
  const page: MicPage = { silent: false };
  return {
    ...timers,
    wall: () => Date.now(),
    rate,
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
      return arm === "na"
        ? lessonPort({
            ...parts,
            discardWhen: discardSessionFrom(setting),
            page,
          })
        : chatPort(parts);
    },
    unlock: () => {
      sound.open();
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
    awake: wakeKeeper(),
    reload: (state) => {
      try {
        window.sessionStorage.setItem(
          SAVE_KEY,
          JSON.stringify({ at: Date.now(), state }),
        );
        window.location.reload();
      } catch {
        forgetSaved();
        return false;
      }
      return true;
    },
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
    send: (body, reply) => host().send(body, reply),
    close: sound.close,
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
  const hostRef = useRef(host);
  hostRef.current = host;
  const live = useRef<{ runner: SRunner; close(): void } | null>(null);
  /** 개발 모드는 효과를 두 번 돌리므로 꺼낸 상태를 들고 있는다. */
  const saved = useRef<ReturnType<typeof sSavedOf> | undefined>(undefined);
  const make = useRef((from: ConstructorParameters<typeof SRunner>[2]) => {
    const deps = runnerDeps(() => hostRef.current);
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
    const onVisibility = () => {
      if (document.hidden) live.current?.runner.hide();
      else live.current?.runner.show();
    };
    const onLeave = () => live.current?.runner.leave();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);
    return () => {
      if (id !== null) window.clearTimeout(id);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
      live.current?.runner.leave();
      tryCall(() => live.current?.close());
      live.current = null;
    };
  }, []);

  return {
    view,
    /** 다른 라운드를 막는가. */
    holds: view !== null && view.step !== "done",
    start: () => make.current(sOptionsOf(window.location.search)).start(),
    stop: () => live.current?.runner.stop(),
    press: () => live.current?.runner.press(),
  };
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
  const { view, holds } = round;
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
