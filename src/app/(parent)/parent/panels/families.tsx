// '가족' 조각(다른 가족 spec 설계 5 그림 1 ~ 5, 13절 C366 ~ C370). 요청자의 집에만 있다. 다른 집 아이의 이름과 수업 내용은 읽지도 보내지도 않는다.
import type { ReactNode } from "react";
import { consentConfirmMessage } from "@/core/family/consent";
import {
  agreedText,
  FAMILY_TEXT,
  familyInfoText,
  homesText,
} from "@/core/family/text";
import { dayText, dollars, times } from "@/core/parent/text/usage-ai";
import { type FamiliesView, readFamilies } from "@/server/family/admin";
import type { ParentContext } from "@/server/parent/context";
import { type FamilyHome, FamilyTab } from "../family/family-tab";

export async function FamiliesPanel(ctx: ParentContext): Promise<ReactNode> {
  const view = await readFamilies(ctx);
  return view && <FamilyTab {...familyTabOf(view)} />;
}

/** 화면에 보일 글로 바꾼다. 브라우저로 가는 것은 여기서 고른 것뿐이다. */
export function familyTabOf(view: FamiliesView) {
  const { timeZone, recoveryHours } = view;
  const homes: FamilyHome[] = view.families.map((family) => ({
    id: family.id,
    isHome: family.isHome,
    name: family.isHome ? FAMILY_TEXT.home : family.label,
    state: family.state,
    info: familyInfoText({ ...family, timeZone }),
    cost: dollars(family.costMicros),
    lessons: times(family.lessonsDone),
    lastUsed: family.lastUsedDay
      ? dayText(family.lastUsedDay)
      : FAMILY_TEXT.neverUsed,
    consent: family.agreedAt && {
      text: agreedText(family.agreedAt, timeZone),
      message: consentConfirmMessage({ agreedAt: family.agreedAt, timeZone }),
    },
    pinNote:
      family.hasPin && recoveryHours !== null
        ? FAMILY_TEXT.pinNote(recoveryHours)
        : null,
  }));
  return {
    homes,
    total: dollars(view.totalMicros),
    using: homesText(homes.filter(({ state }) => state === "active").length),
    erased: view.erasedMicros > 0 ? dollars(view.erasedMicros) : null,
    invitesOpen: view.invitesOpen,
  };
}
