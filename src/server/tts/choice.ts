import "server-only";
// 여는 수업에 적을 선생님 목소리와 말 빠르기(13절 C362): 부모가 그 아이에게 고른 값(12절 voice.*).
import { z } from "zod";
import {
  type LessonVoice,
  teacherVoiceKey,
  VOICE_SPEED_KEY,
  VOICE_SPEEDS,
  VoiceChoiceKey,
} from "@/core/tts/choice";
import type { DbOrTx } from "@/server/db";
import { dbErrorTag } from "@/server/db/safe-error";
import { getSettings } from "@/server/settings";
import { rosterOf } from "@/server/teacher";

type At = { db: DbOrTx; profileId: string };

/** 그 아이에게 고른 값. 고르지 않은(빈 글) 선생님은 voices 에 없다. 키가 없거나 꼴이 틀리면 던진다. */
export async function readVoiceChoice(at: At): Promise<LessonVoice> {
  const teachers = rosterOf().map(({ key }) => key);
  const s = await getSettings(
    {
      ...Object.fromEntries(
        teachers.map((key) => [
          teacherVoiceKey(key),
          z.union([z.literal(""), VoiceChoiceKey]),
        ]),
      ),
      [VOICE_SPEED_KEY]: z.enum(VOICE_SPEEDS),
    },
    at,
  );
  const picked: Record<string, string> = s;
  return {
    voices: Object.fromEntries(
      teachers
        .map((key) => [key, picked[teacherVoiceKey(key)] ?? ""])
        .filter(([, choice]) => choice !== ""),
    ),
    speed: s[VOICE_SPEED_KEY],
  };
}

/** 수업을 열 때 읽는다. 읽지 못해도 던지지 않고 null('후보 1번 · 보통')을 준다. 목소리 때문에 수업이 열리지 않는 일이 없게 한다. */
export async function readLessonVoice(at: At): Promise<LessonVoice | null> {
  try {
    return await readVoiceChoice(at);
  } catch (error) {
    console.error(`수업의 목소리 읽기 실패(${dbErrorTag(error)})`);
    return null;
  }
}
