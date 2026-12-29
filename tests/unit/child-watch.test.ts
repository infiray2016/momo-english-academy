// 아이 화면의 틀에 있는 빈 조각 ChildWatch 가 지금 아이를 적는 끝점을 부르는 때(여러 자녀 고침 1 I-1 · M-2, 13절 C356): 서버가 적으라고 알려 준
// 때만 한 번 부르고, 답을 읽지 않으며, 실패해도 조용하다. 효과(useEffect)는 모아 두었다가 직접 돌린다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const effects = vi.hoisted(() => ({
  list: [] as { run: () => unknown; deps: unknown }[],
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useEffect: (run: () => unknown, deps: unknown) => {
    effects.list.push({ run, deps });
  },
}));

const watch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/child-mark", () => ({ watchChildMark: watch }));

import { ChildWatch } from "@/app/(child)/child-watch";

const send = vi.fn<typeof fetch>();
let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  effects.list.length = 0;
  send.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", send);
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 조각을 그리고 효과를 돌린 뒤, 효과가 띄운 일이 끝나기를 기다린다. */
async function open(remember: boolean): Promise<void> {
  expect(ChildWatch({ remember })).toBeNull();
  for (const { run } of effects.list) run();
  await new Promise((done) => setTimeout(done));
}

describe("지금 아이를 적는 끝점을 부르는 때", () => {
  it("적으라고 알려 준 때만 한 번 부르고 아이 id 를 보내지 않는다", async () => {
    await open(true);
    expect(send.mock.calls).toEqual([
      ["/api/child/remember", { method: "POST" }],
    ]);
    // 값이 그대로면 화면을 다시 그려도 효과가 다시 돌지 않는다
    expect(effects.list.map((e) => e.deps)).toEqual([
      [true],
      [undefined, false],
    ]);
    expect(watch).not.toHaveBeenCalled();
  });

  it("화면이 그려진 아이를 알면 기기 표지와 견준다(낡은 창이면 홈을 새로 여는 일은 child-queue 시험이 본다)", async () => {
    const child = { id: "11111111-1111-4111-8111-111111111111", several: true };
    expect(ChildWatch({ remember: false, child })).toBeNull();
    for (const { run } of effects.list) run();
    expect(watch.mock.calls).toEqual([[child]]);
    expect(send).not.toHaveBeenCalled();
  });

  it("이미 적혀 있으면 부르지 않는다", async () => {
    await open(false);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["네트워크 끊김", () => Promise.reject(new TypeError("Load failed"))],
    ["접근 거부", async () => new Response(null, { status: 401 })],
  ])("실패해도 조용하다: %s", async (_, answer) => {
    send.mockImplementation(answer);
    await open(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(errors).not.toHaveBeenCalled();
  });
});
