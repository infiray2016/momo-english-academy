import { type RefObject, useId, useLayoutEffect, useRef } from "react";
import type { LiveView } from "@/core/tutor/reading/contract";

/** 아이가 이 차례(closeTurnOf)에 쪽지를 펴거나 접은 것. 차례가 바뀌면 지난 것이 된다. 화면을 새로 열면 잊는다. isEarly 는 선생님의 응답을 기다리는 동안 편 것이다. */
export type CloseChoice = { turn: number; isOpen: boolean; isEarly?: boolean };
/** 쪽지가 속한 차례. 선생님의 응답을 기다리는 동안에는 그 응답이 올 차례라서, 응답이 와도 펴 둔 쪽지가 남는다. */
export const closeTurnOf = ({
  phase,
  turn,
}: Pick<LiveView, "phase" | "turn">) => (phase === "teacher" ? turn + 1 : turn);
/** 아이가 쪽지를 펴거나 접은 것을 적는다. 기다리는 동안 접은 것은 적지 않는다(적어 두면 그 응답으로 선생님이 마치자고 해도 쪽지가 펴지지 않는다). */
export function closeChoiceOf(
  view: Pick<LiveView, "phase" | "turn">,
  isOpen: boolean,
): CloseChoice | null {
  const isEarly = view.phase === "teacher";
  return isOpen || !isEarly
    ? { turn: closeTurnOf(view), isOpen, isEarly }
    : null;
}
/** 단추가 바뀌거나 새로 놓인 뒤 이만큼(ms)은 누름을 받지 않는다. 앞에 있던 것을 누르려던 손이 '여기서 끝낼래요'나 내어 준 말(offers.tsx)에 닿을 수 있다. */
const SWAP_GUARD_MS = 400;
export const isJustSwapped = (swappedAt: number | null, now: number) =>
  swappedAt !== null && now - swappedAt < SWAP_GUARD_MS;
/**
 * asked: 아이가 '그만할래요'를 눌러 폈다 · offered: 선생님이 마치자고 해서 저절로 펴졌다(아이가 먼저 그만하자고 한 때도 있어, 글은 누구의 뜻인지 말하지 않는다)
 * coming: 선생님의 말이 다 보이면 펴진다
 */
export type CloseState = "asked" | "offered" | "coming";

/** 끝내기를 고르는 쪽지의 상태. 접혀 있거나, 응답을 받지 못한 차례이거나, 끝난 수업이면 null. */
export function closeStateOf(
  view: Pick<LiveView, "phase" | "turn" | "closeOffer" | "trail">,
  choice: CloseChoice | null,
  isSaid: boolean,
): CloseState | null {
  const { phase, closeOffer } = view;
  const mine = choice?.turn === closeTurnOf(view) ? choice : null;
  // 선생님의 응답을 기다리는 동안에는 아이가 눌러 편 쪽지만 있다
  if (phase === "teacher") return mine?.isOpen ? "asked" : null;
  if (phase !== "child") return null;
  // 기다리며 펴 둔 쪽지는 그 응답이 왔을 때에만 남는다. 응답을 받지 못하고 넘어온 차례에서는 잊는다
  const isUnanswered = (view.trail.at(-1)?.noReply ?? null) !== null;
  const kept = mine?.isEarly && isUnanswered ? null : mine;
  if (kept) return kept.isOpen ? "asked" : null;
  if (!closeOffer) return null;
  return isSaid ? "offered" : "coming";
}

/**
 * 이어서 할 것이 있는가: 앱이 지키는 하던 활동, 아직 하지 않은 책상, 답이나 글을 냈지만 앱이 맞았다고 표시하지 않은 책상.
 * 틀린 답, 낸 글, 앱이 맞고 틀림을 정하지 않는 만든 활동은 종이의 단추로 다시 낼 수 있다. 다 본 종이와 맞힌 활동은 끝난 것이다.
 * 다만 선생님이 마치자고 하지 않았고 '계속해요'로 넘길 수 있는 종이이면, 선생님이 가르치는 중이라 이어서 할 것이 있다.
 */
export function canGoOn({
  desk,
  kept,
  trail,
  closeOffer,
}: Pick<LiveView, "desk" | "kept" | "trail" | "closeOffer">): boolean {
  if (kept.length > 0) return true;
  if (!desk) return false;
  if (!desk.done || (desk.canPass && !closeOffer)) return true;
  const last = trail.findLast(
    (s) =>
      s.desk.id === desk.id &&
      (s.given.kind === "answer" || s.given.kind === "write"),
  );
  return last !== undefined && last.mark !== "right";
}

/** 위의 얇은 줄 끝에 놓이는 단추. 선생님의 응답을 기다리는 동안에도 누를 수 있고, 낸 것이 서버에 닿기 전의 짧은 사이에만 잠긴다. */
export type CloseSwitch = {
  isOpen: boolean;
  isLocked: boolean;
  toggle: () => void;
  ref: RefObject<HTMLButtonElement | null>;
};
export const CloseButton = ({ isOpen, isLocked, toggle, ref }: CloseSwitch) => (
  <button
    ref={ref}
    type="button"
    className="close-button"
    aria-expanded={isOpen}
    disabled={isLocked}
    onClick={toggle}
  >
    그만할래요
  </button>
);

/**
 * 아이가 고르는 쪽지. 기본 수업을 마치기 전에는 더 묻기 · 이어서 하기 · 끝내기이고, 마친 뒤에는 문제 더 풀기 · 질문하기 · 끝내기다(13절 C333).
 * 선생님의 응답을 기다리는 동안에는 기다리기와 끝내기만 있다.
 */
export function CloseSlip({
  isOffered,
  isTeacherTurn,
  isAfter = false,
  hasMore,
  isLocked,
  onMore = null,
  onAsk,
  onGoOn,
  onEnd,
}: {
  /** 선생님이 마치자고 해서 저절로 펴졌는가. */
  isOffered: boolean;
  /** 선생님의 응답을 기다리는 동안인가. 끝내기는 그 응답을 기다리지 않는다. */
  isTeacherTurn: boolean;
  /** 기본 수업을 마친 뒤인가. */
  isAfter?: boolean;
  /** 이어서 할 것이 있는가. */
  hasMore: boolean;
  isLocked: boolean;
  /** 마친 뒤에 문제를 더 푼다. 부모님이 허용하지 않았거나 낼 문제가 남지 않았으면 null 이고, 그때는 단추가 없다. */
  onMore?: (() => void) | null;
  onAsk: () => void;
  onGoOn: () => void;
  onEnd: () => void;
}) {
  const root = useRef<HTMLElement>(null);
  const title = useId();
  const isDone = isAfter && !isTeacherTurn;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 기다리던 응답이 오면 고를 것이 바뀐다. 그때에도 초점을 쪽지에 다시 둔다
  useLayoutEffect(() => {
    // 저절로 펴질 때 글을 쓰는 중이면 초점을 뺏지 않는다(자판이 내려가고 조합하던 글자가 끊긴다)
    const isTyping = document.activeElement instanceof HTMLTextAreaElement;
    if (!isOffered || !isTyping) root.current?.focus({ preventScroll: true });
  }, [isOffered, isTeacherTurn]);
  return (
    <section
      ref={root}
      className="stalled close-slip"
      tabIndex={-1}
      aria-labelledby={title}
    >
      <p id={title}>
        <b>
          {isDone
            ? "이제 무엇을 할까요?"
            : isOffered
              ? "여기서 마칠까요?"
              : "어떻게 할까요?"}
        </b>
      </p>
      {/* 마친 뒤의 셋은 크기와 무게가 같다. 끝내는 쪽을 작게 그리면 더 하라고 권하는 모양이 된다 */}
      <div className={`stalled-ways ${isDone ? "after-ways" : ""}`}>
        {isDone && onMore ? (
          <button
            type="button"
            className="plain-button"
            disabled={isLocked}
            onClick={onMore}
          >
            문제 더 풀래요
          </button>
        ) : null}
        {isTeacherTurn ? (
          <button
            type="button"
            className="plain-button"
            disabled={isLocked}
            onClick={onGoOn}
          >
            선생님 말을 기다릴래요
          </button>
        ) : (
          <>
            <button
              type="button"
              className="plain-button"
              disabled={isLocked}
              onClick={onAsk}
            >
              {isDone ? "선생님께 질문할래요" : "더 물어볼래요"}
            </button>
            {hasMore && !isDone ? (
              <button
                type="button"
                className="plain-button"
                disabled={isLocked}
                onClick={onGoOn}
              >
                하던 것 이어서 할래요
              </button>
            ) : null}
          </>
        )}
        <button
          type="button"
          className="plain-button"
          disabled={isLocked}
          onClick={onEnd}
        >
          여기서 끝낼래요
        </button>
      </div>
      {isDone && hasMore ? (
        <button
          type="button"
          className="after-go-on"
          disabled={isLocked}
          onClick={onGoOn}
        >
          하던 것 이어서 할래요
        </button>
      ) : null}
    </section>
  );
}
