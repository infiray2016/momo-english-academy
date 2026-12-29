// 책상 하나의 꼴과 옮김: 활동을 놓기, 답의 맞고 틀림, 짚은 곳, 아이가 한 일을 적은 글.
import {
  answersOf,
  type ChildAct,
  type Desk,
  judge,
  plainOf,
  sameText,
  type Verdict,
} from "./answer";
import type { Stage, Story } from "./stage-schema";
import type { Stage1, Turn1 } from "./turn-schema";
import type { Category } from "./words";

/** 활동 하나와 그 갈래. */
export type Item1 = { stage: Stage1; category: Category };

export type Desk1 = Omit<Desk, "stage"> & Item1;

export type Table1 = {
  desk: Desk1;
  /** 책상에 마지막으로 놓였던 글(새 문장 하나짜리 choose 의 글은 넣지 않는다). */
  lastStory: Story;
  shelf: ReadonlyMap<string, Item1>;
  made: number;
};

/** 활동과 함께 보이는 글. 제 글이 없는 find 와, 영어 문장 없이 묻는 choose 에는 책상에 있던 글이 보인다. */
function shownStoryOf(stage: Stage1, lastStory: Story): Story | null {
  if (stage.kind === "story") return stage.story;
  if (stage.kind === "find") return stage.story ?? lastStory;
  if (stage.kind === "choose")
    return stage.story ?? (stage.choose?.stemEn === null ? lastStory : null);
  return null;
}

function putOn(
  table: Omit<Table1, "desk">,
  id: string,
  item: Item1,
  isMade: boolean,
): Table1 {
  const { stage } = item;
  const story = shownStoryOf(stage, table.lastStory);
  const isReading = stage.kind === "story" || stage.kind === "find";
  return {
    desk: { id, ...item, story, isMade, done: false },
    lastStory: isReading && story ? story : table.lastStory,
    shelf: isMade ? new Map(table.shelf).set(id, item) : table.shelf,
    made: isMade ? table.made + 1 : table.made,
  };
}

export function openTable1(
  shelf: ReadonlyMap<string, Item1>,
  id: string,
  story: Story,
): Table1 {
  const item = shelf.get(id);
  if (!item) throw new Error(`준비된 활동에 없는 id: ${id}`);
  return putOn({ lastStory: story, shelf, made: 0 }, id, item, false);
}

/** 차례 출력을 책상에 옮긴다. 걸린 것은 issues 에 적기만 하고 응답을 막거나 다시 받지 않는다. */
export function advanceTable1(
  table: Table1,
  {
    stage,
    category,
    useMaterial,
  }: Pick<Turn1, "stage" | "category" | "useMaterial">,
): { table: Table1; issues: string[] } {
  if (stage)
    return {
      table: putOn(table, `t${table.made + 1}`, { stage, category }, true),
      issues:
        useMaterial === null
          ? []
          : [
              `useMaterial(${useMaterial})과 stage 가 함께 와서 새 활동을 놓았다`,
            ],
    };
  if (useMaterial === null) return { table, issues: [] };
  const kept = table.shelf.get(useMaterial);
  return kept
    ? { table: putOn(table, useMaterial, kept, false), issues: [] }
    : {
        table,
        issues: [`올릴 수 없는 활동 id(${useMaterial})라 책상을 그대로 두었다`],
      };
}

export const answers1Of = (stage: Stage1): string[] | null =>
  stage.kind === "write" ? null : answersOf(stage);

export const judge1 = (stage: Stage1, answer: string): Verdict | null =>
  stage.kind === "write" ? null : judge(stage, answer);

/** 읽거나 보기만 하는 활동인가(답을 내거나 쓰거나 말할 자리가 없다). */
export const isViewOnly = (stage: Stage1): boolean =>
  stage.kind !== "write" && stage.kind !== "speak" && answersOf(stage) === null;

/** 글로 쓰는 종이인가. */
export const isWriting = ({ stage }: Pick<Desk1, "stage">): boolean =>
  stage.kind === "write";

/** 쓰기 종이를 아무것도 적지 않고 넘긴 입력인가. desk 는 입력을 내기 전의 책상이다. */
export const isWriteSkip = ({
  desk,
  event,
}: {
  desk: Pick<Desk1, "stage" | "done">;
  event: Pick<Event1, "act">;
}): boolean => isWriting(desk) && !desk.done && event.act.type === "read";

/** 글 없는 활동만 아는 함수에 넘길 꼴. write 는 물음 한 줄만 든 쪽지로 바꾼다. */
export const plainStageOf = (stage: Stage1): Stage =>
  stage.kind === "write"
    ? {
        kind: "note",
        taskKo: stage.taskKo,
        story: null,
        find: null,
        choose: null,
        build: null,
        compare: null,
        speak: null,
        note: { linesKo: [stage.write.promptKo], examples: [] },
      }
    : stage;

export const plainDeskOf = (desk: Desk1): Desk => ({
  ...desk,
  stage: plainStageOf(desk.stage),
});

// ── 짚기 ──

export type Point1 = { sentenceId: string | null; word: string | null };

type Line = { id: string | null; en: string };

/** 종이에 보여서 짚을 수 있는 영어. 범위는 시안의 point.ts 와 같다(아이가 쓴 글만 뺐다). 문장 id 는 글이 있는 종이에만 있다. */
function pointableOn({ stage, story }: Desk1): Line[] {
  if (story) return story.sentences;
  if (stage.kind === "write") return [];
  const { choose, build, compare, speak, note } = stage;
  return [
    choose?.stemEn,
    ...(build?.tiles ?? []),
    compare?.leftEn,
    compare?.rightEn,
    speak?.mode === "answer" ? speak.questionEn : speak?.modelEn,
    ...(note?.examples.map((e) => e.en) ?? []),
  ].flatMap((en) => (en ? [{ id: null, en }] : []));
}

const wordsIn = (text: string) =>
  plainOf(text)
    .replace(/[.,!?;:"]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** 낱말의 바뀐 꼴까지 같은가(wake · wakes). 시안의 text.ts isFormOf 와 같다. */
function isFormOf(word: string, base: string): boolean {
  const stem = base.replace(/e$/, "");
  return [
    base,
    `${base}s`,
    `${base}es`,
    `${base}ed`,
    `${base}ing`,
    `${stem}ed`,
    `${stem}ing`,
    `${base.replace(/y$/, "")}ies`,
    `${base}'s`,
  ].includes(word);
}

/** 짚은 표시가 그려지는 문장들. 그릴 수 없으면 까닭(whyKo). */
export function pointedOn(
  desk: Desk1,
  { sentenceId, word }: Point1,
): { lines: Line[]; whyKo: string | null } {
  const not = (whyKo: string) => ({ lines: [], whyKo });
  const all = pointableOn(desk);
  if (all.length === 0) return not("그 종이에 짚을 영어가 없다");
  const here =
    sentenceId === null
      ? all
      : all.filter(({ id }) => id !== null && sameText(id, sentenceId));
  if (here.length === 0) return not(`그 종이에 없는 문장 id 다: ${sentenceId}`);
  if (word === null) return { lines: here, whyKo: null };
  const marks = wordsIn(word);
  // 카드는 한 장 전체가 같아야 한다. 카드 안의 낱말 하나나 바뀐 꼴은 시안이 그리지 않는다
  const isOn = (words: string[]) =>
    desk.stage.kind === "build"
      ? words.join(" ") === marks.join(" ")
      : marks.every((m) => words.some((w) => isFormOf(w, m)));
  const lines = here.filter(({ en }) => marks.length > 0 && isOn(wordsIn(en)));
  return lines.length > 0
    ? { lines, whyKo: null }
    : not(`그 종이에 없는 낱말이다: ${word}`);
}

export const pointText = ({ sentenceId, word }: Point1) =>
  [sentenceId, word && `"${word}"`].filter(Boolean).join(" ");

// ── 학습자의 사건 ──

type AnswerAct = Extract<ChildAct, { type: "answer" }>;

export type Act1 =
  | AnswerAct
  | { type: "read"; kind: Stage1["kind"]; words: string[]; seconds: number }
  | { type: "wrote"; text: string }
  | { type: "spoke"; heard: string }
  /** 활동을 하지 않고 한 말. */
  | { type: "said"; text: string }
  /** 모르겠다는 말. */
  | { type: "stuck"; text: string }
  /** 답을 알려 달라는 말. */
  | { type: "wantsAnswer"; text: string }
  | { type: "asked"; text: string };

export type Event1 = {
  act: Act1;
  textKo: string;
  /** 책상의 활동을 했는가. */
  did: boolean;
};

const DID_KO: Readonly<Record<AnswerAct["kind"], string>> = {
  find: "find 에서 문장을 눌렀다",
  choose: "choose 에서 보기를 하나 골랐다",
  build: "build 에서 카드로 문장을 만들었다",
  compare: "compare 에서 낱말을 하나 눌렀다",
};

/** 선생님에게 보내는 글. 맞고 틀림은 앱이 표시하는 활동(isMarked)에서만 적는다. */
export function eventOf(act: Act1, isMarked: boolean): Event1 {
  switch (act.type) {
    case "answer": {
      const at = act.kind === "find" ? ` ${act.answer}` : "";
      const verdict = isMarked
        ? ` 앱의 판정: ${act.verdict === "right" ? "맞음" : "틀림"}.`
        : "";
      return {
        act,
        did: true,
        textKo: `${DID_KO[act.kind]}:${at} "${act.text}".${verdict} 걸린 시간 ${act.seconds}초.`,
      };
    }
    case "read": {
      const looked =
        act.words.length === 0
          ? ""
          : `낱말 ${act.words.map((w) => `"${w}"`).join(", ")}의 뜻을 눌러 보고 `;
      return {
        act,
        did: true,
        textKo: `${act.kind} 에서 ${looked}'다 봤어요'를 눌렀다. 걸린 시간 ${act.seconds}초.`,
      };
    }
    case "wrote":
      return { act, did: true, textKo: `write 에 이렇게 썼다: "${act.text}"` };
    case "spoke":
      return {
        act,
        did: true,
        textKo: `아이가 말했다(음성 인식 결과, 인식 확신 높음): "${act.heard}"`,
      };
    case "asked":
      return { act, did: false, textKo: `아이가 물었다: "${act.text}"` };
    default:
      return {
        act,
        did: false,
        textKo: `아이가 책상의 활동을 하지 않고 말했다: "${act.text}"`,
      };
  }
}
