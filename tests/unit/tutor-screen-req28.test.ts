// 요청 28(13절 C325)의 화면 쪽: 내어 준 말의 단추 · 누를 때까지 들은 것 · 쓰기 종이의 '넘어갈래요' · 끝 종이의 셈.
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Classroom } from "@/components/tutor/classroom";
import {
  actOf,
  type Given,
  initialState,
  type LessonState,
  reduce,
} from "@/components/tutor/lesson-state";
import { type Offers, offersOn } from "@/components/tutor/offers";
import { deskKeyOf, drafted, NO_EDIT, saidOf } from "@/components/tutor/papers";
import { Recap, RecapRoom } from "@/components/tutor/recap";
import {
  recapPartsOf,
  saidPartsOf,
  tapLinesOf,
} from "@/components/tutor/recap-parts";
import type { Lesson } from "@/components/tutor/use-lesson";
import {
  partOf,
  sayKeyOf,
  teacherReaderOf,
} from "@/components/tutor/voice/teacher-voice";
import { settle, voiceKit } from "@/components/tutor/voice/voice-kit";
import type { LiveSay, LiveView } from "@/core/tutor/reading/contract";
import {
  answerOf,
  deskOf,
  didDeskOf,
  recapOf,
  stalledOf,
  stepOf,
  talkOf,
  viewOf,
} from "../fixtures/tutor/screen/views";

/** 화면이 내어 준 말의 부품에 넘긴 것. 누르는 일을 흉내 내는 데 쓴다. */
const made = vi.hoisted(() => ({
  offers: null as Parameters<typeof Offers>[0] | null,
  /** 말이 화면에 다 나왔는가. 시간이 흘렀거나 '끝까지 보기'를 누른 뒤의 값(useLiveSaying)을 흉내 낸다. */
  isSaid: false,
}));
vi.mock("@/components/tutor/voice/use-live-saying", async (load) => {
  const { useLiveSaying } =
    await load<typeof import("@/components/tutor/voice/use-live-saying")>();
  return {
    useLiveSaying: (...args: Parameters<typeof useLiveSaying>) => {
      const saying = useLiveSaying(...args);
      return made.isSaid ? { ...saying, count: args[1], isDone: true } : saying;
    },
  };
});
vi.mock("@/components/tutor/offers", async (load) => {
  const all = await load<typeof import("@/components/tutor/offers")>();
  const Real = all.Offers;
  return {
    ...all,
    Offers: (props: Parameters<typeof Offers>[0]) => {
      made.offers = props;
      return createElement(Real, props);
    },
  };
});
beforeEach(() => {
  made.offers = null;
  made.isSaid = false;
});

const RATES = { en: 1, ko: 1 };
const nothing = () => undefined;
const htmlOf = <P extends object>(part: FunctionComponent<P>, props: P) =>
  renderToStaticMarkup(createElement(part, props));
const sound = { isOn: false, toggle: nothing };
const OFFERS = ["early 가 무슨 뜻이에요?", "다음 문장도 보고 싶어요"];
const roomOf = (
  over: Partial<LiveView>,
  state: object = {},
  act: Lesson["act"] = async () => undefined,
) => {
  const view = viewOf(over);
  const lesson = {
    state: { ...initialState, view, ...state },
    dispatch: nothing,
    act,
    seconds: () => 0,
  } as unknown as Lesson;
  return htmlOf(Classroom, { view, lesson, sound });
};
const mainOf = (html: string) =>
  /<button[^>]*data-main=""[^>]*>([^<]*)</.exec(html)?.[1] ?? null;
const typed = (over: Partial<LiveView>, text: string) => ({
  edit: drafted(NO_EDIT, deskKeyOf(viewOf(over)), { text }),
});

describe("선생님이 내어 준 말", () => {
  const offersIn = (html: string) =>
    [...html.matchAll(/<button[^>]*class="offer"[^>]*>([^<]*)</g)].map(
      (m) => m[1],
    );
  it("아이의 차례에 이름표와 함께 단추로 보이고, 큰 단추와 '질문하기'는 그대로다", () => {
    const html = roomOf({ offers: OFFERS });
    expect(offersIn(html)).toEqual(OFFERS);
    expect(html).toContain("눌러서 선생님께 보내요");
    expect(mainOf(html)).toBe("계속해요");
    expect(html).toContain("질문하기");
  });
  it("비었거나 칸이 없는 옛 기록이면 이름표도 없다", () => {
    for (const offers of [[], undefined])
      expect(roomOf({ offers })).not.toContain("눌러서 선생님께 보내요");
  });
  it("선생님의 말이 나오는 동안에는 없고, 다 나온 뒤(끝까지 보기로 편 것도)에 보인다", () => {
    const say: LiveSay[] = [
      { type: "talk", ko: "하나예요." },
      { type: "talk", ko: "둘이에요." },
    ];
    const during = roomOf({ offers: OFFERS, say });
    expect(during).toContain("data-speaking");
    expect(during).toContain("끝까지");
    // 듣는 동안의 화면은 내어 준 말이 없는 차례와 한 글자도 다르지 않다
    expect(during).toBe(roomOf({ offers: [], say }));
    made.isSaid = true;
    const after = roomOf({ offers: OFFERS, say });
    expect(after).not.toContain("data-speaking");
    expect(offersIn(after)).toEqual(OFFERS);
  });
  it("보이는 때는 말이 다 나왔는지로 갈리고, 다 나왔어도 다른 까닭이 있으면 없다", () => {
    const now = {
      view: { phase: "child", offers: OFFERS },
      isSaid: true,
      isSending: false,
      isTalkOpen: false,
      isClosing: false,
      isWriting: false,
    } as const;
    expect(offersOn(now)).toEqual(OFFERS);
    expect(offersOn({ ...now, isSaid: false })).toEqual([]);
    for (const other of ["isSending", "isTalkOpen", "isClosing", "isWriting"])
      expect(offersOn({ ...now, [other]: true })).toEqual([]);
  });
  it("내어 준 말이 있어도 선생님 그림의 크기를 정하는 값(--need)은 같다", () => {
    const needIn = (html: string) => /--need:[^";]*/.exec(html)?.[0];
    made.isSaid = true;
    const say: LiveSay[] = [{ type: "talk", ko: "하나예요." }];
    const need = needIn(roomOf({ offers: OFFERS, say }));
    expect(need).toMatch(/--need:\d+px/);
    expect(need).toBe(needIn(roomOf({ offers: [], say })));
  });
  it("기다리는 동안 · 응답을 받지 못한 때 · 보내는 동안에는 보이지 않는다", () => {
    const pending = stalledOf(1, talkOf("왜요?"));
    for (const html of [
      roomOf({ offers: OFFERS, phase: "teacher" }),
      roomOf({ offers: OFFERS, phase: "stalled", pending }),
      roomOf({ offers: OFFERS }, { isSending: true }),
    ])
      expect(offersIn(html)).toEqual([]);
  });
  it("끝내기를 고르는 쪽지가 펴졌거나 펴질 차례이면 보이지 않는다", () => {
    const closing = { offers: OFFERS, closeOffer: true };
    expect(roomOf(closing)).toContain("close-slip");
    expect(offersIn(roomOf(closing))).toEqual([]);
    const say: LiveSay[] = [{ type: "talk", ko: "여기까지 할까요?" }];
    expect(offersIn(roomOf({ ...closing, say }))).toEqual([]);
  });
  it("쓰기 칸을 연 동안에는 보내기 하나만 남는다", () => {
    const html = roomOf({ offers: OFFERS }, { isTalkOpen: true });
    expect(html).toContain("talk-panel");
    expect(offersIn(html)).toEqual([]);
  });
  it("아직 내지 않은 쓰기 종이에 글이 있는 동안에는 없고, 물을 길은 남는다. 비우면 다시 보인다", () => {
    const over = { offers: OFFERS, desk: deskOf("m7", { canPass: true }) };
    expect(offersIn(roomOf(over))).toEqual(OFFERS);
    const filled = roomOf(over, typed(over, "형은 버스를"));
    expect(filled).not.toContain("눌러서 선생님께 보내요");
    expect(offersIn(filled)).toEqual([]);
    expect(filled).toContain("질문하기");
    expect(filled).toContain("모르겠어요");
    expect(offersIn(roomOf(over, typed(over, "")))).toEqual(OFFERS);
  });
  it("누르면 그 말 그대로 isOffer 를 붙여 선생님께 쓴 말의 길로 보낸다", () => {
    const act = vi.fn<Lesson["act"]>();
    roomOf({ offers: OFFERS }, {}, act);
    made.offers?.onPick(OFFERS[1] ?? "");
    const given: Given = { kind: "talk", text: OFFERS[1] ?? "", isOffer: true };
    expect(act.mock.calls.map(([sent]) => sent)).toEqual([given]);
    const heard = { parts: 3, played: 1, soundMs: 900, state: "playing" };
    const place = { lessonId: "L", deskId: "m1", turn: 1, clickedAt: 5 };
    expect(actOf(given, { ...place, heard } as Parameters<typeof actOf>[1]))
      // 서버의 계약(LiveAct)과 같은 꼴이다
      .toEqual({ ...given, ...place, heard });
  });
  it("누른 말은 기다리는 동안 선생님 옆에 '눌러서 보낸 말'으로 보이고, 쓴 말과 갈린다", () => {
    const given = { kind: "talk", text: "왜요?", isOffer: true } as const;
    const html = roomOf(
      { offers: OFFERS, say: [{ type: "talk", ko: "앞의 말." }] },
      { isSending: true, sent: { turn: 1, given } },
    );
    expect(html).toMatch(/눌러서 보낸 말<\/span>왜요\?/);
    const step = stepOf(1, deskOf("m1"), given);
    expect(saidOf({ trail: [step], pending: null })?.nameKo).toBe(
      "눌러서 보낸 말",
    );
    expect(saidOf({ trail: [], pending: { given: talkOf("왜요?") } })).toEqual({
      nameKo: "내가 보낸 말",
      text: "왜요?",
    });
  });
  it("눌러서 보내도 '질문하기' 칸에 쓰던 글은 지워지지 않는다", () => {
    const got = (state: LessonState, view: Partial<LiveView>) =>
      reduce(state, {
        type: "view",
        view: viewOf(view),
        since: state.heard,
        isReply: true,
      });
    const afterSending = (isOffer?: boolean) => {
      const given: Given = { kind: "talk", text: "왜요?", isOffer };
      const open = got(initialState, { offers: ["왜요?"] });
      const typing = reduce(open, { type: "talk", text: "쓰던 글" });
      const sent = reduce(typing, {
        type: "sending",
        sent: { turn: 1, given },
      });
      return got(sent, { trail: [stepOf(1, deskOf("m1"), given)] }).talkText;
    };
    expect(afterSending(true)).toBe("쓰던 글");
    expect(afterSending()).toBe("");
  });
});

describe("누를 때까지 들은 것(heard)", () => {
  const talk = (ko: string): LiveSay => ({ type: "talk", ko });
  const SAY = [talk("하나예요. 둘이에요.")];
  function readerKit(how: Parameters<typeof voiceKit>[0] = {}) {
    const kit = voiceKit(how);
    const page = { isHidden: false };
    let start: number | null = 0;
    const reader = teacherReaderOf({
      voice: kit.player,
      tell: nothing,
      clock: () => kit.time.now,
      takeStart: () => {
        const at = start;
        start = null;
        return at;
      },
      isHidden: () => page.isHidden,
    });
    reader.watch();
    const show = async (
      over: Partial<LiveView>,
      at: {
        no?: number;
        say?: LiveSay[];
        isOn?: boolean;
        isOld?: boolean;
      } = {},
    ) => {
      const view = viewOf({
        voice: { mode: "fake", isReady: true, rates: RATES },
        lessonId: "L",
        ...over,
      });
      reader.update({
        view,
        no: at.no ?? view.turn,
        say: at.say ?? view.say,
        isOld: at.isOld ?? false,
        isOn: at.isOn ?? true,
      });
      await settle();
    };
    /** 토막 하나를 from 에 시작해 to 에 끝낸다. */
    const playPart = async (i: number, from: number, to: number) => {
      kit.time.now = from;
      kit.plays[i]?.start();
      kit.time.now = to;
      await kit.plays[i]?.end();
    };
    /** 말풍선의 '듣기'를 눌러 첫 토막의 소리가 나게 한다. 뒤의 토막은 그대로 둔다. */
    const listen = async (no = 0) => {
      kit.player.tap(sayKeyOf(no), SAY.map(partOf), nothing);
      await settle();
      kit.plays.at(-1)?.start();
    };
    return { ...kit, reader, page, show, playPart, listen };
  }

  it("여는 말을 끝까지 들은 뒤에 누르면 ended 이고, 첫 소리부터 마지막 토막의 끝까지 잰다", async () => {
    const kit = readerKit();
    await kit.show({ say: SAY });
    await kit.playPart(0, 100, 1100);
    await kit.playPart(1, 1200, 2100);
    kit.time.now = 9000;
    expect(kit.reader.heard()).toEqual({
      parts: 2,
      played: 2,
      soundMs: 2000,
      state: "ended",
    });
  });
  it("나는 중에 누르면 playing 이고 누른 때까지 잰다", async () => {
    const kit = readerKit();
    await kit.show({ say: SAY });
    await kit.playPart(0, 100, 1100);
    kit.time.now = 1200;
    kit.plays[1]?.start();
    kit.time.now = 1600;
    const half = { parts: 2, played: 1, soundMs: 1500, state: "playing" };
    expect(kit.reader.heard()).toEqual(half);
    // 누르기 전에 아이가 멈추거나 문장을 눌러 들어 끊긴 말은 silent 이고 끊긴 때까지만 잰다. 눌러 들은 소리는 섞지 않는다
    kit.player.tap("s1", [{ text: "I eat.", lang: "en" }], nothing);
    await settle();
    await kit.playPart(2, 1700, 2500);
    kit.time.now = 5000;
    expect(kit.reader.heard()).toEqual({ ...half, state: "silent" });
  });
  it("첫 소리를 가져오는 중에 누르면 playing 이고 soundMs 는 null 이다", async () => {
    const early = readerKit({ isHeld: true });
    await early.show({ say: SAY });
    expect(early.reader.heard()).toEqual({
      parts: 2,
      played: 0,
      soundMs: null,
      state: "playing",
    });
  });
  it("소리가 도중에 실패했으면 silent 이고, 그때까지 다 난 토막과 시간을 싣는다", async () => {
    const kit = readerKit();
    kit.failing.add("둘이에요.");
    await kit.show({ say: SAY });
    await kit.playPart(0, 100, 1100);
    await settle();
    kit.time.now = 9000;
    expect(kit.reader.heard()).toEqual({
      parts: 2,
      played: 1,
      soundMs: 1000,
      state: "silent",
    });
  });
  it("꺼졌거나 막혔거나 가져오지 못했으면 silent 이고 soundMs 는 null 이다", async () => {
    const silent = { parts: 2, played: 0, soundMs: null, state: "silent" };
    const muted = readerKit();
    await muted.show({ say: SAY }, { isOn: false });
    expect(muted.reader.heard()).toEqual(silent);
    const blocked = readerKit({ isAwake: false, canWake: false });
    await blocked.show({ say: SAY });
    expect(blocked.reader.heard()).toEqual(silent);
    const failed = readerKit();
    failed.failing.add("하나예요.");
    await failed.show({ say: SAY });
    expect(failed.reader.heard()).toEqual(silent);
    const hidden = readerKit();
    hidden.page.isHidden = true;
    await hidden.show({ say: SAY });
    expect(hidden.reader.heard()).toEqual(silent);
    const none = readerKit();
    await none.show({
      say: SAY,
      voice: { mode: "off", isReady: false, rates: RATES },
    });
    expect(none.reader.heard()).toEqual(silent);
  });
  it("문장을 눌러 끊긴 말을 '듣기'로 다시 들었으면 넣지 않는다", async () => {
    const kit = readerKit();
    await kit.show({ say: SAY });
    kit.plays[0]?.start();
    kit.player.tap("s1", [{ text: "I eat.", lang: "en" }], nothing);
    await settle();
    kit.plays.at(-1)?.start();
    await kit.plays.at(-1)?.end();
    // 문장의 소리는 선생님의 말을 들은 것이 아니다
    expect(kit.reader.heard()).toMatchObject({ state: "silent" });
    await kit.listen();
    expect(kit.reader.heard()).toBeUndefined();
    await kit.plays.at(-1)?.end();
    expect(kit.reader.isRead()).toBe(false);
    kit.plays.at(-1)?.start();
    await kit.plays.at(-1)?.end();
    expect(kit.reader.heard()).toBeUndefined();
    expect(kit.reader.isRead()).toBe(true);
  });
  it("소리를 가져오지 못한 말을 '듣기'로 다시 들었으면 넣지 않고, 다시 눌러도 나지 않았으면 silent 그대로다", async () => {
    const kit = readerKit();
    kit.failing.add("하나예요.");
    await kit.show({ say: SAY });
    await kit.listen();
    expect(kit.reader.heard()).toMatchObject({ state: "silent" });
    kit.failing.clear();
    await kit.listen();
    expect(kit.reader.heard()).toBeUndefined();
  });
  it("소리를 꺼 두었다가 켜고 '듣기'로 들었으면 넣지 않고, 다음 말에는 이어지지 않는다", async () => {
    const kit = readerKit();
    await kit.show({ say: SAY }, { isOn: false });
    await kit.show({ say: SAY });
    expect(kit.reader.heard()).toMatchObject({ state: "silent" });
    await kit.listen();
    expect(kit.reader.heard()).toBeUndefined();
    // 보낸 것을 서버가 받지 않아 같은 말로 돌아와도 들은 것은 그대로다
    await kit.show({}, { no: 1, say: [] });
    await kit.show({ say: SAY });
    expect(kit.reader.heard()).toBeUndefined();
    await kit.show({}, { no: 1, say: [] });
    await kit.show({ turn: 1, say: SAY }, { isOn: false });
    expect(kit.reader.heard()).toMatchObject({ state: "silent" });
    expect(kit.reader.isRead()).toBe(false);
  });
  it("끝까지 들은 말은 '듣기'로 다시 들어도 ended 그대로다", async () => {
    const kit = readerKit();
    await kit.show({ say: SAY });
    await kit.playPart(0, 100, 1100);
    expect(kit.reader.isRead()).toBe(false);
    await kit.playPart(1, 1200, 2100);
    expect(kit.reader.isRead()).toBe(true);
    await kit.listen();
    expect(kit.reader.heard()).toMatchObject({ state: "ended", played: 2 });
    kit.player.stop();
    expect(kit.reader.isRead()).toBe(true);
  });
  it("다음 말이 다 오면 그 말의 것으로 바뀌고, 받다 만 말은 세지 않는다", async () => {
    const kit = readerKit();
    await kit.show({ say: SAY });
    await kit.playPart(0, 0, 500);
    await kit.playPart(1, 500, 1000);
    await kit.show({}, { no: 1, say: [] });
    const teacher = { phase: "teacher", turn: 0 } as const;
    await kit.show(teacher, { no: 1, say: [talk("받다 만 말.")] });
    await kit.show({ say: SAY, phase: "stalled" }, { isOld: true });
    expect(kit.reader.heard()).toMatchObject({ parts: 2, state: "ended" });
    await kit.show({}, { no: 2, say: [] });
    await kit.show({ turn: 2, say: [talk("새 말이에요.")] });
    expect(kit.reader.heard()).toMatchObject({ parts: 1, state: "playing" });
  });
  it("선생님의 말이 없거나, 새로 고치기 전에 한 말뿐이면 넣지 않는다", async () => {
    const none = readerKit();
    await none.show({ say: [] });
    expect(none.reader.heard()).toBeUndefined();
    const back = readerKit();
    await back.show({ turn: 3, say: SAY });
    expect(back.asked).toEqual([]);
    expect(back.reader.heard()).toBeUndefined();
  });
});

describe("쓰기 종이의 '넘어갈래요'", () => {
  const desk = deskOf("m7", { canPass: true });
  it("아직 적지 않았으면 큰 단추가 '넘어갈래요'이고, 도움을 청하는 '모르겠어요'도 그대로 있다", () => {
    const html = roomOf({ desk });
    expect(mainOf(html)).toBe("넘어갈래요");
    expect(html).not.toMatch(/data-main=""[^>]*disabled/);
    expect(html).toContain("모르겠어요");
    expect(html).not.toContain("아까 한 거예요");
  });
  it("한 글자라도 있으면 내는 단추만 보이고, 비우면 다시 보인다", () => {
    const over = { desk };
    const filled = roomOf(over, typed(over, "버"));
    expect(mainOf(filled)).toBe("선생님께 보여 줄래요");
    expect(filled).not.toContain("넘어갈래요");
    // 빈칸만 있으면 아직 낼 수 없지만, 넘기는 단추도 보이지 않는다
    const blank = roomOf(over, typed(over, " "));
    expect(blank).not.toContain("넘어갈래요");
    expect(blank).toMatch(/data-main=""[^>]*disabled/);
    expect(mainOf(roomOf(over, typed(over, "")))).toBe("넘어갈래요");
  });
  it("글을 낸 뒤에는 '계속해요'이고 이미 한 활동이다", () => {
    const given = { kind: "write", text: "버스를 타요" } as const;
    const wrote = didDeskOf("m7");
    const html = roomOf({ desk: wrote, trail: [stepOf(1, wrote, given)] });
    expect(mainOf(html)).toBe("계속해요");
    expect(html).toContain("아까 한 거예요");
    expect(html).not.toContain("모르겠어요");
  });
  it("말을 주고받은 뒤에도 적지 않았으면 '넘어갈래요'이고, 넘길 수 없는 서버에서는 지금처럼 내는 단추다", () => {
    const trail = [stepOf(1, desk, talkOf("왜요?"))];
    expect(mainOf(roomOf({ desk, trail }))).toBe("넘어갈래요");
    const old = roomOf({ desk: deskOf("m7", { canPass: false }) });
    expect(mainOf(old)).toBe("선생님께 보여 줄래요");
    expect(old).toMatch(/data-main=""[^>]*disabled/);
  });
  it("답을 내야 하는 다른 종이에는 없다", () => {
    expect(roomOf({ desk: deskOf("m2") })).not.toContain("넘어갈래요");
    const did = didDeskOf("m2");
    const trail = [stepOf(1, did, answerOf("버스를 타고"))];
    expect(mainOf(roomOf({ desk: did, trail }))).toBe("계속해요");
  });
});

describe("끝 종이의 새 줄", () => {
  const tap = { kind: "talk", text: "왜요?", isOffer: true } as const;
  it("쓴 것과 넘어간 것, 눌러서 보낸 말을 센다. 0 인 것과 칸이 없는 옛 기록에는 줄이 없다", () => {
    expect(
      tapLinesOf({
        writes: { shown: 2, written: 1, skipped: 1 },
        offerTaps: 2,
      }),
    ).toEqual([
      "내 말로 적은 것 1번 · 적지 않고 넘어간 것 1번",
      "눌러서 보낸 말 2번",
    ]);
    expect(
      tapLinesOf({ writes: { shown: 1, written: 0, skipped: 1 } }),
    ).toEqual(["적지 않고 넘어간 것 1번"]);
    const zero = { writes: { shown: 0, written: 0, skipped: 0 }, offerTaps: 0 };
    expect(tapLinesOf(zero)).toEqual([]);
    expect(tapLinesOf({})).toEqual([]);
  });
  it("셈의 '수업 전체에서'에 작게 적힌다", () => {
    const writes = { shown: 1, written: 1, skipped: 0 };
    const html = htmlOf(Recap, { recap: recapOf({ writes, offerTaps: 1 }) });
    expect(html).toContain("<small>내 말로 적은 것 1번</small>");
    expect(html).toContain("<small>눌러서 보낸 말 1번</small>");
    expect(htmlOf(Recap, { recap: recapOf() })).not.toMatch(
      /내 말로 적은|눌러서 보낸/,
    );
  });
  it("눌러서 보낸 말은 쓴 말과 갈라 적고, 응답을 받지 못한 것도 그 이름으로 남는다", () => {
    const trail = [
      stepOf(1, deskOf("m1"), talkOf("왜요?")),
      stepOf(2, deskOf("m1"), tap, { noReply: "cancelled" }),
    ];
    const recap = recapOf({ talks: ["왜요?", "왜요?"] });
    expect(saidPartsOf(recap.talks, trail)).toEqual({
      talks: ["왜요?"],
      tapped: ["왜요?"],
    });
    expect(saidPartsOf(["네"], [])).toEqual({ talks: ["네"], tapped: [] });
    const { again } = recapPartsOf(recap, trail);
    expect(again).toEqual([{ text: "왜요?", kind: "tap", isNoReply: true }]);
    const view = viewOf({ phase: "closed", recap, trail });
    const props = { view, sound, onAgain: nothing };
    const html = htmlOf(RecapRoom, props);
    expect(html).toContain("<h4>선생님께 보낸 말</h4>");
    expect(html).toContain("<h4>눌러서 보낸 말</h4>");
  });
  it("적지 않고 넘긴 쓰기 종이는 한 활동에도, 다시 볼 것에도 없다", () => {
    const desk = deskOf("m7", { canPass: true });
    const trail = [stepOf(1, desk, { kind: "seen", words: [] })];
    const { did, again } = recapPartsOf(recapOf(), trail);
    expect([did.kinds, did.turned, did.made, again]).toEqual([[], [], [], []]);
  });
});
