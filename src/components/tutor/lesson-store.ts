// 수업 하나의 상태와 서버와 주고받는 차례. React 밖에 있어 언제나 마지막 상태를 보고, 시험에서는 가짜 응답으로 그대로 돌린다.
// 시계로 하는 일(신호 읽기 · 느림 세기 · 알림 거두기)은 use-lesson.ts 가 잡는다.
import type {
  LiveAct,
  LiveFixed,
  LivePeek,
  SlimView,
  TutorLine,
  TutorMoveBody,
  TutorTurnBody,
} from "@/core/tutor/reading/contract";
import { fullOf } from "@/core/tutor/reading/wire";
import {
  type Action,
  actOf,
  type Given,
  initialState,
  type LessonState,
  reduce,
  type Sent,
} from "./lesson-state";
import { peekBoxOf, peekTimeOf } from "./peeks";
import { type Failure, type Fetcher, tutorHttpOf } from "./tutor-http";
import type { Kept } from "./voice/drafts";
import type { Heard } from "./voice/voice-player";

/** 같은 입력인가를 보는 이름. 걸린 시간은 누를 때마다 다르므로 뺀다. */
const nameOf = ({ turn, given }: Sent) =>
  JSON.stringify([turn, { ...given, seconds: 0 }]);
type HoldKind = "cancel" | "retry" | "skip";
/** 이 수업을 이 화면에서 더 할 수 없다는 거절인가. */
const isLeaving = (code: string | null | undefined) =>
  code === "closed" || code === "missing" || code === "version";

export function lessonStoreOf({
  sessionId,
  fetcher,
  kept,
  now = () => performance.now(),
  newId = () => crypto.randomUUID(),
}: {
  sessionId: string;
  fetcher: Fetcher;
  /** 이 기기에 남아 있던 쓰던 것. */
  kept: Kept | null;
  now?: () => number;
  newId?: () => string;
}) {
  const http = tutorHttpOf(sessionId, fetcher);
  const peekBox = peekBoxOf(http.peek);
  const listeners = new Set<() => void>();
  let state: LessonState = { ...initialState, kept };
  /** 수업 내내 바뀌지 않는 자료. 처음 읽을 때 한 번 온다. */
  let fixed: LiveFixed | null = null;
  let hasAsked = false;
  /** 수업 화면이 붙은 것을 서버가 알았는가. 처음 읽기가 되지 않았으면(닿지 않음 · 서버의 오류) 다음 읽기가 다시 알린다. */
  let hasEntered = false;
  /** 지금 받고 있는 응답의 표. 그만 기다렸거나 끝냈으면 비워, 뒤에 온 줄을 쓰지 않는다. */
  let live: object | null = null;
  /** 닿지 않은 입력의 시도 id. 같은 것을 다시 보낼 때 쓴다. */
  let unreached: { name: string; attemptId: string } | null = null;
  /** 아이의 차례가 시작된 때. 걸린 시간을 센다. */
  let turnFrom = now();

  const dispatch = (action: Action) => {
    const was = state.view;
    state = reduce(state, action);
    const { view } = state;
    if (
      view?.phase === "child" &&
      (was?.phase !== "child" || was.turn !== view.turn)
    )
      turnFrom = now();
    for (const listener of listeners) listener();
  };
  const take = (
    slim: SlimView,
    from: { since: number; isReply: boolean; isResting?: boolean },
  ) => {
    if (fixed) dispatch({ type: "view", view: fullOf(slim, fixed), ...from });
  };

  /**
   * 받지 않은 답. 이을 수 없는 수업이면 화면을 떠나고, 그 밖에는 넣은 것을 그대로 둔 채 알린다. 새 화면이 함께 왔으면 거기에 맞춘다.
   * isRead: 보낸 것이 아니라 읽기의 실패다. 열려 있는 수업에서는 '보내지 못했어요'가 아니라 닿지 않은 것으로 알리고, 다시 읽히면 지운다.
   */
  const refuse = (
    { refused }: Failure,
    { isMovedQuiet = false, isRead = false } = {},
  ) => {
    const code = refused?.code;
    if (code === "closed" || code === "missing")
      return dispatch({
        type: "exit",
        exit: "list",
        isClosed: code === "closed",
      });
    if (code === "version") return dispatch({ type: "exit", exit: "version" });
    if (code === "behind" && isMovedQuiet) dispatch({ type: "settled" });
    else
      dispatch({
        type: "trouble",
        trouble: {
          kind:
            !refused || (isRead && state.view)
              ? "offline"
              : code === "behind"
                ? "moved"
                : "refused",
        },
        isUnsure: code === null,
      });
    if (refused?.view)
      take(refused.view, { since: state.heard, isReply: true });
  };

  /** 다른 앱에 다녀왔거나, 실패한 뒤이거나, 기다리던 응답이 다 되었을 때 다시 읽는다. '들어왔다'는 표시는 처음 붙은 것을 알릴 때에만 붙는다. */
  const refresh = async (isQuiet = false) => {
    const since = state.heard;
    const reply = await http.open(!hasEntered);
    if (!reply.ok) {
      if (
        isLeaving(reply.refused?.code) ||
        (!isQuiet && !state.isSending && since === state.heard)
      )
        refuse(reply, { isRead: true });
      return;
    }
    hasEntered = true;
    const { fixed: own, view, isResting } = reply.data;
    fixed = own;
    take(view, { since, isReply: false, isResting });
  };
  /** 수업 화면이 붙었다. 되풀이해 불러도 한 번만 읽는다. */
  const enter = async () => {
    if (hasAsked) return;
    hasAsked = true;
    await refresh();
  };
  /** 응답을 직접 받고 있지 않을 때, 다 되었는지만 읽는다. */
  const pulse = async () => {
    const since = state.heard;
    const reply = await http.pulse();
    if (since !== state.heard || state.isSending) return;
    if (!reply.ok) refuse(reply, { isRead: true });
    else if (reply.data.phase === "teacher") dispatch({ type: "reached" });
    else await refresh();
  };

  /** 응답 한 줄. 이 뒤에 상태를 바로 다시 읽지 않아도 되면 참이다. */
  const takeLine = (line: TutorLine, isFirst: boolean): boolean => {
    // 다시 읽은 상태가 먼저 와 있을 수 있어, 화면이 온 줄은 언제나 어느 쪽이 나중인지를 본다
    const since = -1;
    switch (line.t) {
      case "view":
        take(line.view, { since, isReply: isFirst });
        return line.view.phase !== "teacher";
      case "say":
        dispatch({ type: "say", say: line.say });
        return false;
      case "again":
        dispatch({ type: "again" });
        return false;
      case "error": {
        const { view, isResting } = line;
        if (view) {
          take(view, { since, isReply: isFirst, isResting });
          return true;
        }
        // 서버가 적지 못했다. 기다리는 화면을 두면 신호 읽기(use-lesson.ts)가 이어받는다
        if (isFirst) dispatch({ type: "settled" });
        return !isFirst;
      }
    }
  };
  /** 한 차례를 보내고 응답을 흘려받는다. */
  const turn = async (body: TutorTurnBody, name: string) => {
    const mine = {};
    live = mine;
    const reply = await http.turn(body);
    if (!reply.ok) {
      live = null;
      unreached = reply.refused ? null : { name, attemptId: body.attemptId };
      refuse(reply);
      if (state.exit === null && !reply.refused?.view) await refresh(true);
      return;
    }
    dispatch({ type: "stream", isOn: true });
    let count = 0;
    let isDone = false;
    try {
      for await (const line of reply.data) {
        if (live !== mine) return;
        isDone = takeLine(line, count === 0) || isDone;
        count += 1;
      }
    } catch {
      // 받다가 끊겼다. 서버는 응답을 끝까지 받아 적으므로 아래에서 다시 읽는다
    }
    if (live !== mine) return;
    live = null;
    dispatch({ type: "stream", isOn: false });
    if (count > 0) unreached = null;
    else {
      unreached = { name, attemptId: body.attemptId };
      refuse({ ok: false, refused: null });
    }
    // 알리지 않는다. 닿지 않으면 바로 뒤의 신호 읽기가 알린다
    if (!isDone) await refresh(true);
  };
  const attemptOf = (name: string) =>
    unreached?.name === name ? unreached.attemptId : newId();

  const move = async (body: TutorMoveBody, isMovedQuiet = false) => {
    const since = state.heard;
    const reply = await http.move(body);
    if (reply.ok) {
      live = null;
      dispatch({ type: "stream", isOn: false });
      take(reply.data.view, { since, isReply: true });
      return;
    }
    refuse(reply, { isMovedQuiet });
    if (state.exit === null && !reply.refused?.view) await refresh(true);
  };

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispatch,
    enter,
    refresh,
    pulse,
    /** 아이가 새로 편 뜻을 그때 서버에 알린다. */
    peek: (peeks: readonly LivePeek[]) => {
      if (!state.view || peeks.length === 0) return;
      const time = peekTimeOf(state);
      peekBox.tell(
        sessionId,
        peeks.map((p) => ({ ...p, ...time })),
      );
    },
    /** by 는 누른 때까지 선생님의 지난 말을, readAll 은 글 전체를 들은 것이다. 없으면 넣지 않는다. */
    act: async (given: Given, by?: Heard, readAll?: LiveAct["readAll"]) => {
      const { view, isSending } = state;
      if (view?.phase !== "child" || !view.desk || isSending) return;
      const sent = { turn: view.turn + 1, given };
      const name = nameOf(sent);
      dispatch({ type: "sending", sent });
      peekBox.flush(sessionId);
      const act = actOf(given, {
        lessonId: sessionId,
        deskId: view.desk.id,
        turn: sent.turn,
        clickedAt: Date.now(),
        ...(by && { heard: by }),
        ...(readAll && { readAll }),
      });
      await turn({ attemptId: attemptOf(name), kind: "act", act }, name);
    },
    /** 기다리는(또는 응답을 받지 못한) 차례에 하는 일. */
    hold: async (kind: HoldKind) => {
      const { view, isSending } = state;
      if (!view?.pending || isSending) return;
      const { turn: at, round } = view.pending;
      const held = { lessonId: sessionId, turn: at, round };
      dispatch({ type: "sending", sent: null, isRetry: kind === "retry" });
      if (kind !== "retry")
        return move({ kind, hold: held }, kind === "cancel");
      const name = `retry:${at}:${round}`;
      await turn({ attemptId: attemptOf(name), kind, hold: held }, name);
    },
    end: async () => {
      if (!state.view || state.isSending) return;
      dispatch({ type: "sending", sent: null });
      peekBox.flush(sessionId);
      await move({ kind: "end", end: { lessonId: sessionId } });
    },
    /** 이 차례에 걸린 시간(초). */
    seconds: () => Math.max(0, Math.round((now() - turnFrom) / 1000)),
  };
}
