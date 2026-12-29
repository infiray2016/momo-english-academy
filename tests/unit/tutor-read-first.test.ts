// 글을 처음부터 끝까지 이어서 듣는 두 가지(13절 C350 ~ C352). '계속해요'는 문장마다 읽고 뜻을 말하고 설명하며, '글 전체 듣기'는 영어와 뜻만 읽는다. 처음 · 읽는 중 · 끊김 · 끝남과, 그때마다 큰 단추가 할 일.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Closing,
  heardOn,
  isCutOf,
  isToldShown,
  type ListenEvent,
  type Listening,
  lineSayOf,
  linesDone,
  mainOf,
  NOT_YET,
  readAllOf,
  spokenOf,
} from "@/components/tutor/voice/read-first";
import type { Part } from "@/components/tutor/voice/voice-parts";
import type { LiveView } from "@/core/tutor/reading/contract";
import { deskOf, stepOf, viewOf } from "../fixtures/tutor/voice/views";

const closing: Closing = {
  afterKo: "다 읽었어요.",
  cutKo: "남은 곳이 있어요.",
  turn: 0,
};
/** 끝까지 들은 뒤의 말과 다 듣지 못한 뒤의 말. */
const after = { ko: closing.afterKo, turn: 0 };
const cutAfter = { ko: closing.cutKo, turn: 0 };
const TOTAL = 3;
const start = (from = 0): ListenEvent => ({
  type: "start",
  from,
  total: TOTAL,
  turn: 0,
});
const played = (at: number, meant = at): ListenEvent => ({
  type: "played",
  meant,
  at,
  closing,
});
const end = (
  result: "ended" | "stopped" | "failed" | "blocked",
): ListenEvent => ({ type: "end", result, closing });
const stop: ListenEvent = { type: "stop" };
const run = (...events: ListenEvent[]) => events.reduce(heardOn, NOT_YET);
const main = (now: Listening) => mainOf(now, true);
/** 뜻이 두 토막으로 나뉘는 문장과 한 토막인 문장. */
const TWO = [
  { id: "s1", en: "One.", ko: "하나예요. 둘이에요." },
  { id: "s2", en: "Three.", ko: "셋이에요." },
];
const TEACH = {
  s1: ["one 은 '하나'예요. 셈할 때 써요."],
  s2: ["three 는 '셋'이에요.", "소리가 길어요."],
};

describe("듣기의 상태", () => {
  it("처음에는 듣기, 읽는 동안에는 멈추기, 다 읽으면 보내기다", () => {
    expect(main(NOT_YET)).toBe("listen");
    expect(main(run(start()))).toBe("stop");
    expect(main(run(start(), played(1)))).toBe("stop");
    const done = run(start(), played(1), played(2), played(3));
    expect(main(done)).toBe("send");
    expect(done).toMatchObject({ isReading: false, after });
    // 뒤에 이어 읽던 말이 끊겨도 그대로다
    expect(heardOn(done, end("stopped"))).toBe(done);
  });
  it("아이가 멈추면 끝난 것이 아니라 쉬는 것이고, 뒤따라오는 재생기의 알림은 아무것도 바꾸지 않는다", () => {
    const now = run(start(), played(1), stop);
    expect(main(now)).toBe("listen");
    expect(now).toMatchObject({ at: 1, after: null, isOver: false });
    expect(heardOn(now, end("stopped"))).toBe(now);
  });
  it("아이가 멈추거나 다른 소리나 숨은 쪽 때문에 끊기면 끊긴 문장부터 이어 읽는다", () => {
    for (const why of [stop, end("stopped")])
      expect(run(start(), played(1), why)).toMatchObject({ at: 1 });
    const cut = run(start(), played(1), end("stopped"));
    expect(main(cut)).toBe("listen");
    expect(cut).toMatchObject({ at: 1, after: null });
    const again = [start(1), played(2), played(3)].reduce(heardOn, cut);
    expect(main(again)).toBe("send");
    expect(again.played).toBe(TOTAL);
  });
  it("이어서 들을 것은 듣기를 시작했다가 끊긴 동안뿐이다", () => {
    const isCut = (now: Listening) => isCutOf(main(now), now);
    expect(isCut(run(start(), end("stopped")))).toBe(true);
    expect(isCut(run(start(), played(1), end("stopped")))).toBe(true);
    expect(isCut(run(start(), played(1), stop))).toBe(true);
    for (const now of [
      NOT_YET,
      run(start(), played(1)),
      run(start(), played(1), played(2), played(3)),
    ])
      expect(isCut(now)).toBe(false);
    // 소리를 끄면 누르는 것이 듣기가 아니라 보내기다
    const cut = run(start(), end("stopped"));
    expect(isCutOf(mainOf(cut, false), cut)).toBe(false);
  });
  it("소리를 내지 못하면 그 문장부터 한 번 더 읽고, 같은 문장에서 또 내지 못하면 넘어갈 수 있다", () => {
    for (const result of ["failed", "blocked"] as const) {
      const first = run(start(), played(1), end(result));
      expect(main(first)).toBe("listen");
      expect(first).toMatchObject({ at: 1, after: null });
      const stuck = [start(1), end(result)].reduce(heardOn, first);
      expect(main(stuck)).toBe("send");
      expect(stuck.after).toEqual(cutAfter);
      expect(stuck.played).toBe(1);
      // 다시 읽어 지나간 뒤에 다른 문장에서 내지 못한 것은 처음이다
      const later = [start(1), played(2), end(result)].reduce(heardOn, first);
      expect(main(later)).toBe("listen");
      expect(later.at).toBe(2);
    }
  });
  it("소리가 꺼져 있거나 낼 수 없으면 언제나 보낸다", () => {
    for (const now of [NOT_YET, run(start()), run(start(), end("stopped"))])
      expect(mainOf(now, false)).toBe("send");
  });
  it("소리를 내지 못한 뒤의 말은 따로 있고, 없으면 다 들은 뒤의 말이다", () => {
    const { cutKo, ...plain } = closing;
    const fail: ListenEvent = { type: "end", result: "failed", closing: plain };
    const failed = run(start(), played(1), fail, start(1), fail);
    expect(failed.after).toEqual(after);
    const cut = run(start(), end("failed"), start(), end("failed"));
    expect(cut.after).toEqual(cutAfter);
  });
  it("듣기를 시작한 적이 없으면 입력에 넣을 것이 없다", () => {
    expect(readAllOf(NOT_YET, NOT_YET)).toBeUndefined();
    expect(readAllOf(run(start()), NOT_YET)).toEqual({
      parts: TOTAL,
      played: 0,
      withKo: true,
      taught: 0,
    });
  });
  it("뜻은 두 가지 듣기 가운데 멀리 간 쪽을 세고, 설명은 '계속해요'로 들은 것만 센다", () => {
    const one = run(start(), played(1), stop);
    const two = run(start(), played(1), played(2), stop);
    expect(readAllOf(one, two)).toMatchObject({ played: 2, taught: 1 });
    expect(readAllOf(two, one)).toMatchObject({ played: 2, taught: 2 });
    expect(readAllOf(NOT_YET, two)).toEqual({
      parts: TOTAL,
      played: 2,
      withKo: true,
      taught: 0,
    });
  });
  it("문장마다 영어를 읽고 뜻을 말하고, 설명이 있으면 이어서 설명한다", () => {
    const ko = (text: string) => ({ text, lang: "ko" });
    const en = (text: string) => ({ text, lang: "en" });
    expect(spokenOf({ sentences: TWO })).toEqual([
      [en("One."), ko("하나예요. 둘이에요.")],
      [en("Three."), ko("셋이에요.")],
    ]);
    expect(spokenOf({ sentences: TWO, teach: TEACH })).toEqual([
      [en("One."), ko("하나예요. 둘이에요."), ...TEACH.s1.map(ko)],
      [en("Three."), ko("셋이에요."), ...TEACH.s2.map(ko)],
    ]);
  });
  it("설명하는 동안 말풍선에는 그 문장과 뜻과 설명이 선생님의 말로 보인다", () => {
    const [, second] = TWO;
    if (!second) throw new Error("문장이 없다");
    expect(lineSayOf({ teach: TEACH }, second)).toEqual([
      {
        type: "sentence",
        en: "Three.",
        meaningKo: "셋이에요.",
        meaningFrom: "material",
      },
      ...TEACH.s2.map((ko) => ({ type: "talk", ko })),
    ]);
  });
  it("영어만 난 문장은 세지 않고, 뜻까지 다 난 문장을 센다", () => {
    const lines = spokenOf({ sentences: TWO });
    expect([0, 1, 2, 3, 4, 5, 6].map((n) => linesDone(lines, n))).toEqual([
      0, 0, 0, 1, 1, 2, 2,
    ]);
  });
  it("설명의 끝 토막까지 나야 한 문장이다", () => {
    const lines = spokenOf({ sentences: TWO, teach: TEACH });
    expect([4, 5, 8, 9].map((n) => linesDone(lines, n))).toEqual([0, 1, 1, 2]);
  });
});

/** 소리 부품의 가짜. 부른 것을 적고, 알림은 시험이 부른다. */
type More = {
  onPart: (played: number) => void;
  onEnd: (report: { result: string }) => void;
  tail?: { key: string; parts: Part[] };
};
const sound = vi.hoisted(() => ({
  canHear: true,
  calls: [] as { key: string; parts: unknown[]; more: unknown }[],
  stops: 0,
}));
vi.mock("@/components/tutor/voice/speech", () => ({
  useIsSoundOn: () => sound.canHear,
  useCanHear: () => sound.canHear,
  useNowReading: () => null,
  useSpeech: () => ({
    playing: null,
    read: () => undefined,
    readAll: (key: string, parts: unknown[], more: unknown) =>
      sound.calls.push({ key, parts, more }),
    stop: () => {
      sound.stops += 1;
    },
  }),
}));
beforeEach(() => {
  Object.assign(sound, { canHear: true, calls: [], stops: 0 });
});

const readFirst = { afterKo: "여기까지가 오늘 글이에요." };
describe("말풍선에 남는 문장의 말", () => {
  const still = { isReading: false, isOver: false };
  const reading = { isReading: true, isOver: false };
  it("설명하는 동안과 멈춘 동안에 보이고, 멈춘 채 '글 전체 듣기'로 읽는 동안에는 치운다", () => {
    expect(isToldShown(reading, still, true)).toBe(true);
    expect(isToldShown(still, still, true)).toBe(true);
    expect(isToldShown(still, reading, true)).toBe(false);
  });
  it("설명을 시작하지 않았거나 다 들었으면 보이지 않는다", () => {
    expect(isToldShown(still, still, false)).toBe(false);
    expect(isToldShown({ isReading: false, isOver: true }, still, true)).toBe(
      false,
    );
  });
});

describe("재생기에 맡기는 것", () => {
  const lesson = {
    id: "six-story",
    titleKo: "글",
    genreKo: "이야기",
    level: 6,
    goalKo: "목표",
    paragraphStarts: { m1: ["s1"], n1: ["s1"] } as Record<string, string[]>,
    practiceKo: { same: "", new: "" },
    teachKo: { m1: TEACH, n1: TEACH },
  } satisfies LiveView["lesson"];
  const story = { title: "Two", sentences: TWO, glossary: [] };
  const desk = deskOf("m1", { story });
  /** '글 전체 듣기'로 읽는 것과 '계속해요'로 읽는 것. */
  const plain = spokenOf({ sentences: TWO }).flat();
  const all = spokenOf({ sentences: TWO, teach: TEACH }).flat();
  type Api = ReturnType<
    typeof import("@/components/tutor/voice/read-first").useReadFirst
  >;
  const met = vi.fn();
  /** 이 수업의 종이로 부품을 한 번 부른다. oldKey 를 주면 그 종이를 펴 보는 중이다. */
  const apiOf = async (
    over: Partial<LiveView>,
    oldId: string | null = null,
  ) => {
    const { useReadFirst } = await import(
      "@/components/tutor/voice/read-first"
    );
    const { papersOf, topPaper } = await import("@/components/tutor/papers");
    const view = viewOf({ lesson, desk, ...over });
    const papers = papersOf(view);
    const top = topPaper(papers);
    const old = papers.list.find((p) => p.id === oldId && p !== top);
    let api: Api | undefined;
    const Probe = () => {
      api = useReadFirst(view, { top, old, no: 0, onMeaning: met });
      return null;
    };
    renderToStaticMarkup(createElement(Probe));
    if (!api) throw new Error("부품이 불리지 않았다");
    return { api, top, old };
  };
  const moreAt = (at: number) => sound.calls[at]?.more as More;
  beforeEach(() => met.mockClear());

  it("'계속해요'는 영어 · 뜻 · 설명을 차례로 맡기고, 뒤에 이어 읽을 말은 다른 이름으로 맡긴다", async () => {
    const { api, top } = await apiOf({ readFirst });
    expect(api.readAll()).toBeUndefined();
    api.press();
    expect(sound.calls[0]?.key).toBe(`all:${top?.key}`);
    expect(sound.calls[0]?.parts).toEqual(all);
    expect(moreAt(0).tail).toEqual({
      key: "say:1000",
      parts: [{ text: readFirst.afterKo, lang: "ko" }],
    });
    // 선생님의 첫말을 먼저 멈춘다
    expect(sound.stops).toBe(1);
    // 첫 문장은 영어 하나 · 뜻 둘 · 설명 둘이다. 뜻까지 났으면 들은 문장이고, 다섯 토막이 다 나야 설명까지 들은 문장이다
    moreAt(0).onPart(2);
    expect(api.readAll()).toMatchObject({ played: 0, taught: 0 });
    for (const parts of [3, 4]) {
      moreAt(0).onPart(parts);
      expect(api.readAll()).toMatchObject({ played: 1, taught: 0 });
    }
    moreAt(0).onPart(5);
    expect(api.readAll()).toEqual({
      parts: 2,
      played: 1,
      withKo: true,
      taught: 1,
    });
  });
  it("설명을 듣다가 끊겨도, 이어 읽을 때는 그 문장의 영어부터 읽는다", async () => {
    const { api } = await apiOf({ readFirst });
    api.press();
    moreAt(0).onPart(5);
    moreAt(0).onPart(7);
    moreAt(0).onEnd({ result: "stopped" });
    api.press();
    expect(sound.calls[1]?.parts).toEqual(all.slice(3));
    moreAt(1).onPart(4);
    expect(api.readAll()).toMatchObject({ played: 2, taught: 2 });
  });
  it("'글 전체 듣기'를 먼저 들어도 '계속해요'는 첫 문장부터 설명한다", async () => {
    const { api } = await apiOf({ readFirst });
    api.pressHead?.();
    expect(sound.calls[0]?.parts).toEqual(plain);
    expect(moreAt(0).tail).toBeUndefined();
    moreAt(0).onPart(5);
    expect(api.readAll()).toMatchObject({ played: 2, taught: 0 });
    api.press();
    expect(sound.calls[1]?.parts).toEqual(all);
  });
  it("추가 연습의 새 글 종이에서도 똑같이 읽는다", async () => {
    const fresh = deskOf("m1", { id: "n1", isNewStory: true, story });
    const { api, top } = await apiOf({ desk: fresh, readFirst });
    expect(api.main).toBe("listen");
    api.press();
    expect(sound.calls[0]).toMatchObject({
      key: `all:${top?.key}`,
      parts: all,
    });
  });
  it("readFirst 가 없어도 종이 머리의 단추로 뜻까지 읽고 센다. 다 읽은 뒤의 말은 없다", async () => {
    const { api } = await apiOf({});
    expect(api.main).toBe("send");
    api.pressHead?.();
    expect(sound.calls[0]?.parts).toEqual(plain);
    expect(moreAt(0).tail).toBeUndefined();
    moreAt(0).onPart(5);
    expect(api.readAll()).toEqual({
      parts: 2,
      played: 2,
      withKo: true,
      taught: 0,
    });
    // 지금 책상의 글에서 들은 뜻은 readAll 이 알린다
    expect(met).not.toHaveBeenCalled();
  });
  it("지나온 종이에서는 읽기 시작해 뜻이 보인 문장마다 한 번씩 알리고, 입력에는 싣지 않는다", async () => {
    const trail = [stepOf(1, desk, { kind: "seen", words: [] })];
    const { api, old } = await apiOf({ desk: deskOf("m2"), trail }, "m1");
    api.pressHead?.();
    expect(sound.calls[0]?.key).toBe(`all:${old?.key}`);
    // 소리가 나기 전부터 그 문장의 뜻이 띠에 보인다
    expect(met.mock.calls).toEqual([["s1"]]);
    for (const at of [1, 2, 3, 4]) moreAt(0).onPart(at);
    expect(met.mock.calls).toEqual([["s1"], ["s2"]]);
    moreAt(0).onPart(5);
    expect(met).toHaveBeenCalledTimes(2);
    expect(api.readAll()).toBeUndefined();
  });
  it("한 줄에 한 문장인 종이에서는 읽어 주는 일을 맡지 않는다", async () => {
    const { api } = await apiOf({ lesson: undefined, readFirst });
    expect(api.main).toBe("send");
    expect(api.pressHead).toBeNull();
  });

  describe("새로 고친 뒤", () => {
    const map = new Map<string, string>();
    beforeEach(() => {
      map.clear();
      vi.stubGlobal("window", {
        localStorage: {
          getItem: (key: string) => map.get(key) ?? null,
          setItem: (key: string, value: string) => map.set(key, value),
          removeItem: (key: string) => map.delete(key),
        },
      });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("듣던 문장에서 멈춘 채로 되살아나, 그 문장부터 이어 읽는다", async () => {
      const { api } = await apiOf({ readFirst });
      api.press();
      moreAt(0).onPart(5);
      // 둘째 문장을 읽는 중에 새로 고쳤다
      const { api: again } = await apiOf({ readFirst });
      expect(again).toMatchObject({
        main: "listen",
        isCut: true,
        isBegun: true,
        isReading: false,
        line: { at: 1, id: "s2", key: null },
      });
      expect(again.readAll()).toMatchObject({ played: 1, taught: 1 });
      again.press();
      expect(sound.calls[1]?.parts).toEqual(all.slice(3));
    });
    it("끝까지 들었으면 끝까지 들은 채로 되살아나, 큰 단추가 그 사실을 실어 보낸다", async () => {
      const { api } = await apiOf({ readFirst });
      api.press();
      for (const at of [5, 9]) moreAt(0).onPart(at);
      const { api: again } = await apiOf({ readFirst });
      expect(again).toMatchObject({
        main: "send",
        line: null,
        afterKo: readFirst.afterKo,
      });
      expect(again.readAll()).toEqual({
        parts: 2,
        played: 2,
        withKo: true,
        taught: 2,
      });
    });
    it("다른 수업에서는 처음부터이고, 저장한 값의 꼴이 어긋났으면 쓰지 않는다", async () => {
      const { api } = await apiOf({ readFirst });
      api.press();
      moreAt(0).onPart(5);
      const other = await apiOf({ readFirst, lessonId: "live-2" });
      expect(other.api.isCut).toBe(false);
      expect(other.api.readAll()).toBeUndefined();
      for (const bad of ["{", '[["live-1",{"teach:x":{"at":-1}}]]']) {
        map.set("momo-tutor-listened", bad);
        expect((await apiOf({ readFirst })).api.isCut).toBe(false);
      }
    });
  });
});
