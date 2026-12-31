// 회화 화면의 목소리 기록 한 행(13절 C363, 04절 parent_alerts 의 종류 voice_note, 정본 11절 AC-31q): 그 세션의 아이에게 남고, 부모 화면의 알림 수 ·
// 알림 내역 · 아이마다의 수와 홈의 점에 들지 않는다.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  type UnheardNote,
  VOICE_NOTE_KIND,
  type VoiceNote,
} from "@/core/tts/voice-note";
import { parentAlerts } from "@/db/schema/operations";
import { recordVoiceNote } from "@/server/alerts/voice-note";
import type { Db } from "@/server/db";
import { readHome } from "@/server/home";
import {
  countChildAlerts,
  countOpenAlerts,
  readAlerts,
} from "@/server/parent/alerts";
import { type ParentContext, readParentContext } from "@/server/parent/context";
import { addSession } from "./children-fixture";
import { NOW, resetHousehold, setupTalkDb, type TalkDb } from "./talk-fixture";

const STRANGER = "99999999-9999-4999-8999-999999999999";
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
  const read = await readParentContext({ db, now: NOW });
  if (!read) throw new Error("문맥이 없다");
  ctx = read;
});

const rows = () =>
  db.select().from(parentAlerts).where(eq(parentAlerts.kind, VOICE_NOTE_KIND));
const deps = () => ({ db, now: () => NOW });

describe("목소리 기록", () => {
  it("AC-31q 보낸 만큼 그 세션의 아이에게 남고(하루 한 번으로 묶지 않음), 값은 규격 그대로이며 확인 시각이 함께 들어간다", async () => {
    const s = await addSession(db, ctx.profileId, "talk");
    const opened: VoiceNote = { s, did: "open_ai", br: "iPad Safari 27.0" };
    const silent: VoiceNote = {
      s,
      did: "silent",
      why: "timeout",
      ae: "running",
      br: "iPad Safari 27.0",
    };
    expect(await recordVoiceNote(opened, deps())).toBe(true);
    expect(await recordVoiceNote(opened, deps())).toBe(true);
    expect(await recordVoiceNote(silent, deps())).toBe(true);
    const saved = await rows();
    expect(saved).toHaveLength(3);
    expect(saved.filter((r) => r.thresholdKey === null)).toHaveLength(2);
    expect(saved.find((r) => r.thresholdKey === "timeout")).toMatchObject({
      profileId: ctx.profileId,
      value: silent,
      learningDay: "2026-10-22",
      createdAt: NOW,
      acknowledgedAt: NOW,
    });
  });

  it("AC-31q 없는 세션이면 넣지 않는다", async () => {
    expect(
      await recordVoiceNote(
        { s: STRANGER, did: "open_ai", br: "iPad" },
        deps(),
      ),
    ).toBe(false);
    expect(await rows()).toEqual([]);
  });

  it("C378 못 들은 듣기는 말하기 · 쓰기 수업에서도 듣기마다 한 줄이고, 알림 수에 들지 않는다", async () => {
    for (const [i, area] of (
      ["speaking", "writing", "talk"] as const
    ).entries()) {
      const s = await addSession(db, ctx.profileId, area);
      const note: UnheardNote = {
        s,
        did: "unheard",
        br: "iPad Safari 27.0",
        l: {
          o: "no-result",
          by: "button",
          d: 4100,
          snd: false,
          tv: { p: "device", dn: 1 },
          dt: "0a1b2c3d",
          at: NOW.getTime(),
        },
      };
      expect(await recordVoiceNote(note, deps())).toBe(true);
      const saved = await rows();
      expect(saved).toHaveLength(i + 1);
      expect(saved.find((r) => (r.value as UnheardNote).s === s)).toMatchObject(
        {
          profileId: ctx.profileId,
          thresholdKey: null,
          value: note,
          acknowledgedAt: NOW,
        },
      );
    }
    expect(await countOpenAlerts(ctx)).toBe(0);
    expect(await readAlerts(ctx)).toEqual([]);
  });

  it("AC-31q 알림 수 · 알림 내역 · 아이마다의 수 · 홈의 점에 들지 않는다", async () => {
    const s = await addSession(db, ctx.profileId, "talk");
    await recordVoiceNote({ s, did: "press", why: "ctx", br: "iPad" }, deps());
    expect(await rows()).toHaveLength(1);
    expect(await countOpenAlerts(ctx)).toBe(0);
    expect(await countChildAlerts(ctx)).toEqual(new Map());
    expect(await readAlerts(ctx)).toEqual([]);
    expect((await readHome({ db, now: NOW }))?.parentDot).toBe(false);
  });
});
