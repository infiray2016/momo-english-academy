// 질문 종이로 바뀐 직후의 누름을 '보내기'가 받지 않는지 본다. 적던 글이 남아 있을 때 '선생님께 질문할래요'를 두 번 누르면 둘째 누름이 '보내기'에 닿는다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import type { AskPaper, afterKindOf } from "@/components/tutor/after-paper";
import { Classroom } from "@/components/tutor/classroom";
import { initialState } from "@/components/tutor/lesson-state";
import type { Lesson } from "@/components/tutor/use-lesson";
import { deskOf, doneViewOf } from "../fixtures/tutor/screen/views";

const made = vi.hoisted(() => ({
  ask: null as Parameters<typeof AskPaper>[0] | null,
}));
vi.mock("@/components/tutor/after-paper", async (load) => {
  const all = await load<typeof import("@/components/tutor/after-paper")>();
  return {
    ...all,
    afterKindOf: (...[view, , isChoosing]: Parameters<typeof afterKindOf>) =>
      all.afterKindOf(view, { turn: view.turn, kind: "ask" }, isChoosing),
    AskPaper: (props: Parameters<typeof AskPaper>[0]) => {
      made.ask = props;
      return createElement(all.AskPaper, props);
    },
  };
});
afterEach(() => vi.useRealTimers());

it("종이가 바뀐 직후에는 보내지 않고, 조금 지나면 보낸다", () => {
  vi.useFakeTimers({ toFake: ["performance"] });
  const act = vi.fn();
  const view = doneViewOf({}, { desk: deskOf("m2", { done: true }) });
  const nothing = () => undefined;
  renderToStaticMarkup(
    createElement(Classroom, {
      view,
      lesson: {
        state: { ...initialState, view, talkText: "왜요?" },
        dispatch: nothing,
        act,
        seconds: () => 0,
      } as unknown as Lesson,
      sound: { isOn: false, toggle: nothing },
    }),
  );
  // 쪽지와 종이가 서로 바뀐 때를 적는 것은 어느 쪽으로 바뀌어도 같다
  made.ask?.onBack();
  made.ask?.onSend("왜요?");
  expect(act).not.toHaveBeenCalled();
  vi.advanceTimersByTime(2000);
  made.ask?.onSend("왜요?");
  expect(act).toHaveBeenCalledTimes(1);
});
