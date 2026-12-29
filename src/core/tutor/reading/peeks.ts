// 아이가 편 뜻이 어느 활동의 답 앞에 있었는가. 끝 종이에만 쓰고, 수업 도중의 화면과 선생님에게 보내는 글은 이것을 보지 않는다.
import { sameText } from "./answer";
import { isAnswerInMeaning } from "./causes";
import { type DidStep, rulesNow } from "./chain";
import type { LiveHelp, LivePeek, LiveRecap } from "./contract";
import { type Desk1, openTable1, pointedOn } from "./desk";
import { countRulesOf } from "./keep";
import { answerEnsOf } from "./outcome";
import { packNow, shelfNow } from "./pack";
import type { PeekNote as KeptPeek, TutorPhase } from "./shape";
import type { Story } from "./stage-schema";

// ── 편 뜻의 목록 ──

/** 셈에는 받은 때가 필요하지 않다. */
export type PeekNote = Omit<KeptPeek, "at"> & Partial<Pick<KeptPeek, "at">>;

/** 수업 하나에 두는 편 뜻의 가장 많은 수. */
const PEEKS_KEPT = 2000;

export type PeekLog = {
  notes: readonly PeekNote[];
  /** 화면이 편 뜻을 알리지 않은 차례들. 그 입력의 바로 앞에 폈는지는 모른다. */
  untold: readonly number[];
  /** 입력에 실려 온 것뿐인 지난 기록인가. 마지막 입력 뒤에 편 것은 모른다. */
  isOld: boolean;
};

export const NO_PEEKS: PeekLog = { notes: [], untold: [], isOld: false };

/** 기다리는 중에 편 것과 응답이 온 뒤에 다시 편 것은 차례가 같아도 다른 열람이다. */
const peekKeyOf = (note: PeekNote) => {
  const { deskId, sentenceId, word = null, afterTurn, waiting = false } = note;
  return JSON.stringify([deskId, sentenceId, word, afterTurn, waiting]);
};

/**
 * 새로 편 것을 목록에 더한다. 차례는 지금까지 받은 입력을 넘지 않게 맞추고, 적혀 있지 않으면 그 차례로 적는다.
 * 이미 있는 것과 한도를 넘는 것은 버린다. 달라진 것이 없으면 null.
 */
export function addPeeks(
  notes: readonly KeptPeek[],
  peeks: readonly LivePeek[],
  {
    turnNo,
    phase,
    receivedAt,
  }: { turnNo: number; phase: TutorPhase; receivedAt: number },
): KeptPeek[] | null {
  if (phase === "closed") return null;
  // 응답을 기다리거나 받지 못한 입력이 있으면 그 입력의 차례까지다
  const last = phase === "child" ? turnNo : turnNo + 1;
  const seen = new Set(notes.map(peekKeyOf));
  const added = peeks
    .map(({ afterTurn = last, waiting, ...own }) => ({
      ...own,
      ...(waiting ? { waiting } : {}),
      afterTurn: Math.min(Math.max(Math.floor(afterTurn), 0), last),
      at: receivedAt,
    }))
    .filter((note) => {
      const key = peekKeyOf(note);
      return !seen.has(key) && seen.add(key);
    })
    .slice(0, Math.max(PEEKS_KEPT - notes.length, 0));
  return added.length === 0 ? null : [...notes, ...added];
}
/** 입력에 실려 온 옛 꼴(LiveAct.peeked). 그 입력 바로 앞에 편 것이다. */
export const peeksIn = (
  steps: readonly Pick<DidStep, "turn" | "input">[],
): PeekNote[] =>
  steps.flatMap(({ turn, input }) =>
    (input.peeked ?? []).map(({ deskId, sentenceId }) => ({
      deskId,
      sentenceId,
      afterTurn: turn - 1,
    })),
  );

/** 기록에서 편 뜻을 읽는다. 목록이 없는 지난 기록이면 입력에 실려 온 것(input.peeked)을 그 입력 바로 앞에 편 것으로 푼다. */
export function peekLogOf({
  steps,
  peeks,
  peeksUntold = [],
}: {
  peeks?: readonly PeekNote[];
  peeksUntold?: readonly number[];
  steps: readonly Pick<DidStep, "turn" | "input">[];
}): PeekLog {
  if (peeks) return { notes: peeks, untold: peeksUntold, isOld: false };
  const old = peeksIn(steps);
  const untold = steps.flatMap(({ turn, input }) =>
    input.peeked === undefined ? [turn] : [],
  );
  return {
    notes: [...new Map(old.map((p) => [peekKeyOf(p), p])).values()],
    // 입력이 하나도 없는 지난 기록도 펴지 않았다고 말할 수 없다
    untold: steps.length === 0 ? [1] : untold,
    isOld: true,
  };
}

/** 편 때의 그 종이. 같은 활동이 나중에 다른 글과 함께 다시 놓여도 편 때의 글이 들어 있다. 놓인 적이 없는 종이면 null. */
function deskAt(
  steps: readonly Pick<DidStep, "turn" | "desk" | "deskAfter">[],
  { deskId, afterTurn }: PeekNote,
): Desk1 | null {
  const [first] = steps;
  // 아직 아무 입력도 받지 않은 수업의 종이는 걸음에 없다
  if (!first)
    return shelfNow().has(deskId)
      ? openTable1(shelfNow(), deskId, packNow().story).desk
      : null;
  const placed = steps
    .filter(({ turn }) => turn <= afterTurn)
    .flatMap(({ desk, deskAfter }) => [desk, deskAfter]);
  return [first.desk, ...placed].findLast((d) => d.id === deskId) ?? null;
}

/** 종이에 보인 낱말의 뜻. 낱말 목록에 적힌 꼴이 아니면(wakes up) 바뀐 꼴까지 보는 짚기의 견줌으로 찾는다. 없으면 null. */
function glossOn(desk: Desk1, word: string): string | null {
  const { story } = desk;
  if (!story) return null;
  const shown = { ...story, sentences: [{ id: "", en: word, ko: "" }] };
  const isFormOf = (en: string) =>
    pointedOn({ ...desk, story: shown }, { sentenceId: null, word: en })
      .whyKo === null;
  const gloss =
    story.glossary.find((g) => sameText(g.en, word)) ??
    story.glossary.find((g) => isFormOf(g.en));
  return gloss?.ko ?? null;
}

type OpenedPeek = {
  note: PeekNote;
  story: Story | null;
  /** 편 문장(낱말이면 그 낱말이 든 문장). 그 종이의 글에서 찾지 못했으면 null. */
  line: Story["sentences"][number] | null;
  /** 편 우리말 뜻. 찾지 못했으면 null. */
  ko: string | null;
};

export const openedIn = (
  steps: readonly Pick<DidStep, "turn" | "desk" | "deskAfter">[],
  { notes }: PeekLog,
): OpenedPeek[] =>
  notes.map((note) => {
    const desk = deskAt(steps, note);
    const story = desk?.story ?? null;
    const { sentenceId, word } = note;
    const line =
      story?.sentences.find((s) => sameText(s.id, sentenceId)) ?? null;
    const ko =
      word === undefined ? (line?.ko ?? null) : desk && glossOn(desk, word);
    return { note, story, line, ko };
  });

/**
 * 앞의 것이 앞선다. direct: 문제를 푸는 동안 답에 닿음 · before: 문제가 나오기 전에 답에 닿음 · review: 답한 뒤에 다시 봄
 * other: 답을 낸 어느 활동의 답에도 닿지 않음
 */
type PeekSort = keyof NonNullable<LiveRecap["peekCounts"]>;

type SortedPeek = OpenedPeek & {
  sort: PeekSort;
  /** 그 가름으로 닿은 활동의 id. */
  deskIds: string[];
};

/** 그 활동의 답에 닿는 열람. 찾은 것이 없고 알리지 않은 차례가 끼어 있으면 null. */
type PeeksOn = {
  /** 활동이 처음 놓인 뒤부터 이 입력을 내기 전까지 편 것. 이것만 도움이다. */
  during: PeekNote[] | null;
  /** 활동이 놓이기 전에 편 것. 적기만 한다. */
  before: PeekNote[] | null;
};

export type PeekFacts = {
  log: PeekLog;
  on(step: Pick<DidStep, "turn" | "desk">): PeeksOn;
  sorted: SortedPeek[];
};

/**
 * 기다리는 중에 편 뜻 가운데, 같은 차례에 기다리는 중이 아닌 것으로 다시 알려진 것을 뺀다.
 * 응답이 온 뒤에도 펴져 있어 화면이 한 번 더 알렸거나 아이가 다시 편 같은 뜻이므로, 뒤의 것 하나로 본다(목록 자체는 그대로 둔다).
 * 다시 알린 낱말은 문장 번호가 비어 올 수 있어 낱말로만 견준다.
 */
const withoutLeftOpen = (notes: readonly PeekNote[]): PeekNote[] =>
  notes.filter(
    (n) =>
      !n.waiting ||
      !notes.some(
        (m) =>
          !m.waiting &&
          m.afterTurn === n.afterTurn &&
          sameText(m.deskId, n.deskId) &&
          (n.word === undefined
            ? m.word === undefined && sameText(m.sentenceId, n.sentenceId)
            : m.word === n.word),
      ),
  );

/**
 * 편 뜻을 활동의 답과 견준다. 답이 든 문장을 앱이 아는 활동에서 문장의 뜻은 그 문장(영어로 견줌, 여럿이면 그 가운데 하나)일 때만 닿는다.
 * 그 문장을 모르는 활동의 문장 뜻과 모든 낱말 뜻은, 편 우리말 뜻이 답을 알려 줄 때만 닿는다(isAnswerInMeaning).
 */
export function peekFactsOf(
  steps: readonly DidStep[],
  log: PeekLog,
): PeekFacts {
  const opened = openedIn(steps, { ...log, notes: withoutLeftOpen(log.notes) });
  const made = countRulesOf(steps);
  const touchedBy = ({ desk }: Pick<DidStep, "desk">) => {
    const rules = desk.isMade ? made : rulesNow();
    const lines = answerEnsOf(desk, made);
    return opened.filter(({ note, story, line, ko }) => {
      if (ko === null) return false;
      const isWord = note.word !== undefined;
      return !isWord && lines.length > 0
        ? lines.some((en) => line !== null && sameText(line.en, en))
        : isAnswerInMeaning({ ko, isWord, from: story }, desk, rules);
    });
  };
  /** 활동이 처음 놓인 차례. 놓인 책상은 바로 다음 걸음의 책상이다. */
  const putAtOf = ({ turn, desk }: Pick<DidStep, "turn" | "desk">) =>
    (steps.find((s) => s.desk.id === desk.id)?.turn ?? turn) - 1;
  // 걸음 줄(peekLines)과 같은 걸음을 본다: 답을 낸 걸음과 '모르겠어요'를 누른 걸음
  const answered = steps
    .filter(({ event }) => event.did || event.act.type === "stuck")
    .map((step) => ({
      turn: step.turn,
      deskId: step.desk.id,
      putAt: putAtOf(step),
      touched: new Set(touchedBy(step)),
    }));
  return {
    log,
    on: (step) => {
      const putAt = putAtOf(step);
      const touched = touchedBy(step).map((p) => p.note);
      const orUnknown = (own: PeekNote[], from: number, to: number) =>
        own.length === 0 && log.untold.some((t) => t > from && t <= to)
          ? null
          : own;
      const isEarly = (p: PeekNote) => isBeforePut(p, putAt);
      return {
        during: orUnknown(
          touched.filter((p) => !isEarly(p) && p.afterTurn < step.turn),
          putAt,
          step.turn,
        ),
        before: orUnknown(touched.filter(isEarly), 0, putAt),
      };
    },
    sorted: opened.map((peek) => {
      const { afterTurn } = peek.note;
      const on = answered.filter(({ touched }) => touched.has(peek));
      const early = on.filter(({ putAt }) => isBeforePut(peek.note, putAt));
      const during = on.filter(
        ({ turn, putAt }) => !isBeforePut(peek.note, putAt) && afterTurn < turn,
      );
      const [sort, found]: [PeekSort, typeof on] =
        during.length > 0
          ? ["direct", during]
          : early.length > 0
            ? ["before", early]
            : [on.length > 0 ? "review" : "other", on];
      return {
        ...peek,
        sort,
        deskIds: [...new Set(found.map((a) => a.deskId))],
      };
    }),
  };
}

/** 활동이 놓이기 전에 편 것인가. 그 활동을 놓은 응답을 기다리는 중에 편 것도 놓이기 전이다. */
const isBeforePut = ({ afterTurn, waiting }: PeekNote, putAt: number) =>
  afterTurn < putAt || (afterTurn === putAt && waiting === true);

/** 이 차례의 입력까지 화면이 편 뜻을 빠짐없이 알렸는가. */
export const isPeekTold = ({ untold }: PeekLog, turn: number) =>
  untold.every((t) => t > turn);

/** 문제를 푸는 동안 답에 닿는 뜻을 펴고 맞힌 것은 스스로 한 것이 아니다. 그 밖의 결과는 그대로다. */
export const withPeeks = <T extends string>(
  outcome: T,
  peeks: readonly PeekNote[] | null,
): T | "aided" =>
  outcome === "unaided" && peeks && peeks.length > 0 ? "aided" : outcome;

/** 앞선 도움에 편 뜻을 더한다. 같은 차례에 같은 종이에서 편 것은 하나로 적는다. */
export function withPeekHelps(
  helps: LiveHelp[] | null,
  peeks: readonly PeekNote[] | null,
): LiveHelp[] | null {
  if (!peeks || peeks.length === 0) return helps;
  const own = peeks.map(
    ({ afterTurn, deskId }): LiveHelp => ({
      turn: afterTurn,
      deskId,
      kind: "peeked",
      answerShown: true,
    }),
  );
  const once = new Map(own.map((h) => [`${h.turn} ${h.deskId}`, h]));
  return [...(helps ?? []), ...once.values()].sort((a, b) => a.turn - b.turn);
}

export const barePeek = ({ at: _, ...peek }: PeekNote): LivePeek => peek;
