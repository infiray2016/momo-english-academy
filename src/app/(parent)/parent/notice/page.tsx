// 아이의 기록을 다루는 안내 /parent/notice(다른 가족 spec 설계 5 · 8, 13절 C366). 설정의 '우리 가족' 칸에서 다시 보고, 안내의 판이 오른 뒤에는
// 여기서 다시 동의한다. 요청자의 집에는 안내만 보이고 동의를 묻지 않는다.
import { SmallLink } from "@/components/board/board";
import { ConsentNotice } from "@/components/family/consent-form";
import { ParentCard } from "@/components/parent/card";
import { CONSENT_TEXT } from "@/core/family/consent";
import { agreedText } from "@/core/family/text";
import { DOOR_TEXT } from "@/core/parent/text/door";
import { requireAccess } from "@/server/access/guard";
import { readNoticeView } from "@/server/family/setup";
import { requireParent } from "@/server/parent/session";
import { appTimezoneSchema, getSetting } from "@/server/settings";
import { AgreeAgain } from "./agree-again";

export default async function ParentNoticePage() {
  const { id } = await requireAccess();
  await requireParent();
  const { isHome, needsConsent, agreedAt } = await readNoticeView({
    familyId: id,
  });
  const timeZone = await getSetting("app.timezone", appTimezoneSchema);
  return (
    <ParentCard
      title={CONSENT_TEXT.title}
      right={<SmallLink href="/parent/settings">{DOOR_TEXT.back}</SmallLink>}
    >
      {needsConsent ? <p className="font-bold">{CONSENT_TEXT.again}</p> : null}
      <ConsentNotice isHome={isHome} />
      {needsConsent ? <AgreeAgain familyId={id} /> : null}
      {agreedAt && !needsConsent ? (
        <p>{agreedText(agreedAt, timeZone)}</p>
      ) : null}
    </ParentCard>
  );
}
