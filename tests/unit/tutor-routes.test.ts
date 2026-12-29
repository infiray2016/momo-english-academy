// AI 읽기 수업의 끝점 넷의 앞머리: 접근 쿠키가 없으면 401 이고 수업의 코드를 부르지 않는다. 흘려보내는 끝점은 브라우저가 닫혀도 저장까지 간다.
// 접근 확인 자체는 access-gate 시험이, 끝점의 속은 통합 시험(tutor-turn)이 본다.
import { beforeEach, describe, expect, it, vi } from "vitest";

const DENIED = new Error("401");
const access = vi.fn(async () => {});
const after = vi.fn();
const probeTts = vi.fn(async () => "not_due");
/** 응답 뒤에 하기로 한 일 가운데 함수로 맡긴 것을 돌린다. */
const runAfter = async () => {
  for (const [task] of after.mock.calls)
    if (typeof task === "function") await task();
};
const answers = {
  answerOpen: vi.fn(async () => new Response("open")),
  answerTurn: vi.fn(async (): Promise<unknown> => ({})),
  answerMove: vi.fn(async () => new Response("move")),
  answerPeek: vi.fn(async () => new Response(null, { status: 204 })),
};
vi.mock("next/server", () => ({ after }));
vi.mock("@/server/access/guard", () => ({ requireAccess: () => access() }));
vi.mock("@/server/tutor", () => ({ ...answers, tutorDeps: () => ({}) }));
vi.mock("@/server/tts/probe", () => ({ probeTtsIfDue: () => probeTts() }));

const open = await import("@/app/api/tutor/[sessionId]/route");
const turn = await import("@/app/api/tutor/[sessionId]/turn/route");
const move = await import("@/app/api/tutor/[sessionId]/move/route");
const peek = await import("@/app/api/tutor/[sessionId]/peek/route");
const { TURN_LIMIT_MS } = await import("@/server/tutor/call");
const { ROUND_LOST_MS } = await import("@/server/tutor/lesson");

const context = { params: Promise.resolve({ sessionId: "s1" }) };
const request = () => new Request("http://localhost/api/tutor/s1");

beforeEach(() => {
  vi.clearAllMocks();
  access.mockResolvedValue(undefined);
});

describe("읽기 수업의 끝점", () => {
  it.each([
    ["상태", open.GET],
    ["차례", turn.POST],
    ["단추", move.POST],
    ["뜻 열람", peek.POST],
  ])("%s: 접근 쿠키가 없으면 아무것도 하지 않는다", async (_name, handle) => {
    access.mockRejectedValue(DENIED);
    await expect(handle(request(), context)).rejects.toBe(DENIED);
    for (const answer of Object.values(answers))
      expect(answer).not.toHaveBeenCalled();
  });

  it("차례: 저장이 끝날 때까지 함수를 붙잡아 두고, 거절한 요청에는 붙잡지 않는다", async () => {
    const done = Promise.resolve();
    const response = new Response("turn");
    answers.answerTurn.mockResolvedValueOnce({ response, done });
    expect(await turn.POST(request(), context)).toBe(response);
    expect(after).toHaveBeenCalledWith(done);
    after.mockClear();
    answers.answerTurn.mockResolvedValueOnce({ response, done: null });
    await turn.POST(request(), context);
    expect(after).not.toHaveBeenCalledWith(done);
    expect(after).not.toHaveBeenCalledWith(null);
    // 부르는 쪽이 남은 시간을 셈하는 한도와 같고, 이보다 오래된 부름만 멈춘 것으로 본다
    expect(turn.maxDuration * 1000).toBe(TURN_LIMIT_MS);
    expect(ROUND_LOST_MS).toBeGreaterThan(TURN_LIMIT_MS);
  });

  it("목소리가 쉬는 중이면 수업 안에서도 풀리게, 상태를 읽을 때와 한 차례 뒤에 확인 호출을 맡긴다", async () => {
    answers.answerTurn.mockResolvedValueOnce({
      response: new Response("turn"),
      done: null,
    });
    await turn.POST(request(), context);
    expect(probeTts).not.toHaveBeenCalled();
    await runAfter();
    expect(probeTts).toHaveBeenCalledOnce();

    vi.clearAllMocks();
    await open.GET(request(), context);
    await runAfter();
    expect(probeTts).toHaveBeenCalledOnce();

    // 기다리는 동안의 신호는 몇 초마다 오므로 맡기지 않는다
    vi.clearAllMocks();
    await open.GET(
      new Request("http://localhost/api/tutor/s1?pulse=1"),
      context,
    );
    expect(after).not.toHaveBeenCalled();
  });
});
