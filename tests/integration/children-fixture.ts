// 아이가 둘인 집의 통합 시험 바탕(여러 자녀 spec, 13절 C356 — two-children · child-call-owner 가 같이 쓴다). 아이를 첫 실행과 같은 행으로
// 넣고, 쿠키 통(cookie-jar)에 접근 쿠키와 지금 아이 쿠키를 담는다. 이름은 지어낸 값이다.
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull, max } from "drizzle-orm";
import { z } from "zod";
import { ACCESS_COOKIE_NAME, issueAccessToken } from "@/core/access-token";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { childCookieText } from "@/core/profile/current-child";
import {
  AVATARS,
  firstRunSettingKeys,
  householdRowsOf,
  TOPIC_BUNDLES,
} from "@/core/profile/start";
import type { Area } from "@/core/seed/structure";
import { lessons } from "@/db/schema/content";
import {
  attempts,
  profiles,
  profileTracks,
  sessions,
  unitProgress,
} from "@/db/schema/learning";
import {
  aiCalls,
  aiStatus,
  families,
  parentAlerts,
  parentAuth,
  progressEvents,
  settings,
} from "@/db/schema/operations";
import { hashAccessCode } from "@/server/access/code";
import type { Db } from "@/server/db";
import { readOpenLevels } from "@/server/seed/open-levels";
import { getSettings } from "@/server/settings";
import {
  defaultSettings,
  referenceSet,
  writingLesson,
} from "../fixtures/seed/builders";
import { jar } from "./cookie-jar";
import { NOW, SAVED_AT, setupTalkDb, type TalkDb } from "./talk-fixture";

/** 시험의 오늘 · 어제 학습일(NOW 기준). */
export const TODAY = "2026-10-22";
export const YESTERDAY = "2026-10-21";
/** 아무 집의 코드도 아닌 접근 코드의 해시. 코드를 바꾸는 일은 키 재료가 풀려야 한다. */
const ACCESS_KEY = await hashAccessCode(randomBytes(8).toString("hex"));
/** 시험이 시계를 어디에 두어도 만료되지 않게 넉넉히 준다. */
const ACCESS_SECONDS = 10 * 365 * 86_400;
const NONCE_BYTES = 16;

// ── 기기 ──

/** 접근 쿠키만 있는 새 기기. */
export async function newDevice(): Promise<void> {
  process.env.ACCESS_CODE_HASH = ACCESS_KEY;
  jar.values.clear();
  jar.read.length = 0;
  jar.written.length = 0;
  jar.closed = false;
  jar.values.set(
    ACCESS_COOKIE_NAME,
    await issueAccessToken({
      keyMaterial: ACCESS_KEY,
      now: NOW,
      ttlSeconds: ACCESS_SECONDS,
      nonce: new Uint8Array(randomBytes(NONCE_BYTES)),
    }),
  );
}

/** 이 기기에서 그 아이를 골랐다(실제 쿠키 이름을 그대로 적는다 — 이름이 바뀌면 시험이 알아챈다). */
export function pick(childId: string, learningDay = TODAY): void {
  jar.values.set("momo_child", childCookieText({ childId, learningDay }));
}

// ── DB ──

const composition = writingLesson(referenceSet(defaultSettings()), 6);
export const COMPOSITION_LEVEL = composition.level;

/** 회화 시험 DB(작은 틀 1단계)에 쓰기 6단계 견본 수업(생각 꺼내기 · 초고) 하나를 더한다. */
export async function setupChildrenDb(): Promise<TalkDb> {
  const talk = await setupTalkDb();
  const [row] = await talk.db
    .select({ r: max(lessons.revision) })
    .from(lessons);
  const revision = Number(row?.r ?? 0);
  const { lesson, level, unit } = composition;
  await talk.db.insert(lessons).values({
    area: "writing",
    level,
    unit,
    kind: "assigned",
    lessonNo: 1,
    topicVariant: 1,
    listTitle: lesson.title,
    content: {
      ...lesson,
      kind: "assigned",
      lessonNo: 1,
      variant: 1,
      revision,
      correction: 0,
    },
    newWords: [...lesson.newWords],
    unitWords: [...lesson.unitWords],
    generation: lesson.generation,
    revision,
    correction: 0,
  });
  return talk;
}

/** 가족 줄만 읽히고 그 밖의 읽기는 실패하는 DB. 접근 확인은 지났으나 그 뒤의 읽기가 실패한 때를 만든다. */
export function familyOnlyDb(db: Db): unknown {
  return {
    select: (...fields: Parameters<Db["select"]>) => ({
      from: (table: unknown) => {
        if (table !== families) throw new Error("DB 를 읽지 못했다");
        return db.select(...fields).from(families);
      },
    }),
  };
}

export async function emptyHousehold(db: Db): Promise<void> {
  await db.delete(profiles);
  await db.delete(parentAuth);
  await db.delete(parentAlerts);
  await db.delete(aiCalls);
  await db.delete(aiStatus);
}

/** 첫 실행이 만드는 것과 같은 행으로 아이 하나를 더한다(PIN 은 집에 하나라 넣지 않는다). */
export async function addChild(
  db: Db,
  child: {
    displayName: string;
    englishName: string;
    startLevels: Partial<Record<Area, number>>;
    order?: number;
    /** 적지 않으면 우리 집이다. */
    familyId?: string;
  },
): Promise<string> {
  const profileId = randomUUID();
  const values = await getSettings(
    Object.fromEntries(firstRunSettingKeys().map((k) => [k, z.unknown()])),
    { db },
  );
  const [version] = await db
    .select({ v: max(settings.version) })
    .from(settings);
  const rows = householdRowsOf(
    {
      pin: "246813",
      displayName: child.displayName,
      englishName: child.englishName,
      avatar: AVATARS[0].id,
      topicBundle: TOPIC_BUNDLES[0].id,
      alphabetUnknown: false,
      startLevels: child.startLevels,
      mic: { result: "not_checked" },
    },
    {
      profileId,
      values,
      open: await readOpenLevels({ db }),
      seedRevision: (await lessonOf(db, "talk")).revision,
      settingsVersion: Number(version?.v ?? 0),
      now: SAVED_AT,
    },
  );
  await db.insert(profiles).values({
    ...rows.profile,
    teacherKey: "mina",
    familyId: child.familyId ?? HOME_FAMILY_ID,
  });
  await db.insert(profileTracks).values(rows.tracks);
  await db.insert(settings).values([
    ...rows.profileSettings,
    {
      key: "profile.order",
      scope: "profile" as const,
      profileId,
      value: child.order ?? 0,
      version: Number(version?.v ?? 0) + rows.profileSettings.length + 1,
    },
  ]);
  await db.insert(unitProgress).values(rows.unitProgress);
  await db.insert(progressEvents).values(rows.events);
  return profileId;
}

export async function lessonOf(db: Db, area: Area, level = 1) {
  const [row] = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.area, area),
        eq(lessons.level, level),
        eq(lessons.unit, 1),
        eq(lessons.kind, "assigned"),
        eq(lessons.lessonNo, 1),
        eq(lessons.topicVariant, 1),
      ),
    );
  if (!row) throw new Error(`수업 행 없음(${area} ${level}단계)`);
  return row;
}

/** 그 아이의 수업 세션 하나를 바로 넣는다. */
export async function addSession(
  db: Db,
  profileId: string,
  area: Area,
  over: Partial<typeof sessions.$inferInsert> & { level?: number } = {},
): Promise<string> {
  const level = over.level ?? 1;
  const lesson = await lessonOf(db, area, level);
  const [row] = await db
    .insert(sessions)
    .values({
      profileId,
      area,
      level,
      unit: 1,
      lessonId: lesson.id,
      kind: "regular",
      status: "in_progress",
      startedAt: NOW,
      seedRevision: lesson.revision,
      seedCorrection: lesson.correction,
      ...over,
    })
    .returning({ id: sessions.id });
  if (!row) throw new Error("세션을 넣지 못했다");
  return row.id;
}

export async function addAttempt(
  db: Db,
  sessionId: string,
  activityNo: number,
  input: unknown,
  over: Partial<typeof attempts.$inferInsert> = {},
): Promise<string> {
  const clientAttemptId = randomUUID();
  await db.insert(attempts).values({
    sessionId,
    clientAttemptId,
    activityNo,
    input,
    attemptedAt: NOW,
    status: "done",
    ...over,
  });
  return clientAttemptId;
}

/** 여러 자녀의 설정 키 넷의 모든 행을 지운다(설정을 아직 넣지 않은 DB). */
export async function dropChildSettings(db: Db): Promise<void> {
  for (const key of [
    "profile.max_count",
    "profile.ask_daily",
    "profile.order",
    "profile.former_names",
  ])
    await db.delete(settings).where(eq(settings.key, key));
}

export async function setAskDaily(db: Db, value: boolean): Promise<void> {
  await db
    .update(settings)
    .set({ value })
    .where(
      and(eq(settings.key, "profile.ask_daily"), isNull(settings.profileId)),
    );
}
