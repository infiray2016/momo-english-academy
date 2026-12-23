"use client";

// 수업 안 한국어로 묻기의 곁 말풍선(spec 판 3 설계 2 '선생님의 답' · '답의 소리' · '소리가 안 났을 때', 13절 C226 — B1 '한국어 도움' 딱지).
// 지금 질문 턴 아래에 아이의 한국어 질문(아이 말풍선, 한국어 글꼴)과 선생님의 한국어 답(선생님 말풍선 꼴 + 딱지)을 붙인다. 한국어 답은 글만이고
// 읽지 않는다. 가르친 표현은 모든 단계에서 영어 글(24px)과 그 바로 아래 한국어 뜻(20px)으로 함께 보인다(C266 — 뜻이 비면 영어만). 1~3단계는 그
// 오른쪽(좁으면 아래)에 한글 글이 보이는 단추 '알려 준 말 듣기'를 두고, 4단계부터는 스피커 그림이 붙은 영어 글 · 뜻 묶음을 누르면 다시 읽는다.
// 1~3단계 표현 답을 들려주지 못하면 '소리가 안 나왔어요. 다시 들어 봐요'와 큰 '알려 준 말 듣기', 다시도 못 들려주면 무음 모드 줄과 작은 '다음'
// (저절로 넘기지 않는다, 7절 '들려주지 못함'). 말풍선 자체를 누르는 동작은 두지 않는다 — 1~3단계는 '알려 준 말 듣기' 단추 하나로 다시 듣는다(컨트롤러
// 판정 b5-fix1, 코드 검토 rev-b5a M-2). 1~3단계의 옛 행(소리로만 준 때)은 글 없이 그 단추만 둔다. 쉬는 동안(아이 차례가
// 아직 열리지 않음)은 그 단추가 꺼져 있다.
import { Volume2 } from "lucide-react";
import type { ReactNode } from "react";
import { CHILD_SIZE } from "@/components/activities/common";
import { BigButton, FOCUS_RING, SmallButton } from "@/components/board/board";
import {
  SOUND_RETRY_TEXT,
  type SoundRetryStep,
} from "@/components/session/sound-retry";
import { fillName } from "@/core/ai/mask";
import type { KoTaughtText } from "@/core/conversation/ko-ask";
import { cn } from "@/lib/utils";
import { SilentModeNote } from "./silent-mode-note";
import { BUBBLE_CLASS } from "./tori";

export const KO_HELP_TEXT = {
  /** B1 딱지(plan '옮겨 적는 문구' 도움 말풍선의 표지 — 요청자가 고른 표본의 글, 색은 화면 검토에서 굳힘). */
  badge: "한국어 도움",
  /** 1~3단계 표현 답의 듣기 단추(한글 글이 보이는 단추 — 접근 이름만이 아니다). */
  replayTaught: "알려 준 말 듣기",
  /** 가르친 표현을 눌러 다시 듣는 것(4단계부터의 영어 글 · 지난 도움 말풍선)의 접근 이름 끝에 붙는 말. */
  replayAgain: "다시 듣기",
} as const;

/** 곁 말풍선 하나의 화면 값(틀이 응답의 help 와 소리 결과로 짓는다). 가르친 표현 글과 한국어 뜻은 ko-ask koTaughtTextOf 가 정한다. */
export type KoHelpExchange = KoTaughtText & {
  /** 열쇠(턴 번호 · 순번). */
  key: string;
  question: string;
  /** 선생님의 한국어 답(빈 글이면 답이 빈 행 — 이어 하기로 되살린, 호출 중에 끊긴 질문 — 이라 물은 말만 그린다, 정본 03 대화 기록). */
  sayKo: string;
  /** 1~3단계 표현 답('알려 준 말 듣기' 단추로 다시 듣는다 — 4단계부터는 영어 글 · 뜻 묶음을 누른다). */
  listenButton: boolean;
  /** 1~3단계 표현 답의 들려주지 못함 안내(SoundRetryStep). */
  retry: SoundRetryStep;
};

/**
 * 1~3단계 '알려 준 말 듣기' 알약 단추(한글 글이 보이는 단추). 곁 말풍선 안과, 되묻는 차례 뒤 이어받은 차례(묶음 5-나 — 끝 줄 lesson.koCarry)에서
 * 같은 꼴로 쓴다.
 */
function KoReplayButton({
  disabled,
  onReplay,
}: {
  disabled: boolean;
  onReplay: () => void;
}) {
  return (
    <button
      type="button"
      data-ko-replay=""
      disabled={disabled}
      onClick={onReplay}
      className={cn(
        FOCUS_RING,
        CHILD_SIZE.target,
        // 꺼진 꼴은 공용 단추와 같은 옅은 값(board.tsx — C226 보완 2 (4))
        "inline-flex items-center gap-2 rounded-full border-2 border-ink bg-paper px-5 font-heading text-[22px] disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
      )}
    >
      <Volume2 aria-hidden className="size-6" />
      {KO_HELP_TEXT.replayTaught}
    </button>
  );
}

/**
 * 가르친 표현 글과 바로 아래 한국어 뜻(사이 4px 의 한 묶음 — 곁 말풍선 · 이어받은 차례 · 대화 기록이 같은 꼴). 뜻이 비면 영어만, 글이 없으면 그리지
 * 않는다. 누르는 것(4단계부터의 단추 · 지난 도움 말풍선) 안에서는 replay 를 켜서 스피커 그림과 접근 이름 '다시 듣기'를 붙인다. 단추 안에도 들어가므로
 * span 만 쓴다.
 */
export function KoTaughtLines({
  shownEn,
  shownKo,
  englishName,
  replay = false,
  past = false,
}: KoTaughtText & {
  englishName: string;
  replay?: boolean;
  /** 대화 기록의 지난 도움인가(표지 속성만 다르다). */
  past?: boolean;
}) {
  if (!shownEn) return null;
  const lines = (
    <span className="flex flex-col gap-1">
      <span
        lang="en"
        {...(past ? { "data-ko-log-taught": "" } : { "data-ko-taught": "" })}
        className={cn(CHILD_SIZE.english, "block font-en font-bold")}
      >
        {fillName(shownEn, englishName)}
      </span>
      {shownKo ? (
        <span
          lang="ko"
          data-ko-taught-ko=""
          className={cn(CHILD_SIZE.guide, "block")}
        >
          {fillName(shownKo, englishName)}
        </span>
      ) : null}
    </span>
  );
  return replay ? (
    <span className="flex items-start gap-3">
      <Volume2 aria-hidden className="mt-1 size-6 shrink-0" />
      {lines}
      <span className="sr-only">{KO_HELP_TEXT.replayAgain}</span>
    </span>
  ) : (
    lines
  );
}

/**
 * 1~3단계의 가르친 표현 한 줄: 영어 글 · 뜻과 그 오른쪽의 듣기 단추(가로에서 선생님의 지금 질문이 칸 위로 밀리지 않게 높이를 줄임 — C266 고침 1).
 * 글이 길어 자리가 없으면 단추가 아래로 내려간다. 옛 행(글 없음)은 단추만이다.
 */
function KoTaughtRow({
  taught,
  englishName,
  children,
}: {
  taught: KoTaughtText;
  englishName: string;
  children?: ReactNode;
}) {
  return (
    <div data-ko-row="" className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <KoTaughtLines
        shownEn={taught.shownEn}
        shownKo={taught.shownKo}
        englishName={englishName}
      />
      {children}
    </div>
  );
}

/** 되묻는 차례 뒤 이어받은 차례에 다시 두는 도움 하나(1~3단계): 가르친 표현 글 · 한국어 뜻과 '알려 준 말 듣기'(옛 행은 단추만). */
export function KoCarryHelp({
  sound,
  englishName,
  disabled,
  onReplay,
}: {
  sound: KoTaughtText;
  englishName: string;
  disabled: boolean;
  onReplay: () => void;
}) {
  const row = (
    <KoTaughtRow taught={sound} englishName={englishName}>
      <KoReplayButton disabled={disabled} onReplay={onReplay} />
    </KoTaughtRow>
  );
  return sound.shownEn ? (
    <div className={cn(BUBBLE_CLASS, "self-start")}>{row}</div>
  ) : (
    row
  );
}

export function KoHelpBubble({
  exchange,
  englishName,
  /** 아이 차례가 열려 있어 누를 수 있는가(쉬는 동안 · 듣는 동안 · 차례가 지난 뒤는 거짓). */
  canReplay,
  onReplay,
  onNext,
}: {
  exchange: KoHelpExchange;
  englishName: string;
  canReplay: boolean;
  onReplay: () => void;
  onNext: () => void;
}) {
  const replayButton = (big: boolean) =>
    big ? (
      <BigButton
        data-ko-replay=""
        data-retry-size="big"
        disabled={!canReplay}
        onClick={onReplay}
      >
        <Volume2 aria-hidden className="size-6" />
        {KO_HELP_TEXT.replayTaught}
      </BigButton>
    ) : (
      <KoReplayButton disabled={!canReplay} onReplay={onReplay} />
    );
  return (
    // 가로는 기록 칸이 낮아 위아래 사이 · 여백을 줄인다(선생님의 지금 질문이 칸 위로 밀리지 않게 — C266 고침 1)
    // 위 여백은 아이 질문이 바로 위 말풍선에 맞닿지 않게 한다(화면 검토 M-3)
    <div
      data-ko-exchange=""
      className="mt-3 flex flex-col gap-3 landscape:gap-1"
    >
      <p
        lang="ko"
        data-ko-question=""
        className="self-end rounded-[18px_4px_18px_18px] border-[3px] border-ink bg-postit-reading px-5 py-3 font-heading text-2xl landscape:py-2"
      >
        {fillName(exchange.question, englishName)}
      </p>
      {exchange.sayKo.trim() === "" ? null : (
        <div data-ko-help="" className="relative self-start pt-4.5">
          {/* B1 딱지: 말풍선 위 테두리에 걸친 '한국어 도움'(글로 밝힘 — 색만으로 가르지 않는다). 글은 아이용 20px(4절 · C226 보완 2 (2)) — 딱지 높이
              36px 의 절반(pt-4.5)이 말풍선 위로 나오고, 말풍선 위 안쪽 여백(pt-6)이 딱지 아래를 비운다 */}
          <span
            data-ko-badge=""
            className="absolute top-0 left-4 rounded-full border-2 border-ink bg-tape-3 px-3 py-0.5 font-heading text-xl"
          >
            {KO_HELP_TEXT.badge}
          </span>
          <div className={cn(BUBBLE_CLASS, "pt-6 landscape:pb-3")}>
            <p lang="ko" data-ko-say="" className={CHILD_SIZE.guide}>
              {fillName(exchange.sayKo, englishName)}
            </p>
            {exchange.listenButton ? (
              <KoTaughtRow taught={exchange} englishName={englishName}>
                {exchange.retry === "none" ? replayButton(false) : null}
              </KoTaughtRow>
            ) : exchange.shownEn ? (
              <button
                type="button"
                data-ko-taught-replay=""
                disabled={!canReplay}
                onClick={onReplay}
                // 누르는 곳 56px 이상(4절 · C226 보완 2 (7)). 영어 글과 뜻이 한 단추다(C266 고침 1)
                className={cn(
                  FOCUS_RING,
                  CHILD_SIZE.target,
                  "inline-flex items-center self-start text-left",
                )}
              >
                <KoTaughtLines
                  shownEn={exchange.shownEn}
                  shownKo={exchange.shownKo}
                  englishName={englishName}
                  replay
                />
              </button>
            ) : null}
          </div>
        </div>
      )}
      {exchange.listenButton && exchange.retry !== "none" ? (
        <div
          data-ko-retry={exchange.retry}
          className="flex flex-col gap-2 px-2"
        >
          <p role="status" className={CHILD_SIZE.guide}>
            {SOUND_RETRY_TEXT.notice}
          </p>
          {exchange.retry !== "retry" ? <SilentModeNote /> : null}
          <div className="flex flex-wrap items-center gap-3">
            {replayButton(true)}
            {exchange.retry === "next" ? (
              <SmallButton data-ko-next="" onClick={onNext}>
                {SOUND_RETRY_TEXT.next}
              </SmallButton>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
