// 이 쪽의 소리 하나: 재생기에 앱의 소리 요청과 소리 출력(src/lib/tts)을 끼운다. 기기의 목소리로 바꾸는 길은 없다.

import { normalizeTtsText } from "@/core/tts/key";
import type { LiveView } from "@/core/tutor/reading/contract";
import { requestTtsAudio, type TtsRequestBody } from "@/lib/tts/request";
import { createTtsAudioOutput } from "@/lib/tts/web-audio";
import { evenFetcherOf } from "./voice-even";
import type { Part } from "./voice-parts";
import { createVoicePlayer, type TapMore } from "./voice-player";

/** 이 수업의 선생님. 서버가 주는 수업(LiveView)에는 이름만 있고 id 가 없어 여기에 둔다. */
const TEACHER = "mina";
/** 첫 소리 하나를 기다리는 가장 긴 시간(ms). 합성의 시간 제한은 서버가 따로 둔다. */
const LIMIT_MS = 8000;

/** 소리로 보낼 글(끝점은 정규화한 글을 받는다). '~을 보다'의 물결표는 소리로도 나므로 뺀다. 수와 수 사이의 것(3~5)은 둔다. */
const spokenText = (text: string): string =>
  normalizeTtsText(text.replace(/(^|\D)~\s*/g, "$1"));

/** 소리를 청하는 데 드는 수업의 값: 세션 id 와, 서버가 설정에서 정한 빠르기. */
export type VoiceLesson = {
  lessonId: string;
  rates: NonNullable<LiveView["voice"]>["rates"];
};
export const ttsRequestOf = (
  { text, lang }: Part,
  { lessonId, rates }: VoiceLesson,
): TtsRequestBody => ({
  text: spokenText(text),
  ...(lang === "en"
    ? { use: "teacher_en", lang: "en-US" }
    : { use: "teacher_ko", lang: "ko-KR" }),
  teacher: TEACHER,
  rate: rates[lang],
  kind: "made",
  sessionId: lessonId,
});

/** 지금 열려 있는, 소리를 낼 수 있는 수업. */
let lesson: VoiceLesson | null = null;

export const player = createVoicePlayer({
  output: createTtsAudioOutput(),
  // 고르고 줄인 뒤의 소리가 재생기의 소리 표에 들어간다(다시 읽을 때 또 재거나 풀지 않는다)
  fetchSound: evenFetcherOf(
    async (part, signal) =>
      lesson
        ? requestTtsAudio(ttsRequestOf(part, lesson), { signal })
        : { ok: false, failure: "aborted" },
    LIMIT_MS,
  ),
  clock: () => performance.now(),
  rest: (ms) => new Promise((done) => setTimeout(done, ms)),
});

/** 이 서버가 소리를 줄 수 있는가. voice 칸이 없는 옛 서버에는 소리 길이 없다. */
export const canSound = ({ voice }: Pick<LiveView, "voice">) =>
  voice !== undefined && voice.mode !== "off" && voice.isReady;

/** 소리를 낼 수업을 정한다. 소리를 줄 수 없는 서버이면 아무 소리도 청하지 않는다. */
export const setTapLesson = (view: LiveView | null) => {
  const { lessonId = null, voice } = view ?? {};
  const next =
    view && voice && lessonId !== null && canSound(view)
      ? { lessonId, rates: voice.rates }
      : null;
  if (next && next.lessonId !== lesson?.lessonId) player.renew();
  lesson = next;
};
/** 아이가 눌러 듣는다. */
export function tap(key: string, parts: readonly Part[], more?: TapMore) {
  if (lesson === null) return;
  player.tap(key, parts, (report) => more?.onEnd?.(report), more);
}

/** 쪽이 가려져 있는가(다른 탭 · 다른 앱). */
export const isPageHidden = () => document.visibilityState === "hidden";

const PRESSES = ["pointerup", "touchend", "click", "keydown"] as const;
/** 소리가 켜져 있는 동안: 누를 때마다 자고 있는 소리 출력을 깨우고, 쪽이 숨으면 멈춘다. 돌려준 함수로 그만둔다. */
export function watchPage() {
  const onPress = () => player.wake();
  const onVisibility = () => {
    if (isPageHidden()) player.stop();
    else player.wake("resume");
  };
  for (const name of PRESSES) window.addEventListener(name, onPress, true);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    for (const name of PRESSES) window.removeEventListener(name, onPress, true);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
