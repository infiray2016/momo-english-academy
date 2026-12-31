"use client";
// 바뀐 안내에 다시 동의한다. 저장되면 쪽을 다시 그려 동의한 날을 보인다.
import { useRouter } from "next/navigation";
import { ConsentForm } from "@/components/family/consent-form";
import { CONSENT_TEXT } from "@/core/family/consent";
import { agreeAsParent } from "@/server/actions/parent-family-self";

export function AgreeAgain({ familyId }: { familyId: string }) {
  const router = useRouter();
  return (
    <ConsentForm
      submitLabel={CONSENT_TEXT.agree}
      needBoth={CONSENT_TEXT.needBothAgain}
      agree={(input) => agreeAsParent(input, familyId)}
      onAgreed={() => router.refresh()}
    />
  );
}
