// 선생님이 내어 준 말(LiveView.offers, 13절 C325). 아이가 한 번 눌러 보내는 짧은 말이다.
// 선생님의 말이 화면에 다 나온 뒤에만 보인다. 말이 나오는 동안의 화면은 내어 준 말이 없는 차례와 같다.
// 가로에서는 말풍선 바로 뒤에 이어져 함께 굴러가고, 세로와 휴대폰에서는 선생님 자리 아래의 제 줄에 놓인다.
import {
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
import type { LiveView } from "@/core/tutor/reading/contract";
import { isJustSwapped } from "./close-slip";
import { GAP } from "./voice/follow-reading";
import { useSpeech } from "./voice/speech";

/** 지금 보일 내어 준 말. 아이의 차례에만 있고, 선생님의 말이 나오는 동안과 보내는 동안, 끝내기를 고르는 동안, 쓰기 칸을 연 동안, 쓰기 종이에 내지 않은 글이 있는 동안에는 없다. */
export const offersOn = ({
  view: { phase, offers = [] },
  isSaid,
  isSending,
  isTalkOpen,
  isClosing,
  isWriting,
}: {
  view: Pick<LiveView, "phase" | "offers">;
  /** 선생님의 이번 말이 화면에 한 번 다 나왔는가. '끝까지 보기'로 편 것도 든다. 소리가 끝났는지는 보지 않는다. */
  isSaid: boolean;
  isSending: boolean;
  isTalkOpen: boolean;
  /** 끝내기를 고르는 쪽지가 펴졌거나, 선생님의 말이 끝나면 펴질 차례인가. */
  isClosing: boolean;
  /** 아직 내지 않은 쓰기 종이에 글이 있는가. 내어 준 말로 종이가 바뀌면 그 글이 사라진다. */
  isWriting: boolean;
}): string[] =>
  phase === "child" &&
  isSaid &&
  !isSending &&
  !isTalkOpen &&
  !isClosing &&
  !isWriting
    ? offers
    : [];

/** 말풍선이 마지막 줄까지 내려와 있는가. 아이가 앞의 말로 굴려 두었으면 아니다. */
function isAtLastLine(talk: Element) {
  const line = talk.querySelector(".bubble-text")?.lastElementChild;
  return (
    !line ||
    line.getBoundingClientRect().top < talk.getBoundingClientRect().bottom
  );
}

/** 굴린 것과 옮겨 가는 움직임(시안의 useFlip)을 뺀 제자리의 높이. 쓰기 칸을 접은 직후에는 말풍선이 아직 옮겨 가는 중이다. */
function placeOf(node: HTMLElement) {
  let top = 0;
  for (let at: Element | null = node; at instanceof HTMLElement; ) {
    top += at.offsetTop;
    at = at.offsetParent;
  }
  return top;
}

/**
 * 가로에서 말풍선 뒤에 놓인 내어 준 말로 굴린다. 단추가 나타난 때(쓰기 칸이나 쪽지를 접어 다시 나타난 때도 든다)와, 소리가 말을 읽기를 그친 때다.
 * 소리가 말을 끝까지 읽었으면 단추가 다 보이는 맨 아래까지, 아니면 글이 유일한 길이므로 마지막 말의 첫 줄이 남는 데까지만 굴린다.
 * 시안은 말이 다 나온 때에 맨 아래로 굴린다. 부모(교실)의 effect 는 그 뒤에 돌므로, 교실에서 불러 이쪽이 앞서게 한다.
 */
export function useOffersInView(
  root: RefObject<HTMLElement | null>,
  {
    isShown,
    line,
    isRead,
  }: {
    isShown: boolean;
    /** 지금 소리로 읽는 줄(useReadingLine). 읽는 동안에는 그 줄이 앞선다(useFollowReading). */
    line: number | null;
    /** 소리가 이번 말을 끝까지 읽은 적이 있는가. */
    isRead: () => boolean;
  },
) {
  const { playing } = useSpeech();
  const was = useRef({ isShown: false, playing });
  useEffect(() => {
    const before = was.current;
    was.current = { isShown, playing };
    const talk = root.current
      ?.querySelector(".talk .offers")
      ?.closest<HTMLElement>(".talk");
    if (!isShown || !talk) return;
    const isNew = !before.isShown && line === null;
    const isOver = playing === null && before.playing?.startsWith("say:");
    if (!isNew && !(isOver && isAtLastLine(talk))) return;
    const last = talk.querySelector<HTMLElement>(".bubble-text > :last-child");
    talk.scrollTop =
      last && !isRead()
        ? placeOf(last) - placeOf(talk) - GAP
        : talk.scrollHeight;
  });
}

export function Offers({
  offers,
  onPick,
}: {
  offers: readonly string[];
  onPick: (text: string) => void;
}) {
  const title = useId();
  /** 단추가 나타난 때. 종이를 누르려던 손이 방금 놓인 단추에 닿을 수 있어, 바로 뒤의 누름은 보내지 않는다. */
  const shownAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    shownAt.current = performance.now();
  }, []);
  return (
    <section className="offers" aria-labelledby={title}>
      <p id={title}>눌러서 선생님께 보내요</p>
      {offers.map((text) => (
        <button
          key={text}
          type="button"
          className="offer"
          onClick={() => {
            if (!isJustSwapped(shownAt.current, performance.now()))
              onPick(text);
          }}
        >
          {text}
        </button>
      ))}
    </section>
  );
}
