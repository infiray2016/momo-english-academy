import "server-only";
// 가정 프로필 읽기 · 첫 실행 저장 · 첫 실행 화면 값(4절 첫 실행 행 · 10절 PIN · C61 (2) · C72, plan-p10a 파일별 값 8).
// 집의 아이는 여기서만 읽는다(여러 자녀 spec 설계 1 · 9, 13절 C356 — tests/unit/no-first-profile.test.ts 가 막는다). 첫 실행은 마지막 한 번 저장이고(정할 것 커), 한 트랜잭션 안에서
// '프로필 있음'을 확인한 뒤 넣는다. 두 기기가 함께 끝내면 PIN 부분 유일 색인이 둘째를 막아 already_done 이다.
// PIN 은 argon2id 해시(@node-rs/argon2 기본값 — P3b 접근 코드와 같은 방식)로만 남기고 로그에 내지 않는다.
// 시각은 한 시계(now)에서 읽어 순수 함수에 넘긴다. 질의 SQL 안에 now() 를 쓰지 않는다.
import { randomUUID } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { and, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { learningDayOf } from "@/core/learning-day";
import {
  type ChildChoice,
  type ChildCookie,
  childChoiceOf,
  currentChildOf,
  orderedChildren,
  type ScreenChild,
} from "@/core/profile/current-child";
import { nameRejectionOf } from "@/core/profile/name-check";
import {
  canDoExample,
  checkFirstRunInput,
  checkGuestFirstRunInput,
  firstRunSettingKeys,
  type GuestFirstRunValue,
  householdRowsOf,
  TOPIC_BUNDLES,
  type TopicBundleId,
} from "@/core/profile/start";
import { AREAS, type Area } from "@/core/seed/structure";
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
import { TTS_MODE_KEY, type TtsMode, ttsModeFrom } from "@/core/tts/settings";
import { images } from "@/db/schema/content";
import { profiles, profileTracks, unitProgress } from "@/db/schema/learning";
import {
  parentAlerts,
  parentAuth,
  progressEvents,
  settings,
} from "@/db/schema/operations";
import { type AccessFamily, currentFamily } from "@/server/access/family";
import { now as clockNow } from "@/server/clock";
import { type Db, type DbOrTx, getDb } from "@/server/db";
import { dbErrorTag, isUniqueViolation } from "@/server/db/safe-error";
import { readSetupStep } from "@/server/family/setup";
import { readOpenLevels } from "@/server/seed/open-levels";
import { currentSeedRevision, readLevelSpec } from "@/server/seed/read";
import { loadSeedList } from "@/server/seed-lists";
import {
  appDayStartHourSchema,
  appTimezoneSchema,
  getSettings,
  SettingMissingError,
} from "@/server/settings";
import { giveChildCookie, readChildCookie } from "./child-cookie";

const THROUGH_KEY = "seed.complete_through_level";
const TARGET_MINUTES_KEY = "placement.target_minutes";
const ORDER_KEY = "profile.order";

export type HouseholdProfile = typeof profiles.$inferSelect;
export type ProfileReadOptions = { db?: DbOrTx };

/** 그 가족의 모든 아이. */
function childrenOf(db: DbOrTx, familyId: string): Promise<HouseholdProfile[]> {
  return db.select().from(profiles).where(eq(profiles.familyId, familyId));
}

/**
 * 집의 모든 아이. 지금 기기에 들어온 가족의 아이만이다(다른 가족 spec 설계 3 · 4, 13절 C366). 쿠키를 읽으므로 응답 뒤에는 부르지 않는다.
 * family 는 끝점의 requireAccess() 가 돌려준 가족이다. 있으면 다시 읽지 않는다.
 */
async function householdRows(
  db: DbOrTx,
  family?: AccessFamily,
): Promise<HouseholdProfile[]> {
  return childrenOf(db, (family ?? (await currentFamily({ db }))).id);
}

/**
 * 지금 공부하는 아이. 한 명이면 아이 쿠키를 읽지 않고 그 아이이고, 둘 이상이면 이 기기의 쿠키가 가리키는 아이다. 없으면 undefined — 화면은 첫
 * 실행으로 보내고, 첫 실행과 홈이 고르는 화면으로 잇는다. 요청 밖에서 부르면 던진다.
 */
export async function readHouseholdProfile({
  db = getDb(),
  family,
}: ProfileReadOptions & { family?: AccessFamily } = {}): Promise<
  HouseholdProfile | undefined
> {
  const children = await householdRows(db, family);
  return currentChildOf(
    children,
    children.length > 1 ? await readChildCookie() : undefined,
  );
}

/** 집에 아이가 있는가. 이 기기에서 골랐는지는 보지 않는다. */
export async function hasHouseholdProfile({
  db = getDb(),
}: ProfileReadOptions = {}): Promise<boolean> {
  return (await householdRows(db)).length > 0;
}

/** 집의 아이들(고르는 화면의 차례). 차례 설정은 둘 이상일 때만 읽고, 행이 없으면 0 이다. */
export async function readHouseholdChildren({
  db = getDb(),
}: ProfileReadOptions = {}): Promise<HouseholdProfile[]> {
  const children = await householdRows(db);
  if (children.length < 2) return children;
  return orderedChildren(
    await Promise.all(
      children.map(async (child) => {
        const settings = await getSettings(
          { [ORDER_KEY]: z.number().optional() },
          { db, profileId: child.id },
        );
        return { child, order: settings[ORDER_KEY] ?? 0 };
      }),
    ),
  );
}

/** 홈을 열 때의 갈래(첫 실행 · 고르는 화면 · 이 아이). 쿠키와 설정은 아이가 둘 이상일 때만 읽는다. */
export async function readChildChoice({
  db = getDb(),
  now,
}: ProfileReadOptions & { now: Date }): Promise<ChildChoice<HouseholdProfile>> {
  const children = await householdRows(db);
  if (children.length < 2) return childChoiceOf(children);
  const cookie = await readChildCookie();
  const settings = await getSettings(
    {
      "profile.ask_daily": z.boolean(),
      "app.timezone": appTimezoneSchema,
      "app.day_start_hour": appDayStartHourSchema,
    },
    { db },
  );
  return childChoiceOf(children, {
    cookie,
    today: learningDayOf(
      now,
      settings["app.timezone"],
      settings["app.day_start_hour"],
    ),
    askDaily: settings["profile.ask_daily"],
  });
}

/** 지금 아이와 집에 아이가 둘 이상인지(화면에 넘길 값). 정할 수 없으면 없다. */
function screenChildOf(
  children: readonly HouseholdProfile[],
  cookie: ChildCookie | undefined,
): ScreenChild | undefined {
  const child = currentChildOf(children, cookie);
  return child && { id: child.id, several: children.length > 1 };
}

/** 이 쪽이 그려질 아이. readHouseholdProfile 과 같은 아이다. */
export async function readScreenChild({
  db = getDb(),
}: ProfileReadOptions = {}): Promise<ScreenChild | undefined> {
  const children = await householdRows(db);
  return screenChildOf(
    children,
    children.length > 1 ? await readChildCookie() : undefined,
  );
}

/**
 * 화면이 그려진 아이(요청이 함께 보낸 id)가 지금 아이와 다른가. 다른 창에서 아이를 바꾼 뒤 낡은 창에서 누른 것이므로 부르는 쪽은 아무것도 하지 않고
 * 거절한다. id 가 없으면 견주지 않고, 지금 아이가 없으면 부르는 쪽의 '프로필 없음'에 맡긴다.
 */
export async function isOtherChild(
  screenChildId: unknown,
  options: ProfileReadOptions = {},
): Promise<boolean> {
  if (typeof screenChildId !== "string") return false;
  const child = await readHouseholdProfile(options);
  return child !== undefined && child.id !== screenChildId;
}

/** 아이 화면의 틀이 쓸 값: 화면이 그려진 아이와, 이 기기에 그 아이를 적으라고 알릴지. 읽지 못하면 둘 다 없다(화면을 막지 않는다). */
export async function readChildFrame({ db }: ProfileReadOptions = {}): Promise<{
  remember: boolean;
  child?: ScreenChild;
}> {
  const cookie = await readChildCookie();
  try {
    const child = screenChildOf(await householdRows(db ?? getDb()), cookie);
    return child
      ? { remember: child.id !== cookie?.childId, child }
      : { remember: false };
  } catch (error) {
    console.error(`지금 아이 확인 실패(${dbErrorTag(error)})`);
    return { remember: false };
  }
}

/**
 * 이 기기에 지금 아이를 적어 둔다. 아이가 한 명인 집에서 수업하는 동안 다른 기기에서 둘째를 더해도 답이 저장되게 한다. 이미 적혀 있으면 다시 적지
 * 않는다(고른 학습일도 그대로라 홈이 묻는 때가 바뀌지 않는다). 적지 못해도 던지지 않는다. Route Handler 에서만 부른다 — 서버 액션에서 쿠키를 쓰면
 * Next 가 쪽을 다시 그려 음성 접점이 새로 만들어지고, 소리와 듣기가 끊긴다.
 */
export async function rememberCurrentChild({
  db: given,
  now = clockNow,
}: ProfileReadOptions & { now?: () => Date } = {}): Promise<void> {
  const cookie = await readChildCookie();
  try {
    const db = given ?? getDb();
    const child = currentChildOf(await householdRows(db), cookie);
    if (child && child.id !== cookie?.childId)
      await giveChildCookie(child.id, { db, now });
  } catch (error) {
    console.error(`지금 아이 적기 실패(${dbErrorTag(error)})`);
  }
}

/**
 * 이름 거부 검사의 금지어(seed/lists/forbidden.json 의 영어 낱말 — AI 출력 검사가 쓰는 목록 그대로, 새 목록을 만들지 않는다. AI 음성 spec
 * 설계 6 '거부하는 값' · C237). 첫 실행 화면 · 첫 실행 저장 · 닉네임을 고치는 서버 액션이 같은 목록을 쓴다. 없거나 규격이 틀리면 던진다.
 */
export function nameForbiddenWords(): string[] {
  return [...loadSeedList("forbidden").words.en];
}

export type FirstRunOutcome =
  | { ok: true }
  | {
      ok: false;
      /** 초대받은 집이 앞의 차례를 마치지 않음: consent_required 안내에 동의하지 않음 · setup_required PIN 이나 자기 코드를 정하지 않음. */
      reason:
        | "invalid"
        | "name_rejected"
        | "already_done"
        | "consent_required"
        | "setup_required"
        | "unavailable";
    };

export type SaveFirstRunDeps = {
  db?: Db;
  now?: () => Date;
  /** PIN 해시(기본 argon2id 기본값). 시험이 바꾸지 않는다 — 실제 해시를 본다. */
  hashPin?: (pin: string) => Promise<string>;
};

/** 설정 키들을 값 사전으로(값 검증은 순수 함수가 한다). */
async function settingValues(
  db: DbOrTx,
  keys: readonly string[],
): Promise<Record<string, unknown>> {
  return getSettings(Object.fromEntries(keys.map((k) => [k, z.unknown()])), {
    db,
  });
}

/**
 * 첫 실행 저장. 앞의 차례 확인(초대받은 집만: 동의 · PIN · 자기 코드, 다른 가족 spec 설계 2 · 8) → 입력 확인(Zod · 시작 단계는 열린 단계 · 알파벳 규칙) → 영어 이름 · 닉네임 거부 검사(꼴 · 금지어, 걸리면 name_rejected)
 * → PIN 해시(트랜잭션 밖) → 한 트랜잭션: 프로필이 있으면 already_done, 없으면 행을 모두 넣는다. 초대받은 집은 PIN 을 이미 만들었으므로 받지 않고,
 * 그 PIN 행을 잠가 두 기기가 함께 끝내도 아이가 한 명이게 한다(우리 집은 PIN 의 유일 색인이 막는다).
 */
export async function saveFirstRun(
  raw: unknown,
  { db = getDb(), now = clockNow, hashPin = hash }: SaveFirstRunDeps = {},
): Promise<FirstRunOutcome> {
  try {
    return await saveFirstRunUnsafe(raw, { db, now, hashPin });
  } catch (error) {
    // 동시에 끝낸 둘째 기기(PIN 부분 유일 색인)는 이미 끝남
    if (isUniqueViolation(error)) return { ok: false, reason: "already_done" };
    // 그 밖 DB 오류: 글에 SQL 매개변수(이름 · PIN 해시)가 실리므로 이름 · 코드만 남긴다(검토 I-1)
    // 설정 키는 비밀값이 아니라 어느 키인지 남긴다(P3b 접근 코드 제출 꼴, 검토 review-p10-fix1 N-1)
    if (error instanceof SettingMissingError) {
      console.error(`첫 실행 저장 실패(설정 ${error.key} 가 없습니다)`);
      return { ok: false, reason: "unavailable" };
    }
    console.error(`첫 실행 저장 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

async function saveFirstRunUnsafe(
  raw: unknown,
  {
    db,
    now,
    hashPin,
  }: { db: Db; now: () => Date; hashPin: (pin: string) => Promise<string> },
): Promise<FirstRunOutcome> {
  const family = await currentFamily({ db });
  const step = await readSetupStep(family, { db });
  if (step === "consent") return { ok: false, reason: "consent_required" };
  if (step !== "child") return { ok: false, reason: "setup_required" };
  const values = await settingValues(db, firstRunSettingKeys());
  const open = await readOpenLevels({ db });
  const checked = family.isHome
    ? checkFirstRunInput(raw, { open })
    : checkGuestFirstRunInput(raw, { open });
  if (!checked.ok) return { ok: false, reason: "invalid" };
  const input: GuestFirstRunValue & { pin?: string } = checked.value;

  // 닉네임(별명 칸)은 늘 받는 선택 칸이다. 수업 낱말과 같다는 까닭으로는 거부하지 않고 꼴 · 금지어만 본다(AI 음성 spec 설계 6 · C237)
  const forbidden = nameForbiddenWords();
  if (
    nameRejectionOf(input.englishName, { forbidden }) !== undefined ||
    (input.toriNickname !== undefined &&
      nameRejectionOf(input.toriNickname, { forbidden }) !== undefined)
  )
    return { ok: false, reason: "name_rejected" };

  const pinHash =
    input.pin === undefined ? undefined : await hashPin(input.pin);
  const seedRevision = await currentSeedRevision({ db });
  const at = now();
  return db.transaction(async (tx) => {
    if (pinHash === undefined)
      await tx
        .select({ id: parentAuth.id })
        .from(parentAuth)
        .where(
          and(eq(parentAuth.kind, "pin"), eq(parentAuth.familyId, family.id)),
        )
        .for("update");
    if ((await childrenOf(tx, family.id)).length > 0)
      return { ok: false, reason: "already_done" } as const;
    const [version] = await tx
      .select({ v: max(settings.version) })
      .from(settings);
    const rows = householdRowsOf(input, {
      profileId: randomUUID(),
      values,
      open,
      seedRevision,
      settingsVersion: Number(version?.v ?? 0),
      now: at,
    });
    await tx.insert(profiles).values({ ...rows.profile, familyId: family.id });
    if (pinHash !== undefined)
      await tx.insert(parentAuth).values({
        kind: "pin",
        familyId: family.id,
        pinHash,
        failedCount: 0,
        updatedAt: at,
      });
    await tx.insert(profileTracks).values(rows.tracks);
    if (rows.profileSettings.length > 0)
      await tx.insert(settings).values(rows.profileSettings);
    if (rows.unitProgress.length > 0)
      await tx.insert(unitProgress).values(rows.unitProgress);
    if (rows.events.length > 0)
      await tx.insert(progressEvents).values(rows.events);
    // 새 프로필이라 범위 끝 알림(기준 키마다 한 번)은 앞선 행이 없다 — createAlertOnce 의 key 꼴로 바로 넣는다
    if (rows.alerts.length > 0)
      await tx
        .insert(parentAlerts)
        .values(rows.alerts.map((a) => ({ ...a, familyId: family.id })));
    return { ok: true } as const;
  });
}

// ── 첫 실행 화면 값 ──

export type LevelExample = { level: number; example: string };
export type BundleView = {
  id: TopicBundleId;
  label: string;
  /** 대표 낱말 그림(카탈로그 행을 믿고 경로를 준다, 읽지 못하면 화면이 이름표 글로 바꾼다 — 정할 것 파). */
  pictures: { label: string; src?: string }[];
};
export type FirstRunView = {
  /** seed.complete_through_level. 고를 수 있는 단계는 levels 다. */
  through: number;
  /** placement.target_minutes — 넘겨주기 화면의 분. */
  targetMinutes: number;
  /** 영역마다 고를 수 있는 단계(열린 단계). */
  levels: Record<Area, LevelExample[]>;
  bundles: BundleView[];
  speech: SpeechSettings;
  /** speech.discard_mode — 음성 인식 안내의 부모 줄(discardNoticeShown, iPad 버리는 듣기 spec 설계 3). */
  discardMode: DiscardMode;
  /** 이름 거부 검사의 금지어(nameForbiddenWords) — 이름 화면이 저장과 같은 순수 함수로 본다. */
  nameForbidden: string[];
  /**
   * tts.mode — off 가 아닐 때만 싣는다(음성 인식 안내의 선생님 목소리 문구, AI 음성 spec 설계 6 문구 표 · AC-28q). off 이면 칸이 없어
   * 화면 자료가 이 칸을 더하기 전과 같다.
   */
  ttsMode?: Exclude<TtsMode, "off">;
};

/** 첫 실행 화면이 쓸 값(설정 · 단계 예시 줄 · 묶음 그림 · 음성 설정). */
export async function readFirstRunView({
  db = getDb(),
}: ProfileReadOptions = {}): Promise<FirstRunView> {
  const values = await settingValues(db, [
    THROUGH_KEY,
    TARGET_MINUTES_KEY,
    ...SPEECH_SETTING_KEYS,
    DISCARD_MODE_KEY,
    TTS_MODE_KEY,
  ]);
  const through = z.number().int().min(1).parse(values[THROUGH_KEY]);
  const targetMinutes = z.number().positive().parse(values[TARGET_MINUTES_KEY]);
  const speech = speechSettingsFrom((key) => values[key]);
  const discardMode = discardModeFrom((key) => values[key]);
  // tts 설정은 음성 설정 목록과 따로, 첫 실행은 tts.mode 하나만 읽는다(AI 음성 plan 정한 것 7). 없거나 꼴이 틀리면 던진다
  const ttsMode = ttsModeFrom((key) => values[key]);

  const startRevision = await currentSeedRevision({ db });
  const open = await readOpenLevels({ db });
  const levels = {} as Record<Area, LevelExample[]>;
  for (const area of AREAS) {
    levels[area] = [];
    for (const level of open[area]) {
      const spec = await readLevelSpec({ area, level, startRevision }, { db });
      levels[area].push({
        level,
        example: spec ? canDoExample(spec.canDo) : "",
      });
    }
  }

  // 대표 낱말 그림은 그림 카탈로그의 낱말 칸(images.word)으로 찾는다 — P6a vocab 은 그림 키를 두지 않고
  // 카탈로그가 낱말을 가리킨다(화면 검토 I-2). 한 낱말에 그림이 여럿이면 키 차례 첫째.
  const words = TOPIC_BUNDLES.flatMap((b) => b.pictures.map((p) => p.word));
  const found = await db
    .select({ word: images.word, path: images.path })
    .from(images)
    .where(inArray(images.word, words))
    .orderBy(images.key);
  const byWord = new Map<string, string>();
  for (const row of found) {
    if (row.word && !byWord.has(row.word)) byWord.set(row.word, row.path);
  }
  const bundles = TOPIC_BUNDLES.map((b) => ({
    id: b.id,
    label: b.label,
    pictures: b.pictures.map((p) => {
      const path = byWord.get(p.word);
      return path ? { label: p.label, src: `/${path}` } : { label: p.label };
    }),
  }));
  return {
    through,
    targetMinutes,
    levels,
    bundles,
    speech,
    discardMode,
    nameForbidden: nameForbiddenWords(),
    ...(ttsMode === "off" ? {} : { ttsMode }),
  };
}
