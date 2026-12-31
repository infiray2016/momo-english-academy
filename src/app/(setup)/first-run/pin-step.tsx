"use client";
// PIN 을 처음 정하는 화면(4절 첫 실행 행 · AC-1a). 우리 집의 첫 실행과 초대받은 집의 처음 시작이 함께 쓴다. PIN 은 화면 메모리에만 둔다.
import { useRef, useState } from "react";
import { StatusLine } from "@/components/board/board";
import { FIELD_CLASS } from "@/components/family/name-step";
import { StepTitle, type TitleRef } from "@/components/family/step-title";
import { isPin, PIN_LENGTH } from "@/core/profile/start";

export const PIN_STEP_TEXT = {
  pinTitle: `부모님 PIN ${PIN_LENGTH}자리를 정해 주세요`,
  /** 쓰임새(C372). */
  pinUse: "부모 화면을 열 때 넣는 번호예요. 아이에게는 알려 주지 마세요",
  pinLabel: "PIN",
  pinAgain: "한 번 더 넣어 주세요",
  pinMismatch: "PIN 이 서로 달라요. 다시 정해 주세요",
} as const;
const TEXT = PIN_STEP_TEXT;

export function usePinPair() {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [isMismatch, setMismatch] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);
  const change = (set: (value: string) => void) => (value: string) => {
    set(value.replace(/\D/g, ""));
    setMismatch(false);
  };
  return {
    pin,
    again,
    isMismatch,
    pinRef,
    changePin: change(setPin),
    changeAgain: change(setAgain),
    isReady: isPin(pin) && isPin(again),
    /** 두 칸이 같은가. 다르면 두 칸을 비우고 첫 칸으로 돌아간다. */
    confirm(): boolean {
      if (pin === again) {
        setMismatch(false);
        return true;
      }
      setMismatch(true);
      setPin("");
      setAgain("");
      pinRef.current?.focus();
      return false;
    },
  };
}

export function PinStep({
  pair,
  titleRef,
}: {
  pair: ReturnType<typeof usePinPair>;
  titleRef: TitleRef;
}) {
  return (
    <>
      <StepTitle ref={titleRef}>{TEXT.pinTitle}</StepTitle>
      <p className="break-keep">{TEXT.pinUse}</p>
      <label className="flex flex-col gap-2">
        <span className="sr-only">{TEXT.pinLabel}</span>
        <input
          ref={pair.pinRef}
          // biome-ignore lint/a11y/noAutofocus: 첫 실행 첫 화면의 할 일이 이 칸 하나다(화면 검토 M-3)
          autoFocus
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={PIN_LENGTH}
          value={pair.pin}
          aria-label={TEXT.pinLabel}
          onChange={(e) => pair.changePin(e.target.value)}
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
          value={pair.again}
          onChange={(e) => pair.changeAgain(e.target.value)}
          className={FIELD_CLASS}
        />
      </label>
      <StatusLine tone="error">
        {pair.isMismatch ? TEXT.pinMismatch : ""}
      </StatusLine>
    </>
  );
}
