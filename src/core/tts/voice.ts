// AI 목소리 고르기(spec 설계 7 · C227 · C229 (1) · (8), 접점 나). 목소리 이름은 명단 voice.ai[계열] 의 Google 전체 이름이고, 계열은
// tts.voice_family 가 정한다. 앱 코드는 계열 이름 · 목소리 이름 글자를 갖지 않는다(AC-28b · AC-28p). DB · 브라우저 없는 순수 함수.
// 쓰임을 가르는 규칙과 쓰임 이름은 기기 음성 길(core/teacher/voice.ts)의 것을 그대로 쓴다.
import type { VoiceUse } from "@/core/teacher/voice";

/** 명단 목소리 칸의 AI 목소리 묶음: 계열 키마다 영어 · 한국어 목소리의 Google 전체 이름(계열마다 두 언어 다 있어야 한다). */
export type TtsAiVoices = Readonly<Record<string, { en: string; ko: string }>>;

/** 부모가 고를 수 있는 후보(13절 C362): 계열 키마다 차례대로. 첫째는 ai 의 목소리다. */
export type TtsAiVoiceChoices = Readonly<
  Record<string, readonly { key: string; en: string; ko: string }[]>
>;

/** 목소리 고르기에 쓰는 명단의 몫(구조로만 받는다 — 명단 규격의 voice.ai 는 선택 칸). */
export type TtsRosterTeacher = {
  key: string;
  voice: {
    ai?: TtsAiVoices | undefined;
    aiChoices?: TtsAiVoiceChoices | undefined;
  };
};

/** 회화 수업과 '인사 듣기'가 쓰는 쓰임(spec 설계 7 '켜는 조건'): 선생님 영어 하나. */
export const TALK_SCREEN_USES: readonly VoiceUse[] = ["teacher_en"];
/** 말하기 · 쓰기 세션이 쓰는 쓰임(13절 C378 (2)): 선생님 영어와 선생님 한국어 줄. 글 자료도 선생님 영어로 읽는다. */
export const SESSION_SCREEN_USES: readonly VoiceUse[] = [
  "teacher_en",
  "teacher_ko",
];

const normalizeLang = (lang: string) => lang.toLowerCase().replaceAll("_", "-");

/** Google 목소리 이름의 언어 몫('en-US-…' → 'en-us'). 이름 앞 두 조각이다(Google 목소리 이름 규약). */
function langOfVoiceName(name: string): string {
  return normalizeLang(name.split("-").slice(0, 2).join("-"));
}

function teacherVoices(
  roster: readonly TtsRosterTeacher[],
  teacher: string,
  family: string,
  choice: string | undefined,
): { en: string; ko: string } | undefined {
  const voice = roster.find((t) => t.key === teacher)?.voice;
  return (
    voice?.aiChoices?.[family]?.find(({ key }) => key === choice) ??
    voice?.ai?.[family]
  );
}

/** 그 계열에서 부모가 고를 수 있는 후보의 key(차례대로). 후보가 없으면 빈 목록이다. */
export const voiceChoiceKeysOf = (
  { voice }: TtsRosterTeacher,
  family: string,
): string[] => (voice.aiChoices?.[family] ?? []).map(({ key }) => key);

/**
 * 쓰임 · 선생님 · 언어 · 계열로 AI 목소리 이름을 고른다(AC-28b). 없으면 undefined(그 읽기는 합성하지 않는다 — 끝점은 400).
 * - 선생님 영어 · 선생님 한국어 줄: 고른 선생님(teacher 키)의 그 계열 en · ko 이름. 선생님 키가 없거나 명단에 없거나 이름이 비면 없음.
 *   voice(고른 후보의 key)가 그 선생님의 후보에 있으면 그 후보의 이름이고, 없거나 주지 않으면 ai 의 이름이다(13절 C362).
 * - 글 자료: tts.material_voice.<계열>(materialVoice). 빈 글이면 없음.
 * 고른 이름의 언어 몫이 요청 언어(lang)와 다르면 없음이다(기기가 아무 목소리 · 언어나 부르지 못한다, spec 설계 9 끝점).
 */
export function voiceNameOf({
  use,
  teacher,
  lang,
  family,
  roster,
  materialVoice,
  voice,
}: {
  use: VoiceUse;
  teacher?: string | undefined;
  lang: string;
  family: string;
  roster: readonly TtsRosterTeacher[];
  materialVoice: string;
  voice?: string | undefined;
}): string | undefined {
  let name: string | undefined;
  if (use === "material") {
    name = materialVoice;
  } else if (teacher !== undefined) {
    const voices = teacherVoices(roster, teacher, family, voice);
    name = use === "teacher_ko" ? voices?.ko : voices?.en;
  }
  if (name === undefined || name.trim() === "") return undefined;
  return langOfVoiceName(name) === normalizeLang(lang) ? name : undefined;
}

/**
 * 화면이 쓰는 쓰임의 목소리 이름이 켠 계열에 다 있는가(spec 설계 7 '켜는 조건' · AC-28b). 하나라도 비면 그 화면은 모든 읽기를 기기 음성으로 한다.
 * 선생님 쓰임은 명단의 모든 선생님에 그 언어 이름이 있어야 하고(회화는 아이가 고른 선생님이 누구든 같아야 한다), 명단이 비면 아니오다.
 * 글 자료는 tts.material_voice.<계열> 이 비어 있지 않아야 한다.
 */
export function screenVoicesReady(
  uses: readonly VoiceUse[],
  {
    family,
    roster,
    materialVoice,
  }: {
    family: string;
    roster: readonly TtsRosterTeacher[];
    materialVoice: string;
  },
): boolean {
  return uses.every((use) => {
    if (use === "material") return materialVoice.trim() !== "";
    if (roster.length === 0) return false;
    return roster.every((t) => {
      const voices = t.voice.ai?.[family];
      const name = use === "teacher_ko" ? voices?.ko : voices?.en;
      return name !== undefined && name.trim() !== "";
    });
  });
}
