import "server-only";

// 읽기 수업의 '지금 아이'. 이 폴더에서 아이를 읽는 자리는 여기 하나다. 여러 자녀와 합칠 때 이 파일의 readTutorChild 만 고친다.
import type { Masker } from "@/core/ai/mask";
import { callNameOf } from "@/core/profile/call-name";
import type { AccessFamily } from "@/server/access/family";
import { maskerFor } from "@/server/ai/run";
import type { Db } from "@/server/db";
import { readHouseholdProfile } from "@/server/profile";
import { getOutputCheckLists } from "@/server/seed-lists";

/** callName 은 {NAME} 자리에 채우는 호칭이다. 저장하는 글과 보내는 글에는 쓰지 않는다. */
export type TutorChild = { id: string; callName: string };

/** family 는 끝점의 requireAccess() 가 돌려준 가족이다. 있으면 다시 읽지 않는다. */
export async function readTutorChild(
  db: Db,
  family?: AccessFamily,
): Promise<TutorChild | null> {
  const profile = await readHouseholdProfile({ db, family });
  if (!profile) return null;
  const { id, englishName, toriNickname } = profile;
  return { id, callName: callNameOf({ englishName, nickname: toriNickname }) };
}

/** 아이의 글에서 이름 · 전화번호 · 주소를 가리는 함수. 다른 AI 호출과 같은 목록을 쓴다. */
export const readTutorMasker = (db: Db, childId: string): Promise<Masker> =>
  maskerFor(
    db,
    childId,
    getOutputCheckLists()
      .forbidden.patterns.filter((p) => p.category === "contact")
      .map((p) => p.regex),
  );
