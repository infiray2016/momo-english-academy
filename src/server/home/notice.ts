import "server-only";
// 홈에서 한 번 보이는 안내(부모 화면 1차 묶음 라 — 정본 3.2 끝 문단 · AC-12b). 부모가 단계를 바꾼 뒤 아이가 홈을 처음 열 때 한 번 보인다.
// 본 시각은 profiles.notices_seen 에 영역마다 적는다(회화의 한 번 안내와 같은 칸, 열쇠만 다름). 프로필마다 한 번이라 다른 기기에서도 다시 보이지 않는다.
// 안내는 홈의 곁가지라 읽거나 적지 못해도 홈을 막지 않는다. 오류는 이름과 코드만 로그에 남긴다.
import { and, eq, sql } from "drizzle-orm";
import {
  LEVEL_CHANGE_SOURCE,
  type LevelNotice,
  levelEventOf,
  levelNoticeOf,
} from "@/core/parent/level-reason";
import { areaName, levelText } from "@/core/parent/text/home";
import { AREAS, type Area } from "@/core/seed/structure";
import { profiles } from "@/db/schema/learning";
import { progressEvents } from "@/db/schema/operations";
import { type Db, getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";

export type HomeNoticeView = { text: string; area: Area };

const seenKey = (area: Area) => `level_change_${area}`;

/** 안내 문구(정본 3.2). 네 영역의 이름은 모두 받침이 없어 조사가 '를 · 는' 하나씩이다. */
export function homeNoticeText({ area, to, level }: LevelNotice): string {
  return to === "up"
    ? `부모님이 ${areaName(area)}를 ${levelText(level)}로 올려 줬어요`
    : `${areaName(area)}는 ${levelText(level)}를 조금 더 연습해요`;
}

/** 아직 보지 않은 안내 하나. 없으면 null. 여러 영역이 바뀌었으면 홈을 열 때마다 하나씩이다. */
export async function readHomeNotice(
  profileId: string,
  { db = getDb() }: { db?: Db } = {},
): Promise<HomeNoticeView | null> {
  try {
    const rows = await db
      .select({ event: progressEvents, seen: profiles.noticesSeen })
      .from(progressEvents)
      .innerJoin(profiles, eq(profiles.id, progressEvents.profileId))
      .where(
        and(
          eq(progressEvents.profileId, profileId),
          sql`${progressEvents.target}->>'source' = ${LEVEL_CHANGE_SOURCE}`,
        ),
      );
    const seen = (rows[0]?.seen ?? {}) as Record<string, unknown>;
    const notice = levelNoticeOf(
      rows.flatMap(({ event }) => levelEventOf(event) ?? []),
      Object.fromEntries(
        AREAS.flatMap((area) => {
          const at = seen[seenKey(area)];
          return typeof at === "string" ? [[area, new Date(at)]] : [];
        }),
      ),
    );
    return notice && { text: homeNoticeText(notice), area: notice.area };
  } catch (error) {
    console.error(`홈 안내 읽기 실패(${dbErrorTag(error)})`);
    return null;
  }
}

/** 그 영역의 안내를 보았다. at 은 안내를 읽은 때라, 그 뒤에 바뀐 단계는 다시 안내한다. */
export async function markHomeNotice(
  profileId: string,
  { area }: Pick<HomeNoticeView, "area">,
  { db = getDb(), at }: { db?: Db; at: Date },
): Promise<void> {
  try {
    await db
      .update(profiles)
      .set({
        noticesSeen: sql`jsonb_set(coalesce(${profiles.noticesSeen}, '{}'::jsonb), ${`{${seenKey(area)}}`}::text[], to_jsonb(${at.toISOString()}::text))`,
      })
      .where(eq(profiles.id, profileId));
  } catch (error) {
    console.error(`홈 안내 기록 실패(${dbErrorTag(error)})`);
  }
}
