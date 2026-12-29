// 마친 뒤의 쪽지에서 고르면 그 종이가 실제로 펴지는지 본다.
// 글로 그리는 시험에는 누르는 일이 없다. 쪽지를 놓는 때에 그 단추의 일을 부르면, 교실이 바뀐 상태로 한 번 더 그려진다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { Classroom } from "@/components/tutor/classroom";
import { CloseSlip } from "@/components/tutor/close-slip";
import { initialState } from "@/components/tutor/lesson-state";
import type { Lesson } from "@/components/tutor/use-lesson";
import { afterOf, deskOf, doneViewOf } from "../fixtures/tutor/screen/views";

type Press = "onMore" | "onAsk" | null;
const hand = vi.hoisted(() => ({
  press: null as Press,
  slip: null as unknown,
}));
vi.mock("react/jsx-dev-runtime", async (load) => {
  const all = await load<typeof import("react/jsx-dev-runtime")>();
  const jsxDEV: typeof all.jsxDEV = (type, props, ...rest) => {
    const { press } = hand;
    if (press && type === hand.slip) {
      hand.press = null;
      (props as Record<string, () => void>)[press]?.();
    }
    return all.jsxDEV(type, props, ...rest);
  };
  return { ...all, jsxDEV };
});
beforeEach(() => {
  hand.press = null;
  hand.slip = CloseSlip;
});

const draw = (press: Press) => {
  hand.press = press;
  const view = doneViewOf(
    { more: afterOf().more },
    { desk: deskOf("m2", { done: true }) },
  );
  const html = renderToStaticMarkup(
    createElement(Classroom, {
      view,
      lesson: {
        state: { ...initialState, view },
        dispatch: () => undefined,
        seconds: () => 0,
      } as unknown as Lesson,
      sound: { isOn: false, toggle: () => undefined },
    }),
  );
  expect(hand.press).toBeNull();
  return html;
};
const titleOf = (html: string) => /<h2>(.*?)<\/h2>/.exec(html)?.[1];

it("고르기 전에는 활동의 종이와 쪽지가 있다", () => {
  const html = draw(null);
  expect(titleOf(html)).toBe("알맞은 답 고르기");
  expect(html).toContain("이제 무엇을 할까요?");
});
it.each([
  ["onMore", "문제 더 풀기"],
  ["onAsk", "선생님께 질문하기"],
] as const)(
  "쪽지에서 고르면(%s) '%s' 종이가 펴지고 쪽지는 없다",
  (press, ko) => {
    const html = draw(press);
    expect(titleOf(html)).toBe(ko);
    expect(html).not.toContain("이제 무엇을 할까요?");
  },
);
