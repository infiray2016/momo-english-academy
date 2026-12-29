// 세로와 휴대폰에서 답을 내는 단추와 '모르겠어요'가 놓이는 자리. 가로에서는 종이 안에, 세로와 휴대폰에서는 종이 밖의 아래 줄에 있다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Classroom } from "@/components/tutor/classroom";
import { initialState } from "@/components/tutor/lesson-state";
import type { RoomSize } from "@/components/tutor/room";
import type { Lesson } from "@/components/tutor/use-lesson";
import { deskOf, viewOf } from "../fixtures/tutor/screen/views";

const seat = vi.hoisted(() => ({ layout: "land" as RoomSize["layout"] }));
vi.mock("@/components/tutor/room", async (load) => ({
  ...(await load<typeof import("@/components/tutor/room")>()),
  useRoomSize: (): RoomSize => ({ layout: seat.layout, isShort: false }),
}));
beforeEach(() => {
  seat.layout = "land";
});

const draw = (id: string) => {
  const view = viewOf({ desk: deskOf(id) });
  const nothing = () => undefined;
  return renderToStaticMarkup(
    createElement(Classroom, {
      view,
      lesson: {
        state: { ...initialState, view },
        dispatch: nothing,
        seconds: () => 0,
      } as unknown as Lesson,
      sound: { isOn: false, toggle: nothing },
    }),
  );
};
/** 종이와, 그 밖의 아래 줄. */
const partsOf = (html: string) => ({
  paper: /<article[\s\S]*?<\/article>/.exec(html)?.[0] ?? "",
  bar: /<div class="bar">[\s\S]*?<\/div>/.exec(html)?.[0] ?? "",
});
const PROBLEMS = [
  ["m2", "이걸로 할래요"],
  ["m20", "이 문장이에요"],
] as const;

describe("답을 내는 단추의 자리", () => {
  it.each(["port", "phone"] as const)(
    "%s 에서는 내는 단추와 '모르겠어요'가 아래 줄에 하나씩 있다",
    (layout) => {
      seat.layout = layout;
      for (const [id, ko] of PROBLEMS) {
        const { paper, bar } = partsOf(draw(id));
        for (const name of [ko, "모르겠어요", "질문하기"]) {
          expect(bar.split(name)).toHaveLength(2);
          expect(paper).not.toContain(name);
        }
      }
    },
  );
  it("가로에서는 내는 단추와 '모르겠어요'가 종이 안에 있고, 아래 줄에는 '질문하기'만 있다", () => {
    for (const [id, ko] of PROBLEMS) {
      const { paper, bar } = partsOf(draw(id));
      for (const name of [ko, "모르겠어요"]) {
        expect(paper.split(name)).toHaveLength(2);
        expect(bar).not.toContain(name);
      }
      expect(bar).toContain("질문하기");
    }
  });
});
