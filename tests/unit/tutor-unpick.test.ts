// 고르거나 펴 둔 것을 도로 접기(13절 C350). 실제 누름은 그림을 찍는 도구가 브라우저에서 본다.

import {
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { papersOf, topPaper } from "@/components/tutor/papers";
import type { Paper } from "@/components/tutor/parts/player";
import {
  canDropOn,
  hasMine,
  isPointOn,
  openWordsOn,
  type PassageDraft,
  tapOf,
  touchedBy,
} from "@/components/tutor/passage";
import { QuestionBox } from "@/components/tutor/question";
import {
  isFoldKey,
  isOnRow,
  isQuickTap,
  isTapSound,
  isTwice,
  type Touch,
} from "@/components/tutor/unpick";
import type { LiveDesk, LiveView } from "@/core/tutor/reading/contract";
import {
  answerOf,
  deskOf,
  didDeskOf,
  stepOf,
  viewOf,
} from "../fixtures/tutor/screen/views";

const from: Touch = { at: 1000, x: 100, y: 100, scroll: 0 };
const story = { sentences: [{ id: "s1", en: "I run.", ko: "달려요." }] };

describe("빈 곳을 누른 것", () => {
  it("밀거나 길게 누른 것은 한 번 누른 것이 아니다", () => {
    expect(isQuickTap(from, { ...from, at: 1120, x: 104 })).toBe(true);
    expect(isQuickTap(from, { ...from, at: 1600 })).toBe(false);
    expect(isQuickTap(from, { ...from, at: 1100, y: 130 })).toBe(false);
    expect(isQuickTap(from, { ...from, at: 1100, scroll: 24 })).toBe(false);
    expect(isQuickTap(null, from)).toBe(false);
  });
  it("줄과 줄 사이의 틈은 글이고, 짧은 끝줄의 옆은 빈 곳이다", () => {
    const rows = [
      { left: 0, right: 300, top: 5, bottom: 25 },
      { left: 0, right: 80, top: 37, bottom: 57 },
    ];
    expect(isOnRow(rows, 32, { x: 200, y: 29 })).toBe(true);
    expect(isOnRow(rows, 32, { x: 40, y: 33 })).toBe(true);
    expect(isOnRow(rows, 32, { x: 200, y: 47 })).toBe(false);
    expect(isOnRow(rows, 32, { x: 40, y: 90 })).toBe(false);
  });
  it("같은 자리를 빠르게 이어 누른 것은 한 번으로 보고, 다른 자리나 조금 뒤에 누른 것은 새로 누른 것이다", () => {
    expect(isTwice("s1:", 1000)).toBe(false);
    expect(isTwice("s1:", 1300)).toBe(true);
    expect(isTwice("s1:", 1600)).toBe(true);
    expect(isTwice("s2:", 1700)).toBe(false);
    // 눌린 것을 보고 바로 다시 누른 것은 취소다
    expect(isTwice("s2:", 2100)).toBe(false);
  });
  it("Esc 만 접고, 글자를 짜 맞추는 중의 Esc 는 접지 않는다", () => {
    const key = { key: "Escape", isComposing: false, defaultPrevented: false };
    expect(isFoldKey(key)).toBe(true);
    expect(isFoldKey({ ...key, key: "Enter" })).toBe(false);
    expect(isFoldKey({ ...key, isComposing: true })).toBe(false);
    expect(isFoldKey({ ...key, defaultPrevented: true })).toBe(false);
  });
  it("멈추는 것은 아이가 눌러 낸 낱말과 문장의 소리뿐이다", () => {
    expect(isTapSound("word:cake", story)).toBe(true);
    expect(isTapSound("s1", story)).toBe(true);
    for (const other of ["say:1", "line:1:0", "all:m1#1", "s9", null])
      expect(isTapSound(other, story)).toBe(false);
  });
});

const CAKE = {
  title: "A Salty Cake",
  sentences: [
    { id: "s1", en: "Mom had a birthday.", ko: "엄마의 생일이었어요." },
    { id: "s2", en: "He hurried home.", ko: "형은 집으로 서둘렀어요." },
  ],
  glossary: [],
};
const lesson = {
  id: "six-story",
  titleKo: "짠 케이크",
  genreKo: "이야기" as const,
  level: 6,
  goalKo: "목표",
  paragraphStarts: { m1: ["s1"] },
  practiceKo: { same: "", new: "" },
};
const paperOf = (id: string, over: Partial<Paper> = {}): Paper => {
  const view = viewOf({ lesson, desk: deskOf(id, { story: CAKE }) });
  const paper = topPaper(papersOf(view));
  if (!paper) throw new Error(id);
  return { ...paper, ...over };
};
const picked = (paper: Paper, value: string): Paper => ({
  ...paper,
  draft: { ...paper.draft, picked: value },
});

describe("고른 문장 풀기", () => {
  const find = picked(paperOf("m4"), "s1");
  const at = (paper: Paper, isLocked = false) =>
    tapOf(paper, { lineId: "s1", isOnWord: false, isLocked });
  it("고른 문장은 낱말 위를 다시 눌러도 풀리고, 틀린 문장도 풀린다", () => {
    for (const isOnWord of [false, true])
      for (const verdict of [null, "wrong"] as const)
        expect(
          tapOf(
            { ...find, verdict },
            { lineId: "s1", isOnWord, isLocked: false },
          ),
        ).toBe("drop");
  });
  it("보낸 뒤 기다리는 동안과 맞힌 뒤에는 풀리지 않는다", () => {
    expect(at(find, true)).toBe("line");
    expect(at({ ...find, verdict: "right" })).toBe("line");
    expect(canDropOn(find)).toBe(true);
    expect(canDropOn(paperOf("m4"))).toBe(false);
    expect(canDropOn({ ...find, verdict: "right" })).toBe(false);
  });
});

describe("취소한 것은 없던 일로(13절 C351)", () => {
  const withDraft = (paper: Paper, draft: Partial<PassageDraft>): Paper => ({
    ...paper,
    draft: { ...paper.draft, ...draft },
  });
  const story = paperOf("m1");
  const find = paperOf("m4");
  it("'계속해요'에는 지금 뜻이 펴져 있는 낱말만 싣는다", () => {
    const glossary = [{ en: "cake", ko: "케이크" }];
    const paper = { ...story, story: { ...CAKE, glossary } };
    expect(openWordsOn(withDraft(paper, { words: ["cake"] }))).toEqual([
      "cake",
    ]);
    expect(openWordsOn(withDraft(paper, { words: [] }))).toEqual([]);
    // 목록에 없는 낱말은 띠가 펴져도 뜻이 없다
    expect(openWordsOn(withDraft(paper, { words: ["Mom"] }))).toEqual([]);
  });
  it("이미 보낸 낱말은 화면을 새로 고쳐도 도로 펴지지 않는다. 34단어 수업은 펴진 채로 돌아온다", () => {
    const seen = { kind: "seen" as const, words: ["cake"] };
    const wordsOn = (over: Partial<LiveView>, desk: LiveDesk) =>
      topPaper(
        papersOf(viewOf({ ...over, desk, trail: [stepOf(1, desk, seen)] })),
      )?.draft.words;
    expect(wordsOn({ lesson }, didDeskOf("m1", { story: CAKE }))).toEqual([]);
    expect(wordsOn({}, didDeskOf("m1"))).toEqual(["cake"]);
  });
  it("아이가 이 차례에 무엇을 펴거나 고른 동안에는 선생님이 짚은 문장을 칠하지 않는다", () => {
    expect(isPointOn(story, "s2", [])).toBe(true);
    for (const own of [{ opened: ["s1"] }, { words: ["cake"] }]) {
      expect(hasMine(withDraft(story, own))).toBe(true);
      expect(isPointOn(withDraft(story, own), "s2", ["s1"])).toBe(false);
    }
    expect(isPointOn(picked(find, "s1"), "s2", ["s1"])).toBe(false);
  });
  it("앞 차례에서 남은 것(틀린 문장 · 물어본 낱말)은 선생님이 짚은 문장을 가리지 않는다", () => {
    expect(isPointOn(picked(find, "s1"), "s2", [])).toBe(true);
    expect(isPointOn(withDraft(story, { words: ["cake"] }), "s2", [])).toBe(
      true,
    );
  });
  it("눌렀다가 접은 문장은 다시 칠하지 않고, 건드리지 않은 문장의 칠은 돌아온다", () => {
    expect(isPointOn(story, "s2", ["s2"])).toBe(false);
    expect(isPointOn(story, "s2", ["s1"])).toBe(true);
    expect(isPointOn(find, "s2", ["s2"])).toBe(false);
  });
  it("고르기 종이와 한 줄에 한 문장인 종이의 짚기는 그대로다", () => {
    const choose = withDraft(paperOf("m2"), { words: ["cake"] });
    expect(isPointOn(choose, "s2", ["s2"])).toBe(true);
    const base = topPaper(papersOf(viewOf({ desk: deskOf("m1") })));
    if (!base) throw new Error("m1");
    expect(isPointOn(withDraft(base, { words: ["cake"] }), "s2", ["s2"])).toBe(
      true,
    );
  });
  it("눌러 본 문장: 편 문장 · 고른 문장 · 새로 편 낱말이 든 문장이고, 접은 것은 들지 않는다", () => {
    const { draft } = story;
    expect(touchedBy(draft, { opened: ["s1"], words: [] })).toEqual(["s1"]);
    expect(touchedBy(draft, { picked: "s2" })).toEqual(["s2"]);
    const word = { words: ["cake"], opened: [], wordAt: "s2" };
    expect(touchedBy(draft, word)).toEqual(["s2"]);
    expect(touchedBy({ ...draft, ...word }, { words: [], opened: [] })).toEqual(
      [],
    );
    expect(touchedBy(draft, { picked: null })).toEqual([]);
  });
});

describe("고른 보기 풀기", () => {
  const patch = vi.fn();
  beforeEach(() => patch.mockClear());
  /** 그려진 단추를 찾는다. 이 시험은 누르는 일만 보므로 화면에 붙이지 않는다. */
  type Button = ReactElement<{ onClick: (e: { timeStamp: number }) => void }>;
  const buttonsIn = (node: ReactNode): Button[] =>
    [node].flat(9).flatMap((one) => {
      if (!isValidElement<{ children?: ReactNode }>(one)) return [];
      return one.type === "button"
        ? [one as Button]
        : buttonsIn(one.props.children);
    });
  let timeStamp = 10_000;
  /** 앞의 누름에서 after(ms) 뒤에 누른다. */
  const press = (paper: Paper, at: number, isLocked = false, after = 1000) => {
    timeStamp += after;
    const props = { paper, isLocked, patch } as unknown as Parameters<
      typeof QuestionBox
    >[0];
    const box = QuestionBox(props) as ReactElement<typeof props>;
    const Answers = box.type as (p: typeof props) => ReactNode;
    buttonsIn(Answers(box.props))[at]?.props.onClick({ timeStamp });
  };
  const base = paperOf("m2");
  const options =
    base.stage.kind === "choose" ? (base.stage.choose?.options ?? []) : [];
  const [first = "", second = ""] = options;
  it("다시 누르면 풀리고, 다른 것을 누르면 바뀐다", () => {
    press(base, 0);
    expect(patch).toHaveBeenLastCalledWith({ picked: first });
    press(picked(base, first), 0);
    expect(patch).toHaveBeenLastCalledWith({ picked: null });
    press(picked(base, first), 1);
    expect(patch).toHaveBeenLastCalledWith({ picked: second });
    press({ ...picked(base, first), verdict: "wrong" }, 0);
    expect(patch).toHaveBeenLastCalledWith({ picked: null });
  });
  it("빠르게 두 번 누르면 고른 채로 남는다", () => {
    press(base, 0);
    press(picked(base, first), 0, false, 250);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(patch).toHaveBeenLastCalledWith({ picked: first });
  });
  it("보낸 뒤 기다리는 동안에는 풀리지 않고, 맞은 답도 풀리지 않는다", () => {
    press(picked(base, first), 0, true);
    press({ ...picked(base, first), verdict: "right" }, 0);
    expect(patch).not.toHaveBeenCalled();
  });
});

describe("앞서 틀린 보기의 흔적", () => {
  const desk = deskOf("m2", { story: CAKE, done: true });
  const options =
    desk.stage.kind === "choose" ? (desk.stage.choose?.options ?? []) : [];
  const [first = "", second = "", third = ""] = options;
  const wrong = (turn: number, answer: string, deskPutAt = 0) =>
    stepOf(turn, desk, answerOf(answer), { mark: "wrong", deskPutAt });
  const drawn = (paper: Paper) =>
    renderToStaticMarkup(
      createElement(QuestionBox, {
        paper,
        isLocked: false,
      } as unknown as Parameters<typeof QuestionBox>[0]),
    )
      .split("<button")
      .slice(1);
  const marked = (paper: Paper) =>
    drawn(paper).map((html) => html.includes("앞에서 골랐던 답"));
  const topOf = (over: Partial<LiveView>) => {
    const paper = topPaper(papersOf(viewOf({ lesson, desk, ...over })));
    if (!paper) throw new Error("종이가 없다");
    return paper;
  };
  it("앞서 틀린 것에만 붙고, 방금 틀린 것은 '다시 봐요' 그대로다", () => {
    const top = topOf({ trail: [wrong(1, first), wrong(2, second)] });
    expect(marked(top)).toEqual(options.map((o) => o === first));
    expect(drawn(top)[1]).toContain("다시 봐요");
    // 방금 틀린 것을 풀면 둘 다 앞서 고른 것이다. 다시 고를 수도 있다
    const free = { ...picked(top, ""), verdict: null };
    expect(marked(free)).toEqual(
      options.map((o) => o === first || o === second),
    );
    expect(drawn(free)[0]).toContain('aria-disabled="false"');
    expect(third).not.toBe("");
  });
  it("틀린 적이 없거나, 덮였다가 새로 놓인 문제에는 없다", () => {
    expect(marked(topOf({})).includes(true)).toBe(false);
    const back = topOf({
      desk: { ...desk, done: false },
      deskPutAt: 2,
      trail: [wrong(1, first)],
    });
    expect(marked(back).includes(true)).toBe(false);
  });
});
