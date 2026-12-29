// 지금 아이를 정하는 순수 함수와 쿠키 값의 꼴(여러 자녀 spec 설계 1 · 2, 13절 C356). 아이 0 · 1 · 2명 × 쿠키 없음 · 틀림 · 어제 · 오늘.
import { describe, expect, it } from "vitest";
import {
  childChoiceOf,
  childCookieText,
  currentChildOf,
  orderedChildren,
  parentChildOf,
  parseChildCookie,
} from "@/core/profile/current-child";

const FIRST = {
  id: "11111111-1111-4111-8111-111111111111",
  displayName: "하나",
  englishName: "Hana",
};
const SECOND = {
  id: "22222222-2222-4222-8222-222222222222",
  displayName: "두리",
  englishName: "Duri",
};
const STRANGER = "99999999-9999-4999-8999-999999999999";
const TODAY = "2026-12-29";
const YESTERDAY = "2026-12-28";
const cookie = (childId: string, learningDay = TODAY) => ({
  childId,
  learningDay,
});

describe("지금 아이", () => {
  it("AC-K1 아이가 없으면 없고, 한 명이면 쿠키와 관계없이 그 아이다", () => {
    expect(currentChildOf([])).toBeUndefined();
    expect(currentChildOf([FIRST])).toBe(FIRST);
    expect(currentChildOf([FIRST], cookie(STRANGER))).toBe(FIRST);
  });

  it("AC-K1 둘 이상이면 쿠키의 아이이고, 쿠키가 없거나 목록에 없는 id 면 첫 아이로 넘어가지 않고 없다", () => {
    const both = [FIRST, SECOND];
    expect(currentChildOf(both, cookie(SECOND.id))).toBe(SECOND);
    // 수업 도중에 학습일이 바뀌어도 그 아이다(묻는 것은 홈의 일이다)
    expect(currentChildOf(both, cookie(FIRST.id, YESTERDAY))).toBe(FIRST);
    expect(currentChildOf(both)).toBeUndefined();
    expect(currentChildOf(both, cookie(STRANGER))).toBeUndefined();
  });
});

describe("부모 화면이 보는 아이", () => {
  const both = [FIRST, SECOND];

  it("AC-K8 고른 아이가 먼저이고, 고르지 않았으면 이 기기의 지금 아이이며, 둘 다 없으면 첫 아이다", () => {
    const current = cookie(SECOND.id);
    expect(parentChildOf(both, { seenId: FIRST.id, cookie: current })).toBe(
      FIRST,
    );
    expect(parentChildOf(both, { cookie: current })).toBe(SECOND);
    expect(parentChildOf(both)).toBe(FIRST);
  });

  it("AC-K8 목록에 없는 id 는 없는 것으로 보고, 아이가 없는 집에서는 없다", () => {
    expect(
      parentChildOf(both, { seenId: STRANGER, cookie: cookie(SECOND.id) }),
    ).toBe(SECOND);
    expect(
      parentChildOf(both, { seenId: STRANGER, cookie: cookie(STRANGER) }),
    ).toBe(FIRST);
    expect(parentChildOf([])).toBeUndefined();
  });
});

describe("홈에서 묻는 때(AC-K2)", () => {
  const both = [FIRST, SECOND];
  const chosen = (value?: ReturnType<typeof cookie>, askDaily = true) => ({
    cookie: value,
    today: TODAY,
    askDaily,
  });

  it("아이가 없으면 none, 한 명이면 묻지 않는다", () => {
    expect(childChoiceOf([])).toEqual({ kind: "none" });
    expect(childChoiceOf([FIRST])).toEqual({
      kind: "child",
      child: FIRST,
      several: false,
    });
  });

  it.each([
    ["쿠키 없음", undefined],
    ["목록에 없는 id", cookie(STRANGER)],
    ["어제 고른 쿠키", cookie(SECOND.id, YESTERDAY)],
  ])("둘 이상이고 %s 이면 묻는다", (_, value) => {
    expect(childChoiceOf(both, chosen(value))).toEqual({ kind: "pick" });
  });

  it("둘 이상이고 오늘 고른 쿠키면 묻지 않고 그 아이다", () => {
    expect(childChoiceOf(both, chosen(cookie(SECOND.id)))).toEqual({
      kind: "child",
      child: SECOND,
      several: true,
    });
  });

  it("하루 한 번 묻기를 끄면 어제 고른 아이를 기억하지만, 고른 적이 없으면 묻는다", () => {
    expect(
      childChoiceOf(both, chosen(cookie(SECOND.id, YESTERDAY), false)),
    ).toMatchObject({ kind: "child", child: SECOND });
    expect(childChoiceOf(both, chosen(undefined, false))).toEqual({
      kind: "pick",
    });
  });
});

describe("쿠키 값", () => {
  it("AC-K12 쿠키 값은 아이 id 와 학습일뿐이고 이름이 없으며, 읽으면 그대로 돌아온다", () => {
    const text = childCookieText({ childId: SECOND.id, learningDay: TODAY });
    expect(text).toBe(`${SECOND.id}.${TODAY}`);
    expect(text).not.toContain(SECOND.displayName);
    expect(text).not.toContain(SECOND.englishName);
    expect(parseChildCookie(text)).toEqual(cookie(SECOND.id));
  });

  it.each([
    undefined,
    "",
    SECOND.id,
    TODAY,
    `${SECOND.id}.`,
    `${SECOND.id}.오늘`,
    `${SECOND.id}.${TODAY}.x`,
    `not-a-uuid.${TODAY}`,
  ])("꼴이 틀린 값(%s)은 없는 것으로 본다", (text) => {
    expect(parseChildCookie(text)).toBeUndefined();
  });
});

describe("카드의 차례", () => {
  it("차례 값이 작은 아이가 앞이고, 같으면 id 차례로 늘 같다", () => {
    const row = (id: string, order: number) => ({ child: { id }, order });
    expect(
      orderedChildren([row("c", 2), row("b", 0), row("a", 0)]).map((c) => c.id),
    ).toEqual(["a", "b", "c"]);
  });
});
