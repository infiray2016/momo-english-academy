// '문제 없이 가르치는 차례'의 화면: 답 없이 넘기는 단추 · 이미 한 활동의 종이 · 읽는 문장 짚기 · 글 전체 듣기.

import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Classroom } from "@/components/tutor/classroom";
import { ReadAllButton } from "@/components/tutor/kept";
import { initialState, reduce } from "@/components/tutor/lesson-state";
import {
  deskKeyOf,
  drafted,
  hasNewAnswer,
  NO_EDIT,
  papersOf,
  passKoOf,
  playOf,
  quietDeskOf,
  readPointOf,
  topPaper,
} from "@/components/tutor/papers";
import { isTaskOpen } from "@/components/tutor/parts/player";
import type { Lesson } from "@/components/tutor/use-lesson";
import type { NowReading } from "@/components/tutor/voice/speech";
import type { LiveDesk, LiveView } from "@/core/tutor/reading/contract";
import {
  answerOf,
  buildDesk,
  deskOf,
  didDeskOf,
  stepOf,
  viewOf,
} from "../fixtures/tutor/screen/views";

const voice = vi.hoisted(() => ({
  isOn: false,
  canSound: true,
  playing: null as string | null,
  now: null as unknown,
}));
vi.mock("@/components/tutor/voice/speech", () => ({
  useIsSoundOn: () => voice.isOn,
  useCanHear: () => voice.isOn && voice.canSound,
  useNowReading: () => voice.now,
  useSpeech: () => ({ playing: voice.playing, readAll: () => undefined }),
  useVoiceState: () => ({
    playing: null,
    now: null,
    isAsleep: false,
    hasFailed: false,
  }),
}));
vi.mock("@/components/tutor/voice/teacher-voice", () => ({
  useTeacherVoice: () => undefined,
}));
beforeEach(() =>
  Object.assign(voice, {
    isOn: false,
    canSound: true,
    playing: null,
    now: null,
  }),
);

const RATES = { en: 1, ko: 1 };
const nothing = () => undefined;
const htmlOf = <P extends object>(part: FunctionComponent<P>, props: P) =>
  renderToStaticMarkup(createElement(part, props));
const roomOf = (over: Partial<LiveView>, state: object = {}) => {
  const view = viewOf(over);
  const lesson = {
    state: { ...initialState, view, ...state },
    dispatch: nothing,
    seconds: () => 0,
  } as unknown as Lesson;
  const sound = { isOn: voice.isOn, toggle: nothing };
  return htmlOf(Classroom, { view, lesson, sound });
};
/** 큰 단추의 글. 없으면 null. */
const mainOf = (html: string) =>
  /<button[^>]*data-main=""[^>]*>([^<]*)</.exec(html)?.[1] ?? null;
const DID_KO = "아까 한 거예요";
const answered = (desk: LiveDesk, answer: string, mark: "right" | null) => ({
  desk,
  trail: [stepOf(1, desk, answerOf(answer), { mark })],
});
/** 지금 종이에 넣은 것이 있는 상태. */
const editOf = (over: Partial<LiveView>, draft: object) => ({
  edit: drafted(NO_EDIT, deskKeyOf(viewOf(over)), draft),
});

describe("답 없이 넘기는 단추", () => {
  it("이야기 종이와 이미 한 활동은 '계속해요', 쪽지와 견주기는 '다 봤어요'다", () => {
    expect(passKoOf(deskOf("m1"))).toBe("계속해요");
    expect(passKoOf(didDeskOf("m2"))).toBe("계속해요");
    expect(passKoOf(deskOf("m5"))).toBe("다 봤어요");
    expect(passKoOf(deskOf("m18"))).toBe("다 봤어요");
    expect(passKoOf(deskOf("m2"))).toBeNull();
    // 칸이 없는 지난 기록에서는 보기만 하는 종이만 넘긴다
    expect(passKoOf(deskOf("m1", { canPass: undefined }))).toBe("계속해요");
    expect(passKoOf(didDeskOf("m2", { canPass: undefined }))).toBeNull();
  });
  it("긴 글의 수업에서는 새 글 종이도 '계속해요'다", () => {
    const fresh = deskOf("m1", { isNewStory: true });
    expect(passKoOf(fresh, { isLong: true })).toBe("계속해요");
    expect(passKoOf({ ...fresh, canPass: false }, { isLong: true })).toBeNull();
  });
  it("34단어 수업에서 추가 연습의 새 글 종이는 '다 읽었어요'다. 그 글의 문제와 다른 종이의 이름은 그대로다", () => {
    const fresh = deskOf("m1", { isNewStory: true });
    expect(passKoOf(fresh)).toBe("다 읽었어요");
    expect(mainOf(roomOf({ desk: fresh }))).toBe("다 읽었어요");
    expect(passKoOf(deskOf("m1", { isNewStory: false }))).toBe("계속해요");
    expect(passKoOf({ ...fresh, canPass: false })).toBeNull();
  });
  it("화면의 큰 단추가 그 이름이고, 넘길 수 있는 종이에는 '모르겠어요'가 없다", () => {
    for (const [desk, ko] of [
      [deskOf("m1"), "계속해요"],
      [deskOf("m1", { done: true }), "계속해요"],
      [deskOf("m5"), "다 봤어요"],
    ] as const) {
      const html = roomOf({ desk });
      expect(mainOf(html)).toBe(ko);
      expect(html).not.toMatch(/data-main=""[^>]*disabled/);
      expect(html).not.toContain("모르겠어요");
      expect(html).toContain("질문하기");
      expect(html).not.toContain(DID_KO);
    }
    const open = roomOf({ desk: deskOf("m2") });
    expect(mainOf(open)).toBe("이걸로 할래요");
    expect(open).toContain("모르겠어요");
  });
  it("기다리는 동안과 마치자는 쪽지가 있는 동안에는 보이지 않는다", () => {
    const desk = deskOf("m1", { done: true });
    expect(mainOf(roomOf({ desk, phase: "teacher" }))).toBeNull();
    const offered = roomOf({ desk, closeOffer: true });
    expect(mainOf(offered)).toBeNull();
    expect(offered).toContain("close-slip");
  });
});

describe("이미 한 활동의 종이", () => {
  const over = answered(didDeskOf("m2"), "버스를 타고", "right");
  it("낸 답과 표시가 남아 있고, 큰 단추는 '계속해요', 꼬리표는 이미 한 활동이다", () => {
    const html = roomOf(over);
    expect(mainOf(html)).toBe("계속해요");
    expect(html).toContain(DID_KO);
    expect(html).toMatch(/aria-pressed="true"[^>]*>버스를 타고/);
    expect(html).toContain("맞아요");
    expect(html).not.toContain("모르겠어요");
  });
  it("방금 낸 답의 응답을 기다리는 동안에는 이미 한 활동이라고 하지 않는다", () => {
    for (const phase of ["teacher", "stalled"] as const)
      expect(roomOf({ ...over, phase })).not.toContain(DID_KO);
  });
  it("돌아온 활동을 이미 했으면 '아까 하던 활동'이라고 하지 않는다", () => {
    const html = roomOf({ ...over, deskIsBack: true });
    expect(html).toContain(DID_KO);
    expect(html).not.toContain("아까 하던 거예요");
  });
  it("답을 바꾸면 내는 단추가 되고, 같은 답을 다시 누르면 '계속해요'와 표시가 그대로다", () => {
    const changed = roomOf(over, editOf(over, { picked: "걸어서" }));
    expect(mainOf(changed)).toBe("이걸로 할래요");
    expect(changed).not.toContain("맞아요");
    expect(changed).not.toContain("모르겠어요");
    const again = roomOf(over, editOf(over, { picked: "버스를 타고" }));
    expect(mainOf(again)).toBe("계속해요");
    expect(again).toContain("맞아요");
  });
  it("틀림 표시를 받은 답을 다시 누르면 지금처럼 다시 낼 수 있다", () => {
    const desk = deskOf("m2", { done: true });
    const trail = [stepOf(1, desk, answerOf("걸어서"), { mark: "wrong" })];
    const wrong = { desk, trail };
    const html = roomOf(wrong, editOf(wrong, { picked: "걸어서" }));
    expect(mainOf(html)).toBe("이걸로 할래요");
    expect(html).not.toMatch(/data-main=""[^>]*disabled/);
  });
  it("만든 문장과 쓴 글도 바꾼 때에만 새 답이다", () => {
    const sheetOf = (view: Partial<LiveView>, draft: object) => {
      const { edit } = editOf(view, draft);
      const top = topPaper(papersOf(viewOf(view), edit));
      if (!top) throw new Error("종이가 없다");
      return top;
    };
    const build = answered(
      buildDesk({ done: true, canPass: true }),
      "My brother takes the bus",
      null,
    );
    const { slots } = sheetOf(build, {}).draft;
    expect(slots).not.toContain(null);
    expect(hasNewAnswer(sheetOf(build, {}))).toBe(false);
    // 카드를 하나 뺀 동안에는 낼 것이 없다
    const partial = slots.map((t, i) => (i === 0 ? null : t));
    expect(hasNewAnswer(sheetOf(build, { slots: partial }))).toBe(false);
    expect(hasNewAnswer(sheetOf(build, { slots: slots.toReversed() }))).toBe(
      true,
    );
    const desk = didDeskOf("m7");
    const given = { kind: "write", text: "버스를 타요" } as const;
    const wrote = { desk, trail: [stepOf(1, desk, given)] };
    expect(hasNewAnswer(sheetOf(wrote, { text: "버스를 타요 " }))).toBe(false);
    expect(hasNewAnswer(sheetOf(wrote, { text: "버스를 타요." }))).toBe(true);
    expect(mainOf(roomOf(wrote))).toBe("계속해요");
  });
  it("넘길 때 보낸 낱말은 같은 종이에서 다시 넘길 때 또 보내지 않는다", () => {
    const view = viewOf({ desk: deskOf("m1") });
    const open = { ...initialState, view };
    const looked = reduce(open, { type: "looked", word: "early" });
    const given = { kind: "seen" as const, words: ["early"], seconds: 1 };
    const sent = { ...looked, sent: { turn: 1, given } };
    const desk = deskOf("m1", { done: true });
    const after = reduce(sent, {
      type: "view",
      view: viewOf({ desk, trail: [stepOf(1, desk, given)] }),
      since: 0,
      isReply: true,
    });
    expect(looked.edit.looked).toEqual(["early"]);
    expect(after.edit.looked).toEqual([]);
  });
});

describe("읽는 문장을 글에서 짚음", () => {
  const reading = (over: Partial<NowReading> = {}): NowReading => ({
    key: "say:1",
    text: "my brother wakes up early",
    lang: "en",
    ...over,
  });
  const pointOn = (id: string, now: NowReading | null) => {
    const top = topPaper(papersOf(viewOf({ desk: deskOf(id) })));
    return top ? readPointOf(top, now) : undefined;
  };
  const lineOf = (html: string, id: string) =>
    new RegExp(`<li data-sentence="${id}" class="([^"]*)"`).exec(html)?.[1];
  it("대소문자 · 문장 부호 · 띄어쓰기를 빼고 같은 문장을 찾는다", () => {
    expect(pointOn("m1", reading())).toEqual({ sentenceId: "s1", word: null });
    expect(pointOn("m1", reading({ text: "wakes up" }))).toBeNull();
    expect(pointOn("m1", reading({ lang: "ko" }))).toBeNull();
    expect(pointOn("m1", null)).toBeNull();
    // 글이 그려지지 않는 종이와, 짚은 문장이 답으로 보이는 답 찾기
    expect(pointOn("m5", reading())).toBeNull();
    expect(pointOn("m4", reading())).toBeNull();
    // 아이가 누른 문장은 종이가 스스로 표시한다
    expect(pointOn("m1", reading({ key: "s1" }))).toBeNull();
  });
  it("읽는 동안에는 선생님의 짚기보다 앞서고, 다 읽으면 돌아간다", () => {
    const over = { point: { sentenceId: "s3", word: null } };
    voice.now = reading();
    const during = roomOf(over);
    expect(lineOf(during, "s1")).toContain("is-pointed");
    expect(lineOf(during, "s3")).not.toContain("is-pointed");
    voice.now = null;
    const after = roomOf(over);
    expect(lineOf(after, "s1")).not.toContain("is-pointed");
    expect(lineOf(after, "s3")).toContain("is-pointed");
  });
  it("찾기가 놓인 동안에는 짚지 않는다", () => {
    voice.now = reading();
    expect(roomOf({ desk: deskOf("m4") })).not.toContain("is-pointed");
  });
  it("선생님이 짚은 두 낱말 표현은 이야기 종이에서 함께 강조된다", () => {
    for (const word of ["wakes up", "wake up"])
      expect(roomOf({ point: { sentenceId: "s1", word } })).toMatch(
        /class="marked"><span class="word-in">wakes up</,
      );
    // 낱말 목록에 없는 표현은 낱말마다 강조된다
    const html = roomOf({ point: { sentenceId: "s5", word: "the bus" } });
    expect(html.match(/class="marked"/g)).toHaveLength(2);
  });
});

describe("이야기 쪽지의 듣기 안내", () => {
  it("소리를 낼 수 없는 서버에서는 '누르면 들려요'만 빼고, 낼 수 있으면 그대로 둔다", () => {
    const HEAR_KO = "문장을 누르면 들려요.";
    const WORD_KO = "모르는 낱말을 누르면 뜻이 나와요.";
    const ready = roomOf({
      voice: { mode: "real", isReady: true, rates: RATES },
    });
    expect(ready).toContain(`${HEAR_KO} ${WORD_KO}`);
    for (const none of [
      { mode: "real", isReady: false, rates: RATES },
      { mode: "off", isReady: false, rates: RATES },
      undefined,
    ] as const) {
      const html = roomOf({ voice: none });
      expect(html).not.toContain("들려요");
      expect(html).toContain(WORD_KO);
    }
  });
  it("소리를 낼 수 없는 서버에서도 지금 놓인 이야기 종이의 쪽지는 '지나온 할 일'이 아니다", () => {
    for (const voice of [
      { mode: "real", isReady: true, rates: RATES },
      { mode: "off", isReady: false, rates: RATES },
    ] as const) {
      const html = roomOf({ voice });
      expect(html).toContain("kind-story");
      expect(html).not.toContain("지나온 할 일");
    }
  });
  it("소리 안내를 뺀 종이도 맨 위에 있을 때만 지금 할 일이고, 앞 종이는 지나온 할 일이다", () => {
    const papers = papersOf(
      viewOf({
        desk: deskOf("m2"),
        deskPutAt: 1,
        trail: [stepOf(1, deskOf("m1"), { kind: "seen", words: [] })],
      }),
    );
    const from = { no: 1, say: [], point: null, said: null, isThinking: false };
    const story = papers.list.find((p) => p.stage.kind === "story");
    if (!story) throw new Error("story");
    const isOpen = (topKey: string | null) => {
      const desk = quietDeskOf(
        playOf({ ...from, papers: { ...papers, topKey } }),
        story,
      );
      // 안내를 뺀 새 종이가 넘어간다
      expect(desk.paper).not.toBe(story);
      return isTaskOpen(desk.play, desk.paper);
    };
    expect(isOpen(story.key)).toBe(true);
    expect(isOpen(papers.topKey)).toBe(false);
  });
});

describe("'글 전체 듣기'", () => {
  const buttonOf = (id: string) => {
    const top = topPaper(papersOf(viewOf({ desk: deskOf(id) })));
    return top ? htmlOf(ReadAllButton, { paper: top }) : "";
  };
  it("소리가 켜져 있고 낼 수 있고 이야기 종이일 때만 있고, 읽는 중에는 '그만 듣기'다", () => {
    expect(buttonOf("m1")).toBe("");
    voice.isOn = true;
    expect(buttonOf("m1")).toContain("글 전체 듣기");
    voice.canSound = false;
    expect(buttonOf("m1")).toBe("");
    voice.canSound = true;
    expect(buttonOf("m2")).toBe("");
    voice.playing = "all:m1#1";
    expect(buttonOf("m1")).toContain("그만 듣기");
  });
});
