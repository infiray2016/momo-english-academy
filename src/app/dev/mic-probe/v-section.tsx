"use client";

// 마이크 점검 쪽 'V 라운드'의 화면 몫(브리프 2026-12-23-통화-음량/task-impl-vround). 요청자가 iPad 로 혼자 하므로 한 화면에 할 일 하나 ·
// 큰 글씨 · 큰 단추로 보인다. 러너(v-round.ts)가 보일 것을 정하고, 쪽을 새로 불러오는 안내 · 끝의 물음 · 판정은 쪽 본체가 이어 붙인다.
import { useState } from "react";
import {
  V_ANSWER_LABEL,
  V_ANSWERS,
  V_COMPARE_LABEL,
  V_COMPARES,
  type VAnswer,
  type VCompare,
} from "./probe-log";
import { MIC_TEXT, V_TEXT, vVerdictText } from "./probe-text";
import {
  V_OS_MAX_CHARS,
  V_SAIDS,
  V_SILENTS,
  type VRoundView,
  type VSaid,
  type VSilent,
  type VVerdict,
} from "./v-round";

/**
 * 화면에 보일 것: 러너의 것 + reload 쪽을 새로 열기(V6 앞) · resume 새로 연 쪽에서 이어 듣기 · silent · version 끝의 두 물음 · said 진짜에
 * 결과가 없는 차례가 있을 때만 그 사이에 한 번 묻는 'apple 을 말했나요' · done 판정.
 */
export type VScreen =
  | VRoundView
  | { kind: "reload" }
  | { kind: "resume" }
  | { kind: "silent" }
  | { kind: "said" }
  | { kind: "version" }
  | { kind: "done"; verdict: VVerdict | null };

const bigText = "py-6 text-center font-bold text-4xl leading-snug";
const noteText = "text-center text-2xl leading-relaxed";
const choice =
  "min-h-28 w-full rounded-2xl border-2 border-neutral-700 bg-neutral-900 px-5 py-4 text-center font-bold text-4xl text-white disabled:opacity-40";
const quiet =
  "min-h-20 w-full rounded-2xl border-2 border-neutral-700 bg-white px-5 py-4 text-center font-bold text-2xl";

export function VSection({
  screen,
  startDisabled,
  synthUsed,
  onStart,
  onReady,
  onAnswer,
  onCompare,
  onRedo,
  onReload,
  onResume,
  onSilent,
  onSaid,
  onVersion,
  onStop,
}: {
  screen: VScreen | null;
  startDisabled: boolean;
  synthUsed: number;
  onStart: () => void;
  onReady: () => void;
  onAnswer: (answer: VAnswer) => void;
  onCompare: (compare: VCompare) => void;
  onRedo: (again: boolean) => void;
  onReload: () => void;
  onResume: () => void;
  onSilent: (silent: VSilent) => void;
  onSaid: (said: VSaid) => void;
  onVersion: (version: string) => void;
  onStop: () => void;
}) {
  const [version, setVersion] = useState("");
  const running = screen !== null && screen.kind !== "done";
  return (
    <section
      className="space-y-4 rounded-2xl border border-neutral-300 bg-white p-5"
      data-testid="mic-round-v"
      data-kind={screen?.kind}
    >
      {screen?.kind === "done" && (
        <div role="status" className="space-y-3">
          <p className={bigText}>{V_TEXT.done}</p>
          <p
            data-testid="mic-round-v-verdict"
            className="text-center font-bold text-3xl leading-snug"
          >
            {screen.verdict === null
              ? V_TEXT.noVerdict
              : vVerdictText(screen.verdict)}
          </p>
        </div>
      )}

      {!running &&
        (synthUsed > 0 ? (
          <>
            <p role="alert" className={noteText}>
              {V_TEXT.usedBefore}
            </p>
            <button
              type="button"
              className={choice}
              onClick={() => window.location.reload()}
            >
              {V_TEXT.refresh}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              data-testid="mic-round-v-start"
              className={choice}
              disabled={startDisabled}
              onClick={onStart}
            >
              {V_TEXT.start}
            </button>
            <p className="text-xl leading-relaxed">{V_TEXT.guide}</p>
          </>
        ))}

      {(screen?.kind === "wait" ||
        screen?.kind === "listen" ||
        screen?.kind === "say") && (
        <p
          role="status"
          className={
            screen.kind === "say"
              ? "py-10 text-center font-bold text-7xl leading-tight"
              : "py-10 text-center font-bold text-5xl"
          }
        >
          {screen.kind === "say"
            ? MIC_TEXT.roundSay
            : screen.kind === "listen"
              ? V_TEXT.listen
              : MIC_TEXT.roundWait}
        </p>
      )}

      {(screen?.kind === "ready-low" || screen?.kind === "ready-high") && (
        <>
          <p role="status" className={bigText}>
            {screen.kind === "ready-low" ? V_TEXT.low : V_TEXT.high}
          </p>
          <p className={noteText}>
            {screen.kind === "ready-low" ? V_TEXT.lowNote : V_TEXT.highNote}
          </p>
          <button type="button" className={choice} onClick={onReady}>
            {screen.kind === "ready-low" ? V_TEXT.lowDone : V_TEXT.highDone}
          </button>
        </>
      )}

      {screen?.kind === "ask" && (
        <fieldset className="space-y-4">
          <legend className={bigText}>{V_TEXT.ask}</legend>
          {V_ANSWERS.map((answer) => (
            <button
              key={answer}
              type="button"
              data-testid={`mic-round-v-${answer}`}
              className={choice}
              onClick={() => onAnswer(answer)}
            >
              {V_ANSWER_LABEL[answer]}
            </button>
          ))}
        </fieldset>
      )}

      {screen?.kind === "compare" && (
        <fieldset className="space-y-4">
          <legend className={bigText}>{V_TEXT.compare}</legend>
          {V_COMPARES.map((compare) => (
            <button
              key={compare}
              type="button"
              data-testid={`mic-round-v-${compare}`}
              className={choice}
              onClick={() => onCompare(compare)}
            >
              {V_COMPARE_LABEL[compare]}
            </button>
          ))}
        </fieldset>
      )}

      {screen?.kind === "redo" && (
        <>
          <p role="status" className={bigText}>
            {V_TEXT.redo}
          </p>
          <p className={noteText}>{V_TEXT.redoNote}</p>
          <button type="button" className={choice} onClick={() => onRedo(true)}>
            {V_TEXT.redoAgain}
          </button>
          <button type="button" className={quiet} onClick={() => onRedo(false)}>
            {V_TEXT.redoSkip}
          </button>
        </>
      )}

      {screen?.kind === "reload" && (
        <>
          <p role="status" className={bigText}>
            {V_TEXT.reload}
          </p>
          <p className={noteText}>{V_TEXT.reloadNote}</p>
          <button type="button" className={choice} onClick={onReload}>
            {V_TEXT.reloadGo}
          </button>
        </>
      )}

      {screen?.kind === "resume" && (
        <>
          <p role="status" className={bigText}>
            {V_TEXT.resume}
          </p>
          <button
            type="button"
            data-testid="mic-round-v-resume"
            className={choice}
            disabled={startDisabled}
            onClick={onResume}
          >
            {V_TEXT.resumeGo}
          </button>
        </>
      )}

      {(screen?.kind === "failed" || screen?.kind === "denied") && (
        <>
          <p role="alert" className={bigText}>
            {screen.kind === "denied" ? V_TEXT.denied : V_TEXT.failed}
          </p>
          {screen.kind === "denied" && (
            <p className={noteText}>{V_TEXT.deniedNote}</p>
          )}
          <button
            type="button"
            className={choice}
            onClick={() => window.location.reload()}
          >
            {V_TEXT.refresh}
          </button>
        </>
      )}

      {screen?.kind === "silent" && (
        <fieldset className="space-y-4">
          <legend className={bigText}>{V_TEXT.silent}</legend>
          {V_SILENTS.map((silent) => (
            <button
              key={silent}
              type="button"
              className={choice}
              onClick={() => onSilent(silent)}
            >
              {V_TEXT.silentAnswer[silent]}
            </button>
          ))}
        </fieldset>
      )}

      {screen?.kind === "said" && (
        <fieldset className="space-y-4">
          <legend className={bigText}>{V_TEXT.said}</legend>
          {V_SAIDS.map((said) => (
            <button
              key={said}
              type="button"
              data-testid={`mic-round-v-said-${said}`}
              className={choice}
              onClick={() => onSaid(said)}
            >
              {V_TEXT.saidAnswer[said]}
            </button>
          ))}
        </fieldset>
      )}

      {screen?.kind === "version" && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            onVersion(version);
          }}
        >
          <label className={`${bigText} block`} htmlFor="mic-round-v-version">
            {V_TEXT.version}
          </label>
          <p className={noteText}>{V_TEXT.versionNote}</p>
          <input
            id="mic-round-v-version"
            type="text"
            autoComplete="off"
            maxLength={V_OS_MAX_CHARS}
            value={version}
            onChange={(event) => setVersion(event.target.value)}
            className="min-h-20 w-full rounded-2xl border-2 border-neutral-700 bg-white px-5 text-center text-4xl"
          />
          <button type="submit" className={choice}>
            {V_TEXT.versionNext}
          </button>
        </form>
      )}

      {running && (
        <button type="button" className={quiet} onClick={onStop}>
          {MIC_TEXT.stop}
        </button>
      )}
    </section>
  );
}
