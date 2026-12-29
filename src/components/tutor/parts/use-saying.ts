import { useEffect, useState } from "react";
import type { Voice } from "./player";

/** 말 한 덩이를 하는 시간. 글이 길수록 길다. */
const sayMs = (text: string) =>
  Math.min(3800, Math.max(1300, 700 + text.length * 55));

export type Saying = {
  /** 지금까지 나온 덩이의 수. */
  count: number;
  isDone: boolean;
  /** 기다리지 않고 다 본다. */
  skip: () => void;
};

/** 선생님의 말이 한 덩이씩 차례로 나온다. 학습자는 다 나오기 전에도 답할 수 있다. */
export function useSaying(voice: Voice, isPaused: boolean): Saying {
  const total = voice.say.length;
  const [seen, setSeen] = useState({ no: -1, count: 1, isDone: false });
  const isWhole = voice.isOld || total === 0;
  const now = isWhole
    ? { no: voice.no, count: total, isDone: true }
    : seen.no === voice.no
      ? seen
      : { no: voice.no, count: 1, isDone: false };
  const line = voice.say[now.count - 1];
  const length = (line?.en ?? "").length + (line?.ko ?? "").length;
  const { count, isDone } = now;
  const { no } = voice;
  useEffect(() => {
    if (isDone || isPaused) return;
    const timer = window.setTimeout(
      () =>
        setSeen(
          count < total
            ? { no, count: count + 1, isDone: false }
            : { no, count, isDone: true },
        ),
      sayMs("x".repeat(length)),
    );
    return () => window.clearTimeout(timer);
  }, [no, count, total, isDone, isPaused, length]);
  return {
    count,
    isDone,
    skip: () => setSeen({ no, count: total, isDone: true }),
  };
}
