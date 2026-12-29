// Claude 에 보내는 출력 규격(WIRE_LIVE)과, 받은 글을 앱이 쓰는 꼴로 읽는 parseLive.

import { z } from "zod";
import type { LiveSay } from "./contract";
import { TEXT_MAX } from "./input";
import { liveSayOf, type SaidLine, sayLinesOf } from "./say";
import type { Parsed } from "./stage-schema";
import { parseTurn1, type Turn1, WIRE_TURN1 } from "./turn-schema";

/** 하던 활동을 어떻게 할지. 뜻은 안내문(system.md)의 '하던 활동' 절과 같다. */
const KeptSchema = z.object({
  decision: z.enum(["none", "return", "later", "let_go"]),
  whyKo: z
    .string()
    .describe("later 와 let_go 의 까닭 한 문장. 그 밖에는 빈 글"),
});

export type Kept = z.infer<typeof KeptSchema>;

/** 답이 든 문장의 id. 비었거나 글이 아니면 적지 않은 것이다. */
const SentenceIdIn = z.string().trim().min(1).nullable().catch(null);

const { say: _, stage, ...others } = WIRE_TURN1.shape;

/** API 에 보내는 규격. */
export const WIRE_LIVE = z.object({
  say: z.array(
    z.object({ talkKo: z.string(), en: z.string(), meaningKo: z.string() }),
  ),
  offers: z
    .array(z.string())
    .describe(
      "아이가 한 번 눌러 네게 보낼 수 있는 말 0 ~ 3개. 아이의 말투로 짧게 적는다. 없으면 빈 목록",
    ),
  read: others.read,
  move: others.move,
  help: others.help,
  useMaterial: others.useMaterial,
  stage: stage.extend({
    // 쓰기 종이는 읽기 수업에서 꺼 두었다(13절 C336). 받는 쪽(READ_LIVE)은 그대로 읽으므로, 여기에서 빼지 않으면 다시 켜진다
    kind: stage.shape.kind.exclude(["speak", "write"]),
    answerSentenceId: z
      .string()
      .nullable()
      .describe(
        "글의 내용을 묻는 choose 의 답을 알 수 있는 문장의 id. 없으면 null",
      ),
  }),
  point: others.point,
  done: others.done,
  kept: KeptSchema.describe("앱이 지키는 하던 활동을 어떻게 할지"),
  isCheck: z
    .boolean()
    .describe(
      "이번에 올린 활동이 읽기 확인의 물음이면 true. 가르치며 해 보게 하는 활동이거나 활동을 올리지 않았으면 false",
    ),
  askExamples: z
    .array(z.string())
    .describe(
      "마친 뒤에 아이가 네게 물어볼 만한 말 3 ~ 5개. done 을 내는 차례와 맺은 뒤의 질문에 답하는 차례에만 적고, 그 밖에는 빈 목록",
    ),
});

export type WireLive = z.infer<typeof WIRE_LIVE>;

/** 받은 글을 읽는 규격. 갈래가 빠졌거나 모르는 값인 것은 지난 읽기 함수가 '그 밖'으로 세고 적는다. 하던 활동 · 답이 든 문장 · 읽기 확인 · 질문 예시의 칸이 어긋나도 응답을 버리지 않는다. */
const READ_LIVE = WIRE_LIVE.extend({
  kept: z.unknown().optional(),
  offers: z.unknown().optional(),
  isCheck: z.unknown().optional(),
  askExamples: z.unknown().optional(),
  stage: WIRE_LIVE.shape.stage.extend({
    kind: stage.shape.kind.exclude(["speak"]),
    category: z.unknown(),
    answerSentenceId: z.unknown().optional(),
  }),
});

/** say 는 셈에 넘기는 꼴, live 는 화면에 주는 꼴, lines 는 선생님이 적은 그대로다. */
export type LiveTurn = Turn1 & {
  lines: SaidLine[];
  live: LiveSay[];
  kept: Kept;
  /** 아이가 눌러 보낼 수 있게 내어 준 말. 글이 아닌 것 · 빈 글 · 겹치는 말 · 글 칸의 한도를 넘는 말을 빼고 앞에서 OFFERS_MAX 개까지 남긴 것이다. */
  offers: string[];
  /** 새로 만든 choose 의 답을 알 수 있는 문장의 id. 도움의 셈에만 쓴다. */
  answerSentenceId: string | null;
  /** 이번에 올린 활동이 읽기 확인의 물음인가(선생님이 적은 대로). */
  isCheck: boolean;
  /** 마친 뒤에 아이가 물어볼 만한 말. offers 와 같은 방식으로 다듬고 앞에서 ASKS_MAX 개까지 남긴 것이다. */
  askExamples: string[];
};

/** 한 차례에 화면에 보이는 내어 준 말의 수(실험 값). */
export const OFFERS_MAX = 3;

/** 마친 뒤에 보이는 질문 예시의 수(실험 값, 13절 C333). */
export const ASKS_MIN = 3;

export const ASKS_MAX = 5;

/** 아이의 말로 보낼 수 있는 글만 앞에서 max 개까지 남긴다. */
function sendableOf(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const kept = new Set<string>();
  for (const one of raw) {
    const text = typeof one === "string" ? one.trim() : "";
    if (text !== "" && text.length <= TEXT_MAX) kept.add(text);
  }
  return [...kept].slice(0, max);
}

/** 내어 준 말을 다듬는다: 글이 아닌 것과 빈 글, 겹치는 말, 눌러도 받을 수 없게 긴 말(TEXT_MAX 를 넘는 것)을 빼고 앞에서 OFFERS_MAX 개까지만 남긴다. 칸이 없으면 빈 목록이다. */
export const offersOf = (raw: unknown): string[] => sendableOf(raw, OFFERS_MAX);

/** 질문 예시를 내어 준 말과 같은 방식으로 다듬고 앞에서 ASKS_MAX 개까지만 남긴다. ASKS_MIN 보다 적어도 그대로 둔다(모자란 것을 채우는 일은 쓰는 쪽이 한다). */
export const asksOf = (raw: unknown): string[] => sendableOf(raw, ASKS_MAX);

/** 받은 글을 도구의 꼴로 바꾼다. ok 가 거짓이면 규격에 맞지 않는 응답이다. */
export function parseLive(text: string): Parsed<LiveTurn> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, value: null, issues: ["JSON 으로 읽히지 않는다"] };
  }
  const wire = READ_LIVE.safeParse(json);
  if (!wire.success)
    return {
      ok: false,
      value: json,
      issues: wire.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    };
  const lines = wire.data.say;
  const live = liveSayOf(lines);
  const say = sayLinesOf(live).map(({ ko, en }) => ({ ko, en: en ?? "" }));
  const turn = parseTurn1(JSON.stringify({ ...wire.data, say }));
  if (!turn.ok) return { ...turn, value: json };
  const has = (text: string) => text.trim() !== "";
  const kept = KeptSchema.safeParse(wire.data.kept);
  const offers = offersOf(wire.data.offers);
  const { isCheck, askExamples: asked } = wire.data;
  const askExamples = asksOf(asked);
  const oddities = [
    !kept.success &&
      "하던 활동의 칸(kept)이 없거나 모르는 값이라 '정한 것 없음'으로 읽었다",
    lines.some((l) => !has(l.en) && has(l.meaningKo)) &&
      "say 에 영어 문장 없이 뜻만 적은 줄이 있어 그 뜻을 보이지 않았다",
    lines.some((l) => has(l.en) && !has(l.meaningKo)) &&
      "say 에 영어 문장은 있는데 뜻이 빈 줄이 있다",
    live.length === 0 && "say 에 아이에게 보일 말이 하나도 없다",
    Array.isArray(wire.data.offers) &&
      wire.data.offers.length > offers.length &&
      "내어 준 말(offers)에서 빈 글이나 겹치는 말, 너무 긴 말, 셋을 넘는 것을 뺐다",
    isCheck !== undefined &&
      typeof isCheck !== "boolean" &&
      "읽기 확인의 표시(isCheck)가 모르는 값이라 '읽기 확인이 아님'으로 읽었다",
    asked !== undefined &&
      !Array.isArray(asked) &&
      "질문 예시(askExamples)가 목록이 아니라 '없음'으로 읽었다",
    Array.isArray(asked) &&
      asked.length > askExamples.length &&
      "질문 예시(askExamples)에서 빈 글이나 겹치는 말, 너무 긴 말, 다섯을 넘는 것을 뺐다",
  ];
  return {
    ok: true,
    value: {
      ...turn.value,
      lines,
      live,
      kept: kept.data ?? { decision: "none", whyKo: "" },
      offers,
      answerSentenceId: SentenceIdIn.parse(wire.data.stage.answerSentenceId),
      isCheck: isCheck === true,
      askExamples,
    },
    issues: [...turn.issues, ...oddities.filter((o) => o !== false)],
  };
}
