// 차례마다 선생님에게 보내는 사실 가운데 하던 활동 · 만든 활동의 도움 · 다시 볼 것 · 응답 없이 닫힌 차례의 글.
import { sameText } from "./answer";
import type { DidStep, KeepStep, LiveStep, Tried } from "./chain";
import type { LiveNoReply } from "./contract";
import { HELP_KO, type Help } from "./demand-schema";
import { type Desk1, isViewOnly, isWriteSkip, isWriting } from "./desk";
import { type Facts1, facts1TextOf } from "./facts";
import { isReading } from "./heard";
import {
  isLeftWrong,
  isStuckOn,
  isUnsolved,
  passNameOf,
  pressedNameOf,
} from "./input";
import {
  countRulesOf,
  isOpen,
  isShownBefore,
  isUndone,
  keepOf,
  stillKept,
  triedIn,
} from "./keep";
import { helpBefore, isRight, outcomeOf } from "./outcome";
import { NO_PEEKS } from "./peeks";
import { oneLine, recapOf, totalsOf } from "./recap";
import type { LiveSource } from "./source";
import { answerLineOf, type CauseKind, type FactStep1 } from "./spots";
import { askOf } from "./steps";

/** 선생님에게 보내는 셈(facts1Of)에도 끝 종이와 같은 규칙을 쓴다. */
export function fairFactsOf(
  facts: Facts1,
  steps: readonly DidStep[],
  now: DidStep,
  source: LiveSource,
): Facts1 {
  const keep = keepOf(steps);
  return {
    ...facts,
    answer: outcomeOf(steps, now, keep, source),
    totals: totalsOf([...steps, now], keep, source),
  };
}

// ── 하던 활동을 선생님에게 알리는 글 ──

/** 도움의 이름. 막힌 문제를 바꾸지 않으므로 답을 알려 준 뒤에도 다른 문항으로 가지 않는다(13절 C350). */
const helpNameKo = (help: Help): string =>
  help === "show_answer_next" ? "답을 알려 주기" : HELP_KO[help];

/** 사실의 글(facts1TextOf). 도움의 이름만 이 수업의 것으로 바꾼다. */
export const factsTextOf = (facts: Facts1): string =>
  facts1TextOf(facts).replace(
    HELP_KO.show_answer_next,
    helpNameKo("show_answer_next"),
  );

const nameOf = (desk: Desk1) => {
  if (isReading(desk))
    return `${desk.id}(${desk.stage.kind}, 읽던 글 "${oneLine(desk.story?.title ?? "")}")`;
  const ask = oneLine(askOf(desk));
  return `${desk.id}(${desk.stage.kind}${ask === "" ? "" : `, 물음 "${ask}"`})`;
};

/** 쪽지는 물음이 없고 글이 길어 종류까지만 적는다. */
const swappedKo = (desk: Desk1) =>
  `- ${isWriting(desk) ? "적기" : "누르기"} 전에 바뀐 종이: ${desk.id}(${desk.stage.kind}).`;

/** 지금 책상이 답을 내야 하고 아직 하지 않은 활동인 차례에 적는 줄의 앞부분. */
export const OPEN_DESK_KO =
  "- 지금 책상의 활동: 아이가 답을 내야 하고 아직 하지 않았다.";

/** 지금 책상이 아직 적지 않은 쓰기 종이인 차례에 적는 줄. */
const openWriteKo = (isSkipped: boolean) =>
  `- 지금 책상의 쓰기 종이: 아이가 ${isSkipped ? "적지 않고 넘겼다" : "아직 적지 않았다. 적지 않고 넘겨도 되는 종이다"}. 다른 활동을 올리면 앱은 이 종이를 지키지 않고, 스스로 다시 놓지 않는다.`;

/** 지금 책상이 아직 넘기지 않은 오늘 글인 차례에 적는 줄의 앞부분. */
export const READING_DESK_KO = "- 지금 책상의 글: 오늘 글이고,";

/** 첫 '계속해요'는 앱이 받아 글을 들려준다. */
const UNPASSED_KO = "'계속해요'가 아직 너에게 오지 않았다.";

const TRIED_KO: Readonly<Record<Tried, string>> = {
  stuck: "아이가 모르겠다고 했다.",
  answered: "아이가 앞에서 한 번 답했고, 다시 놓인 뒤에는 아직 하지 않았다.",
};

/** 막힌 문제에서 아이가 질문한 차례에, 무엇을 올리면 이 문제가 어떻게 되는지. */
const MISSED_DESK_KO =
  "글이 이 종이에 함께 있어, 그 글을 올리면 앱은 이 문제를 책상에 그대로 둔다. 다른 것을 올리면 앱이 이 문제를 하던 활동으로 지켰다가, 올린 것을 아이가 마친 뒤에 다시 놓는다. 아이가 넘어가자고 하면 다음 것을 올리며 `kept` 에 let_go 를 적는다.";

/** 앱이 문제를 책상에 그대로 두는 차례의 줄. 몇 번째인지는 이 활동의 틀림과 '모르겠어요'를 함께 센다. */
function stuckKo(
  steps: readonly Pick<KeepStep, "desk" | "input" | "mark">[],
  now: Pick<KeepStep, "desk" | "input" | "mark">,
): string {
  const no = [...steps, now].filter(
    ({ desk, input, mark }) =>
      desk.id === now.desk.id && (mark === "wrong" || input.kind === "stuck"),
  ).length;
  const why =
    now.input.kind === "stuck"
      ? "아이가 모르겠다고 했다"
      : "방금 낸 답이 틀렸다";
  return `- 지금 책상의 문제: ${why}. 이 문제에서 막힌 것은 이번이 ${no}번째다. 네가 무엇을 올려도 앱은 이 문제를 책상에 그대로 두고, 아이는 그 자리에서 다시 고른다.`;
}

/** 사실에 더하는 줄. 물음까지만 적고 답은 적지 않는다. 알릴 것이 없으면 빈 글이다. */
export function keepTextOf(
  steps: readonly KeepStep[],
  now: Pick<KeepStep, "desk" | "event" | "input" | "mark">,
): string {
  const isStuck = isStuckOn(steps, now);
  const isMissed = !isStuck && isUnsolved(now.desk, [...steps, now]);
  const keep = keepOf(steps);
  const { waiting: kept, shownAt, tried, done, events } = keep;
  // 더 풀기를 고른 차례에는 지금 책상의 활동을 이어서 하는 것이 아니다. 그 활동은 묶음이 끝난 뒤에 돌아온다
  const isChoosing = now.input.kind === "practice";
  const waiting = isChoosing ? [] : stillKept(kept, now);
  const last = triedIn(now) ?? tried.get(now.desk.id)?.last;
  const isSkipped = isWriteSkip(now);
  const isBareWrite = isWriting(now.desk) && (isSkipped || last === undefined);
  const unsure = [...tried.values()].filter(
    ({ desk, last }) =>
      last === "stuck" &&
      desk.id !== now.desk.id &&
      !isViewOnly(desk.stage) &&
      !kept.some((k) => k.desk.id === desk.id),
  );
  // 그 뒤에 다시 확인했는지는 앱이 가르지 않으므로 수업이 끝날 때까지 남긴다
  const shownDone = [
    ...Map.groupBy(
      steps.filter((s) => s.event.did && isShownBefore(keep, s)),
      (s) => s.desk.id,
    ),
  ].map(([id, own]) => `${id}(차례 ${own.map((s) => s.turn).join(", ")})`);
  // 응답 없이 닫힌 차례의 사실은 선생님이 받지 못했으므로, 마지막으로 응답한 차례를 본다
  const toldAt = steps.findLast((s) => !s.noReply)?.turn;
  const swapped = events.filter(
    (e) => e.type === "swapped" && e.turn === toldAt,
  );
  const which = waiting.length > 1 ? "맨 앞의 활동을" : "이 활동을";
  const isOwed =
    waiting[0] !== undefined && isUnsolved(waiting[0].desk, [...steps, now]);
  const backKo = isOwed
    ? `이번 차례 뒤에 앱이 ${which} 다시 놓는다. 아이가 막혔던 문제라, 네가 다른 것을 올려도 앱은 이 문제를 먼저 놓는다. 다른 것을 먼저 하게 하려면 그것을 올리며 \`kept\` 에 later 를, 넘어가려면 let_go 를 적는다.`
    : `네가 다른 것을 정하지 않으면 이번 차례 뒤에 앱이 ${which} 다시 놓는다.`;
  const next = isStuck
    ? `아이가 지금 책상의 문제를 맞히면 앱이 ${which} 다시 놓는다.`
    : !isMissed && (now.desk.done || now.event.did || isSkipped)
      ? `${isViewOnly(now.desk.stage) || isSkipped ? `아이가 지금 책상에서 '${pressedNameOf(now.desk, now.input)}' 단추를 눌렀다.` : "아이가 지금 책상의 활동을 마쳤다."} ${backKo}`
      : `아이가 지금 책상의 활동을 마치면 앱이 ${which} 다시 놓는다. 그 전에 돌아가려면 같은 id 로 올린다.`;
  return [
    ...(waiting.length > 0
      ? [
          `- 하던 활동(아이가 마치기 전에 덮여 앱이 지키는 것): ${waiting.map((k) => nameOf(k.desk)).join(", ")}. ${next}`,
        ]
      : []),
    ...swapped.map(({ desk }) =>
      isWriting(desk)
        ? `${swappedKo(desk)} 아이가 적지 않았다. 꼭 해야 하는 활동이 아니라서 앱은 다시 놓지 않는다.`
        : `${swappedKo(desk)} 아이가 '${passNameOf(desk)}'를 누르지 않았다. 앱은 다시 놓지 않는다. 아직 필요한 설명이면 네가 다시 올린다.`,
    ),
    ...(!isChoosing &&
    isReading(now.desk) &&
    !now.event.did &&
    isUndone(now.desk, done)
      ? [
          `${READING_DESK_KO} ${UNPASSED_KO} 다른 활동을 올리면 앱이 이 글을 읽던 글로 지키고, 올린 활동을 아이가 마친 뒤에 다시 놓는다.`,
        ]
      : []),
    ...(!isChoosing && isOpen(now) && isBareWrite
      ? [openWriteKo(isSkipped)]
      : []),
    ...(isStuck ? [stuckKo(steps, now)] : []),
    ...(!isChoosing && isMissed
      ? [
          `- 지금 책상의 활동: ${isLeftWrong(now.desk, steps) ? "아이가 앞에서 낸 답이 틀렸고 아직 다시 고르지 않았다." : TRIED_KO.stuck} ${MISSED_DESK_KO}`,
        ]
      : []),
    ...(!isChoosing && isOpen(now) && !isBareWrite && !isStuck && !isMissed
      ? [
          last === undefined
            ? `${OPEN_DESK_KO} 다른 활동을 올리면 앱이 이 활동을 하던 활동으로 지키고, 올린 활동을 아이가 마친 뒤에 다시 놓는다.`
            : `- 지금 책상의 활동: ${TRIED_KO[last]} 다른 활동을 올리면 앱은 이 활동을 지키지 않고, 스스로 다시 놓지 않는다.`,
        ]
      : []),
    ...(unsure.length > 0
      ? [
          `- 모른다고 한 활동: ${unsure.map(({ desk }) => nameOf(desk)).join(", ")}. 아이가 '모르겠어요'를 누른 뒤 다른 활동으로 바뀌었다. 하지 않고 덮인 활동이 아니라서 앱이 다시 놓지 않는다.`,
        ]
      : []),
    ...(!isChoosing &&
    (!now.desk.done || isUnsolved(now.desk, steps)) &&
    shownAt.has(now.desk.id)
      ? [
          "- 답이 보인 활동: 지금 책상의 활동은 답이 네 말에 이미 보였다. 아이가 맞혀도 앱은 혼자 한 것으로 세지 않는다.",
        ]
      : []),
    ...(shownDone.length > 0
      ? [
          `- 답이 보인 채로 한 활동: ${shownDone.join(", ")}. 아이가 이 답을 혼자 아는지는 아직 확인되지 않았다.`,
        ]
      : []),
  ]
    .map((line) => `\n${line}`)
    .join("");
}

// ── 선생님이 만든 활동의 도움을 알리는 글 ──

/** 앞 차례에 그 문장에 있었던 일 하나. 만든 활동의 답은 앱이 맞고 틀림을 정하지 않으므로 틀렸다고 적지 않는다. */
function helpKo(kind: CauseKind, step: FactStep1, line: string): string {
  switch (kind) {
    case "wrong":
      return step.mark === null
        ? "아이가 네가 적은 정답과 다른 답을 냈다"
        : "아이가 틀린 답을 냈다";
    case "stuck":
      return "아이가 모르겠다고 했다";
    case "asked":
      return "아이가 이 문장에 닿는 것을 물었다";
    case "helped":
      return `네가 도움(${helpNameKo(step.help ?? "none")})을 주었다`;
    case "told":
      return step.say.some(({ en }) => en && sameText(en, line))
        ? "네가 이 문장을 뜻과 함께 들려주었다"
        : "네가 이 문장에 닿는 말을 했다";
    case "shown":
      return "이 문장에 닿는 글이 책상에 놓였다";
    case "pointed":
      return "네가 이 문장을 짚었다";
  }
}

/**
 * 지금 책상이 선생님이 만든 활동이고 답이 든 문장을 앱이 알 수 있으면, 그 문장에 앞에서 무엇이 언제 있었는지 적는다. 어느 문장인지와 답은 적지 않는다.
 * 이미 한 활동이면 답한 뒤의 말이 섞이므로 적지 않는다.
 */
export function madeHelpTextOf(
  past: readonly DidStep[],
  now: Pick<DidStep, "desk" | "event">,
  source: LiveSource,
): string {
  const { desk } = now;
  const line = answerLineOf(desk, countRulesOf(past));
  const before = helpBefore(past, now, source);
  if (!desk.isMade || desk.done || line === null || before === null) return "";
  const kinds = Map.groupBy(before, (c) => c.turn);
  const shownAt = keepOf(past).shownAt.get(desk.id);
  const turns = past.flatMap((step) => {
    const all = (kinds.get(step.turn) ?? []).map(({ kind }) =>
      helpKo(kind, step, line),
    );
    // 답이 말에 보였지만 문장의 셈에는 걸리지 않은 차례(답이 I 같은 한 글자 낱말일 때)도 끝 종이와 같이 센다
    if (all.length === 0 && step.turn === shownAt)
      all.push("이 활동의 답이 네 말에 보였다");
    return all.length === 0
      ? []
      : [` 차례 ${step.turn}: ${[...new Set(all)].join(", ")}.`];
  });
  const told =
    turns.length > 0
      ? `도움이 있었다.${turns.join("")}`
      : "앱이 센 도움은 없다. 앱이 세지 못한 도움이 있을 수 있어, 아이에게 혼자 했다고 말할 근거는 아니다.";
  return `\n- 만든 활동의 도움: 지금 책상의 활동은 네가 만들었다. 이 활동의 답이 든 문장에는 앞에서 ${told}`;
}

/**
 * 지금 수업을 끝내면 끝 종이의 '다음에 다시 볼 것'에 오를 것. 선생님이 맺는 말이 끝 종이와 어긋나지 않게 미리 알린다.
 * 끝내 맞히지 못한 것(활동마다 마지막 결과로 본다) · 하다가 만 것 · 응답을 받지 못한 것만 오르고, 맞힌 물음은 도움을 받았어도 오르지 않는다.
 * 고르는 규칙은 화면의 recapPartsOf와 같아야 한다. 그쪽을 바꾸면 여기도 바꾼다. 오를 것이 없으면 빈 글이다.
 */
export function againTextOf(
  steps: readonly DidStep[],
  now: DidStep,
  start: Desk1,
  source: LiveSource,
): string {
  const all = [...steps, now];
  const recap = recapOf(all, start, "person", source, NO_PEEKS);
  const { items, left } = recap;
  // 누르기 전에 바뀐 쪽지와 견주기는 아이의 끝 화면에 보이지 않는다
  const unfinished = recap.unfinished.filter((u) => !u.isSwapped);
  // 활동마다 마지막 결과. 맞힌 뒤에 다시 놓여 틀린 활동은 맞힌 물음이 아니다
  const ends = new Map(
    items.flatMap((i) => (i.outcome ? [[i.deskId, i.outcome] as const] : [])),
  );
  const asks = items.filter(
    (i) => i.noReply !== null && !isRight(ends.get(i.deskId) ?? null),
  );
  const again = new Map([
    ...[...asks.map((i) => i.askKo), ...left].map((ask) => [ask, ""] as const),
    ...unfinished.map(({ askKo }) => [askKo, "(하다가 만 활동)"] as const),
  ]);
  const talks = all.flatMap(({ input, noReply }) =>
    input.kind === "talk" && noReply !== null ? [input.text] : [],
  );
  const lines = [
    ...[...again].map(([ask, more]) => `"${oneLine(ask)}"${more}`),
    ...[...new Set(talks)].map(
      (text) => `"${oneLine(text)}"(응답을 받지 못한 아이의 말)`,
    ),
  ];
  return lines.length === 0
    ? ""
    : `\n- 지금 수업을 끝내면 끝 종이의 '다음에 다시 볼 것'에 오를 물음: ${lines.join(", ")}`;
}

// ── 응답 없는 걸음을 선생님에게 알리는 글 ──

const UNTOLD_KO: Partial<Record<LiveNoReply, string>> = {
  cancelled: "아이가 기다리다 그만둠",
  failed: "호출 실패",
  invalid: "응답을 쓸 수 없었음",
  restarted: "서버가 다시 켜짐",
};

/** 건너뛸 때 앱이 책상을 바꾼 것을 알리는 말의 앞부분. */
export const SKIP_BACK_KO = "응답 없이 이어 가며 앱이 하던 활동";

/** 마지막 응답 뒤에 응답 없이 닫힌 걸음마다 한 줄. 없으면 빈 글. */
export function untoldTextOf(steps: readonly LiveStep[]): string {
  const from = steps.findLastIndex((s) => s.noReply === null) + 1;
  const lines = steps.slice(from).map((step) => {
    const { turn, noReply, event, mark, desk, deskAfter } = step;
    const shown =
      mark === null
        ? ""
        : ` 앱은 화면에 ${mark === "right" ? "맞음" : "틀림"} 표시를 보였다.`;
    // 추가 연습에서 앱이 처음 놓은 것은 하던 활동으로 돌아온 것이 아니다
    const isNew = !steps
      .filter((s) => s.turn <= turn)
      .some((s, i, own) =>
        [s.desk, ...(i < own.length - 1 ? [s.deskAfter] : [])].some(
          (d) => d.id === deskAfter.id,
        ),
      );
    const back =
      deskAfter.id === desk.id
        ? ""
        : isNew
          ? ` 응답 없이 이어 가며 앱이 ${nameOf(deskAfter)} 을 책상에 놓았다.`
          : ` ${SKIP_BACK_KO} ${nameOf(deskAfter)} 을 책상에 다시 놓았다.`;
    return `[앱] 차례 ${turn} 의 입력에는 선생님의 응답이 아이에게 가지 않았다(${noReply ? UNTOLD_KO[noReply] : ""}). 그 입력: ${event.textKo}${shown}${back}`;
  });
  return lines.length === 0 ? "" : `${lines.join("\n")}\n\n`;
}
