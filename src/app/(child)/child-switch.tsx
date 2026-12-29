// 홈 위 띠의 '사람 바꾸기'(여러 자녀 spec FR-3 · 설계 2, 13절 C356). 아이가 한 명이면 아무것도 그리지 않고 띠도 그대로다.
import type { ReactNode } from "react";
import { SmallLink } from "@/components/board/board";

/** several: 집에 아이가 둘 이상인가. */
export function ChildSwitch({ several }: { several: boolean }) {
  if (!several) return null;
  return (
    <SmallLink
      href="/who"
      prefetch={false}
      data-child-switch=""
      className="whitespace-nowrap"
    >
      사람 바꾸기
    </SmallLink>
  );
}

/**
 * 휴대폰 너비의 띠 배치: 첫 줄에 제목과 '부모', 둘째 줄에 '사람 바꾸기'와 별(목업 그림 5). 공용 띠(PaperBand)를 고치지 않고, 띠 안의 두 묶음을 풀어
 * 조각마다 차례를 준다. 110px 은 알림 점이 붙은 '부모' 꼬리표와 사이의 너비다. 넓은 화면에서는 띠의 꼴 그대로다.
 */
const PHONE_BAND = [
  "max-sm:[&>header]:gap-2",
  "max-sm:[&>header>div]:contents",
  "max-sm:[&_h1]:min-w-0 max-sm:[&_h1]:flex-[1_1_calc(100%-110px)] max-sm:[&_h1]:text-[30px]",
  "max-sm:[&_[data-parent-menu]]:order-1",
  "max-sm:[&_[data-child-switch]]:order-2",
  "max-sm:[&_[data-star-total]]:order-3 max-sm:[&_[data-star-total]]:mr-auto max-sm:[&_[data-star-total]]:ml-1.5",
  "max-sm:[&_[data-streak]]:order-3",
].join(" ");

export function SwitchBand({
  several,
  children,
}: {
  several: boolean;
  children: ReactNode;
}) {
  return several ? <div className={PHONE_BAND}>{children}</div> : children;
}
