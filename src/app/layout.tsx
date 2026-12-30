import type { Metadata } from "next";
import { Fredoka, Gowun_Dodum, Jua } from "next/font/google";
import { DocBoundaryGuard } from "@/components/doc-boundary-guard";
import { InAppNotice } from "@/components/in-app-notice";
import "./globals.css";

// 문서 경계 지킴 조각 하나(iPad AI 음성 켜기 spec 설계 6 (3) · plan 묶음 바): 범위 설정에서 회화를 그린 문서가 그 회화 세션 길을 떠나면
// 닿은 쪽을 한 번 새로 불러온다. 그림이 없고, 표지가 없는 문서(범위 설정 밖 · 회화를 그리지 않음)에서는 아무것도 하지 않는다. children 앞에
// 두어 같은 커밋에서 새 쪽의 효과보다 먼저 돈다(새 쪽이 '떠나는 중'을 본다).

// 4절 글꼴(포스트잇 보드): 제목 Jua · 본문 Gowun Dodum · 영어 Fredoka(plan-p10a 공용 변경 5).
// 빌드가 Google Fonts 의 글꼴 파일을 모두 내려받아 함께 싣는다. subsets 는 미리 읽기만 정한다 —
// 한국어 조각은 미리 읽지 않고 그 글자를 쓸 때 받는다(확인한 사실 3).
const jua = Jua({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jua",
});
const gowunDodum = Gowun_Dodum({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-gowun",
});
const fredoka = Fredoka({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-fredoka",
});

export const metadata: Metadata = {
  title: "모모 잉글리시 아카데미",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${jua.variable} ${gowunDodum.variable} ${fredoka.variable}`}
    >
      <body>
        <DocBoundaryGuard />
        {children}
        <InAppNotice />
      </body>
    </html>
  );
}
