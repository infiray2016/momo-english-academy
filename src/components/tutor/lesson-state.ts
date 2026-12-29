// 서버가 준 수업(LiveView)과 아이가 아직 보내지 않은 것을 함께 든 화면의 상태. 모두 순수 함수다(시계와 통신은 use-lesson.ts).

import type {
  LiveAct,
  LivePainted,
  LiveView,
} from "@/core/tutor/reading/contract";
import { accepted, deskKeyOf, drafted, lookedAt, sortedEdits } from "./papers";
import type { Draft } from "./parts/player";
import { type Kept, NO_UNSENT, restoredOf, type Unsent } from "./voice/drafts";

type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Place = Pick<
  LiveAct,
  "lessonId" | "deskId" | "turn" | "clickedAt" | "heard" | "readAll"
>;
/** 화면이 내는 입력. 수업 · 책상의 id, 차례 번호, 누른 때와 그때까지 들은 것(heard · readAll)은 보낼 때 채운다. 편 뜻은 싣지 않는다(편 그때 peeks.ts 가 알린다). */
export type Given = Without<LiveAct, keyof Place | "peeked">;
/** 서버로 보내는 입력. */
export const actOf = (given: Given, place: Place): LiveAct => ({
  ...given,
  ...place,
});
/** 보냈지만 받았다는 답을 아직 못 본 입력. */
export type Sent = { turn: number; given: Given };
/**
 * moved: 서버의 수업이 화면보다 앞서 있어 다시 맞췄다(409).
 * switched: 다시 맞추고 보니 다른 수업이 열려 있어 그 수업으로 옮겨 왔다.
 * gone: 다시 맞추고 보니 열린 수업이 없다(서버가 새로 떴다).
 * unsent: 서버에 다시 닿았지만 보낸 것은 받지 못했다.
 * offline: 서버에 닿지 않는다. refused: 서버가 받지 않았다.
 */
export type Trouble = {
  kind: "moved" | "switched" | "gone" | "unsent" | "offline" | "refused";
  whyKo?: string;
};

export type LessonState = Unsent & {
  view: LiveView | null;
  /** 지금까지 들은 답의 수. 요청을 보낸 뒤에 다른 답을 먼저 들었는지를 이것으로 안다. */
  heard: number;
  /** 화면을 열 때 저장소에 있던 쓰던 글. 처음 수업을 읽을 때 한 번 쓴다. */
  kept: Kept | null;
  sent: Sent | null;
  /** 보내지 못한 입력이 있는가. 다음 입력을 낼 때까지 남는다. */
  isUnsent: boolean;
  /** 보내고 답을 기다리는 중인가. */
  isSending: boolean;
  /** 보내는 것이 '다시 물어보기'인가. isSending 일 때만 뜻이 있다. */
  isRetrying: boolean;
  trouble: Trouble | null;
  /** 하던 수업에 다시 붙었다는 알림을 보이는 중인가. */
  isBack: boolean;
  /** 화면이 잰 때(roundKey 마다). */
  painted: Record<string, LivePainted>;
};
export const initialState: LessonState = {
  ...NO_UNSENT,
  view: null,
  heard: 0,
  kept: null,
  sent: null,
  isUnsent: false,
  isSending: false,
  isRetrying: false,
  trouble: null,
  isBack: false,
  painted: {},
};
/** 선생님께 가는 것(새 입력이나 다시 물어보기)을 보냈고, 서버가 받았다는 답을 기다리는 짧은 사이인가. 이때부터 기다리는 줄을 보인다. */
export const isGivingOf = ({
  isSending,
  sent,
  isRetrying,
}: Pick<LessonState, "isSending" | "sent" | "isRetrying">) =>
  isSending && (sent !== null || isRetrying);
export const roundKey = ({ turn, round }: { turn: number; round: number }) =>
  `${turn}:${round}`;

export type Action =
  | {
      type: "view";
      view: LiveView;
      /** 이 요청을 보낼 때의 heard. */
      since: number;
      /** 보낸 것(POST)에 대한 답인가. 거짓이면 다시 읽은 상태다. */
      isReply: boolean;
    }
  | { type: "sending"; sent: Sent | null; isRetry?: boolean }
  /** 받지 않았다는 답이지만 알리지 않고 상태만 다시 읽는다. */
  | { type: "settled" }
  | { type: "trouble"; trouble: Trouble }
  | { type: "draft"; patch: Partial<Draft> }
  | { type: "looked"; word: string }
  /** card 는 질문 예시 카드로 칸을 채운 것이다. 글을 고쳐도 남고, 칸을 모두 비우면 잊는다. */
  | { type: "talk"; text?: string; isOpen?: boolean; card?: string }
  | { type: "backSeen" }
  | { type: "painted"; painted: LivePainted };

const isOver = ({ phase }: LiveView) =>
  phase === "closed" || phase === "halted";
/** 한 수업 안에서 얼마나 나아간 상태인가. 앞의 값부터 견준다. */
function progressOf(view: LiveView): number[] {
  const { phase, turn, pending } = view;
  if (isOver(view)) return [Number.POSITIVE_INFINITY];
  const round = pending?.round ?? 0;
  const { elapsedMs = 0 } = pending ?? {};
  return [
    turn,
    phase === "stalled" ? round * 2 : Math.max(0, round * 2 - 1),
    phase === "teacher" ? elapsedMs : 0,
  ];
}
/** 늦게 온 답인가. 다른 수업의 것은 어느 쪽이 나중인지 알 수 없어 쓰지 않고 다시 읽는다. */
export function isStale(now: LiveView, came: LiveView): boolean {
  if (now.lessonId !== came.lessonId) return true;
  const [a, b] = [progressOf(now), progressOf(came)];
  const at = a.findIndex((value, i) => value !== b[i]);
  return at >= 0 && (b[at] ?? 0) < (a[at] ?? 0);
}

/** 보낸 입력을 서버가 받았는가. 답을 못 받고 끊겼다가 다시 이어졌을 때에도 이것으로 안다. */
const isTaken = (view: LiveView, sent: Sent) =>
  view.turn >= sent.turn || view.pending?.turn === sent.turn;

/** 수업을 다시 읽은 뒤의 알림. 닿았으니 '닿지 않아요'는 지우고, 받지 않았다는 말은 다음 입력을 낼 때까지 둔다. */
function troubleAfter(
  { view: was, trouble, sent }: LessonState,
  view: LiveView,
  isUnsent: boolean,
): Trouble | null {
  const isSame = was?.lessonId === view.lessonId;
  if (!isSame && was?.lessonId && view.lessonId === null)
    return { kind: "gone" };
  if (!isSame && (trouble?.kind === "moved" || (trouble && sent)))
    return { kind: view.lessonId === null ? "gone" : "switched" };
  if (trouble?.kind !== "offline") return trouble;
  return isUnsent ? { kind: "unsent" } : null;
}

/** 응답을 받지 못한 말을 '그냥 이어서 하기'로 닫았으면 그 말. 고쳐서 다시 보낼 수 있게 칸에 돌려놓는다. */
function skippedTalk(was: LiveView | null, view: LiveView) {
  const last = view.trail.at(-1);
  const isSkipped =
    view.phase === "child" &&
    was?.pending?.turn === view.turn &&
    last?.turn === view.turn &&
    last.noReply !== null;
  return isSkipped && last.given.kind === "talk" ? last.given : null;
}

/** 다시 읽은 수업에 맞춰 남겨 둘 쓰던 것. */
function unsentAfter(
  state: LessonState,
  view: LiveView,
  taken: Given | null,
): Unsent {
  const { view: was, edit, talkText, isTalkOpen, talkCard } = state;
  if (!was) return restoredOf(view, state.kept);
  if (was.lessonId !== view.lessonId) return NO_UNSENT;
  const isGiven = taken?.kind === "answer" || taken?.kind === "write";
  // 눌러 본 낱말은 넘길 때 함께 갔다. 같은 종이에서 다시 넘길 때 또 보내지 않는다
  const now = isGiven
    ? accepted(edit)
    : taken?.kind === "seen"
      ? { ...edit, looked: [] }
      : edit;
  const edits = sortedEdits(view, [now, ...state.aside]);
  // 내어 준 말을 누른 것은 칸에 쓰던 글과 다른 말이라, 쓰던 글을 지우지 않는다
  const isTalkTaken = taken?.kind === "talk" && !taken.isOffer;
  const back = skippedTalk(was, view);
  if (back !== null && (isTalkTaken || !talkText.trim()))
    return {
      ...edits,
      talkText: back.text,
      isTalkOpen: true,
      talkCard: back.cardKo ?? null,
    };
  return isTalkTaken
    ? { ...edits, talkText: "", isTalkOpen: false, talkCard: null }
    : { ...edits, talkText, isTalkOpen, talkCard };
}

export function reduce(state: LessonState, action: Action): LessonState {
  switch (action.type) {
    case "view": {
      const { view, since, isReply } = action;
      const { view: was, sent } = state;
      const heard = state.heard + 1;
      const isSending = isReply ? false : state.isSending;
      if (was && since < state.heard && isStale(was, view))
        return { ...state, heard, isSending };
      const isSame = was?.lessonId === view.lessonId;
      const isMine = isSame && sent !== null && isTaken(view, sent);
      // 닿지 않던 서버를 다시 읽었는데 보낸 것이 없으면, 보내지 못한 것이다
      const isLost =
        !isMine && sent !== null && state.trouble?.kind === "offline";
      const isUnsent = isSame && (state.isUnsent || isLost);
      const isOngoing =
        view.pending !== null || (view.phase === "child" && view.turn > 0);
      return {
        ...state,
        ...unsentAfter(state, view, isMine ? sent.given : null),
        view,
        heard,
        kept: null,
        sent: isMine || !isSame || isLost ? null : sent,
        isUnsent,
        isSending,
        trouble: troubleAfter(state, view, isUnsent),
        isBack: was ? state.isBack && isSame : isOngoing,
        painted: isSame ? state.painted : {},
      };
    }
    case "sending":
      return {
        ...state,
        sent: action.sent,
        isUnsent: false,
        isSending: true,
        isRetrying: action.isRetry ?? false,
        trouble: null,
      };
    case "settled":
      return { ...state, heard: state.heard + 1, isSending: false };
    case "trouble":
      return {
        ...state,
        heard: state.heard + 1,
        // 서버가 받지 않은 입력은 잊는다. 닿지 않은 것은 받았는지 알 수 없어 남겨 둔다
        sent: action.trouble.kind === "offline" ? state.sent : null,
        isSending: false,
        trouble: action.trouble,
      };
    case "draft":
      return state.view
        ? {
            ...state,
            edit: drafted(state.edit, deskKeyOf(state.view), action.patch),
          }
        : state;
    case "looked":
      return state.view
        ? {
            ...state,
            edit: lookedAt(state.edit, deskKeyOf(state.view), action.word),
          }
        : state;
    case "talk": {
      const talkText = action.text ?? state.talkText;
      return {
        ...state,
        talkText,
        isTalkOpen: action.isOpen ?? state.isTalkOpen,
        talkCard: talkText.trim() ? (action.card ?? state.talkCard) : null,
      };
    }
    case "backSeen":
      return { ...state, isBack: false };
    case "painted":
      return {
        ...state,
        painted: {
          ...state.painted,
          [roundKey(action.painted)]: action.painted,
        },
      };
  }
}
