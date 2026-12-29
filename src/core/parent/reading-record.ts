// AI 읽기 수업의 기록(tutor_turns · tutor_lessons.recap)에서 부모에게 보일 것을 꺼내는 규칙(정본 4절 '최근 기록' · 13절 C325 ⑤ · AC-R21). DB · 시계가 없다.
// 있었던 일만 센다. 스스로 답한 것과 도움을 받은 것을 가르되, 이해했거나 익혔다고 읽힐 값은 만들지 않는다.
import { z } from "zod";
import {
  type PackItem,
  type PackJson,
  PackSchema,
  packItemsOf,
} from "@/core/tutor/reading/material";

/** 차례 하나(이른 것부터 넘긴다). desk 와 say 는 output 의 두 칸이다. */
export type ReadingTurn = {
  turnNo: number;
  inputKind: string;
  deskKind: string;
  /** 준비된 활동의 id. 선생님이 수업 중에 만든 활동이면 null. */
  materialId: string | null;
  input: unknown;
  /** 이 차례의 응답으로 책상에 놓인 활동. */
  desk: unknown;
  /** 기록 줄만 만들 때는 읽지 않아 null 이다. */
  say: unknown;
  result: string | null;
};
export type ReadingRecord = {
  turns: readonly ReadingTurn[];
  /** 끝 종이의 활동들(recap 의 items). 끝 종이가 없으면 null. */
  closedItems: unknown;
  /** 아이가 편 뜻(tutor_lessons.peeks). */
  peeks: unknown;
  /** 수업 파일(lessons.content). */
  content: unknown;
};

/**
 * 문제의 결과. 앞의 넷은 아이의 끝 종이와 같은 갈래다.
 * alone: 스스로 답함 · taught: 배우고 나서 맞힘 · helped: 도움을 받고 맞힘 · again: 맞히지 못한 채 남음
 * aided: 끝 종이가 없어 taught 와 helped 를 가를 수 없음 · null: 앱이 맞고 틀림을 정하지 않는 활동
 */
export type ReadingOutcome =
  | "alone"
  | "taught"
  | "helped"
  | "aided"
  | "again"
  | null;
export type ReadingProblem = {
  key: string;
  prompt: string | null;
  /** 낸 답을 차례대로. '모르겠어요'를 누른 것은 null. */
  answers: (string | null)[];
  outcome: ReadingOutcome;
};
export type ReadingSay =
  | { type: "talk"; ko: string }
  | { type: "sentence"; en: string; meaningKo: string };
export type ReadingQuestion = {
  key: string;
  text: string;
  /** 선생님의 답. 답을 받지 못했으면 빈 목록. */
  answer: ReadingSay[];
};
export type ReadingView = {
  /** 읽은 글의 제목(오늘의 글 다음에 더 읽은 글). 수업 파일을 읽을 수 없으면 null. */
  stories: string[] | null;
  problems: ReadingProblem[];
  questions: ReadingQuestion[];
};
/** 기록 줄에 적는 수. problems 는 결과가 있는 문제만 센 것이고, 갈래마다의 수를 더한 것과 같다. */
export type ReadingCounts = Record<
  "problems" | NonNullable<ReadingOutcome>,
  number
>;

// ── 저장된 꼴에서 쓰는 칸 ──

const GivenSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("answer"), text: z.string() }),
  z.object({ kind: z.literal("write"), text: z.string() }),
  z.object({ kind: z.literal("stuck") }),
  z.object({
    kind: z.literal("talk"),
    text: z.string(),
    isOffer: z.boolean().optional(),
  }),
]);
const ItemSchema = z.object({
  turn: z.number(),
  deskId: z.string(),
  askKo: z.string(),
  outcome: z.enum(["unaided", "aided", "wrong", "dontKnow"]).nullable(),
  answerShown: z.boolean(),
  helps: z.array(z.object({ deskId: z.string(), kind: z.string() })).nullish(),
  madePick: z.enum(["same", "other"]).nullish(),
});
type Item = z.infer<typeof ItemSchema>;
const PeekSchema = z.object({
  deskId: z.string(),
  sentenceId: z.string(),
  word: z.string().optional(),
  afterTurn: z.number(),
});
const text = z.string().nullish();
const DeskSchema = z.object({
  id: z.string(),
  /** 선생님이 만든 활동에만 있다. */
  stage: z
    .object({
      taskKo: text,
      find: z.object({ questionKo: text }).nullish(),
      choose: z.object({ stemKo: text, stemEn: text }).nullish(),
      compare: z.object({ askKo: text }).nullish(),
      speak: z.object({ questionEn: text }).nullish(),
      write: z.object({ promptKo: text }).nullish(),
    })
    .optional(),
});
type Desk = z.infer<typeof DeskSchema>;
const SaySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("talk"), ko: z.string() }),
  z.object({
    type: z.literal("sentence"),
    en: z.string(),
    meaningKo: z.string(),
  }),
]);

const readAs = <T>(schema: z.ZodType<T>, value: unknown): T | null => {
  const read = schema.safeParse(value);
  return read.success ? read.data : null;
};
/** 목록에서 꼴이 맞는 것만. */
const eachAs = <T>(schema: z.ZodType<T>, value: unknown): T[] =>
  Array.isArray(value) ? value.flatMap((v) => readAs(schema, v) ?? []) : [];

/** 원문을 비운 수업인가(차례 행은 남고 아이의 입력이 비어 있다). */
export const isReadingErased = (turns: readonly ReadingTurn[]): boolean =>
  turns.every((t) => t.input === null);

// ── 푼 문제 ──

/** 답을 내는 활동. 글과 쪽지는 넘겨 보기만 한다. */
const VIEW_KINDS: ReadonlySet<string> = new Set(["story", "note"]);
const WRITE = "write";

type Try = {
  answer: string | null;
  outcome: "unaided" | "aided" | "wrong" | "dontKnow" | null;
  isTaught: boolean;
  isOther: boolean;
};

/** 선생님이 먼저 한 도움(아이가 틀리거나 묻거나 뜻을 편 것은 들지 않는다). */
const BY_TEACHER: ReadonlySet<string> = new Set([
  "told",
  "shown",
  "pointed",
  "helped",
]);
/**
 * 그 문제가 놓이기 전에 배운 것만으로 맞힌 답인가. 아이의 끝 종이(components/tutor/recap-parts isTaught)와 같은 규칙이고,
 * 두 곳이 같은지는 tests/unit/parent-reading-record.test.ts 가 본다.
 */
const isTaught = ({ deskId, outcome, answerShown, helps }: Item): boolean =>
  outcome === "aided" &&
  !answerShown &&
  Boolean(
    helps?.length &&
      helps.every((h) => h.deskId !== deskId && h.kind !== "peeked") &&
      helps.some((h) => BY_TEACHER.has(h.kind)),
  );

const isResult = (
  value: string | null,
): value is NonNullable<Item["outcome"]> =>
  ItemSchema.shape.outcome.safeParse(value).success && value !== null;

/**
 * 끝 종이가 없는 수업의 결과: 차례에 적힌 것(tutor_turns.result). 그 칸은 아이가 편 뜻을 셈에 넣지 않으므로, 문제를 푸는 동안 답이 든 문장의
 * 뜻을 펴 보고 맞힌 것은 스스로 답한 것에서 뺀다(C321).
 */
function resultOfTurn(
  { turnNo, result }: ReadingTurn,
  item: PackItem | undefined,
  peeks: readonly z.infer<typeof PeekSchema>[],
): Try["outcome"] {
  if (!isResult(result)) return null;
  const isPeeked = peeks.some(
    (p) =>
      p.word === undefined &&
      p.deskId === item?.id &&
      p.afterTurn < turnNo &&
      item.answerLines.includes(p.sentenceId),
  );
  return result === "unaided" && isPeeked ? "aided" : result;
}

/** 활동의 마지막 결과로 정하고, 맞힌 활동은 처음 맞힌 때의 갈래다(끝 종이와 같다). */
function outcomeOf(tries: readonly Try[], isClosed: boolean): ReadingOutcome {
  let isMissed = false;
  let right: Try | undefined;
  for (const one of tries) {
    if (one.outcome === "wrong" || one.outcome === "dontKnow") isMissed = true;
    else if (one.outcome !== null) {
      isMissed = false;
      right ??= one;
    }
    // 만든 활동에서 모른다고 한 뒤에 답을 냈다. 선생님이 적은 답과 다르면 풀린 것이 아니다
    else if (!one.isOther) isMissed = false;
  }
  if (isMissed) return "again";
  if (!right) return null;
  if (right.outcome === "unaided") return "alone";
  if (!isClosed) return "aided";
  return right.isTaught ? "taught" : "helped";
}

const promptOfItem = (
  item: PackItem,
  { askIn }: Pick<PackJson, "askIn">,
): string => (askIn === "en" ? item.askEn : undefined) ?? item.askKo;
function promptOfStage(stage: Desk["stage"]): string | null {
  if (!stage) return null;
  const { find, choose, compare, speak, write, taskKo } = stage;
  const ask = [
    find?.questionKo,
    choose?.stemKo,
    compare?.askKo,
    speak?.questionEn,
    write?.promptKo,
    taskKo,
  ].find(Boolean);
  return [ask, choose?.stemEn].filter(Boolean).join(" / ") || null;
}

/** 푼 문제를 처음 답한 차례대로. 같은 문제에 다시 낸 답은 한 문제에 모은다. */
function problemsIn(
  { turns, closedItems, peeks }: ReadingRecord,
  pack: PackJson | null,
): ReadingProblem[] {
  const closed = Array.isArray(closedItems);
  const itemAt = new Map(
    eachAs(ItemSchema, closedItems).map((i) => [i.turn, i]),
  );
  const items = new Map((pack ? packItemsOf(pack) : []).map((i) => [i.id, i]));
  const notes = eachAs(PeekSchema, peeks);
  const problems = new Map<
    string,
    { prompt: string | null; tries: Try[]; isWriting: boolean }
  >();
  /** 이 차례에 아이 앞에 놓여 있던 활동(앞 차례의 응답이 놓은 것). */
  let desk: Desk | null = null;
  for (const turn of turns) {
    const at = desk;
    desk = readAs(DeskSchema, turn.desk) ?? desk;
    const given = readAs(GivenSchema, turn.input);
    if (!given || given.kind === "talk" || VIEW_KINDS.has(turn.deskKind))
      continue;
    const own = itemAt.get(turn.turnNo);
    const id =
      own?.deskId ?? turn.materialId ?? at?.id ?? `turn-${turn.turnNo}`;
    const item = items.get(id);
    const problem = problems.get(id) ?? {
      prompt: item && pack ? promptOfItem(item, pack) : null,
      tries: [],
      isWriting: turn.deskKind === WRITE,
    };
    problem.prompt ??= own?.askKo.trim() || promptOfStage(at?.stage);
    problem.tries.push({
      answer: given.kind === "stuck" ? null : given.text,
      outcome: own ? own.outcome : resultOfTurn(turn, item, notes),
      isTaught: own !== undefined && isTaught(own),
      isOther: own?.madePick === "other",
    });
    problems.set(id, problem);
  }
  return [...problems].flatMap(([key, { prompt, tries, isWriting }]) => {
    // 글로 쓰는 종이는 꼭 해야 하는 것이 아니다. 적지 않은 것은 두지 않고, 모르겠다고 한 것도 남은 문제로 보지 않는다(13절 C325)
    // 물음 없이 보기만 하는 종이(견주기)에서 모르겠다고 한 것도 적을 것이 없다
    const hasAnswer = tries.some((t) => t.answer !== null);
    if (!hasAnswer && (isWriting || prompt === null)) return [];
    return [
      {
        key,
        prompt,
        answers: tries
          .map((t) => t.answer)
          .filter((answer) => answer !== null || !isWriting),
        outcome: isWriting ? null : outcomeOf(tries, closed),
      },
    ];
  });
}

// ── 읽은 글 · 물은 것 ──

const MAIN_STORY = "m1";

/**
 * 종이를 펴고 다음으로 넘긴 글의 제목(끝 종이의 storyTitle 과 같은 규칙). 글을 보다가 물어서 바로 문제를 받은 수업에는 넘긴 차례가 없으므로,
 * 오늘 글의 문제를 풀었으면 오늘의 글도 든다.
 */
function storiesIn(
  turns: readonly ReadingTurn[],
  problems: readonly ReadingProblem[],
  { story, checks, more, newStories }: PackJson,
): string[] {
  const read = new Set(
    turns.flatMap((t) =>
      t.inputKind === "seen" && t.deskKind === "story" ? [t.materialId] : [],
    ),
  );
  const solved = new Set(problems.map((p) => p.key));
  if ([...checks, ...more].some(({ id }) => solved.has(id)))
    read.add(MAIN_STORY);
  return [{ id: MAIN_STORY, story }, ...newStories]
    .filter(({ id }) => read.has(id))
    .map((s) => s.story.title);
}

/** 아이가 글로 쓴 질문. 선생님이 내어 준 말을 눌러 보낸 것은 들지 않는다. */
const questionsIn = (turns: readonly ReadingTurn[]): ReadingQuestion[] =>
  turns.flatMap((turn) => {
    const given = readAs(GivenSchema, turn.input);
    return given?.kind === "talk" && !given.isOffer
      ? [
          {
            key: `${turn.turnNo}`,
            text: given.text,
            answer: eachAs(SaySchema, turn.say),
          },
        ]
      : [];
  });

// ── 밖에서 쓰는 것 ──

/** 전체 보기에 담을 것. */
export function readingViewOf(record: ReadingRecord): ReadingView {
  const pack = readAs(PackSchema, record.content);
  const problems = problemsIn(record, pack);
  return {
    stories: pack && storiesIn(record.turns, problems, pack),
    problems,
    questions: questionsIn(record.turns),
  };
}

/** 기록 줄에 적을 것. 수는 전체 보기의 문제 가운데 '채점하지 않음'을 뺀 것을 센 것과 같다. */
export function readingLineOf(record: ReadingRecord): {
  counts: ReadingCounts;
  firstQuestion: string | null;
} {
  const counts: ReadingCounts = {
    problems: 0,
    alone: 0,
    taught: 0,
    helped: 0,
    aided: 0,
    again: 0,
  };
  for (const { outcome } of problemsIn(
    record,
    readAs(PackSchema, record.content),
  ))
    if (outcome !== null) {
      counts.problems += 1;
      counts[outcome] += 1;
    }
  return {
    counts,
    firstQuestion: questionsIn(record.turns)[0]?.text ?? null,
  };
}
