import "server-only";
// 부모 화면 조각이 받는 문맥(부모 화면 1차 plan '접점'). 조각은 모두 이것 하나를 받고, 시각과 오늘을 여기서만 정한다.
import { learningDayOf } from "@/core/learning-day";
import {
  OTHER_CHILD,
  type OtherChildRefusal,
  parentChildOf,
  type ScreenChild,
} from "@/core/profile/current-child";
import { now as clockNow } from "@/server/clock";
import { type Db, getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { readParentChildId } from "@/server/parent/session";
import { type HouseholdProfile, readHouseholdChildren } from "@/server/profile";
import { readChildCookie } from "@/server/profile/child-cookie";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";

export type ParentContext = {
  db: Db;
  /** 지금 가족. 보는 아이의 집이다. */
  familyId: string;
  /** 보는 아이. */
  profileId: string;
  /** 집의 아이들(고르는 화면의 차례). */
  children: readonly HouseholdProfile[];
  now: Date;
  /** 오늘 학습일(app.timezone · app.day_start_hour). */
  today: string;
};

/**
 * 지금 요청의 문맥. 집에 아이가 없으면 undefined(화면은 첫 실행으로 보낸다). 보는 아이는 여기서만 정한다(여러 자녀 spec 설계 6, 13절 C356). 쿠키와 차례
 * 설정은 아이가 둘 이상일 때만 읽는다.
 */
export async function readParentContext({
  db = getDb(),
  now = clockNow(),
}: {
  db?: Db;
  now?: Date;
} = {}): Promise<ParentContext | undefined> {
  const children = await readHouseholdChildren({ db });
  const profile = parentChildOf(
    children,
    children.length > 1
      ? {
          seenId: await readParentChildId(),
          cookie: await readChildCookie(),
        }
      : {},
  );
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
    familyId: profile.familyId,
    profileId: profile.id,
    children,
    now,
    today: learningDayOf(
      now,
      settings["app.timezone"],
      settings["app.day_start_hour"],
    ),
  };
}

/** 이 화면이 그려진 아이. 바꾸는 단추가 이 id 를 함께 보낸다. */
export function screenChildOf({
  profileId,
  children,
}: Pick<ParentContext, "profileId" | "children">): ScreenChild {
  return { id: profileId, several: children.length > 1 };
}

/**
 * 화면이 그려진 아이(screenChildId)의 것을 바꾸는 요청의 문맥. 다른 창에서 아이를 바꿔 지금 보는 아이와 다르거나 id 가 없으면 거절한다. 부르는 쪽은 아무것도
 * 바꾸지 않고 그 답을 돌려준다.
 */
export async function readScreenContext(
  screenChildId: unknown,
): Promise<
  | { ok: true; ctx: ParentContext }
  | OtherChildRefusal
  | { ok: false; reason: "unavailable" }
> {
  const ctx = await readParentContext();
  if (!ctx) return { ok: false, reason: "unavailable" };
  return ctx.profileId === screenChildId ? { ok: true, ctx } : OTHER_CHILD;
}

/** 조각 하나의 실패를 남긴다. DB 오류 글에는 아이 글이 실릴 수 있어 이름과 코드만 적는다. */
export function logPanelFailure(id: string, error: unknown): void {
  console.error(`부모 화면 조각 실패(${id}, ${dbErrorTag(error)})`);
}
