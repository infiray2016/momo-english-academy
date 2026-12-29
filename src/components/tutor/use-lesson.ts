import { useCallback, useEffect, useReducer, useRef } from "react";
import type {
  LiveAct,
  LiveEnd,
  LiveHold,
  LivePainted,
  LivePeek,
  LivePeeks,
  LiveView,
} from "@/core/tutor/reading/contract";
import {
  actOf,
  type Given,
  initialState,
  isGivingOf,
  reduce,
  roundKey,
  type Trouble,
} from "./lesson-state";
import { peekBoxOf, peekTimeOf } from "./peeks";
import { keepStoreOf, keptOf } from "./voice/drafts";
import type { Heard } from "./voice/voice-player";

/** 선생님의 차례 동안 다시 읽는 사이(ms)와, 서버에 닿지 않을 때의 사이. */
const POLL_MS = 200;
const OFFLINE_POLL_MS = 1000;
const LIMIT_MS = 8000;
/** 쓰던 글을 모아서 저장하는 사이(ms). */
const KEEP_MS = 300;
/** '이어서 열었어요' 알림을 보이는 시간(ms). */
const BACK_MS = 4000;

type Reply = { ok: true; view: LiveView } | { ok: false; trouble: Trouble };
async function call(path: string, body?: unknown): Promise<Reply> {
  const isPost = path !== "/api/state";
  try {
    const res = await fetch(path, {
      method: isPost ? "POST" : "GET",
      headers: isPost ? { "Content-Type": "application/json" } : undefined,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(LIMIT_MS),
    });
    if (res.ok) return { ok: true, view: await res.json() };
    const whyKo = await res.json().then(
      (data: { whyKo?: string }) => data.whyKo,
      () => undefined,
    );
    return {
      ok: false,
      trouble: { kind: res.status === 409 ? "moved" : "refused", whyKo },
    };
  } catch {
    return { ok: false, trouble: { kind: "offline" } };
  }
}
/** 답의 내용을 쓰지 않는 것(204). */
const tell = (path: string, body: unknown, init: RequestInit = {}) =>
  fetch(path, {
    ...init,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => undefined);
/** 편 뜻을 알린다. 편 바로 뒤에 새로 고치거나 닫아도 보낸다. 받지 못한 것은 아이에게 알리지 않는다. */
const tellPeeks = async (body: LivePeeks) => {
  const signal = AbortSignal.timeout(LIMIT_MS);
  const res = await tell("/api/peek", body, { signal, keepalive: true });
  return res?.ok ?? false;
};

/** 화면이 실제로 그려진 뒤에 부른다. */
const afterPaint = (run: () => void) =>
  requestAnimationFrame(() => window.setTimeout(run, 0));
/** 부름 하나의 시계. 아이가 누른 때부터 잰다. */
type Clock = { from: number; painted: LivePainted; isClosed: boolean };
const clockFrom = (lessonId: string, turn: number, round: number): Clock => ({
  from: performance.now(),
  painted: {
    lessonId,
    turn,
    round,
    sentMs: null,
    markMs: null,
    firstSayMs: null,
    readyMs: null,
  },
  isClosed: false,
});
const stamp = (
  { painted, from }: Clock,
  name: "sentMs" | "markMs" | "firstSayMs" | "readyMs",
) =>
  afterPaint(() => {
    painted[name] ??= Math.round(performance.now() - from);
  });

export function useLesson() {
  const store = useRef(keepStoreOf(() => window.localStorage)).current;
  const [state, dispatch] = useReducer(reduce, null, () => ({
    ...initialState,
    kept: store.read(),
  }));
  const { view, trouble, isSending, heard } = state;
  /** 요청을 보내는 때의 상태. 늦게 온 답을 가리는 데 쓴다. */
  const latest = useRef(state);
  latest.current = state;
  const clock = useRef<Clock | null>(null);
  const peekBox = useRef(peekBoxOf(tellPeeks)).current;
  /** 아이의 차례가 시작된 때. 걸린 시간을 센다. */
  const turnFrom = useRef(performance.now());

  const refresh = useCallback(async (isQuiet = false): Promise<void> => {
    const since = latest.current.heard;
    const reply = await call("/api/state");
    const { view: now, heard: by, isSending: isBusy } = latest.current;
    if (!reply.ok) {
      if (!isQuiet && !isBusy && since === by)
        dispatch({ type: "trouble", trouble: reply.trouble });
      return;
    }
    dispatch({ type: "view", view: reply.view, since, isReply: false });
    // 그 사이에 다른 수업의 답을 들었으면 어느 쪽이 나중인지 알 수 없다. 한 번 더 읽어 정한다
    if (since < by && now && now.lessonId !== reply.view.lessonId)
      return refresh(isQuiet);
  }, []);
  /**
   * 보내고, 받아들여지지 않았으면(409 등) 넣은 것을 그대로 둔 채 서버의 수업에 다시 맞춘다.
   * isMovedQuiet 이면 409 를 알리지 않는다(그 사이에 응답이 온 것이라 그대로 따르면 된다).
   */
  const post = async (path: string, body: unknown, isMovedQuiet = false) => {
    const since = latest.current.heard;
    const reply = await call(path, body);
    if (reply.ok) {
      const { view: now, heard: by } = latest.current;
      dispatch({ type: "view", view: reply.view, since, isReply: true });
      if (since < by && now && now.lessonId !== reply.view.lessonId)
        await refresh(true);
      return true;
    }
    const { kind } = reply.trouble;
    // 시계는 서버가 받지 않았을 때에만 비운다. 닿지 않은 것은 받았을 수도 있어 그대로 둔다
    if (kind !== "offline" && (path === "/api/act" || path === "/api/retry"))
      clock.current = null;
    dispatch(
      isMovedQuiet && kind === "moved"
        ? { type: "settled" }
        : { type: "trouble", trouble: reply.trouble },
    );
    await refresh(true);
    return false;
  };

  useEffect(() => {
    refresh();
    // 다른 탭에서 수업이 나아갔을 수 있어, 돌아오면 다시 맞춘다
    const onBack = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onBack);
    return () => document.removeEventListener("visibilitychange", onBack);
  }, [refresh]);

  // 선생님의 차례 동안 계속 읽는다. 답을 들을 때마다(쓰지 않은 답도) 다음 읽기를 잡는다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 답을 들을 때마다 다시 잡는다
  useEffect(() => {
    if (view?.phase !== "teacher" || isSending) return;
    const timer = window.setTimeout(
      refresh,
      trouble?.kind === "offline" ? OFFLINE_POLL_MS : POLL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [heard, view?.phase, isSending, refresh]);

  // 쓰던 글을 저장한다. 화면이 닫히거나 가려질 때에는 기다리지 않는다
  const kept = view && JSON.stringify(keptOf(view, state));
  useEffect(() => {
    if (kept === null) return;
    const keep = () => store.write(JSON.parse(kept));
    const onHide = () => {
      if (document.visibilityState === "hidden") keep();
    };
    const timer = window.setTimeout(keep, KEEP_MS);
    window.addEventListener("pagehide", keep);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", keep);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [store, kept]);

  const { isBack } = state;
  useEffect(() => {
    if (!isBack) return;
    const timer = window.setTimeout(
      () => dispatch({ type: "backSeen" }),
      BACK_MS,
    );
    return () => window.clearTimeout(timer);
  }, [isBack]);

  const phase = view?.phase;
  const turn = view?.turn;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 아이의 차례가 새로 올 때마다 다시 센다
  useEffect(() => {
    if (phase === "child") turnFrom.current = performance.now();
  }, [phase, turn]);

  // 냈다는 표시(기다리는 줄)가 그려진 때를 적는다. 화면은 같은 값(isGivingOf)으로 그 줄을 보인다
  const isGiving = isGivingOf(state);
  useEffect(() => {
    if (isGiving && clock.current) stamp(clock.current, "sentMs");
  }, [isGiving]);

  const { isUnsent } = state;
  // 그려진 때를 적는다. 표시 · 첫 말 · 다시 누를 수 있게 된 때
  useEffect(() => {
    if (isUnsent) clock.current = null;
    const now = clock.current;
    if (!view || !now || now.isClosed) return;
    const { painted } = now;
    const { pending, trail } = view;
    const isThis = pending !== null && roundKey(pending) === roundKey(painted);
    const step = trail.find((s) => s.turn === painted.turn);
    const isAnswered = step?.noReply === null;
    // 다시 물어본 부름에서는 표시가 이미 그려져 있다
    if (view.mark?.turn === painted.turn && painted.round === 1)
      stamp(now, "markMs");
    if ((isAnswered || (isThis && phase === "teacher")) && view.say.length > 0)
      stamp(now, "firstSayMs");
    const isStalled = isThis && phase === "stalled";
    const isLeft = pending !== null && pending.round > painted.round;
    const isShut = phase === "closed" || phase === "halted";
    if (!isStalled && !isLeft && !isShut && !step) return;
    now.isClosed = true;
    if (isStalled || (isAnswered && phase === "child")) stamp(now, "readyMs");
    afterPaint(() => {
      // 받다 만 말은 화면에서 빠졌다. 응답 없이 끝난 부름에는 첫 말이 없다
      if (!isAnswered) painted.firstSayMs = null;
      dispatch({ type: "painted", painted: { ...painted } });
      tell("/api/painted", painted);
    });
  }, [view, phase, isUnsent]);

  /** 아이가 새로 편 뜻을 그때 서버에 알린다. */
  const peek = (peeks: readonly LivePeek[]) => {
    if (!view || view.lessonId === null || peeks.length === 0) return;
    const time = peekTimeOf(state);
    peekBox.tell(
      view.lessonId,
      peeks.map((p) => ({ ...p, ...time })),
    );
  };
  /** by 는 누른 때까지 선생님의 지난 말을, readAll 은 글 전체를 들은 것이다. 없으면 넣지 않는다. */
  const act = (given: Given, by?: Heard, readAll?: LiveAct["readAll"]) => {
    if (view?.phase !== "child" || !view.desk || isSending) return;
    const { lessonId } = view;
    if (lessonId === null) return;
    const next = view.turn + 1;
    clock.current = clockFrom(lessonId, next, 1);
    dispatch({ type: "sending", sent: { turn: next, given } });
    peekBox.flush(lessonId);
    const body: LiveAct = actOf(given, {
      lessonId,
      deskId: view.desk.id,
      turn: next,
      clickedAt: Date.now(),
      ...(by && { heard: by }),
      ...(readAll && { readAll }),
    });
    post("/api/act", body);
  };
  /** 기다리는(또는 응답을 받지 못한) 차례에 하는 일. */
  const hold = (kind: "cancel" | "retry" | "skip") => {
    if (!view?.pending || view.lessonId === null || isSending) return;
    const { lessonId, pending } = view;
    if (kind === "retry")
      clock.current = clockFrom(lessonId, pending.turn, pending.round + 1);
    dispatch({ type: "sending", sent: null, isRetry: kind === "retry" });
    const body: LiveHold = {
      lessonId,
      turn: pending.turn,
      round: pending.round,
    };
    post(`/api/${kind}`, body, kind === "cancel");
  };
  const end = () => {
    if (!view || view.lessonId === null || isSending) return;
    dispatch({ type: "sending", sent: null });
    peekBox.flush(view.lessonId);
    const body: LiveEnd = { lessonId: view.lessonId };
    post("/api/end", body);
  };
  /** 이 차례에 걸린 시간(초). */
  const seconds = () =>
    Math.max(0, Math.round((performance.now() - turnFrom.current) / 1000));

  return {
    state,
    dispatch,
    peek,
    act,
    hold,
    end,
    refresh,
    seconds,
  };
}
export type Lesson = ReturnType<typeof useLesson>;
