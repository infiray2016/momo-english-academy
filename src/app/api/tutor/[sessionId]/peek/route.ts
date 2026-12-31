// AI 읽기 수업에서 뜻을 펴 본 기록 POST /api/tutor/[sessionId]/peek(6.1 'AI 읽기 수업의 호출' (3)).
import { requireAccess } from "@/server/access/guard";
import { answerPeek, tutorDeps } from "@/server/tutor";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const family = await requireAccess();
  return answerPeek(request, (await params).sessionId, tutorDeps(family));
}
