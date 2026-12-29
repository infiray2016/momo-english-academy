import { useEffect, useState, useSyncExternalStore } from "react";
import { initialState, roundKey } from "./lesson-state";
import { lessonStoreOf } from "./lesson-store";
import { keepStoreOf, keptOf } from "./voice/drafts";

/** 돌아와서 응답을 기다리는 동안 다 되었는지를 읽는 사이(ms)이고, 서버에 닿지 않을 때 다시 맞춰 보는 사이다. */
const PULSE_MS = 1000;
/** 쓰던 글을 모아서 저장하는 사이(ms). */
const KEEP_MS = 300;
/** '이어서 열었어요' 알림을 보이는 시간(ms). */
const BACK_MS = 4000;

const serverState = () => initialState;

/** 세션 하나의 수업. sessionId 가 바뀌면 부품을 새로 붙인다(app.tsx 의 key). */
export function useLesson(sessionId: string) {
  const [keep] = useState(() =>
    keepStoreOf(() => window.localStorage, sessionId),
  );
  const [store] = useState(() =>
    lessonStoreOf({
      sessionId,
      fetcher: (path, init) => fetch(path, init),
      kept: keep.read(),
    }),
  );
  const state = useSyncExternalStore(
    store.subscribe,
    store.getState,
    serverState,
  );
  const { view, heard, isSending, isStreaming, isBack } = state;
  const phase = view?.phase;
  const isOffline = state.trouble?.kind === "offline";

  useEffect(() => {
    // 처음 붙을 때만 '들어왔다'고 알린다. 돌아온 때까지 그렇게 알리면 맺은 뒤 추가 연습 중인 수업이 닫힌다
    store.enter();
    const onBack = () => {
      if (document.visibilityState === "visible") store.refresh();
    };
    const onOnline = () => store.refresh();
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("online", onOnline);
    };
  }, [store]);

  // 돌아왔거나 응답이 끊겼으면 신호를 1초마다 읽는다. 흘려받는 동안에도 늦어지면 읽는다. 소리 없이 끊긴 연결은 이것으로만 안다
  const pending = view?.pending;
  const isLate = pending?.state === "slow" || pending?.state === "retrying";
  const isPulsing =
    phase === "teacher" && !isSending && (!isStreaming || isLate);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 답을 들을 때마다(쓰지 않은 답도) 다음 읽기를 잡는다
  useEffect(() => {
    if (!isPulsing) return;
    const timer = window.setTimeout(store.pulse, PULSE_MS);
    return () => window.clearTimeout(timer);
  }, [store, heard, isPulsing]);
  // 닿지 않던 서버에 다시 닿으면 저절로 맞춘다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 위와 같다
  useEffect(() => {
    if (!isOffline || isSending || phase === "teacher") return;
    const timer = window.setTimeout(store.refresh, PULSE_MS);
    return () => window.clearTimeout(timer);
  }, [store, heard, isOffline, isSending, phase]);

  // 서버가 정한 시간이 지나면 '조금 오래 걸리고 있어요'로 바꾼다
  const slowMs =
    phase === "teacher" && pending && pending.elapsedMs <= pending.slowAfterMs
      ? pending.slowAfterMs - pending.elapsedMs
      : null;
  const round = pending && roundKey(pending);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 부름이 새로 시작되면 다시 센다
  useEffect(() => {
    if (slowMs === null) return;
    const timer = window.setTimeout(
      () => store.dispatch({ type: "slow" }),
      slowMs,
    );
    return () => window.clearTimeout(timer);
  }, [store, slowMs, round]);

  // 쓰던 글을 저장한다. 화면이 닫히거나 가려질 때에는 기다리지 않는다
  const kept = view && JSON.stringify(keptOf(view, state));
  useEffect(() => {
    if (kept === null) return;
    const write = () => keep.write(JSON.parse(kept));
    const onHide = () => {
      if (document.visibilityState === "hidden") write();
    };
    const timer = window.setTimeout(write, KEEP_MS);
    window.addEventListener("pagehide", write);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", write);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [keep, kept]);
  // 앱 안에서 다른 쪽으로 가면 pagehide 가 오지 않는다. 떨어질 때 마지막 글을 적는다
  useEffect(
    () => () => {
      const last = store.getState();
      if (last.view) keep.write(keptOf(last.view, last));
    },
    [store, keep],
  );

  useEffect(() => {
    if (!isBack) return;
    const timer = window.setTimeout(
      () => store.dispatch({ type: "backSeen" }),
      BACK_MS,
    );
    return () => window.clearTimeout(timer);
  }, [store, isBack]);

  const { dispatch, peek, act, hold, end, refresh, seconds } = store;
  return { state, dispatch, peek, act, hold, end, refresh, seconds };
}
export type Lesson = ReturnType<typeof useLesson>;
