// 수업을 여는 동안: 코드를 받지 못한 뒤 '다시 해 볼래요'가 하는 일과, 기다리는 화면. 실제 브라우저의 차례는 화면 시험이 본다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TutorLessonFrame } from "@/app/(child)/session/[id]/tutor-lesson-frame";
import { reopenCode } from "@/components/tutor/lesson-code";
import {
  type Action,
  initialState,
  isOpeningOf,
  reduce,
} from "@/components/tutor/lesson-state";
import { LIMITS } from "@/components/tutor/voice/voice-kit";
import type { DbOrTx } from "@/server/db";
import { readTutorFrame } from "@/server/tutor/settings";
import { TEST_SETTINGS } from "../fixtures/settings";
import { LESSON, viewOf } from "../fixtures/tutor/screen/views";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

describe("코드를 다시 받기", () => {
  const down = async () => {
    throw new Error("ChunkLoadError");
  };
  const again = async (load: () => Promise<string>, isUp: boolean) => {
    const reload = vi.fn();
    const got = await reopenCode({
      load,
      isReachable: async () => isUp,
      reload,
    });
    return { got, reloads: reload.mock.calls.length };
  };
  it("망이 돌아왔으면 같은 문서에서 열린다", async () => {
    expect(await again(async () => "수업", true)).toEqual({
      got: { kind: "open", code: "수업" },
      reloads: 0,
    });
  });
  it("서버에 닿는데도 받지 못하면(조각이 없어졌거나 실패를 기억함) 문서를 새로 부른다", async () => {
    expect(await again(down, true)).toEqual({
      got: { kind: "reloading" },
      reloads: 1,
    });
  });
  it("망이 아직 끊겨 있으면 새로 부르지 않고 다시 누를 수 있다", async () => {
    expect(await again(down, false)).toEqual({
      got: { kind: "failed" },
      reloads: 0,
    });
  });
});

describe("여는 동안의 화면", () => {
  it("코드를 받기 전부터 '홈'이 있고, 기다림 표시는 조금 뒤에 나타난다", () => {
    const html = renderToStaticMarkup(
      createElement(TutorLessonFrame, {
        sessionId: "s-1",
        listHref: "/list",
        playLimits: LIMITS,
        waitHintSeconds: [1, 5],
      }),
    );
    expect(html).toMatch(/<a [^>]*href="\/"[^>]*>홈<\/a>/);
    const [before = ""] = html.split("data-wait-hint");
    expect(html).toContain("data-wait-hint");
    // 늦게 나타나는 것은 표시뿐이고 '홈'은 그 밖에 있다
    expect(before.lastIndexOf("delay-400")).toBeGreaterThan(
      before.indexOf("홈</a>"),
    );
    expect(before.indexOf("delay-400")).toBe(before.lastIndexOf("delay-400"));
  });
  it("첫 상태를 읽을 때까지 그대로이고, 보일 것이 생기면 걷힌다", () => {
    const openingAfter = (...actions: Action[]) =>
      isOpeningOf(actions.reduce(reduce, initialState));
    const seen = {
      type: "view",
      view: viewOf({ lesson: LESSON }),
      since: 0,
      isReply: false,
    } as const;
    expect(openingAfter()).toBe(true);
    expect(openingAfter(seen)).toBe(false);
    // 열지 못했다는 판과 이을 수 없다는 판이 대신 보인다
    expect(
      openingAfter({ type: "trouble", trouble: { kind: "offline" } }),
    ).toBe(false);
    expect(openingAfter({ type: "exit", exit: "version" })).toBe(false);
    // 이미 닫힌 수업이면 목록으로 가는 동안에도 '홈'을 누를 수 있다
    expect(openingAfter({ type: "exit", exit: "list" })).toBe(true);
  });
});

it("기다림 표시의 때와 재생기의 한도 셋은 설정값 그대로다", async () => {
  const rows = Object.entries({
    ...TEST_SETTINGS,
    "ui.wait_hint_seconds": [2, 7],
    "tts.start_timeout_ms": 1500,
    "tts.prefetch_concurrency": 3,
    "speech.speak_end_timeout_extra_seconds": 6,
  }).map(([key, value]) => ({
    key,
    value,
    scope: "household",
    profileId: null,
  }));
  const db = {
    select: () => ({ from: () => ({ where: async () => rows }) }),
  } as unknown as DbOrTx;
  expect(await readTutorFrame({ db })).toEqual({
    waitHintSeconds: [2, 7],
    playLimits: { startTimeoutMs: 1500, endExtraMs: 6000, ahead: 3 },
  });
});
