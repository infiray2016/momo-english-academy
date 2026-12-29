"use client";

// '이 탭을 닫고 새로 열기' 안내(13절 C292 (3)): 마이크가 열렸는데 소리가 들어오지 않고, 되살림(회복 · 기기 음성으로 바꿈) 뒤에도 이어질 때
// 보인다. 회화와 말하기 · 쓰기가 함께 쓴다. 틀은 막힘 판(session/mic-blocked)을 따른다: 큰 글 한 줄 · 안내 글 · 큰 단추. 그 화면에서 다시 해
// 보아도 풀리지 않는 상태라 '다시 해 볼래요'를 두지 않고 행동은 '홈' 하나다(쓰는 쪽이 자기 '홈' 길을 넘긴다).
import { CHILD_SIZE } from "@/components/activities/common";
import { BigButton, BigLink } from "@/components/board/board";
import type { StuckHome } from "@/components/session/mic-blocked";
import { MIC_BLOCKED_TEXT } from "@/components/session/stuck-buttons";
import { MIC_REOPEN_TEXT } from "@/core/speech/mic-reopen-text";
import { cn } from "@/lib/utils";

export function MicReopenGuide({
  home,
  busy = false,
  fill = false,
  resumable = true,
}: {
  /** 막힘 판과 같은 '홈': 단추(회화 · 세션 틀) 또는 링크. */
  home: StuckHome;
  busy?: boolean;
  /** 큰 판 안을 채우고 가운데에 놓는다(막힘 판의 fill 과 같음 — 세션 틀). */
  fill?: boolean;
  /** 다시 열면 이어서 할 수 있는 수업인가. 거짓이면 그 문장만 빠진다(참여 완료 뒤의 회화 — '홈'에서 수업이 닫힘). */
  resumable?: boolean;
}) {
  return (
    <div
      data-mic-reopen=""
      data-stuck-fill={fill ? "" : undefined}
      className={cn(
        "flex flex-col items-center gap-6",
        fill && "flex-1 justify-center gap-8",
      )}
    >
      <div
        role="status"
        className="flex flex-col items-center gap-3 text-center"
      >
        <p className="font-heading text-[28px] leading-snug">
          {MIC_REOPEN_TEXT.title}
        </p>
        <p className={CHILD_SIZE.guide}>
          {resumable
            ? `${MIC_REOPEN_TEXT.body} ${MIC_REOPEN_TEXT.resume}`
            : MIC_REOPEN_TEXT.body}
        </p>
      </div>
      {"href" in home ? (
        <BigLink href={home.href}>{MIC_BLOCKED_TEXT.home}</BigLink>
      ) : (
        <BigButton disabled={busy} onClick={home.onClick}>
          {MIC_BLOCKED_TEXT.home}
        </BigButton>
      )}
    </div>
  );
}
