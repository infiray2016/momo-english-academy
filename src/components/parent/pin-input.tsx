"use client";
// 부모 PIN 을 넣는 칸(PIN 화면과 설정 탭의 '부모 PIN'이 같이 쓴다). 숫자만 받고 가려서 보인다.
import type { Ref } from "react";
import { PIN_LENGTH } from "@/core/profile/start";

const NOT_DIGIT = /\D/g;
export const PIN_INPUT_CLASS =
  "min-h-14 w-full rounded-2xl border-2 border-ink-soft bg-paper px-4 text-2xl focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function PinInput({
  label,
  value,
  onChange,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  return (
    <label className="flex flex-col gap-2 text-lg">
      {label}
      <input
        ref={inputRef}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={PIN_LENGTH}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(NOT_DIGIT, ""))}
        className={PIN_INPUT_CLASS}
      />
    </label>
  );
}
