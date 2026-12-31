import "server-only";
// 영역의 단계(부모 화면 1차 묶음 라 — 정본 03 '영역별 단계 바꾸기' 행 · 3.2, spec 설계 2-3 · 6). 셋을 둔다.
// (1) moveTrack: 영역 하나의 지금 단계 · 단원을 옮기는 거래의 공통 몫. 부모의 단계 변경과 프리뷰의 단원 바로 가기(server/preview)가 함께 쓴다.
// (2) changeLevel: 부모의 단계 변경. 그 단계의 시작 단원(changeUnitOf)에서 새 회차로 시작하고, 그 영역의 진행 중 세션은 '보관'으로 둔다(3.2).
// (3) readLevels · readLevelHistory: '진도·단계' 탭의 자료. 단계 · 단원 · 수업 수는 학습 현황의 '영역별 진도'와 같은 함수로 낸다.
// 시각은 문맥에서 받는다. DB 오류 글에는 매개변수가 실릴 수 있어 이름과 코드만 로그에 남긴다.
import { and, desc, eq, inArray, max } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { learningDayOf } from "@/core/learning-day";
import { type Condition, conditionsOf } from "@/core/parent/conditions";
import {
  changeUnitOf,
  LEVEL_CHANGE_SOURCE,
  type LevelEvent,
  type LevelPlace,
  type LevelReason,
  levelEventOf,
  levelHistoryOf,
  levelSinceOf,
  reasonOf,
} from "@/core/parent/level-reason";
import {
  firstRunSettingKeys,
  type SettingRead,
  type UnitEntry,
  unitEntryOf,
} from "@/core/profile/start";
import type { OpenLevels } from "@/core/seed/open-levels";
import {
  ALPHABET_UNIT,
  AREAS,
  type Area,
  LEVEL_MAX,
  LEVEL_MIN,
} from "@/core/seed/structure";
import { profileTracks, sessions, unitProgress } from "@/db/schema/learning";
import { progressEvents, settings } from "@/db/schema/operations";
import { createAlertOnce } from "@/server/ai/store";
import type { Db, DbOrTx, Tx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { snapshotNumber } from "@/server/lesson-list/min-lessons";
import { closeTutorLessonsIn } from "@/server/lesson-list/tutor";
import { readOpenLevels } from "@/server/seed/open-levels";
import { currentSeedRevision } from "@/server/seed/read";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";
import { countUnitDays, hasUnseenFeedback, readGoingAreas } from "./activity";
import type { ParentContext } from "./context";
import { readProgressCells } from "./progress-cells";

const THROUGH_KEY = "seed.complete_through_level";
const MIN_DAYS_KEY = "unit.min_days";

// ── 옮기기 ──────────────────────────────────────────────────────

/** 단원 들기에 드는 값(설정 · 열린 단계 · 지금 시드 개정). 거래를 열기 전에 읽는다. */
export type EntrySource = {
  read: SettingRead;
  open: OpenLevels;
  seedRevision: number;
};

export async function readEntrySource(
  db: Db,
  profileId?: string,
): Promise<EntrySource> {
  const values: Record<string, unknown> = await getSettings(
    Object.fromEntries(firstRunSettingKeys().map((k) => [k, z.unknown()])),
    { db },
  );
  return {
    read: (key) => values[key],
    open: await readOpenLevels({ db, profileId }),
    seedRevision: await currentSeedRevision({ db }),
  };
}

export type TrackMove = {
  track: typeof profileTracks.$inferSelect;
  entry: UnitEntry;
  round: number;
  startRevision: number;
  /** 회차를 새로 넣었는가. */
  started: boolean;
};

/**
 * 영역 하나의 지금 단계 · 단원을 옮긴다. 트랙 행을 잠그고(세션 시작과 같은 잠금) 고른 자리로 바꾼 뒤, 그 단원 회차가 없거나 newRound 면 새 회차를
 * (번호 = 마지막 + 1) 단원 들기(unitEntryOf)와 같은 복사본으로 넣고, 사건 한 행을 남긴다. clearFlags 면 '졸업' · '다음 단계 준비 중' 표시도 풀고,
 * 푼 표시를 사건의 앞 값에 함께 적는다. 트랙이 없으면 undefined.
 */
export async function moveTrack(
  tx: Tx,
  {
    profileId,
    area,
    to: { level, unit },
    newRound,
    clearFlags = false,
    source,
    from: { read, open, seedRevision },
    now,
  }: {
    profileId: string;
    area: Area;
    to: LevelPlace;
    newRound: boolean;
    clearFlags?: boolean;
    /** 사건의 까닭(progress_events target.source). */
    source: string;
    from: EntrySource;
    now: Date;
  },
): Promise<TrackMove | undefined> {
  const [track] = await tx
    .select()
    .from(profileTracks)
    .where(
      and(eq(profileTracks.profileId, profileId), eq(profileTracks.area, area)),
    )
    .for("update");
  if (!track) return undefined;
  const [version] = await tx
    .select({ v: max(settings.version) })
    .from(settings);
  const entry = unitEntryOf({
    profileId,
    area,
    level,
    unit,
    // 부모가 정한 시작과 같은 갈래(parent_adjustment · parent). 까닭 글은 아래에서 source 로 바꾼다
    source: "first_run",
    read,
    open,
    seedRevision,
    settingsVersion: Number(version?.v ?? 0),
    now,
  });
  await tx
    .update(profileTracks)
    .set({
      level,
      unit,
      ...(clearFlags ? { graduated: false, nextLevelPending: false } : {}),
    })
    .where(eq(profileTracks.id, track.id));
  const [last] = await tx
    .select({
      round: unitProgress.round,
      startRevision: unitProgress.startRevision,
    })
    .from(unitProgress)
    .where(
      and(
        eq(unitProgress.profileId, profileId),
        eq(unitProgress.area, area),
        eq(unitProgress.level, level),
        eq(unitProgress.unit, unit),
      ),
    )
    .orderBy(desc(unitProgress.round))
    .limit(1);
  const started = newRound || !last;
  const round = started
    ? last
      ? last.round + 1
      : entry.unitProgress.round
    : last.round;
  if (started)
    await tx.insert(unitProgress).values({ ...entry.unitProgress, round });
  await tx.insert(progressEvents).values({
    ...entry.event,
    target: { area, source },
    oldValue: {
      level: track.level,
      unit: track.unit,
      ...(clearFlags
        ? {
            graduated: track.graduated,
            nextLevelPending: track.nextLevelPending,
          }
        : {}),
    },
  });
  return {
    track,
    entry,
    round,
    startRevision: started ? seedRevision : last.startRevision,
    started,
  };
}

// ── 단계 변경 ────────────────────────────────────────────────────

/** 단계 변경 칸에 보이는 가장 높은 단계. 그 가운데 고를 수 있는 것은 열린 단계다. */
async function readThrough(db: DbOrTx): Promise<number> {
  const { [THROUGH_KEY]: through } = await getSettings(
    { [THROUGH_KEY]: z.int().min(LEVEL_MIN) },
    { db },
  );
  return Math.min(through, LEVEL_MAX);
}

const ChangeSchema = z.strictObject({
  area: z.enum(AREAS),
  level: z.int().min(LEVEL_MIN),
});

export type LevelChangeOutcome =
  | ({ ok: true; area: Area } & LevelPlace)
  | {
      ok: false;
      /** invalid 꼴이 틀리거나 수업이 없는 단계 · not_placed 배치 평가 전 · unavailable DB 오류나 아이가 그 영역을 쓰는 중. */
      reason: "invalid" | "not_placed" | "unavailable";
    };

class NotPlacedError extends Error {}

/** 알파벳 · 소리 단원을 시작했으나 한 번도 통과하지 않은 영역. */
async function readAlphabetOpen(
  db: DbOrTx,
  profileId: string,
): Promise<Area[]> {
  const rows = await db
    .select({ area: unitProgress.area, passedAt: unitProgress.passedAt })
    .from(unitProgress)
    .where(
      and(
        eq(unitProgress.profileId, profileId),
        inArray(unitProgress.area, [...ALPHABET_UNIT.areas]),
        eq(unitProgress.level, ALPHABET_UNIT.level),
        eq(unitProgress.unit, ALPHABET_UNIT.unit),
      ),
    );
  return ALPHABET_UNIT.areas.filter((area) => {
    const own = rows.filter((row) => row.area === area);
    return own.length > 0 && own.every((row) => row.passedAt === null);
  });
}

/**
 * 단계 변경이 바꿀 행(그 영역의 진행 중 세션 · 트랙)을 기다리지 않고 잠근다. 회화 완료는 세션 → 트랙, 수업 시작은 트랙 → 세션 차례로 잠그므로 어느
 * 쪽을 기다려도 교착이 될 수 있다. 다른 거래가 쥐고 있으면 Postgres 가 오류를 내고 거래 전체가 되돌아간다.
 */
async function lockOrFail(
  tx: Tx,
  { profileId, area }: { profileId: string; area: Area },
): Promise<void> {
  await tx
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.profileId, profileId),
        eq(sessions.area, area),
        eq(sessions.status, "in_progress"),
      ),
    )
    .for("update", { noWait: true });
  await tx
    .select({ id: profileTracks.id })
    .from(profileTracks)
    .where(
      and(eq(profileTracks.profileId, profileId), eq(profileTracks.area, area)),
    )
    .for("update", { noWait: true });
}

/** 부모의 단계 변경. 아이는 문맥에서만 받고 입력으로 받지 않는다. */
export async function changeLevel(
  { db, familyId, profileId, now }: ParentContext,
  input: unknown,
): Promise<LevelChangeOutcome> {
  const parsed = ChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { area, level } = parsed.data;
  try {
    const from = await readEntrySource(db, profileId);
    if (!from.open[area].includes(level))
      return { ok: false, reason: "invalid" };
    const { to, rangeAlert } = await db.transaction(async (tx) => {
      await lockOrFail(tx, { profileId, area });
      const alphabetOpen = await readAlphabetOpen(tx, profileId);
      const to = {
        level,
        unit: changeUnitOf(area, level, alphabetOpen.includes(area)),
      };
      const moved = await moveTrack(tx, {
        profileId,
        area,
        to,
        newRound: true,
        // 단계를 다시 정하면 '졸업' · '다음 단계 준비 중'이 아니다
        clearFlags: true,
        source: LEVEL_CHANGE_SOURCE,
        from,
        now,
      });
      // 배치 평가 전이면 옮긴 것을 모두 되돌린다
      if (!moved || moved.track.level === null) throw new NotPlacedError();
      await closeTutorLessonsIn(tx, { profileId, area, why: "moved", at: now });
      await tx
        .update(sessions)
        .set({ status: "archived" })
        .where(
          and(
            eq(sessions.profileId, profileId),
            eq(sessions.area, area),
            eq(sessions.status, "in_progress"),
          ),
        );
      return { to, rangeAlert: moved.entry.rangeAlert };
    });
    if (rangeAlert) await raiseRangeAlert(db, familyId, rangeAlert);
    return { ok: true, area, ...to };
  } catch (error) {
    if (error instanceof NotPlacedError)
      return { ok: false, reason: "not_placed" };
    console.error(`단계 변경 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

/** 시드 범위 끝 근접 알림(6.3 — 영역마다 한 번). 단계는 이미 바뀌었으므로 실패해도 변경의 결과를 바꾸지 않는다. */
async function raiseRangeAlert(
  db: Db,
  familyId: string,
  alert: NonNullable<UnitEntry["rangeAlert"]>,
): Promise<void> {
  try {
    await createAlertOnce(db, { ...alert, familyId, once: "key" });
  } catch (error) {
    console.error(`시드 범위 끝 알림 실패(${dbErrorTag(error)})`);
  }
}

// ── 탭 자료 ──────────────────────────────────────────────────────

export type LevelSince = { day: string; reason: LevelReason | null };
export type AreaLevel = {
  area: Area;
  /** 배치 평가 전이면 null. */
  at:
    | (LevelPlace & {
        /** 이 단계가 된 날과 까닭. 기록이 없으면 null. */
        since: LevelSince | null;
        conditions: Condition[];
        /** 알파벳 · 소리 단원을 마치지 않았는가(1단계를 고르면 그 단원에서 시작한다). */
        alphabetOpen: boolean;
        /** 하던 수업이 있는가(단계를 바꾸면 보관된다). */
        inProgress: boolean;
        /** 기다리거나 아직 보지 않은 쓰기 첨삭이 있는가. */
        unseenFeedback: boolean;
      })
    | null;
};

async function readLevelEvents({
  db,
  profileId,
}: ParentContext): Promise<LevelEvent[]> {
  const rows = await db
    .select()
    .from(progressEvents)
    .where(eq(progressEvents.profileId, profileId));
  return rows.flatMap((row) => levelEventOf(row) ?? []);
}

/** 순간 → 학습일(문맥의 오늘과 같은 규칙). */
async function readDayOf({
  db,
  profileId,
}: ParentContext): Promise<(at: Date) => string> {
  const s = await getSettings(
    {
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
    },
    { db, profileId },
  );
  return (at) => learningDayOf(at, s["app.timezone"], s["app.day_start_hour"]);
}

/** 지금 단원 회차의 학습일 수와 최소 학습일 수. */
async function readUnitDays(
  ctx: ParentContext,
  { area, level, unit }: { area: Area } & LevelPlace,
): Promise<{ done: number; min: number }> {
  const { db, profileId } = ctx;
  const [round] = await db
    .select()
    .from(unitProgress)
    .where(
      and(
        eq(unitProgress.profileId, profileId),
        eq(unitProgress.area, area),
        eq(unitProgress.level, level),
        eq(unitProgress.unit, unit),
      ),
    )
    .orderBy(desc(unitProgress.round))
    .limit(1);
  if (!round)
    throw new Error(`지금 단원 회차가 없다: ${area} ${level} ${unit}`);
  return {
    done: await countUnitDays(ctx, round),
    min: snapshotNumber(round.settingsSnapshot, MIN_DAYS_KEY),
  };
}

/** 영역마다 지금 단계 · 단원 · 그 단계가 된 까닭과 날 · 통과 조건. 조각 셋이 같은 문맥으로 불러 한 번만 읽는다. */
export const readLevels = cache(
  async (ctx: ParentContext): Promise<AreaLevel[]> => {
    const { db, profileId } = ctx;
    const events = await readLevelEvents(ctx);
    const dayOf = await readDayOf(ctx);
    const going = await readGoingAreas(ctx);
    const alphabetOpen = await readAlphabetOpen(db, profileId);
    const out: AreaLevel[] = [];
    for (const { area, at } of await readProgressCells(ctx)) {
      if (at === null) {
        out.push({ area, at });
        continue;
      }
      const { level, unit, lessons } = at;
      const since = levelSinceOf(events, area, level);
      out.push({
        area,
        at: {
          level,
          unit,
          since: since
            ? { day: dayOf(since.at), reason: reasonOf(since, events) }
            : null,
          conditions: conditionsOf({
            area,
            lessons,
            days: await readUnitDays(ctx, { area, level, unit }),
          }),
          alphabetOpen: alphabetOpen.includes(area),
          inProgress: going.includes(area),
          unseenFeedback:
            area === "writing" && (await hasUnseenFeedback(ctx, level)),
        },
      });
    }
    return out;
  },
);

/** 단계 변경 칸의 단계 하나. open 이 거짓이면 수업이 아직 없어 고를 수 없다. */
export type LevelChoice = { level: number; open: boolean };

/** 단계 변경 칸의 자료: 영역마다의 단계와 지금 자리. */
export async function readLevelChoices(ctx: ParentContext): Promise<{
  levels: Record<Area, LevelChoice[]>;
  areas: AreaLevel[];
}> {
  const { db, profileId } = ctx;
  const through = await readThrough(db);
  const open = await readOpenLevels({ db, profileId });
  const levels = {} as Record<Area, LevelChoice[]>;
  for (const area of AREAS)
    levels[area] = Array.from({ length: through - LEVEL_MIN + 1 }, (_, i) => {
      const level = LEVEL_MIN + i;
      return { level, open: open[area].includes(level) };
    });
  return { levels, areas: await readLevels(ctx) };
}

export type LevelHistoryRow = {
  id: string;
  day: string;
  area: Area;
  from: LevelPlace | null;
  to: LevelPlace;
  reason: LevelReason | null;
};

/** 단계 이력(새것부터). */
export async function readLevelHistory(
  ctx: ParentContext,
): Promise<LevelHistoryRow[]> {
  const events = await readLevelEvents(ctx);
  const dayOf = await readDayOf(ctx);
  return levelHistoryOf(events).map((e) => ({
    id: e.id,
    day: dayOf(e.at),
    area: e.area,
    from: e.from,
    to: e.to,
    reason: reasonOf(e, events),
  }));
}
