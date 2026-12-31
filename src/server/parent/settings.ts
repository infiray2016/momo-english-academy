import "server-only";
// 설정 탭에서 부모가 고르는 설정값의 읽기와 쓰기(13절 C287 · C333 · C343): 읽기 수업의 두 값과 알림 기준 둘. 쓰는 함수는 목소리(voice.ts)도 쓴다. 아이별 값은 그 아이의 행에만 쓰고 기본 행은
// 두며, 집 전체 값은 기본 행을 고친다. 바꾸면 이전 값과 시각을 settings_history 에 남긴다(12절).
import { and, eq, inArray, isNull, max, or } from "drizzle-orm";
import { z } from "zod";
import { HOME_FAMILY_ID } from "@/core/family/home";
import {
  ALERT_LIMIT_KINDS,
  ALERT_LIMITS,
  type AlertLimitKind,
  CHECK_COUNT_KEY,
  CHECK_COUNTS,
  type CheckCount,
  EXTRA_PRACTICE_KEY,
  isAlertLimit,
  PARENT_SETTING_SOURCE,
} from "@/core/parent/settings";
import { settings, settingsHistory } from "@/db/schema/operations";
import { dbErrorTag } from "@/server/db/safe-error";
import { getSettings, SettingMissingError } from "@/server/settings";
import type { ParentContext } from "./context";

export type ReadingSettings = {
  checkCount: CheckCount;
  extraPractice: boolean;
};

/** 이 아이의 읽기 수업 값(다음에 여는 수업이 쓰는 값). */
export async function readReadingSettings({
  db,
  profileId,
}: Pick<ParentContext, "db" | "profileId">): Promise<ReadingSettings> {
  const s = await getSettings(
    {
      [CHECK_COUNT_KEY]: z.literal(CHECK_COUNTS),
      [EXTRA_PRACTICE_KEY]: z.boolean(),
    },
    { db, profileId },
  );
  return {
    checkCount: s[CHECK_COUNT_KEY],
    extraPractice: s[EXTRA_PRACTICE_KEY],
  };
}

export type AlertLimitValues = Record<AlertLimitKind, number>;

/** 지금 알림 기준. 비용은 집 전체 값이고 호출 수는 이 아이의 값이다. */
export async function readAlertLimits({
  db,
  profileId,
}: Pick<ParentContext, "db" | "profileId">): Promise<AlertLimitValues> {
  const { monthlyCost, dailyCalls } = ALERT_LIMITS;
  const s: Record<string, number> = await getSettings(
    {
      [monthlyCost.key]: z.number().positive(),
      [dailyCalls.key]: z.int().min(1),
    },
    { db, profileId },
  );
  return {
    monthlyCost: s[monthlyCost.key],
    dailyCalls: s[dailyCalls.key],
  };
}

export type ChangeSettingsOutcome =
  | { ok: true }
  | { ok: false; reason: "invalid" | "unavailable" };

export type SettingChange = {
  key: string;
  scope: "household" | "profile";
  value: number | boolean | string;
};

/** 받은 값을 한 거래로 쓴다. 지금 값과 같은 것은 쓰지 않는다. */
export async function writeSettings(
  { db, profileId, now }: ParentContext,
  changes: readonly SettingChange[],
): Promise<ChangeSettingsOutcome> {
  try {
    await db.transaction(async (tx) => {
      const keys = changes.map(({ key }) => key);
      // 같은 키를 바꾸는 두 요청이 차례로 돌게 기본 행을 먼저 잠근다(그 아이의 행은 아직 없을 수 있다). 값은 다음 문장에서 읽는다. 잠금을 기다린
      // 문장에는 기다리는 사이 앞 요청이 새로 넣은 행이 보이지 않는다
      await tx
        .select({ id: settings.id })
        .from(settings)
        .where(and(inArray(settings.key, keys), isNull(settings.profileId)))
        .orderBy(settings.key)
        .for("update");
      const rows = await tx
        .select({
          key: settings.key,
          profileId: settings.profileId,
          value: settings.value,
        })
        .from(settings)
        .where(
          and(
            inArray(settings.key, keys),
            or(isNull(settings.profileId), eq(settings.profileId, profileId)),
          ),
        );
      const [last] = await tx
        .select({ v: max(settings.version) })
        .from(settings);
      const version = Number(last?.v ?? 0) + 1;
      for (const { key, scope, value } of changes) {
        const owner = scope === "profile" ? profileId : null;
        const rowOf = (of: string | null) =>
          rows.find((row) => row.key === key && row.profileId === of);
        const base = rowOf(null);
        if (!base) throw new SettingMissingError(key);
        const oldValue = (rowOf(owner) ?? base).value;
        if (oldValue === value) continue;
        await tx
          .insert(settings)
          .values({ key, scope, profileId: owner, value, version })
          .onConflictDoUpdate({
            target: [settings.key, settings.profileId],
            set: { value, version },
          });
        await tx.insert(settingsHistory).values({
          key,
          profileId: owner,
          oldValue,
          newValue: value,
          changedAt: now,
          source: PARENT_SETTING_SOURCE,
        });
      }
    });
    return { ok: true };
  } catch (error) {
    console.error(`설정 바꾸기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

/** 고른 칸만 온다. 오지 않은 칸은 지금 값 그대로 둔다(다른 창에서 먼저 바꾼 것을 되돌리지 않게). */
const ReadingSettingsInputSchema = z.strictObject({
  checkCount: z.literal(CHECK_COUNTS).optional(),
  extraPractice: z.boolean().optional(),
});

/** 이 아이의 읽기 수업 값을 바꾼다. 하던 수업은 열 때의 값으로 끝난다. */
export async function changeReadingSettings(
  ctx: ParentContext,
  input: unknown,
): Promise<ChangeSettingsOutcome> {
  const parsed = ReadingSettingsInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { checkCount, extraPractice } = parsed.data;
  const changes: SettingChange[] = [];
  if (checkCount !== undefined)
    changes.push({ key: CHECK_COUNT_KEY, scope: "profile", value: checkCount });
  if (extraPractice !== undefined)
    changes.push({
      key: EXTRA_PRACTICE_KEY,
      scope: "profile",
      value: extraPractice,
    });
  return changes.length === 0 ? { ok: true } : writeSettings(ctx, changes);
}

const AlertLimitInputSchema = z
  .strictObject({ kind: z.enum(ALERT_LIMIT_KINDS), value: z.number() })
  .refine(({ kind, value }) => isAlertLimit(kind, value));

/** 알림 기준 하나를 바꾼다. 다음 비용 확인부터 쓰인다. 비용 기준은 모든 집이 함께 쓰는 값이고 알림도 요청자의 집이 받으므로 요청자의 집만 바꾼다(13절 C366). */
export async function changeAlertLimit(
  ctx: ParentContext,
  input: unknown,
): Promise<ChangeSettingsOutcome> {
  if (ctx.familyId !== HOME_FAMILY_ID) return { ok: false, reason: "invalid" };
  const parsed = AlertLimitInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { kind, value } = parsed.data;
  const { key, scope } = ALERT_LIMITS[kind];
  return writeSettings(ctx, [{ key, scope, value }]);
}
