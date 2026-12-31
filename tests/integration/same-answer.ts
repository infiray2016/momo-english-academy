// 답 id 가 겹친 때(다른 가족 spec 설계 4 의 16번): AI 를 기다리는 사이에 다른 집의 수업이 같은 답 id 로 먼저 저장된 것처럼 만든다. 답 id 를 앞에서
// 이미 견준 뒤라서, 저장이 겹친 다음에 읽는 자리만 남는다. 이름은 지어낸 값이다.
import { randomUUID } from "node:crypto";
import { attempts, profiles, sessions } from "@/db/schema/learning";
import { families } from "@/db/schema/operations";
import { createAnthropicClient } from "@/server/ai/client";
import type { Db } from "@/server/db";
import type { FakeAnthropic } from "../fixtures/ai/fake-anthropic";

/** 먼저 저장된 다른 집의 답에만 있는 글. */
export const OTHER_HOUSE_MARK = "옆집만 아는 이야기";

/** 첫 AI 호출이 답하기 전에 다른 집의 수업에 같은 답 id 의 답을 넣는 가짜 연결. */
export function clientRacingWith(
  db: Db,
  fake: FakeAnthropic,
  answer: Pick<
    typeof attempts.$inferInsert,
    "clientAttemptId" | "activityNo" | "input" | "aiFeedback"
  >,
) {
  let saved = false;
  const client = createAnthropicClient({
    env: { ANTHROPIC_API_KEY: "test-key" },
    fetch: async (...args: Parameters<typeof fake.fetch>) => {
      if (!saved) {
        saved = true;
        await saveInOtherHouse(db, answer);
      }
      return fake.fetch(...args);
    },
  });
  return () => client;
}

async function saveInOtherHouse(
  db: Db,
  answer: Parameters<typeof clientRacingWith>[2],
): Promise<void> {
  const at = new Date();
  const [family] = await db
    .insert(families)
    .values({ label: "옆집", status: "active", createdAt: at })
    .returning({ id: families.id });
  const profileId = randomUUID();
  await db.insert(profiles).values({
    id: profileId,
    familyId: family?.id ?? "",
    displayName: "옆집 아이",
    englishName: "Next",
    avatar: "fox",
    topicBundle: "animals",
    alphabetStart: false,
  });
  const [session] = await db
    .insert(sessions)
    .values({
      profileId,
      area: "writing",
      kind: "regular",
      status: "in_progress",
      startedAt: at,
    })
    .returning({ id: sessions.id });
  await db.insert(attempts).values({
    ...answer,
    sessionId: session?.id ?? "",
    attemptedAt: at,
    status: "done",
  });
}
