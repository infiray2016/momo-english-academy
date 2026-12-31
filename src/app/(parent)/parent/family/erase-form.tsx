"use client";
// 초대받은 집의 부모가 자기 집의 기록을 모두 지운다(다른 가족 spec 설계 6). 첫 확인에서 PIN 을 다시 넣고, 둘째 확인에서 지워지는 것을 읽은 뒤 한 번 더
// 눌러야 지워진다. PIN 은 화면 메모리에만 두고, 맞는지는 지울 때 서버가 본다. 틀린 횟수와 잠금은 PIN 화면과 같은 셈이다.
import { unstable_rethrow } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { FOCUS_RING } from "@/components/board/board";
import { PinInput } from "@/components/parent/pin-input";
import { FAMILY_SELF_TEXT as TEXT } from "@/core/family/text";
import { doorMessage } from "@/core/parent/text/door";
import { isPin } from "@/core/profile/start";
import { cn } from "@/lib/utils";
import { eraseOwnFamily } from "@/server/actions/parent-family";
import { FamilyButton, FamilyLine, NO_STATUS, type Status } from "./parts";

type Step = "closed" | "pin" | "sure";

export function FamilyEraseForm({
  familyId,
}: {
  /** 이 화면이 그려진 집. 서버가 지금 이 기기의 집과 견준다. */
  familyId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState<Step>("closed");
  const [pin, setPin] = useState("");
  const [status, setStatus] = useState<Status>(NO_STATUS);
  const sending = useRef(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const warnRef = useRef<HTMLDivElement>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // 누르던 단추가 사라지므로 새로 나온 자리로 초점을 옮긴다
  const before = useRef<Step>("closed");
  useEffect(() => {
    if (before.current === step) return;
    before.current = step;
    ({ closed: openRef, pin: pinRef, sure: warnRef })[step].current?.focus();
  }, [step]);

  function show(next: Step, said: Status = NO_STATUS) {
    if (next !== "sure") setPin("");
    setStep(next);
    setStatus(said);
  }

  function confirmPin(event: FormEvent) {
    event.preventDefault();
    if (isPin(pin)) return show("sure");
    setStatus({
      tone: "error",
      text: doorMessage({ reason: "invalid" }, "PIN"),
    });
    pinRef.current?.focus();
  }

  function erase() {
    if (sending.current) return;
    sending.current = true;
    startTransition(async () => {
      try {
        const outcome = await eraseOwnFamily(pin, familyId).catch(
          (error: unknown) => {
            // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 이미 지워졌을 수 있어 따로 알린다
            unstable_rethrow(error);
            return null;
          },
        );
        if (outcome?.ok) {
          // 이 기기의 쿠키도 지워졌으므로 앱을 처음부터 다시 연다(코드 화면이 나온다)
          window.location.replace("/");
          return;
        }
        const text = !outcome
          ? TEXT.eraseNoAnswer
          : outcome.reason === "unavailable"
            ? TEXT.eraseFailed
            : doorMessage(outcome, "PIN");
        show("pin", { tone: "error", text });
      } finally {
        sending.current = false;
      }
    });
  }

  const cancel = (
    <FamilyButton disabled={pending} onClick={() => show("closed")}>
      {TEXT.cancel}
    </FamilyButton>
  );
  return (
    <div
      data-family-erase={step}
      data-hydrated={hydrated ? "" : undefined}
      className="contents"
    >
      <FamilyLine
        id="erase"
        title={TEXT.erase}
        note={TEXT.eraseNote}
        status={status}
        button={
          step === "closed" ? (
            <FamilyButton ref={openRef} onClick={() => show("pin")}>
              {TEXT.eraseGo}
            </FamilyButton>
          ) : null
        }
      >
        {step === "pin" ? (
          <form
            noValidate
            onSubmit={confirmPin}
            className="flex flex-col gap-3"
          >
            <div className="max-w-md">
              <PinInput
                label={TEXT.erasePin}
                value={pin}
                onChange={setPin}
                inputRef={pinRef}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {cancel}
              <FamilyButton type="submit" strong>
                {TEXT.eraseNext}
              </FamilyButton>
            </div>
          </form>
        ) : null}
        {step === "sure" ? (
          <>
            <div
              ref={warnRef}
              tabIndex={-1}
              className={cn("flex flex-col gap-1", FOCUS_RING)}
            >
              <p className="font-bold">{TEXT.eraseWarn}</p>
              <p>{TEXT.eraseGone}</p>
              <p>{TEXT.eraseAfter}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {cancel}
              <FamilyButton strong disabled={pending} onClick={erase}>
                {TEXT.eraseSure}
              </FamilyButton>
            </div>
          </>
        ) : null}
      </FamilyLine>
    </div>
  );
}
