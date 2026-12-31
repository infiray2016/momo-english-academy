"use client";
// 보관용 복구 코드를 한 번 보이는 조각(13절 C370). 처음 시작 · PIN 다시 정하기 · 설정의 세 곳이 함께 쓴다.
// 코드는 받은 값만 그리고 기기에 저장하거나 주소에 넣지 않는다. 부르는 쪽은 '적어 두었어요'를 누르면 값을 버린다.
import { useState } from "react";
import { BigButton, SmallButton, StatusLine } from "@/components/board/board";

export function RecoveryCode({
  code,
  text,
  onNoted,
}: {
  code: string;
  text: { copy: string; copied: string; copyFailed: string; noted: string };
  onNoted: () => void;
}) {
  const [status, setStatus] = useState<"copied" | "copyFailed">();
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
    } catch {
      // 복사를 막은 브라우저. 코드가 보이고 길게 눌러 고를 수 있다
      setStatus("copyFailed");
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <p
        data-recovery-code=""
        className="select-all rounded-xl border-2 border-ink bg-desk px-3 py-4 text-center font-en text-[26px] whitespace-nowrap tabular-nums sm:text-4xl"
      >
        {code}
      </p>
      <StatusLine tone={status === "copyFailed" ? "error" : "ok"}>
        {status ? text[status] : ""}
      </StatusLine>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SmallButton onClick={() => void copy()}>{text.copy}</SmallButton>
        <BigButton onClick={onNoted}>{text.noted}</BigButton>
      </div>
    </div>
  );
}
