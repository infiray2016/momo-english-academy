// 학습 현황 맨 위의 한 줄(다른 가족 spec 설계 2 의 C370 · 설계 8). 바뀐 안내에 다시 동의할 일과, 복구 코드를 아직 만들지 않은 것을 알린다.
// 알릴 것이 없으면 아무것도 그리지 않는다.
import Link from "next/link";
import type { ReactNode } from "react";
import { FOCUS_RING } from "@/components/board/board";
import { SELF_TEXT } from "@/core/family/setup-text";
import { FAMILY_SELF_TEXT } from "@/core/family/text";
import { cn } from "@/lib/utils";
import { readNoticeView } from "@/server/family/setup";
import type { ParentContext } from "@/server/parent/context";
import { hasRecoveryCode } from "@/server/parent/pin";

export const NOTICE_PATH = "/parent/notice";
/** 설정 탭의 '우리 가족' 칸. */
export const FAMILY_SELF_ID = "family-self";
const RECOVERY_PATH = `/parent/settings#${FAMILY_SELF_ID}`;

export async function FamilyNoticePanel({
  db,
  familyId,
}: ParentContext): Promise<ReactNode> {
  const { needsConsent } = await readNoticeView({ db, familyId });
  const hasCode = await hasRecoveryCode({ db, familyId });
  if (!needsConsent && hasCode) return null;
  return (
    <div className="flex flex-col gap-3">
      {needsConsent ? (
        <NoticeLine
          id="consent"
          text={SELF_TEXT.noticeLine}
          href={NOTICE_PATH}
          go={FAMILY_SELF_TEXT.view}
        />
      ) : null}
      {hasCode ? null : (
        <NoticeLine
          id="recovery"
          text={SELF_TEXT.noRecoveryLine}
          href={RECOVERY_PATH}
          go={SELF_TEXT.recoveryMake}
        />
      )}
    </div>
  );
}

function NoticeLine({
  id,
  text,
  href,
  go,
}: {
  id: string;
  text: string;
  href: string;
  go: string;
}) {
  return (
    <div
      data-family-notice={id}
      className="flex flex-wrap items-center justify-between gap-3 rounded-board border-(length:--paper-edge) border-ink bg-paper px-5 py-3"
    >
      <p>{text}</p>
      <Link
        href={href}
        className={cn(
          "inline-flex min-h-11 items-center rounded-md border-2 border-ink bg-paper px-4",
          FOCUS_RING,
        )}
      >
        {go}
      </Link>
    </div>
  );
}
