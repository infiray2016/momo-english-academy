// 정본 8절 끝의 표에 있는 때마다 적힌 글과 단추가 보인다(읽기 수업을 앱으로 AC-R6). 목록에 보이는 두 때(쉬는 중 · 다른 수업)는 목록의 시험이, 정리의 값(closed_at · state)은 서버의 시험이 본다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TutorLesson } from "@/components/tutor/app";
import {
  initialState,
  type LessonState,
  reduce,
} from "@/components/tutor/lesson-state";
import type { Lesson } from "@/components/tutor/use-lesson";
import { LIMITS } from "@/components/tutor/voice/voice-kit";
import { TEACHER_TEXT } from "@/core/teacher/name";
import type { LiveView } from "@/core/tutor/reading/contract";
import {
  answerOf,
  deskOf,
  LESSON,
  recapOf,
  stalledOf,
  viewOf,
  waitingOf,
} from "../fixtures/tutor/screen/views";

const hand = vi.hoisted(() => ({
  state: null as unknown,
  replace: vi.fn(),
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: hand.replace, push: hand.push }),
}));
vi.mock("@/components/tutor/use-lesson", () => ({
  useLesson: () =>
    ({
      state: hand.state,
      dispatch: () => undefined,
      peek: () => undefined,
      act: async () => undefined,
      hold: async () => undefined,
      end: async () => undefined,
      refresh: async () => undefined,
      seconds: () => 0,
    }) as unknown as Lesson,
}));

const GIVEN = answerOf("버스를 타고");
const at = (over: Partial<LiveView> = {}) =>
  viewOf({ lesson: LESSON, desk: deskOf("m2"), ...over });
const seen = (view: LiveView, isResting = false) =>
  reduce(initialState, {
    type: "view",
    view,
    since: 0,
    isReply: false,
    isResting,
  });
function draw(state: LessonState) {
  hand.state = state;
  const html = renderToStaticMarkup(
    createElement(TutorLesson, {
      sessionId: "s-1",
      listHref: "/list",
      playLimits: LIMITS,
      onOpening: () => undefined,
    }),
  );
  return {
    html,
    text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "),
    buttons: [...html.matchAll(/<(button|a)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(
      ([, , inside = ""]) =>
        inside
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
    ),
  };
}
const waiting = (over: Parameters<typeof waitingOf>[2] = {}) =>
  seen(at({ phase: "teacher", pending: waitingOf(1, GIVEN, over) }));
const stalled = at({
  phase: "stalled",
  pending: stalledOf(1, GIVEN, { why: "failed" }),
});
beforeEach(() => vi.clearAllMocks());

describe("AC-R6 때마다의 화면", () => {
  it("수업하다 쉬기 시작하면 멈춘 화면에 쉬는 안내와 '홈'을 보인다", () => {
    const { text, buttons } = draw(seen(stalled, true));
    expect(text).toContain(TEACHER_TEXT.aiRest("미나"));
    expect(buttons).toEqual(
      expect.arrayContaining([
        "다시 물어보기",
        "그냥 이어서 하기",
        "홈",
        "수업 끝내기",
      ]),
    );
  });
  it("정한 시간(설정값)을 넘기면 '조금 오래 걸리고 있어요'와 '그만 기다리기'가 보인다", () => {
    const before = draw(waiting());
    expect(before.text).toContain("선생님이 보고 있어요");
    expect(before.buttons).not.toContain("그만 기다리기");
    const { text, buttons } = draw(reduce(waiting(), { type: "slow" }));
    expect(text).toContain("조금 오래 걸리고 있어요");
    expect(buttons).toContain("그만 기다리기");
  });
  it("앱이 스스로 다시 보내는 동안에는 '선생님께 다시 물어보고 있어요'다", () => {
    const again = reduce(waiting(), { type: "again" });
    expect(draw(again).text).toContain("선생님께 다시 물어보고 있어요");
    // 다시 보내는 동안에도 정한 시간을 넘기면 그만 기다릴 수 있고, 글은 그대로다
    const late = draw(reduce(again, { type: "slow" }));
    expect(late.text).toContain("선생님께 다시 물어보고 있어요");
    expect(late.buttons).toContain("그만 기다리기");
  });
  it("그래도 실패하면 세 길이 있고, 쉬는 중이 아니면 쉬는 안내는 없다", () => {
    const { text, buttons } = draw(seen(stalled));
    expect(text).toContain("선생님이 대답하지 못했어요.");
    expect(text).toContain("내가 낸 것은 그대로 남아 있어요.");
    expect(buttons).toEqual(
      expect.arrayContaining([
        "다시 물어보기",
        "그냥 이어서 하기",
        "수업 끝내기",
      ]),
    );
    expect(text).not.toContain(TEACHER_TEXT.aiRest("미나"));
  });
  it("돌아오면 하던 종이 그대로이고, 이어서 열었다고 알린다", () => {
    const { html, text } = draw(seen(at({ turn: 2 })));
    expect(text).toContain("하던 수업을 이어서 열었어요.");
    expect(html).toContain("알맞은 답 고르기");
    // 새로 연 수업에는 그 알림이 없다
    expect(draw(seen(at({ desk: deskOf("m1") }))).text).not.toContain(
      "하던 수업을 이어서",
    );
  });
  it("맺은 뒤에 돌아오면 끝 종이다", () => {
    const recap = recapOf({ base: undefined });
    const { text, buttons } = draw(
      seen(at({ phase: "closed", desk: null, recap })),
    );
    expect(text).toContain("오늘 해 본 것");
    expect(buttons).toContain("한 번 더 하기");
  });
  it("닫힌 수업(다른 수업 · 24시간 뒤 · 단계 바뀜)이면 수업을 그리지 않는다. 목록으로 가는 것은 app.tsx 의 효과가 한다", () => {
    const left = reduce(seen(at()), { type: "exit", exit: "list" });
    expect(draw(left).html).not.toContain("paper");
  });
  it("판이 달라 이을 수 없으면 그렇다고 하고 목록과 홈으로 보낸다", () => {
    const { html, text, buttons } = draw(
      reduce(initialState, { type: "exit", exit: "version" }),
    );
    expect(text).toContain("이 수업은 이어서 할 수 없어요. 다시 시작해요");
    expect(buttons).toEqual(["수업 목록", "홈"]);
    expect(html).toContain('href="/list"');
    // 앱의 부품은 수업의 모양이 닿지 않는 자리에 그린다
    expect(html).not.toContain("tutor-app");
  });
  it("인터넷이 끊기면 넣은 것을 둔 채 그렇다고 알린다. 여는 때부터 끊겼으면 판으로 알린다", () => {
    const offline = { type: "trouble", trouble: { kind: "offline" } } as const;
    const typed = reduce(seen(at()), {
      type: "draft",
      patch: { picked: "버스를 타고" },
    });
    const { html, text } = draw(reduce(typed, offline));
    expect(text).toContain("서버에 닿지 않아요. 쓰던 것은 그대로 있어요.");
    expect(html).toMatch(
      /aria-pressed="true"[^>]*>[^<]*(?:<(?!\/button)[^>]*>[^<]*)*버스를 타고/,
    );
    const first = draw(reduce(initialState, offline));
    expect(first.text).toContain("서버에 닿지 않아요.");
    expect(first.buttons).toEqual(["다시 해 볼래요", "홈"]);
  });
  it("수업 화면의 위 줄에서 언제나 홈으로 나갈 수 있다", () => {
    for (const state of [seen(at()), waiting(), seen(stalled)])
      expect(draw(state).buttons).toContain("홈");
  });
});
