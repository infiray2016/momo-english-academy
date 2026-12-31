import "server-only";
// 설정 탭의 '목소리' 칸(13절 C362): 보는 아이의 선생님 목소리와 말 빠르기를 읽고 바꾸고, 고른 것을 들려준다. 바꾼 값은 다음에 여는 수업부터 쓰인다.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { bandOf } from "@/core/level-band";
import {
  VOICE_SAMPLE_TEXT,
  type VoiceSampleLang,
} from "@/core/parent/text/voice";
import { LEVEL_MIN } from "@/core/seed/structure";
import {
  speedFactorOf,
  teacherVoiceKey,
  VOICE_SPEED_KEY,
  VOICE_SPEEDS,
  VoiceChoiceKey,
  type VoiceSpeed,
} from "@/core/tts/choice";
import { spedFactorsOf, ttsRateOf } from "@/core/tts/rate";
import { voiceChoiceKeysOf, voiceNameOf } from "@/core/tts/voice";
import { profileTracks } from "@/db/schema/learning";
import { getSetting } from "@/server/settings";
import { rosterOf } from "@/server/teacher";
import { readVoiceChoice } from "@/server/tts/choice";
import {
  synthesizeSpeech,
  type TtsSpeakDeps,
  ttsConfigOf,
  ttsErrorAnswer,
  ttsInvalidAnswer,
  ttsRunOf,
} from "@/server/tts/speak";
import { cachedTtsConfig } from "@/server/tts/store";
import { readTutorFrame } from "@/server/tutor/settings";
import type { ParentContext } from "./context";
import {
  type ChangeSettingsOutcome,
  type SettingChange,
  writeSettings,
} from "./settings";

export type VoiceSettings = {
  /** 선생님마다 후보의 key(보이는 번호의 차례)와 지금 고른 것. 고르지 않았으면 1번이다. */
  teachers: {
    key: string;
    nameKo: string;
    choices: string[];
    picked: string;
  }[];
  speed: VoiceSpeed;
  playLimits: Awaited<ReturnType<typeof readTutorFrame>>["playLimits"];
};

type VoiceContext = Pick<ParentContext, "db" | "profileId" | "now">;

/** 지금 쓰는 음성 계열의 후보가 있는 선생님들. */
async function choosableTeachers({ db, now }: VoiceContext) {
  const { settings } = await cachedTtsConfig(db, {
    nowMs: now.getTime(),
    roster: rosterOf,
  });
  return rosterOf().flatMap((teacher) => {
    const choices = voiceChoiceKeysOf(teacher, settings.voiceFamily);
    const [first] = choices;
    return first === undefined
      ? []
      : [{ key: teacher.key, nameKo: teacher.nameKo, choices, first }];
  });
}

export async function readVoiceSettings(
  ctx: VoiceContext,
): Promise<VoiceSettings> {
  const teachers = await choosableTeachers(ctx);
  const { voices, speed } = await readVoiceChoice(ctx);
  const { playLimits } = await readTutorFrame(ctx);
  return {
    teachers: teachers.map(({ key, nameKo, choices, first }) => ({
      key,
      nameKo,
      choices,
      picked: choices.find((choice) => choice === voices[key]) ?? first,
    })),
    speed,
    playLimits,
  };
}

/** 고른 칸만 온다. 오지 않은 칸은 지금 값 그대로 둔다. */
const VoiceInputSchema = z.strictObject({
  voices: z.record(z.string(), VoiceChoiceKey).optional(),
  speed: z.enum(VOICE_SPEEDS).optional(),
});

/** 이 아이의 목소리와 말 빠르기를 바꾼다. 이미 연 수업은 열 때의 값으로 끝난다. */
export async function changeVoiceSettings(
  ctx: ParentContext,
  input: unknown,
): Promise<ChangeSettingsOutcome> {
  const parsed = VoiceInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { voices = {}, speed } = parsed.data;
  const picked = Object.entries(voices);
  if (picked.length > 0) {
    const teachers = await choosableTeachers(ctx);
    const isOffered = ([teacher, choice]: [string, string]) =>
      teachers.some(
        ({ key, choices }) => key === teacher && choices.includes(choice),
      );
    if (!picked.every(isOffered)) return { ok: false, reason: "invalid" };
  }
  const changes: SettingChange[] = picked.map(([teacher, value]) => ({
    key: teacherVoiceKey(teacher),
    scope: "profile",
    value,
  }));
  if (speed !== undefined)
    changes.push({ key: VOICE_SPEED_KEY, scope: "profile", value: speed });
  return changes.length === 0 ? { ok: true } : writeSettings(ctx, changes);
}

/** '듣기' 한 문장의 요청. 글을 보내는 칸은 없다(읽는 문장은 서버에 있다). */
export const VoiceSampleSchema = z.strictObject({
  teacher: z.string(),
  voice: VoiceChoiceKey,
  speed: z.enum(VOICE_SPEEDS),
  lang: z.enum(["en", "ko"]),
  /** 화면이 그려진 아이. */
  childId: z.string(),
});
type VoiceSample = z.infer<typeof VoiceSampleSchema>;

const SAMPLE_USE = {
  en: { use: "teacher_en", lang: "en-US" },
  ko: { use: "teacher_ko", lang: "ko-KR" },
} as const satisfies Record<VoiceSampleLang, unknown>;

/** 그 아이의 회화 단계에서 선생님이 영어로 말하는 빠르기. 아직 단계가 없으면 첫 구간의 것이다. */
async function talkRateOf({ db, profileId }: VoiceContext): Promise<number> {
  const [track] = await db
    .select({ level: profileTracks.level })
    .from(profileTracks)
    .where(
      and(
        eq(profileTracks.profileId, profileId),
        eq(profileTracks.area, "talk"),
      ),
    );
  const band = bandOf(track?.level ?? LEVEL_MIN);
  return getSetting(`speech.rate.${band}`, z.number().positive(), { db });
}

/** 고른 목소리와 빠르기로 정해진 문장 하나를 읽은 소리. 명단에 없는 후보이면 400 이다. */
export async function speakVoiceSample(
  ctx: VoiceContext & Pick<ParentContext, "familyId">,
  { teacher, voice: choice, speed, lang }: VoiceSample,
  deps: Omit<TtsSpeakDeps, "db"> = {},
): Promise<Response> {
  const run = ttsRunOf({ ...deps, db: ctx.db });
  const config = await ttsConfigOf(run);
  if (config === null) return ttsErrorAnswer();
  const { settings, rateInputs, roster } = config;
  const family = settings.voiceFamily;
  const isOffered = roster.some(
    (one) =>
      one.key === teacher && voiceChoiceKeysOf(one, family).includes(choice),
  );
  const voice = voiceNameOf({
    ...SAMPLE_USE[lang],
    teacher,
    family,
    roster,
    materialVoice: "",
    voice: choice,
  });
  if (!isOffered || voice === undefined) return ttsInvalidAnswer();
  const { rateFactor, rateFactorKo } = spedFactorsOf(
    rateInputs,
    speedFactorOf(speed, settings.speedFactors),
  );
  return synthesizeSpeech(
    {
      ...SAMPLE_USE[lang],
      text: VOICE_SAMPLE_TEXT[lang],
      voice,
      rate:
        lang === "ko"
          ? ttsRateOf(rateInputs.rateKo, rateFactorKo)
          : ttsRateOf(await talkRateOf(ctx), rateFactor),
      kind: "fixed",
      owner: { familyId: ctx.familyId, profileId: null, sessionId: null },
    },
    config,
    run,
  );
}
