import "server-only";
// '회화 선생님' 칸의 서버 몫(부모 화면 1차 묶음 마 — 정본 03 '선생님을 골라요' · '선생님 목소리' 행, AC-28q · AC-P7): 보일 선생님, 바꾸기, 부르는 이름.
// 아이 이름 · 오류 글을 로그에 내지 않는다(오류 이름만).
import { eq } from "drizzle-orm";
import { z } from "zod";
import { resolveTeacher, type TeacherView } from "@/core/teacher/roster";
import { TTS_MODE_KEY, TTS_MODES } from "@/core/tts/settings";
import { profiles } from "@/db/schema/learning";
import { dbErrorTag } from "@/server/db/safe-error";
import { getSettings } from "@/server/settings";
import {
  type ChangeTeacherOutcome,
  changeTeacherFor,
  rosterOf,
  type SaveNicknameOutcome,
  saveNicknameFor,
  teacherChoicesOf,
} from "@/server/teacher";
import type { ParentContext } from "./context";

export type TeacherSettings = {
  /** 이 아이에게 보일 선생님(아이의 이름과 같은 선생님은 빠진다). */
  teachers: TeacherView[];
  /** 고른 선생님. 아이가 아직 고르지 않았으면 null. */
  currentKey: string | null;
  englishName: string;
  nickname: string | null;
  /** 선생님 목소리 안내문(C228)을 보이는가. 첫 실행과 같이 AI 음성을 쓸 때만이다. */
  voiceNotice: boolean;
};

export async function readTeacherSettings({
  db,
  profileId,
}: ParentContext): Promise<TeacherSettings> {
  const [profile] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, profileId));
  if (!profile) throw new Error("프로필이 없다");
  const settings = await getSettings(
    { [TTS_MODE_KEY]: z.enum(TTS_MODES) },
    { db, profileId },
  );
  const roster = rosterOf();
  return {
    teachers: teacherChoicesOf(roster, profile),
    currentKey: resolveTeacher(roster, profile.teacherKey)?.key ?? null,
    englishName: profile.englishName,
    nickname: profile.toriNickname,
    voiceNotice: settings[TTS_MODE_KEY] !== "off",
  };
}

export type ParentTeacherOutcome =
  | ChangeTeacherOutcome
  | { ok: false; reason: "unavailable" };

/** 회화 선생님 바꾸기. */
export async function changeTeacher(
  { db, profileId }: ParentContext,
  input: unknown,
): Promise<ParentTeacherOutcome> {
  try {
    return await changeTeacherFor({ db, profileId }, input);
  } catch (error) {
    console.error(`회화 선생님 바꾸기 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}

export type CallNameOutcome =
  | Extract<SaveNicknameOutcome, { ok: true }>
  | {
      ok: false;
      /** rejected 거부 검사(server/teacher saveNicknameFor). */
      reason: "invalid" | "rejected" | "unavailable";
    };

const CallNameInputSchema = z.strictObject({ nickname: z.string() });

/** 부르는 이름(닉네임) 넣기 · 고치기 · 비우기. 비우면 영어 이름으로 부른다. */
export async function saveCallName(
  { db, profileId }: ParentContext,
  input: unknown,
): Promise<CallNameOutcome> {
  const parsed = CallNameInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  try {
    const saved = await saveNicknameFor(
      { db, profileId },
      parsed.data.nickname,
    );
    if (saved.ok) return saved;
    const rejected = saved.reason === "rejected";
    return { ok: false, reason: rejected ? "rejected" : "unavailable" };
  } catch (error) {
    console.error(`부르는 이름 저장 실패(${dbErrorTag(error)})`);
    return { ok: false, reason: "unavailable" };
  }
}
