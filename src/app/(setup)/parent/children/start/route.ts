// '이 기기에서 바로 시작' POST /parent/children/start(여러 자녀 spec 설계 5, 13절 C356): 이 기기의 아이를 새 아이로 적고 부모 세션을 닫는다.
// 서버 액션으로 하지 않는 까닭: 액션이 쿠키를 바꾸면 Next 가 지금 쪽을 다시 그리는데, 부모 세션이 이미 닫혀 PIN 화면으로 가는 이동이 홈을 여는 이동과
// 겹친다. 주소가 /parent 아래인 까닭: 부모 쿠키가 그 아래에서만 온다. 세션이 없으면 PIN 화면으로 보낸다(부르는 쪽은 이동을 따라가지 않고 알아챈다).
import type { NextRequest } from "next/server";
import { isSameOrigin, requireAccess } from "@/server/access/guard";
import { closeParentSession, requireParent } from "@/server/parent/session";
import { readHouseholdChildren } from "@/server/profile";
import { giveChildCookie } from "@/server/profile/child-cookie";

export const dynamic = "force-dynamic";

const HTTP_NO_CONTENT = 204;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;

export async function POST(request: NextRequest) {
  await requireAccess();
  await requireParent();
  if (!isSameOrigin(request))
    return new Response(null, { status: HTTP_FORBIDDEN });
  const body: { childId?: unknown } | null = await request
    .json()
    .catch(() => null);
  const child = (await readHouseholdChildren()).find(
    ({ id }) => id === body?.childId,
  );
  if (!child) return new Response(null, { status: HTTP_NOT_FOUND });
  await giveChildCookie(child.id);
  await closeParentSession();
  return new Response(null, {
    status: HTTP_NO_CONTENT,
    headers: { "cache-control": "no-store" },
  });
}
