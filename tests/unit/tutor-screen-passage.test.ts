// 긴 글의 화면(13절 C345): 문단으로 잇기 · 글자 크기 고르기 · 띠에 펴는 뜻 · 영어 물음. 실제 자리와 크기는 그림으로 본다.

import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MorePaper } from "@/components/tutor/after-paper";
import {
  drafted,
  NO_EDIT,
  papersOf,
  peeksOf,
  stageOnPaper,
  topPaper,
} from "@/components/tutor/papers";
import type { Paper } from "@/components/tutor/parts/player";
import { slipOf as demoSlipOf } from "@/components/tutor/parts/slip";
import { labelOf } from "@/components/tutor/parts/stages/table";
import {
  isDense,
  isPassage,
  paragraphsOf,
  pickGuideOf,
  SIZES,
  sizeFor,
  slipOn,
  startsOf,
  tapOf,
} from "@/components/tutor/passage";
import { QuestionBox } from "@/components/tutor/question";
import { slipOf } from "@/components/tutor/slip";
import { StoryPaper, WordSlips } from "@/components/tutor/story";
import { PaintContext } from "@/components/tutor/unpick";
import { SpeechProvider } from "@/components/tutor/voice/speech";
import { asText, wordingOf } from "@/components/tutor/wording";
import type { LiveDesk, LiveLessonInfo } from "@/core/tutor/reading/contract";
import {
  afterOf,
  deskOf,
  stepOf,
  viewOf,
} from "../fixtures/tutor/screen/views";

const CAKE = {
  title: "A Salty Cake",
  sentences: [
    { id: "s1", en: "Mom had a birthday.", ko: "엄마의 생일이었어요." },
    { id: "s2", en: "He hurried to the store.", ko: "형은 가게로 갔어요." },
    { id: "s3", en: "The cake was salty.", ko: "케이크는 짰어요." },
    { id: "s4", en: "She ate the cake.", ko: "엄마는 케이크를 먹었어요." },
  ],
  glossary: [
    { en: "hurry", ko: "서두르다", forms: ["hurried"] },
    { en: "cake", ko: "케이크" },
  ],
};
const lesson: LiveLessonInfo = {
  id: "six-story",
  titleKo: "짠 케이크",
  genreKo: "이야기",
  level: 6,
  goalKo: "목표",
  paragraphStarts: { m1: ["s1", "s3"], n1: ["s1", "s2"] },
  practiceKo: {
    same: "지금 읽은 글로 더 연습하기",
    new: "새로운 짧은 글로 도전하기",
  },
};
const storyDesk = deskOf("m1", { story: CAKE });
const chooseDesk = (over: Partial<LiveDesk> = {}): LiveDesk => {
  const base = deskOf("m2");
  if (base.stage.kind === "write") throw new Error();
  return {
    ...base,
    id: "c1",
    story: CAKE,
    stage: {
      ...base.stage,
      taskKo: null,
      choose: {
        stemEn: "Why was the cake salty?",
        stemKo: null,
        options: [
          "He used salt.",
          "Mom was late.",
          "It was big.",
          "It rained.",
        ],
        answer: "He used salt.",
      },
    } as unknown as LiveDesk["stage"],
    ...over,
  };
};
const findDesk = (taskKo: string | null = null): LiveDesk => {
  const base = deskOf("m4");
  if (base.stage.kind === "write") throw new Error();
  return {
    ...base,
    story: CAKE,
    stage: {
      ...base.stage,
      taskKo,
      find: { questionKo: "Where did he go?", answerId: "s2" },
    } as unknown as LiveDesk["stage"],
  };
};
const passageView = (desk: LiveDesk) => viewOf({ lesson, desk });
const paperOf = (desk: LiveDesk, draft: object = {}): Paper => {
  const paper = topPaper(papersOf(passageView(desk)));
  if (!paper) throw new Error();
  return { ...paper, draft: { ...paper.draft, ...draft } };
};
const propsOf = (paper: Paper) =>
  ({
    paper,
    point: null,
    isLocked: false,
    patch: () => undefined,
    onStudy: () => undefined,
    onAskWord: () => undefined,
  }) as unknown as Parameters<typeof StoryPaper>[0];
const htmlOf = <P extends object>(
  Body: FunctionComponent<P>,
  props: P,
  canSound = true,
) =>
  renderToStaticMarkup(
    createElement(
      SpeechProvider,
      { isOn: true, canSound } as Parameters<typeof SpeechProvider>[0],
      createElement(Body, props),
    ),
  );

describe("문단이 정해진 글", () => {
  it("문단이 시작되는 문장에서만 나누고 문장을 빠뜨리지 않는다", () => {
    const ids = (starts: string[]) =>
      paragraphsOf({ ...CAKE, starts }).map((p) => p.map((s) => s.id));
    expect(ids(["s1", "s3"])).toEqual([
      ["s1", "s2"],
      ["s3", "s4"],
    ]);
    expect(ids(["s3"])).toEqual([
      ["s1", "s2"],
      ["s3", "s4"],
    ]);
    expect(ids([])).toHaveLength(1);
  });
  it("문제의 책상도 같은 글이면 이야기 종이와 같은 문단이다", () => {
    const view = viewOf({
      lesson,
      desk: chooseDesk(),
      trail: [stepOf(1, storyDesk, { kind: "seen", words: [] })],
    });
    expect(startsOf(view, chooseDesk())).toEqual(["s1", "s3"]);
  });
  it("문장의 id 가 같은 다른 글은 그 글의 문단을 쓴다", () => {
    const other = { ...CAKE, title: "The Lost Hat" };
    const n1 = deskOf("m1", { id: "n1", story: other });
    const view = viewOf({
      lesson,
      desk: n1,
      trail: [stepOf(1, storyDesk, { kind: "seen", words: [] })],
    });
    expect(startsOf(view, n1)).toEqual(["s1", "s2"]);
    expect(startsOf(view, chooseDesk({ story: other }))).toEqual(["s1", "s2"]);
    expect(startsOf(view, chooseDesk())).toEqual(["s1", "s3"]);
  });
  it("문단이 없는 수업과 선생님이 만든 새 문장 하나는 지금 모양 그대로다", () => {
    const base = papersOf(viewOf({ desk: deskOf("m1") }));
    expect(isPassage(topPaper(base)?.story)).toBe(false);
    const empty = { ...lesson, paragraphStarts: {} };
    expect(startsOf(viewOf({ lesson: empty }), storyDesk)).toBeUndefined();
    const one = { ...CAKE, sentences: CAKE.sentences.slice(0, 1) };
    expect(
      startsOf(passageView(storyDesk), chooseDesk({ story: one })),
    ).toBeUndefined();
  });
  it("다 보이는 가장 큰 글자를 고르고, 다 보이지 않으면 20px 아래로 줄이지 않고 민다", () => {
    expect(sizeFor((px) => px <= 24, SIZES.wide)).toBe(24);
    expect(sizeFor(() => true, SIZES.wide)).toBe(28);
    expect(sizeFor(() => false, SIZES.wide)).toBe(SIZES.wide.base);
    for (const { min, base } of Object.values(SIZES))
      expect(Math.min(min, base)).toBeGreaterThanOrEqual(20);
  });
});

describe("문단으로 그린 글", () => {
  it("문장마다 누를 수 있고, 듣는 그림과 뜻이 글 사이에 없다", () => {
    const html = htmlOf(
      StoryPaper,
      propsOf(paperOf(storyDesk, { opened: ["s2"] })),
    );
    expect(html.match(/<p class="paragraph"/g)).toHaveLength(2);
    expect(html.match(/data-sentence=/g)).toHaveLength(4);
    expect(html).toContain("He hurried to the store. 듣고 뜻 보기");
    expect(html).not.toContain('class="hear"');
    expect(html).not.toContain("형은 가게로 갔어요.");
  });
  it("다른 꼴로 적힌 낱말도 누를 수 있다", () => {
    const html = htmlOf(StoryPaper, propsOf(paperOf(storyDesk)));
    expect(html).toContain('aria-label="hurried"');
  });
  it("물음에 답하는 종이에서는 문장을 눌러도 뜻이 펴진다고 하지 않는다", () => {
    const html = htmlOf(StoryPaper, propsOf(paperOf(chooseDesk())));
    expect(html).toContain("The cake was salty. 듣기");
    expect(html).not.toContain("듣고 뜻 보기");
  });
  it("문장 찾기에서 고른 문장은 색 말고 표시로도 알고, 도장은 글 밖에 있다", () => {
    const paper = paperOf(findDesk(), { picked: "s2" });
    const html = htmlOf(StoryPaper, propsOf({ ...paper, verdict: "right" }));
    expect(html).toContain("passage-pick");
    expect(html).not.toContain("맞아요");
    expect(
      htmlOf(QuestionBox, propsOf({ ...paper, verdict: "right" })),
    ).toContain("맞아요");
  });
});

describe("문장 찾기에서 누른 것이 하는 일", () => {
  const find = (draft: object = {}, over: object = {}) => ({
    ...paperOf(findDesk(), draft),
    ...over,
  });
  const at = (
    paper: Paper,
    { line = "s2", isOnWord = true, isLocked = false } = {},
  ) => tapOf(paper, { lineId: line, isOnWord, isLocked });
  it("고르기 전에는 문장의 어디를 눌러도, 낱말 위라도 그 문장이 골라진다", () => {
    expect(at(find())).toBe("pick");
    expect(at(find(), { isOnWord: false })).toBe("pick");
  });
  it("고른 문장은 낱말 위를 다시 눌러도 풀리고, 다른 문장의 낱말을 누르면 그 문장으로 바뀐다", () => {
    expect(at(find({ picked: "s2" }))).toBe("drop");
    expect(at(find({ picked: "s2" }), { line: "s4" })).toBe("pick");
  });
  it("틀린 뒤에는 다른 문장을 다시 고를 수 있다", () => {
    const wrong = find({ picked: "s2" }, { verdict: "wrong" });
    expect(at(wrong)).toBe("drop");
    expect(at(wrong, { line: "s4" })).toBe("pick");
  });
  it("더 고를 수 없으면 어느 문장에서나 낱말의 뜻이 펴지고 문장은 들리기만 한다", () => {
    const right = find({ picked: "s2" }, { verdict: "right" });
    expect(at(right, { line: "s4" })).toBe("word");
    expect(at(right, { line: "s4", isOnWord: false })).toBe("line");
    expect(at(find(), { isLocked: true })).toBe("word");
    expect(at(find(), { isLocked: true, isOnWord: false })).toBe("line");
  });
  it("다른 종이에서는 지금처럼 낱말은 뜻이, 문장은 소리가 나온다", () => {
    for (const desk of [storyDesk, chooseDesk()]) {
      expect(at(paperOf(desk))).toBe("word");
      expect(at(paperOf(desk), { isOnWord: false })).toBe("line");
    }
  });
  it("단추 줄의 할 일은 고르기 전과 고른 뒤가 다르고, 긴 글의 문장 찾기에만 있다", () => {
    expect(pickGuideOf(find())).toBe("문장을 눌러서 골라요.");
    expect(pickGuideOf(find({ picked: "s2" }))).toBe(
      "낱말을 길게 누르면 뜻이 나와요.",
    );
    // 틀린 문장에 머물러서는 답을 낼 수 없다
    expect(pickGuideOf(find({ picked: "s2" }, { verdict: "wrong" }))).toBe(
      "문장을 눌러서 골라요.",
    );
    expect(
      pickGuideOf(find({ picked: "s2" }, { verdict: "right" })),
    ).toBeNull();
    expect(pickGuideOf(paperOf(chooseDesk()))).toBeNull();
    const base = topPaper(papersOf(viewOf({ desk: deskOf("m4") })));
    expect(base && pickGuideOf(base)).toBeNull();
  });
});

describe("낱말이 촘촘한 글", () => {
  it("거의 모든 낱말을 누를 수 있는 글에서만 점선을 긋지 않는다", () => {
    const every = CAKE.sentences
      .flatMap(({ en }) => en.replace(/[.]/g, "").split(" "))
      .map((en) => ({ en, ko: "뜻" }));
    expect(isDense(CAKE)).toBe(false);
    expect(isDense({ ...CAKE, glossary: every })).toBe(true);
  });
});

describe("글 아래의 띠", () => {
  const slip = (draft: object, canSound = true) =>
    htmlOf(WordSlips, propsOf(paperOf(storyDesk, draft)), canSound);
  it("누른 낱말의 뜻과 '이 문장 듣기'가 함께 보인다", () => {
    const html = slip({ words: ["cake"], wordAt: "s4" });
    expect(html).toContain("케이크");
    expect(html).toContain("이 문장 듣기");
    expect(html).toContain("이 낱말 물어보기");
  });
  it("여럿을 펴면 방금 누른 것이 맨 앞이고, 듣는 단추와 물어보는 단추는 하나씩이다", () => {
    const html = slip({ words: ["hurry", "cake"], wordAt: "s4" });
    expect(html.indexOf("케이크")).toBeLessThan(html.indexOf("서두르다"));
    expect(html.match(/이 문장 듣기/g)).toHaveLength(1);
    expect(html.match(/물어보기/g)).toHaveLength(1);
    expect(html).toContain('<span lang="en">cake</span> 물어보기');
  });
  it("펴 놓은 낱말은 글에서도 모두 펴진 것으로 보이고, 방금 누른 문장은 하나다", () => {
    const html = htmlOf(
      StoryPaper,
      propsOf(paperOf(storyDesk, { words: ["hurry", "cake"], wordAt: "s4" })),
    );
    expect(html).toMatch(
      /aria-label="hurried"[^>]*aria-expanded="true"|aria-expanded="true"[^>]*aria-label="hurried"/,
    );
    expect(html.match(/is-asked/g)).toHaveLength(1);
  });
  it("맨 앞의 낱말을 접으면 남은 낱말이 든 문장을 듣는다", () => {
    const left = paperOf(storyDesk, { words: ["hurry"], wordAt: "s4" });
    expect(slipOn(left)?.line?.id).toBe("s2");
  });
  it("34단어 수업의 이야기 종이도 뜻을 한 줄에 두고 방금 누른 것이 맨 앞이다", () => {
    const paper = topPaper(papersOf(viewOf({ desk: deskOf("m1") })));
    const [a, b] = paper?.story?.glossary ?? [];
    if (!paper || !a || !b) throw new Error("m1");
    const draft = { ...paper.draft, words: [a.en, b.en] };
    const html = htmlOf(WordSlips, propsOf({ ...paper, draft }));
    expect(html.match(/class="word-row"/g)).toHaveLength(1);
    expect(html.indexOf(b.ko)).toBeLessThan(html.indexOf(a.ko));
  });
  it("펴 둔 것을 닫는 단추가 있고, 낱말의 띠에는 방금 누른 낱말을 다시 듣는 단추가 있다", () => {
    const word = slip({ words: ["hurry", "cake"], wordAt: "s4" });
    expect(word.match(/aria-label="뜻 닫기"/g)).toHaveLength(1);
    expect(word).toContain('aria-label="cake 다시 듣기"');
    const line = slip({ opened: ["s2"] });
    expect(line).toContain('aria-label="뜻 닫기"');
    expect(line).not.toContain("다시 듣기");
  });
  it("'글 전체 듣기' 동안에는 읽는 문장의 뜻만 보이고 단추가 없다. 설명하며 읽을 때에는 띠가 없다", () => {
    const paint = { readingId: "s2", isCaptioned: true, touched: [] };
    const drawn = (
      body: typeof StoryPaper | typeof WordSlips,
      isCaptioned = true,
    ) =>
      renderToStaticMarkup(
        createElement(
          PaintContext,
          { value: { ...paint, isCaptioned } },
          createElement(body as typeof StoryPaper, propsOf(paperOf(storyDesk))),
        ),
      );
    const html = drawn(WordSlips);
    // 다른 문장의 뜻은 띠의 높이만 잡고 보이지 않는다
    const shown = html.match(/<span[^>]*class="is-now"[^>]*>([^<]*)</)?.[1];
    expect(shown).toBe("형은 가게로 갔어요.");
    expect(html).not.toContain("<button");
    expect(drawn(WordSlips, false)).toBe("");
    for (const isCaptioned of [true, false]) {
      const text = drawn(StoryPaper, isCaptioned);
      expect(text.match(/is-reading/g)).toHaveLength(1);
      expect(text).toMatch(/data-sentence="s2"[^>]*is-reading/);
    }
  });
  it("소리를 낼 수 없으면 듣는 단추를 두지 않는다", () => {
    expect(slip({ words: ["cake"], wordAt: "s4" }, false)).not.toContain(
      "듣기",
    );
  });
  it("누른 문장의 뜻이 띠에 보인다", () => {
    expect(slip({ opened: ["s2"] })).toContain("형은 가게로 갔어요.");
    expect(slip({})).toBe("");
  });
  it("같은 낱말이 여러 문장에 있으면 누른 문장을 듣고, 모르면 처음 나온 문장이다", () => {
    const at = (draft: object) => slipOn(paperOf(storyDesk, draft))?.line?.id;
    expect(at({ words: ["cake"], wordAt: "s4" })).toBe("s4");
    expect(at({ words: ["cake"] })).toBe("s3");
    expect(at({ words: ["hurry"] })).toBe("s2");
  });
  it("뜻을 편 문장과 낱말을 서버에 알리는 글은 그대로다", () => {
    const paper = paperOf(storyDesk, { opened: ["s1"] });
    expect(peeksOf(paper, { words: ["hurry"], opened: [] }, "s2")).toEqual([
      { deskId: "m1", sentenceId: "s2", word: "hurried" },
    ]);
    expect(peeksOf(paper, { words: [], opened: ["s3"] }, "s3")).toEqual([
      { deskId: "m1", sentenceId: "s3" },
    ]);
  });
  it("누른 문장은 넣던 것에 함께 남는다", () => {
    const edit = drafted(NO_EDIT, "m1#1", { words: ["cake"], wordAt: "s4" } as {
      words: string[];
    });
    expect(edit.draft).toEqual({ words: ["cake"], wordAt: "s4" });
  });
});

describe("영어 물음", () => {
  const slipHtml = (stage: ReturnType<typeof stageOnPaper>) =>
    renderToStaticMarkup(createElement("p", null, slipOf(stage)?.text));
  it("고르기: stemEn 만 오면 영어로 묻고, 우리말 할 일은 뒤에 온다", () => {
    expect(slipHtml(stageOnPaper(chooseDesk()))).toBe(
      '<p><span class="ask-en" lang="en">Why was the cake salty?</span></p>',
    );
    const desk = chooseDesk();
    const stage = {
      ...desk.stage,
      taskKo: "답을 골라요.",
    } as typeof desk.stage;
    expect(slipHtml(stageOnPaper({ ...desk, stage }))).toContain(
      '</span> <span class="ask-task">답을 골라요.</span>',
    );
  });
  it("문장 찾기: 영어 물음 뒤에 우리말 할 일이 온다", () => {
    const html = slipHtml(stageOnPaper(findDesk("답이 있는 문장을 눌러요.")));
    expect(html).toContain('lang="en">Where did he go?</span>');
    expect(html).toContain("답이 있는 문장을 눌러요.");
  });
  it("우리말 물음과 빈칸 문장은 지금과 같다", () => {
    for (const id of ["m1", "m2", "m4"]) {
      const stage = stageOnPaper(deskOf(id));
      expect(slipOf(stage)).toEqual(demoSlipOf(stage));
    }
    const desk = chooseDesk();
    if (desk.stage.kind === "write" || !desk.stage.choose) throw new Error();
    const choose = { ...desk.stage.choose, stemEn: "The cake was __." };
    const stage = stageOnPaper({ ...desk, stage: { ...desk.stage, choose } });
    expect(stage.ask).toBeUndefined();
  });
  it("보기 넷은 영어로 읽히고 답을 미리 표시하지 않는다", () => {
    const html = htmlOf(QuestionBox, propsOf(paperOf(chooseDesk())));
    expect(html.match(/lang="en"/g)).toHaveLength(4);
    expect(html).toContain("is-grid");
    expect(html).not.toContain('aria-pressed="true"');
  });
});

describe("더 풀기의 종이", () => {
  it("배운 글의 제목과 서버가 준 이름이 적히고, 비문학 수업의 종이에 '이야기'가 남지 않는다", () => {
    const more = afterOf().more;
    if (!more) throw new Error();
    const named = renderToStaticMarkup(
      createElement(MorePaper, {
        // 추천하는 까닭의 글은 서버가 수업에 맞게 바꾸어 보낸다
        more: { ...more, whyKo: "새 글도 읽어 봐요." },
        storyTitle: CAKE.title,
        namesKo: lesson.practiceKo,
        isLocked: false,
        onPick: () => undefined,
        onBack: () => undefined,
      }),
    );
    expect(named).toContain(CAKE.title);
    expect(named).toContain(lesson.practiceKo.same);
    expect(named).toContain("어떤 글로 해 볼까요?");
    expect(named).not.toContain("이야기");
  });
});

describe("비문학 수업에서 글을 부르는 말", () => {
  const fact = { ...lesson, genreKo: "비문학" as const };
  it("'이야기'를 '글'로 바꾸고 조사를 맞춘다", () => {
    for (const [from, to] of [
      ["오늘의 이야기", "오늘의 글"],
      ["이야기를 펴 보고", "글을 펴 보고"],
      ["이야기는 짧아요", "글은 짧아요"],
      ["아까 보던 이야기예요", "아까 보던 글이에요"],
      ["이야기에", "글에"],
      ["이야기 확인은 하지 않았어요.", "읽기 확인은 하지 않았어요."],
      ["비교하기", "비교하기"],
    ] as const)
      expect(asText(from)).toBe(to);
  });
  it("비문학 수업에서만 바꾼다", () => {
    const at = (over: object) => wordingOf(viewOf(over))("오늘의 이야기");
    expect(at({ lesson: fact })).toBe("오늘의 글");
    expect(at({ lesson })).toBe("오늘의 이야기");
    expect(at({})).toBe("오늘의 이야기");
  });
  it("글을 읽는 종이의 이름도 비문학 수업에서만 다르다", () => {
    const labelIn = (over: object) => {
      const paper = topPaper(papersOf(viewOf({ desk: storyDesk, ...over })));
      return paper && labelOf(paper.stage);
    };
    expect(labelIn({ lesson: fact })).toBe("글 읽기");
    expect(labelIn({ lesson })).toBe("이야기 읽기");
    expect(labelIn({})).toBe("이야기 읽기");
  });
  it("고르기 종이의 이름은 '알맞은 답 고르기'다", () => {
    const labelIn = (over: object) => {
      const paper = topPaper(papersOf(viewOf({ desk: chooseDesk(), ...over })));
      return paper && labelOf(paper.stage);
    };
    expect(labelIn({ lesson: fact })).toBe("알맞은 답 고르기");
    expect(labelIn({ lesson })).toBe("알맞은 답 고르기");
    // 새 글(n1)의 고르기는 활동에도 글이 들어 있어 시안의 표에서 '읽고 답하기'로 불린다
    const own = chooseDesk();
    const stage = { ...own.stage, story: CAKE } as LiveDesk["stage"];
    expect(labelIn({ lesson, desk: { ...own, id: "n1b", stage } })).toBe(
      "알맞은 답 고르기",
    );
    // 새 문장 하나를 읽는 종이의 이름은 그대로다
    const one = { ...CAKE, sentences: CAKE.sentences.slice(0, 1) };
    const single = { ...own.stage, story: one } as LiveDesk["stage"];
    expect(
      labelIn({ lesson, desk: { ...own, story: null, stage: single } }),
    ).toBe("새 문장 읽기");
    // 끝 종이의 횟수도 같은 이름이다(recap.tsx)
    expect(wordingOf(viewOf({ lesson }))("알맞은 말 고르기")).toBe(
      "알맞은 답 고르기",
    );
  });
});
