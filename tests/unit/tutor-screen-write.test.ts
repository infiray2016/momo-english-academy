// 쓰기 종이의 이음 부품을 글(HTML)로 그려, 글과 쓰는 칸이 함께 있는지와 뜻이 언제 펴지는지를 본다. 자리와 크기는 그림으로 본다.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  NO_PAPERS,
  papersOf,
  playOf,
  topPaper,
} from "@/components/tutor/papers";
import type { Draft } from "@/components/tutor/parts/player";
import type { StageProps } from "@/components/tutor/parts/stages/paper-props";
import {
  guideOf,
  hintOf,
  raiseOf,
  shiftOf,
  textMaxOf,
  WriteBox,
  WritePaper,
} from "@/components/tutor/write";
import type { LiveView } from "@/core/tutor/reading/contract";
import { STORY } from "../fixtures/tutor/engine/past-material";
import { deskOf, stepOf, viewOf } from "../fixtures/tutor/screen/views";

const nothing = () => undefined;
const m7 = deskOf("m7");
/** 종이에 놓이는 차례대로 그린 글과 쓰는 칸. 글이 없던 지난 기록에서는 쓰는 칸이 글의 자리에 있다. */
const htmlOf = (
  over: Partial<LiveView>,
  draft: Partial<Draft> = {},
  point: LiveView["point"] = null,
) => {
  const paper = topPaper(papersOf(viewOf({ desk: m7, ...over })));
  if (!paper) throw new Error();
  const props: StageProps = {
    paper: { ...paper, draft: { ...paper.draft, ...draft } },
    play: playOf({
      papers: NO_PAPERS,
      no: 1,
      say: [],
      point: null,
      said: null,
      isThinking: false,
    }),
    point,
    isLocked: false,
    patch: nothing,
    onStudy: nothing,
    onAskWord: nothing,
    early: [],
    pad: null,
    choices: null,
    onSubmit: nothing,
    submit: null,
    isRoomy: false,
  };
  return [WritePaper, ...(paper.story ? [WriteBox] : [])]
    .map((Part) => renderToStaticMarkup(createElement(Part, props)))
    .join("");
};
const stuck = { trail: [stepOf(1, m7, { kind: "stuck" })] };
const KO = STORY.sentences[4]?.ko ?? "";

describe("쓰기 종이", () => {
  it("글의 문장이 모두 영어로 놓이고, 그 아래에 쓰는 칸이 그대로 있다", () => {
    const html = htmlOf({});
    expect(html.match(/data-sentence=/g)).toHaveLength(7);
    expect(html.indexOf("data-sentence")).toBeLessThan(
      html.indexOf("<textarea"),
    );
    for (const { ko } of STORY.sentences) expect(html).not.toContain(ko);
  });
  it("자기 말로 답하는 칸의 안내만 바꾸고, 영어 문장을 쓰는 칸과 낱말 상자가 있는 칸은 그대로 둔다", () => {
    const paper = topPaper(papersOf(viewOf({ desk: m7 })));
    if (paper?.stage.kind !== "write") throw new Error();
    const { stage } = paper;
    expect(hintOf(paper)).toBe("우리말로 편하게 적어요");
    expect(hintOf({ stage: { ...stage, isOwn: false } })).toBeNull();
    expect(hintOf({ stage: { ...stage, bank: ["bus"] } })).toBeNull();
    const story = topPaper(papersOf(viewOf()));
    expect(story && hintOf(story)).toBeNull();
  });
  it("도움을 받기 전에는 문장의 뜻이 펴지지 않고, 받은 뒤에는 누른 문장의 뜻만 펴진다", () => {
    const opened = { opened: ["s5"], text: "형은 버" };
    const before = htmlOf({}, opened);
    expect(before).not.toContain(KO);
    expect(before).toContain('school. 듣기"');
    const after = htmlOf(stuck, opened);
    expect(after).toContain(KO);
    expect(after).not.toContain(STORY.sentences[0]?.ko);
    expect(after).toContain('school. 듣고 뜻 보기"');
    for (const html of [before, after]) expect(html).toContain("형은 버");
  });
  it("글 위의 안내가 지금 문장을 누르면 되는 것을 알린다", () => {
    const [before, after] = [htmlOf({}), htmlOf(stuck)];
    // 소리는 처음에 꺼져 있다
    expect(before).toContain(guideOf(false, false));
    expect(before).not.toContain(guideOf(true, false));
    expect(after).toContain(guideOf(true, false));
    expect(before.indexOf("read-guide")).toBeLessThan(
      before.indexOf("data-sentence"),
    );
    expect(guideOf(false, true)).toMatch(/^문장을 누르면 들려요/);
    expect(guideOf(false, false)).not.toContain("들려요");
    for (const isOn of [true, false]) {
      expect(guideOf(false, isOn)).not.toContain("뜻도");
      expect(guideOf(true, isOn)).toBe("이제 문장을 누르면 뜻도 볼 수 있어요.");
    }
    // 처음부터 뜻을 볼 수 있던 종이(새로 고친 화면 · 다시 편 종이)의 안내는 내려오지 않는다
    expect(after).toContain("can-peek");
    expect(after).not.toContain("is-new");
    const noStory = htmlOf({ desk: { ...m7, story: null } });
    expect(noStory).not.toContain("read-guide");
  });
  it("선생님이 짚은 문장이 표시된다", () => {
    const point = { sentenceId: "s5", word: null };
    expect(htmlOf({}, {}, point).match(/is-pointed/g)).toHaveLength(1);
  });
  it("함께 놓인 글이 없던 지난 기록의 종이에는 쓰는 칸만 있다", () => {
    const html = htmlOf({ desk: { ...m7, story: null } });
    expect(html).toContain("<textarea");
    expect(html).not.toContain("여기에 쓸 이야기가 없어요");
  });
});

describe("쓰는 칸이 종이 아래에 붙어 있을 때", () => {
  // 보이는 글의 자리: 위 100, 쓰는 칸의 위 400. 아래에 글이 더 있으면 안내가 28 을 쓴다
  const at = (top: number, bottom: number, left = 200) =>
    shiftOf({ top, bottom }, { top: 100, bottom: 400 }, left);
  it("다 보이는 문장은 밀지 않는다", () => {
    expect(at(100, 158)).toBe(0);
    expect(at(314, 372)).toBe(0);
  });
  it("쓰는 칸이나 '아래에 더 있어요'에 가린 문장은 그 위까지만 올린다", () => {
    expect(at(330, 388)).toBe(16);
    expect(at(420, 478)).toBe(106);
  });
  it("끝까지 민 뒤에는 안내가 없으므로 쓰는 칸 바로 위의 문장을 밀지 않는다", () => {
    expect(at(342, 400, 0)).toBe(0);
  });
  it("위로 지나간 문장은 내려오고, 자리보다 긴 문장은 첫 줄부터 보인다", () => {
    expect(at(40, 98)).toBe(-60);
    expect(at(150, 500)).toBe(50);
  });
  it("보여야 하는 문장은 보이다가 가려진 때에만 올리고, 아이가 밀어 둔 자리는 그대로 둔다", () => {
    const tall = { view: { top: 100, bottom: 400 }, left: 200 };
    const low = { view: { top: 100, bottom: 344 }, left: 256 };
    const line = { top: 300, bottom: 358 };
    expect(raiseOf(line, low, tall)).toBe(42);
    expect(raiseOf({ top: 420, bottom: 478 }, low, tall)).toBeNull();
    expect(raiseOf({ top: 20, bottom: 78 }, low, tall)).toBeNull();
    // 처음 짚거나 누른 때에는 앞의 자리가 없으므로 늘 보이게 한다
    expect(raiseOf({ top: 420, bottom: 478 }, low, null)).toBe(162);
  });
  it("쓰는 칸은 글의 제목과 문장 둘(전화는 하나)이 보일 자리를 남기고 줄 단위로 자라며, 아무리 낮아도 한 줄은 있다", () => {
    expect(textMaxOf(415, 58, 2)).toBe(3 * 56 + 2);
    expect(textMaxOf(257, 30, 1)).toBe(2 * 56 + 2);
    expect(textMaxOf(65, 30, 1)).toBe(58);
    // 줄 넷이 딱 들어가도 칸의 끝 2px 이 둘째 문장을 가리면 셋이다
    expect(textMaxOf(426, 58, 2)).toBe(3 * 56 + 2);
  });
});
