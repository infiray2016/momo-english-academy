// 요청자가 보내는 링크 둘(다른 가족 spec 설계 2, 13절 C367 · C370). 순수 함수다.
// 비밀 부분은 # 뒤에 둔다. 브라우저가 서버로 보내지 않으므로 서버와 로그에 남지 않는다. 화면이 읽은 뒤 주소에서 지운다(lib/link-code).
import type { FamilyCode } from "@/core/family/code";

/** 초대 링크를 여는 쪽. */
export const JOIN_PATH = "/join";
/** PIN 다시 정하기 링크를 여는 쪽(부모 화면의 문). */
export const PIN_RESET_PATH = "/parent";

const linkOf = (address: string, path: string, code: FamilyCode) => {
  const url = new URL(path, address);
  url.hash = code;
  return url.href;
};

/** 초대 링크. address 는 앱의 주소, code 는 앱이 만든 가족 코드다. 자기 코드를 정하면 통하지 않는다. */
export const inviteLink = (address: string, code: FamilyCode) =>
  linkOf(address, JOIN_PATH, code);

/** PIN 다시 정하기 링크. code 는 families.recovery_lookup 에 찾기값을 둔 값이다. */
export const pinResetLink = (address: string, code: FamilyCode) =>
  linkOf(address, PIN_RESET_PATH, code);
