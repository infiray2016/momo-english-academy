// 회화 화면의 목소리 기록 끝점 POST /api/voice-note(13절 C363, 꼴은 core/tts/voice-note). 첫 문장 requireAccess()(쿠키 없으면 401), 다른 출처는 403,
// 몸통이 길면 413, 규격에 안 맞으면 400, 되면 204(그 세션이 없으면 넣지 않고 204), DB 오류면 갈래 이름만 로그에 남기고 503.
import type { NextRequest } from "next/server";
import { z } from "zod";
import { UnheardNoteSchema, VoiceNoteSchema } from "@/core/tts/voice-note";
import { isSameOrigin, requireAccess } from "@/server/access/guard";
import { recordVoiceNote } from "@/server/alerts/voice-note";
import { now } from "@/server/clock";
import { dbErrorTag } from "@/server/db/safe-error";

export const dynamic = "force-dynamic";

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_LARGE = 413;
const HTTP_UNAVAILABLE = 503;
/** 몸통 글자 수 상한(기술 값 — 규격의 칸을 다 채워도 넘지 않는다). */
const BODY_MAX_CHARS = 2000;
const NoteSchema = z.union([VoiceNoteSchema, UnheardNoteSchema]);

const answer = (status: number) =>
  new Response(null, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: NextRequest) {
  await requireAccess();
  if (!isSameOrigin(request)) return answer(HTTP_FORBIDDEN);
  const text = await request.text().catch(() => "");
  if (text.length > BODY_MAX_CHARS) return answer(HTTP_TOO_LARGE);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return answer(HTTP_BAD_REQUEST);
  }
  const parsed = NoteSchema.safeParse(body);
  if (!parsed.success) return answer(HTTP_BAD_REQUEST);
  try {
    await recordVoiceNote(parsed.data, { now });
  } catch (error) {
    console.error(`목소리 기록 실패(${dbErrorTag(error)})`);
    return answer(HTTP_UNAVAILABLE);
  }
  return answer(HTTP_NO_CONTENT);
}
