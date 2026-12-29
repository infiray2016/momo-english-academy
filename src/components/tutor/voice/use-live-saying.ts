import { useEffect, useRef, useState } from "react";
import type { Saying } from "../parts/use-saying";

/** 말 덩이가 한꺼번에 와도 하나씩 보이게 두는 사이(ms). 첫 덩이는 기다리지 않는다. */
const STEP_MS = 700;
/** 마지막 덩이가 나온 뒤 입을 움직이는 시간(ms). */
const LAST_MS = 1300;

/**
 * 선생님의 말이 오는 대로 한 덩이씩 나온다. 시안의 use-saying 과 같은 값을 돌려주지만,
 * 말의 수가 나중에 늘어나는 것(흘려 받기)을 받고, 이미 온 말을 읽는 시간만큼 붙들어 두지 않는다.
 */
export function useLiveSaying(
  no: number,
  total: number,
  isComing: boolean,
  /** 이미 다 한 말로 돌아온 것인가. 처음부터 다시 하지 않고 한꺼번에 보인다. */
  isOld: boolean,
): Saying {
  const [seen, setSeen] = useState({ no, count: 1, isDone: false });
  const now = seen.no === no ? seen : { no, count: 1, isDone: false };
  const count = isOld ? total : Math.min(now.count, total);
  const isDone =
    isOld || total === 0 || (now.isDone && !isComing && count === total);
  const last = useRef({ no: -1, count: 0, at: 0 });
  useEffect(() => {
    if (last.current.no !== no || last.current.count !== count)
      last.current = { no, count, at: performance.now() };
    if (isDone || (count === total && isComing)) return;
    const isLast = count === total;
    const past = performance.now() - last.current.at;
    const timer = window.setTimeout(
      () => setSeen({ no, count: isLast ? count : count + 1, isDone: isLast }),
      Math.max(0, (isLast ? LAST_MS : STEP_MS) - past),
    );
    return () => window.clearTimeout(timer);
  }, [no, count, total, isDone, isComing]);
  return {
    count,
    isDone,
    skip: () => setSeen({ no, count: Number.POSITIVE_INFINITY, isDone: true }),
  };
}
