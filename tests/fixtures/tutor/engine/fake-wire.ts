// 가짜 응답의 꼴: 도구의 꼴로 쓴 차례 하나를 선생님이 주는 규격으로, 응답의 글을 흘려 받는 꼴로 바꾼다.
import type { z } from "zod";
import type { StageKind } from "@/core/tutor/reading/contract";
import type { Stage } from "@/core/tutor/reading/stage-schema";
import type {
  Stage1,
  Turn1,
  WIRE_TURN1,
} from "@/core/tutor/reading/turn-schema";

const EMPTY_STAGE = {
  taskKo: null,
  story: null,
  find: null,
  choose: null,
  build: null,
  compare: null,
  speak: null,
  note: null,
} satisfies Omit<Stage, "kind">;
/** 종류 하나의 칸만 채운 활동. */
export const fakeStage = <K extends StageKind>(
  kind: K,
  slot: NonNullable<Stage[K]>,
  more: Partial<Stage> = {},
): Stage => ({ ...EMPTY_STAGE, kind, [kind]: slot, ...more });

const NO_STORY = { title: "", sentences: [], glossary: [] };
/** 종류마다의 내용. 이야기는 글 칸에 있어 비운다. */
function bodyOf(stage: Stage1, demand: Turn1["demand"]): string {
  if (stage.kind === "story") return "";
  if (stage.kind === "write") return JSON.stringify(stage.write);
  const slot = stage[stage.kind];
  if (slot === null) return "";
  return JSON.stringify(stage.kind === "find" ? { ...slot, demand } : slot);
}
/** 도구의 꼴로 쓴 가짜 출력을 선생님이 주는 규격으로. */
export const turn1ToWire = ({
  help,
  demand,
  category,
  stage,
  say,
  useMaterial,
  point,
  ...rest
}: Turn1): z.infer<typeof WIRE_TURN1> => ({
  ...rest,
  say: say.map(({ ko, en }) => ({ ko, en: en ?? "" })),
  useMaterial: useMaterial ?? "",
  point: { sentenceId: point?.sentenceId ?? "", word: point?.word ?? "" },
  help,
  stage: {
    kind: stage?.kind ?? "none",
    taskKo: stage?.taskKo ?? "",
    story: (stage?.kind === "write" ? null : stage?.story) ?? NO_STORY,
    bodyJson: stage ? bodyOf(stage, demand) : "",
    category,
  },
});

/** 응답 하나를 흘려 받는 꼴(SSE)로. 토큰 수는 글자 수로 어림한 것이다. */
export function sseOf(text: string, model: string): Response {
  const events = [
    {
      type: "message_start",
      message: {
        id: "msg_fake",
        type: "message",
        role: "assistant",
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: {
          input_tokens: 1000,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          output_tokens: 1,
        },
      },
    },
    {
      type: "content_block_start",
      index: 0,
      content_block: { type: "text", text: "" },
    },
    {
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text },
    },
    { type: "content_block_stop", index: 0 },
    {
      type: "message_delta",
      delta: { stop_reason: "end_turn", stop_sequence: null },
      usage: { output_tokens: Math.ceil(text.length / 2) },
    },
    { type: "message_stop" },
  ];
  return new Response(
    events
      .map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)
      .join(""),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}
