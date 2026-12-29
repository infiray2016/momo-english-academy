// 휴대폰의 문제 종이가 낮을 때 무엇을 밀지 정한다. 한 종이에서 미는 곳은 언제나 하나다.
// 처음 폈을 때 읽을 문장이 온전히 하나는 보이고, 보기와 물음은 종이 밖으로 나가지 않는다. 차례(글 → 물음 → 보기)는 그대로다.
import { type RefObject, useLayoutEffect } from "react";

/**
 * - roomy: 글만 민다(다른 크기와 같다)
 * - tight: 글만 밀되, 글의 제목과 줄 사이의 빈 자리를 접어 문장 하나의 자리를 낸다. 제목은 화면을 읽어 주는 기능에 남는다
 * - whole: 글 · 물음 · 보기를 한 번에 민다. 긴 글(문단으로 이은 글)에서는 물음이 글의 끝까지 밀려나므로 쓰지 않는다
 */
export type Fit = "roomy" | "tight" | "whole";
/** 글 위아래의 빈 자리. tight 의 값은 live.css 와 같다. */
const PAD = { roomy: 12, tight: 4 } as const;
/** '아래에 더 있어요'가 글을 가리는 높이. tight 의 값은 live.css 의 높이와 같다. */
const MORE = { roomy: 34, tight: 24, whole: 34 } as const;
/** 이만큼(px) 넘게 남았으면 아래에 더 있다고 알린다(시안과 같다). */
const MORE_FROM = 20;

/** 물음과 보기를 빼고 글에 남는 높이(room)로 정한다. title: 글의 제목, line: 첫 문장, gap: 그 문장 위아래의 빈 자리, isOnly: 문장이 하나뿐인가, isLong: 문단으로 이은 긴 글인가. */
export function fitOf({
  room,
  title,
  line,
  gap,
  isOnly,
  isLong = false,
}: {
  room: number;
  title: number;
  line: number;
  gap: number;
  isOnly: boolean;
  isLong?: boolean;
}): Fit {
  if (room >= PAD.roomy + title + line + gap + (isOnly ? 0 : MORE.roomy))
    return "roomy";
  return isLong || room >= PAD.tight + line + MORE.tight ? "tight" : "whole";
}

/** 접은 제목과 빈 자리는 잴 수 없어, 펴져 있을 때의 높이를 적어 둔다. */
const titles = new WeakMap<Element, number>();
const gaps = new WeakMap<Element, number>();
const gapOf = (node: Element) => {
  const { paddingTop, paddingBottom } = getComputedStyle(node);
  return Number.parseFloat(paddingTop) + Number.parseFloat(paddingBottom);
};
const heightOf = (node: HTMLElement) => {
  if (node.offsetHeight === 0) return 0;
  const { marginTop, marginBottom } = getComputedStyle(node);
  return (
    node.offsetHeight +
    Number.parseFloat(marginTop) +
    Number.parseFloat(marginBottom)
  );
};

/** seenId: 보여야 하는 문장(선생님이 짚었거나 아이가 고른 것). paperKey 가 바뀌면 새 종이를 본다. */
export function usePaperFit(
  root: RefObject<HTMLElement | null>,
  { paperKey, seenId }: { paperKey: string | null; seenId: string | null },
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: 종이가 바뀌면 재는 요소가 달라진다
  useLayoutEffect(() => {
    const main = root.current?.querySelector<HTMLElement>(
      ".paper.has-question:not(.kind-write) .paper-main",
    );
    const scroll = main?.querySelector<HTMLElement>(":scope > .paper-scroll");
    const body = scroll?.querySelector<HTMLElement>(".paper-body");
    const lines = body?.querySelectorAll<HTMLElement>(
      ".sentence, .passage-line",
    );
    const first = lines?.[0];
    if (!main || !scroll || !body || !first) return;
    /** 문단으로 이은 글은 한 문장이 여러 줄이라, 두 줄이 보이면 읽을 수 있는 것으로 본다. */
    const lineOf = (gap: number) => {
      const height = first.offsetHeight - gap;
      if (!first.matches(".passage-line")) return height;
      const row = Number.parseFloat(getComputedStyle(first).lineHeight);
      return Math.min(height, row * 2);
    };
    const isLong = first.matches(".passage-line");
    const title = body.querySelector<HTMLElement>(".story-title");
    const seen = body.querySelector(`[data-sentence="${seenId}"]`);
    /** 아이가 스스로 민 뒤에는 짚은 문장을 따라가지 않는다. */
    let isFree = false;
    const tellMore = () => {
      const left = main.scrollHeight - main.scrollTop - main.clientHeight;
      // 긴 글에서는 물음과 보기가 글의 가장 낮은 자리까지 다 쓰고도 넘칠 때 보기의 끝을 밀어 본다
      const isMore =
        (main.dataset.fit === "whole" || isLong) && left > MORE_FROM;
      main.toggleAttribute("data-more", isMore);
    };
    const reveal = (fit: Fit) => {
      if (!seen || isFree || fit === "roomy") return;
      const isWhole = fit === "whole";
      const node = isWhole ? main : body;
      const at = seen.getBoundingClientRect();
      const view = node.getBoundingClientRect();
      const free = node.clientHeight - MORE[fit] - at.height;
      const isSeen = at.top >= view.top && at.top - view.top <= free;
      // tight 에서는 시안의 글 부품이 같은 문장을 다른 자리로 미는 중일 수 있어 언제나 다시 민다
      if (isWhole && isSeen) return;
      const top = node.scrollTop + at.top - view.top - Math.max(0, free) / 2;
      node.scrollTo({ top, behavior: "smooth" });
    };
    const apply = () => {
      const was = main.dataset.fit;
      if (!main.closest('[data-layout="phone"]')) {
        delete main.dataset.fit;
        return tellMore();
      }
      const gap = gapOf(first);
      if (was !== "tight") {
        gaps.set(first, gap);
        if (title) titles.set(title, title.offsetHeight);
      }
      // 문단으로 이은 글의 뜻은 글 위에 겹쳐 펴지므로 높이를 차지하지 않는다
      const others = [...main.children].filter(
        (n) => n !== scroll && !n.querySelector(".passage-slip"),
      );
      const fixed = others.reduce(
        (sum, n) => sum + heightOf(n as HTMLElement),
        0,
      );
      const fit = fitOf({
        room: main.clientHeight - fixed,
        title: (title && titles.get(title)) ?? 0,
        line: lineOf(gap),
        gap: gaps.get(first) ?? 0,
        isOnly: lines.length === 1,
        isLong,
      });
      if (fit !== was) {
        const top = was === "whole" ? main.scrollTop : body.scrollTop;
        main.dataset.fit = fit;
        // 미는 곳이 바뀌어도 보던 데를 잃지 않는다
        (fit === "whole" ? main : body).scrollTop = top;
      }
      reveal(fit);
      tellMore();
    };
    apply();
    let frame = 0;
    // 재는 동안에 크기를 바꾸면 브라우저가 오류로 알린다. 다음 그림에서 바꾼다
    const watch = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
    });
    for (const node of [main, first, ...main.children]) watch.observe(node);
    const onMove = () => {
      isFree = true;
    };
    main.addEventListener("scroll", tellMore, { passive: true });
    main.addEventListener("touchmove", onMove, { passive: true });
    main.addEventListener("wheel", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      main.removeEventListener("scroll", tellMore);
      main.removeEventListener("touchmove", onMove);
      main.removeEventListener("wheel", onMove);
    };
  }, [root, paperKey, seenId]);
}
