"use client";

// 마이크 점검 쪽 'D 라운드'(직접 입력)의 화면 몫(브리프 2026-12-23-밤-수업-마이크/task-impl-probe-d). 요청자가 iPad 로 혼자 하므로 '지금 할 일'
// 하나만 크게 보인다. 러너 · 판정 · 다음에 할 일은 d-round.ts 에 있고, 여기서는 브라우저의 마이크와 소리 처리기를 잇고 줄을 모은다.
// 줄은 이 쪽이 열려 있는 동안만 둔다(새로 고치면 처음부터 — 무음 상태도 함께 달라지기 때문이다). 기록은 줄마다 서버 로그로 간다.
import { useEffect, useRef, useState } from "react";
import {
  type DEcho,
  type DEntry,
  type DMeterDeps,
  type DNext,
  DRunner,
  type DRunnerDeps,
  type DView,
  type DWay,
  dBusyOf,
  dEntryLogOf,
  dHoldsOf,
  dNaturalOf,
  dNextOf,
  dRoundLogOf,
  dRoundsOf,
  dSilentNow,
  dStuckOf,
  openDirect,
} from "./d-round";
import type { ProbeEnv } from "./probe-log";
import {
  D_STUCK_STEPS,
  D_TEXT,
  dEntryText,
  dNaturalText,
  dNextText,
  dRoundLabel,
  dVerdictText,
} from "./probe-text";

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

/** 쪽 본체가 주는 것: 인식 · 읽기(다른 라운드와 같은 것) · 환경 · 서버 로그 보내기. */
export type DRoundHost = Pick<DRunnerDeps, "createRecognition" | "speech"> & {
  env(): ProbeEnv | null;
  send(body: string): void;
};

/** D 라운드의 상태. 다른 라운드가 도는 동안 화면에서 빠져도 줄이 남게 쪽 본체가 든다. */
export function useDRound(host: DRoundHost) {
  const [view, setView] = useState<DView | null>(null);
  const [entries, setEntries] = useState<DEntry[]>([]);
  const kept = useRef<DEntry[]>([]);
  const hostRef = useRef(host);
  hostRef.current = host;
  const runner = useRef<DRunner | null>(null);
  useEffect(() => {
    const current = new DRunner(
      {
        ...timers,
        createRecognition: () => hostRef.current.createRecognition(),
        speech: () => hostRef.current.speech(),
        direct: (echo, on) => openDirect(echo, meterDeps(), on),
      },
      {
        view: setView,
        entry: (entry) => {
          const before = kept.current;
          const next = [...before, entry];
          kept.current = next;
          setEntries(next);
          const env = hostRef.current.env();
          if (env === null) return;
          hostRef.current.send(dEntryLogOf(entry, next.length, env));
          if (dRoundsOf(next).length > dRoundsOf(before).length) {
            hostRef.current.send(dRoundLogOf(next, env));
          }
        },
      },
    );
    runner.current = current;
    const onVisibility = () => {
      if (document.hidden) current.hide();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      current.dispose();
      runner.current = null;
    };
  }, []);
  return { view, entries, holds: dHoldsOf(view), runner };
}

const bigText = "py-6 text-center font-bold text-4xl leading-snug";
const choice =
  "min-h-28 w-full rounded-2xl border-2 border-neutral-700 bg-neutral-900 px-5 py-4 text-center font-bold text-4xl text-white disabled:opacity-40";
const quiet =
  "min-h-20 w-full rounded-2xl border-2 border-neutral-700 bg-white px-5 py-4 text-center font-bold text-2xl disabled:opacity-40";

type Action = { direct: DEcho } | { listen: DWay };
const labelOf = (action: Action) =>
  "direct" in action
    ? action.direct === "on"
      ? D_TEXT.directOn
      : D_TEXT.directOff
    : D_TEXT[action.listen];
/** 지금 할 일의 단추. 새 탭에서 할 일 · 끝은 단추가 없다. */
function actionOf(next: DNext): Action | null {
  switch (next.step) {
    case "base":
    case "compare":
      return { direct: next.echo };
    case "make":
    case "no-silence":
      return { listen: "cut" };
    case "once":
      return { listen: "once" };
    case "natural":
      return { listen: "natural" };
    default:
      return null;
  }
}
const ACTIONS: readonly Action[] = [
  { direct: "on" },
  { direct: "off" },
  { listen: "cut" },
  { listen: "once" },
  { listen: "natural" },
];

export function DSection({
  round,
  ready,
  canListen,
}: {
  round: ReturnType<typeof useDRound>;
  /** 다른 점검이 돌지 않아 시작해도 되는가 · 이 브라우저에 음성 인식이 있는가. */
  ready: boolean;
  canListen: boolean;
}) {
  const { view, entries, runner } = round;
  const busy = dBusyOf(view);
  const stuck = view?.kind === "stuck";
  const next = dNextOf(entries);
  const action = actionOf(next);
  // 무음 상태에서 바로 이어 할 일이 있을 때만 '이어서 해요'를 보인다(탭을 닫으라는 안내와 어긋나지 않게)
  const goesOn =
    next.step === "compare" || next.step === "once" || next.step === "natural";
  const natural = dNaturalText(dNaturalOf(entries));
  const run = (chosen: Action) => {
    if ("direct" in chosen) runner.current?.direct(chosen.direct);
    else runner.current?.listen(chosen.listen);
  };
  const offOf = (chosen: Action) =>
    !ready || ("listen" in chosen && !canListen);
  return (
    <section
      className="space-y-4 rounded-2xl border border-neutral-300 bg-white p-5"
      data-testid="mic-round-d"
      data-kind={view?.kind}
    >
      <h2 className="font-bold text-2xl">{D_TEXT.title}</h2>

      {busy && view !== null && (
        <>
          <p
            role="status"
            className={
              view.kind === "say"
                ? "py-10 text-center font-bold text-7xl leading-tight"
                : bigText
            }
          >
            {view.kind === "say"
              ? D_TEXT.say
              : view.kind === "said"
                ? D_TEXT.said
                : view.kind === "read"
                  ? D_TEXT.read
                  : view.kind === "ending"
                    ? D_TEXT.ending
                    : D_TEXT.wait}
          </p>
          {view.kind === "tap" && (
            <button
              type="button"
              data-testid="mic-round-d-speak"
              className={choice}
              onClick={() => runner.current?.speak()}
            >
              {D_TEXT.tap}
            </button>
          )}
          {view.kind === "say" && view.canStop !== null && (
            <button
              type="button"
              data-testid="mic-round-d-finish"
              className={choice}
              disabled={!view.canStop}
              onClick={() => runner.current?.finish()}
            >
              {D_TEXT.finish}
            </button>
          )}
          {view.kind === "said" && (
            <>
              <button
                type="button"
                className={choice}
                onClick={() => runner.current?.said("yes")}
              >
                {D_TEXT.saidYes}
              </button>
              <button
                type="button"
                className={choice}
                onClick={() => runner.current?.said("no")}
              >
                {D_TEXT.saidNo}
              </button>
            </>
          )}
          {view.kind !== "ending" && (
            <button
              type="button"
              className={quiet}
              onClick={() => runner.current?.stop()}
            >
              {D_TEXT.stop}
            </button>
          )}
        </>
      )}

      {!busy && (
        <>
          {entries.length === 0 && (
            <p className="text-xl leading-relaxed">{D_TEXT.guide}</p>
          )}
          {view?.kind === "denied" && (
            <p role="alert" className="font-bold text-2xl leading-relaxed">
              {D_TEXT.denied}
            </p>
          )}
          {!stuck && goesOn && dSilentNow(entries) && (
            <p
              role="status"
              data-testid="mic-round-d-silent"
              className="rounded-2xl border-4 border-neutral-900 p-4 text-center font-bold text-3xl"
            >
              {D_TEXT.silentNow}
            </p>
          )}
          {dRoundsOf(entries).map((r, i) => (
            <p
              // biome-ignore lint/suspicious/noArrayIndexKey: 판은 뒤에 붙기만 한다
              key={i}
              data-testid="mic-round-d-verdict"
              className="font-bold text-2xl leading-snug"
            >
              {dRoundLabel(i + 1, r.first)} {dVerdictText(r.verdict, r.notes)}
            </p>
          ))}
          {natural !== null && (
            <p
              data-testid="mic-round-d-natural"
              className="font-bold text-2xl leading-snug"
            >
              {natural}
            </p>
          )}

          <h3 className="font-bold text-xl">{D_TEXT.nowHeading}</h3>
        </>
      )}

      {stuck && (
        <div
          role="alert"
          data-testid="mic-round-d-stuck"
          className="space-y-3 text-2xl leading-relaxed"
        >
          <p className="font-bold">{D_TEXT.stuck}</p>
          <ol className="list-decimal space-y-2 pl-8">
            {D_STUCK_STEPS[dStuckOf(entries)].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        </div>
      )}

      {!busy && !stuck && (
        <>
          <p
            data-testid="mic-round-d-next"
            className="text-2xl leading-relaxed"
          >
            {dNextText(next)}
          </p>
          {action !== null && (
            <button
              type="button"
              data-testid="mic-round-d-go"
              className={choice}
              disabled={offOf(action)}
              onClick={() => run(action)}
            >
              {labelOf(action)}
            </button>
          )}

          <fieldset className="space-y-3">
            <legend className="font-bold text-xl">{D_TEXT.freeHeading}</legend>
            <p className="text-lg">{D_TEXT.freeNote}</p>
            {ACTIONS.map((one) => (
              <button
                key={labelOf(one)}
                type="button"
                className={quiet}
                disabled={offOf(one)}
                onClick={() => run(one)}
              >
                {labelOf(one)}
              </button>
            ))}
          </fieldset>
        </>
      )}

      {entries.length > 0 && (
        <>
          <h3 className="font-bold text-xl">{D_TEXT.linesHeading}</h3>
          <ol reversed className="list-decimal space-y-2 pl-8 text-lg">
            {entries
              .map((entry, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 줄은 뒤에 붙기만 한다
                <li key={i} data-testid="mic-round-d-line">
                  {dEntryText(entry)}
                </li>
              ))
              .reverse()}
          </ol>
        </>
      )}
    </section>
  );
}
