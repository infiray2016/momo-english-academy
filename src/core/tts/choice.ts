// 부모가 아이마다 고르는 선생님 목소리와 말 빠르기(13절 C362). 수업을 열 때의 값을 sessions.voice 에 적고 그 수업 내내 쓴다.
// DB · 브라우저를 모르는 순수 모듈이다.
import { z } from "zod";

export const VOICE_SPEEDS = ["slow", "normal", "fast"] as const;
export type VoiceSpeed = (typeof VOICE_SPEEDS)[number];

export const VOICE_SPEED_KEY = "voice.speed";
/** 그 선생님의 목소리 설정 키. 값은 고른 후보의 key 이고, 빈 글이면 고르지 않은 것이다. */
export const teacherVoiceKey = (teacher: string) => `voice.teacher.${teacher}`;

/** 명단에 적힌 후보의 key(합성 요청의 teacher 와 같은 꼴). */
export const VoiceChoiceKey = z.string().regex(/^[a-z0-9_-]{1,40}$/, {
  message: "목소리 후보의 키는 소문자 · 숫자 · '_' · '-' 만",
});

const LessonVoiceSchema = z.object({
  /** 선생님 키 → 고른 후보의 key. 고르지 않은 선생님은 없다. */
  voices: z.record(z.string(), VoiceChoiceKey),
  speed: z.enum(VOICE_SPEEDS),
});
/** 수업 하나의 목소리와 말 빠르기(sessions.voice). */
export type LessonVoice = z.infer<typeof LessonVoiceSchema>;

/** sessions.voice 의 값을 읽는다. 비었거나 꼴이 틀리면 null 이고, null 은 '후보 1번 · 보통'이다. */
export const lessonVoiceOf = (value: unknown): LessonVoice | null =>
  LessonVoiceSchema.safeParse(value).data ?? null;

/** '느리게' · '빠르게'의 배수(tts.speed_factor.*). */
export type SpeedFactors = { slow: number; fast: number };

/** 말 빠르기의 배수. '보통'은 늘 1이다. */
export const speedFactorOf = (
  speed: VoiceSpeed,
  factors: SpeedFactors,
): number => (speed === "normal" ? 1 : factors[speed]);

/** 고를 수 있는 말 빠르기마다의 배수. */
export const speedFactorsOf = (factors: SpeedFactors): number[] =>
  VOICE_SPEEDS.map((speed) => speedFactorOf(speed, factors));
