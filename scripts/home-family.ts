// 개발 도구는 요청자의 집의 수업만 읽는다(다른 가족 spec 설계 4 의 20번, 13절 C366). 다른 집을 고르는 인자는 두지 않는다.
import { eq } from "drizzle-orm";
import { HOME_FAMILY_ID } from "../src/core/family/home";
import { profiles, sessions } from "../src/db/schema/learning";
import type { DbOrTx } from "../src/server/db";

/** 요청자의 집 아이들의 수업 id(부분 질의). 아이의 수업이나 답을 읽는 질의는 모두 이것으로 좁힌다. */
export function homeSessionIds(db: DbOrTx) {
  return db
    .select({ id: sessions.id })
    .from(sessions)
    .innerJoin(profiles, eq(profiles.id, sessions.profileId))
    .where(eq(profiles.familyId, HOME_FAMILY_ID));
}
