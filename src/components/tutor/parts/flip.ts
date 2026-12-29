import { type RefObject, useLayoutEffect, useRef } from "react";

type Box = { x: number; y: number; w: number; h: number };
const MOVE_MS = 300;

/** key 가 바뀌면 data-flip 이 붙은 것들이 옛 자리와 크기에서 새 자리로 옮겨 간다. 쪽을 새로 그리지 않는다. */
export function useFlip(root: RefObject<HTMLElement | null>, key: string) {
  const last = useRef<{ key: string; boxes: Map<string, Box> } | null>(null);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const base = node.getBoundingClientRect();
    // 데모 틀이 화면을 줄여 보일 수 있어 원래 크기로 되돌려 잰다
    const scale = base.width / node.offsetWidth || 1;
    const items = [...node.querySelectorAll<HTMLElement>("[data-flip]")];
    const boxes = new Map(
      items.map((el) => {
        const r = el.getBoundingClientRect();
        return [
          el.dataset.flip ?? "",
          {
            x: (r.left - base.left) / scale,
            y: (r.top - base.top) / scale,
            w: r.width / scale,
            h: r.height / scale,
          },
        ];
      }),
    );
    const before = last.current;
    last.current = { key, boxes };
    if (!before || before.key === key) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timing = { duration: MOVE_MS, easing: "cubic-bezier(.3,.7,.2,1)" };
    for (const el of items) {
      const from = before.boxes.get(el.dataset.flip ?? "");
      const to = boxes.get(el.dataset.flip ?? "");
      if (!from || !to?.w || !to.h) continue;
      const size =
        el.dataset.flipSize === "keep"
          ? ""
          : ` scale(${from.w / to.w}, ${from.h / to.h})`;
      el.animate(
        [
          {
            transformOrigin: "0 0",
            transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)${size}`,
          },
          { transformOrigin: "0 0", transform: "none" },
        ],
        timing,
      );
      // 글자가 늘어나 보이지 않게, 틀이 옮겨 간 뒤에 글이 나타난다
      el.querySelector("[data-flip-text]")?.animate(
        [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }],
        timing,
      );
    }
  });
}
