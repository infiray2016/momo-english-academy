"use client";
// 초대받은 집의 처음 시작(다른 가족 spec 설계 2 · 그림 7 · 8, 13절 C367 · C370 · C371). 한 화면에 하나씩: 안내와 동의 → PIN → 복구 코드 → 자기 코드.
// 화면마다 바로 저장하므로 '이전'은 두지 않는다. PIN 과 복구 코드는 화면 메모리에만 두고, 다음으로 가면 버린다.
// 복구 코드를 보이는 동안 닫았다가 다시 열면 코드를 다시 보일 수 없으므로, 적어 두었는지 묻고 새로 만들 수 있게 한다.
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  BigButton,
  ChildScreen,
  PaperBand,
  SmallButton,
  StatusLine,
} from "@/components/board/board";
import { ConsentForm, ConsentNotice } from "@/components/family/consent-form";
import { FIELD_CLASS } from "@/components/family/name-step";
import { RecoveryCode } from "@/components/family/recovery-code";
import { StepTitle } from "@/components/family/step-title";
import { CHILD_STEP_TEXT } from "@/components/family/text";
import { FamilyBoard } from "@/components/session/family-board";
import { parseFamilyCode } from "@/core/family/code";
import { CONSENT_TEXT } from "@/core/family/consent";
import type { SetupStep } from "@/core/family/setup";
import { SETUP_TEXT as TEXT } from "@/core/family/setup-text";
import { APP_NAME, OWN_CODE_MESSAGE } from "@/core/family/text";
import type { DoorFailure } from "@/core/parent/door";
import { isPin, PIN_LENGTH } from "@/core/profile/start";
import {
  agreeAtSetup,
  chooseFirstCode,
  makeFirstPin,
  remakeRecoveryAtSetup,
} from "@/server/actions/family-setup";
import { PIN_STEP_TEXT, PinStep, usePinPair } from "../first-run/pin-step";

const HOME_PATH = "/";

type Step = "consent" | "pin" | "recovery" | "recovery-check" | "own-code";
const NAV_CLASS = "flex flex-wrap items-center justify-between gap-4";

function remakeMessage(failure: DoorFailure): string {
  switch (failure.reason) {
    case "wrong":
    case "invalid":
      return TEXT.pinWrong;
    case "locked":
      return TEXT.pinLocked(failure.until);
    case "unavailable":
      return TEXT.failed;
  }
}

export function WelcomeFlow({
  start,
  canRemake = false,
}: {
  start: Exclude<Step, "recovery">;
  /** 이 기기가 PIN 을 만들어, 복구 코드를 여기서 새로 만들 수 있는가. */
  canRemake?: boolean;
}) {
  // 처음 열린 때의 차례를 쓴다. 저장한 뒤 쪽이 다시 그려져도 이 화면은 스스로 다음으로 간다
  const [step, setStep] = useState<Step>(start);
  const pair = usePinPair();
  const [nowPin, setNowPin] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [ownCode, setOwnCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  /** 다른 문서로 가는 중. 그 문서가 열릴 때까지 단추를 다시 풀지 않는다. */
  const leaving = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { pinRef } = pair;
  // 하이드레이션 끝 표시(e2e 가 채우기 전에 기다린다)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    if (step === "pin") pinRef.current?.focus();
    else titleRef.current?.focus();
  }, [step, pinRef]);

  const go = (to: Step) => {
    setMessage("");
    setStep(to);
  };
  const leave = (move: () => void) => {
    leaving.current = true;
    move();
  };
  const reload = () => leave(() => window.location.reload());

  /** 한 번에 하나만 돌린다. work 는 실패했을 때의 문구를 돌려준다(없으면 됐다). failed 는 답이 오지 않은 때의 문구다. */
  async function run(
    work: () => Promise<string | undefined>,
    failed: string = TEXT.failed,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      setMessage((await work()) ?? "");
    } catch {
      setMessage(navigator.onLine ? failed : CHILD_STEP_TEXT.offline);
    } finally {
      inFlight.current = leaving.current;
      setBusy(leaving.current);
    }
  }

  function showRecovery(code: string) {
    setRecoveryCode(code);
    go("recovery");
  }

  function afterConsent(next: SetupStep) {
    if (next === "pin") go("pin");
    // 안내의 판이 오른 사이에 앞의 일을 마친 집은 지금 차례를 서버에 다시 묻는다
    else reload();
  }

  function submitPin(event: FormEvent) {
    event.preventDefault();
    if (!pair.isReady || !pair.confirm()) return;
    void run(async () => {
      const outcome = await makeFirstPin(pair.pin);
      if (outcome.ok) showRecovery(outcome.recoveryCode);
      else if (outcome.reason === "closed") reload();
      else return TEXT.failed;
    });
  }

  function submitRemake(event: FormEvent) {
    event.preventDefault();
    if (!isPin(nowPin)) return;
    void run(async () => {
      const outcome = await remakeRecoveryAtSetup(nowPin);
      setNowPin("");
      if (outcome.ok) showRecovery(outcome.recoveryCode);
      else if (outcome.reason === "closed") reload();
      else return remakeMessage(outcome);
    });
  }

  function submitOwnCode(event: FormEvent) {
    event.preventDefault();
    if (parseFamilyCode(ownCode) === null) {
      setMessage(OWN_CODE_MESSAGE.invalid);
      return;
    }
    void run(async () => {
      const outcome = await chooseFirstCode(ownCode);
      // 아이가 없으면 홈이 첫 실행으로 보낸다
      if (outcome.ok) leave(() => window.location.assign(HOME_PATH));
      else if (outcome.reason === "closed") reload();
      else return OWN_CODE_MESSAGE[outcome.reason];
    }, TEXT.codeNoAnswer);
  }

  const heading = (text: string) => (
    <StepTitle ref={titleRef}>{text}</StepTitle>
  );
  const status = (
    <StatusLine tone="error" collapse>
      {message}
    </StatusLine>
  );
  let body: ReactNode;
  switch (step) {
    case "consent":
      body = (
        <>
          {heading(CONSENT_TEXT.title)}
          <ConsentNotice />
          <ConsentForm
            submitLabel={CONSENT_TEXT.start}
            needBoth={CONSENT_TEXT.needBoth}
            agree={agreeAtSetup}
            onAgreed={afterConsent}
          />
        </>
      );
      break;
    case "pin":
      body = (
        <form onSubmit={submitPin} className="flex flex-col gap-5">
          <PinStep pair={pair} titleRef={titleRef} />
          {status}
          <BigButton
            type="submit"
            className="self-end"
            disabled={busy || !pair.isReady}
          >
            {CHILD_STEP_TEXT.next}
          </BigButton>
        </form>
      );
      break;
    case "recovery":
      body = (
        <>
          {heading(TEXT.recoveryTitle)}
          <p className="break-keep">{TEXT.recoveryBody}</p>
          <p className="break-keep">{TEXT.recoveryPlace}</p>
          <RecoveryCode
            code={recoveryCode}
            text={TEXT}
            onNoted={() => {
              setRecoveryCode("");
              go("own-code");
            }}
          />
        </>
      );
      break;
    case "recovery-check":
      body = !canRemake ? (
        <>
          {heading(TEXT.checkTitle)}
          <p className="break-keep">{TEXT.checkElsewhere}</p>
          <BigButton className="self-end" onClick={() => go("own-code")}>
            {CHILD_STEP_TEXT.next}
          </BigButton>
        </>
      ) : (
        <form onSubmit={submitRemake} className="flex flex-col gap-5">
          {heading(TEXT.checkTitle)}
          <p className="break-keep">{TEXT.checkBody}</p>
          <label className="flex flex-col gap-2">
            <span>{PIN_STEP_TEXT.pinLabel}</span>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              value={nowPin}
              onChange={(e) => {
                setNowPin(e.target.value.replace(/\D/g, ""));
                setMessage("");
              }}
              className={FIELD_CLASS}
            />
          </label>
          {status}
          <div className={NAV_CLASS}>
            <SmallButton type="submit" disabled={busy || !isPin(nowPin)}>
              {TEXT.remake}
            </SmallButton>
            <BigButton disabled={busy} onClick={() => go("own-code")}>
              {TEXT.noted}
            </BigButton>
          </div>
        </form>
      );
      break;
    case "own-code":
      body = (
        <form onSubmit={submitOwnCode} className="flex flex-col gap-5">
          {heading(TEXT.codeTitle)}
          <p className="break-keep">
            {start === "own-code" ? null : `${TEXT.codeNotRecovery} `}
            {TEXT.codeBody}
          </p>
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-2">
              <span>{TEXT.codeLabel}</span>
              {/* 넣는 글자를 보이고, 기기가 비밀번호로 저장할 수 있게 알린다(C367) */}
              <input
                type="text"
                name="code"
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={ownCode}
                aria-describedby="own-code-hint"
                onChange={(e) => {
                  setOwnCode(e.target.value);
                  setMessage("");
                }}
                className={FIELD_CLASS}
              />
            </label>
            <div id="own-code-hint" className="break-keep">
              <p>{TEXT.codeShape}</p>
              <p>{TEXT.codeHint}</p>
            </div>
          </div>
          <p className="break-keep">{TEXT.codeLink}</p>
          {status}
          <BigButton
            type="submit"
            className="self-end"
            disabled={busy || ownCode.trim() === ""}
          >
            {TEXT.codeSave}
          </BigButton>
        </form>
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
        data-welcome-step={step}
        data-hydrated={hydrated ? "" : undefined}
        className="gap-5 p-6 sm:p-8"
      >
        {body}
      </FamilyBoard>
    </ChildScreen>
  );
}
