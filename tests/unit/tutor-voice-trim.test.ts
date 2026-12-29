import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decodeSound,
  speechStartOf,
  trimLead,
  wavFrom,
} from "@/components/tutor/voice/voice-trim";

const RATE = 24_000;
const at = (ms: number) => Math.round((ms / 1000) * RATE);
/** [길이(ms), 크기] 를 이어 붙인 표본. 실제 소리의 바탕은 0.003(약 -53dBFS), 말은 0.2 쯤이다. */
const soundOf = (...spans: [ms: number, level: number][]) => {
  const samples: number[] = [];
  for (const [ms, level] of spans)
    for (let i = 0; i < at(ms); i += 1)
      samples.push(level * Math.sin((2 * Math.PI * 300 * i) / RATE));
  return Float32Array.from(samples);
};
const HISS = 0.003;
const VOICE = 0.2;
const late = soundOf([600, HISS], [500, VOICE]);
const given = new Uint8Array([1, 2, 3, 4]).buffer;

describe("말이 시작되는 자리 찾기", () => {
  it("작은 바탕 소리 뒤에서 큰 소리가 시작되는 창을 찾는다", () => {
    expect(speechStartOf(late, RATE)).toBe(at(600));
  });
  it("한 번 튄 소리는 시작으로 보지 않는다", () => {
    const popped = soundOf([200, HISS], [10, VOICE], [390, HISS], [500, VOICE]);
    expect(speechStartOf(popped, RATE)).toBe(at(600));
  });
  it("30ms 안에 다시 커지면 잠깐 작아져도 시작으로 본다", () => {
    const broken = soundOf([200, HISS], [10, VOICE], [20, HISS], [500, VOICE]);
    expect(speechStartOf(broken, RATE)).toBe(at(200));
  });
  it("넘는 창이 없으면 null 이다", () => {
    expect(speechStartOf(soundOf([800, HISS]), RATE)).toBeNull();
    expect(speechStartOf(new Float32Array(0), RATE)).toBeNull();
  });
});

describe("잘라서 WAV 로 만들기", () => {
  const wav = new DataView(wavFrom(late, RATE, at(520)));
  const tag = (offset: number) =>
    String.fromCharCode(...[0, 1, 2, 3].map((i) => wav.getUint8(offset + i)));
  const sampleAt = (i: number) => wav.getInt16(44 + i * 2, true);

  it("머리는 16비트 모노이고 길이가 남은 표본과 맞는다", () => {
    const size = (late.length - at(520)) * 2;
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual([
      "RIFF",
      "WAVE",
      "fmt ",
      "data",
    ]);
    expect(wav.byteLength).toBe(44 + size);
    expect(wav.getUint32(4, true)).toBe(36 + size);
    expect(wav.getUint32(16, true)).toBe(16);
    expect(wav.getUint16(20, true)).toBe(1);
    expect(wav.getUint16(22, true)).toBe(1);
    expect(wav.getUint32(24, true)).toBe(RATE);
    expect(wav.getUint32(28, true)).toBe(RATE * 2);
    expect(wav.getUint16(32, true)).toBe(2);
    expect(wav.getUint16(34, true)).toBe(16);
    expect(wav.getUint32(40, true)).toBe(size);
  });
  it("맨 앞 8ms 만 0 에서 올라오고, 그 뒤는 끝까지 받은 소리 그대로다", () => {
    const flat = new DataView(
      wavFrom(new Float32Array(at(100)).fill(0.5), RATE, 0),
    );
    const level = (ms: number) => flat.getInt16(44 + at(ms) * 2, true);
    expect(level(0)).toBe(0);
    expect(level(4)).toBeCloseTo(0.25 * 32_767, -1);
    expect(level(8)).toBeCloseTo(0.5 * 32_767, -1);
    for (let i = at(8); i < late.length - at(520); i += 1)
      expect(
        Math.abs(sampleAt(i) - (late[at(520) + i] as number) * 32_767),
      ).toBeLessThanOrEqual(1);
  });
  it("범위를 넘는 표본은 뒤집히지 않고 끝값에 머문다", () => {
    const loud = new DataView(
      wavFrom(
        Float32Array.from({ length: at(20) }, () => 1.4),
        RATE,
        0,
      ),
    );
    expect(loud.getInt16(44 + at(15) * 2, true)).toBe(32_767);
  });
});

describe("받은 소리의 앞을 줄이기", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("말이 시작되기 120ms 앞에서부터 남긴다", () => {
    const wav = trimLead(given, { samples: late, rate: RATE });
    expect(wav.byteLength).toBe(44 + at(120 + 500) * 2);
  });
  it("시작이 200ms 안쪽이면 받은 바이트 그대로다", () => {
    const early = soundOf([190, HISS], [500, VOICE]);
    expect(trimLead(given, { samples: early, rate: RATE })).toBe(given);
  });
  it("넘는 창이 없으면(무음) 받은 바이트 그대로다", () => {
    const silent = new Float32Array(at(900));
    expect(trimLead(given, { samples: silent, rate: RATE })).toBe(given);
  });
  it("풀지 못하면 받은 바이트 그대로다", async () => {
    const reject = () => Promise.reject(new Error("decode"));
    const raise = () => {
      throw new Error("decode");
    };
    expect(await decodeSound(given, reject)).toBeNull();
    expect(await decodeSound(given, raise)).toBeNull();
    expect(trimLead(given, null)).toBe(given);
  });
  it("이 환경에 OfflineAudioContext 가 없으면 풀지 못한 것이다", async () => {
    expect(typeof OfflineAudioContext).toBe("undefined");
    expect(await decodeSound(given)).toBeNull();
  });
  it("풀기가 끝나지 않으면 기다리다 만다", async () => {
    vi.useFakeTimers();
    const got = decodeSound(given, () => new Promise(() => undefined));
    await vi.advanceTimersByTimeAsync(500);
    expect(await got).toBeNull();
  });
});
