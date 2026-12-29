import { describe, expect, it } from "vitest";
import {
  canGoOn,
  closeChoiceOf,
  closeStateOf,
  closeTurnOf,
  isJustSwapped,
} from "@/components/tutor/close-slip";
import type { LiveGiven } from "@/core/tutor/reading/contract";
import {
  answerOf,
  deskOf,
  keptDeskOf,
  stepOf,
  viewOf,
} from "../fixtures/tutor/screen/views";

describe("끝내기를 고르는 쪽지의 상태", () => {
  const offer = {
    phase: "child" as const,
    turn: 4,
    closeOffer: true,
    trail: [],
  };
  it("선생님이 마치자고 하면 말이 다 보인 뒤에 저절로 펴진다", () => {
    expect(closeStateOf(offer, null, false)).toBe("coming");
    expect(closeStateOf(offer, null, true)).toBe("offered");
  });
  it("아이가 접은 뒤에는 같은 권함으로 다시 펴지지 않고, 단추로는 다시 펴진다", () => {
    expect(closeStateOf(offer, { turn: 4, isOpen: false }, true)).toBeNull();
    expect(closeStateOf(offer, { turn: 4, isOpen: true }, true)).toBe("asked");
  });
  it("뒤의 차례에서 새로 권하면 다시 펴지고, 앞 차례에 편 것은 남지 않는다", () => {
    const folded = { turn: 3, isOpen: false };
    expect(closeStateOf(offer, folded, true)).toBe("offered");
    const quiet = { ...offer, closeOffer: false };
    expect(closeStateOf(quiet, { turn: 3, isOpen: true }, true)).toBeNull();
  });
  it("권함이 없으면 아이가 눌렀을 때에만 펴지고, 말이 끝나기를 기다리지 않는다", () => {
    const quiet = { ...offer, closeOffer: false };
    expect(closeStateOf(quiet, null, true)).toBeNull();
    expect(closeStateOf(quiet, { turn: 4, isOpen: true }, false)).toBe("asked");
  });
  it("선생님의 응답을 기다리는 동안에는 아이가 눌러 편 쪽지만 있고, 응답이 온 뒤에도 남는다", () => {
    const waiting = { ...offer, phase: "teacher" as const, closeOffer: false };
    expect(closeStateOf(waiting, null, true)).toBeNull();
    expect(closeTurnOf(waiting)).toBe(5);
    const opened = { turn: closeTurnOf(waiting), isOpen: true };
    expect(closeStateOf(waiting, opened, false)).toBe("asked");
    // 앞의 아이 차례에 편 것은 남지 않는다
    expect(closeStateOf(waiting, { turn: 4, isOpen: true }, false)).toBeNull();
    // 기다리던 응답이 오면 차례 번호가 하나 늘어 아이의 차례가 되고, 펴 둔 쪽지는 그대로다
    const came = { ...offer, turn: 5, closeOffer: false };
    expect(closeTurnOf(came)).toBe(5);
    expect(closeStateOf(came, opened, false)).toBe("asked");
  });
  it("기다리는 동안 접은 것은 적지 않아, 그 응답으로 선생님이 마치자고 하면 쪽지가 펴진다", () => {
    const waiting = { ...offer, phase: "teacher" as const, closeOffer: false };
    expect(closeChoiceOf(waiting, true)).toEqual({
      turn: 5,
      isOpen: true,
      isEarly: true,
    });
    expect(closeChoiceOf(waiting, false)).toBeNull();
    const came = { ...offer, turn: 5 };
    expect(closeStateOf(came, closeChoiceOf(waiting, false), true)).toBe(
      "offered",
    );
    // 아이의 차례에 접은 것은 적는다. 같은 권함으로 다시 펴지지 않는다
    expect(closeChoiceOf(offer, false)).toEqual({
      turn: 4,
      isOpen: false,
      isEarly: false,
    });
  });
  it("기다리며 펴 둔 쪽지는 응답을 받지 못하고 넘어온 차례에서는 잊는다", () => {
    const skipped = stepOf(5, deskOf("m2"), answerOf("걸어서"), {
      noReply: "cancelled",
    });
    const after = { ...offer, turn: 5, closeOffer: false, trail: [skipped] };
    const early = { turn: 5, isOpen: true, isEarly: true };
    expect(closeStateOf(after, early, true)).toBeNull();
    // 그 차례에 아이가 새로 누른 것은 펴진다
    expect(closeStateOf(after, closeChoiceOf(after, true), true)).toBe("asked");
  });
  it("기다리던 응답이 와서 단추가 바뀐 직후의 누름은 받지 않는다", () => {
    expect(isJustSwapped(null, 1000)).toBe(false);
    expect(isJustSwapped(1000, 1100)).toBe(true);
    expect(isJustSwapped(1000, 1500)).toBe(false);
  });
  it("응답을 받지 못한 차례와 끝난 수업에는 없다", () => {
    for (const phase of ["stalled", "closed"] as const)
      expect(
        closeStateOf({ ...offer, phase }, { turn: 4, isOpen: true }, true),
      ).toBeNull();
  });
});

describe("이어서 할 것", () => {
  const done = deskOf("m2", { done: true });
  it("아직 하지 않은 활동이나 앱이 지키는 활동이 있으면 있다", () => {
    expect(canGoOn(viewOf({ desk: deskOf("m2") }))).toBe(true);
    expect(canGoOn(viewOf({ desk: deskOf("m1") }))).toBe(true);
    expect(canGoOn(viewOf({ desk: done, kept: [keptDeskOf()] }))).toBe(true);
    expect(canGoOn(viewOf({ desk: done }))).toBe(false);
  });
  it("틀린 채로 놓여 있는 활동은 이어서 할 수 있고, 맞힌 활동은 아니다", () => {
    const marked = (mark: "right" | "wrong") =>
      viewOf({
        desk: done,
        trail: [stepOf(1, done, answerOf("걸어서"), { mark })],
      });
    expect(canGoOn(marked("wrong"))).toBe(true);
    expect(canGoOn(marked("right"))).toBe(false);
  });
  it("글을 낸 활동과 앱이 맞고 틀림을 정하지 않는 활동은 다시 할 수 있고, 다 본 종이는 아니다", () => {
    const wrote = deskOf("m7", { done: true });
    const given = { kind: "write", text: "형은 버스를 타요" } as const;
    expect(
      canGoOn(viewOf({ desk: wrote, trail: [stepOf(1, wrote, given)] })),
    ).toBe(true);
    const unmarked = viewOf({
      desk: done,
      trail: [stepOf(1, done, answerOf("걸어서"), { mark: null })],
    });
    expect(canGoOn(unmarked)).toBe(true);
    const seen = deskOf("m1", { done: true });
    const looked: LiveGiven = { kind: "seen", words: [] };
    // 가르치는 차례에 '계속해요'로 넘길 수 있는 종이는, 선생님이 마치자고 하기 전에는 이어서 할 것이 있다
    const passed = { desk: seen, trail: [stepOf(1, seen, looked)] };
    expect(canGoOn(viewOf(passed))).toBe(true);
    expect(canGoOn(viewOf({ ...passed, closeOffer: true }))).toBe(false);
    // 맞힌 뒤에 선생님께 쓴 말은 활동을 다시 연 것이 아니다
    const asked = [
      stepOf(1, done, answerOf("버스를 타고"), { mark: "right" }),
      stepOf(2, done, { kind: "talk", text: "왜요?" }),
    ];
    expect(canGoOn(viewOf({ desk: done, trail: asked }))).toBe(false);
  });
});
