// 합성 비용 셈(spec 설계 8 '비용의 셈' · AC-28l 의 비용 몫, plan 어긋남 ㄴ1). 계열마다 그달 글자 수에서 무료분을 뺀 글자 × 100만 자 값이고,
// 무료분 안이면 0 이다. 하루 비용은 그날 쓴 글자 가운데 무료분을 넘은 몫이다. 값 행이 없는 계열은 '단가 없음'이다. 돈은 마이크로달러
// 정수로 센다(부동소수로 돈을 더하지 않는다, core/ai/cost.ts 와 같은 단위). Claude 비용과 합친 알림은 1-나 몫이다. 순수 함수.
import type { TtsPrice } from "./settings";

/** 계열 하나의 비용: 값이 있으면 마이크로달러, 행이 없으면 단가 없음. */
export type TtsCost = { kind: "priced"; micros: number } | { kind: "no_price" };

/** 무료분을 넘어 값을 내는 글자 수(그 기간 앞에 그달 이미 쓴 글자를 셈한다). */
export function ttsBillableChars({
  charsBefore,
  chars,
  freeCharsPerMonth,
}: {
  charsBefore: number;
  chars: number;
  freeCharsPerMonth: number;
}): number {
  const over = (total: number) => Math.max(0, total - freeCharsPerMonth);
  return over(charsBefore + chars) - over(charsBefore);
}

/**
 * 한 계열의 그달 글자를 집마다 나눈 값 내는 글자. 무료분은 모든 집이 나눠 쓴다: 그날 모두가 쓴 글자 가운데 무료분을 넘은 몫을 그날 쓴 글자에 견주어 나누고,
 * 나누어떨어지지 않은 글자는 나머지가 큰 집부터 하나씩 준다. 그래서 집마다의 몫을 더하면 언제나 전체와 같고, 집이 하나면 전체가 그 집의 것이다.
 */
export function ttsSharedBillableChars<
  T extends { learningDay: string; chars: number },
>(
  lines: readonly T[],
  freeCharsPerMonth: number,
): (T & { billableChars: number })[] {
  const sum = (some: readonly T[]) => some.reduce((n, l) => n + l.chars, 0);
  const shareOf = new Map<T, number>();
  for (const day of new Set(lines.map((line) => line.learningDay))) {
    const own = lines.filter((line) => line.learningDay === day);
    const chars = sum(own);
    const billable = ttsBillableChars({
      charsBefore: sum(lines.filter((line) => line.learningDay < day)),
      chars,
      freeCharsPerMonth,
    });
    if (billable === 0) continue;
    for (const line of own)
      shareOf.set(line, Math.floor((billable * line.chars) / chars));
    const left =
      billable - own.reduce((n, line) => n + (shareOf.get(line) ?? 0), 0);
    const byRemainder = own.toSorted(
      (a, b) => ((billable * b.chars) % chars) - ((billable * a.chars) % chars),
    );
    for (const line of byRemainder.slice(0, left))
      shareOf.set(line, (shareOf.get(line) ?? 0) + 1);
  }
  return lines.map((line) => ({
    ...line,
    billableChars: shareOf.get(line) ?? 0,
  }));
}

/** 한 계열의 비용. 100만 자 값(달러)에 값을 내는 글자 수를 곱하면 마이크로달러다(100만으로 나누고 100만을 곱함). */
export function ttsCostOf({
  billableChars,
  price,
}: {
  billableChars: number;
  price: TtsPrice | null;
}): TtsCost {
  if (price === null) return { kind: "no_price" };
  return {
    kind: "priced",
    micros: Math.round(billableChars * price.usdPerMillionChars),
  };
}

/** 계열마다의 비용을 더한 값: 값이 있는 계열의 합(마이크로달러)과 단가 없는 계열 이름(부모 화면이 따로 표시한다). */
export function ttsCostTotal(
  parts: readonly { family: string; cost: TtsCost }[],
): { micros: number; noPriceFamilies: readonly string[] } {
  let micros = 0;
  const noPrice: string[] = [];
  for (const { family, cost } of parts) {
    if (cost.kind === "priced") micros += cost.micros;
    else if (!noPrice.includes(family)) noPrice.push(family);
  }
  return { micros, noPriceFamilies: noPrice };
}
