// '아이 정보' 조각(여러 자녀 spec 설계 8 · 그림 4, 13절 C356 — AC-K9). 보는 아이와 관계없이 집의 아이를 모두 보이고, 아이마다 이름과 아바타를 고친다.
// 닉네임은 '회화 선생님' 칸에서 고친다. 아이 지우기는 두지 않는다. '아이 더하기'는 /parent/children/new 로 간다.
import Link from "next/link";
import type { ReactNode } from "react";
import { z } from "zod";
import { ADD_CHILD_TEXT } from "@/app/(setup)/parent/children/new/text";
import { FOCUS_RING } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { CHILD_TEXT } from "@/core/parent/text/child";
import type { AvatarId } from "@/core/profile/start";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import { getSetting } from "@/server/settings";
import { ChildInfoForm, type EditableChild } from "../settings/child-info-form";

export async function ChildPanel({
  db,
  children,
}: ParentContext): Promise<ReactNode> {
  return (
    <ChildInfoView
      kids={children.map(({ id, displayName, englishName, avatar }) => ({
        id,
        name: displayName,
        englishName,
        avatar: avatar as AvatarId,
      }))}
      maxCount={
        await getSetting("profile.max_count", z.number().int().positive(), {
          db,
        })
      }
    />
  );
}

export function ChildInfoView({
  kids,
  maxCount,
}: {
  kids: readonly EditableChild[];
  /** 한 집의 아이 수 상한. */
  maxCount: number;
}) {
  return (
    <ParentCard
      title={CHILD_TEXT.info}
      right={
        kids.length < maxCount ? (
          <Link
            href="/parent/children/new"
            prefetch={false}
            className={cn(
              "inline-flex min-h-11 items-center rounded-md border-2 border-ink bg-ink px-4 text-paper",
              FOCUS_RING,
            )}
          >
            {CHILD_TEXT.add}
          </Link>
        ) : (
          <span className="text-ink-soft">{ADD_CHILD_TEXT.full(maxCount)}</span>
        )
      }
    >
      <ul className="flex flex-col gap-3">
        {kids.map((child) => (
          <li key={child.id} className="border-t border-ink-off-edge pt-3">
            <ChildInfoForm
              child={child}
              siblings={kids.filter(({ id }) => id !== child.id)}
            />
          </li>
        ))}
      </ul>
    </ParentCard>
  );
}
