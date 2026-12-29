"use client";

import { useState } from "react";
import { SmallLink } from "@/components/board/board";
import { APP_TROUBLE_TEXT } from "@/components/session/app-trouble";
import { WaitHint } from "@/components/session/wait-hint";

/**
 * 수업을 여는 동안의 화면. 코드를 받을 때부터 첫 상태를 읽을 때까지 하나가 그대로 놓여 있어, 두 구간 사이에 바뀌는 것이 없다.
 * '홈'은 처음부터 눌리고(수업의 '홈'과 같은 왼쪽 위), 점은 금방 열리는 때에 번쩍이지 않게 0.4초 뒤에 나타난다.
 * 수업의 코드를 받기 전에 보이는 것이므로 여기서 수업의 다른 파일을 가져오지 않는다.
 */
export function TutorOpening({
  waitHintSeconds,
}: {
  /** ui.wait_hint_seconds. 둘째 값이 지나면 점 아래에 한 줄이 더 보인다. */
  waitHintSeconds: readonly [number, number];
}) {
  const [startedAt] = useState(() => performance.now());
  return (
    <div
      data-tutor-opening=""
      className="fixed inset-0 z-10 flex flex-col bg-desk px-6 pt-[calc(14px+env(safe-area-inset-top,0px))] pb-6 text-ink"
    >
      <SmallLink href="/" className="self-start">
        {APP_TROUBLE_TEXT.home}
      </SmallLink>
      <div className="flex flex-1 items-center justify-center animate-in fade-in fill-mode-backwards delay-400 duration-200">
        <WaitHint startedAt={startedAt} seconds={waitHintSeconds} />
      </div>
    </div>
  );
}
