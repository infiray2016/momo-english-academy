"use client";

// 화면이 그려진 아이(여러 자녀 spec 설계 2, 13절 C356). (child) 틀이 서버에서 정한 지금 아이를 나눈다. 아이 id 가 없는 요청(수업 시작 · 배치 시작 ·
// 선생님 고르기 · 회화 안내 표지 · 마이크 알림)에 함께 보내면, 서버가 지금 아이와 견주어 낡은 창의 누름을 거절한다. 틀 밖(관찰 쪽 등)이면 없다.
// 부모 화면은 보는 아이를 같은 꼴로 나눈다(단계 · 선생님 · 대화 지우기 · 알림 확인, 설계 6).
// 틀은 쪽을 옮겨도 다시 그려지지 않으므로, 기기에 남는 답과 입력의 표시에는 이 값이 아니라 그 쪽이 받은 값을 쓴다(session-frame).
import { createContext, type ReactNode, useContext } from "react";
import type { ScreenChild } from "@/core/profile/current-child";

const ScreenChildContext = createContext<ScreenChild | undefined>(undefined);

export function ScreenChildProvider({
  value,
  children,
}: {
  value: ScreenChild | undefined;
  children: ReactNode;
}) {
  return <ScreenChildContext value={value}>{children}</ScreenChildContext>;
}

export function useScreenChild(): ScreenChild | undefined {
  return useContext(ScreenChildContext);
}
