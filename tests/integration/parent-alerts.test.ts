// 부모 화면 '알림 내역' · '기기'의 서버 몫(부모 화면 1차 묶음 사 — AC-5c 부모 몫 · AC-8e 확인 몫 · AC-28j 부모 몫 · AC-P9). 알림은 실제로 만드는
// 함수로 넣고, 확인한 뒤의 DB 와 홈 부모 메뉴의 점을 본다.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AI_STATUS_CLEAR } from "@/core/ai/down";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { TTS_STATUS_CLEAR } from "@/core/tts/down";
import { profiles } from "@/db/schema/learning";
import { aiStatus, parentAlerts } from "@/db/schema/operations";
import { ttsStatus } from "@/db/schema/tts";
import { AI_STATUS_ROW_ID, updateAiStatus } from "@/server/ai/status";
import { createAlertOnce } from "@/server/ai/store";
import { recordDeviceAlert } from "@/server/alerts/device";
import type { Db } from "@/server/db";
import { readHome } from "@/server/home";
import {
  acknowledgeAlert,
  countOpenAlerts,
  readAlerts,
  readDeviceStatus,
} from "@/server/parent/alerts";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  MS_PER_MINUTE,
  NOW,
  resetHousehold,
  setHouseholdSetting,
  setupTalkDb,
  type TalkDb,
} from "./talk-fixture";

const RECENT = TEST_SETTINGS["parent.recent_items"].value;
const TODAY = "2026-10-22";
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * MS_PER_MINUTE);

let setup: TalkDb;
let db: Db;
let ctx: ParentContext;

beforeAll(async () => {
  setup = await setupTalkDb();
  db = setup.db;
});
afterAll(async () => {
  await setup.testDb.drop();
});
beforeEach(async () => {
  await resetHousehold(db);
  await db.delete(parentAlerts);
  await db.delete(ttsStatus);
  await setHouseholdSetting(db, "tts.mode", "off");
  const read = await readParentContext({ db, now: NOW });
  if (!read) throw new Error("문맥이 없다");
  ctx = read;
});

/** 알림 한 줄을 넣고 id 를 돌려준다. profileId 를 적지 않으면 집 전체 알림이다. */
async function add(
  over: Partial<typeof parentAlerts.$inferInsert> = {},
): Promise<string> {
  const [row] = await db
    .insert(parentAlerts)
    .values({
      familyId: HOME_FAMILY_ID,
      kind: "cost",
      learningDay: TODAY,
      createdAt: minutesAgo(1),
      ...over,
    })
    .returning({ id: parentAlerts.id });
  if (!row) throw new Error("알림을 넣지 못했다");
  return row.id;
}
/** 다른 아이. */
async function sibling(): Promise<string> {
  const [mine] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, ctx.profileId));
  if (!mine) throw new Error("프로필이 없다");
  const id = randomUUID();
  await db.insert(profiles).values({ ...mine, id });
  return id;
}
const rowOf = async (id: string) =>
  (await db.select().from(parentAlerts).where(eq(parentAlerts.id, id)))[0];
const homeDot = async () =>
  (await readHome({ db, now: NOW }))?.parentDot ?? null;

describe("알림 내역", () => {
  it("확인하지 않은 것부터 새 차례로, 그 뒤 확인한 것을 parent.recent_items 개까지 보인다", async () => {
    const old = await add({ createdAt: minutesAgo(500) });
    const newer = await add({ createdAt: minutesAgo(5) });
    const done: string[] = [];
    for (let n = 1; n <= RECENT + 1; n += 1)
      done.push(
        await add({ createdAt: minutesAgo(n * 10), acknowledgedAt: NOW }),
      );
    const alerts = await readAlerts(ctx);
    expect(alerts.map((a) => a.id)).toEqual([
      newer,
      old,
      ...done.slice(0, RECENT),
    ]);
    expect(alerts.map((a) => a.acknowledged).lastIndexOf(false)).toBe(1);
  });

  it("집 전체 알림과 이 아이의 알림만 보이고 센다", async () => {
    const other = await sibling();
    const household = await add();
    const mine = await add({ profileId: ctx.profileId });
    await add({ profileId: other });
    expect((await readAlerts(ctx)).map((a) => a.id).sort()).toEqual(
      [household, mine].sort(),
    );
    expect(await countOpenAlerts(ctx)).toBe(2);
  });

  it("AC-5c 기기가 남긴 마이크 알림이 브라우저 이름과 함께 보인다", async () => {
    await recordDeviceAlert(
      {
        kind: "mic_unavailable",
        code: "not-allowed",
        browser: "iPad Safari 26.1",
      },
      { db, now: () => minutesAgo(3) },
    );
    const [alert] = await readAlerts(ctx);
    expect(alert).toMatchObject({ link: "mic", acknowledged: false });
    expect(alert?.lines).toContain("iPad Safari 26.1");
    expect((await readDeviceStatus(ctx)).lastMicAlert?.id).toBe(alert?.id);
  });

  it("기기 칸의 최근 마이크 알림은 다른 아이의 것이 더 새것이어도 이 아이의 것이다", async () => {
    const mic = { kind: "mic_unavailable", value: { code: "not-allowed" } };
    const mine = await add({
      ...mic,
      profileId: ctx.profileId,
      createdAt: minutesAgo(30),
    });
    await add({
      ...mic,
      profileId: await sibling(),
      createdAt: minutesAgo(1),
    });
    expect((await readDeviceStatus(ctx)).lastMicAlert?.id).toBe(mine);
  });
});

describe("알림 확인", () => {
  it("AC-8e 마지막 알림까지 확인하면 홈 부모 메뉴의 점과 탭의 수가 사라진다. 알림은 목록에 남는다", async () => {
    await createAlertOnce(db, {
      familyId: HOME_FAMILY_ID,
      kind: "cost",
      profileId: null,
      thresholdKey: "ai.daily_cost_alert_usd",
      learningDay: TODAY,
      value: { threshold: 2_000_000, actual: 2_100_000 },
      createdAt: minutesAgo(9),
      once: "day",
    });
    await add({ profileId: ctx.profileId });
    const [first, second] = await readAlerts(ctx);
    if (!first || !second) throw new Error("알림이 없다");
    expect(await acknowledgeAlert(ctx, { id: first.id })).toEqual({ ok: true });
    expect(await homeDot()).toBe(true);
    expect(await countOpenAlerts(ctx)).toBe(1);
    expect(await acknowledgeAlert(ctx, { id: second.id })).toEqual({
      ok: true,
    });
    expect(await homeDot()).toBe(false);
    expect(await countOpenAlerts(ctx)).toBe(0);
    expect(await readAlerts(ctx)).toHaveLength(2);
  });

  it("다시 눌러도 처음 확인한 시각이 남는다", async () => {
    const id = await add();
    await acknowledgeAlert(ctx, { id });
    const later = { ...ctx, now: new Date(NOW.getTime() + MS_PER_MINUTE) };
    expect(await acknowledgeAlert(later, { id })).toEqual({ ok: true });
    expect((await rowOf(id))?.acknowledgedAt).toEqual(NOW);
  });

  it("다른 아이의 알림 · 없는 id · 꼴이 다른 입력은 거부하고 아무것도 바꾸지 않는다", async () => {
    const id = await add({ profileId: await sibling() });
    expect(await acknowledgeAlert(ctx, { id })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect((await rowOf(id))?.acknowledgedAt).toBeNull();
    expect(await acknowledgeAlert(ctx, { id: randomUUID() })).toEqual({
      ok: false,
      reason: "not_found",
    });
    for (const input of [null, {}, { id: "1" }, { id, all: true }])
      expect(await acknowledgeAlert(ctx, input)).toEqual({
        ok: false,
        reason: "invalid",
      });
  });
});

describe("기기 상태", () => {
  it("쉬지 않으면 비어 있고, AI 가 쉬면 까닭과 두 시각이 있다", async () => {
    expect(await readDeviceStatus(ctx)).toMatchObject({
      ai: null,
      voice: { state: "off" },
      lastMicAlert: null,
      discardMode: TEST_SETTINGS["speech.discard_mode"].value,
    });
    const nextCheckAt = new Date(NOW.getTime() + MS_PER_MINUTE);
    await db.insert(aiStatus).values({
      id: AI_STATUS_ROW_ID,
      ...AI_STATUS_CLEAR,
      resting: true,
      reason: "connection",
      nextCheckAt,
    });
    expect((await readDeviceStatus(ctx)).ai).toMatchObject({
      reason: "connection",
      resumesAt: null,
      nextCheckAt,
    });
  });

  it("AC-28j 선생님 목소리의 쉬는 까닭과 다음 확인 시각을 읽고, 없앤 글자 수 상한으로 적힌 지난 행은 풀리는 때 전이어도 정상이다", async () => {
    await setHouseholdSetting(db, "tts.mode", "all");
    expect((await readDeviceStatus(ctx)).voice).toEqual({ state: "ok" });
    const nextCheckAt = new Date(NOW.getTime() + MS_PER_MINUTE);
    const rest = { ...TTS_STATUS_CLEAR, id: 1, resting: true };
    await db
      .insert(ttsStatus)
      .values({ ...rest, reason: "outage", nextCheckAt });
    expect((await readDeviceStatus(ctx)).voice).toEqual({
      state: "rest",
      reason: "outage",
      resumesAt: null,
      nextCheckAt,
    });
    await db.update(ttsStatus).set({
      reason: "safety_chars",
      nextCheckAt: null,
      resumesAt: new Date(NOW.getTime() + MS_PER_MINUTE),
    });
    expect((await readDeviceStatus(ctx)).voice).toEqual({ state: "ok" });
  });

  describe("하루 상한으로 쉬는 중이라고 적힌 지난 행이 있을 때 기록 탭을 먼저 열어도(C46 · C343)", () => {
    beforeEach(async () => {
      await updateAiStatus(db, minutesAgo(60), () => ({
        ...AI_STATUS_CLEAR,
        resting: true,
        reason: "daily_cap",
        startedAt: minutesAgo(60),
        resumesAt: new Date(NOW.getTime() + 10 * MS_PER_MINUTE),
        nextCheckAt: new Date(NOW.getTime() + 10 * MS_PER_MINUTE),
      }));
    });

    it("그 알림을 세지 않는다", async () => {
      expect(
        (await db.select().from(parentAlerts)).filter(
          (a) => a.acknowledgedAt === null,
        ),
      ).toHaveLength(1);
      expect(await countOpenAlerts(ctx)).toBe(0);
    });

    // 수와 목록은 저마다 읽으므로 목록만 읽어도 풀려야 한다
    it("그 알림은 목록에 풀린 것으로 보인다", async () => {
      const [alert] = await readAlerts(ctx);
      expect(alert?.acknowledged).toBe(true);
      expect(alert?.lines.join()).toContain("풀렸습니다");
    });
  });
});
