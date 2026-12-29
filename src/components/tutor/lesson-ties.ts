// 수업의 상태를 이 쪽(창 · 문서 · 기기의 저장소)에 묶는 일 둘. 붙이면 떼는 함수를 준다. use-lesson.ts 가 붙이고, 시험은 가짜 창으로 그대로 붙인다.
import type { LessonState } from "./lesson-state";
import type { lessonStoreOf } from "./lesson-store";
import type { SessionStore } from "./voice/device-store";
import { type Kept, keptOf } from "./voice/drafts";

/** 돌아와서 응답을 기다리는 동안 다 되었는지를 읽는 사이(ms)이고, 서버에 닿지 않을 때 다시 맞춰 보는 사이다. */
export const PULSE_MS = 1000;
/** 쓰던 글을 모아서 저장하는 사이(ms). */
const KEEP_MS = 300;

type Store = Pick<
  ReturnType<typeof lessonStoreOf>,
  "getState" | "subscribe" | "pulse"
>;
type Listening = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/** 응답을 직접 받고 있지 않은가. 흘려받는 동안에도 늦어지면 그렇게 본다. 소리 없이 끊긴 연결은 이것으로만 안다. */
function isPulsing({ view, isSending, isStreaming }: LessonState): boolean {
  const { state } = view?.pending ?? {};
  const isLate = state === "slow" || state === "retrying";
  return view?.phase === "teacher" && !isSending && (!isStreaming || isLate);
}
/** 돌아왔거나 응답이 끊겼으면 신호를 1초마다 읽는다. 답을 들을 때마다(쓰지 않은 답도) 다음 읽기를 잡는다. */
export function tiePulse(store: Store): () => void {
  let armedAt: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    const state = store.getState();
    const at = isPulsing(state) ? state.heard : null;
    if (at === armedAt) return;
    armedAt = at;
    clearTimeout(timer);
    if (at !== null) timer = setTimeout(store.pulse, PULSE_MS);
  };
  look();
  const leave = store.subscribe(look);
  return () => {
    leave();
    clearTimeout(timer);
  };
}

/** 기기에 둘 것. 아직 둘 것을 모르면 undefined, 지울 때는 null. */
function keepingOf(state: LessonState): Kept | null | undefined {
  // 닫힌 수업의 글은 다시 쓰이지 않는다. 화면이 든 수업은 열린 때의 것이라 따로 본다
  if (state.isClosed) return null;
  return state.view ? keptOf(state.view, state) : undefined;
}
/** 쓰던 글을 기기에 둔다. 화면이 닫히거나 가려지거나 앱 안의 다른 쪽으로 떠날 때에는 기다리지 않는다. */
export function tieKeep({
  store,
  keep,
  win = window,
  doc = document,
}: {
  store: Store;
  keep: Pick<SessionStore<Kept>, "write">;
  win?: Listening;
  doc?: Listening & Pick<Document, "visibilityState">;
}): () => void {
  let seen: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    const kept = keepingOf(store.getState());
    if (kept !== undefined) keep.write(kept);
  };
  const look = () => {
    const now = JSON.stringify(keepingOf(store.getState()));
    if (now === seen) return;
    seen = now;
    clearTimeout(timer);
    timer = setTimeout(write, KEEP_MS);
  };
  const onHide = () => {
    if (doc.visibilityState === "hidden") write();
  };
  look();
  const leave = store.subscribe(look);
  win.addEventListener("pagehide", write);
  doc.addEventListener("visibilitychange", onHide);
  return () => {
    leave();
    clearTimeout(timer);
    win.removeEventListener("pagehide", write);
    doc.removeEventListener("visibilitychange", onHide);
    // 앱 안에서 다른 쪽으로 가면 pagehide 가 오지 않는다. 떨어질 때 마지막 글을 적는다
    write();
  };
}
