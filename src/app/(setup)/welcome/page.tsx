// 초대받은 집의 처음 시작 /welcome(다른 가족 spec 설계 2, 13절 C367): 안내와 동의 → PIN → 복구 코드 → 자기 코드. 그 뒤 아이 만들기는 첫 실행 화면이다.
// 지금 차례는 서버가 저장된 것으로 정하므로, 닫았다가 다시 열면 멈춘 자리에서 이어진다. 요청자의 집은 홈으로 보낸다.
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentFamily } from "@/server/access/family";
import { requireAccess } from "@/server/access/guard";
import { isPinDevice, readSetupStep } from "@/server/family/setup";
import { hasHouseholdProfile } from "@/server/profile";
import { WelcomeFlow } from "./welcome-flow";

export default async function WelcomePage() {
  await requireAccess();
  await connection();
  const family = await currentFamily();
  if (family.isHome) redirect("/");
  // 아이가 있는 집은 새 링크를 받은 뒤 자기 코드만 다시 정한다. 바뀐 안내의 동의는 부모 화면에서 받는다
  if (await hasHouseholdProfile()) {
    if (!family.needsCode) redirect("/");
    return <WelcomeFlow start="own-code" />;
  }
  const step = await readSetupStep(family);
  if (step === "child") redirect("/first-run");
  if (step === "code")
    return (
      <WelcomeFlow
        start="recovery-check"
        canRemake={await isPinDevice(family)}
      />
    );
  return <WelcomeFlow start={step} />;
}
