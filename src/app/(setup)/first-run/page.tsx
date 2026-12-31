// 첫 실행 자리(4절 첫 실행 행 · AC-1a · AC-1c, plan-p10a 파일별 값 8). 접근 쿠키가 있는 기기만 온다(proxy).
// 집에 아이가 이미 있으면 홈으로 보낸다(두 번째 기기 · 다시 열기). 이 기기에서 아이를 골랐는지는 홈이 본다. 화면 값(설정 · 단계 예시 줄 · 묶음 그림 · 음성 설정)을 읽어 넘긴다.
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { SETUP_PATH } from "@/core/family/setup";
import { currentFamily } from "@/server/access/family";
import { requireAccess } from "@/server/access/guard";
import { readSetupStep } from "@/server/family/setup";
import { hasHouseholdProfile, readFirstRunView } from "@/server/profile";
import { FirstRunFlow } from "./first-run-flow";

export default async function FirstRunPage() {
  // 관문(proxy)에만 기대지 않고 DB 를 읽기 전에 접근 쿠키를 확인한다(13절 C247 보완 1)
  await requireAccess();
  await connection();
  if (await hasHouseholdProfile()) redirect("/");
  // 초대받은 집은 안내와 동의 · PIN · 자기 코드를 먼저 한다(다른 가족 spec 설계 2, 13절 C367)
  const family = await currentFamily();
  if ((await readSetupStep(family)) !== "child") redirect(SETUP_PATH);
  const view = await readFirstRunView();
  return <FirstRunFlow view={view} isGuest={!family.isHome} />;
}
