// 부모 화면 틀(부모 화면 1차 묶음 0). 바탕과 너비만 정한다. 틀은 탭을 옮길 때 다시 그려지지 않으므로 PIN 세션은 쪽마다 확인한다.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DOOR_TEXT } from "@/core/parent/text/door";
import { requireAccess } from "@/server/access/guard";

export const metadata: Metadata = { title: DOOR_TEXT.screen };

export default async function ParentLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireAccess();
  return (
    <div className="min-h-dvh bg-desk">
      <main
        data-parent-screen=""
        className="mx-auto flex min-h-dvh w-full max-w-[1180px] flex-col gap-6 px-4 py-6 text-base text-ink sm:px-6"
      >
        {children}
      </main>
    </div>
  );
}
