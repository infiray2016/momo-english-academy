"use client";
// 마이크 행(부모 화면 1차 묶음 사 · 정본 03 '마이크' 행 · 7절 '마이크를 쓸 수 없음' 행, AC-5c · AC-24d). 이 브라우저에 저장된 상태를 보이고, '마이크 다시
// 확인'은 아이 화면의 '다시 해 볼래요'와 같은 확인(runMicRetry)이다. 되면 저장된 '쓸 수 없음'이 지워져 홈의 말하기 · 회화 카드가 열린다.
import { ChevronRight } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { FOCUS_RING, ICON_STROKE, StatusLine } from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import { Dotted } from "@/components/parent/dotted";
import { runMicRetry } from "@/components/session/mic-blocked";
import {
  type AlertView,
  DEVICE_TEXT,
  MIC_HELP,
  micDiscardLine,
  micStateLines,
  recheckCut,
  recheckFailedText,
} from "@/core/parent/text/alerts";
import type { DiscardMode } from "@/core/speech/discard-settings";
import type { SpeechSettings } from "@/core/speech/listen";
import {
  markMicUnavailable,
  micUsable,
  readDeviceVerdict,
  readMicState,
} from "@/lib/mic-state";
import { createBrowserSpeech } from "@/lib/speech/browser";
import type { SpeechPort } from "@/lib/speech/types";
import { cn } from "@/lib/utils";

const BUTTON = cn(
  "inline-flex min-h-11 w-fit items-center justify-center rounded-md border-2 border-ink bg-paper px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
  FOCUS_RING,
);

/** 이 브라우저의 마이크(화면에 들어온 뒤에만 읽을 수 있다). */
export type MicDevice = {
  name: string;
  lines: readonly string[];
  usable: boolean;
  /** iPad 부모 줄(AC-24d). */
  discardLine?: string | undefined;
};

/** 다시 확인의 결과. code 는 안 된 까닭이고, 모르면 null 이다. */
export type RecheckResult = { ok: true } | { ok: false; code: string | null };

/**
 * 다시 확인 한 번. 확인이 되고 이 브라우저를 쓸 수 있으면 ok 다. '마이크를 쓸 수 없음' 갈래로 안 되면 첫 실행처럼 이 브라우저에 그 까닭을 남겨
 * 홈의 말하기 · 회화 카드가 닫힌다. 누름 처리 안에서 부른다.
 */
export async function recheckMic({
  speech,
  clear,
  mark = markMicUnavailable,
  usable = micUsable,
}: {
  speech: SpeechPort;
  clear?: () => void;
  mark?: (code: string) => void;
  usable?: () => boolean;
}): Promise<RecheckResult> {
  let result: RecheckResult = { ok: false, code: null };
  await runMicRetry({
    kind: "needsMic",
    // runMicRetry 는 까닭을 돌려주지 않아 확인을 감싸 받는다
    speech: {
      ...speech,
      checkMicrophone: async () => {
        const check = await speech.checkMicrophone();
        if (!check.ok) {
          result = { ok: false, code: check.code };
          if (check.group === "mic-unavailable") mark(check.code);
        }
        return check;
      },
    },
    ...(clear ? { clear } : {}),
    onRecovered: () => {
      if (usable()) result = { ok: true };
    },
  });
  return result;
}

export function MicCheck({
  speechSettings,
  discardMode,
  timeZone,
  lastAlert,
}: {
  speechSettings: SpeechSettings;
  discardMode: DiscardMode;
  timeZone: string;
  lastAlert: AlertView | null;
}) {
  const [speech, setSpeech] = useState<SpeechPort | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<RecheckResult | null>(null);
  const [device, setDevice] = useState<MicDevice | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 확인이 끝날 때마다(result) 저장된 상태를 다시 읽는다
  useEffect(() => {
    const verdict = readDeviceVerdict();
    setDevice({
      name: verdict.name,
      lines: micStateLines({
        verdict: verdict.verdict,
        stored: readMicState() ?? null,
        timeZone,
      }),
      discardLine: micDiscardLine(discardMode, verdict),
      usable: micUsable(verdict),
    });
  }, [discardMode, timeZone, result]);
  // 음성 접점은 누르기 전에 만들어 둔다: iPad Safari 는 누름 처리 안에서 인식을 시작해야 한다
  useEffect(() => {
    const port = createBrowserSpeech({ settings: speechSettings });
    setSpeech(port);
    return () => port.dispose();
  }, [speechSettings]);

  return (
    <MicCheckView
      device={device}
      lastAlert={lastAlert}
      checking={checking}
      result={result}
      ready={speech !== null && device !== null}
      onCheck={() => {
        if (speech === null || checking) return;
        setChecking(true);
        setResult(null);
        void recheckMic({ speech })
          .catch((): RecheckResult => ({ ok: false, code: null }))
          .then((done) => {
            setResult(done);
            setChecking(false);
          });
      }}
    />
  );
}

export function MicCheckView({
  device,
  lastAlert,
  checking,
  result,
  ready,
  onCheck,
}: {
  device: MicDevice | null;
  lastAlert: AlertView | null;
  checking: boolean;
  result: RecheckResult | null;
  ready: boolean;
  onCheck: () => void;
}) {
  // 알림은 기기가 아니라 보는 아이의 것이다. 아이가 둘 이상이면 이름표에 밝힌다
  const several = useScreenChild()?.several === true;
  const status = () => {
    if (checking) return { tone: "info", text: DEVICE_TEXT.speakNow } as const;
    if (result === null) return { tone: "info", text: "" } as const;
    if (result.ok) return { tone: "ok", text: DEVICE_TEXT.recheckOk } as const;
    return {
      tone: recheckCut(result.code) ? "info" : "error",
      text: recheckFailedText(result.code),
    } as const;
  };
  // 막힌 기기와 확인이 안 된 때는 해결 방법을 펼쳐 둔다. 끊긴 확인은 다시 누르면 된다
  const failed = result?.ok === false && !recheckCut(result.code);
  const helpOpen = device?.usable === false || failed;
  const { tone, text } = status();
  return (
    <div data-mic-row={ready ? "ready" : ""} className="flex flex-col gap-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-ink-soft">{DEVICE_TEXT.thisDevice}</dt>
        <dd data-mic-state="">
          {[device?.name ?? "", ...(device?.lines ?? [])].map((line) => (
            <p key={line}>{line}</p>
          ))}
        </dd>
        {lastAlert === null ? null : (
          <>
            <dt className="text-ink-soft">
              {several ? DEVICE_TEXT.childLastAlert : DEVICE_TEXT.lastAlert}
            </dt>
            <dd data-mic-last-alert="">
              <p>
                <Dotted text={`${lastAlert.at} · ${lastAlert.title}`} />
              </p>
              {lastAlert.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </dd>
          </>
        )}
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-mic-recheck=""
          disabled={!ready || checking}
          onClick={onCheck}
          className={BUTTON}
        >
          {DEVICE_TEXT.recheck}
        </button>
        <StatusLine tone={tone}>{text}</StatusLine>
      </div>
      <details open={helpOpen}>
        <summary className={cn(BUTTON, "cursor-pointer")}>
          {DEVICE_TEXT.howTo}
        </summary>
        <div className="flex flex-col gap-4 pt-3">
          {MIC_HELP.map(({ name, paths }) => (
            <div key={name} className="flex flex-col gap-2">
              <h4 className="font-bold">{name}</h4>
              {paths.map((steps) => (
                <PathSteps key={steps.join()} steps={steps} />
              ))}
            </div>
          ))}
        </div>
      </details>
      {device?.discardLine ? (
        <p data-mic-discard="">{device.discardLine}</p>
      ) : null}
    </div>
  );
}

/** 설정까지 가는 길 한 줄. */
function PathSteps({ steps }: { steps: readonly string[] }) {
  return (
    <p className="flex flex-wrap items-center gap-1">
      {steps.map((step, at) => (
        <Fragment key={step}>
          {at === 0 ? null : (
            <ChevronRight
              aria-hidden
              className="size-5 shrink-0"
              strokeWidth={ICON_STROKE}
            />
          )}
          <span className="rounded-md border border-ink-off-edge px-2 py-1">
            {step}
          </span>
        </Fragment>
      ))}
    </p>
  );
}
