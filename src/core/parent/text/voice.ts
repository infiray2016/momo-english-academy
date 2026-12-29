// 설정 탭의 '목소리' 칸의 글과 '듣기'가 읽는 두 문장(13절 C362). 목소리의 이름은 보이지 않고 번호만 보인다.
import type { VoiceSpeed } from "@/core/tts/choice";

export const VOICE_TEXT = {
  title: "목소리",
  speed: "말 빠르기",
  listen: "듣기",
  failed: "소리를 받지 못함 · 잠시 뒤 다시 시도",
  scope:
    "회화의 영어와 '미나와 함께 읽기'에 쓰입니다. 그 밖에는 기기 음성입니다.",
  nextLesson: "변경하면 다음 수업부터 적용됩니다.",
} as const;

/** 말 빠르기의 이름(보이는 차례). */
export const VOICE_SPEED_TEXT: Record<VoiceSpeed, string> = {
  slow: "느리게",
  normal: "보통",
  fast: "빠르게",
};

export const teacherVoiceText = (teacher: string) => `${teacher} 목소리`;

/** '듣기'가 읽는 글. 짧으면 말 빠르기의 차이가 들리지 않아 두 문장씩 둔다. 서버가 여기에서 읽고, 화면은 글을 보내지 않는다. */
export const VOICE_SAMPLE_TEXT = {
  en: "What did you do after school today? I went to the park and played soccer with my friends.",
  ko: "천천히 생각하고 말해도 괜찮아요. 모르는 낱말이 있으면 언제든지 물어보세요.",
} as const;
export type VoiceSampleLang = keyof typeof VOICE_SAMPLE_TEXT;
