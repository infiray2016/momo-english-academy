// '누가 공부해요?'(03 '프로필 선택' · 여러 자녀 spec 설계 2 · 그림 1, 13절 C356). 아이가 둘 이상인 집에서 그날 홈을 처음 열 때와 '사람 바꾸기'를
// 누를 때 온다. 이름과 아바타만 보낸다(단계 · 별 · 연속 일수 없음). 아이가 없으면 첫 실행, 한 명이면 고를 것이 없어 홈으로 보낸다.
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ParentMenu } from "@/app/(child)/parent-menu";
import { ChildScreen, PaperBand } from "@/components/board/board";
import type { AvatarId } from "@/core/profile/start";
import { requireAccess } from "@/server/access/guard";
import { readHouseholdChildren, readScreenChild } from "@/server/profile";
import { WhoBoard } from "./who-board";

export default async function WhoPage() {
  // 관문(proxy)에만 기대지 않고 DB 를 읽기 전에 접근 쿠키를 확인한다(13절 C247 보완 1)
  await requireAccess();
  await connection();
  const children = await readHouseholdChildren();
  if (children.length === 0) redirect("/first-run");
  if (children.length === 1) redirect("/");
  return (
    <ChildScreen className="max-sm:gap-[22px]">
      <PaperBand title="모모 잉글리시 아카데미" right={<ParentMenu />} />
      <WhoBoard
        kids={children.map(({ id, displayName, avatar }) => ({
          id,
          name: displayName,
          avatar: avatar as AvatarId,
        }))}
        current={await readScreenChild()}
      />
    </ChildScreen>
  );
}
