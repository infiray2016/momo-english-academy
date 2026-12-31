import "server-only";
// '알림 내역' · '기기와 알림' 칸과 탭 이름 옆 수의 서버 몫(부모 화면 1차 묶음 사 — 정본 03 '알림 목록' · 'AI 쉬는 중' · '선생님 목소리' · '마이크' 행,
// AC-5c · AC-8e · AC-24d · AC-28j). 이 집의 알림 가운데 이 아이의 것과 집 전체의 것(profile_id 가 빈 행)만 읽고
// 고친다. AI 와 목소리가 쉬는지, AI 가 마지막으로 답한 시각은 모든 집이 함께 쓰는 값이다(13절 C366).
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { alertFamilyOf } from "@/core/ai/cost-alert";
import { type AlertView, alertViewOf } from "@/core/parent/text/alerts";
import { householdPart } from "@/core/parent/text/usage-ai";
import {
  DISCARD_MODE_KEY,
  type DiscardMode,
  discardModeFrom,
} from "@/core/speech/discard-settings";
import {
  SPEECH_SETTING_KEYS,
  type SpeechSettings,
  speechSettingsFrom,
} from "@/core/speech/listen";
import { type TtsRestReason, ttsStatusAt } from "@/core/tts/down";
import { TTS_MODE_KEY, ttsModeFrom } from "@/core/tts/settings";
import { VOICE_NOTE_KIND } from "@/core/tts/voice-note";
import { aiCalls, families, parentAlerts } from "@/db/schema/operations";
import { readAiStatus } from "@/server/ai/status";
import { type AiRestView, readAiRest } from "@/server/ai/usage";
import { DEVICE_ALERT_KINDS } from "@/server/alerts/device";
import { dbErrorTag } from "@/server/db/safe-error";
import { appTimezoneSchema, getSetting, getSettings } from "@/server/settings";
import { readTtsStatus } from "@/server/tts/status";
import type { ParentContext } from "./context";

/** 이 집의 알림 가운데 이 아이의 것과 집 전체의 것. */
const visibleTo = ({
  familyId,
  profileId,
}: Pick<ParentContext, "familyId" | "profileId">) =>
  and(
    eq(parentAlerts.familyId, familyId),
    or(isNull(parentAlerts.profileId), eq(parentAlerts.profileId, profileId)),
  );
const newestFirst = [desc(parentAlerts.createdAt), desc(parentAlerts.id)];

const timeZoneOf = ({ db }: Pick<ParentContext, "db">) =>
  getSetting("app.timezone", appTimezoneSchema, { db });

/** 확인하지 않은 알림 수. 옛 판이 남긴 하루 상한 행은 상태를 읽을 때 그 알림과 함께 풀리므로(C46 · C343) 상태를 먼저 읽는다. */
export async function countOpenAlerts(ctx: ParentContext): Promise<number> {
  const { db, now } = ctx;
  await readAiStatus(db, now);
  const [row] = await db
    .select({ n: count() })
    .from(parentAlerts)
    .where(and(visibleTo(ctx), isNull(parentAlerts.acknowledgedAt)));
  return row?.n ?? 0;
}

/** 아이마다 확인하지 않은 그 아이의 알림 수(아이 단추 줄). 집 전체 알림은 어느 아이의 것도 아니라 세지 않는다. 0 인 아이는 들지 않는다. */
export async function countChildAlerts({
  db,
  familyId,
  children,
}: Pick<ParentContext, "db" | "familyId" | "children">): Promise<
  ReadonlyMap<string, number>
> {
  const rows = await db
    .select({ childId: parentAlerts.profileId, n: count() })
    .from(parentAlerts)
    .where(
      and(
        eq(parentAlerts.familyId, familyId),
        inArray(
          parentAlerts.profileId,
          children.map(({ id }) => id),
        ),
        isNull(parentAlerts.acknowledgedAt),
      ),
    )
    .groupBy(parentAlerts.profileId);
  return new Map(
    rows.flatMap(({ childId, n }) =>
      childId === null ? [] : [[childId, n] as const],
    ),
  );
}

/**
 * 확인하지 않은 알림 모두, 그 뒤 확인한 것 가운데 새것 parent.recent_items 개. 집 전체 알림은 어느 아이를 보든 함께 보이므로, 아이가 둘 이상이면 이름 앞에
 * '집 전체'를 붙인다. 회화 화면의 목소리 기록(voice_note)은 부모에게 알리는 것이 아니라 뺀다(C363).
 */
export async function readAlerts(ctx: ParentContext): Promise<AlertView[]> {
  const { db, now } = ctx;
  await readAiStatus(db, now);
  const [timeZone, recent] = await Promise.all([
    timeZoneOf(ctx),
    getSetting("parent.recent_items", z.int().min(1), { db }),
  ]);
  const [open, done] = await Promise.all([
    db
      .select()
      .from(parentAlerts)
      .where(and(visibleTo(ctx), isNull(parentAlerts.acknowledgedAt)))
      .orderBy(...newestFirst),
    db
      .select()
      .from(parentAlerts)
      .where(
        and(
          visibleTo(ctx),
          isNotNull(parentAlerts.acknowledgedAt),
          ne(parentAlerts.kind, VOICE_NOTE_KIND),
        ),
      )
      .orderBy(...newestFirst)
      .limit(recent),
  ]);
  const rows = [...open, ...done];
  const familyNames = await readFamilyNames(ctx, rows);
  const several = ctx.children.length > 1;
  return rows.map((row) => {
    const view = alertViewOf(row, timeZone, familyNames);
    const isOurs = alertFamilyOf(row.thresholdKey).familyId === null;
    return several && row.profileId === null && isOurs
      ? { ...view, title: householdPart(view.title) }
      : view;
  });
}

/** 다른 집의 비용 알림에 붙일 별명. 알림에는 집의 id 만 있으므로 보일 때 읽고, 그런 알림이 없으면 읽지 않는다. 지운 집은 들지 않는다. */
async function readFamilyNames(
  { db }: Pick<ParentContext, "db">,
  rows: readonly { thresholdKey: string | null }[],
): Promise<ReadonlyMap<string, string>> {
  const ids = rows.flatMap(
    ({ thresholdKey }) => alertFamilyOf(thresholdKey).familyId ?? [],
  );
  if (ids.length === 0) return new Map();
  const found = await db
    .select({ id: families.id, label: families.label })
    .from(families)
    .where(inArray(families.id, [...new Set(ids)]));
  return new Map(found.map(({ id, label }) => [id, label]));
}

export type AcknowledgeOutcome =
  | { ok: true }
  | { ok: false; reason: "invalid" | "not_found" | "unavailable" };

const AcknowledgeInputSchema = z.strictObject({ id: z.uuid() });

/** 알림 하나를 확인한다. 이미 확인한 것이면 처음 시각을 둔다. */
export async function acknowledgeAlert(
  ctx: ParentContext,
  input: unknown,
): Promise<AcknowledgeOutcome> {
  const { db, now } = ctx;
  const parsed = AcknowledgeInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  try {
    const changed = await db
      .update(parentAlerts)
      .set({
        acknowledgedAt: sql`coalesce(${parentAlerts.acknowledgedAt}, ${now.toISOString()}::timestamptz)`,
      })
      .where(and(eq(parentAlerts.id, parsed.data.id), visibleTo(ctx)))
      .returning({ id: parentAlerts.id });
    return changed.length > 0
      ? { ok: true }
      : { ok: false, reason: "not_found" };
  } catch (error) {
    console.error(`알림 확인 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

export type VoiceStatus =
  /** AI 음성을 쓰지 않음(tts.mode). */
  | { state: "off" }
  | { state: "ok" }
  | {
      state: "rest";
      reason: TtsRestReason;
      resumesAt: Date | null;
      nextCheckAt: Date | null;
    };
export type DeviceStatus = {
  timeZone: string;
  /** 마이크 다시 확인이 쓰는 음성 설정. */
  speech: SpeechSettings;
  discardMode: DiscardMode;
  /** 가장 새로운 마이크 알림. */
  lastMicAlert: AlertView | null;
  /** 쉬지 않으면 null. */
  ai: AiRestView | null;
  /** AI 가 마지막으로 답한 시각(모든 집). 답한 적이 없으면 null. */
  aiAnsweredAt: Date | null;
  voice: VoiceStatus;
};

const deviceSettings = Object.fromEntries(
  [...SPEECH_SETTING_KEYS, DISCARD_MODE_KEY, TTS_MODE_KEY].map((key) => [
    key,
    z.unknown(),
  ]),
);

/** 기기 칸의 자료. 모두 읽기만 하고 AI 나 음성 합성을 부르지 않는다. */
export async function readDeviceStatus(
  ctx: ParentContext,
): Promise<DeviceStatus> {
  const { db, now } = ctx;
  const [timeZone, values, ai, tts, [mic], [answered]] = await Promise.all([
    timeZoneOf(ctx),
    getSettings(deviceSettings, { db }),
    readAiRest(ctx),
    readTtsStatus(db),
    db
      .select()
      .from(parentAlerts)
      .where(
        and(
          visibleTo(ctx),
          inArray(parentAlerts.kind, [...DEVICE_ALERT_KINDS]),
        ),
      )
      .orderBy(...newestFirst)
      .limit(1),
    db
      .select({ at: aiCalls.calledAt })
      .from(aiCalls)
      .where(eq(aiCalls.status, "success"))
      // 학습일은 호출 시각을 따라 늘어난다. 학습일 색인을 쓰려고 앞에 둔다
      .orderBy(desc(aiCalls.learningDay), desc(aiCalls.calledAt))
      .limit(1),
  ]);
  const read = (key: string) => values[key];
  const { resting, reason, resumesAt, nextCheckAt } = ttsStatusAt(tts, now);
  const voice = (): VoiceStatus => {
    if (ttsModeFrom(read) === "off") return { state: "off" };
    return resting && reason !== null
      ? { state: "rest", reason, resumesAt, nextCheckAt }
      : { state: "ok" };
  };
  return {
    timeZone,
    speech: speechSettingsFrom(read),
    discardMode: discardModeFrom(read),
    lastMicAlert: mic ? alertViewOf(mic, timeZone) : null,
    ai,
    aiAnsweredAt: answered?.at ?? null,
    voice: voice(),
  };
}
