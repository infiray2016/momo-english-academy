// 선생님의 응답 가운데 말과 활동(책상에 놓는 종이)의 규격. 앱이 읽는 꼴로 바꾸고, 놓을 수 없는 활동을 가려낸다.
import { z } from "zod";

export const STAGE_KINDS = [
  "story",
  "find",
  "choose",
  "build",
  "compare",
  "speak",
  "note",
] as const;

type StageKind = (typeof STAGE_KINDS)[number];

// ── 보내는 규격 ──

const pair = z.object({ en: z.string(), ko: z.string() });

const storySchema = z.object({
  title: z.string(),
  sentences: z.array(
    z.object({ id: z.string(), en: z.string(), ko: z.string() }),
  ),
  glossary: z.array(pair),
});

const wireStageOf = <const K extends readonly [string, ...string[]]>(
  kinds: K,
) =>
  z.object({
    kind: z.enum(kinds),
    taskKo: z.string(),
    story: storySchema,
    bodyJson: z.string(),
  });

const wireSay = z.array(z.object({ ko: z.string(), en: z.string() }));

const planSchema = z.object({
  goalKo: z.string(),
  hookKo: z.string(),
  steps: z.array(z.object({ aimKo: z.string(), kind: z.enum(STAGE_KINDS) })),
  easierKo: z.string(),
  harderKo: z.string(),
});

const readSchema = z.object({
  signal: z.enum([
    "correct",
    "wrong",
    "dont_know",
    "question",
    "chat",
    "other",
  ]),
  guessKo: z.string(),
  confidence: z.enum(["low", "mid", "high"]),
});

const moveSchema = z.object({ nameKo: z.string(), whyKo: z.string() });

const CheckSchema = z.object({
  solved: z.array(
    z.object({
      itemId: z.string(),
      answer: z.string(),
      ambiguous: z.boolean(),
      noteKo: z.string(),
    }),
  ),
  wrongLines: z.array(
    z.object({ lineId: z.string(), problemKo: z.string(), fixKo: z.string() }),
  ),
});

/** API 에 보내는 규격. null 을 허용하는 칸은 두지 않는다('없음'은 빈 글과 빈 목록이다). */
export const WIRE_SCHEMAS = {
  prep: z.object({
    plan: planSchema,
    materials: z.array(
      z.object({ id: z.string(), stage: wireStageOf(STAGE_KINDS) }),
    ),
    opening: z.object({ say: wireSay, useMaterial: z.string() }),
  }),
  turn: z.object({
    read: readSchema,
    move: moveSchema,
    say: wireSay,
    useMaterial: z.string(),
    stage: wireStageOf(["none", ...STAGE_KINDS]),
    point: z.object({ sentenceId: z.string(), word: z.string() }),
    done: z.boolean(),
  }),
  check: CheckSchema,
} as const;

type WirePrep = z.infer<typeof WIRE_SCHEMAS.prep>;

export type WireStage = WirePrep["materials"][number]["stage"];

// ── bodyJson 의 내용 ──

const orNull = (text: string | null | undefined) =>
  text === undefined || text === "" ? null : text;

/** 빠져도 되는 글 칸. 빠졌거나 빈 글이면 null 이다. */
const optionalText = z.string().nullish().transform(orNull);

/** 빠져도 되는 목록. */
const optionalList = z
  .array(z.string())
  .nullish()
  .transform((list) => list ?? []);

/** 종류별 내용. 여기에 없는 칸은 버리고, 빠지면 안 되는 칸이 빠지면 어긋남이다. */
const BODY_SCHEMAS = {
  find: z.object({ questionKo: z.string(), answerId: z.string() }),
  choose: z.object({
    stemEn: optionalText,
    stemKo: z.string(),
    options: z.array(z.string()),
    answer: z.string(),
  }),
  build: z.object({
    frameEn: optionalText,
    tiles: z.array(z.string()),
    answerEn: z.string(),
    alsoOk: optionalList,
  }),
  compare: z.object({
    leftEn: z.string(),
    leftKo: z.string(),
    rightEn: z.string(),
    rightKo: z.string(),
    focus: z.array(z.string()),
    askKo: optionalText,
    answerWord: optionalText,
  }),
  speak: z.object({
    mode: z.enum(["repeat", "answer", "readAloud"]),
    modelEn: optionalText,
    questionEn: optionalText,
    questionKo: optionalText,
    chunks: optionalList,
  }),
  note: z.object({ linesKo: z.array(z.string()), examples: z.array(pair) }),
} as const;

type BodyKind = keyof typeof BODY_SCHEMAS;

// ── 도구가 쓰는 꼴 ──

export type Story = z.infer<typeof storySchema>;

export type Stage = {
  kind: StageKind;
  taskKo: string | null;
  story: Story | null;
} & { [K in BodyKind]: z.infer<(typeof BODY_SCHEMAS)[K]> | null };

export type SayLine = { ko: string; en: string | null };

export type TurnOutput = {
  read: z.infer<typeof readSchema>;
  move: z.infer<typeof moveSchema>;
  say: SayLine[];
  useMaterial: string | null;
  stage: Stage | null;
  point: { sentenceId: string | null; word: string | null } | null;
  done: boolean;
};

/** 종류에 맞는 칸이 채워져 책상에 올릴 수 있는 활동인가. */
const isPlaceable = (stage: Stage) => stage[stage.kind] !== null;

// ── 받은 글을 도구의 꼴로 ──

export type Parsed<T> =
  /** 규격을 통과했다. issues 는 통과를 막지 않는 어긋남(올리지 않을 준비물의 내용)이다. */
  | { ok: true; value: T; issues: string[] }
  | { ok: false; value: unknown; issues: string[] };

const problemsOf = (error: z.ZodError) =>
  error.issues.map((i) =>
    [i.path.join("."), i.message].filter((s) => s !== "").join(": "),
  );

const NOT_JSON = "JSON 으로 읽히지 않는다";

function jsonOf(text: string): { value: unknown } | null {
  try {
    return { value: JSON.parse(text) };
  } catch {
    return null;
  }
}

/** bodyJson 의 글에서 그 종류의 칸을 읽는다. 읽지 못하면 칸은 null 이고 까닭을 적는다. */
function bodyOf<K extends BodyKind>(
  kind: K,
  text: string,
): { slot: Stage[K]; problems: string[] } {
  const json = jsonOf(text);
  if (json === null) return { slot: null, problems: [NOT_JSON] };
  const { value } = json;
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return { slot: null, problems: ["JSON 객체가 아니다"] };
  const parsed = BODY_SCHEMAS[kind].safeParse(value);
  return parsed.success
    ? { slot: parsed.data as Stage[K], problems: [] }
    : { slot: null, problems: problemsOf(parsed.error) };
}

/** 보내는 규격의 활동을 도구의 활동으로. at 은 어긋남에 적을 자리다. */
function stageOf(
  { taskKo, story, bodyJson }: WireStage,
  kind: StageKind,
  at: string,
): { stage: Stage; issues: string[] } {
  const hasStory = story.title !== "" || story.sentences.length > 0;
  const stage: Stage = {
    kind,
    taskKo: orNull(taskKo),
    story: hasStory ? story : null,
    find: null,
    choose: null,
    build: null,
    compare: null,
    speak: null,
    note: null,
  };
  if (kind === "story") return { stage, issues: [] };
  const { slot, problems } = bodyOf(kind, bodyJson);
  return {
    stage: { ...stage, [kind]: slot },
    issues: problems.map((p) => `${at} 의 bodyJson(${kind}): ${p}`),
  };
}

const sayOf = (say: WirePrep["opening"]["say"]): SayLine[] =>
  say.map(({ ko, en }) => ({ ko, en: orNull(en) }));

function parseWith<W, T>(
  schema: z.ZodType<W>,
  text: string,
  convert: (wire: W) => Parsed<T>,
): Parsed<T> {
  const json = jsonOf(text);
  if (json === null) return { ok: false, value: null, issues: [NOT_JSON] };
  const parsed = schema.safeParse(json.value);
  return parsed.success
    ? convert(parsed.data)
    : { ok: false, value: json.value, issues: problemsOf(parsed.error) };
}

export const parseTurn = (text: string): Parsed<TurnOutput> =>
  parseWith(WIRE_SCHEMAS.turn, text, (wire) => {
    const { kind } = wire.stage;
    const made =
      kind === "none" ? null : stageOf({ ...wire.stage, kind }, kind, "stage");
    const sentenceId = orNull(wire.point.sentenceId);
    const word = orNull(wire.point.word);
    const value: TurnOutput = {
      read: wire.read,
      move: wire.move,
      say: sayOf(wire.say),
      useMaterial: orNull(wire.useMaterial),
      stage: made?.stage ?? null,
      point: sentenceId === null && word === null ? null : { sentenceId, word },
      done: wire.done,
    };
    const issues = made?.issues ?? [];
    if (made === null || isPlaceable(made.stage))
      return { ok: true, value, issues };
    issues.push(`stage.${kind}: ${kind} 활동에 ${kind} 칸이 없다`);
    return { ok: false, value, issues };
  });
