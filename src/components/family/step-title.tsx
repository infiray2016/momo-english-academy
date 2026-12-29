// 한 화면의 제목. 화면이 바뀌면 부르는 쪽이 ref 로 초점을 옮긴다(보조 기술이 새 화면을 읽게).
import type { Ref } from "react";

export type TitleRef = Ref<HTMLHeadingElement>;

export function StepTitle({
  ref,
  children,
}: {
  ref: TitleRef;
  children: string;
}) {
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className="font-heading text-[32px] leading-tight outline-none"
    >
      {children}
    </h1>
  );
}
