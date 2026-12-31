"use client";
// 'PIN 다시 정하기' 링크를 연 때(다른 가족 spec 설계 2 의 C370). PIN 화면이든 열려 있던 부모 화면이든 그 자리에 PIN 다시 정하기를 보인다.
// PIN 을 바꾸면 열려 있던 세션이 닫혀 쪽이 다시 그려질 수 있다. 이 틀이 자리를 지켜, 새 복구 코드를 적기 전에 사라지지 않게 한다.
import { type ReactNode, useCallback, useState } from "react";
import { PinForm } from "./pin-form";
import { usePinLink } from "./use-pin-link";

export function PinLinkGate({
  recovery,
  isGuest,
  children,
}: {
  /** 이 집에 다시 정할 길이 있는가. */
  recovery: boolean;
  /** 초대받은 집인가. */
  isGuest: boolean;
  children: ReactNode;
}) {
  const [hasLink, setHasLink] = useState(false);
  usePinLink(useCallback(() => setHasLink(true), []));
  return hasLink ? (
    <PinForm
      recovery={recovery}
      isGuest={isGuest}
      notice=""
      onLeave={() => setHasLink(false)}
    />
  ) : (
    children
  );
}
