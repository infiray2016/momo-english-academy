// 답의 결과(도움 없이 · 도움을 받고 · 틀림 · 모름)와, 차례마다 선생님에게 알리는 사실.

import type { Lexicon } from "@/core/seed/text";
import type { Verdict } from "./answer";
import { causesBefore } from "./causes";
import { type Demand, HELP_KO, type Help } from "./demand-schema";
import { type Desk1, type Point1, plainDeskOf, pointText } from "./desk";
import type { CountRules, FactStep1, Now } from "./spots";
import {
  type Category,
  categoryText,
  countNewWords,
  type Deferred,
  demandText,
  helpRunsOf,
  OUTCOME_KO,
  type Outcome,
  type Totals,
  type WordCount,
} from "./words";

/** 방금의 답이 무엇인가. verdict 는 앱의 표시(또는 기록을 읽는 사람을 위한 정답 칸 기준의 값)다. */
export function outcome1Of(
  past: readonly FactStep1[],
  now: Now,
  verdict: Verdict | null,
  lexicon: Lexicon,
  rules: CountRules = {},
): Outcome {
  const { act } = now.event;
  if (act.type === "stuck") return "dontKnow";
  if (act.type === "wrote" || act.type === "spoke") return "unmarked";
  if (act.type !== "answer") return "none";
  if (verdict === null) return "unmarked";
  if (verdict === "wrong") return "wrong";
  return causesBefore(past, now, lexicon, rules).length > 0
    ? "aided"
    : "unaided";
}

type Right = { step: FactStep1; outcome: "unaided" | "aided" };

/** 활동마다 처음 맞힌 것(앱이 표시한 활동만). */
function rightsOf(
  steps: readonly FactStep1[],
  lexicon: Lexicon,
  rules: CountRules,
): Right[] {
  const seen = new Set<string>();
  return steps.flatMap((step, i) => {
    const past = steps.slice(0, i);
    const outcome = outcome1Of(past, step, step.mark, lexicon, rules);
    if (outcome !== "unaided" && outcome !== "aided") return [];
    if (seen.has(step.desk.id)) return [];
    seen.add(step.desk.id);
    return [{ step, outcome }];
  });
}

export function totals1Of(
  steps: readonly FactStep1[],
  lexicon: Lexicon,
  rules: CountRules = {},
): Totals {
  const rights = rightsOf(steps, lexicon, rules);
  return {
    unaided: rights.filter((r) => r.outcome === "unaided").length,
    aided: rights.filter((r) => r.outcome === "aided").length,
    wrong: steps.filter((s) => s.mark === "wrong").length,
    dontKnow: steps.filter((s) => s.event.act.type === "stuck").length,
  };
}

// ── 올린 활동 ──

/** 지금까지 책상에 올린 활동(다시 올린 것은 한 번만). */
export function placed1Of(
  steps: readonly Pick<FactStep1, "desk" | "deskAfter">[],
): Desk1[] {
  const out = new Map<string, Desk1>();
  for (const desk of steps.flatMap((s) => [s.desk, s.deskAfter]))
    if (!out.has(desk.id)) out.set(desk.id, desk);
  return [...out.values()];
}

/** 학습자가 한 활동을 갈래마다 센다(맞고 틀림과 상관없이, 같은 활동은 하나). 올리기만 한 활동은 세지 않는다. */
function categories1Of(steps: readonly Now[]): Record<Category, number> {
  const out = { comprehension: 0, word: 0, grammar: 0, other: 0 };
  const done = steps.filter((s) => s.event.did);
  for (const category of new Map(
    done.map(({ desk }) => [desk.id, desk.category]),
  ).values())
    out[category]++;
  return out;
}

export const newWords1Of = (
  placed: readonly Desk1[],
  words: readonly string[],
  lexicon: Lexicon,
): WordCount[] => countNewWords(placed.map(plainDeskOf), words, lexicon);

/** 그려지지 않은 짚기. */
export type Dropped1 = Point1 & { deskKo: string; whyKo: string };

// ── 선생님에게 주는 사실 ──

export type Facts1 = {
  newWords: WordCount[];
  /** 학습자가 한 활동. */
  activities: Record<Category, number>;
  demands: (Demand | null)[];
  lastHelp: Help | null;
  helpRun: number;
  answer: Outcome;
  totals: Totals;
  deferred: Deferred | null;
  /** 지난 차례에 짚었지만 그려지지 않은 것. */
  dropped: Dropped1 | null;
};

export function facts1Of({
  steps,
  now,
  demands,
  deferred,
  dropped,
  words,
  lexicon,
  rules,
}: {
  steps: readonly FactStep1[];
  now: Pick<FactStep1, "desk" | "event" | "mark">;
  /** find 활동마다의 요구 수준. */
  demands: Readonly<Record<string, Demand | null>>;
  deferred: Deferred | null;
  dropped: Dropped1 | null;
  words: readonly string[];
  lexicon: Lexicon;
  rules?: CountRules;
}): Facts1 {
  const placed = placed1Of([...steps, { desk: now.desk, deskAfter: now.desk }]);
  const lastRun = helpRunsOf(steps.map((s) => s.help)).at(-1);
  const nowStep: FactStep1 = {
    ...now,
    turn: (steps.at(-1)?.turn ?? 0) + 1,
    say: [],
    help: null,
    point: null,
    deskAfter: now.desk,
  };
  return {
    newWords: newWords1Of(placed, words, lexicon),
    activities: categories1Of([...steps, now]),
    demands: placed
      .filter((d) => d.stage.kind === "find")
      .map((d) => demands[d.id] ?? null),
    lastHelp: lastRun?.help ?? null,
    helpRun: lastRun?.length ?? 0,
    answer: outcome1Of(steps, now, now.mark, lexicon, rules),
    totals: totals1Of([...steps, nowStep], lexicon, rules),
    deferred,
    dropped,
  };
}

/** turn.md 의 {{facts}} 자리. */
export function facts1TextOf(facts: Facts1): string {
  const { newWords, demands, lastHelp, helpRun, answer, totals } = facts;
  const { deferred, dropped } = facts;
  const helpText =
    lastHelp === null
      ? "아직 없음"
      : lastHelp === "none"
        ? HELP_KO.none
        : `${HELP_KO[lastHelp]}, ${helpRun}번 이어짐`;
  return [
    `- 새 낱말이 나온 횟수(글 · 활동): ${newWords.map((w) => `${w.word} ${w.story} · ${w.activity}`).join(", ")}`,
    `- 아이가 한 활동: ${categoryText(facts.activities)}. 올린 find 의 요구 수준: ${demandText(demands) || "아직 없음"}`,
    `- 지난 차례의 도움: ${helpText}`,
    `- 방금 아이의 답: ${OUTCOME_KO[answer]}. 지금까지: ${(Object.keys(totals) as (keyof Totals)[]).map((k) => `${OUTCOME_KO[k]} ${totals[k]}`).join(", ")}`,
    ...(dropped
      ? [
          `- 짚기: 지난 차례에 짚은 곳(${pointText(dropped)})은 ${dropped.deskKo} 종이에 그려지지 않았다. ${dropped.whyKo}`,
        ]
      : []),
    ...(deferred
      ? [
          `- 맺음: 지난 차례에 맺자는 신호가 왔지만 아이가 답하거나 쓰거나 말한 글 이해 확인이 ${deferred.done}개이고 맺는 데 필요한 수는 ${deferred.needed}개라 앱이 맺지 않았다`,
        ]
      : []),
  ].join("\n");
}
