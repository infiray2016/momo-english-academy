import "server-only";
// 아이 더하기(여러 자녀 spec 설계 5, 13절 C356). 새 아이의 행은 첫 실행과 같은 householdRowsOf 가 만들고, 카드의 차례(profile.order) 하나만 더한다.
// PIN 은 가족마다 하나라 받지 않는다. PIN 행을 잠근 채 아이를 세어, 함께 온 요청도 집의 아이 수(profile.max_count)를 넘지 않는다.
// 이름 · 닉네임은 로그에 내지 않는다(DB 오류 글에는 이름이 실릴 수 있어 이름과 코드만 남긴다).
import { and, eq, max } from "drizzle-orm";
import { z } from "zod";
import { nameRejectionOf } from "@/core/profile/name-check";
import { clashOf, type Sibling } from "@/core/profile/siblings";
import {
  type AvatarId,
  checkFirstRunInput,
  type FirstRunInput,
  firstRunSettingKeys,
  householdRowsOf,
  PIN_LENGTH,
} from "@/core/profile/start";
import { profiles, profileTracks, unitProgress } from "@/db/schema/learning";
import {
  parentAlerts,
  parentAuth,
  progressEvents,
  settings,
} from "@/db/schema/operations";
import { currentFamily, hasFamilyConsent } from "@/server/access/family";
import { now as clockNow } from "@/server/clock";
import { type Db, getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import {
  type HouseholdProfile,
  nameForbiddenWords,
  readFirstRunView,
  readHouseholdChildren,
  readScreenChild,
} from "@/server/profile";
import { readOpenLevels } from "@/server/seed/open-levels";
import { currentSeedRevision } from "@/server/seed/read";
import { getSettings, SettingMissingError } from "@/server/settings";

const MAX_COUNT_KEY = "profile.max_count";
const ASK_DAILY_KEY = "profile.ask_daily";
const ORDER_KEY = "profile.order";
const childIdSchema = z.uuid();
const countSchema = z.number().int().positive();

/** 새 아이의 답. 첫 실행의 답에서 집의 것(PIN)과 기기의 것(마이크 확인)을 뺀 것이다. */
export type NewChildInput = Omit<FirstRunInput, "pin" | "mic">;
/** 첫 실행의 입력 규격을 그대로 쓰려고 채우는 두 칸. 어디에도 저장하지 않는다. */
const NOT_ASKED: Pick<FirstRunInput, "pin" | "mic"> = {
  pin: "0".repeat(PIN_LENGTH),
  mic: { result: "not_checked" },
};

/** full 집에 아이가 다 참. siblings 는 화면이 다시 고르게 할 때 쓰는 지금 아이들이다. */
export type AddChildOutcome =
  | { ok: true }
  | { ok: false; reason: "invalid" | "name_rejected" | "full" | "unavailable" }
  | {
      ok: false;
      reason: "same_name" | "avatar_taken";
      siblings: Sibling[];
    };
type Deps = { db?: Db; now?: () => Date };

const siblingsOf = (children: readonly HouseholdProfile[]): Sibling[] =>
  children.map(({ displayName, avatar }) => ({
    name: displayName,
    avatar: avatar as AvatarId,
  }));

/**
 * 새 아이를 저장한다. childId 는 화면이 처음 열릴 때 만든 값이고 기본 열쇠로 쓴다. 이미 있으면 앞의 저장이 된 것이라 그대로 됐다고 답한다(두 번
 * 눌림 · 답이 끊긴 뒤 다시 누름).
 */
export async function addChild(
  childId: unknown,
  raw: unknown,
  { db = getDb(), now = clockNow }: Deps = {},
): Promise<AddChildOutcome> {
  try {
    return await addChildUnsafe(childId, raw, { db, now });
  } catch (error) {
    console.error(
      error instanceof SettingMissingError
        ? `아이 더하기 실패(설정 ${error.key} 가 없습니다)`
        : `아이 더하기 실패(${dbErrorTag(error)})`,
    );
    return { ok: false, reason: "unavailable" };
  }
}

async function addChildUnsafe(
  childId: unknown,
  raw: unknown,
  { db, now }: Required<Deps>,
): Promise<AddChildOutcome> {
  const id = childIdSchema.safeParse(childId);
  if (!id.success || typeof raw !== "object" || raw === null)
    return { ok: false, reason: "invalid" };
  const family = await currentFamily({ db });
  const familyId = family.id;
  // 안내가 바뀐 집은 다시 동의한 뒤에 아이를 더한다. 화면이 먼저 안내로 보내므로 여기까지 오는 일은 드물다
  if (!(await hasFamilyConsent(family, { db })))
    return { ok: false, reason: "unavailable" };
  const values: Record<string, unknown> = await getSettings(
    Object.fromEntries(firstRunSettingKeys().map((k) => [k, z.unknown()])),
    { db },
  );
  // ask_daily 는 여기서 쓰지 않는다. 아이가 둘이 되면 홈이 읽으므로, 없으면 더하기 전에 멈춘다
  const { [MAX_COUNT_KEY]: maxCount } = await getSettings(
    { [MAX_COUNT_KEY]: countSchema, [ASK_DAILY_KEY]: z.boolean() },
    { db },
  );
  const open = await readOpenLevels({ db });
  const checked = checkFirstRunInput({ ...raw, ...NOT_ASKED }, { open });
  if (!checked.ok) return { ok: false, reason: "invalid" };
  const input = checked.value;
  const forbidden = nameForbiddenWords();
  if (
    [input.englishName, input.toriNickname].some(
      (name) => name !== undefined && nameRejectionOf(name, { forbidden }),
    )
  )
    return { ok: false, reason: "name_rejected" };
  const seedRevision = await currentSeedRevision({ db });

  return db.transaction(async (tx): Promise<AddChildOutcome> => {
    const [pin] = await tx
      .select({ id: parentAuth.id })
      .from(parentAuth)
      .where(and(eq(parentAuth.kind, "pin"), eq(parentAuth.familyId, familyId)))
      .for("update");
    if (!pin) return { ok: false, reason: "unavailable" };
    const children = await readHouseholdChildren({ db: tx });
    if (children.some((child) => child.id === id.data)) return { ok: true };
    if (children.length >= maxCount) return { ok: false, reason: "full" };
    const siblings = siblingsOf(children);
    const clash = clashOf(
      { name: input.displayName, avatar: input.avatar },
      siblings,
    );
    if (clash) return { ok: false, reason: clash, siblings };

    const [version] = await tx
      .select({ v: max(settings.version) })
      .from(settings);
    const settingsVersion = Number(version?.v ?? 0);
    const rows = householdRowsOf(input, {
      profileId: id.data,
      values,
      open,
      seedRevision,
      settingsVersion,
      now: now(),
    });
    await tx.insert(profiles).values({ ...rows.profile, familyId });
    await tx.insert(profileTracks).values(rows.tracks);
    await tx.insert(settings).values([
      ...rows.profileSettings,
      {
        key: ORDER_KEY,
        scope: "profile",
        profileId: id.data,
        value: children.length,
        version: settingsVersion + rows.profileSettings.length + 1,
      },
    ]);
    if (rows.unitProgress.length > 0)
      await tx.insert(unitProgress).values(rows.unitProgress);
    if (rows.events.length > 0)
      await tx.insert(progressEvents).values(rows.events);
    if (rows.alerts.length > 0)
      await tx
        .insert(parentAlerts)
        .values(rows.alerts.map((alert) => ({ ...alert, familyId })));
    return { ok: true };
  });
}

/** 아이 더하기 화면의 값. 집에 아이가 다 찼으면 steps 가 없다. */
export async function readAddChildView({ db = getDb() }: { db?: Db } = {}) {
  const { [MAX_COUNT_KEY]: maxCount } = await getSettings(
    { [MAX_COUNT_KEY]: countSchema },
    { db },
  );
  const children = await readHouseholdChildren({ db });
  if (children.length >= maxCount) return { maxCount };
  const { levels, bundles, nameForbidden } = await readFirstRunView({ db });
  return {
    maxCount,
    steps: { levels, bundles, nameForbidden },
    siblings: siblingsOf(children),
    /** 이 기기를 지금까지 쓰던 아이. 새 아이로 바꾸기 전에 그 아이의 남은 답을 보낸다. */
    current: await readScreenChild({ db }),
  };
}
export type AddChildView = Awaited<ReturnType<typeof readAddChildView>>;
