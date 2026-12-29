import "server-only";
// 회화 선생님 명단 서버(선생님 화면 plan 값 5 · 6, 5절 명단 자료 · profiles.teacher_key · 3.3 '선생님을 골라요' · C130 · C141).
// 명단은 빌드에 묶은 seed/teachers.json(시드 목록 teachers)이다. 화면에는 TeacherView 만, AI 고정부에는 영어 이름 · 성격 글만 준다.
// 고르기는 그 아이에게 보이는 명단 안 선생님만, 아직 고르지 않은(또는 명단에 없는 키가 남은) 프로필에만 한 번 쓴다 — 두 기기가 겹쳐도
// 조건 붙은 UPDATE 하나라 한 번만 쓴다. 아이 이름 · 오류 글을 로그에 내지 않는다(오류 이름만).
import { and, eq, isNull, notInArray, or } from "drizzle-orm";
import { cache } from "react";
import { z } from "zod";
import { nameRejectionOf } from "@/core/profile/name-check";
import type { Teacher } from "@/core/seed/schema/teachers";
import { TEACHER_KEY } from "@/core/seed/structure";
import {
  resolveTeacher,
  type TeacherView,
  teacherViewOf,
  visibleTeachers,
} from "@/core/teacher/roster";
import { profiles } from "@/db/schema/learning";
import { type Db, type DbOrTx, getDb } from "@/server/db";
import { nameForbiddenWords, readHouseholdProfile } from "@/server/profile";
import { keepFormerNames } from "@/server/profile/former-names";
import { loadSeedList, type SeedListOptions } from "@/server/seed-lists";

/** 명단(명단 차례). 없거나 규격이 틀리면 던진다(SeedListError). */
export function rosterOf(opts: SeedListOptions = {}): Teacher[] {
  return loadSeedList("teachers", opts).teachers;
}

/** AI 고정부 선생님 블록의 재료(6.1 · 6.2 — 영어 이름 · 성격 글). */
export function teacherPromptOf(t: Pick<Teacher, "nameEn" | "personaEn">): {
  nameEn: string;
  personaEn: string;
} {
  return { nameEn: t.nameEn, personaEn: t.personaEn };
}

/** 그 아이에게 보일 선생님의 화면 몫(고르는 화면). */
export function teacherChoicesOf(
  roster: readonly Teacher[],
  child: {
    displayName: string;
    englishName: string;
    toriNickname: string | null;
  },
): TeacherView[] {
  return visibleTeachers(roster, {
    displayName: child.displayName,
    englishName: child.englishName,
    nickname: child.toriNickname,
  }).map(teacherViewOf);
}

export type TeacherReadOptions = { db?: DbOrTx; roster?: readonly Teacher[] };

/** 집 프로필이 고른 선생님(명단에 있는 키일 때). 프로필이 없거나 고르지 않았거나 명단 밖 키면 null. */
export async function readHouseholdTeacher({
  db = getDb(),
  roster,
}: TeacherReadOptions = {}): Promise<TeacherView | null> {
  const profile = await readHouseholdProfile({ db });
  if (!profile?.teacherKey) return null;
  const found = (roster ?? rosterOf()).find(
    (t) => t.key === profile.teacherKey,
  );
  return found ? teacherViewOf(found) : null;
}

/** 집 선생님(아이 화면 공유 — 요청마다 한 번). 읽기 실패는 null 이고 오류 이름만 남긴다. */
export const householdTeacher = cache(async (): Promise<TeacherView | null> => {
  try {
    return await readHouseholdTeacher();
  } catch (error) {
    console.error(
      `집 선생님 읽기 실패(${error instanceof Error ? error.name : "unknown"})`,
    );
    return null;
  }
});

// ── 고르기(값 6) ──────────────────────────────────────────────────

export type ChooseTeacherOutcome =
  | { ok: true }
  | { ok: false; reason: "unknown" | "hidden" | "already" };

const ChooseTeacherInputSchema = z.strictObject({
  key: z.string().regex(TEACHER_KEY),
});

/**
 * 선생님 고르기(서버 액션 chooseTeacher 의 몸). 꼴이 틀리거나 명단 밖 키면 unknown, 그 아이에게 보이지 않으면 hidden,
 * 이미 명단 안 선생님을 고른 프로필이면 already(조건 붙은 UPDATE 가 0 행 — 두 기기가 겹쳐도 한 번만 씀).
 * 집 프로필이 없으면 쓸 행이 없어 already 다(화면이 다시 읽으면 첫 실행으로 간다).
 */
export async function chooseTeacherFor(
  input: unknown,
  { db = getDb(), roster }: TeacherReadOptions = {},
): Promise<ChooseTeacherOutcome> {
  const parsed = ChooseTeacherInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "unknown" };
  const list = roster ?? rosterOf();
  const key = parsed.data.key;
  if (!list.some((t) => t.key === key)) return { ok: false, reason: "unknown" };
  const profile = await readHouseholdProfile({ db });
  if (!profile) return { ok: false, reason: "already" };
  const visible = visibleTeachers(list, {
    displayName: profile.displayName,
    englishName: profile.englishName,
    nickname: profile.toriNickname,
  });
  if (!visible.some((t) => t.key === key))
    return { ok: false, reason: "hidden" };
  const written = await db
    .update(profiles)
    .set({ teacherKey: key })
    .where(
      and(
        eq(profiles.id, profile.id),
        or(
          isNull(profiles.teacherKey),
          notInArray(
            profiles.teacherKey,
            list.map((t) => t.key),
          ),
        ),
      ),
    )
    .returning({ id: profiles.id });
  return written.length > 0 ? { ok: true } : { ok: false, reason: "already" };
}

// ── 바꾸기(부모 화면 — 정본 03 '선생님을 골라요' 행의 1-나 몫 · C130) ────────────

export type ChangeTeacherOutcome =
  | { ok: true; nameKo: string }
  | { ok: false; reason: "unknown" | "hidden" | "not_chosen" };

/**
 * 고른 선생님 바꾸기(부모 화면). 명단 밖 키면 unknown, 그 아이에게 보이지 않으면 hidden, 아이가 아직 고르지 않았으면 not_chosen(처음 고르기는 아이의
 * 몫이다). 프로필의 키만 바꾼다 — 진행 중인 회화는 처음 스냅숏의 키로 끝나고, 친한 정도 · 열린 이야기 · 지난 대화 요약은 프로필 단위라 그대로 이어진다.
 */
export async function changeTeacherFor(
  { db, profileId }: { db: Db; profileId: string },
  input: unknown,
  { roster = rosterOf() }: { roster?: readonly Teacher[] } = {},
): Promise<ChangeTeacherOutcome> {
  const parsed = ChooseTeacherInputSchema.safeParse(input);
  const next = roster.find((t) => t.key === parsed.data?.key);
  if (!next) return { ok: false, reason: "unknown" };
  return db.transaction(async (tx) => {
    // 부르는 이름과 함께 고쳐도 같은 이름이 남지 않게 프로필 행을 잠그고 본다(아래 saveNicknameFor 도 같다)
    const [profile] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .for("update");
    if (!profile || !resolveTeacher(roster, profile.teacherKey))
      return { ok: false, reason: "not_chosen" };
    if (!teacherChoicesOf(roster, profile).some((t) => t.key === next.key))
      return { ok: false, reason: "hidden" };
    await tx
      .update(profiles)
      .set({ teacherKey: next.key })
      .where(eq(profiles.id, profileId));
    return { ok: true, nameKo: next.nameKo };
  });
}

// ── 부르는 이름(부모 화면과 프리뷰 관찰 쪽이 함께 쓴다 — AC-28q · C237) ────────────

export type SaveNicknameOutcome =
  | {
      ok: true;
      /** 저장된 닉네임(비웠으면 null). */
      nickname: string | null;
    }
  | { ok: false; reason: "rejected" | "no_profile" };

/**
 * 닉네임 넣기 · 고치기 · 비우기. 앞뒤 빈칸을 뺀 값이 비면 닉네임을 비우고(호칭은 영어 이름), 아니면 첫 실행과 같은 거부 검사(꼴 · 금지어)에 고른
 * 선생님의 이름을 더해 본다. 수업 낱말이라는 까닭으로는 거부하지 않는다. DB 오류는 던진다.
 */
export async function saveNicknameFor(
  { db, profileId }: { db: Db; profileId: string },
  raw: string,
): Promise<SaveNicknameOutcome> {
  const nickname = raw.trim() || null;
  return db.transaction(async (tx) => {
    const [profile] = await tx
      .select({
        teacherKey: profiles.teacherKey,
        displayName: profiles.displayName,
        englishName: profiles.englishName,
        toriNickname: profiles.toriNickname,
      })
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .for("update");
    if (!profile) return { ok: false, reason: "no_profile" };
    const teacher = resolveTeacher(rosterOf(), profile.teacherKey);
    if (
      nickname !== null &&
      nameRejectionOf(nickname, {
        forbidden: nameForbiddenWords(),
        teacherNames: teacher ? [teacher.nameEn] : [],
      }) !== undefined
    )
      return { ok: false, reason: "rejected" };
    await tx
      .update(profiles)
      .set({ toriNickname: nickname })
      .where(eq(profiles.id, profileId));
    await keepFormerNames(tx, profileId, profile, { toriNickname: nickname });
    return { ok: true, nickname };
  });
}
