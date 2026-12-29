// 기본 수업을 마친 뒤의 화면(13절 C333): 쪽지의 세 선택 · 더 풀 이야기를 고르는 종이 · 질문 종이와 예시 카드 · 끝 종이의 갈래.
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AfterChoice,
  AskPaper,
  afterKindOf,
  MorePaper,
} from "@/components/tutor/after-paper";
import { Classroom } from "@/components/tutor/classroom";
import {
  initialState,
  type LessonState,
  reduce,
} from "@/components/tutor/lesson-state";
import { Recap, RecapRoom } from "@/components/tutor/recap";
import {
  isTaught,
  recapGroupsOf,
  talksBesideAsks,
} from "@/components/tutor/recap-parts";
import type { Lesson } from "@/components/tutor/use-lesson";
import {
  type Kept,
  keepStoreOf,
  keptOf,
  restoredOf,
} from "@/components/tutor/voice/drafts";
import type {
  LiveHelp,
  LiveLessonInfo,
  LiveRecap,
  LiveView,
} from "@/core/tutor/reading/contract";
import {
  afterOf,
  answerOf,
  deskOf,
  doneViewOf,
  itemOf,
  LIMIT_KO,
  limitMoreOf,
  recapOf,
  stepOf,
  talkOf,
  viewOf,
} from "../fixtures/tutor/screen/views";

/** 화면이 부품에 넘긴 것. 누르는 일을 흉내 내는 데 쓴다. opened 는 아이가 연 종이다. */
const made = vi.hoisted(() => ({
  opened: null as "more" | "ask" | null,
  more: null as Parameters<typeof MorePaper>[0] | null,
  ask: null as Parameters<typeof AskPaper>[0] | null,
}));
vi.mock("@/components/tutor/after-paper", async (load) => {
  const all = await load<typeof import("@/components/tutor/after-paper")>();
  return {
    ...all,
    // 글로 그리는 시험에서는 누를 수 없어, 누른 뒤의 상태를 넣는다. 나머지 조건은 진짜 함수가 본다
    afterKindOf: (...[view, , isChoosing]: Parameters<typeof afterKindOf>) =>
      all.afterKindOf(
        view,
        made.opened && { turn: view.turn, kind: made.opened },
        isChoosing,
      ),
    MorePaper: (props: Parameters<typeof MorePaper>[0]) => {
      made.more = props;
      return createElement(all.MorePaper, props);
    },
    AskPaper: (props: Parameters<typeof AskPaper>[0]) => {
      made.ask = props;
      return createElement(all.AskPaper, props);
    },
  };
});
beforeEach(() => {
  made.opened = null;
  made.more = null;
  made.ask = null;
});

const nothing = () => undefined;
const sound = { isOn: false, toggle: nothing };
const htmlOf = <P extends object>(part: FunctionComponent<P>, props: P) =>
  renderToStaticMarkup(createElement(part, props));
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ")
    .trim();
/** 단추마다의 글과 태그. */
const buttonsOf = (html: string) =>
  [...html.matchAll(/(<button[^>]*>)(.*?)<\/button>/g)].map(
    ([, tag = "", inside = ""]) => ({ tag, text: textOf(inside) }),
  );
const roomOf = (
  view: LiveView,
  state: Partial<LessonState> = {},
  hand: Partial<Pick<Lesson, "act" | "dispatch">> = {},
) =>
  htmlOf(Classroom, {
    view,
    lesson: {
      state: { ...initialState, view, ...state },
      dispatch: nothing,
      act: nothing,
      seconds: () => 0,
      ...hand,
    } as unknown as Lesson,
    sound,
  });
const paperOf = (html: string) =>
  /<article[\s\S]*?<\/article>/.exec(html)?.[0] ?? "";

const MORE = "문제 더 풀래요";
const ASK = "선생님께 질문할래요";
const END = "여기서 끝낼래요";
const GO_ON = "하던 것 이어서 할래요";
const done = deskOf("m2", { done: true });

describe("마친 뒤의 쪽지", () => {
  const waysOf = (view: LiveView) => {
    const html = roomOf(view);
    return buttonsOf(html.slice(html.indexOf("close-slip")))
      .map((b) => b.text)
      .filter((t) => [MORE, ASK, END, GO_ON, "더 물어볼래요"].includes(t));
  };
  it("문제 더 풀기 · 질문하기 · 끝내기 셋이고, 활동의 단추와 책상 아래의 '질문하기'는 없다", () => {
    const view = doneViewOf({}, { desk: done });
    expect(waysOf(view)).toEqual([MORE, ASK, END]);
    const html = roomOf(view);
    expect(html).not.toContain("data-main");
    expect(textOf(html)).not.toMatch(/모르겠어요|질문하기|더 물어볼래요/);
  });
  it("부모님이 허용하지 않았거나 남은 문제가 없으면(more 가 null) '문제 더 풀래요'가 없다", () => {
    expect(waysOf(doneViewOf({ more: null }, { desk: done }))).toEqual([
      ASK,
      END,
    ]);
  });
  it("추가 연습 묶음이 도는 동안에는 서버가 새 묶음을 받지 않으므로 '문제 더 풀래요' 대신 '하던 것 이어서 할래요'가 있다", () => {
    const practice = { no: 1, from: "same", size: 2, tried: 1 } as const;
    const slipOf = (desk: LiveView["desk"]) =>
      waysOf(
        doneViewOf({ practice }, { desk, closeOffer: true, deskPutAt: 4 }),
      );
    expect(slipOf(deskOf("m4"))).toEqual([ASK, END, GO_ON]);
    // 방금 문항을 맞혀 책상이 끝났어도 묶음에는 풀 것이 남아 있다
    expect(slipOf(done)).toEqual([ASK, END, GO_ON]);
  });
  it("도는 묶음이 있으면 고르는 종이도 열리지 않는다", () => {
    made.opened = "more";
    const practice = { no: 1, from: "same", size: 2, tried: 1 } as const;
    roomOf(doneViewOf({ practice }, { desk: deskOf("m4") }));
    expect(made.more).toBeNull();
    // 묶음이 없으면 같은 상태에서 열린다
    roomOf(doneViewOf({}, { desk: deskOf("m4") }));
    expect(made.more).not.toBeNull();
  });
  it("하던 활동이 있으면 '하던 것 이어서 할래요'를 맨 끝에 덧붙이고, 셋과 다른 모양이다", () => {
    const view = doneViewOf({}, { desk: deskOf("m2") });
    expect(waysOf(view)).toEqual([MORE, ASK, END, GO_ON]);
    const tagOf = (ko: string) =>
      buttonsOf(roomOf(view)).find((b) => b.text === ko)?.tag;
    // 셋은 모양이 한 글자도 다르지 않다
    expect(tagOf(ASK)).toBe(tagOf(MORE));
    expect(tagOf(END)).toBe(tagOf(MORE));
    expect(tagOf(GO_ON)).not.toBe(tagOf(MORE));
  });
  it("마치기 전에 스스로 편 쪽지는 지금 그대로다", () => {
    const html = roomOf(viewOf({ desk: done, closeOffer: true, after: null }));
    expect(textOf(html)).toContain("더 물어볼래요");
    expect(textOf(html)).not.toMatch(/문제 더 풀래요|질문할래요/);
  });
  it("선생님의 말이 다 나오기 전에는 펴지지 않는다", () => {
    const say = [{ type: "talk", ko: "잘 읽었어요." }] as const;
    expect(roomOf(doneViewOf({}, { say: [...say] }))).not.toContain(MORE);
  });
});

describe("책상에 놓일 종이", () => {
  const view = doneViewOf();
  const ask: AfterChoice = { turn: 4, kind: "ask" };
  it("아이가 연 그 차례에만 있고, 차례가 바뀌거나 쪽지가 없으면 닫힌다", async () => {
    const real = await vi.importActual<
      typeof import("@/components/tutor/after-paper")
    >("@/components/tutor/after-paper");
    const kindOf = real.afterKindOf;
    expect(kindOf(view, ask, true)).toBe("ask");
    expect(kindOf(view, null, true)).toBeNull();
    expect(kindOf({ ...view, turn: 5 }, ask, true)).toBeNull();
    expect(kindOf(view, ask, false)).toBeNull();
    expect(kindOf({ ...view, phase: "teacher" }, ask, true)).toBeNull();
    expect(kindOf({ ...view, after: null }, ask, true)).toBeNull();
    const more: AfterChoice = { turn: 4, kind: "more" };
    expect(kindOf(view, more, true)).toBe("more");
    expect(kindOf(doneViewOf({ more: null }), more, true)).toBeNull();
  });
  it("열린 동안에는 쪽지와 활동의 종이와 '질문하기'가 없고, '그만할래요'는 남는다", () => {
    for (const [kind, title] of [
      ["more", "문제 더 풀기"],
      ["ask", "선생님께 질문하기"],
    ] as const) {
      made.opened = kind;
      const html = roomOf(view);
      expect(html.match(/<article/g)).toHaveLength(1);
      expect(textOf(paperOf(html))).toContain(title);
      expect(html).not.toMatch(/close-slip|data-main|ask-button|data-paper="m/);
      const close = buttonsOf(html).find((b) => b.text === "그만할래요");
      expect(close?.tag).toContain('aria-expanded="false"');
      expect(close?.tag).not.toContain("disabled");
      expect(buttonsOf(html).map((b) => b.text)).toContain("돌아가기");
    }
  });
});

describe("더 풀 이야기를 고르는 종이", () => {
  const SAME = "지금 읽은 이야기로 더 연습하기";
  const NEW = "새로운 짧은 글로 도전하기";
  const TITLE = "My Brother's Morning";
  const NEW_LINE = "처음 보는 짧은 글이에요.";
  const sidesOf = (more: Partial<NonNullable<LiveView["after"]>["more"]>) => {
    made.opened = "more";
    const base = afterOf().more;
    if (!base) throw new Error("more");
    return buttonsOf(roomOf(doneViewOf({ more: { ...base, ...more } }))).filter(
      (b) => b.tag.includes("more-side"),
    );
  };
  it("두 쪽이 같은 모양이고, 추천과 까닭은 권하는 한쪽에만 붙는다", () => {
    const whyKo = "까닭 한 줄이에요.";
    for (const [recommend, best, other] of [
      ["new", 1, 0],
      ["same", 0, 1],
    ] as const) {
      const sides = sidesOf({ recommend, whyKo });
      expect(sides.map((s) => s.text.startsWith(SAME))).toEqual([true, false]);
      expect(sides[1]?.text.startsWith(NEW)).toBe(true);
      expect(sides[0]?.tag).toBe(sides[1]?.tag);
      expect(sides[best]?.text).toContain(`추천 ${whyKo}`);
      expect(sides[other]?.text).not.toMatch(/추천|까닭/);
    }
  });
  it("두 쪽 모두 어느 이야기인지 한 줄로 알리고, 추천과 까닭은 그 아래에 있다", () => {
    const [same, fresh] = sidesOf({ recommend: "same", whyKo: "까닭이에요." });
    expect(same?.text).toBe(`${SAME} ${TITLE} 2문제 추천 까닭이에요.`);
    expect(fresh?.text).toBe(`${NEW} ${NEW_LINE} 2문제`);
  });
  it("묶음 수의 한계에 닿은 쪽은 서버의 글을 그대로 보이고, 다른 쪽은 고를 수 있다", () => {
    const [same, fresh] = sidesOf(limitMoreOf("same"));
    expect(same?.tag).toContain("disabled");
    expect(same?.text).toBe(`${SAME} ${TITLE} ${LIMIT_KO}`);
    expect(fresh?.tag).not.toContain("disabled");
    expect(fresh?.text).toContain("추천");
  });
  it("새 이야기를 고를 수 없으면 '처음 보는' 이야기가 있다고 적지 않는다", () => {
    const fresh = sidesOf(limitMoreOf("new"))[1];
    expect(fresh?.text).toBe(`${NEW} ${LIMIT_KO}`);
  });
  it("고를 수 없는 쪽은 누를 수 없고 서버가 준 말이 보인다. 추천도 붙지 않는다", () => {
    const blockedKo = "이 이야기의 문제는 다 풀었어요.";
    const [same, fresh] = sidesOf({
      same: { count: 0, blockedKo },
      recommend: "same",
    });
    expect(same?.tag).toContain("disabled");
    expect(same?.text).toBe(`${SAME} ${TITLE} ${blockedKo}`);
    expect(fresh?.tag).not.toContain("disabled");
  });
  it("문제의 수를 적는다. 하나만 남았으면 '1문제'다", () => {
    const [same, fresh] = sidesOf({ same: { count: 1, blockedKo: null } });
    expect(same?.text).toContain("1문제");
    expect(fresh?.text).toContain("2문제");
  });
  it("고르면 그 쪽의 추가 연습을 보낸다", () => {
    const act = vi.fn<Lesson["act"]>();
    made.opened = "more";
    roomOf(doneViewOf(), {}, { act });
    made.more?.onPick("same");
    expect(act.mock.calls.map(([given]) => given)).toEqual([
      { kind: "practice", from: "same" },
    ]);
  });
});

describe("질문 종이", () => {
  const cards = afterOf().askCards;
  const [CARD = ""] = cards;
  const openAsk = (
    state: Partial<LessonState> = {},
    hand: Parameters<typeof roomOf>[2] = {},
    after: Parameters<typeof doneViewOf>[0] = {},
  ) => {
    made.opened = "ask";
    return roomOf(doneViewOf(after), state, hand);
  };
  it("예시 카드 · 입력창 · 보내기 · 돌아가기가 있고, 빈 칸은 보낼 수 없다", () => {
    const html = openAsk();
    const texts = buttonsOf(paperOf(html)).map((b) => b.text);
    expect(texts).toEqual([...cards, "보내기", "돌아가기"]);
    expect(html).toContain('aria-label="선생님께 물어볼 말"');
    const sendOf = (h: string) =>
      buttonsOf(h).find((b) => b.text === "보내기")?.tag;
    expect(sendOf(html)).toContain("disabled");
    expect(sendOf(openAsk({ talkText: "  " }))).toContain("disabled");
    expect(sendOf(openAsk({ talkText: "왜요?" }))).not.toContain("disabled");
  });
  it("카드가 없어도 직접 쓸 수 있다", () => {
    const html = openAsk({}, {}, { askCards: [] });
    expect(html).toContain("<textarea");
    expect(textOf(html)).not.toContain("카드를 누르면");
  });
  it("안내 글은 밀리는 자리 밖에 있어, 카드를 밀어도 잘리지 않는다", () => {
    const [before = "", scrolled = ""] = openAsk().split(
      '<div class="paper-body">',
    );
    expect(textOf(before)).toContain("카드를 누르면 아래 칸에 적혀요.");
    expect(textOf(scrolled)).not.toContain("카드를 누르면");
    expect(textOf(scrolled)).toContain(CARD);
  });
  it("카드를 누르면 칸만 채우고 보내지 않는다", () => {
    const act = vi.fn();
    const dispatch = vi.fn();
    openAsk({}, { act, dispatch });
    made.ask?.onCard(CARD);
    expect(act).not.toHaveBeenCalled();
    expect(dispatch.mock.calls).toEqual([
      [{ type: "talk", text: CARD, card: CARD }],
    ]);
  });
  /** 상태가 바뀌는 것까지 이어서, 보낼 때의 입력을 본다. */
  const sentAfter = (...steps: { text: string; card?: string }[]) => {
    let state: LessonState = { ...initialState, view: doneViewOf() };
    for (const step of steps) state = reduce(state, { type: "talk", ...step });
    const act = vi.fn<Lesson["act"]>();
    openAsk(state, { act });
    made.ask?.onSend(state.talkText.trim());
    return act.mock.calls[0]?.[0];
  };
  it("cardKo: 카드 그대로와 고친 글에는 그 카드를, 직접 쓴 글에는 아무것도 붙이지 않는다", () => {
    const filled = { text: CARD, card: CARD };
    expect(sentAfter(filled)).toEqual({
      kind: "talk",
      text: CARD,
      cardKo: CARD,
    });
    expect(sentAfter(filled, { text: `${CARD} 또요` })).toEqual({
      kind: "talk",
      text: `${CARD} 또요`,
      cardKo: CARD,
    });
    expect(sentAfter({ text: "왜요?" })).toEqual({
      kind: "talk",
      text: "왜요?",
    });
  });
  it("칸을 모두 비우면 카드를 잊고, 다른 카드를 누르면 글과 카드가 함께 바뀐다", () => {
    const filled = { text: CARD, card: CARD };
    expect(sentAfter(filled, { text: " " }, { text: "왜요?" })).toEqual({
      kind: "talk",
      text: "왜요?",
    });
    const other = cards[1] ?? "";
    expect(
      sentAfter({ text: "쓰던 글" }, filled, { text: other, card: other }),
    ).toEqual({ kind: "talk", text: other, cardKo: other });
  });
  it("보낸 것을 서버가 받으면 글과 카드가 비고, 응답 없이 닫히면 함께 돌아온다", () => {
    const given = { ...talkOf("왜요?"), cardKo: CARD };
    const sending: LessonState = {
      ...initialState,
      view: doneViewOf(),
      talkText: "왜요?",
      talkCard: CARD,
      isSending: true,
      sent: { turn: 5, given } as LessonState["sent"],
    };
    const got = (state: LessonState, view: LiveView) =>
      reduce(state, { type: "view", view, since: state.heard, isReply: true });
    const pending = { turn: 5, round: 1, given } as LiveView["pending"];
    const waiting = got(
      sending,
      doneViewOf({}, { phase: "teacher", closeOffer: false, pending }),
    );
    expect([waiting.talkText, waiting.talkCard]).toEqual(["", null]);
    const step = stepOf(5, done, given as ReturnType<typeof talkOf>, {
      noReply: "cancelled",
    });
    const back = got(waiting, doneViewOf({}, { turn: 5, trail: [step] }));
    expect([back.talkText, back.talkCard]).toEqual(["왜요?", CARD]);
  });
  it("새로 고쳐도 적던 글과 카드가 되살아나고, 카드를 적지 않던 저장 값도 읽는다", () => {
    const view = doneViewOf();
    const box = new Map<string, string>();
    const store = keepStoreOf(
      () => ({
        getItem: (k) => box.get(k) ?? null,
        setItem: (k, v) => void box.set(k, v),
        removeItem: (k) => void box.delete(k),
      }),
      "live-1",
    );
    const { edit, aside } = initialState;
    const typing = { edit, aside, talkText: "He는요?", isTalkOpen: false };
    store.write(keptOf(view, { ...typing, talkCard: CARD }));
    const kept = store.read();
    expect(restoredOf(view, kept)).toMatchObject({
      talkText: "He는요?",
      talkCard: CARD,
    });
    const { talkCard: _, ...old } = kept as Kept;
    expect(restoredOf(view, old).talkCard).toBeNull();
  });
});

describe("끝 종이의 갈래", () => {
  const right = { childText: "버스", outcome: "unaided" } as const;
  const tally = { tried: 2, unaided: 1, aided: 1, missed: 0 };
  const ASKED = "He는 누구를 가리켜요?";
  const full = (over: Partial<LiveRecap> = {}) =>
    recapOf({
      items: [
        itemOf(1, "choose", "배우며 물음", {
          ...right,
          part: { kind: "teach" },
        }),
        itemOf(2, "choose", "확인 물음", {
          ...right,
          outcome: "aided",
          part: { kind: "check" },
        }),
        itemOf(4, "choose", "더 푼 물음", {
          ...right,
          part: { kind: "practice", no: 1, from: "new" },
        }),
      ],
      talks: ["왜요?", ASKED],
      base: { doneAt: 3, check: { ...tally, tried: 3 } },
      practices: [
        {
          no: 1,
          from: "new",
          storyTitle: "My Sister's Lunch",
          size: 2,
          tally: { ...tally, tried: 1 },
          isStopped: true,
        },
      ],
      asks: [{ turn: 5, text: ASKED, from: "card", noReply: null }],
      ...over,
    });
  const endOf = (recap: LiveRecap, lesson?: LiveLessonInfo) =>
    htmlOf(RecapRoom, {
      view: viewOf({ phase: "closed", recap, ...(lesson && { lesson }) }),
      sound,
      onAgain: nothing,
    });
  /** 갈래의 이름마다 그 안의 글. */
  const partsIn = (html: string) =>
    new Map(
      [
        ...html.matchAll(/<section class="part[^>]*>([\s\S]*?)<\/section>/g),
      ].map(([, inside = ""]) => {
        const [head = "", rest = ""] = inside.split("</h3>");
        return [textOf(head), textOf(rest)];
      }),
    );
  it("배우면서 · 이야기 확인 · 더 풀어 본 것 · 질문을 가른다", () => {
    const parts = partsIn(endOf(full()));
    expect([...parts.keys()]).toEqual([
      "오늘의 이야기",
      "배우면서 해 본 것",
      "이야기 확인",
      "더 풀어 본 것",
      "선생님께 한 질문",
      "다음에 다시 볼 것",
    ]);
    expect(parts.get("배우면서 해 본 것")).toContain("알맞은 답 고르기 1번");
    expect(parts.get("배우면서 해 본 것")).toContain("왜요?");
    expect(parts.get("배우면서 해 본 것")).not.toContain(ASKED);
    expect(parts.get("이야기 확인")).toBe(
      "3문제를 풀어 봤어요. 도움을 받고 맞힌 것 확인 물음",
    );
    expect(parts.get("더 풀어 본 것")).toBe(
      "My Sister's Lunch 2문제 가운데 1문제를 풀어 봤어요. 스스로 답한 것 더 푼 물음",
    );
    expect(parts.get("선생님께 한 질문")).toBe(ASKED);
  });
  /** '자세히 보기'에서 그 이름의 셈에 적힌 줄. */
  const tallyIn = (recap: LiveRecap, title: string) => {
    const html = htmlOf(Recap, { recap });
    const at = html.indexOf(`<h3>${title}</h3>`);
    return textOf(html.slice(at, html.indexOf("</div>", at)));
  };
  const LEFT_OUT = "맞고 틀림을 매기지 않은 문제";
  it("앱이 채점하지 않은 물음이 있으면 셈에 남는 수를 적어, 줄을 더하면 푼 수가 된다", () => {
    // 실제 수업의 값: 준비된 문항 다섯과 선생님이 만든 물음 하나
    const check = { tried: 6, unaided: 0, aided: 4, missed: 1 };
    const recap = full({ base: { doneAt: 18, check } });
    expect(tallyIn(recap, "이야기 확인")).toBe(
      `이야기 확인 풀어 본 문제 6개 스스로 답한 문제 0개 배우고 나서 맞힌 문제 0개 도움을 받고 맞힌 문제 4개 아직 못 푼 문제 1개 ${LEFT_OUT} 1개`,
    );
    const [set] = recap.practices ?? [];
    if (!set) throw new Error("practice");
    const practices = [{ ...set, tally: { ...check, tried: 7 } }];
    expect(
      tallyIn({ ...recap, practices }, "더 풀어 본 것: My Sister&#x27;s Lunch"),
    ).toContain(`${LEFT_OUT} 2개`);
  });
  it("모두 채점한 물음이면 남는 수를 적지 않는다", () => {
    const recap = full({ base: { doneAt: 3, check: tally }, practices: [] });
    expect(tallyIn(recap, "이야기 확인")).toContain("풀어 본 문제 2개");
    expect(htmlOf(Recap, { recap })).not.toContain(LEFT_OUT);
  });
  it("배우고 나서 맞힌 것을 도움을 받은 것과 가른다", () => {
    const itemBy = (
      turn: number,
      deskId: string,
      askKo: string,
      ...kinds: LiveHelp["kind"][]
    ) =>
      itemOf(turn, "choose", askKo, {
        ...right,
        deskId,
        outcome: kinds.length > 0 ? "aided" : "unaided",
        helps: kinds.map((kind) => ({
          turn: 1,
          // 모른다고 한 것과 그 뒤의 도움은 그 문제를 푸는 동안의 일이다
          deskId: kind === "stuck" || kind === "helped" ? deskId : "m1",
          kind,
          answerShown: false,
        })),
        part: { kind: "check" },
      });
    const recap = full({
      items: [
        itemBy(1, "c1", "혼자 푼 물음"),
        itemBy(2, "c2", "배운 물음", "told", "pointed", "asked"),
        itemBy(3, "c3", "헤맨 물음", "told", "stuck", "helped"),
        {
          ...itemBy(5, "p1", "더 푼 물음 / The White Cat", "told"),
          part: { kind: "practice", no: 1, from: "same" },
        },
      ],
      totals: { unaided: 1, aided: 3, wrong: 0, dontKnow: 1 },
      base: { doneAt: 3, check: { tried: 3, unaided: 1, aided: 2, missed: 0 } },
      practices: [
        {
          no: 1,
          from: "same",
          storyTitle: "The White Cat",
          size: 2,
          tally: { tried: 1, unaided: 0, aided: 1, missed: 0 },
          isStopped: true,
        },
      ],
    });
    const lesson: LiveLessonInfo = {
      id: "six-story",
      titleKo: "글",
      genreKo: "이야기",
      level: 6,
      goalKo: "목표",
      paragraphStarts: { m1: ["s1"] },
      practiceKo: { same: "같은 글", new: "새 글" },
    };
    const long = partsIn(endOf(recap, lesson));
    expect(long.get("이야기 확인")).toBe(
      "3문제를 풀어 봤어요. 스스로 답한 것 혼자 푼 물음 배우고 나서 맞힌 것 배운 물음 도움을 받고 맞힌 것 헤맨 물음",
    );
    // 묶음의 머리에 있는 글의 제목은 물음 뒤에 되풀이하지 않는다
    expect(long.get("더 풀어 본 것")).toMatch(
      /배우고 나서 맞힌 것 더 푼 물음$/,
    );
    const detail = textOf(htmlOf(Recap, { recap }));
    expect(detail).toContain(
      "스스로 답한 활동 1개 배우고 나서 맞힌 활동 2개 도움을 받고 맞힌 활동 1개",
    );
    expect(detail).toContain(
      "풀어 본 문제 3개 스스로 답한 문제 1개 배우고 나서 맞힌 문제 1개 도움을 받고 맞힌 문제 1개",
    );
    expect(detail).toContain(
      "풀어 본 문제 1개 스스로 답한 문제 0개 배우고 나서 맞힌 문제 1개 도움을 받고 맞힌 문제 0개",
    );
    expect(detail.split("선생님께 배우고 나서 답했어요")).toHaveLength(3);
    expect(detail).not.toContain("이 가운데");
    expect(detail).toContain("힌트 없이 맞힌 것이고");
  });
  it("그 문제가 놓이기 전에 배운 것만 있을 때 '배우고 나서'다", () => {
    const at = { turn: 1, answerShown: false };
    const by = (
      ...helps: [deskId: string, kind: LiveHelp["kind"]][]
    ): Parameters<typeof isTaught>[0] => ({
      deskId: "c3",
      outcome: "aided",
      answerShown: false,
      helps: helps.map(([deskId, kind]) => ({ ...at, deskId, kind })),
    });
    expect(isTaught(by(["m1", "told"], ["m1", "pointed"]))).toBe(true);
    // 읽다가 물어본 것과, 같은 문장의 다른 문제에서 틀린 것도 이 문제 앞에 배운 것이다
    expect(isTaught(by(["m1", "asked"], ["m1", "told"]))).toBe(true);
    expect(isTaught(by(["c1", "wrong"], ["c1", "helped"]))).toBe(true);
    // 문제를 푸는 동안 들은 말은 물음이 까닭에 남지 않아도 도움이다
    expect(isTaught(by(["m1", "told"], ["c3", "told"]))).toBe(false);
    expect(isTaught(by(["m1", "told"], ["m1", "peeked"]))).toBe(false);
    expect(isTaught({ ...by(["m1", "told"]), answerShown: true })).toBe(false);
    expect(isTaught({ ...by(["m1", "told"]), outcome: "unaided" })).toBe(false);
    expect(isTaught({ ...by(), helps: null })).toBe(false);
    // 다른 문제에서 틀리기만 하고 선생님이 해 준 것이 없으면 배운 것이 없다
    expect(isTaught(by(["c1", "wrong"]))).toBe(false);
  });
  it("배우고 맞힌 문제를 마친 뒤에 다시 틀려도 셈에 음수가 나오지 않는다", () => {
    const told = [
      { turn: 1, deskId: "m1", kind: "told", answerShown: false } as const,
    ];
    const recap = full({
      items: [
        itemOf(2, "choose", "배운 물음", {
          deskId: "c1",
          childText: "답",
          outcome: "aided",
          helps: told,
          part: { kind: "check" },
        }),
        itemOf(5, "choose", "배운 물음", {
          deskId: "c1",
          childText: "틀린 답",
          outcome: "wrong",
          part: { kind: "after" },
        }),
      ],
      totals: { unaided: 0, aided: 1, wrong: 1, dontKnow: 0 },
      base: { doneAt: 3, check: { tried: 1, unaided: 0, aided: 0, missed: 1 } },
      practices: [],
    });
    expect(textOf(htmlOf(Recap, { recap }))).toContain(
      "풀어 본 문제 1개 스스로 답한 문제 0개 배우고 나서 맞힌 문제 0개 도움을 받고 맞힌 문제 0개 아직 못 푼 문제 1개",
    );
  });
  it("혼자 맞힌 문제를 배운 뒤에 확인으로 다시 맞혀도 셈에 음수가 나오지 않는다", () => {
    const told = [
      { turn: 2, deskId: "m1", kind: "told", answerShown: false } as const,
    ];
    const recap = full({
      items: [
        itemOf(1, "choose", "같은 물음", {
          deskId: "c3",
          childText: "답",
          outcome: "unaided",
          part: { kind: "teach" },
        }),
        itemOf(4, "choose", "같은 물음", {
          deskId: "c3",
          childText: "답",
          outcome: "aided",
          helps: told,
          part: { kind: "check" },
        }),
      ],
      totals: { unaided: 1, aided: 0, wrong: 0, dontKnow: 0 },
      base: { doneAt: 5, check: { tried: 1, unaided: 1, aided: 0, missed: 0 } },
      practices: [],
    });
    expect(textOf(htmlOf(Recap, { recap }))).toContain(
      "풀어 본 문제 1개 스스로 답한 문제 1개 배우고 나서 맞힌 문제 0개 도움을 받고 맞힌 문제 0개",
    );
  });
  it("해당하는 것이 없는 갈래는 그리지 않는다", () => {
    const recap = full({ practices: [], asks: [], talks: [], items: [] });
    recap.base = { doneAt: null, check: { ...tally, tried: 0 } };
    expect([...partsIn(endOf(recap)).keys()]).toEqual([
      "오늘의 이야기",
      "다음에 다시 볼 것",
    ]);
  });
  it("이야기 확인을 하지 않고 마친 수업이면 그렇다고 적는다", () => {
    const recap = full({ base: { doneAt: 3, check: { ...tally, tried: 0 } } });
    expect(partsIn(endOf(recap)).get("이야기 확인")).toBe(
      "이야기 확인은 하지 않았어요.",
    );
  });
  it("같은 글을 두 번 물었으면 뒤에 한 질문만 앞의 말에서 뺀다", () => {
    const ask = { turn: 5, text: "왜요?", from: "own", noReply: null } as const;
    expect(talksBesideAsks(["왜요?", "네", "왜요?"], [ask])).toEqual([
      "왜요?",
      "네",
    ]);
  });
  it("마친 뒤에 묶음 밖에서 한 활동은 따로 적는다", () => {
    const item = itemOf(6, "choose", "뒤의 물음", {
      ...right,
      part: { kind: "after" },
    });
    const groups = recapGroupsOf(full({ items: [item] }), [
      stepOf(6, deskOf("m2"), answerOf("버스")),
    ]);
    expect(groups?.after?.kinds).toEqual([
      { nameKo: "알맞은 말 고르기", count: 1 },
    ]);
    expect(groups?.taught.kinds).toEqual([]);
  });
});
