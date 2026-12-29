// 수업 화면이 서버와 주고받는 차례(읽기 수업을 앱으로 물음 2 · 5): 들어온 때와 돌아온 때의 상태 읽기, 흘러오는 줄, 취소와 끊김, 받지 않은 답.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lessonStoreOf } from "@/components/tutor/lesson-store";
import { linesOf } from "@/components/tutor/tutor-http";
import type {
  LiveFixed,
  LiveSay,
  LiveView,
  TutorLine,
} from "@/core/tutor/reading/contract";
import { slimOf } from "@/core/tutor/reading/wire";
import {
  deskOf,
  LESSON,
  stalledOf,
  stepOf,
  viewOf,
  waitingOf,
} from "../fixtures/tutor/screen/views";

const M1 = deskOf("m1").story;
if (!M1) throw new Error("m1");
const FIXED: LiveFixed = { lesson: LESSON, stories: { m1: M1 } };
const givenOf = (answer: string) => ({
  kind: "answer" as const,
  answer,
  text: answer,
  seconds: 4,
});
const GIVEN = givenOf("버스를 타고");
const at = (over: Partial<LiveView> = {}) =>
  viewOf({ lesson: LESSON, desk: deskOf("m2"), ...over });
const slim = (view: LiveView) => slimOf(view, FIXED);
const waiting = (over: Parameters<typeof waitingOf>[2] = {}) =>
  at({ phase: "teacher", pending: waitingOf(1, GIVEN, over) });
const answered = at({
  turn: 1,
  desk: deskOf("m4"),
  trail: [stepOf(1, deskOf("m2"), GIVEN)],
  say: [{ type: "talk", ko: "맞아요." }],
});
const SAY: LiveSay[] = [{ type: "talk", ko: "맞아요." }];

const json = (body: unknown, status = 200) => Response.json(body, { status });
const open = (view: LiveView, isResting = false) =>
  json({ fixed: FIXED, view: slim(view), isResting });
/** 줄을 손으로 하나씩 흘리는 응답. */
function streamed() {
  const encoder = new TextEncoder();
  let isLeft = false;
  let hand: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      hand = controller;
    },
    cancel: () => {
      isLeft = true;
    },
  });
  const raw = async (text: string) => {
    hand.enqueue(encoder.encode(text));
    await settle();
  };
  return {
    res: new Response(body),
    raw,
    /** 화면이 연결을 놓았는가. */
    isLeft: () => isLeft,
    line: (line: TutorLine) => raw(`${JSON.stringify(line)}\n`),
    close: async () => {
      hand.close();
      await settle();
    },
    cut: async () => {
      hand.error(new Error("끊김"));
      await settle();
    },
  };
}
const settle = () => new Promise<void>((done) => setTimeout(done, 0));

/** 가짜 서버. 길마다 답을 차례로 준다. 답이 없으면 닿지 않은 것이다. */
function storeWith(kept = null) {
  const asked: { path: string; body?: Record<string, unknown> }[] = [];
  const answers: (Response | Promise<Response> | null)[] = [];
  let id = 0;
  const store = lessonStoreOf({
    sessionId: "s-1",
    fetcher: async (path, init) => {
      asked.push({
        path: path.replace("/api/tutor/s-1", ""),
        ...(init.body ? { body: JSON.parse(String(init.body)) } : {}),
      });
      const answer = answers.shift();
      if (!answer) throw new TypeError("닿지 않음");
      return answer;
    },
    kept,
    now: () => 0,
    newId: () => {
      id += 1;
      return `try-${id}`;
    },
  });
  return {
    store,
    asked,
    paths: () => asked.map((a) => a.path),
    next: (...list: typeof answers) => answers.push(...list),
  };
}
async function opened(view = at()) {
  const hand = storeWith();
  hand.next(open(view));
  await hand.store.enter();
  return hand;
}

describe("상태 읽기", () => {
  it("화면이 처음 붙을 때 한 번만 '들어왔다'고 알린다. 두 번 붙어도(StrictMode) 한 번이다", async () => {
    const { store, paths, next } = storeWith();
    next(open(at()));
    await Promise.all([store.enter(), store.enter()]);
    expect(paths()).toEqual(["?enter=1"]);
    expect(store.getState().view?.desk?.id).toBe("m2");
  });
  it("다른 앱에 다녀온 때와 실패한 뒤에 다시 읽을 때는 표시를 붙이지 않는다", async () => {
    const { store, paths, next } = await opened();
    next(open(at()), json({}, 500), open(at()));
    await store.refresh();
    await store.act(GIVEN);
    expect(paths()).toEqual(["?enter=1", "", "/turn", ""]);
  });
  it("처음 읽기가 서버에 닿지 않았으면 다음 읽기가 다시 알린다. 닿은 뒤로는 붙이지 않는다", async () => {
    const { store, paths, next } = storeWith();
    next(null);
    await store.enter();
    expect(store.getState()).toMatchObject({
      view: null,
      trouble: { kind: "offline" },
    });
    next(open(at()), open(at()));
    await store.refresh();
    await store.refresh();
    expect(paths()).toEqual(["?enter=1", "?enter=1", ""]);
    expect(store.getState().trouble).toBeNull();
  });
  it("기본 수업을 맺은 뒤 다시 들어오면 서버가 준 끝 종이를 그대로 보인다", async () => {
    const { store } = await opened(at({ phase: "closed", desk: null }));
    expect(store.getState().view?.phase).toBe("closed");
  });
  it("신호는 끝났는지만 읽고, 끝났으면 화면을 한 번 읽는다", async () => {
    const { store, paths, next } = await opened(waiting());
    next(json({ phase: "teacher", round: 1 }));
    await store.pulse();
    expect(store.getState().view?.phase).toBe("teacher");
    next(json({ phase: "child", round: 0 }), open(answered));
    await store.pulse();
    expect(paths().slice(1)).toEqual(["?pulse=1", "?pulse=1", ""]);
    expect(store.getState().view?.desk?.id).toBe("m4");
  });
  it.each([
    ["closed", 409, "list"],
    ["missing", 404, "list"],
    ["version", 409, "version"],
  ] as const)(
    "이을 수 없는 수업(%s)이면 화면을 떠난다",
    async (code, status, exit) => {
      const { store, next } = storeWith();
      next(json({ code, whyKo: "까닭" }, status));
      await store.enter();
      expect(store.getState().exit).toBe(exit);
      // 수업 도중에 단계가 바뀐 때도 같다. 다음 누름에서 안다
      const later = await opened();
      later.next(json({ code, whyKo: "까닭" }, status));
      await later.store.act(GIVEN);
      expect(later.store.getState()).toMatchObject({ exit, isSending: false });
      expect(later.paths()).toEqual(["?enter=1", "/turn"]);
    },
  );
});

describe("흘러오는 응답", () => {
  it("받은 화면, 말, 마지막 화면이 온 차례대로 보인다", async () => {
    const { store, asked, next } = await opened();
    const live = streamed();
    next(live.res);
    const done = store.act(GIVEN);
    expect(store.getState().isSending).toBe(true);
    await settle();
    await live.line({ t: "view", view: slim(waiting()) });
    expect(store.getState()).toMatchObject({
      isSending: false,
      isStreaming: true,
      view: { phase: "teacher", say: [] },
    });
    await live.line({ t: "say", say: SAY });
    expect(store.getState().view?.say).toEqual(SAY);
    await live.line({ t: "view", view: slim(answered) });
    await live.close();
    await done;
    expect(store.getState()).toMatchObject({
      isStreaming: false,
      view: { phase: "child", turn: 1, desk: { id: "m4" } },
    });
    expect(asked.at(-1)?.body).toMatchObject({
      attemptId: "try-1",
      kind: "act",
      act: { kind: "answer", lessonId: "s-1", deskId: "m2", turn: 1 },
    });
    expect(asked).toHaveLength(2);
  });
  it("서버가 스스로 다시 보내면 흘러온 말을 거두고 그렇게 알린다", async () => {
    const { store, next } = await opened();
    const live = streamed();
    next(live.res);
    store.act(GIVEN);
    await settle();
    await live.line({ t: "view", view: slim(waiting()) });
    await live.line({ t: "say", say: SAY });
    await live.line({ t: "again" });
    expect(store.getState().view).toMatchObject({
      say: [],
      pending: { state: "retrying" },
    });
  });
  it("응답을 받지 못했으면 입력을 보관한 화면과 쉬는 중인지를 함께 받는다", async () => {
    const { store, next, paths } = await opened();
    const live = streamed();
    next(live.res);
    const done = store.act(GIVEN);
    await settle();
    await live.line({ t: "view", view: slim(waiting()) });
    const view = at({ phase: "stalled", pending: stalledOf(1, GIVEN) });
    await live.line({ t: "error", view: slim(view), isResting: true });
    await live.close();
    await done;
    expect(store.getState()).toMatchObject({
      isResting: true,
      view: { phase: "stalled", pending: { given: GIVEN } },
    });
    expect(paths()).toHaveLength(2);
  });
  it.each(["close", "cut"] as const)(
    "마지막 화면이 오기 전에 연결이 끝나면(%s) 알리지 않고 상태를 다시 읽는다",
    async (end) => {
      const { store, next, paths } = await opened();
      const live = streamed();
      next(live.res, open(answered));
      const done = store.act(GIVEN);
      await settle();
      await live.line({ t: "view", view: slim(waiting()) });
      await live[end]();
      await done;
      expect(paths()).toEqual(["?enter=1", "/turn", ""]);
      expect(store.getState()).toMatchObject({
        trouble: null,
        view: { turn: 1, desk: { id: "m4" } },
      });
    },
  );
  it("오류 줄에 화면이 없으면(저장하지 못함) 신호로 기다렸다가 상태를 읽는다", async () => {
    const { store, next, paths } = await opened();
    const live = streamed();
    next(live.res);
    const done = store.act(GIVEN);
    await settle();
    await live.line({ t: "view", view: slim(waiting()) });
    await live.line({ t: "error", view: null, isResting: false });
    await live.close();
    await done;
    // 신호를 읽는 조건이다: 선생님의 차례이고, 보내는 중도 흘려받는 중도 아니다
    expect(store.getState()).toMatchObject({
      isSending: false,
      isStreaming: false,
      trouble: null,
      view: { phase: "teacher" },
    });
    expect(paths()).toEqual(["?enter=1", "/turn"]);
    const view = at({ phase: "stalled", pending: stalledOf(1, GIVEN) });
    next(json({ phase: "stalled", round: 1 }), open(view));
    await store.pulse();
    expect(paths().slice(2)).toEqual(["?pulse=1", ""]);
    expect(store.getState().view?.phase).toBe("stalled");
  });
  it("화면 없는 오류 줄이 맨 먼저 와도 보내는 중에 멈추지 않는다", async () => {
    const { store, next, paths } = await opened();
    const live = streamed();
    next(live.res, open(at()));
    const done = store.act(GIVEN);
    await settle();
    await live.line({ t: "error", view: null, isResting: false });
    await live.close();
    await done;
    expect(store.getState().isSending).toBe(false);
    expect(paths()).toEqual(["?enter=1", "/turn", ""]);
  });
  it("다시 읽은 화면이 아직 기다리는 중이면 흘러온 말을 거두지 않는다", async () => {
    const { store, next } = await opened();
    const live = streamed();
    next(live.res, open(waiting()));
    const done = store.act(GIVEN);
    await settle();
    await live.line({ t: "view", view: slim(waiting()) });
    await live.line({ t: "say", say: SAY });
    await live.cut();
    await done;
    expect(store.getState().view).toMatchObject({ phase: "teacher", say: SAY });
  });
  it("한 줄이 여러 토막으로 와도, 여러 줄이 한꺼번에 와도 읽는다. 끊긴 마지막 토막은 버린다", async () => {
    const live = streamed();
    const got: TutorLine[] = [];
    const reading = (async () => {
      if (live.res.body)
        for await (const line of linesOf(live.res.body)) got.push(line);
    })();
    const text = `${JSON.stringify({ t: "say", say: SAY })}\n`;
    await live.raw(text.slice(0, 20));
    expect(got).toEqual([]);
    await live.raw(
      `${text.slice(20)}${JSON.stringify({ t: "again" })}\n{"t":"vi`,
    );
    await live.close();
    await reading;
    expect(got).toEqual([{ t: "say", say: SAY }, { t: "again" }]);
  });
});

describe("그만 기다리기와 끝내기", () => {
  it("그만 기다린 뒤에 오는 줄은 쓰지 않는다", async () => {
    const { store, next, asked } = await opened();
    const live = streamed();
    next(live.res);
    const done = store.act(GIVEN);
    await settle();
    await live.line({ t: "view", view: slim(waiting()) });
    const stopped = at({ phase: "stalled", pending: stalledOf(1, GIVEN) });
    next(json({ view: slim(stopped) }));
    await store.hold("cancel");
    expect(asked.at(-1)).toEqual({
      path: "/move",
      body: {
        kind: "cancel",
        hold: { lessonId: "s-1", turn: 1, round: 1 },
      },
    });
    // 늦게 온 첫 줄에서 연결을 놓는다
    await live.line({ t: "view", view: slim(answered) });
    await done;
    expect(live.isLeft()).toBe(true);
    expect(store.getState()).toMatchObject({
      isStreaming: false,
      view: { phase: "stalled", say: [] },
    });
    // 뒤에 상태를 다시 읽지도 않는다. 서버가 준 화면이 이미 있다
    expect(asked).toHaveLength(3);
  });
  it("그만 기다리는 사이에 응답이 이미 왔으면, 알리지 않고 함께 온 화면을 보인다", async () => {
    const { store, next, paths } = await opened(waiting());
    next(json({ code: "behind", whyKo: "", view: slim(answered) }, 409));
    await store.hold("cancel");
    expect(store.getState()).toMatchObject({
      trouble: null,
      isSending: false,
      view: { turn: 1, phase: "child" },
    });
    expect(paths()).toEqual(["?enter=1", "/move"]);
  });
  it("기다리는 동안 끝내면 끝 종이가 남고, 뒤에 온 줄이 되돌리지 않는다", async () => {
    const { store, next } = await opened();
    const live = streamed();
    next(live.res);
    const done = store.act(GIVEN);
    await settle();
    await live.line({ t: "view", view: slim(waiting()) });
    next(json({ view: slim(at({ phase: "closed", desk: null })) }));
    await store.end();
    await live.line({ t: "view", view: slim(answered) });
    await done;
    expect(store.getState().view?.phase).toBe("closed");
  });
  it("'다시 물어보기'는 보관한 차례를 다음 부름으로 흘려받는다", async () => {
    const stopped = at({ phase: "stalled", pending: stalledOf(1, GIVEN) });
    const { store, next, asked } = await opened(stopped);
    const live = streamed();
    next(live.res);
    store.hold("retry");
    await settle();
    expect(asked.at(-1)).toMatchObject({
      path: "/turn",
      body: { kind: "retry", hold: { turn: 1, round: 1 } },
    });
    await live.line({ t: "view", view: slim(waiting({ round: 2 })) });
    expect(store.getState().view).toMatchObject({
      phase: "teacher",
      pending: { round: 2 },
    });
  });
});

describe("보내지 못한 입력", () => {
  it("닿지 않았으면 넣은 것을 두고 알리며, 같은 것을 다시 내면 같은 시도로 보낸다", async () => {
    const { store, next, asked } = await opened();
    next(null, null);
    await store.act({ ...GIVEN, seconds: 3 });
    expect(store.getState()).toMatchObject({
      trouble: { kind: "offline" },
      isSending: false,
    });
    next(open(at()));
    await store.refresh();
    expect(store.getState().trouble).toEqual({ kind: "unsent" });
    // 걸린 시간만 달라진 것은 같은 입력이다
    next(null, null);
    await store.act({ ...GIVEN, seconds: 9 });
    next(null, null);
    await store.act(givenOf("걸어서"));
    const tries = asked.flatMap(({ body }) => body?.attemptId ?? []);
    expect(tries).toEqual(["try-1", "try-1", "try-2"]);
  });
  it("서버가 받았는데 답이 오다 끊긴 것이면, 다시 읽은 화면에서 이어진다", async () => {
    const { store, next } = await opened();
    next(null, open(waiting()));
    await store.act(GIVEN);
    expect(store.getState()).toMatchObject({
      trouble: null,
      sent: null,
      view: { phase: "teacher" },
    });
  });
  it("지난 화면에서 낸 것이면 함께 온 지금 화면에 맞추고 그렇다고 알린다", async () => {
    const { store, next, paths } = await opened();
    next(json({ code: "behind", whyKo: "", view: slim(answered) }, 409));
    await store.act(GIVEN);
    expect(store.getState()).toMatchObject({
      trouble: { kind: "moved" },
      view: { turn: 1, desk: { id: "m4" } },
    });
    expect(paths()).toHaveLength(2);
  });
  it.each([
    ["글이 너무 큼(413)", { code: "bad", whyKo: "까닭" }, 413],
    ["접근 쿠키가 없음(401)", {}, 401],
  ])(
    "%s: 수업을 떠나지 않고 넣은 것을 둔 채 알리며, 다시 낼 수 있다",
    async (_, body, status) => {
      const { store, next, asked } = await opened();
      next(json(body, status), open(at()));
      await store.act(GIVEN);
      expect(store.getState()).toMatchObject({
        trouble: { kind: "refused" },
        isSending: false,
        exit: null,
        view: { phase: "child", desk: { id: "m2" } },
      });
      next(json({}, 500), open(at()));
      await store.act(GIVEN);
      expect(asked.filter(({ path }) => path === "/turn")).toHaveLength(2);
    },
  );
  it("보내는 동안과 선생님의 차례에는 새 입력을 보내지 않는다", async () => {
    const { store, next, asked } = await opened();
    next(new Promise(() => undefined));
    store.act(GIVEN);
    store.act(GIVEN);
    const other = await opened(waiting());
    await other.store.act(GIVEN);
    await settle();
    expect(asked).toHaveLength(2);
    expect(other.asked).toHaveLength(1);
  });
});

describe("서버가 오류(500)로 답한 때", () => {
  it("서버가 받은 입력이면, 다시 읽은 화면에서 이어지고 알림이 남지 않는다", async () => {
    const { store, next } = await opened();
    next(json({}, 500), open(waiting()));
    await store.act(GIVEN);
    expect(store.getState()).toMatchObject({
      trouble: null,
      sent: null,
      view: { phase: "teacher" },
    });
  });
  it("받지 않은 입력이면 다시 읽은 뒤에도 알리고, 다음에 온 화면을 그 입력의 답으로 보지 않는다", async () => {
    const { store, next } = await opened();
    next(json({}, 500), open(at()));
    await store.act(GIVEN);
    expect(store.getState()).toMatchObject({
      trouble: { kind: "refused" },
      sent: null,
    });
  });
  it("끝내기가 되었는데 오류로 답했으면 끝 종이만 보인다", async () => {
    const { store, next } = await opened();
    next(json({}, 500), open(at({ phase: "closed", desk: null })));
    await store.end();
    expect(store.getState()).toMatchObject({
      trouble: null,
      view: { phase: "closed" },
    });
  });
  it("그만 기다리기가 되지 않았으면 기다린 시간이 늘어도 알림을 남긴다", async () => {
    const { store, next } = await opened(waiting({ elapsedMs: 1000 }));
    next(json({}, 500), open(waiting({ elapsedMs: 5000 })));
    await store.hold("cancel");
    expect(store.getState().trouble).toEqual({ kind: "refused" });
  });
  it("읽기만 실패했으면 보내지 못했다고 하지 않고, 다시 읽히면 지운다", async () => {
    const { store, next } = await opened();
    next(json({}, 500));
    await store.refresh();
    expect(store.getState().trouble).toEqual({ kind: "offline" });
    next(open(at()));
    await store.refresh();
    expect(store.getState().trouble).toBeNull();
    const other = await opened(waiting());
    other.next(json({}, 500));
    await other.store.pulse();
    expect(other.store.getState().trouble).toEqual({ kind: "offline" });
    other.next(json({ phase: "teacher" }));
    await other.store.pulse();
    expect(other.store.getState().trouble).toBeNull();
  });
  it("처음 읽기가 실패했으면 열지 못했다고 알리고, 다음 읽기가 '들어왔다'고 다시 알린다", async () => {
    const { store, next, paths } = storeWith();
    next(json({}, 500), open(at()));
    await store.enter();
    expect(store.getState().trouble).toEqual({ kind: "refused" });
    await store.refresh();
    expect(paths()).toEqual(["?enter=1", "?enter=1"]);
    expect(store.getState().trouble).toBeNull();
  });
});

describe("머리만 오고 첫 줄이 오지 않는 응답", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it("8초 뒤에 연결을 놓고 상태를 다시 읽어, 다시 낼 수 있다", async () => {
    const { store, next, asked } = await opened();
    const reply = streamed();
    next(reply.res, open(at()), null, null);
    store.act(GIVEN);
    await vi.advanceTimersByTimeAsync(7900);
    expect(store.getState().isSending).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(reply.isLeft()).toBe(true);
    expect(store.getState()).toMatchObject({
      isSending: false,
      trouble: { kind: "unsent" },
    });
    await store.act(GIVEN);
    const tries = asked.flatMap(({ body }) => body?.attemptId ?? []);
    expect(tries).toEqual(["try-1", "try-1"]);
  });
  it("첫 줄이 온 뒤에는 오래 걸려도 놓지 않는다", async () => {
    const { store, next } = await opened();
    const reply = streamed();
    next(reply.res);
    store.act(GIVEN);
    await vi.advanceTimersByTimeAsync(10);
    const line = reply.line({ t: "view", view: slim(waiting()) });
    await vi.advanceTimersByTimeAsync(60_000);
    await line;
    expect(reply.isLeft()).toBe(false);
    expect(store.getState().isStreaming).toBe(true);
  });
});

describe("저장소의 시계와 알림", () => {
  it("아이의 차례가 시작된 때부터 걸린 시간을 센다", async () => {
    let time = 1000;
    const store = lessonStoreOf({
      sessionId: "s-1",
      fetcher: async () => open(at()),
      kept: null,
      now: () => time,
    });
    time = 5000;
    await store.enter();
    time = 12_400;
    expect(store.seconds()).toBe(7);
  });
  it("구독을 끊으면 더 알리지 않는다", async () => {
    const { store, next } = await opened();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    next(open(at()));
    await store.refresh();
    expect(listener).toHaveBeenCalled();
    stop();
    listener.mockClear();
    store.dispatch({ type: "backSeen" });
    expect(listener).not.toHaveBeenCalled();
  });
});
