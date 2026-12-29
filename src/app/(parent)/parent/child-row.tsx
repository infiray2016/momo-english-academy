// 아이 단추 줄(여러 자녀 spec 설계 6 · 그림 3, 13절 C356 — AC-K8). 아이가 둘 이상일 때만 머리글과 탭 사이에 있다. 누르면 볼 아이만 바뀌고 아이 화면의
// 지금 아이는 그대로다. 단추 옆 수는 그 아이의 확인하지 않은 알림이고, 집 전체 알림은 어느 아이의 것도 아니라 세지 않는다(기록 탭의 수에는 든다).
import { Check } from "lucide-react";
import { type ReactNode, Suspense } from "react";
import { AvatarCircle, FOCUS_RING } from "@/components/board/board";
import { badgeText } from "@/core/parent/text/alerts";
import { CHILD_TEXT } from "@/core/parent/text/child";
import type { AvatarId } from "@/core/profile/start";
import { cn } from "@/lib/utils";
import { viewParentChild } from "@/server/actions/parent-child";
import { countChildAlerts } from "@/server/parent/alerts";
import { logPanelFailure, type ParentContext } from "@/server/parent/context";

/** 아바타 지름(px, 그림 3). */
const AVATAR_PX = 40;

type AlertCounts = ReadonlyMap<string, number>;

/** 컴포넌트로 쓰지 않고 바로 부른다(DB 연결이 든 문맥을 속성으로 넘기지 않게 — tabs.tsx). */
export function childRow(ctx: ParentContext): ReactNode {
  if (ctx.children.length < 2) return null;
  const counts = countChildAlerts(ctx).catch((error: unknown): AlertCounts => {
    logPanelFailure("child-alerts", error);
    return new Map();
  });
  return (
    <form action={viewParentChild} data-child-row="">
      <fieldset className="flex flex-wrap gap-2 sm:gap-3">
        <legend className="sr-only">{CHILD_TEXT.row}</legend>
        {ctx.children.map(({ id, displayName, avatar }) => {
          const seen = id === ctx.profileId;
          return (
            <button
              key={id}
              type="submit"
              name="childId"
              value={id}
              aria-pressed={seen}
              className={cn(
                "flex min-h-14 max-w-full items-center gap-2.5 rounded-full border-ink bg-paper text-left font-heading text-[22px] leading-tight",
                // 고르면 테가 굵어져도 단추의 크기는 그대로(안 여백을 테 차이만큼 줄임)
                seen ? "border-4 pr-[18px] pl-1.5" : "border-2 pr-5 pl-2",
                FOCUS_RING,
              )}
            >
              <span aria-hidden className="[&>span]:border-2">
                <AvatarCircle
                  avatar={avatar as AvatarId}
                  name={displayName}
                  size={AVATAR_PX}
                />
              </span>
              <span className="min-w-0 break-words">{displayName}</span>
              {seen ? (
                <Check
                  aria-hidden
                  className="size-[22px] shrink-0"
                  strokeWidth={3.4}
                />
              ) : null}
              <Suspense fallback={null}>{openAlerts(id, counts)}</Suspense>
            </button>
          );
        })}
      </fieldset>
    </form>
  );
}

async function openAlerts(
  childId: string,
  counts: Promise<AlertCounts>,
): Promise<Awaited<ReactNode>> {
  const count = (await counts).get(childId) ?? 0;
  if (count === 0) return null;
  return (
    <span
      data-child-alerts={count}
      className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-ink px-1.5 font-sans text-base font-bold text-paper tabular-nums"
    >
      <span aria-hidden>{count}</span>
      <span className="sr-only">{badgeText(count)}</span>
    </span>
  );
}
