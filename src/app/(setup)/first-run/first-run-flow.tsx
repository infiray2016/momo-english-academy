"use client";

// 첫 실행 여덟 화면(4절 첫 실행 행 · AC-1a · AC-1c, plan-p10a 파일별 값 8 · 정본 밖 문구 표 C72).
// PIN → 이름 → 아바타 → 알파벳 → 주제 묶음 → 시작 단계 → 음성 인식 안내 → 넘겨주기, 한 화면에 하나씩.
// 상태는 화면 메모리에만 둔다(새로 고치면 처음부터, PIN 을 기기에 저장하지 않음 — 정할 것 커). 마지막 한 번 저장한다.
// '다음'은 그 화면의 값이 맞을 때만 눌린다. 첫 실행은 부모 화면이지만 같은 보드 꼴로 그린다.
// UI · UX 묶음 5-가(spec 설계 5.4 첫 실행 행 · UX 검토 3판 D-14 · D-10): 종이(FamilyBoard)는 높이를 내용에 맞추고 남는 아래는 책상이다.
// '이전' · '다음' 단추 줄은 종이 안 아래에 둔다(큰 단추가 책상 위에 홀로 뜨지 않게). 단추 차례 · 문구는 그대로다.
// iPad 버리는 듣기(13절 C213, spec 설계 3 · FR-4 · 정본 03 16줄): 음성 인식 안내에 부모 줄 하나를 iOS WebKit 기기이고 speech.discard_mode 가 그
// 기기에서 켜질 때만 더한다(discardNoticeShown). 문구는 spec 설계 3 초안 그대로다.
// AI 음성 묶음 바-1(spec 설계 6 · 13절 C237): 이름 화면의 닉네임 칸은 늘 보이는 선택 칸이고, 칸 이름 · 칸 아래 줄은 C237 확정 글 그대로다.
// 영어 이름 · 닉네임은 수업 낱말이어도 받고, 꼴 · 금지어에 걸린 칸만 '다음'을 막고 그 칸 아래 상태 줄에 거부 문구를 보인다(firstRunNameStateOf —
// 저장도 같은 거부 검사를 다시 한다).
// 같은 묶음의 안내 문구 단계(spec 설계 6 문구 표 · 13절 C228): 음성 인식 안내에 선생님 목소리 문구를 tts.mode 가 off 가 아닐 때만 더한다
// (firstRunVoiceNoticeOf). off 이면 화면이 이 단계 전과 같다.
// 여러 자녀(그 spec 설계 5 · 13절 C356): 이름 ~ 시작 단계의 다섯 화면은 아이 더하기와 함께 쓰는 조각(components/family)이다.
import { ChevronRight, Mic, Settings, ToggleRight } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import {
  AREA_LABEL,
  BigButton,
  ChildScreen,
  ICON_STROKE,
  PaperBand,
  SmallButton,
  StatusLine,
} from "@/components/board/board";
import { AlphabetStep } from "@/components/family/alphabet-step";
import { AvatarStep } from "@/components/family/avatar-step";
import { LevelStep } from "@/components/family/level-step";
import { FIELD_CLASS, NameStep } from "@/components/family/name-step";
import { StepTitle } from "@/components/family/step-title";
import { CHILD_STEP_TEXT } from "@/components/family/text";
import { TopicStep } from "@/components/family/topic-step";
import {
  ALPHABET_AREAS,
  useChildForm,
} from "@/components/family/use-child-form";
import { FamilyBoard } from "@/components/session/family-board";
import {
  type FirstRunInput,
  isPin,
  type MicResult,
  PIN_LENGTH,
} from "@/core/profile/start";
import { AREAS, type Area } from "@/core/seed/structure";
import type { DeviceVerdict } from "@/core/speech/device";
import {
  type DiscardMode,
  discardNoticeShown,
} from "@/core/speech/discard-settings";
import { TEACHER_TEXT } from "@/core/teacher/name";
import type { TtsMode } from "@/core/tts/settings";
import {
  isIpad,
  markMicUnavailable,
  markMicWorking,
  readDeviceVerdict,
} from "@/lib/mic-state";
import {
  createBrowserSpeech,
  MIC_CHECK_INTERRUPTED_PREFIX,
} from "@/lib/speech/browser";
import type { SpeechPort } from "@/lib/speech/types";
import { completeFirstRun } from "@/server/actions/first-run";
import type { FirstRunView } from "@/server/profile";

const APP_NAME = "모모 잉글리시 아카데미";
const HOME_PATH = "/";

/** 화면 문구(4절 · 3.1 · 7절 · C72 정본 밖 문구 표 그대로). '(제안)' 은 표에 없어 보고에 올린 문구다. */
/** 첫 실행 글(4절 첫 실행 행 · 정본 밖 문구 C72 · C166 — U1-1 · U1-3). */
export const FIRST_RUN_TEXT = {
  ...CHILD_STEP_TEXT,
  pinTitle: `부모님 PIN ${PIN_LENGTH}자리를 정해 주세요`,
  pinLabel: "PIN",
  pinAgain: "한 번 더 넣어 주세요",
  pinMismatch: "PIN 이 서로 달라요. 다시 정해 주세요",
  micTitle: "말하기 · 회화는 마이크가 있어야 해요",
  micBody:
    "말소리는 브라우저가 글자로 바꿔요. Chrome 은 소리를 Google 서버로 보내고, 다른 브라우저도 어디에서 바꾸는지 앱이 정할 수 없어요. 앱은 소리를 저장하지 않아요",
  micIpad: "설정에서 Siri 또는 받아쓰기를 켜야 말소리를 알아들어요",
  /**
   * 버리는 듣기를 켠 iOS 기기의 부모 줄(iPad 버리는 듣기 spec 설계 3 초안 · C213). 기기 이름은 기기 판정대로 넣고 끝 마침표는 이 화면의 다른 줄처럼
   * 두지 않는다(화면 · 문구 판정 I-4 · M-2).
   */
  micDiscard: (device: string) =>
    `${device}에서는 선생님이 말하는 동안에도 마이크가 켜져 있어서 화면 위에 주황색 표시가 보여요. 그동안 들린 소리도 ${device}의 음성 인식이 처리하지만, 앱은 소리를 녹음하지 않고 그 말을 글로도 남기지 않아요`,
  /** 부모 줄의 기기 이름(기기 판정 iPhone · iPad). */
  iosDeviceName: { iPhone: "아이폰", iPad: "아이패드" },
  /** iPadOS 설정의 메뉴 이름(화면 검토 M-4 · 브리프 — 고유 이름이라 새 안내 문구가 아님). */
  ipadDictationPath: ["설정", "일반", "키보드", "받아쓰기"],
  ipadSiriPath: ["설정", "Siri 및 검색"],
  /** 아이패드 무음 모드 · 스크린 타임(plan-p11a 정본 밖 문구 표 — C111 · 전체 디자인 리뷰 I-1 · M-9). */
  ipadSilentMode: "무음 모드를 끄면 소리가 들리고 말을 들을 수 있어요",
  ipadScreenTime:
    "스크린 타임을 쓰면 설정 → 스크린 타임 → 콘텐츠 및 개인정보 보호 제한 → Siri 및 받아쓰기를 허용해 주세요",
  micCheck: "마이크 확인",
  /** 마이크 확인 단추 아래 안내(C72 — 확인은 소리가 들어와야 성공, fix 5). */
  micSpeakHint: "단추를 누른 뒤 아무 말이나 한마디 해 주세요",
  micOk: "마이크가 잘 돼요",
  /** 실패 줄은 위 상자의 설정 길과 잇는다(U1-1). */
  micFailed:
    "마이크를 쓸 수 없었어요. 위 설정을 켠 뒤 다시 눌러 주세요. 그래도 다음으로 넘어갈 수 있어요",
  micInterrupted: "다시 눌러 확인해 주세요",
  handoffTitle: "이제 아이에게 넘겨 주세요",
  handoffPlacement: (minutes: number) =>
    `영역마다 ${minutes}분쯤 단계 찾기를 해요`,
  handoff: "아이에게 넘기기",
  /** 넘겨주기 화면의 영역별 첫 할 일(U1-3 — handoffLinesOf). */
  handoffStart: (areas: string) => `${areas}는 고른 단계의 첫 수업부터 해요`,
  handoffAlphabet: (areas: string) => `${areas}는 알파벳 · 소리 단원부터 해요`,
  handoffPlacementAreas: (areas: string) =>
    `${areas}는 짧은 문제로 단계를 찾아요`,
  handoffTalkFollows: "회화는 말하기 단계를 따라 시작해요",
  handoffTalkWaits: "회화는 말하기 단계를 찾은 뒤에 시작해요",
} as const;
const TEXT = FIRST_RUN_TEXT;

const STEPS = [
  "pin",
  "name",
  "avatar",
  "alphabet",
  "topic",
  "level",
  "mic",
  "handoff",
] as const;
type Step = (typeof STEPS)[number];

/**
 * 음성 인식 안내의 버리는 듣기 부모 줄(순수, spec 설계 3 · FR-4): iOS WebKit 기기이고 그 기기에서 버리는 듣기가 켜질 때만 문구(기기 이름은
 * iPhone 이면 '아이폰', 그 밖 iPad 는 '아이패드' — 판정 I-4), 그 밖(끔 · 데스크톱 · 기기 판정 전)은 없음.
 */
export function firstRunDiscardLineOf(
  mode: DiscardMode,
  verdict: Pick<DeviceVerdict, "name"> | undefined,
): string | undefined {
  if (verdict === undefined || !discardNoticeShown(mode, verdict))
    return undefined;
  return TEXT.micDiscard(
    /^iPhone( |$)/.test(verdict.name)
      ? TEXT.iosDeviceName.iPhone
      : TEXT.iosDeviceName.iPad,
  );
}

/**
 * 음성 인식 안내의 선생님 목소리 문구(순수, AI 음성 spec 설계 6 문구 표 · 13절 C228): tts.mode 가 off 가 아니면 요청자가 정한 글, off 이거나
 * 값이 없으면(서버는 off 일 때 화면 자료에 싣지 않는다) 없음. 기기와 무관하다(spec 'tts.mode 가 off 가 아닐 때 보인다').
 */
export function firstRunVoiceNoticeOf(
  mode: TtsMode | undefined,
): string | undefined {
  return mode === undefined || mode === "off"
    ? undefined
    : TEACHER_TEXT.voiceNotice;
}

/** 배치 평가를 보는 영역(회화는 말하기를 따른다). */
const PLACEMENT_AREAS: readonly Area[] = ["reading", "writing", "speaking"];

type MicStatus = "idle" | "checking" | "ok" | "failed" | "interrupted";

/**
 * 넘겨주기 화면의 영역별 첫 할 일(U1-3, 순수 함수 — 세 줄 안): 알파벳을 모르면 읽기 · 쓰기는 알파벳 · 소리 단원부터, 고른 영역은 첫 수업부터,
 * 고르지 않은 읽기 · 쓰기 · 말하기는 단계 찾기, 회화를 고르지 않았으면 말하기 단계를 따름(3.2). 영역 이름은 모두 받침이 없어 '는'.
 */
export function handoffLinesOf({
  startLevels,
  alphabetUnknown,
}: {
  startLevels: Partial<Record<Area, number>>;
  alphabetUnknown: boolean;
}): string[] {
  const alphabet = alphabetUnknown ? ALPHABET_AREAS : [];
  const chosen = AREAS.filter(
    (a) => !alphabet.includes(a) && startLevels[a] !== undefined,
  );
  const placement = PLACEMENT_AREAS.filter(
    (a) => !alphabet.includes(a) && !chosen.includes(a),
  );
  const names = (areas: readonly Area[]) =>
    areas.map((a) => AREA_LABEL[a]).join(" · ");
  const lines: string[] = [];
  if (alphabet.length > 0) lines.push(TEXT.handoffAlphabet(names(alphabet)));
  if (chosen.length > 0) lines.push(TEXT.handoffStart(names(chosen)));
  if (placement.length > 0)
    lines.push(TEXT.handoffPlacementAreas(names(placement)));
  if (!chosen.includes("talk"))
    lines.push(
      chosen.includes("speaking")
        ? TEXT.handoffTalkFollows
        : TEXT.handoffTalkWaits,
    );
  return lines;
}

/** iPad 설정 길 한 줄(단순 도식 — 아이콘과 메뉴 이름, 정할 것 저 · 화면 검토 M-4). */
function SettingsPath({ steps }: { steps: readonly string[] }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      {steps.map((name, i) => (
        <span key={name} className="flex items-center gap-2">
          {i > 0 ? (
            <ChevronRight
              aria-hidden
              className="size-6"
              strokeWidth={ICON_STROKE}
            />
          ) : null}
          <span className="flex items-center gap-1 font-heading">
            {i === 0 ? (
              <Settings
                aria-hidden
                className="size-6"
                strokeWidth={ICON_STROKE}
              />
            ) : null}
            {i === steps.length - 1 ? (
              <ToggleRight
                aria-hidden
                className="size-6"
                strokeWidth={ICON_STROKE}
              />
            ) : null}
            {name}
          </span>
        </span>
      ))}
    </span>
  );
}

export function FirstRunFlow({ view }: { view: FirstRunView }) {
  const [step, setStep] = useState<Step>("pin");
  const [pin, setPin] = useState("");
  const [pinAgain, setPinAgain] = useState("");
  const [pinError, setPinError] = useState(false);
  const form = useChildForm(view.nameForbidden);
  const { alphabetUnknown, startLevels } = form;
  const [busy, setBusy] = useState(false);
  const [mic, setMic] = useState<MicResult>({ result: "not_checked" });
  const [micStatus, setMicStatus] = useState<MicStatus>("idle");
  const [verdict, setVerdict] = useState<DeviceVerdict | undefined>();
  const [port, setPort] = useState<SpeechPort | undefined>();
  const [saveMessage, setSaveMessage] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  // 하이드레이션 끝 표시(e2e 가 채우기 전에 기다린다 — PIN 칸은 autoFocus 라 초점만으로는 하이드레이션을 알 수 없다, 차례 5 CI 7차)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  // 음성 접점은 렌더 뒤에 만든다(SpeechPort.device 는 useEffect 에서만, P2b)
  useEffect(() => {
    const created = createBrowserSpeech({ settings: view.speech });
    setPort(created);
    setVerdict(readDeviceVerdict());
    return () => created.dispose();
  }, [view.speech]);

  // 화면이 바뀌면 제목으로 초점을 옮긴다(보조 기술이 새 화면을 읽게). PIN 화면은 첫 칸에(화면 검토 M-3)
  useEffect(() => {
    if (step === "pin") pinRef.current?.focus();
    else headingRef.current?.focus();
  }, [step]);

  const index = STEPS.indexOf(step);
  const go = (to: Step) => {
    setSaveMessage("");
    setStep(to);
  };
  const goNext = () => {
    const next = STEPS[index + 1];
    if (next) go(next);
  };
  const goBack = () => {
    const previous = STEPS[index - 1];
    if (previous) go(previous);
  };

  // ── 화면마다 '다음' 조건과 누름 ──

  function submitPin() {
    if (pin !== pinAgain) {
      setPinError(true);
      setPin("");
      setPinAgain("");
      pinRef.current?.focus();
      return;
    }
    setPinError(false);
    goNext();
  }

  async function checkMic() {
    if (!port || micStatus === "checking") return;
    // 누름 처리 안에서 동기로 부른다(iOS 첫 소리 제약, P2b)
    port.unlockFromGesture();
    setMicStatus("checking");
    const result = await port.checkMicrophone();
    if (result.ok) {
      markMicWorking();
      setMic({ result: "ok" });
      setMicStatus("ok");
      return;
    }
    if (result.code.startsWith(MIC_CHECK_INTERRUPTED_PREFIX)) {
      // 끊김은 알림 없이 다시 누를 수 있게(정할 것 터)
      setMic({ result: "not_checked" });
      setMicStatus("interrupted");
      return;
    }
    if (result.group === "mic-unavailable") markMicUnavailable(result.code);
    setMic({
      result: "failed",
      code: result.code,
      browser: (verdict ?? readDeviceVerdict()).name,
    });
    setMicStatus("failed");
  }

  async function save() {
    const answers = form.answers();
    if (!answers) return;
    setBusy(true);
    setSaveMessage("");
    const payload: FirstRunInput = { pin, ...answers, mic };
    try {
      const outcome = await completeFirstRun(payload);
      if (outcome.ok || outcome.reason === "already_done") {
        window.location.assign(HOME_PATH);
        return;
      }
      // 저장의 거부 검사에 걸림(화면과 같은 함수라 보통 없다) — 이름 화면으로 돌아가 거부된 칸 아래 줄을 보인다
      if (outcome.reason === "name_rejected") {
        go("name");
        return;
      }
      setSaveMessage(TEXT.saveFailed);
    } catch {
      setSaveMessage(navigator.onLine ? TEXT.saveFailed : TEXT.offline);
    } finally {
      setBusy(false);
    }
  }

  const placementLeft = PLACEMENT_AREAS.some(
    (area) =>
      startLevels[area] === undefined &&
      !(alphabetUnknown && ALPHABET_AREAS.includes(area)),
  );

  const micChecked = micStatus === "ok" || micStatus === "failed";
  const heading = (text: string) => (
    <StepTitle ref={headingRef}>{text}</StepTitle>
  );
  const stepProps = { form, titleRef: headingRef };

  let body: ReactNode;
  let canNext = true;
  let onNext: () => void = goNext;
  switch (step) {
    case "pin":
      canNext = isPin(pin) && isPin(pinAgain);
      onNext = submitPin;
      body = (
        <>
          {heading(TEXT.pinTitle)}
          <label className="flex flex-col gap-2">
            <span className="sr-only">{TEXT.pinLabel}</span>
            <input
              ref={pinRef}
              // biome-ignore lint/a11y/noAutofocus: 첫 실행 첫 화면의 할 일이 이 칸 하나다(화면 검토 M-3)
              autoFocus
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              value={pin}
              aria-label={TEXT.pinLabel}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, ""));
                setPinError(false);
              }}
              className={FIELD_CLASS}
            />
          </label>
          <label className="flex flex-col gap-2">
            <span>{TEXT.pinAgain}</span>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              value={pinAgain}
              onChange={(e) => {
                setPinAgain(e.target.value.replace(/\D/g, ""));
                setPinError(false);
              }}
              className={FIELD_CLASS}
            />
          </label>
          <StatusLine tone="error">
            {pinError ? TEXT.pinMismatch : ""}
          </StatusLine>
        </>
      );
      break;
    case "name":
      canNext = form.nameState.ready;
      body = <NameStep {...stepProps} />;
      break;
    case "avatar":
      canNext = form.avatar !== undefined;
      body = <AvatarStep {...stepProps} />;
      break;
    case "alphabet":
      canNext = alphabetUnknown !== undefined;
      body = <AlphabetStep {...stepProps} />;
      break;
    case "topic":
      canNext = form.topic !== undefined;
      body = <TopicStep {...stepProps} bundles={view.bundles} />;
      break;
    case "level":
      body = <LevelStep {...stepProps} levels={view.levels} />;
      break;
    case "mic": {
      const discardLine = firstRunDiscardLineOf(view.discardMode, verdict);
      const voiceNotice = firstRunVoiceNoticeOf(view.ttsMode);
      body = (
        <>
          {heading(TEXT.micTitle)}
          {verdict && isIpad(verdict) ? (
            // 안내 상자는 영역 색 · 테 없이 옅은 바탕(화면 검토 M-5 · N-3 — 점선은 초점에만)
            <div
              data-ipad-guide=""
              className="flex flex-col gap-3 rounded-xl bg-desk p-4"
            >
              <p>{TEXT.micIpad}</p>
              <SettingsPath steps={TEXT.ipadDictationPath} />
              <SettingsPath steps={TEXT.ipadSiriPath} />
              <p data-ipad-silent="">{TEXT.ipadSilentMode}</p>
              <p data-ipad-screen-time="">{TEXT.ipadScreenTime}</p>
            </div>
          ) : null}
          <p>{TEXT.micBody}</p>
          {discardLine ? <p data-mic-discard="">{discardLine}</p> : null}
          {voiceNotice ? <p data-tts-notice="">{voiceNotice}</p> : null}
          <div>
            {/* 확인 전에는 이 화면의 행동이 '마이크 확인'이라 큰 단추, 결과가 나오면 곁 단추(화면 검토 M-7) */}
            {micChecked ? (
              <SmallButton onClick={() => void checkMic()} disabled={!port}>
                <Mic aria-hidden className="size-7" strokeWidth={ICON_STROKE} />
                {TEXT.micCheck}
              </SmallButton>
            ) : (
              <BigButton
                onClick={() => void checkMic()}
                disabled={!port || micStatus === "checking"}
                aria-busy={micStatus === "checking" || undefined}
              >
                <Mic aria-hidden className="size-7" strokeWidth={ICON_STROKE} />
                {TEXT.micCheck}
              </BigButton>
            )}
          </div>
          <p data-mic-speak-hint="">{TEXT.micSpeakHint}</p>
          <StatusLine
            tone={
              micStatus === "ok"
                ? "ok"
                : micStatus === "failed"
                  ? "error"
                  : "info"
            }
          >
            {micStatus === "ok"
              ? TEXT.micOk
              : micStatus === "failed"
                ? TEXT.micFailed
                : micStatus === "interrupted"
                  ? TEXT.micInterrupted
                  : ""}
          </StatusLine>
        </>
      );
      break;
    }
    case "handoff":
      onNext = () => void save();
      canNext = !busy;
      body = (
        <>
          {heading(TEXT.handoffTitle)}
          <ul data-handoff-lines="" className="flex flex-col gap-2">
            {handoffLinesOf({
              startLevels,
              alphabetUnknown: alphabetUnknown === true,
            }).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {placementLeft ? (
            <p>{TEXT.handoffPlacement(view.targetMinutes)}</p>
          ) : null}
        </>
      );
      break;
  }

  return (
    <ChildScreen>
      <PaperBand title={APP_NAME} />
      <FamilyBoard
        as="section"
        kind="first-run"
        paperKey="first-run"
        data-first-run-step={step}
        data-hydrated={hydrated ? "" : undefined}
        className="gap-5 p-6 sm:p-8"
      >
        {/* 단계마다 입력 요소를 새로 만든다 — 같은 자리의 input 이 재사용되면 PIN 값이 이름 칸에 남는다(컨트롤러 핫픽스 2026-10-17 23:4x) */}
        <Fragment key={step}>{body}</Fragment>
        {step !== "pin" && step !== "mic" ? (
          <StatusLine tone="error">{saveMessage}</StatusLine>
        ) : null}
        <nav
          data-first-run-nav=""
          className="flex items-center justify-between gap-4"
        >
          {index > 0 ? (
            <SmallButton onClick={goBack} disabled={busy}>
              {TEXT.back}
            </SmallButton>
          ) : (
            <span />
          )}
          {step === "mic" && !micChecked ? (
            // 마이크 확인 전에는 '다음'이 곁 단추(확인은 선택이라 넘어갈 수 있다)
            <SmallButton onClick={onNext}>{TEXT.next}</SmallButton>
          ) : (
            <BigButton onClick={onNext} disabled={!canNext}>
              {step === "handoff" ? TEXT.handoff : TEXT.next}
            </BigButton>
          )}
        </nav>
      </FamilyBoard>
    </ChildScreen>
  );
}
