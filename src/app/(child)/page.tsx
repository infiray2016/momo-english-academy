// 홈(4절 홈 표 · AC-2a · AC-5c, plan-p10b 작업 2). 집에 아이가 없으면 첫 실행으로, 아이가 둘 이상이고 오늘 이 기기에서 고르지 않았으면 고르는
// 화면(/who)으로(여러 자녀 spec 설계 1 · 2, 13절 C356), 그 밖에는 영역 카드 넷 · 별 · 부모 점.
// 연속 학습 일수 · 복습 포스트잇은 P12 몫이라 아직 그리지 않는다. 쓰기 6~12(plan-p11b 값 12): 첨삭이 온 수업이 있으면 영역 카드보다
// 앞에 '첨삭이 왔어요'(하늘), 앱 진입마다 응답 뒤(after)에 밀린 첨삭을 많아야 둘 부른다(10절 운영 — 쿠키 · 헤더는 after 안에서 읽지 않음).
// 회화(plan-p13b 값 12): 같은 꼴로 응답 뒤에 홈 진입 정리(closeIdleTalks — 끝맺음 많아야 둘). 응답 뒤 일은 모두 runEntryWork 가 부른다.
// 위 띠(UI · UX 묶음 0-다 · 3 · R-12 · AC-U3 · AC-23c): 왼쪽 '[홈 이름]의 공부 보드', 오른쪽 연속 학습 일수 · 별 수 칸(HomeBandChips —
// 값이 1 이상일 때만, 첫 사용 홈의 위 띠에 0 이 없다) · 부모 꼬리표(kraft). 연속 학습 일수는 P12 가 streakDays 로 넘기면 같은 조각이 그린다.
// 띠 왼쪽 얼굴 자리는 마스코트 그림이 정해진 뒤 채운다(그 전에는 두지 않음).
// 회화 카드 작은 초상(R-8): 집 선생님(householdTeacher — 고르기 전 null 이면 글자 동그라미 '선')을 카드 조각에 넘긴다.
import Link from "next/link";
import { redirect } from "next/navigation";
import { after, connection } from "next/server";
import { z } from "zod";
import { ChildScreen, FOCUS_RING, PaperBand } from "@/components/board/board";
import { requireAccess } from "@/server/access/guard";
import { now } from "@/server/clock";
import { readHome } from "@/server/home";
import { runEntryWork } from "@/server/parent/entry";
import { readChildChoice } from "@/server/profile";
import { getSettings } from "@/server/settings";
import { householdTeacher } from "@/server/teacher";
import { ChildSwitch } from "./child-switch";
import { FeedbackNote, HomeBandChips, HomeCards } from "./home-cards";
import { HomeNotice } from "./home-notice";

export default async function HomePage() {
  // 관문(proxy)에만 기대지 않고 DB 를 읽기 전에 접근 쿠키를 확인한다(13절 C247 보완 1)
  await requireAccess();
  // DB 를 읽는 쪽이라 요청 때 그린다(빌드 때 미리 그리지 않는다)
  await connection();
  const at = now();
  const choice = await readChildChoice({ now: at });
  if (choice.kind === "none") redirect("/first-run");
  if (choice.kind === "pick") redirect("/who");
  const profileId = choice.child.id;
  const home = await readHome({ now: at });
  if (!home) redirect("/first-run");
  // 응답 뒤 할 일(확인 호출 · 밀린 첨삭 · 떠난 대화 닫기 · 비용 알림 · 주간 평가)은 한 함수에 모았다(부모 화면 1차 묶음 0). 던지지 않는다.
  // 응답 뒤에는 쿠키를 읽을 수 없어 아이 id 를 여기서 넘긴다
  after(() => runEntryWork("home", profileId));
  const waitHintSeconds = home.feedbackReady
    ? (
        await getSettings({
          "ui.wait_hint_seconds": z.tuple([
            z.number().positive(),
            z.number().positive(),
          ]),
        })
      )["ui.wait_hint_seconds"]
    : undefined;
  return (
    <ChildScreen>
      <PaperBand
        heading
        title={`${home.displayName}의 공부 보드`}
        right={
          <>
            <ChildSwitch several={choice.several} />
            <HomeBandChips starTotal={home.starTotal} />
            {/* 부모 메뉴: PIN 화면으로 가는 링크(부모 화면 1차 묶음 0). 아이가 홈을 열 때 미리 받지 않는다. 점은 먹색 — 목업 #8A6134 는 꼬리표 바탕 대비 2.7:1 이라 3:1 을 넘게(화면 검토 H-M4). 꼬리표는 kraft 종이 · 종이 테(시안 ② 띠 .parent) */}
            <Link
              href="/parent"
              prefetch={false}
              data-parent-info=""
              data-parent-menu=""
              className={`flex min-h-11 -rotate-3 items-center gap-2 rounded-md border-(length:--paper-edge) border-ink bg-kraft px-4 text-lg text-ink ${FOCUS_RING}`}
            >
              {home.parentDot ? (
                <span
                  data-parent-dot=""
                  aria-hidden
                  className="size-3 rounded-full bg-ink"
                />
              ) : null}
              부모
            </Link>
          </>
        }
      />
      <HomeNotice profileId={profileId} />
      {home.feedbackReady && waitHintSeconds ? (
        <FeedbackNote
          lessonId={home.feedbackReady.lessonId}
          waitHintSeconds={waitHintSeconds}
        />
      ) : null}
      <HomeCards cards={home.cards} teacher={await householdTeacher()} />
    </ChildScreen>
  );
}
