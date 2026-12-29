// '목소리' 칸의 '듣기'가 내는 소리(13절 C362). 고른 목소리로 영어 한 문장과 한국어 한 문장을 이어 읽는다. 한 번에 하나만 읽는다.
// 같은 탭에 마이크 확인이 있어, 소리 출력을 켜 둔 채 두지 않는다: 누름 안에서 깨우고, 다 읽었거나 멈추면 재운다.
import { type Nappable, napOf } from "@/components/tutor/voice/nap";
import type { PlayLimits } from "@/components/tutor/voice/voice-player";
import type { VoiceSampleLang } from "@/core/parent/text/voice";
import type { VoiceSpeed } from "@/core/tts/choice";
import {
  createTtsAudioOutput,
  type TtsAudioOutput,
  type TtsPlayback,
} from "@/lib/tts/web-audio";

export const VOICE_SAMPLE_PATH = "/parent/voice-sample";
const HTTP_CONFLICT = 409;
const LANGS: readonly VoiceSampleLang[] = ["en", "ko"];

export type SampleAsk = { teacher: string; voice: string; speed: VoiceSpeed };
/** door: 부모 세션이 끝나 PIN 화면으로 가야 한다 · other_child: 다른 창에서 아이를 바꿨다. */
type Failure = "failed" | "door" | "other_child";
/** 읽기 하나의 끝. stopped 는 멈췄거나 다른 읽기로 바뀐 것이다. */
export type SampleEnd = "ended" | "stopped" | Failure;
type Sound = { bytes: ArrayBuffer } | { failure: Failure };

export function voiceSampleOf({
  output,
  sleep,
  request = (input, init) => fetch(input, init),
}: {
  output: Pick<TtsAudioOutput, "wake" | "whenAwake" | "play">;
  /** 소리 출력을 재운다. */
  sleep: () => void;
  request?: (input: string, init: RequestInit) => Promise<Response>;
}) {
  /** 받아 둔 소리(문장마다). 영어의 빠르기는 아이의 회화 단계를 따르므로 아이마다 따로 둔다. 쪽을 새로 열면 사라진다. */
  const kept = new Map<string, ArrayBuffer>();
  let current: { cut: AbortController; playback?: TtsPlayback | null } | null =
    null;

  async function soundOf(
    ask: SampleAsk & { lang: VoiceSampleLang; childId: string | undefined },
    signal: AbortSignal,
  ): Promise<Sound> {
    const { teacher, voice, speed, lang, childId } = ask;
    const key = [childId, teacher, voice, speed, lang].join(" ");
    const had = kept.get(key);
    if (had) return { bytes: had };
    try {
      const response = await request(VOICE_SAMPLE_PATH, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(ask),
        cache: "no-store",
        redirect: "manual",
        signal,
      });
      if (response.type === "opaqueredirect") return { failure: "door" };
      if (response.status === HTTP_CONFLICT) return { failure: "other_child" };
      if (!response.ok) return { failure: "failed" };
      const bytes = await response.arrayBuffer();
      kept.set(key, bytes);
      return { bytes };
    } catch {
      return { failure: "failed" };
    }
  }

  /** 읽던 것과 나가 있는 요청을 끊는다. */
  function cut() {
    current?.cut.abort();
    current?.playback?.stop();
    current = null;
  }
  function stop() {
    if (!current) return;
    cut();
    sleep();
  }

  /** 누름을 처리하는 안에서, 첫 await 보다 앞에 부른다. 던지지 않는다. */
  async function play(
    ask: SampleAsk,
    childId: string | undefined,
    { startTimeoutMs, endExtraMs }: PlayLimits,
  ): Promise<SampleEnd> {
    cut();
    const run: NonNullable<typeof current> = { cut: new AbortController() };
    current = run;
    const { signal } = run.cut;
    output.wake("gesture");
    // 두 문장을 함께 청하고 차례로 읽는다
    const sounds = LANGS.map((lang) =>
      soundOf({ ...ask, lang, childId }, signal),
    );
    let end: SampleEnd = "ended";
    for (const asked of sounds) {
      const sound = await asked;
      await output.whenAwake(startTimeoutMs, signal);
      if (current !== run) return "stopped";
      if ("failure" in sound) {
        end = sound.failure;
        break;
      }
      run.playback = output.play(sound.bytes, {
        startTimeoutMs,
        endExtraMs,
        onStart: () => undefined,
      });
      const result = await run.playback.result;
      run.playback = null;
      if (current !== run) return "stopped";
      if (result !== "ended" && result !== "no-end") {
        end = "failed";
        break;
      }
    }
    stop();
    return end;
  }
  return { play, stop };
}

const nap = napOf(() => new AudioContext() as unknown as Nappable);
/** 이 쪽의 '듣기' 하나. */
export const voiceSample = voiceSampleOf({
  output: createTtsAudioOutput({ createContext: nap.createContext }),
  sleep: nap.sleep,
});
