// 끝난 차례 하나를 표(tutor_turns)의 한 행으로.
import { z } from "zod";
import { baseDoneAtOf, type PracticeSet, partOf, setsOf } from "./after";
import type { LiveStep } from "./chain";
import { keepOf } from "./keep";
import { helpsOf, outcomeOf } from "./outcome";
import { packNow } from "./pack";
import type { TutorState, TutorTurn } from "./shape";
import type { LiveSource } from "./source";
import { givenOf } from "./steps";

type Place = Pick<TutorTurn, "segment" | "batchNo">;
const extraOf = ({ no, from }: Pick<PracticeSet, "no" | "from">): Place => ({
  segment: from === "new" ? "extra_new" : "extra_same",
  batchNo: no,
});
/** 마지막 걸음의 토막. 기본 수업을 맺기 전에는 책상의 활동으로, 맺은 뒤에는 도는 묶음으로 가른다. */
function placeOf(steps: readonly LiveStep[]): Place {
  const at = steps.length - 1;
  const { turn, input } = steps[at] as LiveStep;
  const part = partOf(steps, turn);
  const doneAt = baseDoneAtOf(steps);
  if (doneAt === null || turn <= doneAt)
    return {
      segment: part.kind === "check" ? "check" : "teach",
      batchNo: null,
    };
  const set = setsOf(steps).find(
    ({ startAt, endAt }) => startAt <= at && (endAt === null || at <= endAt),
  );
  if (set) return extraOf(set);
  // 묶음이 끝난 뒤에 그 묶음의 문항을 다시 한 것은 그 묶음의 것이고, 물은 것은 질문이다
  return part.kind === "practice" && input.kind !== "talk"
    ? extraOf(part)
    : { segment: "ask", batchNo: null };
}
const inputOf = ({
  input,
  event,
}: Pick<LiveStep, "input" | "event">): TutorTurn["input"] => ({
  ...givenOf({ input, event }),
  ...(input.heard ? { heard: input.heard } : {}),
  ...(input.readAll ? { readAll: input.readAll } : {}),
});
/** 입력을 낸 책상에서 읽는 것. 문장 찾기에서 아이가 고른 문장만 sentenceId 에 적는다. */
const askedOf = ({ desk, input }: Pick<LiveStep, "desk" | "input">) => ({
  inputKind: input.kind,
  deskKind: desk.stage.kind,
  materialId: desk.isMade ? null : desk.id,
  sentenceId:
    desk.stage.kind === "find" && input.kind === "answer" ? input.answer : null,
});
/** 선생님의 말과, 응답을 옮긴 결과. 만든 활동은 내용까지 적는다(준비된 것은 수업 파일에 있다). */
function outputOf(step: LiveStep): Record<string, unknown> | null {
  const { output, live, help, point, deskAfter, issues, dropped } = step;
  if (!output) return null;
  const { read, move, offers, kept, isCheck, done, askExamples } = output;
  const { id, stage, isMade } = deskAfter;
  return {
    say: live,
    offers,
    read,
    move,
    help,
    desk: { id, kind: stage.kind, ...(isMade ? { stage } : {}) },
    point,
    kept,
    isCheck,
    done,
    askExamples,
    issues,
    dropped,
    ...(step.unusedTaskKo === undefined
      ? {}
      : { unusedTaskKo: step.unusedTaskKo }),
  };
}
/** 마지막 걸음의 기록. 결과는 그때까지의 걸음으로 센다. 아이가 편 뜻은 끝 종이에서만 셈에 든다. */
export function lastTurnOf(
  steps: readonly LiveStep[],
  source: LiveSource,
): TutorTurn {
  const step = steps.at(-1);
  if (!step) throw new Error("끝난 차례가 없다");
  const { turn, desk, event, noReply } = step;
  const past = steps.slice(0, -1);
  const keep = keepOf(steps);
  const isCounted = event.did || event.act.type === "stuck";
  const outcome = isCounted ? outcomeOf(past, step, keep, source) : "none";
  const helps = isCounted ? helpsOf(past, step, keep, source) : null;
  return {
    turnNo: turn,
    ...placeOf(steps),
    ...askedOf(step),
    input: inputOf(step),
    output: outputOf(step),
    noReply,
    checkKind: desk.isMade ? null : (packNow().links[desk.id]?.kind ?? null),
    result: outcome === "none" || outcome === "unmarked" ? null : outcome,
    helped: helps && helps.length > 0,
  };
}

/** 판이 다른 상태에서 믿고 읽는 칸. 이 가운데 하나라도 꼴이 다르면 남은 입력을 적지 않는다. */
const LeftShape = z.looseObject({
  chain: z.looseObject({
    steps: z.array(z.looseObject({ closing: z.string().optional() })),
    held: z.looseObject({
      turn: z.number(),
      input: z.looseObject({
        kind: z.enum(["answer", "write", "seen", "talk", "stuck", "practice"]),
      }),
      event: z.looseObject({ act: z.looseObject({ type: z.string() }) }),
      desk: z.looseObject({
        id: z.string(),
        isMade: z.boolean(),
        stage: z.looseObject({ kind: z.string() }),
      }),
    }),
  }),
});
/** 이을 수 없는 수업에 남은 입력. 재료 없이 읽으므로 결과는 세지 않고, 토막은 마친 뒤인지만 가른다. */
export function leftoverOf(state: TutorState): TutorTurn | null {
  const read = LeftShape.safeParse(state);
  if (!read.success) return null;
  const { steps, held } = read.data.chain;
  const { turn, input, event, desk } = held as unknown as LiveStep;
  return {
    turnNo: turn,
    segment: steps.some((s) => s.closing === "offered") ? "ask" : "teach",
    ...askedOf({ desk, input }),
    batchNo: null,
    input: inputOf({ input, event }),
    output: null,
    noReply: "version",
    checkKind: null,
    result: null,
    helped: null,
  };
}
