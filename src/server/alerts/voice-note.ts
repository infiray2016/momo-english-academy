import "server-only";
// 회화 화면의 목소리 기록 한 행(13절 C363, 04절 parent_alerts 의 종류 voice_note, 꼴은 core/tts/voice-note). 기기 알림과 달리 하루 한 번으로 묶지
// 않으므로 createAlertOnce 를 쓰지 않는다. 확인 시각을 함께 채워 알림 수와 홈의 점에 들지 않는다. 글 · 이름은 받지도 남기지도 않는다.
import { and, eq } from "drizzle-orm";
import { learningDayOf } from "@/core/learning-day";
import {
  type UnheardNote,
  VOICE_NOTE_KIND,
  type VoiceNote,
} from "@/core/tts/voice-note";
import { profiles, sessions } from "@/db/schema/learning";
import { parentAlerts } from "@/db/schema/operations";
import { currentFamily } from "@/server/access/family";
import { type Db, getDb } from "@/server/db";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
} from "@/server/settings";

/** 한 행을 넣었으면 참, 지금 가족에 그 세션이 없으면 넣지 않고 거짓. DB · 설정 오류는 던진다. */
export async function recordVoiceNote(
  note: VoiceNote | UnheardNote,
  { db = getDb(), now }: { db?: Db; now: () => Date },
): Promise<boolean> {
  const familyId = (await currentFamily({ db })).id;
  const [session] = await db
    .select({ profileId: sessions.profileId })
    .from(sessions)
    .innerJoin(profiles, eq(profiles.id, sessions.profileId))
    .where(and(eq(sessions.id, note.s), eq(profiles.familyId, familyId)));
  if (!session) return false;
  const s = await getSettings(
    {
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
    },
    { db, profileId: session.profileId },
  );
  const at = now();
  await db.insert(parentAlerts).values({
    kind: VOICE_NOTE_KIND,
    familyId,
    profileId: session.profileId,
    thresholdKey: note.did === "unheard" ? null : (note.why ?? null),
    value: note,
    learningDay: learningDayOf(at, s["app.timezone"], s["app.day_start_hour"]),
    createdAt: at,
    acknowledgedAt: at,
  });
  return true;
}
