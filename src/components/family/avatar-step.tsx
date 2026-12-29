// 아바타 화면(4절 첫 실행 행). 아이 더하기에서는 다른 아이가 쓰는 색을 그 아이의 첫 글자로 흐리게 두고 고를 수 없게 한다(여러 자녀 spec 설계 5).
import {
  AvatarCircle,
  FOCUS_RING,
  SELECTED_RING,
  SelectedMark,
} from "@/components/board/board";
import type { Sibling } from "@/core/profile/siblings";
import { AVATARS } from "@/core/profile/start";
import { cn } from "@/lib/utils";
import { StepTitle, type TitleRef } from "./step-title";
import { CHILD_STEP_TEXT as TEXT } from "./text";
import type { ChildForm } from "./use-child-form";

const AVATAR_PX = 112;

export function AvatarStep({
  form,
  titleRef,
  siblings = [],
}: {
  form: ChildForm;
  titleRef: TitleRef;
  siblings?: readonly Sibling[];
}) {
  return (
    <>
      <StepTitle ref={titleRef}>{TEXT.avatarTitle}</StepTitle>
      <div className="flex flex-wrap gap-6">
        {AVATARS.map((a) => {
          const owner = siblings.find((s) => s.avatar === a.id);
          const chosen = form.avatar === a.id && !owner;
          return (
            <button
              key={a.id}
              type="button"
              data-touch=""
              aria-pressed={chosen}
              aria-label={owner ? `${a.label} · ${owner.name}` : a.label}
              disabled={owner !== undefined}
              onClick={() => form.setAvatar(a.id)}
              className={cn(
                "relative rounded-full p-1",
                FOCUS_RING,
                chosen && SELECTED_RING,
                owner && "cursor-not-allowed opacity-35",
              )}
            >
              {chosen ? <SelectedMark className="top-0 right-0" /> : null}
              <AvatarCircle
                avatar={a.id}
                name={owner?.name ?? form.displayName}
                size={AVATAR_PX}
              />
            </button>
          );
        })}
      </div>
    </>
  );
}
