// 개발 도구는 요청자의 집의 수업만 읽는다(다른 가족 spec 설계 4 의 20번, 13절 C366). 두 집에 같은 꼴의 수업을 두고 도구 셋의 읽는 함수를 부른다.
// 도구가 받는 인자에는 집이 없으므로 아무것도 좁히지 않고 부른 때가 가장 넓다. 이름과 글은 지어낸 값이다.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TALK_LEAD_TEXT_L3U1 } from "@/core/ai/calls/talk-lead";
import { talkStartAttemptId } from "@/core/conversation/attempt";
import { attempts, sessions } from "@/db/schema/learning";
import { families } from "@/db/schema/operations";
import type { Db } from "@/server/db";
import { readDbLessons as readChecked } from "../../scripts/talk-chat-checks";
import { readDbLessons as readCompared } from "../../scripts/talk-chat-compare";
import { loadTeachSessions } from "../../scripts/teach-metrics";
import {
  addChild,
  addSession,
  emptyHousehold,
  newDevice,
  pick,
  setupChildrenDb,
} from "./children-fixture";
import { NOW, setHouseholdSetting, type TalkDb } from "./talk-fixture";

const stage = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("next/headers", async () => (await import("./cookie-jar")).fakeHeaders);
vi.mock("@/server/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/db")>()),
  getDb: () => stage.db,
}));

const { loadTalkLessonView } = await import("@/server/conversation");

let talk: TalkDb;
let db: Db;
/** 집마다의 수업: 말하기 하나와 회화 하나. */
const home = { speaking: "", talk: "" };
const guest = { speaking: "", talk: "" };

beforeAll(async () => {
  talk = await setupChildrenDb();
  db = talk.db;
  stage.db = db;
  await emptyHousehold(db);
  await newDevice();
  const [invited] = await db
    .insert(families)
    .values({
      label: "초대한 집",
      status: "active",
      codeLookup: "초대한 집의 코드",
      createdAt: NOW,
    })
    .returning();
  if (!invited) throw new Error("초대한 집을 넣지 못했다");
  const startLevels = { reading: 1, talk: 1 } as const;
  const mine = await addChild(db, {
    displayName: "하나",
    englishName: "Hana",
    startLevels,
  });
  const theirs = await addChild(db, {
    displayName: "두리",
    englishName: "Duri",
    startLevels,
    familyId: invited.id,
  });
  for (const [of, child] of [
    [home, mine],
    [guest, theirs],
  ] as const) {
    of.speaking = await addSession(db, child, "speaking");
    of.talk = await addSession(db, child, "talk", { talkSegment: "greeting" });
  }
  // 이야기 방식의 처음 기록은 앱이 만들고, 다른 집에는 같은 것을 옮겨 둔다
  pick(mine);
  await setHouseholdSetting(db, "talk.lead_mode", "chat");
  await loadTalkLessonView(
    { sessionId: home.talk },
    { db, now: () => NOW, leadText: () => TALK_LEAD_TEXT_L3U1 },
  );
  const [opening] = await db
    .select()
    .from(attempts)
    .where(eq(attempts.clientAttemptId, talkStartAttemptId(home.talk)));
  if (!opening) throw new Error("회화의 처음 기록이 없다");
  const { id: _, ...copy } = opening;
  await db.insert(attempts).values({
    ...copy,
    sessionId: guest.talk,
    clientAttemptId: talkStartAttemptId(guest.talk),
  });
}, 120_000);
afterAll(async () => {
  await talk?.testDb.drop();
});

/** 도구가 낸 수업과, 읽지 못해 건너뛴 수업(앞 여덟 자). 어느 쪽이든 그 수업을 읽은 것이다. */
const seen = (
  read: { lessons: { sessionId: string }[]; skipped: string[] },
  id: string,
) =>
  read.lessons.some((lesson) => lesson.sessionId === id) ||
  read.skipped.some((line) => line.includes(id.slice(0, 8)));

describe("개발 도구는 요청자의 집의 수업만 읽는다", () => {
  it("두 집에 같은 수업이 있다", async () => {
    expect(await db.$count(sessions)).toBe(4);
    expect(await db.$count(attempts)).toBe(2);
  });

  it("수업 기록의 셈(teach-metrics)", async () => {
    const read = await loadTeachSessions(db, {
      areas: ["speaking"],
      by: "area",
      items: false,
    } as Parameters<typeof loadTeachSessions>[1]);
    expect(read).toHaveLength(1);
  });

  it("이야기 방식의 점검(talk-chat-checks)", async () => {
    const read = await readChecked(talk.testDb.url, {
      since: null,
      sessions: [],
    });
    expect(seen(read, home.talk)).toBe(true);
    expect(seen(read, guest.talk)).toBe(false);
    // 다른 집의 수업을 앞 글자로 골라도 나오지 않는다
    const picked = await readChecked(talk.testDb.url, {
      since: null,
      sessions: [guest.talk.slice(0, 8)],
    });
    expect(picked.lessons).toEqual([]);
    expect(picked.skipped).toEqual([]);
  });

  it("이야기 방식의 비교(talk-chat-compare)", async () => {
    const args = { mode: "chat", since: null, contactPatterns: [] } as const;
    const read = await readCompared(talk.testDb.url, { ...args, sessions: [] });
    expect(seen(read, home.talk)).toBe(true);
    expect(seen(read, guest.talk)).toBe(false);
    const picked = await readCompared(talk.testDb.url, {
      ...args,
      sessions: [guest.talk.slice(0, 8)],
    });
    expect(picked.lessons).toEqual([]);
    expect(picked.skipped).toEqual([]);
  });
});
