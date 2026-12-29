// 응답의 뼈대(읽음 · 방법 · 도움 · 활동 · 짚기 · 마침)의 규격. 활동의 갈래와 쓰기 종이를 더한다.

import { z } from "zod";
import { parseTurn2, type Turn2, WIRE2 } from "./demand-schema";
import { type Parsed, STAGE_KINDS, type Stage } from "./stage-schema";
import type { Category } from "./words";

const WIRE_KINDS = ["none", ...STAGE_KINDS, "write"] as const;

/** 활동이 아이에게 시키는 일의 갈래. 준비된 활동은 재료에, 수업 도중에 만든 활동은 선생님의 응답에 적힌다. */
const CategorySchema = z.enum([
  "comprehension",
  "word",
  "grammar",
  "other",
] satisfies Category[]);

/** 아이가 자기 말로 글을 쓰는 종이. 맞고 틀림의 정답 칸이 없다. */
type WriteStage = {
  kind: "write";
  taskKo: string | null;
  write: { promptKo: string };
};

export type Stage1 = Stage | WriteStage;

const { read, move, help, useMaterial, stage, point, done } = WIRE2.turn.shape;

const { taskKo, story, bodyJson } = stage.shape;

/** API 에 보내는 규격. */
export const WIRE_TURN1 = z.object({
  read,
  move,
  help,
  say: z.array(
    z.object({
      ko: z
        .string()
        .describe(
          "en 을 채운 줄이면 그 영어 문장의 우리말 뜻만 적는다. en 이 빈 글인 줄이면 아이에게 하는 한국어 말을 적는다. 영어 문장에 대한 설명은 en 이 빈 글인 다른 줄에 적는다",
        ),
      en: z
        .string()
        .describe("들려주는 영어 문장. 한국어로만 말하는 줄이면 빈 글"),
    }),
  ),
  useMaterial,
  stage: z.object({
    kind: z.enum(WIRE_KINDS),
    category: CategorySchema.describe(
      "새로 만든 활동이 아이에게 시키는 일의 갈래",
    ),
    taskKo,
    story,
    bodyJson,
  }),
  point,
  done,
});

/** 받은 글을 읽는 규격. 갈래가 빠졌거나 모르는 값이어도 응답을 버리지 않게 따로 읽는다. */
const READ_TURN1 = WIRE_TURN1.extend({
  stage: WIRE_TURN1.shape.stage.omit({ category: true }),
});

const CategoryIn = z.object({ stage: z.object({ category: CategorySchema }) });

export type Turn1 = Omit<Turn2, "stage"> & {
  stage: Stage1 | null;
  /** 새로 만든 활동의 갈래. 선생님이 적지 않았으면 other 다. */
  category: Category;
};

const WriteBody = z.object({ promptKo: z.string().min(1) });

const NO_STAGE = {
  kind: "none",
  taskKo: "",
  story: { title: "", sentences: [], glossary: [] },
  bodyJson: "",
} as const;

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const problemsOf = (error: z.ZodError) =>
  error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);

/** 받은 글을 도구의 꼴로 바꾼다. ok 가 거짓이면 규격에 맞지 않는 응답이다. */
export function parseTurn1(text: string): Parsed<Turn1> {
  const turn = parseStage(text);
  if (!turn.ok) return turn;
  const given = CategoryIn.safeParse(jsonOf(text)).data?.stage.category;
  const isMissing = turn.value.stage !== null && given === undefined;
  return {
    ok: true,
    value: { ...turn.value, category: given ?? "other" },
    issues: [
      ...turn.issues,
      ...(isMissing
        ? ["stage 의 갈래(category)가 없거나 모르는 값이라 '그 밖'으로 센다"]
        : []),
    ],
  };
}

function parseStage(text: string): Parsed<Omit<Turn1, "category">> {
  const json = jsonOf(text);
  if (json === undefined)
    return { ok: false, value: null, issues: ["JSON 으로 읽히지 않는다"] };
  const wire = READ_TURN1.safeParse(json);
  if (!wire.success)
    return { ok: false, value: json, issues: problemsOf(wire.error) };
  const { stage } = wire.data;
  if (stage.kind !== "write") return parseTurn2(text);
  const rest = parseTurn2(JSON.stringify({ ...wire.data, stage: NO_STAGE }));
  if (!rest.ok) return rest;
  const body = WriteBody.safeParse(jsonOf(stage.bodyJson));
  if (!body.success)
    return {
      ok: false,
      value: json,
      issues: problemsOf(body.error).map((p) => `stage.bodyJson(write) ${p}`),
    };
  return {
    ok: true,
    value: {
      ...rest.value,
      stage: {
        kind: "write",
        taskKo: stage.taskKo === "" ? null : stage.taskKo,
        write: body.data,
      },
    },
    issues: rest.issues,
  };
}
