"use client";
// 'PIN 다시 정하기' 링크(/parent#값)의 값을 받는다(다른 가족 spec 설계 2 의 C370). 읽은 즉시 주소에서 지우고 메모리에만 둔다(lib/link-code).
import { useEffect } from "react";
import { PIN_RESET_PATH } from "@/core/family/link";
import { takeLinkCode } from "@/lib/link-code";

/** 링크로 왔으면 그 값을 onLink 로 넘긴다. 쪽을 열어 둔 채 같은 탭에서 링크를 연 때도 본다. onLink 는 바뀌지 않는 함수여야 한다. */
export function usePinLink(onLink: (code: string) => void): void {
  useEffect(() => {
    const read = () => {
      const code = takeLinkCode(PIN_RESET_PATH);
      if (code !== "") onLink(code);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [onLink]);
}
