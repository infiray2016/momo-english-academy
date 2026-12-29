// 영어 소리 하나를 고르게 읽힌 것으로 받는다(13절 C327). 같은 글도 합성할 때마다 다르게 읽혀, 가끔 문장 가운데에서 쉬었다 이어지는 소리가 온다.
// 문장 부호로 설명되지 않는 긴 쉼이 있으면 같은 목소리로 다시 받아 고른 것을 쓴다. 소리를 잘라 내지 않고, 기기의 목소리로 넘기지 않는다.
// 첫 소리를 받지 못하면 같은 것을 두 번까지 더 청한다. 고르게 읽힌 것을 다시 받기가 실패하거나 늦으면 이미 받은 것을 낸다(다시 받기 때문에 소리가 안 나는 일은 없다). 값은 모두 실험 값이다.
import type { TtsFetched } from "@/lib/tts/request";
import type { FetchSound, Part } from "./voice-parts";
import {
  type Decode,
  type Decoded,
  decodeSound,
  loudWindowsOf,
  speechWindowOf,
  trimLead,
  WINDOW_MS,
} from "./voice-trim";

/** 첫 소리를 받지 못했을 때, 다시 청하기 전에 쉬는 시간(ms). 이어 읽는 글은 토막이 쉰 개가 넘어, 하나가 늦었다고 읽기를 끊지 않는다. */
const ASK_AGAIN_MS = [200, 800];
/** 이만큼 이어지는 낮은 구간을 쉼으로 본다(ms). 표본 16개에서 요청자가 못하다고 한 둘에만 이만한 구간이 있었다. */
const PAUSE_MS = 250;
/** 말 빠르기의 배수가 speedFactor 인 소리에서 쉼으로 보는 길이(13절 C362). 느리게 읽으면 낱말 사이도 그만큼 길다. */
const pauseMsOf = (speedFactor: number) => PAUSE_MS / speedFactor;
/** 쉼이 낀 소리를 다시 받는 가장 많은 횟수. 끝점은 부를 때마다 새로 합성한다. */
const RETAKES = 2;
/** 다시 받기를 모두 합쳐 기다리는 가장 긴 시간(ms). 지난 영어 합성 38번은 길어야 1.1초였다. */
const RETAKE_LIMIT_MS = 3000;

/** 말의 시작과 끝 사이에서 쉼으로 볼 만큼(pauseMsOf) 낮은 구간들의 길이(ms). 말로 볼 만큼 큰 곳이 없으면 null. */
export function pausesOf(
  { samples, rate }: Decoded,
  speedFactor = 1,
): number[] | null {
  const loud = loudWindowsOf(samples, rate);
  const start = speechWindowOf(loud);
  if (start === -1) return null;
  const end = loud.length - 1 - speechWindowOf([...loud].reverse());
  const pauses: number[] = [];
  const pauseMs = pauseMsOf(speedFactor);
  let low = 0;
  for (const isLoud of loud.slice(start, end + 1)) {
    if (!isLoud) {
      low += WINDOW_MS;
      continue;
    }
    if (low >= pauseMs) pauses.push(low);
    low = 0;
  }
  return pauses;
}

/**
 * 쉼을 설명하는 문장 부호: 뒤에 말이 이어지는 쉼표 · 쌍반점 · 쌍점 · 마침표 · 물음표 · 느낌표와 줄표. 이어 쓴 것("?!", "...")은 하나로 센다.
 * 빈칸이 뒤따르지 않는 점(a.m. 의 가운데, 3.5)과 낱말을 잇는 붙임표(well-known)는 쉬는 자리가 아니다.
 */
const PAUSE_MARK =
  /[,;:.?!…]+["'”’)]*(?=\s+\S)|(?:[–—]|--+|\s-(?=\s))(?=\s*\S)/g;
export const pauseMarksOf = (text: string) =>
  text.match(PAUSE_MARK)?.length ?? 0;

/** 문장 부호로 설명되지 않는 쉼의 합(ms). 0 이면 고른 소리다. 긴 쉼부터 부호의 수만큼 자연스러운 쉼으로 본다. 말이 없으면 null. */
export function strayPauseMsOf(
  sound: Decoded,
  text: string,
  speedFactor = 1,
): number | null {
  const pauses = pausesOf(sound, speedFactor);
  if (!pauses) return null;
  return pauses
    .sort((a, b) => b - a)
    .slice(pauseMarksOf(text))
    .reduce((sum, ms) => sum + ms, 0);
}

/** 소리 하나를 한 번 청한다(requestTtsAudio 처럼 던지지 않는다). */
export type RequestSound = (
  part: Part,
  signal: AbortSignal,
) => Promise<TtsFetched>;

const restFor = (ms: number) =>
  new Promise<void>((done) => setTimeout(done, ms));

/**
 * 받아서 고르고 맨 앞을 줄이는 FetchSound. limitMs 는 첫 소리를 기다리는 가장 긴 시간이다(다시 청하는 것까지).
 * speedFactorNow 는 지금 수업의 말 빠르기의 배수를 준다.
 */
export function evenFetcherOf(
  request: RequestSound,
  limitMs: number,
  decode?: Decode,
  rest: (ms: number) => Promise<void> = restFor,
  speedFactorNow: () => number = () => 1,
): FetchSound {
  async function firstOf(part: Part, signal: AbortSignal) {
    for (const ms of [0, ...ASK_AGAIN_MS]) {
      if (ms > 0) await rest(ms);
      if (signal.aborted) return null;
      const got = await request(part, signal);
      if (got.ok) return got.bytes;
      // 'AI 음성 쉬는 중'(resting)에 다시 청해도 같은 답이고, 끊긴 것(aborted)은 쓰지 않을 소리다
      if (got.failure !== "error") return null;
    }
    return null;
  }
  /** 다시 받은 것 가운데 가장 고른 것. 고른 소리가 나오면 거기서 그만둔다. */
  async function retake(
    part: Part,
    first: Picked,
    signal: AbortSignal,
    speedFactor: number,
  ) {
    let best = first;
    let count = 0;
    while (count < RETAKES) {
      const got = await request(part, signal);
      if (!got.ok || signal.aborted) break;
      count += 1;
      const { bytes } = got;
      const decoded = await decodeSound(bytes, decode);
      const strayMs =
        decoded && strayPauseMsOf(decoded, part.text, speedFactor);
      // 풀지 못했거나 말이 없는 소리로는 바꾸지 않는다
      if (strayMs === null) break;
      if (strayMs < best.strayMs) best = { bytes, decoded, strayMs };
      if (strayMs === 0) break;
    }
    return { best, count };
  }
  return async (part, cut) => {
    const limit = setTimeout(() => cut.abort(), limitMs);
    const bytes = await firstOf(part, cut.signal).finally(() =>
      clearTimeout(limit),
    );
    if (!bytes) return null;
    const decoded = await decodeSound(bytes, decode);
    // 푸는 사이에 읽기가 끊겼으면 쓰지 않을 소리를 더 청하지 않는다
    if (cut.signal.aborted) return null;
    const speedFactor = speedFactorNow();
    const strayMs =
      (part.lang === "en" &&
        decoded &&
        strayPauseMsOf(decoded, part.text, speedFactor)) ||
      0;
    const first: Picked = { bytes, decoded, strayMs };
    if (strayMs === 0)
      return { bytes: trimLead(bytes, decoded), retakes: 0, isPaused: false };
    // 늦은 다시 받기만 끊는다. cut 을 끊으면 이미 받은 첫 소리까지 버려진다
    const again = new AbortController();
    const stop = () => again.abort();
    cut.signal.addEventListener("abort", stop);
    const late = setTimeout(stop, RETAKE_LIMIT_MS);
    const { best, count } = await retake(
      part,
      first,
      again.signal,
      speedFactor,
    );
    clearTimeout(late);
    cut.signal.removeEventListener("abort", stop);
    return {
      bytes: trimLead(best.bytes, best.decoded),
      retakes: count,
      isPaused: best.strayMs > 0,
    };
  };
}
type Picked = { bytes: ArrayBuffer; decoded: Decoded | null; strayMs: number };
