// 수업의 상태(tutor_lessons.state)와 엔진이 쓰는 꼴 사이를 오간다. 저장한 글을 읽어 다시 저장하면 같은 글이 된다.

import type { LiveChain } from "./chain";
import type { LiveView } from "./contract";
import type { Demand } from "./demand-schema";
import type { Item1, Table1 } from "./desk";
import type { Dropped1 } from "./facts";
import {
  Refused,
  type TutorNow,
  type TutorPhase,
  type TutorState,
} from "./shape";

type Message = { role: "user" | "assistant"; content: string };
export type LessonState = Pick<LiveView, "say" | "help" | "point" | "mark"> & {
  phase: TutorPhase;
  chain: LiveChain;
  /** 선생님과 주고받은 대화. 수업에 쓴 응답만 든다. */
  messages: Message[];
  /** 선생님이 만든 찾기마다, 그 물음이 시키는 일의 수준. */
  demands: Record<string, Demand | null>;
  /** 지난 응답에서 짚었지만 종이에 없어 버린 곳. */
  dropped: Dropped1 | null;
  table: Table1;
};
type SavedTable = Omit<Table1, "shelf"> & { shelf: [string, Item1][] };

/** 저장한 상태를 푼다. 받은 값을 고치지 않으므로, 돌려준 값을 바꾸어도 된다. */
export function readState(saved: TutorState): LessonState {
  const { table, ...rest } = structuredClone(saved) as Omit<
    LessonState,
    "table"
  > & { table: SavedTable };
  return { ...rest, table: { ...table, shelf: new Map(table.shelf) } };
}
export function savedOf({ table, ...rest }: LessonState): TutorState {
  return { ...rest, table: { ...table, shelf: [...table.shelf] } };
}

/** 지금 차례의 몇 번째 부름인가. 기다리는 차례가 없으면 0. */
export function roundOf({ phase, chain: { held } }: LessonState): number {
  if (!held) return 0;
  return held.rounds.length + (phase === "teacher" ? 1 : 0);
}
export const nowOf = (state: LessonState): TutorNow => ({
  state: savedOf(state),
  phase: state.phase,
  turnNo: state.chain.steps.length,
  roundNo: roundOf(state),
});

const WRONG_PHASE_KO: Readonly<Record<TutorPhase, string>> = {
  teacher: "선생님의 차례가 도는 중이라 받지 않았다",
  stalled:
    "응답을 받지 못한 차례가 있다. 다시 물어보기 · 이어서 하기 · 끝내기 가운데 고른다",
  child: "지금은 아이의 차례라 기다리는 응답이 없다",
  closed: "이미 끝난 수업이다",
};
export function assertPhase(
  { phase }: Pick<LessonState, "phase">,
  ...wanted: TutorPhase[]
): void {
  if (!wanted.includes(phase))
    throw new Refused("behind", WRONG_PHASE_KO[phase]);
}
