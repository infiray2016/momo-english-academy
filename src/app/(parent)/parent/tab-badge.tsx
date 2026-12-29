// '기록' 탭 이름 옆의 확인하지 않은 알림 수(부모 화면 1차 spec 설계 2 · 묶음 사, AC-P9). 없으면 아무것도 두지 않는다.
import type { ReactNode } from "react";
import { badgeText } from "@/core/parent/text/alerts";
import { countOpenAlerts } from "@/server/parent/alerts";
import type { ParentContext } from "@/server/parent/context";

export async function TabBadge(ctx: ParentContext): Promise<ReactNode> {
  return <BadgeCount count={await countOpenAlerts(ctx)} />;
}

export function BadgeCount({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      data-alert-badge={count}
      className="inline-flex h-7 min-w-7 items-center justify-center rounded-full border-2 border-ink bg-paper px-1.5 text-base font-bold text-ink tabular-nums"
    >
      <span aria-hidden>{count}</span>
      <span className="sr-only">{badgeText(count)}</span>
    </span>
  );
}
