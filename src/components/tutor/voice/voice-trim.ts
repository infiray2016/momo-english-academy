// 받은 소리의 맨 앞 조용한 구간을 줄인다(13절 C324). 합성한 소리에는 말이 시작되기 전에 작은 바탕 소리가 0.1 ~ 0.9초 붙어 온다.
// 목소리와 문장 안의 쉼, 맨 끝은 건드리지 않는다. 줄이지 못하면 받은 바이트를 그대로 준다(줄이기 때문에 소리가 안 나는 일은 없다).

/** 크기를 재는 창(ms). 말이 시작되는 때를 10ms 단위로 가른다. */
export const WINDOW_MS = 10;
/** 말로 보는 크기(dBFS). 바탕 소리는 -45 ~ -55 이고 잠깐 -36 까지 오르며, 모음은 -25 보다 크다. 그 사이에 둔다. */
const SPEECH_DB = -35;
/** 이 안에 한 번 더 커져야 말의 시작이다(ms). 한 번 튄 소리에 속지 않게 한다. */
const AGAIN_MS = 30;
/** 말 앞에 남기는 길이(ms). 재 본 소리에서 He 의 h 가 시작 자리보다 70ms 앞에서부터 작게 났다. f · th 처럼 작게 시작하는 다른 첫소리까지 여유를 둔다. */
const LEAD_MS = 120;
/** 시작이 이보다 이르면 그대로 둔다(ms). 줄여도 80ms 가 안 된다. */
const EARLY_MS = 200;
/** 자른 맨 앞이 0 에서 올라오는 길이(ms). 딱 소리가 나지 않게 한다. */
const FADE_MS = 8;
/** 풀기를 기다리는 가장 긴 시간(ms). Mac 의 브라우저에서 길어야 130ms 였고, 넘으면 줄이지 않고 바로 낸다. */
const DECODE_LIMIT_MS = 500;
/** Google 이 주는 소리의 표본율. 같은 값으로 풀어 다시 바꾸는 일이 없게 한다. */
const RATE = 24_000;

export type Decoded = { samples: Float32Array; rate: number };
export type Decode = (bytes: ArrayBuffer) => Promise<Decoded>;

const countOf = (ms: number, rate: number) => Math.round((ms / 1000) * rate);

/** 창마다 말로 볼 만큼 큰가. 끝에 남는 토막은 세지 않는다. */
export function loudWindowsOf(samples: Float32Array, rate: number): boolean[] {
  const size = countOf(WINDOW_MS, rate);
  return Array.from({ length: Math.floor(samples.length / size) }, (_, i) => {
    let sum = 0;
    for (const value of samples.subarray(i * size, (i + 1) * size))
      sum += value * value;
    return 10 * Math.log10(sum / size) > SPEECH_DB;
  });
}
/** 말이 시작되는 창. AGAIN_MS 안에 한 번 더 큰 첫 창이고, 없으면 -1. */
export const speechWindowOf = (loud: readonly boolean[]) =>
  loud.findIndex(
    (isLoud, i) =>
      isLoud && loud.slice(i + 1, i + 1 + AGAIN_MS / WINDOW_MS).includes(true),
  );
/** 말이 시작되는 표본의 자리. 말로 볼 만큼 큰 곳이 없으면 null. */
export function speechStartOf(samples: Float32Array, rate: number) {
  const at = speechWindowOf(loudWindowsOf(samples, rate));
  return at === -1 ? null : at * countOf(WINDOW_MS, rate);
}

/** from 부터 끝까지를 16비트 모노 WAV 로 만든다. */
export function wavFrom(samples: Float32Array, rate: number, from: number) {
  const kept = samples.subarray(from);
  const size = kept.length * 2;
  const wav = new ArrayBuffer(44 + size);
  const view = new DataView(wav);
  const write = (offset: number, tag: string) => {
    for (let i = 0; i < tag.length; i += 1)
      view.setUint8(offset + i, tag.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + size, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, size, true);
  const fade = countOf(FADE_MS, rate);
  kept.forEach((value, i) => {
    const level = Math.max(-1, Math.min(1, value)) * Math.min(1, i / fade);
    view.setInt16(44 + i * 2, Math.round(level * 32_767), true);
  });
  return wav;
}

/** 브라우저로 푼다. 풀기가 넘긴 버퍼를 떼어 가므로 사본을 넘긴다. OfflineAudioContext 가 없으면 던진다. */
const decodeInPage: Decode = async (bytes) => {
  const context = new OfflineAudioContext(1, 1, RATE);
  const sound = await context.decodeAudioData(bytes.slice(0));
  return { samples: sound.getChannelData(0), rate: sound.sampleRate };
};

/** 소리를 푼다. 풀지 못했거나 DECODE_LIMIT_MS 안에 끝나지 않으면 null 이고, 던지지 않는다. */
export async function decodeSound(
  bytes: ArrayBuffer,
  decode: Decode = decodeInPage,
): Promise<Decoded | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      decode(bytes),
      new Promise<null>((done) => {
        timer = setTimeout(done, DECODE_LIMIT_MS, null);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 맨 앞의 조용한 구간을 줄인 소리. 줄일 것이 없거나 풀지 못한 소리(null)이면 받은 바이트 그대로다. */
export function trimLead(
  bytes: ArrayBuffer,
  decoded: Decoded | null,
): ArrayBuffer {
  if (!decoded) return bytes;
  const { samples, rate } = decoded;
  const start = speechStartOf(samples, rate);
  if (start === null || start < countOf(EARLY_MS, rate)) return bytes;
  return wavFrom(samples, rate, start - countOf(LEAD_MS, rate));
}
