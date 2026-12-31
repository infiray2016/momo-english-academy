// 멈춘 집의 화면(다른 가족 spec 설계 5 그림 11, 13절 C366). requireAccess() 가 403 을 내면 어느 쪽에서든 이 판이 나온다.
// 할 수 있는 일이 없는 화면이라 단추를 두지 않는다. 관문 밖에서도 그려질 수 있어 서버 모듈을 가져오지 않는다(tests/unit/access-gate.test.ts).
import { ChildScreen, PaperBand } from "@/components/board/board";
import { FamilyBoard } from "@/components/session/family-board";
import { APP_NAME, PAUSED_TEXT } from "@/core/family/text";

export default function Forbidden() {
  return (
    <ChildScreen>
      <PaperBand title={APP_NAME} />
      <FamilyBoard
        as="section"
        kind="stuck"
        paperKey="first-run"
        className="gap-5 p-6 sm:p-8"
      >
        <h1 className="font-heading text-[32px] leading-tight break-keep">
          {PAUSED_TEXT.title}
        </h1>
        <p>{PAUSED_TEXT.note}</p>
        <p>{PAUSED_TEXT.parentNote}</p>
      </FamilyBoard>
    </ChildScreen>
  );
}
