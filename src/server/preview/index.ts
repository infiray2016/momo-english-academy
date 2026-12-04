import "server-only";
// 프리뷰 배포 관찰 쪽(/dev/teacher-probe)의 서버 몸(선생님 화면 plan 값 6 · 16, 컨트롤러 덧 2026-10-23 '단원 바로 가기').
// 관찰 쪽은 운영 빌드에 없고(next.config pageExtensions), 여기 함수도 운영 배포(VERCEL_ENV=production)면 아무것도 쓰지 않는다(깊이 방어).
// - 선생님 지우기: 집 프로필 teacher_key 를 비운다 — 다음 회화에서 '선생님을 골라요'가 다시 나온다(요청자가 미나 · 리오를 둘 다 봄, C117).
// - 단원 바로 가기: 영역 하나의 지금 단원을 고른 단계 · 단원 하나로 바꾼다. 단원 통과(P12) 전에 진짜 자료의 다른 단원 · 단계를
//   프리뷰에서 쓰게 하려는 시험 도구다. 새 규칙을 만들지 않고 첫 실행 · 배치 결과와 같은 단원 들기(unitEntryOf — 단원 시작 복사본 ·
//   사건)를 다시 쓴다. 그 단원의 회차가 이미 있으면(앞서 들었던 단원으로 돌아감) 그 회차를 그대로 쓰고, '새 회차로 열기'(newRound)면
//   회차가 있어도 새 회차(마지막 회차 + 1, 시작 개정 = 지금 최신)를 같은 복사본으로 넣는다 — 새 개정 카드는 그 개정으로 시작한 회차에서만
//   보이기 때문이다(회화 plan 정한 것 21 · 5절). 열린 옛 회차와 그 회차의 진행 중 세션은 건드리지 않는다. 범위 끝 알림은 넣지 않는다
//   (진짜 시작이 아니고, 같은 기준 키의 알림이 첫 실행 때 이미 있을 수 있다). 사건의 까닭은 preview_jump 다.
// - 호칭 칸(AI 음성 spec 설계 6 '이미 만든 프로필의 호칭을 고칠 길' · C237, plan 묶음 바-1): 집 프로필의 닉네임(별명 칸 tori_nickname)을 넣고
//   고치고 비운다. 1-나 부모 화면 '선생님 목소리' 행이 생기기 전의 프리뷰 길이다. 첫 실행과 같은 거부 검사(꼴 · 금지어)에 더해 고른 선생님의
//   이름과 같은 닉네임을 받지 않는다. 수업 낱말이라는 까닭으로는 거부하지 않는다. 영어 이름 칸은 고치지 않는다(가림의 재료). 바꾼 호칭은
//   다음에 여는 수업부터 쓰인다(회화 화면 자료가 수업을 열 때 프로필을 읽는다).
// 아이 이름 · 오류 글을 로그에 내지 않는다(오류 이름 · 코드만 — dbErrorTag).
import { and, desc, eq, max } from "drizzle-orm";
import { z } from "zod";
import { nameRejectionOf } from "@/core/profile/name-check";
import {
  firstRunSettingKeys,
  type SettingRead,
  unitEntryOf,
} from "@/core/profile/start";
import {
  AREAS,
  type Area,
  isUnitOf,
  LEVEL_MAX,
  LEVEL_MIN,
  UNITS_PER_LEVEL,
} from "@/core/seed/structure";
import { resolveTeacher } from "@/core/teacher/roster";
import { profiles, profileTracks, unitProgress } from "@/db/schema/learning";
import { progressEvents, settings } from "@/db/schema/operations";
import { type Db, getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { nameForbiddenWords, readHouseholdProfile } from "@/server/profile";
import { currentSeedRevision } from "@/server/seed/read";
import { getSettings } from "@/server/settings";
import { readHouseholdTeacher, rosterOf } from "@/server/teacher";

/** 단원 바로 가기 입력에 단계가 없을 때의 단계(가장 낮은 단계 — 지난 꼴의 입력과 같게 읽는다). */
export const PREVIEW_JUMP_DEFAULT_LEVEL = LEVEL_MIN;
/** 단원 바로 가기 사건의 까닭(progress_events target.source — 첫 실행 · 배치의 까닭과 가른다). */
export const PREVIEW_JUMP_SOURCE = "preview_jump";

type Env = Readonly<Record<string, string | undefined>>;

/** 관찰 쪽 도구를 쓸 수 있는 배포인가(운영 배포가 아님). */
export function previewToolsAllowed(env: Env = process.env): boolean {
  return env.VERCEL_ENV !== "production";
}

/** 단원 바로 가기가 고를 수 있는 단계(LEVEL_MIN~LEVEL_MAX). */
export function previewLevels(): number[] {
  const out: number[] = [];
  for (let level = LEVEL_MIN; level <= LEVEL_MAX; level += 1) out.push(level);
  return out;
}

/** 그 영역 · 단계에 있는 단원 번호(1단계 읽기 · 쓰기 0~5, 나머지 1~5 — isUnitOf 그대로). */
export function previewUnitsOf(area: Area, level: number): number[] {
  const out: number[] = [];
  for (let unit = 0; unit <= UNITS_PER_LEVEL; unit += 1)
    if (isUnitOf(area, level, unit)) out.push(unit);
  return out;
}

export type PreviewTrack = {
  area: Area;
  level: number | null;
  unit: number | null;
};

export type PreviewProbeView = {
  /** 집 프로필이 고른 선생님(명단 안 키일 때). */
  teacher: { key: string; nameKo: string } | null;
  /** 호칭 칸: 영어 이름과 닉네임(없으면 null — 닉네임이 있으면 그것이 호칭이다). */
  callName: { englishName: string; nickname: string | null };
  /** 영역마다 지금 단계 · 단원(배치 전은 null). */
  tracks: PreviewTrack[];
};

type PreviewDeps = { db?: Db; env?: Env };

/** 관찰 쪽 첫 그림 자료. 프로필이 없으면 undefined. */
export async function readPreviewProbe({
  db = getDb(),
}: PreviewDeps = {}): Promise<PreviewProbeView | undefined> {
  const profile = await readHouseholdProfile({ db });
  if (!profile) return undefined;
  const teacher = await readHouseholdTeacher({ db });
  const rows = await db
    .select({
      area: profileTracks.area,
      level: profileTracks.level,
      unit: profileTracks.unit,
    })
    .from(profileTracks)
    .where(eq(profileTracks.profileId, profile.id));
  return {
    teacher: teacher ? { key: teacher.key, nameKo: teacher.nameKo } : null,
    callName: {
      englishName: profile.englishName,
      nickname: profile.toriNickname,
    },
    tracks: AREAS.map(
      (area) =>
        rows.find((r) => r.area === area) ?? { area, level: null, unit: null },
    ),
  };
}

/** 집 프로필의 선생님 지우기(값 6). 운영 배포면 { ok: false }. */
export async function clearTeacherForPreviewFor({
  db = getDb(),
  env = process.env,
}: PreviewDeps = {}): Promise<{ ok: boolean }> {
  if (!previewToolsAllowed(env)) return { ok: false };
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false };
    await db
      .update(profiles)
      .set({ teacherKey: null })
      .where(eq(profiles.id, profile.id));
    return { ok: true };
  } catch (error) {
    logFailure("선생님 지우기", error);
    return { ok: false };
  }
}

export type NicknameOutcome =
  | {
      ok: true;
      /** 저장된 닉네임(비웠으면 null). */
      nickname: string | null;
    }
  | {
      ok: false;
      /** refused 운영 배포 · invalid 입력 꼴 · rejected 거부 검사(꼴 · 금지어 · 고른 선생님 이름) · no_profile · unavailable DB 오류. */
      reason: "refused" | "invalid" | "rejected" | "no_profile" | "unavailable";
    };

const NicknameInputSchema = z.strictObject({ nickname: z.string() });

/**
 * 호칭 칸의 닉네임 넣기 · 고치기 · 비우기(spec 설계 6). 운영 배포면 refused, 꼴이 틀린 입력은 invalid. 앞뒤 빈칸을 뺀 값이 비면 닉네임을
 * 비우고(호칭은 영어 이름), 아니면 거부 검사(nameRejectionOf — 금지어 · 고른 선생님의 영어 이름)를 지난 값만 넣는다. 이름은 로그에 내지 않는다.
 */
export async function saveNicknameForPreviewFor(
  input: unknown,
  { db = getDb(), env = process.env }: PreviewDeps = {},
): Promise<NicknameOutcome> {
  if (!previewToolsAllowed(env)) return { ok: false, reason: "refused" };
  const parsed = NicknameInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const nickname = parsed.data.nickname.trim();
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "no_profile" };
    if (nickname !== "") {
      const teacher = resolveTeacher(rosterOf(), profile.teacherKey);
      const rejection = nameRejectionOf(nickname, {
        forbidden: nameForbiddenWords(),
        teacherNames: teacher ? [teacher.nameEn] : [],
      });
      if (rejection !== undefined) return { ok: false, reason: "rejected" };
    }
    const saved = nickname === "" ? null : nickname;
    await db
      .update(profiles)
      .set({ toriNickname: saved })
      .where(eq(profiles.id, profile.id));
    return { ok: true, nickname: saved };
  } catch (error) {
    logFailure("호칭 칸 저장", error);
    return { ok: false, reason: "unavailable" };
  }
}

export type JumpUnitOutcome =
  | {
      ok: true;
      area: Area;
      level: number;
      unit: number;
      /** 지금 단원이 된 회차 번호(unit_progress.round). */
      round: number;
      /** 그 회차의 시작 개정(unit_progress.start_revision). */
      startRevision: number;
      /** 이 단원의 회차를 새로 넣었는가(앞서 들었던 단원을 그대로 쓰면 거짓). */
      started: boolean;
    }
  | { ok: false; reason: "refused" | "invalid" | "no_profile" | "unavailable" };

const JumpInputSchema = z
  .strictObject({
    area: z.enum(AREAS),
    level: z
      .number()
      .int()
      .min(LEVEL_MIN)
      .max(LEVEL_MAX)
      .default(PREVIEW_JUMP_DEFAULT_LEVEL),
    unit: z.number().int(),
    newRound: z.boolean().default(false),
  })
  .refine((v) => isUnitOf(v.area, v.level, v.unit));

/**
 * 단원 바로 가기(컨트롤러 덧 · 회화 plan 정한 것 21). 운영 배포면 refused, 그 단계에 없는 단원 · 단계 밖 · 꼴이 틀린 입력은 invalid.
 * 한 트랜잭션: 그 영역의 지금 단계 · 단원 행(profile_tracks)을 고른 단계 · 단원으로 → 그 단원 회차가 없거나 newRound 면 단원 들기
 * (unitEntryOf)의 회차를 넣음(회차 번호 = 마지막 + 1, 없으면 unitEntryOf 의 첫 회차) → 사건 한 행.
 */
export async function jumpUnitForPreviewFor(
  input: unknown,
  { db = getDb(), now, env = process.env }: PreviewDeps & { now: () => Date },
): Promise<JumpUnitOutcome> {
  if (!previewToolsAllowed(env)) return { ok: false, reason: "refused" };
  const parsed = JumpInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { area, level, unit, newRound } = parsed.data;
  try {
    const profile = await readHouseholdProfile({ db });
    if (!profile) return { ok: false, reason: "no_profile" };
    const keys = firstRunSettingKeys();
    const values: Record<string, unknown> = await getSettings(
      Object.fromEntries(keys.map((k) => [k, z.unknown()])),
      { db },
    );
    const read: SettingRead = (key) => values[key];
    const seedRevision = await currentSeedRevision({ db });
    const at = now();
    return await db.transaction(async (tx) => {
      const [track] = await tx
        .select()
        .from(profileTracks)
        .where(
          and(
            eq(profileTracks.profileId, profile.id),
            eq(profileTracks.area, area),
          ),
        )
        .for("update");
      if (!track) return { ok: false, reason: "no_profile" } as const;
      const [version] = await tx
        .select({ v: max(settings.version) })
        .from(settings);
      const entry = unitEntryOf({
        profileId: profile.id,
        area,
        level,
        unit,
        // 부모가 정한 시작과 같은 갈래(parent_adjustment · parent) — 까닭 글은 아래에서 preview_jump 로
        source: "first_run",
        read,
        seedRevision,
        settingsVersion: Number(version?.v ?? 0),
        now: at,
      });
      await tx
        .update(profileTracks)
        .set({ level, unit })
        .where(eq(profileTracks.id, track.id));
      const [last] = await tx
        .select({
          round: unitProgress.round,
          startRevision: unitProgress.startRevision,
        })
        .from(unitProgress)
        .where(
          and(
            eq(unitProgress.profileId, profile.id),
            eq(unitProgress.area, area),
            eq(unitProgress.level, level),
            eq(unitProgress.unit, unit),
          ),
        )
        .orderBy(desc(unitProgress.round))
        .limit(1);
      // 있는 회차를 쓰거나(옛 회차 · 그 세션은 그대로), 새 회차를 단원 들기와 같은 복사본 · 시작 개정(지금 최신)으로 넣는다
      const started = newRound || !last;
      const round = started
        ? last
          ? last.round + 1
          : entry.unitProgress.round
        : last.round;
      if (started)
        await tx.insert(unitProgress).values({ ...entry.unitProgress, round });
      await tx.insert(progressEvents).values({
        ...entry.event,
        target: { area, source: PREVIEW_JUMP_SOURCE },
        oldValue: { level: track.level, unit: track.unit },
      });
      return {
        ok: true,
        area,
        level,
        unit,
        round,
        startRevision: started ? seedRevision : last.startRevision,
        started,
      } as const;
    });
  } catch (error) {
    logFailure("단원 바로 가기", error);
    return { ok: false, reason: "unavailable" };
  }
}

function logFailure(what: string, error: unknown) {
  console.error(`관찰 쪽 ${what} 실패(${dbErrorTag(error)})`);
}
