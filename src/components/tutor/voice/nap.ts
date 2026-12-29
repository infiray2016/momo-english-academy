// 이 수업의 소리 출력을 재우는 자리. 수업을 떠난 뒤에도 켜져 있으면 회화의 소리와 마이크 옆에 남는다.
// 앱의 소리 출력(src/lib/tts/web-audio.ts)은 회화도 쓰므로 고치지 않고, 그것에 넘기는 AudioContext 를 감싸서 재운다.
import type { AudioContextLike } from "@/lib/tts/web-audio";

export type Nappable = AudioContextLike & { suspend(): Promise<void> };

/**
 * 재운 때부터 깨우기가 끝날 때까지 감싼 것은 '자는 중'(suspended)이라고 답한다. 진짜의 상태는 재운 뒤 조금 늦게 바뀌므로,
 * 그것을 그대로 주면 바로 다시 들어온 누름이 아직 깨어 있는 줄 알고 깨우지 않는다.
 */
export function napOf(make: () => Nappable) {
  let context: Nappable | undefined;
  let isNapping = false;
  let naps = 0;
  /** 마지막 재우기의 답. */
  let asleep: Promise<void> = Promise.resolve();
  return {
    createContext: (): AudioContextLike => {
      const ctx = make();
      context = ctx;
      isNapping = false;
      return {
        get state() {
          return isNapping && ctx.state === "running" ? "suspended" : ctx.state;
        },
        get currentTime() {
          return ctx.currentTime;
        },
        destination: ctx.destination,
        // 누름을 처리하는 안에서 불리므로, 첫 await 보다 앞에서 진짜를 깨운다
        resume: async () => {
          const at = naps;
          const awake = ctx.resume();
          // 재우기가 깨우기보다 늦게 끝나는 브라우저에서도 깨어 있게 한다. 답이 오지 않는 기기가 있어 기다리지는 않는다
          asleep.then(() => {
            if (at === naps && ctx.state === "suspended")
              ctx.resume().catch(() => undefined);
          });
          await awake;
          if (at === naps) isNapping = false;
        },
        decodeAudioData: (data) => ctx.decodeAudioData(data),
        createBufferSource: () => ctx.createBufferSource(),
      };
    },
    /** 재운다. 아직 만들지 않았거나 닫혔으면 아무 일도 하지 않는다. */
    sleep: () => {
      if (!context || context.state === "closed") return;
      naps += 1;
      isNapping = true;
      asleep = context.suspend().catch(() => undefined);
    },
  };
}
