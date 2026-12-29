// 부모 메뉴: PIN 화면으로 가는 링크(부모 화면 1차 묶음 0). 홈과 '누가 공부해요?' 화면의 위 띠가 함께 쓴다. 아이가 화면을 열 때 미리 받지 않는다.
// 점은 먹색이다 — 목업 #8A6134 는 꼬리표 바탕 대비 2.7:1 이라 3:1 을 넘게(화면 검토 H-M4). 꼬리표는 kraft 종이 · 종이 테(시안 ② 띠 .parent).
import Link from "next/link";
import { FOCUS_RING } from "@/components/board/board";

export function ParentMenu({ dot = false }: { dot?: boolean }) {
  return (
    <Link
      href="/parent"
      prefetch={false}
      data-parent-info=""
      data-parent-menu=""
      className={`flex min-h-11 -rotate-3 items-center gap-2 rounded-md border-(length:--paper-edge) border-ink bg-kraft px-4 text-lg text-ink ${FOCUS_RING}`}
    >
      {dot ? (
        <span
          data-parent-dot=""
          aria-hidden
          className="size-3 rounded-full bg-ink"
        />
      ) : null}
      부모
    </Link>
  );
}
