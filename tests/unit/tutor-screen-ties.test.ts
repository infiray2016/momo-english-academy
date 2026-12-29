// 수업의 상태를 창 · 문서 · 기기의 저장소에 묶는 일(lesson-ties.ts): 쓰던 글을 두는 때와, 기다리는 동안의 1초 신호.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Action,
  initialState,
  type LessonState,
  reduce,
} from "@/components/tutor/lesson-state";
import { tieKeep, tiePulse } from "@/components/tutor/lesson-ties";
import type { Kept } from "@/components/tutor/voice/drafts";
import type { LiveView } from "@/core/tutor/reading/contract";
import {
  answerOf,
  deskOf,
  LESSON,
  viewOf,
  waitingOf,
} from "../fixtures/tutor/screen/views";

const at = (over: Partial<LiveView> = {}) =>
  viewOf({ lesson: LESSON, desk: deskOf("m2"), ...over });
const seen = (view: LiveView): Action => ({
  type: "view",
  view,
  since: 0,
  isReply: false,
});
const typed = (picked: string): Action => ({
  type: "draft",
  patch: { picked },
});

/** 상태만 든 가짜 수업. */
function storeOf(...actions: Action[]) {
  let state: LessonState = actions.reduce(reduce, initialState);
  const listeners = new Set<() => void>();
  const pulse = vi.fn(async () => undefined);
  return {
    pulse,
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch: (action: Action) => {
      state = reduce(state, action);
      for (const listener of listeners) listener();
    },
    listening: () => listeners.size,
  };
}
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("쓰던 글을 기기에 두기", () => {
  function tied(...actions: Action[]) {
    const store = storeOf(...actions);
    const written: (Kept | null)[] = [];
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), {
      visibilityState: "visible" as DocumentVisibilityState,
    });
    const leave = tieKeep({
      store,
      keep: { write: (kept) => written.push(kept) },
      win,
      doc,
    });
    return {
      store,
      win,
      doc,
      leave,
      count: () => written.length,
      last: () => written.at(-1)?.picked,
      written,
    };
  }
  it("쓰는 동안에는 모아서 0.3초 뒤에 한 번 적는다", () => {
    const { store, count, last } = tied(seen(at()));
    vi.advanceTimersByTime(300);
    const before = count();
    store.dispatch(typed("버스"));
    vi.advanceTimersByTime(200);
    store.dispatch(typed("걸어서"));
    vi.advanceTimersByTime(299);
    expect(count()).toBe(before);
    vi.advanceTimersByTime(1);
    expect(count()).toBe(before + 1);
    expect(last()).toBe("걸어서");
  });
  it("앱 안의 다른 쪽으로 떠나면 기다리지 않고 적고, 듣던 것을 모두 뗀다", () => {
    const { store, win, leave, count, last } = tied(seen(at()));
    store.dispatch(typed("버스"));
    leave();
    expect(last()).toBe("버스");
    const after = count();
    win.dispatchEvent(new Event("pagehide"));
    vi.advanceTimersByTime(1000);
    expect(count()).toBe(after);
    expect(store.listening()).toBe(0);
  });
  it("쪽이 닫히면(pagehide) 바로 적는다", () => {
    const { store, win, last } = tied(seen(at()));
    store.dispatch(typed("버스"));
    win.dispatchEvent(new Event("pagehide"));
    expect(last()).toBe("버스");
  });
  it("쪽이 가려지면 바로 적고, 다시 보이는 때에는 적지 않는다", () => {
    const { store, doc, count, last } = tied(seen(at()));
    store.dispatch(typed("버스"));
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(count()).toBe(0);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(last()).toBe("버스");
  });
  it("다른 곳에서 닫힌 수업이면 적어 둔 글을 지우고, 없는 수업이면 남긴다", () => {
    const closed = tied(seen(at()), typed("버스"));
    closed.store.dispatch({ type: "exit", exit: "list", isClosed: true });
    closed.leave();
    expect(closed.written).toEqual([null]);
    const missing = tied(seen(at()), typed("버스"));
    missing.store.dispatch({ type: "exit", exit: "list" });
    missing.leave();
    expect(missing.last()).toBe("버스");
  });
  it("첫 상태를 읽기 전에 떠나면 적어 둔 글을 건드리지 않는다", () => {
    const { leave, count } = tied();
    vi.advanceTimersByTime(1000);
    leave();
    expect(count()).toBe(0);
  });
});

describe("기다리는 동안의 신호", () => {
  const waiting = seen(
    at({ phase: "teacher", pending: waitingOf(1, answerOf("버스를 타고")) }),
  );
  it("선생님의 차례이면 1초마다 읽고, 답을 들을 때마다 다음 읽기를 잡는다", () => {
    const store = storeOf(waiting);
    tiePulse(store);
    vi.advanceTimersByTime(999);
    expect(store.pulse).toHaveBeenCalledTimes(0);
    vi.advanceTimersByTime(1);
    expect(store.pulse).toHaveBeenCalledTimes(1);
    // 답을 듣기 전에는 겹쳐 읽지 않는다
    vi.advanceTimersByTime(5000);
    expect(store.pulse).toHaveBeenCalledTimes(1);
    store.dispatch({ type: "reached" });
    vi.advanceTimersByTime(1000);
    expect(store.pulse).toHaveBeenCalledTimes(2);
  });
  it("도중에 선생님의 차례가 되어도 읽고, 아이의 차례가 되면 그만둔다", () => {
    const store = storeOf(seen(at()));
    tiePulse(store);
    vi.advanceTimersByTime(3000);
    expect(store.pulse).toHaveBeenCalledTimes(0);
    store.dispatch(waiting);
    vi.advanceTimersByTime(1000);
    expect(store.pulse).toHaveBeenCalledTimes(1);
    store.dispatch(seen(at({ turn: 1 })));
    vi.advanceTimersByTime(3000);
    expect(store.pulse).toHaveBeenCalledTimes(1);
  });
  it("흘려받는 동안에는 읽지 않다가, 늦어지면 읽는다", () => {
    const store = storeOf(waiting, { type: "stream", isOn: true });
    tiePulse(store);
    vi.advanceTimersByTime(3000);
    expect(store.pulse).toHaveBeenCalledTimes(0);
    store.dispatch({ type: "slow" });
    vi.advanceTimersByTime(1000);
    expect(store.pulse).toHaveBeenCalledTimes(1);
  });
  it("떠나면 잡아 둔 읽기를 놓는다", () => {
    const store = storeOf(waiting);
    tiePulse(store)();
    vi.advanceTimersByTime(3000);
    expect(store.pulse).toHaveBeenCalledTimes(0);
    expect(store.listening()).toBe(0);
  });
});
