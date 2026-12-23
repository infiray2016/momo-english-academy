"use client";
// 부모 화면 오류 경계(부모 화면 1차 묶음 0). 조각 하나의 실패는 그 자리에서 멈추고(tabs.tsx), 여기는 쪽 전체가 실패한 때다.
// 세션이 열린 채 올 수 있어 '아이 화면으로'는 링크가 아니라 세션을 닫는 액션이다(AC-12f). 이 액션은 DB 를 읽지 않는다.
import { BigButton, SmallButton } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { DOOR_TEXT, TROUBLE_TEXT } from "@/core/parent/text/door";
import { closeParentDoor } from "@/server/actions/parent-door";

export default function ParentError({
  retry,
}: {
  error: unknown;
  reset: () => void;
  retry: () => void;
}) {
  return (
    <ParentCard title={TROUBLE_TEXT.screen}>
      <div className="flex flex-wrap gap-3">
        <BigButton onClick={retry}>{TROUBLE_TEXT.retry}</BigButton>
        <form action={closeParentDoor}>
          <SmallButton type="submit">{DOOR_TEXT.toChild}</SmallButton>
        </form>
      </div>
    </ParentCard>
  );
}
