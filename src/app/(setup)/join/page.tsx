// 초대 링크를 여는 쪽(다른 가족 spec 설계 2, 13절 C367). 쿠키 없는 기기는 proxy 가 접근 코드 화면(/access)으로 다시 쓰고, 주소는 그대로라
// 그 화면이 # 뒤의 코드를 읽는다. 이미 들어와 있는 기기는 proxy 를 지나 이 쪽에 오며, 집 이름을 똑같이 묻는다.
// 아이의 것을 보이지 않으므로 requireAccess() 를 부르지 않는다(tests/unit/access-gate.test.ts 의 허용 목록). 앞 코드로 들어온 기기 · 멈춘 집의
// 기기도 새 링크를 쓸 수 있어야 한다.
import { hasValidAccess } from "@/server/access/guard";
import { AccessCodeForm } from "../access/access-code-form";

export default async function JoinPage() {
  return <AccessCodeForm entered={await hasValidAccess()} />;
}
