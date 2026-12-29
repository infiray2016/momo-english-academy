// 이 기기에 지금 아이를 적는 끝점 POST /api/child/remember(여러 자녀 고침 1 I-1 · M-2, 13절 C356). 첫 문장 requireAccess()(쿠키 없으면 401),
// 다른 출처는 403. 몸통은 읽지 않는다 — 서버가 정한 지금 아이만 적고, 정할 수 없거나 이미 적혀 있으면 적지 않는다.
// 서버 액션에서 적지 않는 까닭: 서버 액션이 쿠키를 쓰면 Next 가 쪽을 다시 그려 음성 접점이 새로 만들어지고 소리와 듣기가 끊긴다.
import type { NextRequest } from "next/server";
import { isSameOrigin, requireAccess } from "@/server/access/guard";
import { rememberCurrentChild } from "@/server/profile";

export const dynamic = "force-dynamic";

const HTTP_NO_CONTENT = 204;
const HTTP_FORBIDDEN = 403;

export async function POST(request: NextRequest) {
  await requireAccess();
  if (!isSameOrigin(request))
    return new Response(null, { status: HTTP_FORBIDDEN });
  await rememberCurrentChild();
  return new Response(null, {
    status: HTTP_NO_CONTENT,
    headers: { "cache-control": "no-store" },
  });
}
