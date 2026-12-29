import { describe, expect, it } from "vitest";
import {
  type Given,
  initialState,
  type LessonState,
  reduce,
} from "@/components/tutor/lesson-state";
import { papersOf, topPaper } from "@/components/tutor/papers";
import type { LiveView } from "@/core/tutor/reading/contract";
import {
  answerOf,
  buildDesk,
  deskOf,
  keptDeskOf,
  stalledOf,
  stepOf,
  talkOf,
  viewOf,
  waitingOf,
} from "../fixtures/tutor/screen/views";

/** 지금 상태를 보고 보낸 요청의 답. since 를 주면 그보다 앞서 보낸 요청의 답이다. */
const got = (
  state: LessonState,
  view: Partial<LiveView>,
  { since = state.heard, isReply = false } = {},
) => reduce(state, { type: "view", view: viewOf(view), since, isReply });
const sending = (state: LessonState, turn: number, given: Given) =>
  reduce(state, {
    type: "sending",
    sent: { turn, given },
  });
const talked = (state: LessonState, turn: number, text: string) =>
  sending(reduce(state, { type: "talk", text, isOpen: true }), turn, {
    kind: "talk",
    text,
  });
const troubled = (state: LessonState, kind: "moved" | "offline") =>
  reduce(state, { type: "trouble", trouble: { kind } });
const open = got(initialState, {});
const teacher = (turn: number, text: string, over = {}): Partial<LiveView> => ({
  phase: "teacher",
  turn: turn - 1,
  pending: waitingOf(turn, talkOf(text), over),
});
const stalled = (turn: number, text: string, over = {}): Partial<LiveView> => ({
  phase: "stalled",
  turn: turn - 1,
  pending: stalledOf(turn, talkOf(text), over),
});
const skipped = (text: string): Partial<LiveView> => ({
  turn: 1,
  trail: [stepOf(1, deskOf("m1"), talkOf(text), { noReply: "cancelled" })],
});

describe("서버의 답을 받을 때", () => {
  it("표시는 서버가 준 것만 그 답을 낸 종이에 붙는다", () => {
    const at = got(initialState, { desk: deskOf("m2") });
    const picked = reduce(at, { type: "draft", patch: { picked: "걸어서" } });
    const wait = sending(picked, 1, {
      kind: "answer",
      answer: "걸어서",
      text: "걸어서",
      seconds: 1,
    });
    const verdictOf = ({ view, edit }: LessonState) =>
      view && topPaper(papersOf(view, edit))?.verdict;
    const desk = deskOf("m2", { done: true });
    const pending = waitingOf(1, answerOf("걸어서"));
    const none = got(wait, { phase: "teacher", desk, pending });
    expect(verdictOf(none)).toBeNull();
    const mark = { turn: 1, verdict: "wrong" } as const;
    const marked = got(wait, { phase: "teacher", desk, pending, mark });
    expect(verdictOf(marked)).toBe("wrong");
    const trail = [stepOf(1, desk, answerOf("걸어서"), { mark: "wrong" })];
    const next = got(marked, { trail, desk: deskOf("m4"), mark });
    expect(verdictOf(next)).toBeNull();
  });
  it("선생님께 쓴 말을 받았으면 칸을 비우고 닫는다", () => {
    const at = got(talked(open, 1, "왜요?"), teacher(1, "왜요?"));
    expect([at.talkText, at.isTalkOpen, at.sent]).toEqual(["", false, null]);
  });
  it("409 뒤에 다시 맞춰도 쓰던 글이 남는다", () => {
    const missed = troubled(talked(open, 1, "왜요?"), "moved");
    const at = got(missed, { turn: 3, desk: deskOf("m4") });
    expect([at.talkText, at.isTalkOpen]).toEqual(["왜요?", true]);
    expect(at.trouble?.kind).toBe("moved");
  });
  it("닿지 않던 서버가 돌아왔을 때 받지 못한 글은 남고, 받은 글은 비운다", () => {
    const off = troubled(talked(open, 1, "왜요?"), "offline");
    expect(got(off, {}).talkText).toBe("왜요?");
    expect(got(off, teacher(1, "왜요?")).talkText).toBe("");
    expect(got(off, teacher(1, "왜요?")).trouble).toBeNull();
    // 보내지 못했다는 말은 다시 읽어도 남고, 다음 입력을 낼 때 지워진다
    const lost = got(got(off, {}), {});
    expect(lost.trouble).toEqual({ kind: "unsent" });
    const down = troubled(lost, "offline");
    expect(got(down, {}).trouble).toEqual({ kind: "unsent" });
    expect(talked(down, 1, "왜요?").trouble).toBeNull();
    expect(got(talked(down, 1, "왜요?"), {}).trouble).toBeNull();
  });
  it("쓰던 글은 선생님의 새 말과 새 책상이 와도 남는다", () => {
    const at = reduce(open, { type: "talk", text: "쓰는 중" });
    expect(got(at, { turn: 1, desk: deskOf("m2") }).talkText).toBe("쓰는 중");
  });
  it("책상에 넣던 것은 말을 주고받는 동안 남고, 새 책상이 오면 비운다", () => {
    const at = got(initialState, { desk: deskOf("m7") });
    const wrote = reduce(at, { type: "draft", patch: { text: "버스" } });
    const talk = got(wrote, { ...teacher(1, "왜요?"), desk: deskOf("m7") });
    expect(talk.edit.draft.text).toBe("버스");
    expect(got(talk, { turn: 1, desk: deskOf("m2") }).edit.draft).toEqual({});
  });
  it("다시 읽은 상태는 보내는 중의 잠금을 풀지 않고, 보낸 것의 답은 푼다", () => {
    const at = talked(open, 1, "왜요?");
    expect(got(at, {}).isSending).toBe(true);
    const done = got(at, teacher(1, "왜요?"), { isReply: true });
    expect(done.isSending).toBe(false);
  });
});

describe("응답을 받지 못한 차례", () => {
  const waiting = got(talked(open, 1, "왜요?"), teacher(1, "왜요?"), {
    isReply: true,
  });
  const stopped = got(waiting, stalled(1, "왜요?"), { isReply: true });

  it("그만 기다리면 멈춘 차례가 되고 '선생님께 쓰기' 칸은 비어 있다", () => {
    expect(stopped.view?.phase).toBe("stalled");
    expect([stopped.talkText, stopped.isTalkOpen]).toEqual(["", false]);
  });
  it("다시 물어보면 같은 차례를 다음 부름으로 기다린다", () => {
    const again = got(stopped, teacher(1, "왜요?", { round: 2 }));
    expect(again.view?.phase).toBe("teacher");
    expect(again.view?.pending?.round).toBe(2);
    expect(again.talkText).toBe("");
  });
  it("그냥 이어서 하면 보냈던 말이 '선생님께 쓰기' 칸에 돌아온다", () => {
    const at = got(stopped, skipped("왜요?"), { isReply: true });
    expect([at.talkText, at.isTalkOpen]).toEqual(["왜요?", true]);
    // 그 뒤에 다시 읽어도 고친 글을 덮지 않는다
    const edited = reduce(at, { type: "talk", text: "왜 버스예요?" });
    expect(got(edited, skipped("왜요?")).talkText).toBe("왜 버스예요?");
  });
  it("눌러서 보낸 말도 그냥 이어서 하면 칸에 돌아오고, 쓰던 글이 있으면 그 글이 남는다", () => {
    const given = { kind: "talk", text: "왜요?", isOffer: true } as const;
    const skippedWith = (typed: string) => {
      const typing = reduce(open, { type: "talk", text: typed });
      const waits = got(sending(typing, 1, given), {
        phase: "teacher",
        pending: waitingOf(1, given),
      });
      const stops = got(waits, {
        phase: "stalled",
        pending: stalledOf(1, given),
      });
      const trail = [stepOf(1, deskOf("m1"), given, { noReply: "cancelled" })];
      return got(stops, { turn: 1, trail }, { isReply: true });
    };
    const empty = skippedWith("");
    expect([empty.talkText, empty.isTalkOpen]).toEqual(["왜요?", true]);
    const typed = skippedWith("쓰던 글");
    expect([typed.talkText, typed.isTalkOpen]).toEqual(["쓰던 글", false]);
  });
  it("그냥 이어서 하면 쓴 글이 쓰기 칸에 그대로 있다", () => {
    const desk = deskOf("m7", { done: true });
    const given = { kind: "write", text: "버스" } as const;
    const at = got(initialState, {
      phase: "stalled",
      desk,
      pending: stalledOf(1, given),
    });
    const trail = [stepOf(1, desk, given, { noReply: "cancelled" })];
    const next = got(at, { trail, desk });
    const top = next.view && topPaper(papersOf(next.view, next.edit));
    expect(top?.draft.text).toBe("버스");
    expect(next.talkText).toBe("");
  });
  it("응답이 온 말은 칸에 돌려놓지 않는다", () => {
    const trail = [stepOf(1, deskOf("m1"), talkOf("왜요?"))];
    expect(got(waiting, { trail }).talkText).toBe("");
  });
});

describe("늦게 온 답", () => {
  const waiting = got(open, teacher(1, "왜요?", { elapsedMs: 900 }));
  const stopped = got(waiting, stalled(1, "왜요?"));
  const late = { since: 0 };

  it("멈춘 차례가 다시 기다리는 차례로 돌아가 보이지 않는다", () => {
    const at = got(stopped, teacher(1, "왜요?"), late);
    expect(at.view).toBe(stopped.view);
    expect(at.heard).toBe(stopped.heard + 1);
  });
  it("끝난 수업이 다시 열려 보이지 않는다", () => {
    const closed = got(stopped, { phase: "closed", turn: 1 });
    for (const view of [stalled(1, "왜요?"), teacher(1, "왜요?"), { turn: 1 }])
      expect(got(closed, view, late).view?.phase).toBe("closed");
  });
  it("다시 물어본 뒤에 앞 부름의 멈춘 상태가 와도 쓰지 않는다", () => {
    const again = got(stopped, teacher(1, "왜요?", { round: 2 }));
    expect(got(again, stalled(1, "왜요?"), late).view).toBe(again.view);
  });
  it("지난 차례의 상태와, 같은 부름에서 앞서 읽은 상태도 쓰지 않는다", () => {
    const next = got(waiting, { turn: 1 });
    expect(got(next, teacher(1, "왜요?"), late).view).toBe(next.view);
    const early = teacher(1, "왜요?", { elapsedMs: 300 });
    expect(got(waiting, early, late).view).toBe(waiting.view);
  });
  it("먼저 보낸 요청의 답이라도 더 나아간 상태이면 쓴다", () => {
    const at = got(waiting, { turn: 1 }, late);
    expect(at.view?.turn).toBe(1);
  });
  it("다른 수업의 늦은 답은 쓰지 않는다", () => {
    const at = got(stopped, { lessonId: "live-0" }, late);
    expect(at.view).toBe(stopped.view);
  });
  it("쓰지 않은 답이라도 보낸 것의 답이면 잠금을 푼다", () => {
    const busy = reduce(stopped, { type: "sending", sent: null });
    const at = got(busy, teacher(1, "왜요?"), { ...late, isReply: true });
    expect([at.isSending, at.view]).toEqual([false, stopped.view]);
  });
  it("지금 상태를 본 뒤에 보낸 요청의 답은 그대로 따른다", () => {
    // 서버가 앞 기록에서 되살아나 차례가 줄었을 수도 있다
    const at = got(stopped, { turn: 0 });
    expect(at.view?.phase).toBe("child");
  });
});

describe("다시 붙었을 때의 알림", () => {
  const isBack = (view: Partial<LiveView>) => got(initialState, view).isBack;
  it("걸음이 있거나 기다리는 차례가 있는 수업에서만 보인다", () => {
    expect(isBack({ turn: 2 })).toBe(true);
    expect(isBack(stalled(1, "왜요?"))).toBe(true);
    expect(isBack({})).toBe(false);
    expect(isBack({ phase: "closed", turn: 3 })).toBe(false);
    expect(isBack({ phase: "idle", lessonId: null, desk: null })).toBe(false);
  });
  it("한 번만 보이고, 수업이 나아가도 다시 뜨지 않는다", () => {
    const seen = reduce(got(initialState, { turn: 2 }), { type: "backSeen" });
    expect(got(seen, { turn: 3 }).isBack).toBe(false);
    expect(got(open, { turn: 1 }).isBack).toBe(false);
  });
});

describe("덮인 활동에 넣던 답", () => {
  const start = got(initialState, { desk: deskOf("m2") });
  const picked = reduce(start, { type: "draft", patch: { picked: "버스" } });
  const asked = stepOf(1, deskOf("m2"), talkOf("왜요?"));
  const covering: Partial<LiveView> = {
    trail: [asked],
    desk: deskOf("m5"),
    deskPutAt: 1,
    kept: [keptDeskOf({ deskId: "m2" })],
  };
  const seen = stepOf(
    2,
    deskOf("m5"),
    { kind: "seen", words: [] },
    { deskPutAt: 1 },
  );
  const after: Partial<LiveView> = {
    trail: [asked, seen],
    desk: deskOf("m2"),
    deskPutAt: 2,
  };
  const draftOf = ({ view, edit }: LessonState) =>
    view && topPaper(papersOf(view, edit))?.draft;
  const covered = got(picked, covering);

  it("덮은 종이에는 섞이지 않고, 그 활동이 돌아오면 그대로 있다", () => {
    expect(draftOf(covered)?.picked).toBeNull();
    const back = got(covered, { ...after, deskIsBack: true });
    expect(draftOf(back)?.picked).toBe("버스");
    expect(back.aside).toEqual([]);
    // 돌아온 뒤에 바꿔 고른 것도 다시 읽은 상태에 지워지지 않는다
    const again = reduce(back, { type: "draft", patch: { picked: "걸어서" } });
    const same = got(again, { ...after, deskIsBack: true });
    expect(draftOf(same)?.picked).toBe("걸어서");
  });
  it("덮은 종이에 넣은 것이 있어도 저마다의 종이에 남는다", () => {
    const build = got(picked, { ...covering, desk: buildDesk() });
    const slots = [1, null, null, null];
    const both = reduce(build, { type: "draft", patch: { slots } });
    expect(draftOf(both)?.slots).toEqual(slots);
    const back = got(both, { ...after, deskIsBack: true });
    expect(draftOf(back)?.picked).toBe("버스");
  });
  it("선생님이 같은 활동을 새로 놓은 것이면 비운다", () => {
    const anew = got(covered, after);
    expect(draftOf(anew)?.picked).toBeNull();
    expect(anew.aside).toEqual([]);
  });
  it("내려놓은 활동의 것은 지워, 나중에 놓여도 나오지 않는다", () => {
    const letGo = got(covered, { ...covering, kept: [] });
    expect(letGo.aside).toEqual([]);
    const later = got(letGo, { ...after, deskIsBack: true });
    expect(draftOf(later)?.picked).toBeNull();
  });
  it("덮였다가 돌아온 상태를 한꺼번에 읽어도 남는다", () => {
    const back = got(picked, { ...after, deskIsBack: true });
    expect(draftOf(back)?.picked).toBe("버스");
  });
  it("읽던 글에서 눌러 본 낱말도 남는다", () => {
    const at = reduce(open, { type: "looked", word: "milk" });
    const onStory = stepOf(1, deskOf("m1"), talkOf("왜요?"));
    const kept = [keptDeskOf({ deskId: "m1" })];
    const over = got(at, { ...covering, trail: [onStory], kept });
    expect(over.edit.looked).toEqual([]);
    const back = got(over, {
      trail: [onStory, seen],
      desk: deskOf("m1"),
      deskPutAt: 2,
      deskIsBack: true,
    });
    expect(back.edit.looked).toEqual(["milk"]);
  });
});
