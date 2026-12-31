// '우리 가족' 조각(다른 가족 spec 설계 5 · 그림 10, 13절 C366 ~ C371). 모든 집에 보인다. 지우기는 초대받은 집에만 있다.
import Link from "next/link";
import type { ReactNode } from "react";
import { FOCUS_RING } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { SELF_TEXT } from "@/core/family/setup-text";
import { agreedText, FAMILY_SELF_TEXT } from "@/core/family/text";
import { cn } from "@/lib/utils";
import { readNoticeView } from "@/server/family/setup";
import type { ParentContext } from "@/server/parent/context";
import { hasRecoveryCode } from "@/server/parent/pin";
import { appTimezoneSchema, getSetting } from "@/server/settings";
import { FamilyLine } from "../family/parts";
import { OwnCodeLine } from "../settings/own-code-line";
import { RecoveryLine } from "../settings/recovery-line";
import { familyErase } from "./family-erase";
import { FAMILY_SELF_ID, NOTICE_PATH } from "./family-notice";

export async function FamilySelfPanel(ctx: ParentContext): Promise<ReactNode> {
  const { db, familyId } = ctx;
  const notice = await readNoticeView({ db, familyId });
  const hasCode = await hasRecoveryCode({ db, familyId });
  const timeZone = await getSetting("app.timezone", appTimezoneSchema, { db });
  const agreed = notice.agreedAt
    ? agreedText(notice.agreedAt, timeZone)
    : undefined;
  return (
    <div id={FAMILY_SELF_ID}>
      <ParentCard title={FAMILY_SELF_TEXT.title}>
        <OwnCodeLine familyId={familyId} />
        <RecoveryLine familyId={familyId} hasCode={hasCode} />
        <FamilyLine
          id="notice"
          title={FAMILY_SELF_TEXT.consent}
          note={notice.needsConsent ? SELF_TEXT.noticeLine : agreed}
          button={
            <Link
              href={NOTICE_PATH}
              aria-label={`${FAMILY_SELF_TEXT.consent} ${FAMILY_SELF_TEXT.view}`}
              className={cn(
                "inline-flex min-h-11 items-center rounded-md border-2 border-ink bg-paper px-4",
                FOCUS_RING,
              )}
            >
              {FAMILY_SELF_TEXT.view}
            </Link>
          }
        />
        {familyErase(ctx)}
      </ParentCard>
    </div>
  );
}
