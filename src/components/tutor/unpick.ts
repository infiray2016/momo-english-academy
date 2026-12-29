// 고르거나 펴 둔 것을 도로 접는 길(13절 C350 · C351). 긴 글의 종이(passage.ts)에서만 쓴다.

import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useRef,
} from "react";
import type { Story } from "./parts/types";

/** 펴 둔 뜻을 모두 접고, 아이가 눌러 낸 소리를 멈춘다. 뜻의 띠는 시안의 책상이 그려 넣을 것을 바로 줄 수 없으므로 교실이 여기에 둔다. */
export const FoldContext = createContext<() => void>(() => undefined);
export const useFold = () => useContext(FoldContext);

/** 글의 칠 가운데 종이의 값(Paper)에 들지 않는 것. 교실이 정한다. */
export type Paint = {
  /** 글 전체를 읽어 주는 동안 지금 읽는 문장(read-first.ts). 아이가 편 것이 아니다. */
  readingId: string | null;
  /** 읽는 문장의 뜻을 글 아래의 띠에 보이는가('글 전체 듣기'). */
  isCaptioned: boolean;
  /** 이 종이에서 이 차례에 아이가 눌러 본 문장. 접은 뒤에도 남는다(passage.ts 의 isPointOn). */
  touched: readonly string[];
};
export const NO_PAINT: Paint = {
  readingId: null,
  isCaptioned: false,
  touched: [],
};
export const PaintContext = createContext(NO_PAINT);
export const usePaint = () => useContext(PaintContext);

export const wordKeyOf = (word: string) => `word:${word}`;
/** 아이가 글에서 눌러 낸 낱말이나 문장의 소리인가. 선생님의 말과 글 전체 읽기는 아니다. */
export const isTapSound = (
  playing: string | null,
  story: Pick<Story, "sentences"> | null,
): boolean =>
  playing !== null &&
  (playing.startsWith(wordKeyOf("")) ||
    (story?.sentences.some((s) => s.id === playing) ?? false));

/** 누르기 시작하거나 뗀 때와 자리. scroll 은 그때 글이 밀려 있던 길이다. */
export type Touch = { at: number; x: number; y: number; scroll: number };
/** 이만큼 누르고 있었거나(ms, 낱말을 길게 누르는 시간과 같다) 움직였으면(px) 한 번 누른 것이 아니다. */
const HOLD_MS = 450;
const MOVE_PX = 10;
export const touchOf = (
  /** 글이 든 요소. */
  node: Element,
  event: Pick<MouseEvent, "timeStamp" | "clientX" | "clientY">,
): Touch => ({
  at: event.timeStamp,
  x: event.clientX,
  y: event.clientY,
  scroll: node.querySelector(".paper .paper-body")?.scrollTop ?? 0,
});
export const isQuickTap = (from: Touch | null, to: Touch): boolean =>
  from !== null &&
  to.at - from.at < HOLD_MS &&
  Math.hypot(to.x - from.x, to.y - from.y) <= MOVE_PX &&
  Math.abs(to.scroll - from.scroll) <= 1;

/**
 * 같은 자리를 이 안에(ms) 다시 누른 것은 한 번 누른 것의 되풀이로 본다. 빠르게 두 번 누르는 아이가 방금 고르거나 편 것을 잃지 않게 한다.
 * 더 길게 두면 누른 것을 보고 바로 다시 눌러 취소한 것까지 받지 않게 된다. 기기가 '두 번 누르기'로 보는 사이와 비슷하게 둔다.
 */
const TWICE_MS = 350;
/** 누르는 손은 하나이므로 화면 전체에서 마지막에 누른 자리 하나만 둔다. */
let last: { spot: string; at: number } | null = null;
/** 방금 누른 자리를 이어서 또 누른 것인가. 누를 때마다 한 번씩 부른다. */
export function isTwice(spot: string, at: number): boolean {
  const before = last;
  last = { spot, at };
  return before?.spot === spot && at - before.at < TWICE_MS;
}

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
/** 글자의 옆으로 이만큼(px)까지는 그 줄을 누르려던 것으로 본다. 낱말의 누름 자리가 넓어지는 만큼이다(passage.css). */
const BESIDE_PX = 6;
/** 글이 놓인 줄 위인가. 문장의 누름 자리는 글자의 높이뿐이라, 줄과 줄 사이의 틈을 누른 것을 빈 곳으로 세면 고른 것이 뜻하지 않게 풀린다. */
export const isOnRow = (
  rows: readonly Box[],
  /** 줄의 높이. */
  height: number,
  { x, y }: Pick<Touch, "x" | "y">,
): boolean =>
  rows.some(({ left, right, top, bottom }) => {
    const beyond = Math.max(0, (height - (bottom - top)) / 2);
    return (
      x >= left - BESIDE_PX &&
      x <= right + BESIDE_PX &&
      y >= top - beyond &&
      y <= bottom + beyond
    );
  });

/** 빈 곳이 아닌 자리: 누르는 것, 문장, 띠와 물음, 보기와 쓰는 칸의 둘레, 단추 줄. 단추를 조금 빗나간 누름이 고른 것을 풀지 않게 둘레까지 든다. */
const NOT_BLANK =
  "button, a, input, textarea, label, [data-sentence], .margin-words, .question-slip, .answers, .write, .paper-foot";
/** 종이의 빈 곳을 누른 것인가. */
export function isBlankAt(
  target: EventTarget,
  at: Pick<Touch, "x" | "y">,
): boolean {
  if (!(target instanceof Element) || target.closest(NOT_BLANK)) return false;
  const paper = target.closest(".paper");
  if (!paper) return false;
  const passage = paper.querySelector(".passage");
  // 민 글의 줄은 가려진 채 종이의 머리와 같은 자리에 있을 수 있다
  if (!passage || target.closest(".paper-head")) return true;
  const rows = [...passage.querySelectorAll(".band")].flatMap((n) => [
    ...n.getClientRects(),
  ]);
  const height = Number.parseFloat(getComputedStyle(passage).lineHeight);
  return !isOnRow(rows, height, at);
}

/** 책상이 아닌 자리: 종이(그 안의 빈 곳은 isBlankAt 이 본다), 누르는 것, 선생님과 말풍선, 질문 칸, 그 밖에 글이 적힌 것. */
const NOT_DESK =
  ".paper, button, a, input, textarea, label, .who, .said, .bubble, .ask-panel, .offers, .close-slip, .stalled, .kept-slip, .pick-guide, .area-tag, .goal, .now, .past-row, .sound-hint";
/** 종이 밖의 책상을 누른 것인가. */
const isDeskAt = (target: EventTarget | null): boolean =>
  target instanceof Element && !target.closest(NOT_DESK);
/**
 * 누르기 시작한 것. isOnDesk 는 종이 밖에서 시작했는가다.
 * 사파리는 손가락의 누름을 가까운 누를 자리로 옮겨 알리므로, 종이의 가장자리를 스친 것이 종이의 빈 곳을 누른 것으로 온다.
 */
type Press = Touch & { isOnDesk: boolean };
/** 접으려고 누른 Esc 인가. 한글을 짜 맞추는 중의 Esc 는 글 칸의 것이다. */
export const isFoldKey = ({
  key,
  isComposing,
  defaultPrevented,
}: Pick<KeyboardEvent, "key" | "isComposing" | "defaultPrevented">): boolean =>
  key === "Escape" && !isComposing && !defaultPrevented;

/** 종이 밖의 책상을 누르거나 Esc 를 누르면 fold 를 부른다. 접을 것이 없는 화면이면 fold 가 null 이다. 마지막으로 누르기 시작한 때와 자리를 준다. */
export function useDeskFold(
  root: RefObject<HTMLElement | null>,
  fold: (() => void) | null,
): RefObject<Press | null> {
  const from = useRef<Press | null>(null);
  // iPad 사파리는 듣는 것을 직접 둔 요소에서만 누를 수 없는 자리의 누름을 준다. 그래서 문서가 아니라 방에 둔다
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const onDown = (event: PointerEvent) => {
      from.current = {
        ...touchOf(node, event),
        isOnDesk: isDeskAt(event.target),
      };
    };
    const onTap = (event: MouseEvent) => {
      if (!fold || !isDeskAt(event.target)) return;
      if (isQuickTap(from.current, touchOf(node, event))) fold();
    };
    const onKey = (event: KeyboardEvent) => {
      if (isFoldKey(event)) fold?.();
    };
    node.addEventListener("pointerdown", onDown, true);
    node.addEventListener("click", onTap);
    document.addEventListener("keydown", onKey);
    return () => {
      node.removeEventListener("pointerdown", onDown, true);
      node.removeEventListener("click", onTap);
      document.removeEventListener("keydown", onKey);
    };
  });
  return from;
}
