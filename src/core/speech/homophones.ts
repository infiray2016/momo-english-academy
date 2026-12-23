// 단계에 맞는 동음이의어 묶음(시드 lists/homophones.json). groups 는 모든 단계가 쓰고, later 의 묶음은 적힌 구간(fromBand)부터 쓴다.
// 1~3단계의 판정 · 회화 판단을 그대로 두고 위 단계에만 묶음을 더하려는 것이다(13절 C285).
// DB · 브라우저 없는 순수 함수다. 서버 · 검증기 · 대본 도구가 같이 쓴다.
import { BANDS, type Band, bandOf } from "@/core/level-band";

export type HomophoneList = {
  groups: readonly (readonly string[])[];
  later?: readonly { fromBand: Band; words: readonly string[] }[] | undefined;
};

/** 그 단계가 쓰는 동음이의어 묶음. */
export function homophoneGroupsFor(
  list: HomophoneList,
  level: number,
): string[][] {
  const at = BANDS.indexOf(bandOf(level));
  const later = (list.later ?? []).filter(
    (g) => BANDS.indexOf(g.fromBand) <= at,
  );
  return [...list.groups, ...later.map((g) => g.words)].map((g) => [...g]);
}

/** 단계와 상관없이 목록의 모든 묶음(목록끼리 겹치는지 보는 검증기). */
export function allHomophoneGroups(list: HomophoneList): string[][] {
  return [...list.groups, ...(list.later ?? []).map((g) => g.words)].map(
    (g) => [...g],
  );
}
