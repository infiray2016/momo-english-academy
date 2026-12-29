// e2e 도우미: 이미 넣은 집에 아이를 하나 더한다(여러 자녀 spec, 13절 C356). 행은 insertHousehold 와 같고, PIN 은 집에 하나라 앞 행을 새 것으로
// 바꾼다(시험이 PIN 을 쓰면 여기서 돌려준 값을 쓴다). 카드의 차례는 profile.order 행이다.
import { max } from "drizzle-orm";
import type { FirstRunInput } from "../../src/core/profile/start";
import { parentAuth, settings } from "../../src/db/schema/operations";
import { e2eDb } from "./db";
import { insertHousehold } from "./household";

export async function insertSibling(
  choices: Partial<FirstRunInput> & { teacherKey?: string | null },
  order = 1,
): Promise<{ profileId: string; pin: string }> {
  const db = e2eDb();
  await db.delete(parentAuth);
  const made = await insertHousehold(choices);
  const [version] = await db
    .select({ v: max(settings.version) })
    .from(settings);
  await db.insert(settings).values({
    key: "profile.order",
    scope: "profile",
    profileId: made.profileId,
    value: order,
    version: Number(version?.v ?? 0) + 1,
  });
  return made;
}
