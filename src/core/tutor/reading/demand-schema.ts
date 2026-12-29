// 물음이 아이에게 시키는 일의 수준(demand)과 도움의 종류. 말과 활동의 규격(stage-schema)에 이 둘을 더한다.

import { z } from "zod";
import {
  type Parsed,
  parseTurn,
  type TurnOutput,
  WIRE_SCHEMAS,
  type WireStage,
} from "./stage-schema";

const HELPS = [
  "none",
  "reread",
  "word_meaning",
  "compare_sentences",
  "narrow",
  "show_answer_next",
] as const;

export type Help = (typeof HELPS)[number];

export const HELP_KO: Readonly<Record<Help, string>> = {
  none: "없음",
  reread: "다시 읽어 주기",
  word_meaning: "낱말 뜻",
  compare_sentences: "두 문장 견주기",
  narrow: "범위 좁히기",
  show_answer_next: "답을 보여 주고 다른 문항으로",
};

const DEMANDS = ["word", "sentence", "reason", "infer"] as const;

const DemandSchema = z.object({ demand: z.enum(DEMANDS) });

export type Demand = (typeof DEMANDS)[number];

export const DEMAND_KO: Readonly<Record<Demand, string>> = {
  word: "낱말 찾기",
  sentence: "문장 찾기",
  reason: "까닭 말하기",
  infer: "미루어 알기",
};

const { plan, materials, opening } = WIRE_SCHEMAS.prep.shape;

const { read, move, say, useMaterial, stage, point, done } =
  WIRE_SCHEMAS.turn.shape;

/** API 에 보내는 규격. */
export const WIRE2 = {
  prep: z.object({ plan: plan.omit({ goalKo: true }), materials, opening }),
  turn: z.object({
    read,
    move,
    help: z.enum(HELPS),
    say,
    useMaterial,
    stage,
    point,
    done,
  }),
} as const;

export type Turn2 = TurnOutput & {
  help: Help;
  /** 새로 만든 활동이 find 일 때의 요구 수준. */
  demand: Demand | null;
};

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function readWire<W>(schema: z.ZodType<W>, text: string): Parsed<W> {
  const json = jsonOf(text);
  if (json === undefined)
    return { ok: false, value: null, issues: ["JSON 으로 읽히지 않는다"] };
  const parsed = schema.safeParse(json);
  return parsed.success
    ? { ok: true, value: parsed.data, issues: [] }
    : {
        ok: false,
        value: json,
        issues: parsed.error.issues.map(
          (i) => `${i.path.join(".")}: ${i.message}`,
        ),
      };
}

const demandOf = ({ bodyJson }: Pick<WireStage, "bodyJson">): Demand | null =>
  DemandSchema.safeParse(jsonOf(bodyJson)).data?.demand ?? null;

const demandIssue = (id: string) =>
  `${id} 의 요구 수준(demand)이 없거나 모르는 값이다`;

export function parseTurn2(text: string): Parsed<Turn2> {
  const wire = readWire(WIRE2.turn, text);
  if (!wire.ok) return wire;
  const inner = parseTurn(JSON.stringify(wire.value));
  if (!inner.ok) return inner;
  const isFind = wire.value.stage.kind === "find";
  const demand = isFind ? demandOf(wire.value.stage) : null;
  return {
    ok: true,
    value: { ...inner.value, help: wire.value.help, demand },
    issues: [
      ...inner.issues,
      ...(isFind && demand === null ? [demandIssue("stage")] : []),
    ],
  };
}
