// 회화 수업 다듬기 묶음 C(화면 · 13절 C258 · plan 접점 사): 이야기 방식 수업의 '그만하기' · 쉬는 중 닫기 · 닫힌 채 열기에서 화면이 서버의 표지
// farewellOnly 만 읽어 갈래를 정하는지(talk-frame.tsx lessonCloseActionOf · wrapClosesLayerOf · closedWrapStageOf · wrapFarewellOf · leaveDiscard).
// 화면은 방식을 읽지 않는다 — 표지가 없는 자료(기존 두 방식)는 지금 그대로다(AC-N36).
import { describe, expect, it, vi } from "vitest";
import {
  closedWrapStageOf,
  leaveDiscard,
  lessonCloseActionOf,
  restCloseClosesLayerOf,
  wrapClosesLayerOf,
  wrapFarewellOf,
} from "@/components/conversation/talk-frame";

vi.mock("client-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/server/actions/conversation", () => ({}));
vi.mock("@/server/actions/session", () => ({}));

type CloseLine = Parameters<typeof lessonCloseActionOf>[0];
type Wrap = Parameters<typeof wrapClosesLayerOf>[0];

const CARD = {
  en: "Bye, {name}! See you soon.",
  ko: "안녕, {name}! 또 만나요.",
};

/** 이야기 방식 수업의 쉬는 중 닫는 줄(lesson-turn.ts lessonRestCloseLineOf 꼴). */
const chatRestClose: CloseLine = {
  t: "close",
  reason: "resting",
  lines: [],
  farewell: CARD,
  farewellOnly: true,
};

/** 마무리 자료의 뼈(index.ts WrapView) — 이 시험이 읽는 칸만 다르게 둔다. */
function wrapOf(over: Partial<Wrap>): Wrap {
  return {
    lines: [],
    farewell: CARD,
    metWords: [],
    friendship: null,
    nextLesson: null,
    ...over,
  } as Wrap;
}

/** 버림 층의 가짜(부른 차례만 남김). */
function fakeLayer() {
  const calls: string[] = [];
  return {
    calls,
    layer: {
      serverWait: (on: boolean) => calls.push(`serverWait:${on}`),
      leave: () => calls.push("leave"),
      dispose: () => calls.push("dispose"),
    },
  };
}

describe("쉬는 중 닫는 줄의 처리(lessonCloseActionOf)", () => {
  it("AC-29e 표지가 있는 쉬는 중 닫는 줄은 되짚을 말이 없어도 정리(끝인사부터)로 간다", () => {
    expect(lessonCloseActionOf(chatRestClose)).toBe("wrap");
  });

  it("AC-N36 표지가 없는 줄은 지금 그대로 — 되짚을 말이 있으면 정리, 없으면 끝인사와 '수업 목록'", () => {
    expect(
      lessonCloseActionOf({
        t: "close",
        reason: "resting",
        lines: [{ en: "You talked about cats today." }],
        farewell: CARD,
      }),
    ).toBe("wrap");
    expect(
      lessonCloseActionOf({
        t: "close",
        reason: "resting",
        lines: [],
        farewell: CARD,
      }),
    ).toBe("closed");
    expect(
      lessonCloseActionOf({ t: "close", reason: "resting", farewell: CARD }),
    ).toBe("closed");
    expect(
      lessonCloseActionOf({
        t: "close",
        reason: "safety",
        lines: [{ en: "x" }],
        farewell: CARD,
      }),
    ).toBe("closed");
  });

  it("AC-29e 안전 닫기는 표지가 있어도 정리로 가지 않는다(쉬는 중 닫기만)", () => {
    expect(lessonCloseActionOf({ ...chatRestClose, reason: "safety" })).toBe(
      "closed",
    );
  });
});

describe("버림 층을 닫는 판단(wrapClosesLayerOf · leaveDiscard)", () => {
  it("AC-29l 표지가 있는 마무리 자료는 끝인사 앞에 층을 닫는다 — 닫힌 층은 읽기를 음성 접점에 그대로 넘긴다", () => {
    const wrap = wrapOf({ farewellOnly: true });
    expect(wrapClosesLayerOf(wrap)).toBe(true);
    const { calls, layer } = fakeLayer();
    if (wrapClosesLayerOf(wrap)) leaveDiscard(layer, { close: true });
    expect(calls).toEqual(["serverWait:false", "leave", "dispose"]);
  });

  it("AC-N36 표지가 없는 마무리 자료(기존 두 방식)는 정리 끝까지 층을 닫지 않는다(지금 그대로)", () => {
    const wrap = wrapOf({
      lines: [{ en: "You said 'cat'.", source: "recast" }],
    });
    expect(wrapClosesLayerOf(wrap)).toBe(false);
    const { calls, layer } = fakeLayer();
    if (wrapClosesLayerOf(wrap)) leaveDiscard(layer, { close: true });
    expect(calls).toEqual([]);
  });
});

describe("닫힌 채 열 때의 단계(closedWrapStageOf)", () => {
  it("AC-29e 표지가 있는 수업을 다시 열면 끝인사부터(정리 단계)", () => {
    expect(closedWrapStageOf(wrapOf({ farewellOnly: true }))).toBe("wrap");
  });

  it("AC-N36 표지가 없는 수업은 지금처럼 마무리 첫 장", () => {
    expect(closedWrapStageOf(wrapOf({}))).toBe("closing");
    expect(
      closedWrapStageOf(
        wrapOf({ lines: [{ en: "You said 'cat'.", source: "recast" }] }),
      ),
    ).toBe("closing");
  });
});

describe("정리가 읽을 끝인사 고르기(wrapFarewellOf)", () => {
  it("AC-29d 표지가 있으면 끝맺음 상태를 묻지 않고 카드 끝인사 — 끝맺음 끝인사가 와 있어도 같다", async () => {
    const read = vi.fn(() =>
      Promise.resolve({
        state: "ready" as const,
        farewell: { en: "Great talk! Bye!" },
        goodLines: [],
        nextTime: [],
      }),
    );
    expect(await wrapFarewellOf(read, CARD, { farewellOnly: true })).toEqual({
      closing: undefined,
      bye: CARD,
    });
    expect(read).not.toHaveBeenCalled();
  });

  it("AC-N36 표지가 없으면 지금처럼 한 번 묻고 와 있으면 그 끝인사", async () => {
    const closing = { en: "Great talk! Bye!" };
    const read = vi.fn(() =>
      Promise.resolve({
        state: "ready" as const,
        farewell: closing,
        goodLines: [],
        nextTime: [],
      }),
    );
    expect(await wrapFarewellOf(read, CARD)).toEqual({ closing, bye: closing });
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("쉬는 중 닫는 줄을 받은 그 자리에서 층을 닫는가(restCloseClosesLayerOf — 고침 1 · 검토 M1)", () => {
  it("AC-29l 표지가 있는 쉬는 중 닫는 줄은 마무리 자료를 읽으러 가기 전에 층을 닫는다(13절 C258 보완 2 (4) '닫는 줄을 받은 때')", () => {
    expect(restCloseClosesLayerOf(chatRestClose)).toBe(true);
    const { calls, layer } = fakeLayer();
    if (restCloseClosesLayerOf(chatRestClose))
      leaveDiscard(layer, { close: true });
    expect(calls).toEqual(["serverWait:false", "leave", "dispose"]);
  });

  it("AC-N36 표지가 없는 닫는 줄(기존 방식의 정리 줄 · 안전 닫기)은 그 자리에서 닫지 않는다(지금 길 그대로)", () => {
    expect(
      restCloseClosesLayerOf({
        t: "close",
        reason: "resting",
        lines: [{ en: "You talked about cats today." }],
        farewell: CARD,
      }),
    ).toBe(false);
    expect(
      restCloseClosesLayerOf({ t: "close", reason: "safety", farewell: CARD }),
    ).toBe(false);
    expect(restCloseClosesLayerOf({ ...chatRestClose, reason: "safety" })).toBe(
      false,
    );
  });
});
