import "server-only";
// 부모 화면 조각이 받는 문맥(부모 화면 1차 plan '접점'). 조각은 모두 이것 하나를 받고, 시각과 오늘을 여기서만 정한다.
import { learningDayOf } from "@/core/learning-day";
import { now as clockNow } from "@/server/clock";
import { type Db, getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { readHouseholdProfile } from "@/server/profile";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";

export type ParentContext = {
  db: Db;
  profileId: string;
  now: Date;
  /** 오늘 학습일(app.timezone · app.day_start_hour). */
  today: string;
};

/** 지금 요청의 문맥. 프로필이 없으면 undefined(화면은 첫 실행으로 보낸다). */
export async function readParentContext({
  db = getDb(),
  now = clockNow(),
}: {
  db?: Db;
  now?: Date;
} = {}): Promise<ParentContext | undefined> {
  const profile = await readHouseholdProfile({ db });
  if (!profile) return undefined;
  const settings = await getSettings(
    {
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
    },
    { db, profileId: profile.id },
  );
  return {
    db,
    profileId: profile.id,
    now,
    today: learningDayOf(
      now,
      settings["app.timezone"],
      settings["app.day_start_hour"],
    ),
  };
}

/** 조각 하나의 실패를 남긴다. DB 오류 글에는 아이 글이 실릴 수 있어 이름과 코드만 적는다. */
export function logPanelFailure(id: string, error: unknown): void {
  console.error(`부모 화면 조각 실패(${id}, ${dbErrorTag(error)})`);
}
