// AI 읽기 수업의 세 단추 POST /api/tutor/[sessionId]/move: 그만 기다리기 · 그냥 이어서 하기 · 끝내기(6.1 'AI 읽기 수업의 호출' (3)).
import { requireAccess } from "@/server/access/guard";
import { answerMove, tutorDeps } from "@/server/tutor";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const family = await requireAccess();
  return answerMove(request, (await params).sessionId, tutorDeps(family));
}
