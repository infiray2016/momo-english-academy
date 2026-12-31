// 아이 더하기 /parent/children/new(여러 자녀 spec 설계 5 · 그림 2, 13절 C356). PIN 을 연 부모만 온다. 설정 탭의 '아이 정보' 칸에서 시작한다.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChildScreen, PaperBand } from "@/components/board/board";
import { requireAccess } from "@/server/access/guard";
import { readNoticeView } from "@/server/family/setup";
import { readAddChildView } from "@/server/parent/children";
import { requireParent } from "@/server/parent/session";
import { AddChildFlow } from "./add-child-flow";
import { ADD_CHILD_TEXT } from "./text";

export const metadata: Metadata = { title: ADD_CHILD_TEXT.title };

export default async function AddChildPage() {
  await requireAccess();
  await requireParent();
  // 안내가 바뀌었으면 다시 동의한 뒤에 아이를 더한다(다른 가족 spec 설계 8)
  if ((await readNoticeView()).needsConsent) redirect("/parent/notice");
  return (
    <ChildScreen>
      <PaperBand title={ADD_CHILD_TEXT.title} />
      <AddChildFlow view={await readAddChildView()} />
    </ChildScreen>
  );
}
