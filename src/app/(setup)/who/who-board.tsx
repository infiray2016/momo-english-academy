"use client";

// '누가 공부해요?' 의 카드(여러 자녀 spec 설계 2 · 그림 1, 13절 C356). 한 번 누르면: 이 기기에 남은 지금 아이의 답을 먼저 보내고(닿지 않아도 막지
// 않는다) → 서버가 쿠키를 바꾸고 → 기기 표지를 바꾸고 → 홈을 문서째 새로 연다. 앞 아이로 그려진 화면이 남지 않게 주소만 옮기지 않는다.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  flushAttempts,
  LESSON_START_TEXT,
} from "@/app/(child)/[area]/lessons/use-lesson-start";
import { AvatarCircle, PostIt, StatusLine } from "@/components/board/board";
import type { ScreenChild } from "@/core/profile/current-child";
import type { AvatarId } from "@/core/profile/start";
import { writeChildMark } from "@/lib/child-mark";
import { chooseChild } from "@/server/actions/child";

export const WHO_TEXT = {
  title: "누가 공부해요?",
  failed: "지금은 바꿀 수 없어요. 잠시 뒤에 다시 해 주세요",
  offline: LESSON_START_TEXT.offline,
} as const;
/** 아바타 지름(px, 그림 1 — 휴대폰 너비에서는 아래 클래스가 108px 로 줄인다). */
const AVATAR_PX = 168;

export type Kid = { id: string; name: string; avatar: AvatarId };

/** current: 지금까지 이 기기를 쓰던 아이(고르지 않은 기기면 없음). 그 아이의 남은 답을 바꾸기 전에 보낸다. */
export function WhoBoard({
  kids,
  current,
}: {
  kids: readonly Kid[];
  current: ScreenChild | undefined;
}) {
  const router = useRouter();
  /** 누른 아이. 홈이 열릴 때까지 체크로 보이고, 그동안 다른 카드를 누를 수 없다. */
  const [chosen, setChosen] = useState<string | undefined>();
  const [status, setStatus] = useState("");
  const inFlight = useRef(false);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  async function choose(id: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setChosen(id);
    setStatus("");
    if (current) await flushAttempts(current).catch(() => {});
    const out = await chooseChild(id).catch(() => undefined);
    if (out?.ok) {
      writeChildMark(id);
      window.location.replace("/");
      return;
    }
    inFlight.current = false;
    setChosen(undefined);
    setStatus(navigator.onLine ? WHO_TEXT.failed : WHO_TEXT.offline);
    if (out) router.refresh();
  }

  return (
    <div
      data-who=""
      data-hydrated={hydrated || undefined}
      className="flex flex-1 flex-col items-center justify-center gap-14 pb-14 max-sm:gap-10 max-sm:pb-10"
    >
      <h1 className="text-center font-heading text-[44px] leading-tight max-sm:text-[36px]">
        {WHO_TEXT.title}
      </h1>
      <ul className="flex flex-wrap justify-center gap-12 max-sm:gap-[18px]">
        {kids.map((kid, at) => (
          <li key={kid.id} className="flex">
            <PostIt
              paperKey={`who-${at + 1}`}
              label={kid.name}
              onClick={() => void choose(kid.id)}
              pressed={chosen === kid.id || undefined}
              className="w-[300px] items-center gap-6 px-6 pt-13 pb-9 max-sm:w-[160px] max-sm:gap-4 max-sm:px-2.5 max-sm:pt-[34px] max-sm:pb-6"
            >
              <span className="max-sm:[&>span]:size-[108px]! max-sm:[&>span]:text-[54px]!">
                <AvatarCircle
                  avatar={kid.avatar}
                  name={kid.name}
                  size={AVATAR_PX}
                />
              </span>
              <span className="max-w-full text-center font-heading text-[44px] leading-tight break-words max-sm:text-[32px]">
                {kid.name}
              </span>
            </PostIt>
          </li>
        ))}
      </ul>
      <StatusLine tone="error" collapse>
        {status}
      </StatusLine>
    </div>
  );
}
