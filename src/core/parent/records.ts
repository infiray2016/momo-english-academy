// 저장된 시도에서 아이가 쓴 글 · 말한 내용 · 고른 답을 꺼내는 규칙(부모 화면 1차 spec 설계 2-5 '최근 기록', 묶음 바). DB · 시계가 없다.
// 물음과 정답은 그 수업의 내용에서 온다. 활동 차례가 시도와 맞지 않으면(내용이 바뀐 옛 수업) 물음 없이 아이의 글만 낸다.
import { z } from "zod";
import { checkAnswer, joinCards, normalizeTyped } from "@/core/answer/check";
import type {
  LessonOf,
  SpeakingLesson,
  WritingItem,
} from "@/core/seed/schema/lesson";
import type { Area } from "@/core/seed/structure";
import {
  type AttemptInput,
  type AttemptKind,
  inputFitsActivity,
  isSpareInput,
  parseAttemptInput,
} from "@/core/session/attempt";
import type { Activity as SessionActivity } from "@/core/session/preview";
import { type FeedbackValue, feedbackStateOf } from "@/core/writing/feedback";

/** 아이의 글이나 답이 든 시도의 종류. 미리보기 · 본보기처럼 넘기기만 한 활동은 들지 않는다. */
export const RECORD_KINDS = [
  "reading-question",
  "listening",
  "writing-item",
  "writing-guided",
  "writing-guided-fix",
  "writing-own-repeat",
  "draft",
  "rewrite",
  "own-speak",
  "repeat-word",
  "repeat-sentence",
  "question",
  "together",
] as const satisfies readonly AttemptKind[];

/** 물음 하나와 아이의 답. */
export type RecordLine = {
  key: string;
  prompt: string | null;
  /** 시도마다 하나(고친 답 · 다시 말한 글까지). */
  answers: string[];
  /** 첫 답이 틀린 문항의 정답. 맞았거나 정답을 매기지 않는 줄(graded 가 거짓)은 null. */
  right: string | null;
  /** 정답을 매기는 문항인가(읽기 · 듣기 · 쓰기 1~3단계). 소리가 나지 않은 듣기는 매기지 않는다. */
  graded: boolean;
  /** 틀린 문항 뒤에 한 번 더 한 짝인가('정답 3/4'의 셈에 들지 않는다). */
  spare: boolean;
};
export type RecordAttempt = { activityNo: number; input: unknown; at: Date };
/** 아이의 글에 온 첨삭(쓰기 6단계부터)이나 쓰기 확인의 결과(4 · 5단계). */
export type RecordFeedback = {
  key: string;
  spare: boolean;
  /** 확인을 하지 못했다. */
  failed: boolean;
  praise: string;
  fixes: { original: string; corrected: string; reason: string }[];
  /** 아이가 고쳐 쓴 뒤에만 있다(아이 화면과 같음). */
  modelAnswer: string | null;
};
/** 물음을 찾을 수업. */
export type RecordLesson = {
  lesson: LessonOf[Exclude<Area, "talk">];
  activities: readonly SessionActivity[];
};

type Line = Omit<RecordLine, "key" | "spare">;
type Place = { kind: string; index: number; spare: boolean };
const NO_PLACE: Place = { kind: "", index: -1, spare: false };

function placeOf(activity: SessionActivity | undefined): Place {
  if (!activity) return NO_PLACE;
  const index = "index" in activity ? activity.index : 0;
  return activity.kind === "spare"
    ? { kind: activity.base, index, spare: true }
    : { kind: activity.kind, index, spare: false };
}

/** 혼자 문항이나 그 짝. */
const pick = <T extends { spare?: unknown }>(
  item: T | undefined,
  spare: boolean,
): T | NonNullable<T["spare"]> | undefined =>
  spare ? ((item?.spare ?? undefined) as NonNullable<T["spare"]>) : item;

const speakingOf = (from: RecordLesson | null) =>
  from && "repeat" in from.lesson.content
    ? (from.lesson as SpeakingLesson)
    : undefined;
const readingOf = (from: RecordLesson | null) =>
  from && "passage" in from.lesson.content ? from.lesson.content : undefined;
const writingOf = (from: RecordLesson | null) =>
  from && "shape" in from.lesson.content ? from.lesson.content : undefined;

/** 보기에서 고른 답. 보기를 모르면 번호는 뜻이 없어 내지 않는다. */
function choiceLine(
  item: { options: readonly string[]; answerNo: number } | undefined,
  prompt: string | null,
  tries: readonly number[],
  graded = true,
): Line {
  if (!item) return free(null, []);
  const optionOf = (no: number) => item.options[no - 1] ?? "";
  return {
    prompt,
    answers: tries.map(optionOf),
    right:
      graded && tries[0] !== item.answerNo ? optionOf(item.answerNo) : null,
    graded,
  };
}

type WritingTry = Extract<
  AttemptInput,
  { kind: "writing-item" }
>["tries"][number];

type AnyWritingItem = WritingItem | NonNullable<WritingItem["spare"]>;

/** 놓은 카드 · 쓴 글을 이은 답(이어 붙이는 규칙은 채점과 같다). */
function givenOf(item: AnyWritingItem, answer: WritingTry): string {
  if (answer.kind === "choice")
    return "options" in item ? (item.options[answer.no - 1] ?? "") : "";
  const { given } = checkAnswer(item, answer, { homophones: [] }).detail;
  if (given !== undefined) return given;
  return answer.kind === "text"
    ? normalizeTyped(answer.text)
    : joinCards(answer.pieces);
}

function writingPromptOf(item: AnyWritingItem): string | null {
  switch (item.type) {
    case "pick-word":
      return item.picture;
    case "copy-tiles":
      return item.word;
    case "fill-letters":
      return item.pattern;
    case "dictation":
      return item.audioText;
    case "build-tiles":
    case "assemble-phrase":
    case "assemble-sentence":
      return item.meaningKo ?? null;
  }
}

const free = (prompt: string | null | undefined, answers: string[]): Line => ({
  prompt: prompt ?? null,
  answers,
  right: null,
  graded: false,
});

/** 시도 하나의 줄들. fixed 는 그 활동에서 아이가 고친 문장들(쓰기 4 · 5단계). */
function linesOfInput(
  input: AttemptInput,
  place: Place,
  from: RecordLesson | null,
  fixed: readonly string[],
): Line[] {
  const { index, spare } = place;
  switch (input.kind) {
    case "reading-question": {
      const q = pick(readingOf(from)?.questions[index], spare);
      return [choiceLine(q, q?.prompt ?? null, input.tries)];
    }
    case "listening": {
      const l = pick(speakingOf(from)?.content.listening[index], spare);
      const prompt = l && "prompt" in l ? l.prompt : undefined;
      return [
        choiceLine(
          l,
          prompt ?? l?.script ?? null,
          input.tries,
          input.techError === undefined,
        ),
      ];
    }
    case "writing-item": {
      const content = writingOf(from);
      const item = pick(
        content?.shape === "items" ? content.items[index] : undefined,
        spare,
      );
      const [first] = input.tries;
      if (!item || !first)
        // 문항을 모르면 카드를 이을 수 없고 번호는 뜻이 없다. 자판으로 쓴 글만 남긴다
        return [
          free(
            null,
            input.tries.flatMap((t) =>
              t.kind === "text" ? [normalizeTyped(t.text)] : [],
            ),
          ),
        ];
      const { correct } = checkAnswer(item, first, { homophones: [] });
      return [
        {
          prompt: writingPromptOf(item),
          answers: input.tries.map((t) => givenOf(item, t)),
          right: correct ? null : (item.accepted[0] ?? null),
          graded: true,
        },
      ];
    }
    case "writing-guided": {
      const content = writingOf(from);
      const frames = content?.shape === "guided" ? content.sentences : [];
      return input.sentences.map((sentence, i) => {
        const at = frames[input.items?.[i] ?? i];
        const again = fixed[i];
        return free((spare ? at?.spare : at)?.frame, [
          sentence,
          ...(again === undefined || again === sentence ? [] : [again]),
        ]);
      });
    }
    case "draft":
    case "rewrite": {
      const content = writingOf(from);
      return [
        free(content?.shape === "composition" ? content.task : null, [
          input.text,
        ]),
      ];
    }
    case "writing-own-repeat":
    case "own-speak":
      return [free(null, input.heard ?? [])];
    case "repeat-word":
    case "repeat-sentence": {
      const repeat = speakingOf(from)?.content.repeat;
      const list = spare ? repeat?.spares : repeat;
      const key = input.kind === "repeat-word" ? "words" : "sentences";
      return [free(list?.[key][index], input.heard)];
    }
    case "question": {
      const q = pick(speakingOf(from)?.content.questions[index], spare);
      return [free(q?.en, [...input.heard, input.echo ?? ""])];
    }
    case "together":
      // 말로 한 것만(고른 보기와 놓은 카드는 연습이다)
      return [
        free(
          speakingOf(from)?.teach?.together[input.index]?.en,
          input.tries.map((t) => t.heard ?? ""),
        ),
      ];
    default:
      return [];
  }
}

const byTime = <T extends RecordAttempt>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => a.at.getTime() - b.at.getTime());

/**
 * 시도들의 줄(활동 차례). 활동마다 가장 먼저 저장된 끝 시도를 쓰고, 끝 시도가 없으면(중단한 초고) 마지막 진행 시도를 쓴다. 글이 없는 활동은 빠진다.
 * 고친 문장(쓰기 4 · 5단계)은 마지막 것이 그 문장의 둘째 답이다.
 */
export function recordLinesOf(
  rows: readonly RecordAttempt[],
  from: RecordLesson | null,
): RecordLine[] {
  const byNo = new Map<number, AttemptInput>();
  const fixedOf = new Map<number, string[]>();
  for (const row of byTime(rows)) {
    const input = parseAttemptInput(row.input);
    if (input?.kind === "writing-guided-fix")
      fixedOf.set(row.activityNo, input.fixed);
    else if (input && byNo.get(row.activityNo)?.step !== "final")
      byNo.set(row.activityNo, input);
  }
  return [...byNo]
    .sort(([a], [b]) => a - b)
    .flatMap(([no, input]) => {
      const activity = from?.activities[no - 1];
      const fits = activity !== undefined && inputFitsActivity(activity, input);
      return linesOfInput(
        input,
        fits ? placeOf(activity) : NO_PLACE,
        fits ? from : null,
        fixedOf.get(no) ?? [],
      ).map((line, i) => ({
        key: `${no}-${i}`,
        spare: isSpareInput(input),
        ...line,
      }));
    })
    .map((line) => ({
      ...line,
      answers: line.answers.filter((text) => text.trim() !== ""),
    }))
    .filter((line) => line.answers.length > 0);
}

const FixSchema = z.object({
  original: z.string(),
  corrected: z.string(),
  reason: z.string(),
});
/** 쓰기 확인을 저장한 꼴에서 여기서 쓰는 칸(server/writing CheckFeedback). */
const CheckSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("ok"),
    value: z.object({ praise: z.string(), fixes: z.array(FixSchema) }),
  }),
  z.object({ state: z.literal("failed") }),
]);

/**
 * 아이의 글에 온 첨삭과 쓰기 확인(활동 차례). 첨삭을 기다리거나 하지 못한 글은 결과 줄의 상태 글이 말하므로 여기에 없다. 첨삭은 첫 세션의 초고에
 * 저장돼 있어, 둘째 세션(고쳐 쓰기)을 열면 그 첨삭(source)을 부르는 쪽이 넘긴다. 원문을 지운 글의 첨삭은 내지 않는다.
 */
export function recordFeedbackOf(
  rows: readonly (RecordAttempt & { aiFeedback: unknown })[],
  { source, rewritten }: { source?: FeedbackValue; rewritten: boolean },
): RecordFeedback[] {
  const ofValue = (key: string, value: FeedbackValue): RecordFeedback => ({
    key,
    spare: false,
    failed: false,
    praise: value.praise,
    fixes: value.corrections.map(({ original, corrected, reason }) => ({
      original,
      corrected,
      reason,
    })),
    modelAnswer:
      rewritten && value.modelAnswer.trim() !== "" ? value.modelAnswer : null,
  });
  if (source)
    return rows.some((row) => row.input !== null)
      ? [ofValue("source", source)]
      : [];
  const seen = new Set<number>();
  return byTime(rows)
    .flatMap((row): (RecordFeedback & { no: number })[] => {
      const no = row.activityNo;
      const input = parseAttemptInput(row.input);
      if (input?.step !== "final" || seen.has(no)) return [];
      seen.add(no);
      if (input.kind === "draft") {
        const state = feedbackStateOf(row.aiFeedback);
        return state?.state === "ready"
          ? [{ no, ...ofValue(`${no}`, state.value) }]
          : [];
      }
      if (input.kind !== "writing-guided") return [];
      const check = CheckSchema.safeParse(row.aiFeedback);
      if (!check.success) return [];
      const { data } = check;
      return [
        {
          no,
          key: `${no}`,
          spare: isSpareInput(input),
          failed: data.state === "failed",
          praise: data.state === "ok" ? data.value.praise : "",
          fixes: data.state === "ok" ? data.value.fixes : [],
          modelAnswer: null,
        },
      ];
    })
    .sort((a, b) => a.no - b.no)
    .map(({ no: _no, ...feedback }) => feedback);
}

/** 문장이 끝나는 곳(부호 뒤가 빈칸이나 글의 끝)까지, 없으면 첫 줄. */
const FIRST_SENTENCE = /^.*?[.!?](?=\s|$)/;

/** 글들의 첫 문장. 낱말 하나짜리 답보다 문장을 먼저 고른다. 글이 없으면 null. */
export function firstLineOf(texts: readonly string[]): string | null {
  const filled = texts.map((t) => t.trim()).filter((t) => t !== "");
  const text = filled.find((t) => /\s/.test(t)) ?? filled[0];
  if (text === undefined) return null;
  const [line = text] = text.split("\n");
  return FIRST_SENTENCE.exec(line)?.[0] ?? line;
}
