// 홈의 한 번 안내 조각(부모 화면 1차 묶음 라 — AC-12b): 보일 때만 응답 뒤에 본 것으로 적고, 적는 시각은 읽기 전의 시각이다.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  notice: null as { text: string; area: string } | null,
  after: [] as (() => unknown)[],
  marked: [] as unknown[][],
  clock: 0,
}));
vi.mock("next/server", () => ({
  after: (task: () => unknown) => {
    state.after.push(task);
  },
}));
vi.mock("@/server/clock", () => ({ now: () => new Date(state.clock) }));
vi.mock("@/server/home/notice", () => ({
  readHomeNotice: async () => {
    state.clock += 1000;
    return state.notice;
  },
  markHomeNotice: async (...args: unknown[]) => {
    state.marked.push(args);
  },
}));

import { HomeNotice } from "@/app/(child)/home-notice";

beforeEach(() => {
  state.notice = null;
  state.after.length = 0;
  state.marked.length = 0;
  state.clock = 0;
});

describe("홈 안내 조각", () => {
  it("AC-12b 안내가 있으면 한 문장을 보이고, 응답을 보낸 뒤에 읽기 전 시각으로 본 것을 적는다", async () => {
    state.notice = {
      text: "부모님이 읽기를 4단계로 올려 줬어요",
      area: "reading",
    };
    const html = renderToStaticMarkup(await HomeNotice({ profileId: "p" }));
    expect(html).toContain('data-home-notice="reading"');
    expect(html).toContain("부모님이 읽기를 4단계로 올려 줬어요");
    expect(state.marked).toEqual([]);
    for (const task of state.after) await task();
    expect(state.marked).toEqual([["p", state.notice, { at: new Date(0) }]]);
  });

  it("안내가 없으면 그리지도 적지도 않는다", async () => {
    expect(await HomeNotice({ profileId: "p" })).toBeNull();
    expect(state.after).toEqual([]);
  });
});
