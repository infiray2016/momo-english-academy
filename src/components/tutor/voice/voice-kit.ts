// 소리 시험이 함께 쓰는 가짜: 청하면 적어 두는 소리와, 손으로 끝내는 소리 출력. 시험에서만 부른다.
import type { TtsPlayOptions, TtsPlayResult } from "@/lib/tts/web-audio";
import type { Part, Sound } from "./voice-parts";
import {
  createVoicePlayer,
  type PlayLimits,
  type ReadReport,
} from "./voice-player";

/** 기다리던 약속이 모두 돌게 둔다. */
export const settle = () => new Promise<void>((done) => setTimeout(done, 0));

/** 시험이 쓰는 소리의 한도(seed/settings.json 과 같은 값). */
export const LIMITS: PlayLimits = {
  startTimeoutMs: 1000,
  endExtraMs: 5000,
  ahead: 4,
};

type Play = {
  text: string;
  isDone: boolean;
  start: () => void;
  end: (result?: TtsPlayResult) => Promise<void>;
};
export function voiceKit({
  isAwake = true,
  canWake = true,
  isHeld = false,
  isResting = false,
  limits = LIMITS,
}: {
  isAwake?: boolean;
  /** 누르면 깨어나는가. */
  canWake?: boolean;
  /** 청한 소리를 바로 주지 않고 give 로 줄 때까지 붙드는가. */
  isHeld?: boolean;
  /** 토막 사이의 틈을 바로 넘기지 않고 wakeUp 을 부를 때까지 붙드는가. */
  isResting?: boolean;
  /** 서버가 준 한도. null 이면 수업 화면이 아직 붙지 않았다. */
  limits?: PlayLimits | null;
} = {}) {
  const time = { now: 0 };
  const asked: string[] = [];
  const retaken = new Map<string, Omit<Sound, "bytes">>();
  const rests: number[] = [];
  let wakeUp: () => void = () => undefined;
  const failing = new Set<string>();
  const held = new Map<string, () => void>();
  const out = new Set<AbortController>();
  const plays: Play[] = [];
  const reports: ReadReport[] = [];
  const audio = { isAwake, isWaking: false };
  const encoder = new TextEncoder();
  const output = {
    wake: () => {
      audio.isWaking = true;
    },
    sleep: () => {
      audio.isAwake = false;
    },
    isAwake: () => audio.isAwake,
    waking: () => audio.isWaking,
    whenAwake: async () => {
      if (audio.isWaking) {
        audio.isWaking = false;
        audio.isAwake = canWake;
      }
      return audio.isAwake;
    },
    play: (bytes: ArrayBuffer, options: TtsPlayOptions) => {
      let settleIt: (result: TtsPlayResult) => void = () => undefined;
      const result = new Promise<TtsPlayResult>((done) => {
        settleIt = done;
      });
      const one: Play = {
        text: new TextDecoder().decode(bytes),
        isDone: false,
        start: options.onStart,
        end: async (why = "ended") => {
          one.isDone = true;
          settleIt(why);
          await settle();
        },
      };
      plays.push(one);
      return {
        result,
        stop: () => {
          if (!one.isDone) one.end("stopped");
        },
      };
    },
  };
  const player = createVoicePlayer({
    output,
    limits: () => limits,
    fetchSound: async ({ text }: Part, cut) => {
      asked.push(text);
      out.add(cut);
      if (isHeld)
        await new Promise<void>((done) => {
          held.set(text, done);
          cut.signal.addEventListener("abort", () => done());
        });
      out.delete(cut);
      if (failing.has(text) || cut.signal.aborted) return null;
      return {
        bytes: encoder.encode(text).buffer as ArrayBuffer,
        ...(retaken.get(text) ?? { retakes: 0, isPaused: false }),
      };
    },
    clock: () => time.now,
    rest: async (ms) => {
      rests.push(ms);
      if (isResting)
        await new Promise<void>((done) => {
          wakeUp = done;
        });
    },
  });
  return {
    player,
    audio,
    time,
    /** 서버에 청한 글(차례대로). */
    asked,
    /** 지금 나가 있는(끊기지도 끝나지도 않은) 요청의 수. */
    outCount: () => [...out].filter((cut) => !cut.signal.aborted).length,
    /** 청하면 주지 않을 글. */
    failing,
    /** 다시 받은 소리로 줄 글. */
    retaken,
    /** 토막 사이에 청한 틈(ms, 차례대로). */
    rests,
    wakeUp: async () => {
      wakeUp();
      await settle();
    },
    plays,
    reports,
    onEnd: (report: ReadReport) => reports.push(report),
    /** 지금 나고 있거나 나려는 소리. */
    live: () => plays.filter((p) => !p.isDone).map((p) => p.text),
    give: async (text: string) => {
      held.get(text)?.();
      await settle();
    },
  };
}
