import {
  BigButton,
  BigLink,
  ChildScreen,
  SmallLink,
} from "@/components/board/board";
import { APP_TROUBLE_TEXT } from "@/components/session/app-trouble";
import { FamilyBoard } from "@/components/session/family-board";

const VERSION_KO = "이 수업은 이어서 할 수 없어요. 다시 시작해요";
const LIST_KO = "수업 목록";

/**
 * 수업을 보일 수 없을 때의 판. 앱의 오류 화면(app-trouble.tsx)과 같은 부품이고, 수업의 CSS 가 닿지 않게 수업의 뿌리 밖에 그린다.
 * version: 판이 달라 이을 수 없다 · offline: 여는 요청이 서버에 닿지 않았다 · error: 서버가 열지 못했다
 */
export function TutorNotice(
  props:
    | { kind: "version"; listHref: string }
    | { kind: "offline" | "error"; ko: string; onRetry: () => void },
) {
  const { kind } = props;
  return (
    <ChildScreen className="items-center justify-center">
      <FamilyBoard
        kind="stuck"
        standalone
        center
        paperKey={`tutor:${kind}`}
        className="max-w-3xl gap-8"
      >
        <h1 role="status" className="font-heading text-[28px] leading-snug">
          {kind === "version"
            ? VERSION_KO
            : kind === "offline"
              ? props.ko
              : APP_TROUBLE_TEXT.error}
        </h1>
        {kind === "version" ? (
          <BigLink href={props.listHref}>{LIST_KO}</BigLink>
        ) : (
          <BigButton onClick={props.onRetry}>
            {APP_TROUBLE_TEXT.retry}
          </BigButton>
        )}
        <SmallLink href="/">{APP_TROUBLE_TEXT.home}</SmallLink>
      </FamilyBoard>
    </ChildScreen>
  );
}
