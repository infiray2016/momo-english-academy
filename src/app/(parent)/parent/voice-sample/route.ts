// '목소리' 칸의 '듣기' POST /parent/voice-sample(13절 C362). 합성 끝점 /api/tts/speak 를 쓰지 않는 까닭: 부모 쿠키가 /parent 아래에서만 와서 그 끝점은 PIN 을
// 확인하지 못한다. 세션이 없으면 PIN 화면으로 보낸다(부르는 쪽은 이동을 따라가지 않고 알아챈다). 읽는 문장은 서버에 있고 요청에 글 칸이 없다.
import { after, type NextRequest } from "next/server";
import { isSameOrigin, requireAccess } from "@/server/access/guard";
import { readScreenContext } from "@/server/parent/context";
import { requireParent } from "@/server/parent/session";
import { speakVoiceSample, VoiceSampleSchema } from "@/server/parent/voice";

export const dynamic = "force-dynamic";

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;

const refuse = (status: number) => new Response(null, { status });

export async function POST(request: NextRequest) {
  await requireAccess();
  await requireParent();
  if (!isSameOrigin(request)) return refuse(HTTP_FORBIDDEN);
  const parsed = VoiceSampleSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return refuse(HTTP_BAD_REQUEST);
  const screen = await readScreenContext(parsed.data.childId);
  if (!screen.ok) return refuse(HTTP_CONFLICT);
  return speakVoiceSample(screen.ctx, parsed.data, {
    schedule: (task) => after(task),
  });
}
