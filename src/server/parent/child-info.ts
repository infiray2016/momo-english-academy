import "server-only";
// '아이 정보' 칸의 서버 몫(여러 자녀 spec 설계 8, 13절 C356 — AC-K9): 한글 이름 · 영어 이름 · 아바타를 고친다. 프로필의 세 칸만 바꾸고(이름의 앞 값은 가림에 쓰려고 남긴다, C361) 진도와 기록은 두며,
// 형제와 겹치는지는 아이 더하기와 같은 규칙(core/profile/siblings)으로 본다. 이름은 로그에 내지 않는다(DB 오류 글에는 이름이 실릴 수 있다).
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { nameRejectionOf } from "@/core/profile/name-check";
import { clashOf, hasSameName } from "@/core/profile/siblings";
import { type AvatarId, FirstRunInputSchema } from "@/core/profile/start";
import { resolveTeacher } from "@/core/teacher/roster";
import { profiles } from "@/db/schema/learning";
import { parentAuth } from "@/db/schema/operations";
import { currentFamily } from "@/server/access/family";
import { type Db, getDb } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { nameForbiddenWords, readHouseholdChildren } from "@/server/profile";
import { keepFormerNames } from "@/server/profile/former-names";
import { rosterOf } from "@/server/teacher";

export type EditChildOutcome =
  | { ok: true }
  | {
      ok: false;
      /** name_rejected 영어 이름의 거부 검사(꼴 · 금지어 · 고른 선생님의 이름) · same_name 형제나 고른 선생님과 같은 한글 이름. */
      reason:
        | "invalid"
        | "name_rejected"
        | "same_name"
        | "avatar_taken"
        | "unavailable";
    };

/** 바꾼 칸만 온다. 오지 않은 칸은 지금 값 그대로 둔다(다른 창에서 먼저 고친 것을 되돌리지 않게). */
const EditChildInputSchema = FirstRunInputSchema.pick({
  displayName: true,
  avatar: true,
})
  .extend({
    /** 꼴은 거부 검사가 본다(거부한 까닭을 그 칸에 알리려고). */
    englishName: z.string().trim(),
  })
  .partial()
  .extend({ childId: z.uuid() });

export async function editChild(
  raw: unknown,
  { db = getDb() }: { db?: Db } = {},
): Promise<EditChildOutcome> {
  const parsed = EditChildInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { childId, ...next } = parsed.data;
  try {
    return await db.transaction(async (tx): Promise<EditChildOutcome> => {
      // 아이 더하기와 같은 행을 잠가, 함께 온 더하기 · 고치기가 같은 이름이나 같은 아바타를 남기지 않게 한다
      const familyId = (await currentFamily({ db: tx })).id;
      await tx
        .select({ id: parentAuth.id })
        .from(parentAuth)
        .where(
          and(eq(parentAuth.kind, "pin"), eq(parentAuth.familyId, familyId)),
        )
        .for("update");
      const children = await readHouseholdChildren({ db: tx });
      const me = children.find(({ id }) => id === childId);
      if (!me) return { ok: false, reason: "invalid" };
      if (Object.keys(next).length === 0) return { ok: true };
      // 선생님 바꾸기(server/teacher changeTeacherFor)와 겹쳐 선생님과 같은 이름이 남지 않게 프로필 행도 잠근다
      const [profile] = await tx
        .select({
          teacherKey: profiles.teacherKey,
          displayName: profiles.displayName,
          englishName: profiles.englishName,
          toriNickname: profiles.toriNickname,
        })
        .from(profiles)
        .where(eq(profiles.id, childId))
        .for("update");
      if (!profile) return { ok: false, reason: "invalid" };
      const teacher = resolveTeacher(rosterOf(), profile.teacherKey);
      if (
        next.englishName !== undefined &&
        nameRejectionOf(next.englishName, {
          forbidden: nameForbiddenWords(),
          teacherNames: teacher ? [teacher.nameEn] : [],
        })
      )
        return { ok: false, reason: "name_rejected" };
      if (
        next.displayName !== undefined &&
        teacher &&
        hasSameName(teacher.nameKo, [{ name: next.displayName }])
      )
        return { ok: false, reason: "same_name" };
      const clash = clashOf(
        {
          name: next.displayName ?? me.displayName,
          avatar: next.avatar ?? (me.avatar as AvatarId),
        },
        children
          .filter(({ id }) => id !== childId)
          .map(({ displayName, avatar }) => ({
            name: displayName,
            avatar: avatar as AvatarId,
          })),
      );
      if (clash) return { ok: false, reason: clash };
      await tx.update(profiles).set(next).where(eq(profiles.id, childId));
      await keepFormerNames(tx, childId, profile, next);
      return { ok: true };
    });
  } catch (error) {
    console.error(`아이 정보 고치기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}
