// 부모 화면 공용 카드(부모 화면 1차 묶음 0). 밝은 책상 토큰(종이 · 종이 테 · 판 모서리)을 쓰고 테이프와 기울기는 두지 않는다.
// 제목 아래에 설명 문장을 붙이지 않는다(C280). 글은 부르는 쪽이 src/core/parent/text 에서 가져와 넘긴다.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ParentCard({
  title,
  right,
  className,
  children,
}: {
  title: string;
  /** 제목 줄 오른쪽 자리(단추 · 기간). */
  right?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-board border-(length:--paper-edge) border-ink bg-paper p-5 text-base text-ink shadow-band",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-2xl leading-tight">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}
