"use client";

// 마이크 점검 쪽 '긴 듣기'(L 라운드)의 화면 몫(브리프 2026-12-31-마이크/brief-listen-long). 듣는 쪽(iPad)과 말해 주는 화면(둘째 기기)이 한 구역에 있다.
// 러너는 l-round.ts · l-sound.ts 에 있고, 여기서는 수업의 음성 접점 · 소리 출력 · 화면 꺼짐 막기 · 기기 저장소를 잇는다.
// 음성 설정은 정본 시드(seed/settings.json)에서 읽는다(S 라운드와 같음). 이 쪽은 운영 빌드에서 빠진다(page.preview.tsx).
import { useEffect, useRef, useState } from "react";
import { speechSettingsFrom } from "@/core/speech/listen";
import { speakRateOf } from "@/core/speech/pace";
import { ttsRateOf } from "@/core/tts/rate";
import { ttsSettingsFrom } from "@/core/tts/settings";
import { createBrowserSpeech } from "@/lib/speech/browser";
import { requestTtsAudio } from "@/lib/tts/request";
import { createTtsAudioOutput } from "@/lib/tts/web-audio";
import settingsSeed from "../../../../seed/settings.json";
import { L_WAYS } from "./l-count";
import {
  L_LEVEL,
  L_SLOT_MS,
  LRunner,
  type LRunnerDeps,
  type LTimers,
  type LView,
  lResend,
  lSettingsFrom,
  lTimesOf,
} from "./l-round";
import { type LSayView, LSpeaker } from "./l-sound";
import type { ProbeEnv } from "./probe-log";
import {
  L_COLUMNS,
  L_TEXT,
  L_WAY_TEXT,
  lAgainText,
  lCellsOf,
  lGuideOf,
  lSayStatusText,
  lStatusText,
} from "./probe-text";
import { wakeKeeper } from "./s-section";
import { tryCall } from "./w-round";

/** 마지막 판이 보낸 줄(localStorage). 배포 로그가 사라진 뒤에도 다시 보낼 수 있다. */
const KEPT_KEY = "momo.mic-probe.l-kept";
/** 문장 하나의 소리를 기다리는 상한. 수업과 달리 급하지 않아 넉넉히 둔다. */
const LOAD_WAIT_MS = 15_000;
const MINUTE_MS = 60_000;

const values = new Map<string, unknown>(
  settingsSeed.settings.map((row) => [row.key, row.value]),
);
const setting = (key: string) => values.get(key);

const timers: LTimers = {
  now: () => performance.now(),
  later: (fn, ms) => window.setTimeout(fn, ms),
  cancelLater: (id) => window.clearTimeout(id),
};
const wall = () => Date.now();

function readKept(): string[] {
  try {
    const kept: unknown = JSON.parse(
      window.localStorage.getItem(KEPT_KEY) ?? "[]",
    );
    return Array.isArray(kept)
      ? kept.filter((line): line is string => typeof line === "string")
      : [];
  } catch {
    return [];
  }
}

export type LRoundHost = Pick<LRunnerDeps, "createRecognition" | "send"> & {
  env(): ProbeEnv | null;
  /** 말해 주는 목소리의 선생님(명단의 열쇠). 명단을 못 읽었으면 null. */
  teacher: string | null;
};

/** 긴 듣기의 상태. 다른 라운드가 도는 동안 화면에서 빠져도 이어지게 쪽 본체가 든다. */
export function useLRound(host: LRoundHost) {
  const [view, setView] = useState<LView | null>(null);
  const [sayView, setSayView] = useState<LSayView | null>(null);
  /** 말해 주는 화면을 열었는가. */
  const [saying, setSaying] = useState(false);
  const [times, setTimes] = useState(() => lTimesOf(""));
  /** 기기에 남은 줄 수 · 다시 보낸 결과(보내는 중이면 'sending'). */
  const [kept, setKept] = useState(0);
  const [again, setAgain] = useState<"sending" | string | null>(null);
  const hostRef = useRef(host);
  hostRef.current = host;
  const runner = useRef<LRunner | null>(null);
  const speaker = useRef<LSpeaker | null>(null);
  const stopAgain = useRef<() => void>(() => undefined);

  useEffect(() => {
    setTimes(lTimesOf(window.location.search));
    setKept(readKept().length);
    const over = new AbortController();
    const { signal } = over;
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          runner.current?.hide();
          return;
        }
        runner.current?.shown();
        speaker.current?.shown();
      },
      { signal },
    );
    window.addEventListener("pagehide", () => runner.current?.hide(), {
      signal,
    });
    return () => {
      over.abort();
      stopAgain.current();
      runner.current?.leave();
      runner.current = null;
      speaker.current?.leave();
      speaker.current = null;
    };
  }, []);

  const env = () => {
    const now = hostRef.current.env();
    return now === null
      ? null
      : {
          device: now.device,
          userAgent: now.userAgent,
          micPermission: now.micPermission,
        };
  };
  const send: LRunnerDeps["send"] = (body, reply) =>
    hostRef.current.send(body, reply);

  function listen() {
    stopAgain.current();
    setAgain(null);
    const wake = wakeKeeper();
    const next = new LRunner(
      {
        ...timers,
        wall,
        times,
        speech: lSettingsFrom(setting),
        createRecognition: () => hostRef.current.createRecognition(),
        open: (settings, onTrace) => createBrowserSpeech({ settings, onTrace }),
        visible: () => !document.hidden,
        awake: (on) => wake("run", on),
        env,
        send,
        keep: (lines) => {
          setKept(lines.length);
          tryCall(() =>
            window.localStorage.setItem(KEPT_KEY, JSON.stringify(lines)),
          );
        },
      },
      setView,
    );
    runner.current = next;
    next.start();
  }

  function say() {
    const speech = speechSettingsFrom(setting);
    const tts = ttsSettingsFrom(setting);
    const wake = wakeKeeper();
    speaker.current?.leave();
    const next = new LSpeaker(
      {
        ...timers,
        wall,
        load: async (text) => {
          const { teacher } = hostRef.current;
          if (teacher === null) return null;
          const answer = await requestTtsAudio(
            {
              text,
              use: "teacher_en",
              lang: speech.lang,
              teacher,
              rate: ttsRateOf(speakRateOf(L_LEVEL, speech), tts.rateFactor),
              kind: "fixed",
            },
            { signal: AbortSignal.timeout(LOAD_WAIT_MS) },
          );
          return answer.ok ? answer.bytes : null;
        },
        output: createTtsAudioOutput(),
        startTimeoutMs: tts.startTimeoutMs,
        endExtraMs: speech.speakEndExtraMs,
        awake: (on) => wake("run", on),
        env,
        send,
      },
      setSayView,
    );
    speaker.current = next;
    next.start();
  }

  const listening =
    view !== null && view.step !== "done" && view.step !== "denied";
  const speaking =
    sayView !== null && sayView.step !== "done" && sayView.step !== "failed";
  return {
    view,
    sayView,
    saying,
    listening,
    speaking,
    kept,
    again,
    minutes: Math.round((times * L_WAYS.length * L_SLOT_MS) / MINUTE_MS),
    /** 다른 라운드를 막고 이 구역만 보이는가. */
    holds: listening || saying,
    listen,
    stop: () => runner.current?.stop(),
    openSay: () => setSaying(true),
    say,
    wake: () => speaker.current?.wake(),
    /** 도는 중이면 멈추고, 멈춰 있으면 점검 쪽으로 돌아간다. */
    closeSay: () => {
      if (speaking) speaker.current?.stop();
      else {
        setSaying(false);
        setSayView(null);
      }
    },
    sendAgain: () => {
      const lines = readKept();
      setAgain("sending");
      stopAgain.current = lResend(lines, { ...timers, send }, (sent) =>
        setAgain(lAgainText(sent, lines.length)),
      );
    },
  };
}

const primary =
  "min-h-28 w-full rounded-2xl border-2 border-neutral-700 bg-neutral-900 px-5 py-4 text-center font-bold text-4xl text-white disabled:opacity-40";
const quiet =
  "min-h-20 w-full rounded-2xl border-2 border-neutral-700 bg-white px-5 py-4 text-center font-bold text-2xl disabled:opacity-40";
const box = "space-y-4 rounded-2xl border-4 border-neutral-900 bg-white p-5";
const line = "font-bold text-2xl leading-relaxed";

type Round = ReturnType<typeof useLRound>;

/** 둘째 기기의 말해 주는 화면. */
function LSay({ round }: { round: Round }) {
  const { sayView, speaking } = round;
  return (
    <section
      className={box}
      data-testid="mic-round-l-say"
      data-step={sayView?.step}
    >
      <h2 className="font-bold text-2xl">{L_TEXT.sayTitle}</h2>
      <p className="text-xl leading-relaxed">{L_TEXT.sayGuide}</p>
      {sayView !== null && (
        <p role="status" data-testid="mic-round-l-say-status" className={line}>
          {lSayStatusText(sayView)}
        </p>
      )}
      {speaking && sayView?.trouble && (
        <>
          <p className="text-xl leading-relaxed">{L_TEXT.trouble}</p>
          <button type="button" className={primary} onClick={round.wake}>
            {L_TEXT.wake}
          </button>
        </>
      )}
      {!speaking && (
        <button
          type="button"
          data-testid="mic-round-l-say-start"
          className={primary}
          onClick={round.say}
        >
          {L_TEXT.say}
        </button>
      )}
      <button
        type="button"
        data-testid="mic-round-l-say-close"
        className={quiet}
        onClick={round.closeSay}
      >
        {speaking ? L_TEXT.stop : L_TEXT.back}
      </button>
    </section>
  );
}

/** 방식마다 한 칸, 재는 것마다 한 줄(iPad 의 폭에 세 방식이 나란히 들게). */
function LTable({ view }: { view: LView }) {
  const [names, ...rows] = L_COLUMNS.map((name, i) => ({
    name,
    cells: view.summary.map((summary) => ({
      way: summary.way,
      text: lCellsOf(summary)[i] ?? "",
    })),
  }));
  return (
    <>
      <table data-testid="mic-round-l-table" className="w-full text-lg">
        <thead>
          <tr className="border-neutral-700 border-b-2 text-left align-bottom">
            <th scope="col" className="px-3 py-2">
              {names?.name}
            </th>
            {names?.cells.map(({ way, text }) => (
              <th key={way} scope="col" className="px-3 py-2">
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, cells }) => (
            <tr key={name} className="border-neutral-300 border-b">
              <th scope="row" className="px-3 py-2 text-left">
                {name}
              </th>
              {cells.map(({ way, text }) => (
                <td key={way} className="px-3 py-2">
                  {text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-lg leading-relaxed">{L_TEXT.tableNote}</p>
      <p className="text-lg leading-relaxed">{L_TEXT.appNote}</p>
    </>
  );
}

export function LSection({
  round,
  ready,
  canListen,
}: {
  round: Round;
  /** 다른 점검이 돌지 않아 시작해도 되는가 · 이 브라우저에 음성 인식이 있는가. */
  ready: boolean;
  canListen: boolean;
}) {
  const { view, listening, again } = round;
  if (round.saying) return <LSay round={round} />;
  return (
    <section
      className={box}
      data-testid="mic-round-l"
      data-step={view?.step}
      data-played={view?.played}
    >
      <h2 className="font-bold text-2xl">{L_TEXT.title}</h2>
      {!listening && (
        <ol className="list-decimal space-y-2 pl-8 text-xl leading-relaxed">
          {lGuideOf(round.minutes).map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ol>
      )}
      {view !== null && (
        <p role="status" data-testid="mic-round-l-status" className={line}>
          {lStatusText(view)}
          {view.way !== null && ` ${L_WAY_TEXT[view.way]}`}
        </p>
      )}
      {view !== null && view.played > 0 && <LTable view={view} />}
      {listening ? (
        view?.step !== "sending" && (
          <button
            type="button"
            data-testid="mic-round-l-stop"
            className={quiet}
            onClick={round.stop}
          >
            {L_TEXT.stop}
          </button>
        )
      ) : (
        <>
          <button
            type="button"
            data-testid="mic-round-l-start"
            className={primary}
            disabled={!ready || !canListen}
            onClick={round.listen}
          >
            {L_TEXT.listen}
          </button>
          <button
            type="button"
            data-testid="mic-round-l-open-say"
            className={quiet}
            disabled={!ready}
            onClick={round.openSay}
          >
            {L_TEXT.open}
          </button>
          {round.kept > 0 && (
            <button
              type="button"
              data-testid="mic-round-l-again"
              className={quiet}
              disabled={again === "sending"}
              onClick={round.sendAgain}
            >
              {L_TEXT.again}
            </button>
          )}
          {again !== null && (
            <p role="status" className="text-xl leading-relaxed">
              {again === "sending" ? L_TEXT.sending : again}
            </p>
          )}
        </>
      )}
    </section>
  );
}
