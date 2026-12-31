// AI 읽기 수업의 지금 상태 GET /api/tutor/[sessionId](6.1 'AI 읽기 수업의 호출' (3)). pulse=1 은 기다리는 동안의 신호, enter=1 은 수업 화면을 새로 여는 요청이다.
import { after } from "next/server";
import { requireAccess } from "@/server/access/guard";
import { probeTtsIfDue } from "@/server/tts/probe";
import { answerOpen, tutorDeps } from "@/server/tutor";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const family = await requireAccess();
  // 목소리가 쉬는 중이면 홈에 가지 않아도 풀리게 한다(8절 '확인 호출'). 기다리는 동안의 신호는 몇 초마다 오므로 뺀다
  if (new URL(request.url).searchParams.get("pulse") !== "1")
    after(() => probeTtsIfDue());
  return answerOpen(request, (await params).sessionId, tutorDeps(family));
}
