// 초대받은 집이 처음 시작하는 차례(다른 가족 spec 설계 2 의 C367, 13절 C366 ~ C371): 안내와 동의 → PIN → 자기 코드 → 아이 만들기. 순수 함수다.
// 어디까지 했는지는 저장된 것만 보고 정한다. 중간에 닫았다가 어느 기기에서 다시 열어도 멈춘 자리에서 이어진다.

/** child 는 아이를 만들 차례다(첫 실행 화면). */
export type SetupStep = "consent" | "pin" | "code" | "child";

export const SETUP_PATH = "/welcome";

export function setupStepOf({
  isHome,
  isAgreed,
  hasPin,
  needsCode,
}: {
  /** 요청자의 집. 첫 실행이 PIN 과 아이를 함께 만들므로 앞의 셋을 거치지 않는다. */
  isHome: boolean;
  /** 지금 판의 안내에 동의했는가. */
  isAgreed: boolean;
  hasPin: boolean;
  /** 자기 코드를 아직 정하지 않았는가. */
  needsCode: boolean;
}): SetupStep {
  if (isHome) return "child";
  if (!isAgreed) return "consent";
  if (!hasPin) return "pin";
  return needsCode ? "code" : "child";
}
