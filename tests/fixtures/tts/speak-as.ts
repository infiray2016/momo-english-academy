// 합성 끝점의 처리를 접근 확인 없이 부르는 시험용 길. 끝점은 requireAccess() 로 가족과 세션의 주인을 읽어 넘기고, 여기서는 시험이 정한 값을 넘긴다.
// 접근 확인까지 이은 길은 family-access · family-cost · two-families 가 본다.
import { HOME_FAMILY_ID } from "@/core/family/home";
import type { AccessFamily, FamilySession } from "@/server/access/family";
import {
  handleTtsSpeak,
  readTtsSpeak,
  type TtsSpeakDeps,
} from "@/server/tts/speak";

export async function speakAs(
  request: Request,
  {
    familyId = HOME_FAMILY_ID,
    session = { kind: "none" },
    ...deps
  }: TtsSpeakDeps & { familyId?: string; session?: FamilySession } = {},
): Promise<Response> {
  const family = { id: familyId, isHome: true, needsCode: false };
  return handleTtsSpeak(
    {
      family: family as AccessFamily,
      session,
      request: await readTtsSpeak(request, deps.monotonic),
    },
    deps,
  );
}
