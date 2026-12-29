// 화면이 보낸 입력을 읽고, 아이가 한 일을 사건으로 바꾼다. 막힌 문제인지와 답 없이 넘길 수 있는지도 여기에서 정한다.

import { z } from "zod";
import { plainOf, sameText, type Verdict } from "./answer";
import type {
  LiveAct,
  LiveEnd,
  LiveHold,
  LivePeeks,
  LivePracticeFrom,
  TutorMoveBody,
} from "./contract";
import {
  type Act1,
  type Desk1,
  type Event1,
  eventOf,
  isViewOnly,
  isWriteSkip,
  isWriting,
  judge1,
} from "./desk";
import { packNow } from "./pack";
import { type ReceivedAct, type ReceivedTurn, Refused } from "./shape";
import type { Stage } from "./stage-schema";

// ── 본문의 꼴 ──

const INTEREST_MAX = 60;

/** 글로 받는 칸의 한도. 선생님이 내어 준 말도 누르면 이 칸으로 오므로, 넘는 말은 처음부터 내어 주지 않는다(live-schema 의 offersOf). */
export const TEXT_MAX = 300;

const written = z.string().trim().min(1).max(TEXT_MAX);

const seconds = z.number().nonnegative();

/** 뜻을 편 것. 기록에만 쓰므로 그 문장이 종이에 있는지는 보지 않고, 많아도 답을 거절하지 않고 앞의 것만 받는다. */
const PEEKS_MAX = 50;

const ID_MAX = 40;

const peek = z.object({
  deskId: z.string().max(ID_MAX),
  sentenceId: z.string().max(ID_MAX),
});

const at = {
  lessonId: z.string(),
  deskId: z.string(),
  turn: z.number(),
  clickedAt: z.number(),
  peeked: z
    .array(peek)
    .transform((all) => all.slice(0, PEEKS_MAX))
    .optional(),
};

const ActSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("answer"),
    answer: written,
    text: z.string().max(TEXT_MAX),
    seconds,
    ...at,
  }),
  z.object({ kind: z.literal("write"), text: written, seconds, ...at }),
  z.object({
    kind: z.literal("seen"),
    words: z.array(z.string().max(INTEREST_MAX)).max(100),
    seconds,
    ...at,
  }),
  z.object({
    kind: z.literal("talk"),
    text: written,
    isOffer: z.boolean().optional(),
    // 어느 카드에서 왔는지를 적는 데에만 쓰므로, 꼴이 어긋나도 아이의 말을 거절하지 않는다
    cardKo: written.optional().catch(undefined),
    ...at,
  }),
  z.object({ kind: z.literal("stuck"), ...at }),
  z.object({
    kind: z.literal("practice"),
    from: z.enum(["same", "new"]),
    ...at,
  }),
]) satisfies z.ZodType<LiveAct>;

/** 누를 때의 듣기 상태. 끝까지 난 토막은 읽으려던 토막보다 많을 수 없고, 소리가 끝까지 났으면(ended) 둘이 같다. */
const HeardSchema = z
  .object({
    parts: z.number().int().nonnegative(),
    played: z.number().int().nonnegative(),
    soundMs: z.number().nonnegative().nullable(),
    state: z.enum(["ended", "playing", "silent"]),
  })
  .refine(({ parts, played, state }) =>
    state === "ended" ? played === parts : played <= parts,
  ) satisfies z.ZodType<LiveAct["heard"]>;

/** 글 전체를 이어서 들은 만큼. 책상의 글과 문장 수가 맞는지는 수업이 본다(fitReadAll). */
const ReadAllSchema = z
  .object({
    parts: z.number().int().positive(),
    played: z.number().int().nonnegative(),
    withKo: z.literal(true).optional(),
    taught: z.number().int().nonnegative().optional(),
    isSkipped: z.literal(true).optional(),
  })
  .refine(
    ({ parts, played, taught = 0 }) => taught <= played && played <= parts,
  ) satisfies z.ZodType<LiveAct["readAll"]>;

const HoldSchema = z.object({
  lessonId: z.string(),
  turn: z.number(),
  round: z.number(),
}) satisfies z.ZodType<LiveHold>;

/** 한도를 넘는 것은 거절하지 않고 버린다. 하나 때문에 거절하면 화면이 들고 있는 나머지도 받지 못한다. 낱말 뜻이 아니면 문장이 있어야 한다. */
const PeeksSchema = z.object({
  lessonId: z.string(),
  peeks: z
    .array(
      z.object({
        deskId: z.string(),
        sentenceId: z.string(),
        word: z.string().optional(),
        afterTurn: z.number().optional(),
        // 참이 아닌 값은 버린다
        waiting: z.literal(true).optional().catch(undefined),
      }),
    )
    .transform((all) =>
      all
        .slice(0, PEEKS_MAX)
        .filter(
          ({ deskId, sentenceId, word }) =>
            [deskId, sentenceId, word ?? ""].every((t) => t.length <= ID_MAX) &&
            deskId !== "" &&
            (word ?? sentenceId).trim() !== "",
        ),
    ),
}) satisfies z.ZodType<LivePeeks>;

const EndSchema = z.object({
  lessonId: z.string(),
}) satisfies z.ZodType<LiveEnd>;

const reader =
  <T>(schema: z.ZodType<T>) =>
  (body: unknown): T => {
    const read = schema.safeParse(body);
    if (read.success) return read.data;
    const at = read.error.issues.map((i) => i.path.join(".") || "본문");
    throw new Refused(
      "bad",
      `보낸 값이 약속한 꼴이 아니다: ${[...new Set(at)].join(", ")}`,
    );
  };

const readBareAct = reader<LiveAct>(ActSchema);

/** 듣기 상태와 글 전체 듣기의 꼴이 어긋나면 입력을 거절하지 않고 그 칸만 뺀다. */
export function readAct(body: unknown): ReceivedAct {
  const input: ReceivedAct = readBareAct(body);
  const { heard, readAll } = body as { heard?: unknown; readAll?: unknown };
  if (heard !== undefined) {
    const read = HeardSchema.safeParse(heard);
    if (read.success) input.heard = read.data;
    else input.isHeardBroken = true;
  }
  if (readAll !== undefined) {
    const read = ReadAllSchema.safeParse(readAll);
    if (read.success) input.readAll = read.data;
    else input.isReadAllBroken = true;
  }
  return input;
}

/** 글 전체 듣기가 읽는 글: 이야기 종이이면 그 종이의 글이고, 그 밖의 책상이면 오늘 글이다(문제 종이의 입력에도 오늘 글의 값을 싣던 기록이 있다). */
export const readTextOf = ({ stage, story }: Pick<Desk1, "stage" | "story">) =>
  (stage.kind === "story" && story) || packNow().story;

/** 글 전체 듣기의 문장 수가 그 입력을 낸 책상의 글과 다르면 그 칸만 뺀다. */
export function fitReadAll(input: ReceivedAct, desk: Desk1): ReceivedAct {
  const { readAll, ...rest } = input;
  if (!readAll) return input;
  return readAll.parts === readTextOf(desk).sentences.length
    ? input
    : { ...rest, isReadAllBroken: true };
}

export const readPeeks = reader<LivePeeks>(PeeksSchema);
/** 화면이 누름마다 만드는 시도 id 의 한도. */
const ATTEMPT_MAX = 100;
const attemptId = z.string().trim().min(1).max(ATTEMPT_MAX);
const readTurnHead = reader(
  z.discriminatedUnion("kind", [
    z.object({ attemptId, kind: z.literal("act"), act: z.unknown() }),
    z.object({ attemptId, kind: z.literal("retry"), hold: HoldSchema }),
  ]),
);
export function readTurn(body: unknown): ReceivedTurn {
  const head = readTurnHead(body);
  return head.kind === "act" ? { ...head, act: readAct(head.act) } : head;
}
export const readMove = reader<TutorMoveBody>(
  z.discriminatedUnion("kind", [
    z.object({ kind: z.enum(["cancel", "skip"]), hold: HoldSchema }),
    z.object({ kind: z.literal("end"), end: EndSchema }),
  ]),
);

// ── 책상에 있는 글인가 ──

/** 대소문자와 구두점을 고르게 한 낱말들. 시안의 text.ts 와 같게 가른다. */
const wordsIn = (text: string) =>
  plainOf(text)
    .replace(/[.,!?;:"“”]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** 낱말이나 이어진 말이 글에 그대로 있는가. */
function isIn(words: string, text: string): boolean {
  const run = wordsIn(words);
  return (
    run.length > 0 &&
    ` ${wordsIn(text).join(" ")} `.includes(` ${run.join(" ")} `)
  );
}

/** 카드를 한 번씩만 써서(틀이 있으면 틀의 빈칸에 넣어) 만들 수 있는 문장인가. */
function isBuiltFrom(
  { frameEn, tiles }: NonNullable<Stage["build"]>,
  answer: string,
): boolean {
  const target = wordsIn(answer);
  const frame = frameEn?.split(/_{2,}/) ?? [];
  const [head = [], ...rest] = (frame.length > 1 ? frame : ["", ""]).map(
    wordsIn,
  );
  const isAt = (at: number, run: readonly string[]) =>
    run.every((word, i) => target[at + i] === word);
  /** 틀의 no 번째 조각 앞의 빈칸을 at 번째 낱말부터 남은 카드로 채운다. */
  const fill = (no: number, at: number, left: readonly string[][]): boolean => {
    const after = rest[no] ?? [];
    const next = at + after.length;
    const isLast = no === rest.length - 1;
    if (
      isAt(at, after) &&
      (isLast ? next === target.length : fill(no + 1, next, left))
    )
      return true;
    return left.some(
      (tile, i) =>
        isAt(at, tile) && fill(no, at + tile.length, left.toSpliced(i, 1)),
    );
  };
  const cards = tiles.map(wordsIn).filter((words) => words.length > 0);
  return target.length > 0 && isAt(0, head) && fill(0, head.length, cards);
}

/** 답 없이 넘기는 종이에 보이는 글. 낱말 뜻 목록의 말은 글에 바뀐 꼴로 나와도 그대로 넣는다. */
function shownOn({ stage, story }: Desk1): string[] {
  const onStory = story
    ? [
        story.title,
        ...story.sentences.map((s) => s.en),
        ...story.glossary.map((g) => g.en),
      ]
    : [];
  if (stage.kind === "write") return onStory;
  const { compare, note } = stage;
  return [
    ...onStory,
    ...(compare ? [compare.leftEn, compare.rightEn] : []),
    ...(note ? [...note.linesKo, ...note.examples.map((e) => e.en)] : []),
  ];
}

// ── 선생님에게 알리는 글 ──

/** 걸린 시간을 셋으로 나누는 기준(초). 재어 정한 값이 아니라 실험 값이다. */
const QUICK_UNDER_SECONDS = 8;

const LONG_FROM_SECONDS = 30;

/** 선생님에게는 초를 주지 않는다. 초를 주면 빠르기를 칭찬하는 말이 나왔다(판정 M5). */
function paceKo(seconds: number): string {
  const pace =
    seconds < QUICK_UNDER_SECONDS
      ? "빨리"
      : seconds < LONG_FROM_SECONDS
        ? "보통"
        : "오래";
  return `걸린 시간 ${pace}.`;
}

/** 활동마다 아이가 한 것과, 그것만으로 앱이 모르는 것. 까닭을 앞에서 말했을 수 있으므로 이 입력에 없다고만 적는다. 만든 문장은 그대로 사실이라 덧붙이지 않는다. */
const ANSWER_KO: Readonly<
  Record<
    Extract<Act1, { type: "answer" }>["kind"],
    { did: string; unknown: string }
  >
> = {
  find: {
    did: "find 에서 문장을 눌렀다",
    unknown: "이 입력에는 이 문장을 고른 까닭이 들어 있지 않다.",
  },
  choose: {
    did: "choose 에서 보기를 하나 골랐다",
    unknown: "이 입력에는 고른 까닭이 들어 있지 않다.",
  },
  compare: {
    did: "compare 에서 낱말을 하나 눌렀다",
    unknown: "이 입력에는 고른 까닭이 들어 있지 않다.",
  },
  build: { did: "build 에서 카드로 문장을 만들었다", unknown: "" },
};

/** 따옴표 안의 글이 문장 부호로 끝나면 마침표를 또 찍지 않는다. */
const quoted = (text: string) =>
  `"${text}"${/[.!?]$/.test(text.trim()) ? "" : "."}`;

/** 책상에 낸 답. 문장의 id 는 화면에 보이지 않으므로 적지 않는다(선생님이 아이에게 id 를 말하지 않게). */
function answerToldKo(
  { kind, text, verdict, seconds }: Extract<Act1, { type: "answer" }>,
  isMarkedDesk: boolean,
): string {
  const { did, unknown } = ANSWER_KO[kind];
  return [
    `${did}: ${quoted(text)}`,
    unknown,
    isMarkedDesk ? `앱의 판정: ${verdict === "right" ? "맞음" : "틀림"}.` : "",
    paceKo(seconds),
  ]
    .filter(Boolean)
    .join(" ");
}

type ReadAct = Extract<Act1, { type: "read" }>;

const lookedKo = (words: readonly string[]) =>
  words.length === 0
    ? ""
    : `낱말 ${words.map((w) => `"${w}"`).join(", ")}의 뜻을 눌러 보고 `;

function seenToldKo(
  { words, seconds }: ReadAct,
  desk: PassDesk,
  name: string,
): string {
  const meant =
    desk.stage.kind === "story" ? " 읽었거나 알아들었다는 뜻은 아니다." : "";
  return `${lookedKo(words)}'${name}' 단추를 눌러 다음으로 넘어가자고 했다.${meant} 글을 읽었는지, 어디까지 봤는지는 앱이 모른다. ${paceKo(seconds)}`;
}

// ── 책상에 맞추기 ──

/** 앱이 맞음 · 틀림을 표시하는 활동인가: 준비된 choose 와 find. */
export const isMarked = ({ stage, isMade }: Desk1) =>
  !isMade && (stage.kind === "choose" || stage.kind === "find");

/** 추가 연습의 새 글 종이인가(13절 C333). */
export const isNewPaper = (id: string | undefined): boolean =>
  packNow().newStories.some(({ paper }) => paper.id === id);

type PassDesk = Pick<Desk1, "stage" | "done">;

/** 앱이 읽어 주던 글을 듣다가 멈춘 아이가 남은 문장을 듣지 않고 넘어가는 단추. */
export const SKIP_NAME_KO = "문제 풀래요";

/** 답 없이 넘기는 단추의 이름. 쪽지와 답을 정하지 않는 견주기는 '다 봤어요', 아직 적지 않은 쓰기 종이는 '넘어갈래요', 이야기 종이와 이미 답한 활동의 종이는 '계속해요'다. */
export const passNameOf = (desk: PassDesk) => {
  if (isWriting(desk) && !desk.done) return "넘어갈래요";
  return isViewOnly(desk.stage) && desk.stage.kind !== "story"
    ? "다 봤어요"
    : "계속해요";
};

/** 아이가 그 책상에서 정말 누른 넘기는 단추의 이름. */
export const pressedNameOf = (
  desk: PassDesk,
  { kind, readAll }: { kind: LiveAct["kind"]; readAll?: LiveAct["readAll"] },
) => (kind === "seen" && readAll?.isSkipped ? SKIP_NAME_KO : passNameOf(desk));

/**
 * 아이가 답을 내지 않고 넘길 수 있는 책상인가(LiveDesk.canPass). 보기만 하는 활동이거나, 글로 쓰는 종이이거나(읽기 수업의 필수 통과 과제가 아니다, 13절 C325), 이미 답했고 그 활동에 가장 나중에 낸 답이 틀림 표시를 받지 않았을 때다.
 * 넘긴 것은 답이 아니라서(event.did 가 거짓) 가장 나중에 낸 답을 바꾸지 않는다.
 */
export const canPassOn = (
  { id, stage, done }: Pick<Desk1, "id" | "stage" | "done">,
  steps: readonly {
    desk: Pick<Desk1, "id">;
    event: Pick<Event1, "did">;
    mark: Verdict | null;
  }[],
): boolean =>
  isViewOnly(stage) ||
  isWriting({ stage }) ||
  (done &&
    steps.findLast((s) => s.desk.id === id && s.event.did)?.mark !== "wrong");

/** 막혔는지를 볼 때 쓰는 걸음의 칸. */
type MissStep = {
  desk: Pick<Desk1, "id" | "done">;
  event: Pick<Event1, "did">;
  input: { kind: LiveAct["kind"] };
  mark?: Verdict | null;
};

/**
 * 이 걸음들 뒤에 아직 맞히지 못하고 막혀 있는 활동인가: 가장 나중에 낸 답이 틀렸거나, 답을 맞히지 않고 '모르겠어요'를 눌렀다.
 * 맞힌 채 책상에 남은 활동에서 모르겠다고 한 것은 막힌 것이 아니다. 준비된 문항의 id 에만 쓴다.
 */
export const isMissedIn = (id: string, steps: readonly MissStep[]): boolean =>
  steps.reduce((isMissed, { desk, event, input, mark }) => {
    if (desk.id !== id) return isMissed;
    if (event.did) return mark === "wrong";
    return isMissed || (input.kind === "stuck" && !desk.done);
  }, false);

/**
 * 막힌 채인 준비된 활동인가(13절 C350). 맞힐 때까지 마친 것으로 보지 않아, 앱이 책상에 그대로 두거나 지켰다가 다시 놓는다.
 */
export const isUnsolved = (desk: Desk1, steps: readonly MissStep[]): boolean =>
  isMarked(desk) && isMissedIn(desk.id, steps);

/** 막힌 활동에 가장 나중에 낸 답이 틀린 것인가. 답은 내지 않고 모르겠다고만 했으면 거짓이다. */
export const isLeftWrong = (desk: Desk1, steps: readonly MissStep[]): boolean =>
  isUnsolved(desk, steps) &&
  steps.findLast((s) => s.desk.id === desk.id && s.event.did)?.mark === "wrong";

/** 아이가 방금 막혀, 선생님이 무엇을 올리든 앱이 그 활동을 책상에 그대로 두는 차례인가. */
export const isStuckOn = (
  steps: readonly MissStep[],
  now: MissStep & { desk: Desk1 },
): boolean =>
  (now.event.did || now.input.kind === "stuck") &&
  isUnsolved(now.desk, [...steps, now]);

/** 고르는 종이에 적힌 추가 연습의 이름. */
export const practiceKo = (from: LivePracticeFrom): string =>
  packNow().practiceKo[from];

export type LiveEvent = {
  event: Event1;
  mark: Verdict | null;
  /** 입력이 나온 자리(대괄호 안의 글). */
  placeKo: string;
  /** 기록에 적는, 아이가 한 것(자리를 뺀 글). 문장의 id 와 걸린 초가 든다. 선생님에게 보내는 글(event.textKo)에는 들지 않는다. */
  didKo: string;
};

/** 책상에 낸 답. 고를 수 없는 답이면 받지 않는다. */
function answerOn(
  { stage, story }: Desk1,
  { answer, seconds }: Extract<LiveAct, { kind: "answer" }>,
): Extract<Act1, { type: "answer" }> {
  const verdict = judge1(stage, answer);
  const { kind } = stage;
  if (
    verdict === null ||
    kind === "write" ||
    kind === "story" ||
    kind === "note" ||
    kind === "speak"
  )
    throw new Refused("bad", "지금 책상의 활동은 답을 내는 활동이 아니다");
  const sentence = story?.sentences.find((s) => sameText(s.id, answer));
  const { choose, build, compare } = stage;
  const isThere = {
    find: () => sentence !== undefined,
    choose: () => choose?.options.some((o) => sameText(o, answer)),
    build: () => build && isBuiltFrom(build, answer),
    compare: () =>
      compare &&
      [compare.leftEn, compare.rightEn].some((en) => isIn(answer, en)),
  }[kind];
  if (!isThere()) throw new Refused("bad", "지금 책상의 활동에 없는 답이다");
  const text = kind === "find" ? (sentence?.en ?? answer) : answer;
  return {
    type: "answer",
    kind,
    answer,
    text,
    verdict,
    seconds: Math.round(seconds),
  };
}

/** 사람의 입력 하나를 선생님에게 보내는 글과 사건으로. steps 는 지금까지의 걸음이다(답 없이 넘길 수 있는지 볼 때 쓴다). */
export function eventOfLive(
  desk: Desk1,
  input: LiveAct,
  steps: Parameters<typeof canPassOn>[1] = [],
): LiveEvent {
  const { stage } = desk;
  const on = `책상의 활동 ${desk.id}(${stage.kind})`;
  const wrote = (text: string) => `아이가 이렇게 썼다: "${text}"`;
  const made = (
    placeKo: string,
    act: Act1,
    did: boolean,
    didKo: string,
    toldKo: string = didKo,
  ): LiveEvent => ({
    event: { act, did, textKo: `[입력의 자리: ${placeKo}] ${toldKo}` },
    mark: act.type === "answer" && isMarked(desk) ? act.verdict : null,
    placeKo,
    didKo,
  });
  switch (input.kind) {
    case "answer": {
      const act = answerOn(desk, input);
      const { textKo } = eventOf(act, isMarked(desk));
      const toldKo = answerToldKo(act, isMarked(desk));
      return made(`${on}에 낸 답`, act, true, textKo, toldKo);
    }
    case "write":
      if (stage.kind !== "write")
        throw new Refused("bad", "지금 책상의 활동은 글로 쓰는 활동이 아니다");
      return made(
        `${on}에 쓴 글. 물음: "${stage.write.promptKo}"`,
        { type: "wrote", text: input.text },
        true,
        wrote(input.text),
      );
    case "seen": {
      if (!canPassOn(desk, steps))
        throw new Refused(
          "bad",
          "지금 책상의 활동은 아직 답하지 않았거나 마지막 답이 틀려서, 답 없이 넘길 수 없다",
        );
      const shown = shownOn(desk);
      if (!input.words.every((word) => shown.some((text) => isIn(word, text))))
        throw new Refused("bad", "지금 책상의 종이에 보이지 않는 낱말이다");
      const act = {
        type: "read",
        kind: stage.kind,
        words: input.words,
        seconds: Math.round(input.seconds),
      } as const;
      const name = pressedNameOf(desk, input);
      const place = `${on}에서 '${name}'를 누름`;
      const did = `${stage.kind} 에서 ${lookedKo(act.words)}'${name}'를 눌렀다. 걸린 시간 ${act.seconds}초.`;
      if (isViewOnly(stage))
        return made(place, act, true, did, seenToldKo(act, desk, name));
      // 답이 아니라서 한 활동으로 세지 않는다. 적지 않은 것은 틀림도 모름도 아니다
      if (isWriteSkip({ desk, event: { act } }))
        return made(
          `쓰기 종이에서 적지 않고 '${name}'를 누름. ${on}`,
          act,
          false,
          `${did} 적은 글은 없다.`,
          `아이가 ${lookedKo(act.words)}아무것도 적지 않고 다음으로 넘어가자고 했다. 적지 않고 넘겨도 되는 종이라 못한 것으로 세지 않는다. 적지 않은 까닭은 앱이 모른다.`,
        );
      // 이미 답한 활동을 한 번 더 한 것이 아니다. 답도 틀림도 모름도 아니라서 어느 셈에도 들지 않는다
      return made(
        `${place}. 이 활동의 답은 앞에서 이미 냈다`,
        act,
        false,
        `${did} 답을 더 내지 않았다.`,
        `아이가 ${lookedKo(act.words)}답을 더 내지 않고 다음으로 넘어가자고 했다. 알아들었다는 뜻은 아니다.`,
      );
    }
    case "talk":
      if (input.isOffer)
        return made(
          `선생님이 내어 준 말 가운데 하나를 누름. 지금 ${on}에 낸 답이 아니다`,
          { type: "said", text: input.text },
          false,
          `아이가 이 말을 눌러 보냈다: "${input.text}"`,
        );
      return made(
        `'질문하기' 칸. 지금 ${on}에 낸 답이 아니다`,
        { type: "said", text: input.text },
        false,
        wrote(input.text),
      );
    case "stuck":
      return made(
        `'모르겠어요' 단추. ${on}을 하다가 눌렀다`,
        { type: "stuck", text: "모르겠어요" },
        false,
        "아이가 모르겠다고 했다.",
      );
    case "practice":
      // 고를 수 있는 때인지는 수업이 먼저 본다(engine 의 acceptedOf). 책상의 활동에 낸 답도, 아이가 쓴 말도 아니다
      return made(
        `마친 뒤에 고르는 종이. 지금 ${on}에 낸 답이 아니다`,
        { type: "said", text: "" },
        false,
        `아이가 '문제 더 풀래요'를 누르고 '${practiceKo(input.from)}'를 골랐다.`,
      );
  }
}

/**
 * '질문하기'에 쓴 말을 선생님이 읽은 대로 기록의 사건으로 바꾼다. 물음은 물음으로, 모른다는 말은 모름으로 세고 그 밖은 그대로다.
 * 선생님에게 보낸 글은 바꾸지 않는다. 앱은 물음인지를 스스로 어림하지 않는다.
 */
export function readTalkAs(event: Event1, signal: string): Event1 {
  const { act } = event;
  if (act.type !== "said") return event;
  const { text } = act;
  if (signal === "question") return { ...event, act: { type: "asked", text } };
  if (signal === "dont_know") return { ...event, act: { type: "stuck", text } };
  return event;
}
