import "server-only";
// 기기마다 지금 공부하는 아이를 기억하는 쿠키 momo_child(13절 C356 · 여러 자녀 spec 설계 1). 값은 아이 id 와 고른 학습일이고 이름은 넣지 않는다.
// 서명하지 않는다 — 접근 쿠키가 있는 기기는 이미 집의 모든 아이를 고를 수 있고, 읽은 id 는 늘 집의 아이 목록과 견준 뒤 쓴다(server/profile).
// 요청 밖에서 부르면 cookies() 가 던진다. 그 오류를 삼키지 않는다(응답 뒤 일은 아이 id 를 인자로 받는다).
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { learningDayOf } from "@/core/learning-day";
import {
  type ChildCookie,
  childCookieText,
  parseChildCookie,
} from "@/core/profile/current-child";
import { now as clockNow } from "@/server/clock";
import { type DbOrTx, getDb } from "@/server/db";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";

export const CHILD_COOKIE_NAME = "momo_child";
const COOKIE_PATH = "/";
const SECONDS_PER_DAY = 86_400;
const HTTP_ORIGIN = "http://";

export async function readChildCookie(): Promise<ChildCookie | undefined> {
  return parseChildCookie((await cookies()).get(CHILD_COOKIE_NAME)?.value);
}

/**
 * 이 기기의 지금 아이를 적는다(서버 액션 · Route Handler 에서만). 부르는 쪽이 집의 아이인지 먼저 확인한다. 유효 기간은 접근 쿠키와 같은 설정이다.
 * http 로 연 때(로컬 · 시험)만 Secure 를 끈다. 서버 액션과 같은 출처만 받는 끝점의 요청에는 늘 Origin 이 있다. 서버 액션에서 쓰면 Next 가 쪽을
 * 다시 그리므로, 화면을 새로 여는 때(아이 고르기)가 아니면 Route Handler 에서 쓴다.
 */
export async function giveChildCookie(
  childId: string,
  { db = getDb(), now = clockNow }: { db?: DbOrTx; now?: () => Date } = {},
): Promise<void> {
  const settings = await getSettings(
    {
      "access.cookie_days": z.number().int().positive(),
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
    },
    { db },
  );
  const learningDay = learningDayOf(
    now(),
    settings["app.timezone"],
    settings["app.day_start_hour"],
  );
  const origin = (await headers()).get("origin");
  (await cookies()).set(
    CHILD_COOKIE_NAME,
    childCookieText({ childId, learningDay }),
    {
      httpOnly: true,
      sameSite: "lax",
      path: COOKIE_PATH,
      maxAge: settings["access.cookie_days"] * SECONDS_PER_DAY,
      secure: !origin?.startsWith(HTTP_ORIGIN),
    },
  );
}

export async function clearChildCookie(): Promise<void> {
  (await cookies()).delete({ name: CHILD_COOKIE_NAME, path: COOKIE_PATH });
}
