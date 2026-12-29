// 말하기 · 쓰기 시도에 남기는 듣기 요약(13절 C292 (4), 분석 task-ana-mic-report 4절 라). 회화와 같은 꼴(ClientListen)을 시도 input 의
// clientListen 칸에 넣는다. 글은 없다(C149). 순수 함수다. 요약 때문에 아이의 시도가 거부되지 않게 글자 수 상한(INPUT_JSON_MAX) 안에서만
// 넣고, 넘치면 오래된 듣기부터 뺀다.
import {
  CLIENT_LISTENS_MAX,
  type ClientListen,
} from "@/core/conversation/client-listen";
import {
  INPUT_JSON_MAX,
  INPUT_VERSION,
  parseAttemptInput,
} from "@/core/session/attempt";
import type { Activity } from "@/core/session/preview";

/** 시도 내용에 듣기 요약을 붙인다. 남길 듣기가 없거나 자리가 없으면 내용 그대로. */
export function withListenSummary<T extends object>(
  input: T,
  summary: ClientListen | undefined,
): T & { clientListen?: ClientListen } {
  if (summary === undefined) return input;
  for (
    let listens = summary.listens.slice(-CLIENT_LISTENS_MAX);
    listens.length > 0;
    listens = listens.slice(1)
  ) {
    const out = { ...input, clientListen: { ...summary, listens } };
    if (JSON.stringify(out).length <= INPUT_JSON_MAX) return out;
  }
  return input;
}

/** 이미 저장된 요약 뒤에 새 요약을 잇는다(같은 시도의 뒷말 — '같이 말해 볼까요'). 기기 · 셈은 새 요약의 것이다. */
export function joinListenSummary(
  before: ClientListen | undefined,
  after: ClientListen | undefined,
): ClientListen | undefined {
  if (before === undefined || after === undefined) return after ?? before;
  return { ...after, listens: [...before.listens, ...after.listens] };
}

/** 활동 안 셈(실패 수) 없이 들은 글 칸도 선택인 쓰기의 말하기 활동(시도 꼴 ownSpoken). */
const OWN_SPOKEN_KINDS: ReadonlySet<string> = new Set([
  "writing-own-repeat",
  "own-speak",
]);

/**
 * 말로 답하는 활동을 끝내지 않고 떠날 때(새로 열기 안내 · 도중의 '홈') 남기는 진행 시도: 듣기 요약만 싣고 말한 글 · 실패 수는 넣지 않는다. 끝 시도가
 * 아니라 점수와 이어 할 자리에 닿지 않는다.
 */
export function listenProgressOf(
  activity: Activity,
  summary: ClientListen,
): Record<string, unknown> {
  const kind = activity.kind === "spare" ? activity.base : activity.kind;
  return withListenSummary(
    {
      v: INPUT_VERSION,
      kind,
      step: "progress",
      ...(activity.kind === "spare" ? { slot: "spare" } : {}),
      ...(activity.kind === "together"
        ? { index: activity.index, tries: [] }
        : OWN_SPOKEN_KINDS.has(kind)
          ? {}
          : { heard: [], failures: 0 }),
    },
    summary,
  );
}

/**
 * 앞서 '이 탭을 닫고 새로 열기' 안내에 닿은 활동 번호(차례대로, 겹침 없음 — 13절 C292 보완 2 (3)): 그 활동에 남긴 시도의 듣기 요약에 되살림 단계
 * guide 가 있다. 다시 연 뒤 같은 활동에서 무음이 또 이어지면 틀이 그 활동만 건너뛴다.
 */
export function micGuidedNos(
  rows: readonly { activityNo: number; input: unknown }[],
): number[] {
  const guided = new Set<number>();
  for (const row of rows) {
    const input = parseAttemptInput(row.input);
    if (
      input &&
      "clientListen" in input &&
      input.clientListen?.listens.some((l) => l.tv?.dr === "guide")
    )
      guided.add(row.activityNo);
  }
  return [...guided].sort((a, b) => a - b);
}
