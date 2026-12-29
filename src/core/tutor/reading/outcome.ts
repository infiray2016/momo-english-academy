// 활동 하나의 결과와 그 앞에 있었던 도움. 답이 말에 보였거나 뜻까지 들은 것은 '도움 없이 맞힘'이 아니다.
import { sameText } from "./answer";
import { answerSentencesOf, causesBefore } from "./causes";
import { type DidStep, type Keep, rulesNow } from "./chain";
import type { LiveHelp, LiveRecapItem } from "./contract";
import type { Desk1 } from "./desk";
import { type Facts1, outcome1Of } from "./facts";
import { newlyReadIn } from "./heard";
import { countRulesOf, isAnswerSeen, isShownBefore } from "./keep";
import { packNow, perPack } from "./pack";
import type { LiveSource } from "./source";
import {
  answerLineOf,
  type CountRules,
  type FactStep1,
  isAnswerGiven,
} from "./spots";

// ── 답이 보인 활동을 뺀 셈 ──

/** 이 입력의 결과. 답이 말에 보인 채로 맞힌 것은 '도움 없이 맞힘'이 아니다. */
export function outcomeOf(
  past: readonly DidStep[],
  step: FactStep1,
  keep: Keep,
  { lexicon }: Pick<LiveSource, "lexicon">,
) {
  const outcome = outcome1Of(past, step, step.mark, lexicon, rulesNow());
  if (outcome !== "unaided") return outcome;
  const isHelped =
    isShownBefore(keep, step) ||
    readHelpsOf(past, step, { lexicon }).length > 0;
  return isHelped ? "aided" : "unaided";
}

/** 그 활동의 답이 든 문장의 영어. 모두 적고, 앱이 짚을 수 없거나 글 전체를 묻는 활동이면 빈 목록이다. */
export function answerEnsOf(desk: Desk1, made: CountRules): string[] {
  const own = desk.isMade ? undefined : newItemLines().get(desk.id);
  return own?.length
    ? own
    : answerSentencesOf(desk, desk.isMade ? made : rulesNow());
}

/**
 * 앱이 뜻까지 들려준 것 가운데 이 활동의 답에 닿은 것(13절 C351). 듣기를 실어 온 차례에 선생님이 그 문장을 읽어 주고 뜻을 말한 것과 같이 센다.
 * 답이 든 문장을 아는 활동은 그 문장을 들었을 때만 센다. 글 전체를 묻는 활동은 선생님의 말을 세는 셈에 들은 문장을 그대로 넣어 본다.
 * 끝 종이와 결과에만 쓴다. 선생님에게는 '글 전체 듣기' 줄로 알리고, 선생님이 한 말처럼 적지 않는다.
 */
function readHelpsOf(
  past: readonly DidStep[],
  step: Pick<FactStep1, "desk" | "event">,
  { lexicon }: Pick<LiveSource, "lexicon">,
): LiveHelp[] {
  const read = newlyReadIn(past);
  if (read.every((lines) => lines.length === 0)) return [];
  const made = countRulesOf(past);
  const answers = answerEnsOf(step.desk, made);
  const asTold = () =>
    causesBefore(
      past.map((s, i) => ({
        ...s,
        say: read[i] ?? [],
        help: null,
        point: null,
      })),
      step,
      lexicon,
      step.desk.isMade ? made : rulesNow(),
    ).flatMap(({ kind, turn }) => (kind === "told" ? [turn] : []));
  const told = new Set(
    answers.length === 0
      ? asTold()
      : past.flatMap(({ turn }, i) =>
          read[i]?.some(({ en }) => answers.some((a) => sameText(a, en)))
            ? [turn]
            : [],
        ),
  );
  return past
    .filter(({ turn }) => told.has(turn))
    .map(({ turn, desk }) => ({
      turn,
      deskId: desk.id,
      kind: "told",
      answerShown: true,
    }));
}

/** 이 활동의 답이 든 문장에 앞 차례에서 남은 도움. 어느 문장인지 앱이 알 수 없는 활동이면 null. */
export function helpBefore(
  past: readonly DidStep[],
  step: Pick<FactStep1, "desk" | "event">,
  { lexicon }: Pick<LiveSource, "lexicon">,
) {
  const { desk } = step;
  const counted = desk.isMade ? countRulesOf(past) : rulesNow();
  const rules = { ...counted, placed: desk.story };
  const isKnown =
    answerLineOf(desk, rules) !== null ||
    (!desk.isMade && packNow().answerIn[desk.id] !== undefined);
  if (!isKnown) return null;
  return causesBefore(past, step, lexicon, rules);
}

export const isRight = (outcome: LiveRecapItem["outcome"] | Facts1["answer"]) =>
  outcome === "unaided" || outcome === "aided";

/**
 * 끝 종이의 helps: 이 답보다 앞서 있었던 도움마다 어느 책상에서 · 어느 차례에 · 답이 드러났는지. 같은 차례의 같은 도움이 여러 문장에 남았으면 하나로 적는다.
 * 앱이 맞힘으로 센 것은 그 결과와 같은 뜻이고(aided 이면 하나 이상), 그 밖은 앞에 남은 도움이다. 답이 든 문장을 앱이 알 수 없으면 null.
 */
export function helpsOf(
  past: readonly DidStep[],
  step: FactStep1,
  keep: Keep,
  source: LiveSource,
): LiveHelp[] | null {
  const { desk } = step;
  const causes = isRight(outcomeOf(past, step, keep, source))
    ? causesBefore(past, step, source.lexicon, rulesNow())
    : helpBefore(past, step, source);
  if (causes === null) return null;
  const helps = causes.flatMap(({ turn, kind }): LiveHelp[] => {
    const at = past.find((s) => s.turn === turn);
    if (!at) return [];
    const isOnPaper = kind === "shown" || kind === "pointed";
    return [
      {
        turn,
        deskId: (isOnPaper ? at.deskAfter : at.desk).id,
        kind,
        answerShown: isAnswerGiven({ kind }, at, desk, rulesNow()),
      },
    ];
  });
  // 문장의 셈에는 걸리지 않았지만 답이 말에 보인 차례. 말풍선에 남은 앞 차례의 말일 수도 있다
  if (isAnswerSeen(keep, step)) {
    const turn = Math.min(
      keep.shownAt.get(desk.id) ?? step.turn,
      keep.meaningShownAt.get(desk.id) ?? step.turn,
    );
    const at = past.find((s) => s.turn === turn);
    const own = helps.find((h) => h.turn === turn && h.kind === "told");
    if (own) own.answerShown = true;
    else if (at)
      helps.push({
        turn,
        deskId: at.desk.id,
        kind: "told",
        answerShown: true,
      });
  }
  // 같은 차례에 선생님도 말했으면 하나로 적는다
  helps.push(...readHelpsOf(past, step, source));
  const seen = new Map(helps.map((h) => [`${h.turn}:${h.kind}`, h]));
  return [...seen.values()].sort((a, b) => a.turn - b.turn);
}

/** 아직 선생님의 응답이 없는 지금 차례를 셈에 넣을 꼴로. */
export const nowStepOf = (
  now: Pick<DidStep, "turn" | "input" | "desk" | "event" | "mark">,
): DidStep => ({
  ...now,
  noReply: null,
  say: [],
  help: null,
  point: null,
  deskAfter: now.desk,
});

/** 새 글의 문항마다 답이 든 문장의 영어. 답 문장이 여럿이어도 모두 적는다. */
const newItemLines = perPack(
  ({ json }): ReadonlyMap<string, string[]> =>
    new Map(
      json.newStories.flatMap(({ items, story }) =>
        items.map(({ id, answerLines }) => [
          id,
          story.sentences
            .filter((s) => answerLines.includes(s.id))
            .map((s) => s.en),
        ]),
      ),
    ),
);
