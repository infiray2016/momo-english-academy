// 마이크 점검 쪽의 '혼자 도는 점검'(S 라운드)이 잠깐 갔다 오는 화면(/dev/mic-probe/away, 브리프 2026-12-23-AI-수업-구조-재검토/task10-impl-probe2
// 요구사항 4). 문서는 그대로 두고 화면 부품만 새로 만들어진 뒤의 첫 듣기를 재려는 것이다. 운영 배포 빌드에서는 빠지는 이름이다(next.config.ts 의
// pageExtensions). DB 를 읽거나 쓰지 않고, 곧 점검 화면으로 스스로 돌아간다.
import type { Metadata } from "next";
import { requireAccess } from "@/server/access/guard";
import { SAway } from "../s-section";

export const metadata: Metadata = {
  title: "마이크 점검",
  robots: { index: false, follow: false },
};

export default async function MicProbeAwayPage() {
  await requireAccess();
  return <SAway />;
}
