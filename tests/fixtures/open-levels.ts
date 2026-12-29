// 네 영역이 1단계부터 그 단계까지 모두 열린 집(시험용). 수업이 빠진 단계가 없는 때의 규칙을 보는 시험과, 수업이 없는 단계에도 집을 바로 넣는
// 시험 바탕(children-fixture · e2e household)이 쓴다. 빠진 단계가 있는 때는 tests/unit/open-levels · tests/integration/open-levels 가 본다.
import type { OpenLevels } from "../../src/core/seed/open-levels";

export function allOpenTo(through: number): OpenLevels {
  const levels = Array.from({ length: through }, (_, i) => i + 1);
  return { reading: levels, writing: levels, speaking: levels, talk: levels };
}
