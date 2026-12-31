// 합성 끝점 POST /api/tts/speak(읽어 주기 AI 음성 plan 정한 것 4 · 접점 바, 정본 6.1 '읽어 주기 합성' · 13절 C228 · C255).
// 첫 문장 requireAccess()(쿠키 없으면 401). 문장마다 부르므로 가족과 세션의 주인을 한 질의로 읽는다(13절 C366). 나머지(같은 출처 403 · 본문 413 · 값 400 · 쉬는 중 503 · Google 합성)는 server/tts/speak.ts 다.
// 기록 · 상태 판정 · 알림은 응답 뒤(after)에 한다. 답과 로그에 글 · 이름 · 인증 값이 없다.
import { after, type NextRequest } from "next/server";
import { requireAccess } from "@/server/access/guard";
import { handleTtsSpeak, readTtsSpeak } from "@/server/tts/speak";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const access = await requireAccess(() => readTtsSpeak(request));
  return handleTtsSpeak(access, { schedule: (task) => after(task) });
}
