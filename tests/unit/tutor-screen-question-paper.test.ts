// 문제 종이의 모양(13절 C335): 글은 언제나 펴져 있고, 물음은 글 아래의 띠이며, 답하는 자리는 그 아래다. 고르기 · 찾기 · 쓰기가 모두 같다.
// 시안의 책상은 hasQuestion 이 참인 종이의 물음을 글 아래에 종이 너비로 두고, QuestionBox 를 밀리는 글의 밖에 놓는다. 자리와 크기는 그림으로 본다.

import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Classroom } from "@/components/tutor/classroom";
import { initialState } from "@/components/tutor/lesson-state";
import {
  NO_PAPERS,
  papersOf,
  playOf,
  type Sheet,
  topPaper,
} from "@/components/tutor/papers";
import type { StageProps } from "@/components/tutor/parts/stages/paper-props";
import { hasQuestion, QuestionBox } from "@/components/tutor/question";
import type { Lesson } from "@/components/tutor/use-lesson";
import { WritePaper } from "@/components/tutor/write";
import type { LiveDesk } from "@/core/tutor/reading/contract";
import { MATERIALS } from "../fixtures/tutor/engine/base-material";
import { buildDesk, deskOf, viewOf } from "../fixtures/tutor/screen/views";

const nothing = () => undefined;
const sheetOf = (desk: LiveDesk) => {
  const paper = topPaper(papersOf(viewOf({ desk })));
  if (!paper) throw new Error("종이가 없다");
  return paper;
};
const htmlOf = (
  Part: FunctionComponent<StageProps>,
  paper: Sheet,
  submit: StageProps["submit"] = null,
) =>
  renderToStaticMarkup(
    createElement(Part, {
      paper,
      play: playOf({
        papers: NO_PAPERS,
        no: 1,
        say: [],
        point: null,
        said: null,
        isThinking: false,
      }),
      point: null,
      isLocked: false,
      patch: nothing,
      onStudy: nothing,
      onAskWord: nothing,
      early: [],
      pad: null,
      choices: null,
      onSubmit: nothing,
      submit,
      isRoomy: false,
    }),
  );
const roomOf = (desk: LiveDesk) => {
  const view = viewOf({ desk });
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

/** 준비된 활동 가운데 글이 함께 놓이는 문제 전부. */
const problems = MATERIALS.map(({ id }) => deskOf(id)).filter(
  ({ stage, story }) =>
    story !== null && ["choose", "find", "write"].includes(stage.kind),
);

describe("글이 함께 놓인 문제 종이", () => {
  it("고르기 · 찾기 · 쓰기 어느 것이나 물음이 글 아래의 띠다", () => {
    const kinds = new Set(problems.map((d) => d.stage.kind));
    expect(kinds).toEqual(new Set(["choose", "find", "write"]));
    for (const desk of problems)
      expect([desk.id, hasQuestion(sheetOf(desk))]).toEqual([desk.id, true]);
  });
  it("이야기 종이의 안내도 글 옆이 아니라 글 아래의 띠다. 답하는 자리는 두지 않는다", () => {
    const stories = MATERIALS.map(({ id }) => deskOf(id)).filter(
      ({ stage, story }) => story !== null && stage.kind === "story",
    );
    expect(stories.map((d) => d.id)).toContain("m1");
    for (const desk of stories) {
      expect([desk.id, hasQuestion(sheetOf(desk))]).toEqual([desk.id, true]);
      expect(htmlOf(QuestionBox, sheetOf(desk))).toBe("");
    }
  });
  it("글이 없는 활동에는 물음 띠를 두지 않는다", () => {
    const none = [
      buildDesk(),
      deskOf("m7", { story: null }),
      deskOf("m4", { story: null }),
    ];
    for (const desk of none) expect(hasQuestion(sheetOf(desk))).toBe(false);
  });
  it("글의 문장이 처음부터 모두 보이고, 글을 접거나 펴는 단추가 없다", () => {
    for (const desk of problems) {
      const html = roomOf(desk);
      expect(html.match(/data-sentence=/g)).toHaveLength(
        desk.story?.sentences.length ?? 0,
      );
      expect(html).not.toMatch(/지문|선생님 말 (다 보기|접기)/);
    }
  });
});

describe("쓰기 종이", () => {
  const paper = sheetOf(deskOf("m7"));
  it("밀리는 자리에는 글만 있고, 쓰는 칸과 내는 단추는 답하는 자리에 있다", () => {
    const submit = createElement("button", { type: "button" }, "넘어갈래요");
    const body = htmlOf(WritePaper, paper, submit);
    expect(body).toContain("data-sentence");
    expect(body).not.toMatch(/textarea|넘어갈래요/);
    const box = htmlOf(QuestionBox, paper, submit);
    expect(box).toMatch(/<textarea[\s\S]*넘어갈래요/);
    expect(box).not.toContain("data-sentence");
  });
  it("적던 글이 쓰는 칸에 그대로 있다", () => {
    const draft = { ...paper.draft, text: "형은 버스를 타고" };
    expect(htmlOf(QuestionBox, { ...paper, draft })).toContain(draft.text);
  });
});

describe("종이의 제목", () => {
  it("종이의 머리와 '지금 …'이 같은 쉬운 이름이다. 교과서 같은 이름은 보이지 않는다", () => {
    const names = {
      m4: "문장 찾기",
      m20: "문장 찾기",
      m5: "두 문장 비교하기",
      m2: "알맞은 답 고르기",
      m1: "이야기 읽기",
    };
    for (const [id, ko] of Object.entries(names)) {
      const html = roomOf(deskOf(id));
      expect(html).toContain(`<h2>${ko}</h2>`);
      // 종이 밖의 위쪽 줄
      expect(html).toMatch(
        new RegExp(`<span class="now"[^>]*><small>지금</small>${ko}</span>`),
      );
      expect(html).not.toMatch(/근거 찾기|답 찾기|견주기/);
    }
  });
});

describe("문장 찾기 종이", () => {
  it("글 아래의 물음 띠에 빈 칸을 두지 않는다", () => {
    expect(htmlOf(QuestionBox, sheetOf(deskOf("m20")))).toBe("");
  });
});
