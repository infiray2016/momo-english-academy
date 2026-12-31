import "server-only";
// 집마다의 이번 달 사용량(다른 가족 spec 설계 5 · 7, 13절 C366). 부모 화면의 '가족' 탭이 읽고, 요청자의 집에만 준다.
// 수와 날짜만 돌려준다. 아이의 이름 · 글 · 수업 이름은 읽지 않는다. 비용은 Claude 와 읽어 주기 합성의 합이고, 확인 호출은 넣지 않는다(6.6).
import { asc, eq, max, ne, sql } from "drizzle-orm";
import { monthKeyOf } from "@/core/ai/cost-alert";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { learningDayOf } from "@/core/learning-day";
import { profiles, sessions } from "@/db/schema/learning";
import { aiCalls, families } from "@/db/schema/operations";
import { aiCostsByFamily } from "@/server/ai/store";
import type { ParentContext } from "@/server/parent/context";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";
import { readVoiceMonth, voiceCostsByFamily } from "@/server/tts/store";

export type FamilyUsage = {
  familyId: string;
  /** 이번 달 비용(마이크로달러). */
  costMicros: number;
  /** 이번 달 끝낸 수업 수. */
  lessonsDone: number;
  /** 수업을 열거나 끝낸 날과 AI 를 부른 날 가운데 가장 늦은 학습일. 쓴 적이 없으면 null. */
  lastUsedDay: string | null;
};
export type FamiliesUsage = {
  /** 이번 달('YYYY-MM', 앱의 시간대). */
  month: string;
  /** 초대한 차례대로 모든 집. */
  families: FamilyUsage[];
  /** 지운 집들이 이번 달에 쓴 비용. */
  erasedMicros: number;
  /** 모든 집과 지운 집의 합. */
  totalMicros: number;
};

/** 집마다의 이번 달 사용량. 요청자의 집이 아니면 null 이다. */
export async function readFamiliesUsage({
  db,
  familyId,
  now,
}: Pick<
  ParentContext,
  "db" | "familyId" | "now"
>): Promise<FamiliesUsage | null> {
  if (familyId !== HOME_FAMILY_ID) return null;
  const s = await getSettings(
    {
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
    },
    { db },
  );
  const timeZone = s["app.timezone"];
  const dayOf = (at: Date) =>
    learningDayOf(at, timeZone, s["app.day_start_hour"]);
  const month = monthKeyOf(now, timeZone);
  const [homes, claude, voiceMonth, lessons, calls] = await Promise.all([
    db
      .select({ id: families.id })
      .from(families)
      .orderBy(asc(families.createdAt), asc(families.id)),
    aiCostsByFamily(db, { learningDay: dayOf(now), month, timeZone }),
    readVoiceMonth(db, { at: now }),
    db
      .select({
        familyId: profiles.familyId,
        done: sql<number>`count(*) filter (where ${sessions.status} = 'completed' and to_char(${sessions.learningDay}, 'YYYY-MM') = ${month})`.mapWith(
          Number,
        ),
        startedAt: max(sessions.startedAt),
        completedAt: max(sessions.completedAt),
      })
      .from(sessions)
      .innerJoin(profiles, eq(profiles.id, sessions.profileId))
      .groupBy(profiles.familyId),
    db
      .select({ familyId: aiCalls.familyId, at: max(aiCalls.calledAt) })
      .from(aiCalls)
      .where(ne(aiCalls.purpose, "probe"))
      .groupBy(aiCalls.familyId),
  ]);
  const voice = voiceCostsByFamily(voiceMonth);
  const costOf = (id: string | null) =>
    (claude.find((row) => row.familyId === id)?.monthMicros ?? 0) +
    (voice.find((row) => row.familyId === id)?.monthTotal.micros ?? 0);
  const rows = homes.map(({ id }) => {
    const lesson = lessons.find((row) => row.familyId === id);
    const used = [
      lesson?.startedAt,
      lesson?.completedAt,
      calls.find((row) => row.familyId === id)?.at,
    ].flatMap((at) => (at ? [at.getTime()] : []));
    return {
      familyId: id,
      costMicros: costOf(id),
      lessonsDone: lesson?.done ?? 0,
      lastUsedDay:
        used.length === 0 ? null : dayOf(new Date(Math.max(...used))),
    };
  });
  const erasedMicros = costOf(null);
  return {
    month,
    families: rows,
    erasedMicros,
    totalMicros: rows.reduce((n, row) => n + row.costMicros, erasedMicros),
  };
}
