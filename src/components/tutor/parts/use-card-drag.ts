import { type PointerEvent, useRef, useState } from "react";

/** 이만큼 움직여야 끌기로 본다(px). 그보다 적으면 누르기다. */
const DRAG_FROM = 8;
/** 놓을 자리에서 이만큼 벗어나도 그 자리에 놓인다(px). */
const DROP_REACH = 28;

type Drag = { card: number; x: number; y: number };
type Grab = Drag & { scale: number };

/** 카드를 누르거나 끌어 자리에 놓는다. 포인터 이벤트라 손가락으로도 된다. */
export function useCardDrag({
  isLocked,
  onTap,
  onDrop,
}: {
  isLocked: boolean;
  onTap: (card: number) => void;
  /** 놓은 자리의 번호. 자리 밖이면 null. */
  onDrop: (card: number, spot: number | null) => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const grab = useRef<Grab | null>(null);
  const wasDragged = useRef(false);
  const spots = useRef<(HTMLElement | null)[]>([]);

  const onMove = (event: PointerEvent) => {
    const from = grab.current;
    if (!from) return;
    const x = event.clientX - from.x;
    const y = event.clientY - from.y;
    if (!drag && Math.hypot(x, y) < DRAG_FROM) return;
    setDrag({ card: from.card, x: x / from.scale, y: y / from.scale });
  };
  const onUp = (event: PointerEvent, isCancelled = false) => {
    const from = grab.current;
    grab.current = null;
    if (!from || !drag) return;
    setDrag(null);
    wasDragged.current = true;
    if (isCancelled) return;
    const near = spots.current
      .map((node, spot) => {
        const box = node?.getBoundingClientRect();
        if (!box) return { spot, far: Number.POSITIVE_INFINITY };
        const dx = Math.max(
          box.left - event.clientX,
          0,
          event.clientX - box.right,
        );
        const dy = Math.max(
          box.top - event.clientY,
          0,
          event.clientY - box.bottom,
        );
        return { spot, far: Math.hypot(dx, dy) };
      })
      .sort((a, b) => a.far - b.far)[0];
    onDrop(from.card, near && near.far <= DROP_REACH ? near.spot : null);
  };

  return {
    dragged: drag?.card ?? null,
    spotRef: (spot: number) => (node: HTMLElement | null) => {
      spots.current[spot] = node;
    },
    cardProps: (card: number) => ({
      style:
        drag?.card === card
          ? { transform: `translate(${drag.x}px, ${drag.y}px) rotate(-2deg)` }
          : undefined,
      onClick: () => {
        if (wasDragged.current) wasDragged.current = false;
        else if (!isLocked) onTap(card);
      },
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        wasDragged.current = false;
        if (isLocked || event.button !== 0) return;
        const node = event.currentTarget;
        // 시안 도구가 화면을 줄여 보일 때도 손가락을 그대로 따라가게 한다
        const scale =
          node.getBoundingClientRect().width / node.offsetWidth || 1;
        grab.current = { card, x: event.clientX, y: event.clientY, scale };
        node.setPointerCapture(event.pointerId);
      },
      onPointerMove: onMove,
      onPointerUp: (event: PointerEvent) => onUp(event),
      onPointerCancel: (event: PointerEvent) => onUp(event, true),
    }),
  };
}
