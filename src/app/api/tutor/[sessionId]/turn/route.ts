// AI 읽기 수업의 한 차례 POST /api/tutor/[sessionId]/turn(6.1 'AI 읽기 수업의 호출' (3) · (4)). 답 · 질문 · 다시 물어보기를 받고, 선생님의 말을 줄마다 흘려보낸다.
import { after } from "next/server";
import { requireAccess } from "@/server/access/guard";
import { probeTtsIfDue } from "@/server/tts/probe";
import { answerTurn, tutorDeps } from "@/server/tutor";

export const dynamic = "force-dynamic";
/**
 * 가장 긴 차례는 약 123초다(호출 60초 · 쉼 3초 · 다시 보낸 호출 60초). 설정한 시간이 길거나 거절이 늦게 와도 이 한도를 넘지 않게
 * 부르는 쪽(src/server/tutor/call.ts 의 TURN_LIMIT_MS, 이 값과 같다)이 막는다. 배포 설정 칸이라 상수로 둔다(6.1).
 */
export const maxDuration = 150;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const family = await requireAccess();
  const { response, done } = await answerTurn(
    request,
    (await params).sessionId,
    tutorDeps(family),
  );
  // 브라우저가 닫혀도 응답을 끝까지 받아 저장한다
  if (done) after(done);
  // 이 수업은 기기 음성을 쓰지 않으므로, 목소리가 쉬는 중이면 홈에 가지 않아도 풀리게 한다(8절 '확인 호출')
  after(() => probeTtsIfDue());
  return response;
}
