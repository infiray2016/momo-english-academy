import { useState } from "react";
import { TEACHER_TEXT } from "@/core/teacher/name";
import type { LivePending } from "@/core/tutor/reading/contract";
import { useLeave } from "./leave";

const WHY_KO: Record<NonNullable<LivePending["why"]>, string> = {
  cancelled: "선생님의 대답을 그만 기다렸어요.",
  failed: "선생님이 대답하지 못했어요.",
  invalid: "선생님 대답이 제대로 오지 않았어요.",
  restarted: "수업이 잠깐 끊겨서 선생님의 대답을 받지 못했어요.",
};
const STATE_KO = {
  slow: "조금 오래 걸리고 있어요",
  retrying: "선생님께 다시 물어보고 있어요",
} as const;

/** 선생님의 응답을 기다리는 줄. 앱의 상태 글이고 선생님의 말이 아니다. */
export function WaitingLine({
  pending,
  isTalking,
  isLocked,
  onStop,
}: {
  /** 아직 서버가 받았다는 답이 없으면 null. */
  pending: LivePending | null;
  /** 선생님의 첫 말이 이미 왔는가. */
  isTalking: boolean;
  isLocked: boolean;
  onStop: () => void;
}) {
  const state = pending?.state ?? "waiting";
  const canStop =
    pending !== null &&
    (state === "slow" ||
      (state === "retrying" && pending.elapsedMs > pending.slowAfterMs));
  return (
    <div className={`waiting ${canStop ? "can-stop" : ""}`}>
      <p role="status">
        {state !== "waiting"
          ? STATE_KO[state]
          : isTalking
            ? "다음을 준비하고 있어요"
            : "선생님이 보고 있어요"}
        <span className="dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </p>
      {canStop ? (
        <button
          type="button"
          className="plain-button"
          disabled={isLocked}
          onClick={onStop}
        >
          그만 기다리기
        </button>
      ) : null}
    </div>
  );
}

/** 선생님의 응답을 받지 못했을 때 아이가 고르는 쪽지. */
export function StalledNote({
  pending,
  restingName,
  isLocked,
  onRetry,
  onSkip,
  onEnd,
}: {
  pending: LivePending;
  /** 지금 AI 가 쉬는 중이면 쉬는 안내에 적을 선생님의 이름, 아니면 null. */
  restingName: string | null;
  isLocked: boolean;
  onRetry: () => void;
  onSkip: () => void;
  onEnd: () => void;
}) {
  const { home } = useLeave();
  const [isAsking, setIsAsking] = useState(false);
  const { why, canRetry } = pending;
  return (
    <section className="stalled" aria-label="선생님의 대답을 받지 못했을 때">
      {isAsking ? (
        <p role="status">
          <b>수업을 끝낼까요?</b>
        </p>
      ) : (
        <p role="status">
          <b>{WHY_KO[why ?? "failed"]}</b>
          <span>내가 낸 것은 그대로 남아 있어요.</span>
          {restingName === null ? null : (
            <span>{TEACHER_TEXT.aiRest(restingName)}</span>
          )}
        </p>
      )}
      {isAsking ? (
        <div className="stalled-ways">
          <button
            type="button"
            className="plain-button"
            disabled={isLocked}
            onClick={onEnd}
          >
            네, 끝내기
          </button>
          <button
            type="button"
            className="plain-button"
            disabled={isLocked}
            onClick={() => setIsAsking(false)}
          >
            아니요
          </button>
        </div>
      ) : (
        <div className="stalled-ways">
          {canRetry ? (
            <button
              type="button"
              className="ink"
              disabled={isLocked}
              onClick={onRetry}
            >
              다시 물어보기
            </button>
          ) : null}
          <button
            type="button"
            className={canRetry ? "plain-button" : "ink"}
            disabled={isLocked}
            onClick={onSkip}
          >
            그냥 이어서 하기
          </button>
          {restingName === null ? null : (
            <button type="button" className="plain-button" onClick={home}>
              홈
            </button>
          )}
          <button
            type="button"
            className="stalled-end"
            disabled={isLocked}
            onClick={() => setIsAsking(true)}
          >
            수업 끝내기
          </button>
        </div>
      )}
    </section>
  );
}
