"use client";

// 아이 화면의 틀에 있는 그림 없는 조각(여러 자녀 spec 설계 2 · 3, 13절 C356).
// - 서버가 이 기기에 지금 아이를 적을 필요가 있다고 알려 준 때(remember)만 끝점을 한 번 부른다. 답으로 화면을 다시 그리거나 새로 읽지 않고,
//   실패해도 아무것도 보이지 않는다(다음에 앱을 열 때 다시 알려 준다). 서버 액션으로 바꾸지 않는다 — 쪽이 다시 그려져 소리와 듣기가 끊긴다.
// - 화면이 그려진 아이와 지금 아이가 다르면 홈을 새로 여는 일은 묶음 자2 가 채운다.
import { useEffect } from "react";

const REMEMBER_PATH = "/api/child/remember";

export function ChildWatch({ remember }: { remember: boolean }) {
  useEffect(() => {
    if (remember) fetch(REMEMBER_PATH, { method: "POST" }).catch(() => {});
  }, [remember]);
  return null;
}
