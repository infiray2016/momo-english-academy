"use client";

// 처음 마이크를 쓰는 기기의 안내와 확인(13절 C364): 아직 마이크를 확인하지 않은 브라우저에서는 단추를 누르면 허용 창이 뜨고, 한마디를 해서
// 소리가 실제로 들어와야 '잘 돼요'가 된다. 첫 실행 · 단계 찾기 · '다시 해 볼래요'에서 이미 확인한 브라우저에서는 안내만 보인다. 소리가 들리지
// 않은 것은 막지 않는다(조용한 곳에서도 시작할 수 있게). 녹음하지 않는다.
import { useState } from "react";
import { CHILD_SIZE } from "@/components/activities/common";
import { BigButton, SmallButton } from "@/components/board/board";
import { MicHelpLines } from "@/components/session/mic-blocked";
import { SPEAKING_TEXT } from "@/components/session/speaking";
import { MIC_BLOCKED_TEXT } from "@/components/session/stuck-buttons";
import { markMicWorking, micChecked } from "@/lib/mic-state";
import { MIC_CHECK_INTERRUPTED_PREFIX } from "@/lib/speech/browser";
import type { MicrophoneCheck, SpeechPort } from "@/lib/speech/types";
import { cn } from "@/lib/utils";

export const MIC_NOTICE_TEXT = {
  guide: "묻는 창이 나오면 '허용'을 누르고, 아무 말이나 한마디 해 주세요",
  start: "마이크 켜기",
  ok: "마이크가 잘 돼요!",
  go: "시작해요",
  notHeard: "소리가 안 들렸어요. 한 번 더 해 볼까요?",
  notWorking: "마이크가 잘 안 돼요. 한 번 더 해 볼까요?",
  skip: "그냥 시작할래요",
} as const;

/** ask 묻기 전 · checking 듣는 중 · ok 소리가 들어옴 · not-heard 소리가 없음 · not-working 인터넷은 되는데 음성 인식이 연결되지 않음 · offline 인터넷 끊김. */
export type MicNoticePhase =
  | "ask"
  | "checking"
  | "ok"
  | "not-heard"
  | "not-working"
  | "offline";

/** 확인 한 번 뒤의 화면(순수). blocked 는 이 화면을 떠나 막힘 판으로 간다. */
export function micNoticeNextOf(
  check: MicrophoneCheck,
  online: boolean,
): Exclude<MicNoticePhase, "checking"> | "blocked" {
  if (check.ok) return "ok";
  // 화면을 떠나거나 선생님 말이 끼어든 끊김은 실패가 아니다
  if (check.code.startsWith(MIC_CHECK_INTERRUPTED_PREFIX)) return "ask";
  if (check.group === "mic-unavailable") return "blocked";
  if (check.group !== "network") return "not-heard";
  // 인터넷이 되는데 network 로 끝나면 그 브라우저의 음성 인식이 연결되지 않는 것이다
  return online ? "not-working" : "offline";
}

export function MicNotice({
  speech,
  onOk,
  onUnavailable,
}: {
  speech: SpeechPort | undefined;
  /** 안내를 지났다. 누름 처리 안에서 부른다(iPad 의 소리 잠금). */
  onOk: () => void;
  /** 마이크를 쓸 수 없다(허용하지 않음 · 받아쓰기 꺼짐 등). */
  onUnavailable: (code: string) => void;
}) {
  const [phase, setPhase] = useState<MicNoticePhase | "checked">(() =>
    micChecked() ? "checked" : "ask",
  );

  async function check() {
    if (!speech || phase === "checking") return;
    // 누름 처리 안에서 인식 객체를 시작한다(iPad Safari — await 전에 start 까지 부른다)
    speech.unlockFromGesture();
    setPhase("checking");
    const result = await speech.checkMicrophone().catch(
      (): MicrophoneCheck => ({
        ok: false,
        code: "start-failed",
        group: "retry",
      }),
    );
    const next = micNoticeNextOf(result, navigator.onLine);
    if (next === "blocked") {
      onUnavailable(result.ok ? "" : result.code);
      return;
    }
    if (next === "ok") markMicWorking();
    setPhase(next);
  }

  const line = {
    checked: SPEAKING_TEXT.micNotice,
    ask: SPEAKING_TEXT.micNotice,
    checking: MIC_BLOCKED_TEXT.retrySpeak,
    ok: MIC_NOTICE_TEXT.ok,
    "not-heard": MIC_NOTICE_TEXT.notHeard,
    "not-working": MIC_NOTICE_TEXT.notWorking,
    offline: SPEAKING_TEXT.offline,
  }[phase];
  const failed = phase === "not-heard" || phase === "not-working";
  return (
    <div
      data-mic-notice={phase}
      className="flex flex-col items-center gap-8 py-6"
    >
      <p
        role="status"
        className="break-keep text-center font-heading text-[28px] leading-snug"
      >
        {line}
      </p>
      {phase === "ask" ? (
        <p className={cn("break-keep text-center", CHILD_SIZE.guide)}>
          {MIC_NOTICE_TEXT.guide}
        </p>
      ) : null}
      {/* 음성 인식이 되는 것으로 알려지지 않은 브라우저면 되는 브라우저도 알린다 */}
      {failed ? <MicHelpLines kind="stalled" /> : null}
      {phase === "checked" ? (
        <BigButton onClick={onOk}>{SPEAKING_TEXT.micOk}</BigButton>
      ) : phase === "ok" ? (
        <BigButton onClick={onOk}>{MIC_NOTICE_TEXT.go}</BigButton>
      ) : (
        <BigButton
          data-mic-check=""
          disabled={!speech || phase === "checking"}
          onClick={() => void check()}
        >
          {phase === "ask" || phase === "checking"
            ? MIC_NOTICE_TEXT.start
            : MIC_BLOCKED_TEXT.retry}
        </BigButton>
      )}
      {failed || phase === "offline" ? (
        <SmallButton onClick={onOk}>{MIC_NOTICE_TEXT.skip}</SmallButton>
      ) : null}
    </div>
  );
}
