"use client";
// '우리 가족' 칸의 복구 코드 만들기(다른 가족 spec 설계 2 의 C370). PIN 을 다시 넣어야 만들고, 만든 코드는 이 자리에 한 번만 보인다.
// PIN 과 코드는 화면 메모리에만 두고, '적어 두었어요'를 누르면 버린다. 틀린 횟수와 잠금은 PIN 화면과 같은 셈이다.
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { RecoveryCode } from "@/components/family/recovery-code";
import { PinInput } from "@/components/parent/pin-input";
import { SELF_TEXT } from "@/core/family/setup-text";
import { doorMessage } from "@/core/parent/text/door";
import { SETTINGS_TEXT } from "@/core/parent/text/settings";
import { isPin } from "@/core/profile/start";
import { renewRecoveryAsParent } from "@/server/actions/parent-family-self";
import {
  FamilyButton,
  FamilyLine,
  NO_STATUS,
  type Status,
} from "../family/parts";

export function RecoveryLine({
  familyId,
  hasCode,
}: {
  familyId: string;
  /** 이 집에 복구 코드가 있는가. */
  hasCode: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState<"closed" | "pin" | "shown">("closed");
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [hasMade, setHasMade] = useState(false);
  const [status, setStatus] = useState<Status>(NO_STATUS);
  const sending = useRef(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const shownRef = useRef<HTMLParagraphElement>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const before = useRef(step);
  useEffect(() => {
    if (step === before.current) return;
    before.current = step;
    const to = { closed: openRef, pin: pinRef, shown: shownRef }[step];
    to.current?.focus();
  }, [step]);

  function show(next: typeof step) {
    setStep(next);
    setPin("");
    setStatus(NO_STATUS);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    if (!isPin(pin)) {
      const text = doorMessage({ reason: "invalid" }, "PIN");
      setStatus({ tone: "error", text });
      pinRef.current?.focus();
      return;
    }
    sending.current = true;
    setStatus(NO_STATUS);
    startTransition(async () => {
      try {
        const outcome = await renewRecoveryAsParent(pin, familyId).catch(
          (error: unknown) => {
            unstable_rethrow(error);
            return null;
          },
        );
        if (outcome?.ok) {
          setCode(outcome.recoveryCode);
          setHasMade(true);
          show("shown");
          return;
        }
        setPin("");
        setStatus({
          tone: "error",
          text: outcome
            ? doorMessage(outcome, "PIN")
            : SELF_TEXT.recoveryNoAnswer,
        });
        pinRef.current?.focus();
      } finally {
        sending.current = false;
      }
    });
  }

  // 방금 만들었으면 쪽을 다시 읽기 전에도 '만들어 둠'이다
  const isMade = hasCode || hasMade;
  const make = isMade ? SELF_TEXT.recoveryRemake : SELF_TEXT.recoveryMake;
  const state = isMade ? SELF_TEXT.recoveryMade : SELF_TEXT.recoveryNone;
  return (
    <div data-recovery-line="" data-hydrated={hydrated ? "" : undefined}>
      <FamilyLine
        id="recovery"
        title={SELF_TEXT.recovery}
        note={`${SELF_TEXT.recoveryNote} · ${state}`}
        status={status}
        button={
          step === "closed" ? (
            <FamilyButton
              ref={openRef}
              aria-label={`${SELF_TEXT.recovery} ${make}`}
              onClick={() => show("pin")}
            >
              {make}
            </FamilyButton>
          ) : null
        }
      >
        {step === "pin" ? (
          <form noValidate onSubmit={submit} className="flex flex-col gap-3">
            {isMade ? (
              <p className="font-bold">{SELF_TEXT.recoveryWarn}</p>
            ) : null}
            <div className="max-w-md">
              <PinInput
                label={SELF_TEXT.pinField}
                value={pin}
                onChange={setPin}
                inputRef={pinRef}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <FamilyButton type="submit" strong disabled={pending}>
                {make}
              </FamilyButton>
              <FamilyButton disabled={pending} onClick={() => show("closed")}>
                {SETTINGS_TEXT.cancel}
              </FamilyButton>
            </div>
          </form>
        ) : null}
        {step === "shown" ? (
          <div className="flex max-w-md flex-col gap-3">
            <p ref={shownRef} tabIndex={-1} className="font-bold outline-none">
              {SELF_TEXT.recoveryShown}
            </p>
            <RecoveryCode
              code={code}
              text={SELF_TEXT}
              onNoted={() => {
                setCode("");
                show("closed");
                router.refresh();
              }}
            />
          </div>
        ) : null}
      </FamilyLine>
    </div>
  );
}
