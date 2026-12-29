import { useEffect, useState, useSyncExternalStore } from "react";
import { initialState, roundKey } from "./lesson-state";
import { lessonStoreOf } from "./lesson-store";
import { PULSE_MS, tieKeep, tiePulse } from "./lesson-ties";
import { keepStoreOf } from "./voice/drafts";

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
  const { view, heard, isSending, isBack } = state;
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

  useEffect(() => tiePulse(store), [store]);
  // 닿지 않던 서버에 다시 닿으면 저절로 맞춘다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 답을 들을 때마다(쓰지 않은 답도) 다음 읽기를 잡는다
  useEffect(() => {
    if (!isOffline || isSending || phase === "teacher") return;
    const timer = window.setTimeout(store.refresh, PULSE_MS);
    return () => window.clearTimeout(timer);
  }, [store, heard, isOffline, isSending, phase]);

  const pending = view?.pending;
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

  useEffect(() => tieKeep({ store, keep }), [store, keep]);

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
