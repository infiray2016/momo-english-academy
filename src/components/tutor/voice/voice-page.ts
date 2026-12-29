// 이 쪽의 소리 하나: 재생기에 앱의 소리 요청과 소리 출력(src/lib/tts)을 끼우고, 소리의 때를 서버에 알린다.

import type {
  LiveSound,
  LiveTtsRequest,
  LiveView,
} from "@/core/tutor/reading/contract";
import { requestTtsAudio } from "@/lib/tts/request";
import { createTtsAudioOutput } from "@/lib/tts/web-audio";
import { evenFetcherOf } from "./voice-even";
import type { Part } from "./voice-parts";
import { createVoicePlayer, type TapMore } from "./voice-player";

/** 이 수업의 선생님. 서버가 주는 수업(LiveView)에는 이름만 있고 id 가 없어 여기에 둔다. */
const TEACHER = "mina";
/** 첫 소리 하나를 기다리는 가장 긴 시간(ms). 합성의 시간 제한은 서버가 따로 둔다. */
const LIMIT_MS = 8000;

/** 소리로 보낼 글. '~을 보다'의 물결표는 소리로도 나므로 뺀다. 수와 수 사이의 것(3~5)은 둔다. */
const spokenText = (text: string): string => text.replace(/(^|\D)~\s*/g, "$1");

export const ttsRequestOf = ({ text, lang }: Part): LiveTtsRequest => ({
  text: spokenText(text),
  ...(lang === "en"
    ? { use: "teacher_en", lang: "en-US" }
    : { use: "teacher_ko", lang: "ko-KR" }),
  teacher: TEACHER,
  // 빠르기는 서버가 앱의 설정에서 정한다
  rate: 1,
  kind: "made",
});

/** 첫 소리의 길은 앱과 같고, 다시 받을 때에만 take 를 붙인다. */
export const takePathOf = (path: string, take: number) =>
  take === 1 ? path : `${path}?take=${take}`;

export const player = createVoicePlayer({
  output: createTtsAudioOutput(),
  // 고르고 줄인 뒤의 소리가 재생기의 소리 표에 들어간다(다시 읽을 때 또 재거나 풀지 않는다)
  fetchSound: evenFetcherOf(async (part, take, signal) => {
    const got = await requestTtsAudio(ttsRequestOf(part), {
      signal,
      fetchImpl: (path, init) => fetch(takePathOf(path, take), init),
    });
    return got.ok ? got.bytes : null;
  }, LIMIT_MS),
  clock: () => performance.now(),
  rest: (ms) => new Promise((done) => setTimeout(done, ms)),
});

/** 소리의 때를 알린다. 보내지 못해도 수업은 그대로 이어진다. */
export const tellSound = (sound: LiveSound) => {
  fetch("/api/sound", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sound),
    keepalive: true,
  }).catch(() => undefined);
};

/** 이 서버가 소리를 줄 수 있는가. voice 칸이 없는 옛 서버에는 소리 길이 없다. */
export const canSound = ({ voice }: Pick<LiveView, "voice">) =>
  voice !== undefined && voice.mode !== "off" && voice.isReady;

/** 아이가 눌러 듣는 소리가 속한 수업. 소리를 줄 수 없는 서버이면 null 이다. */
let tapLesson: string | null = null;
export const setTapLesson = (view: LiveView | null) => {
  tapLesson = view && canSound(view) ? view.lessonId : null;
};
export function tap(key: string, parts: readonly Part[], more?: TapMore) {
  const lessonId = tapLesson;
  if (lessonId === null) return;
  player.tap(
    key,
    parts,
    (report) => {
      tellSound({ ...report, lessonId, kind: "tap", turn: null, round: null });
      more?.onEnd?.(report);
    },
    more,
  );
}

let startedAt: number | null = null;
/** '수업 시작'을 누른 그 처리 안에서 부른다. 소리 출력을 깨우고, 첫 말의 때를 잴 기준을 적는다. */
export function pressStart() {
  startedAt = performance.now();
  player.stop();
  player.wake();
}
/** '수업 시작'을 누른 때. 한 번만 준다. 이 쪽에서 누르지 않았으면(새로 고침) null. */
export function takeStart() {
  const at = startedAt;
  startedAt = null;
  return at;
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
