"use client";

// 회화 대화 기록 칸(회화 plan 묶음 10 · 정본 03 4절 '대화 기록' 행 · C119 · C164 · T2). 인사 · 대화 토막(더 이야기하기 포함)의 말풍선 칸이다.
// 지난 턴이 위로 쌓이고 지금 턴(틀이 children 으로 넘기는 선생님 말풍선 · 아이 차례)은 맨 아래에 있으며, 위로 넘겨 다시 본다. 줄은
// core/conversation/log 의 talkLogOf(이어 하기 — talk_turns) · liveTeacherEntryOf · childLogEntryOf(살아 있는 턴)가 고른다. 지난 선생님 말을
// 누르면 그 말만 다시 읽는다(onReplay — 틀의 읽기 줄이 선생님 목소리 · 단계 빠르기 · 문장 사이 쉼으로 읽는다, 7절 · C125. 소리 줄도 글로
// 남아 함께 읽는다 — 13절 C272). 짧은 준비 · 바닥선 듣기 활동 화면에는 이 칸이 없다. 자유 대화 (나)가 같은 조각을 다시 쓴다(C120).
import { type ReactNode, useEffect, useRef } from "react";
import { CHILD_SIZE } from "@/components/activities/common";
import { FOCUS_RING } from "@/components/board/board";
import { ChildBubble } from "@/components/conversation/child-turn";
import { BUBBLE_CLASS, BUBBLE_WIDTH } from "@/components/conversation/tori";
import { fillName } from "@/core/ai/mask";
import {
  koLogReplayOf,
  type TalkLogEntry,
  type TalkLogReplayItem,
  talkLogReplayOf,
} from "@/core/conversation/log";
import { TEACHER_TEXT } from "@/core/teacher/name";
import { cn } from "@/lib/utils";
import { KO_HELP_TEXT, KoTaughtLines } from "./ko-help-bubble";

/** 지난 선생님 말 한 줄(누르면 그 말만 다시 읽음). */
function PastTeacher({
  entry,
  englishName,
  teacherName,
  listening,
  onReplay,
}: {
  entry: Extract<TalkLogEntry, { who: "teacher" }>;
  englishName: string;
  teacherName?: string | undefined;
  listening: boolean;
  onReplay: (items: TalkLogReplayItem[]) => void;
}) {
  const ko = entry.lines.flatMap((l) => (l.ko ? [l.ko] : []));
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        data-talk-log-teacher=""
        aria-label={TEACHER_TEXT.replay(teacherName)}
        // 듣는 동안은 끈다(누르면 듣기가 안내 없이 끝남 — 7절 말하기 버튼 행)
        disabled={listening}
        onClick={() => onReplay(talkLogReplayOf(entry))}
        className={cn(
          FOCUS_RING,
          CHILD_SIZE.target,
          BUBBLE_CLASS,
          BUBBLE_WIDTH,
          "text-left",
        )}
      >
        <span
          lang="en"
          className={cn(
            CHILD_SIZE.english,
            "flex flex-col gap-1 font-en font-bold leading-snug",
          )}
        >
          {entry.lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 화면 글 차례가 곧 열쇠다
            <span key={i} className="block">
              {fillName(line.en, englishName)}
            </span>
          ))}
        </span>
      </button>
      {ko.length > 0 ? (
        <p data-talk-log-ko="" className={cn(CHILD_SIZE.guide, "px-2")}>
          {ko.map((line) => fillName(line, englishName)).join(" ")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * 지난 한국어 문답 한 줄(수업 안 한국어로 묻기 묶음 5-나 — 곁 말풍선과 같은 꼴: 아이의 한국어 질문 · '한국어 도움' 딱지의 선생님 답). 한국어 답은
 * 읽지 않는다. 가르친 표현 글과 그 한국어 뜻이 스피커 그림과 함께 남고 그 말풍선을 누르면 표현 하나만 다시 읽는다(정본 03 대화 기록 · rev-b5b I-1 (가) · C266 — 듣는
 * 동안은 끈다, 지난 선생님 말과 같다). 1~3단계의 옛 행(소리로만 준 때)은 그 글도 누를 것도 없다. 답이 빈 행은 물은 말만 그린다(I-1 (나)).
 */
function PastKoHelp({
  entry,
  englishName,
  listening,
  onReplay,
}: {
  entry: Extract<TalkLogEntry, { who: "ko" }>;
  englishName: string;
  listening: boolean;
  onReplay: (items: TalkLogReplayItem[]) => void;
}) {
  const replay = koLogReplayOf(entry);
  const say = entry.sayKo ? (
    <span lang="ko" data-ko-say="" className={cn(CHILD_SIZE.guide, "block")}>
      {fillName(entry.sayKo, englishName)}
    </span>
  ) : null;
  return (
    <div data-ko-log="" className="flex flex-col gap-3">
      <p
        lang="ko"
        data-ko-question=""
        className="self-end rounded-[18px_4px_18px_18px] border-[3px] border-ink bg-postit-reading px-5 py-3 font-heading text-2xl"
      >
        {fillName(entry.question, englishName)}
      </p>
      {say ? (
        <div className="relative self-start pt-4.5">
          <span
            data-ko-badge=""
            className="absolute top-0 left-4 rounded-full border-2 border-ink bg-tape-3 px-3 py-0.5 font-heading text-xl"
          >
            {KO_HELP_TEXT.badge}
          </span>
          {replay.length > 0 ? (
            <button
              type="button"
              data-ko-log-replay=""
              disabled={listening}
              onClick={() => onReplay(replay)}
              className={cn(
                FOCUS_RING,
                CHILD_SIZE.target,
                BUBBLE_CLASS,
                "pt-6 text-left",
              )}
            >
              {say}
              <KoTaughtLines
                shownEn={entry.shownEn}
                shownKo={entry.shownKo}
                englishName={englishName}
                replay
                past
              />
            </button>
          ) : (
            <div className={cn(BUBBLE_CLASS, "pt-6")}>{say}</div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** 맨 아래에 붙어 있다고 볼 남은 넘김 거리(px, 화면 꼴 값 — 소수 화소 반올림만큼). */
export const TALK_LOG_PIN_SLACK_PX = 2;

/** 기록 칸이 맨 아래에 붙어 있는가(순수): 남은 넘김 거리가 TALK_LOG_PIN_SLACK_PX 안. 넘치지 않는 칸은 늘 붙어 있다. */
export function talkLogPinnedOf({
  scrollTop,
  scrollHeight,
  clientHeight,
}: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}): boolean {
  return scrollHeight - scrollTop - clientHeight <= TALK_LOG_PIN_SLACK_PX;
}

/** 손가락이 touchstart 뒤 아래로 이만큼 넘게 가 있어야 위로 넘기려는 손짓이다(px, 화면 꼴 값 — 누르기만 한 손의 떨림은 세지 않는다). */
export const TALK_LOG_PULL_PX = 8;

/** 위로 넘기려는 입력(휠 · 키 · 키보드 초점 · 아래로 끄는 손의 움직임)에서 이 시간 안의 넘김 사건은 아이가 위로 넘긴 것으로 본다(ms, 화면 꼴 값 — 손을 뗀 뒤 미끄러지는 넘김 포함). */
export const TALK_LOG_UP_INTENT_MS = 300;

/**
 * 손가락이 touchstart 뒤 아래로 간 순거리(순수, S5 fix 6): 바뀐 값을 더하고 0 아래로는 내려가지 않는다. 멈추거나 조금 되돌아도 쌓인 거리를 잃지
 * 않아, 느리게 끌거나 떨며 끄는 손도 문턱(TALK_LOG_PULL_PX)을 넘는다(rev-s5-4 N-1 (나)).
 */
export function talkLogPullOf({
  pull,
  dy,
}: {
  pull: number;
  /** 손가락 세로 자리의 바뀐 값(px, 아래로 가면 양수). */
  dy: number;
}): number {
  return Math.max(0, pull + dy);
}

/**
 * 손가락 한 움직임 뒤의 손 상태(순수, S5 fix 7 · 코드 재검토 rev-s5-5 M-1): 순거리(talkLogPullOf), 넘기려는 때를 새로 적을지(손가락이 아래로 가고
 * 순거리가 TALK_LOG_PULL_PX 를 넘음 — 위로 엿본 손이 맨 아래 쪽으로 되돌아오는 동안에는 적지 않는다), 맨 아래 쪽으로 돌아오는 손인가(손가락이 위로
 * 가면 참 · 아래로 가면 거짓 · 멈추면 그대로).
 */
export function talkLogTouchStepOf({
  pull,
  back,
  dy,
}: {
  pull: number;
  /** 마지막 손 움직임이 맨 아래 쪽으로 돌아오는 것이었나. */
  back: boolean;
  /** 손가락 세로 자리의 바뀐 값(px, 아래로 가면 양수). */
  dy: number;
}): { pull: number; back: boolean; markUp: boolean } {
  const next = talkLogPullOf({ pull, dy });
  return {
    pull: next,
    back: dy < 0 ? true : dy > 0 ? false : back,
    markUp: dy > 0 && next > TALK_LOG_PULL_PX,
  };
}

/**
 * 넘김 사건이 넘기려는 때를 지울까(순수, S5 fix 7 · rev-s5-5 M-1): 맨 아래에 닿았고 마지막 손 움직임이 맨 아래 쪽으로 돌아오는 것이었으면 지운다 —
 * 엿본 뒤 같은 손으로 돌아온 아이는 다시 따라가기를 바란다. 휠 · 키처럼 손이 아닌 입력의 맨 아래 사건은 지우지 않는다(부드럽게 시작하는 넘김의 첫
 * 사건은 아직 맨 아래에 있다 · rev-s5-4 N-1 (가)).
 */
export function talkLogClearUpOf({
  atBottom,
  back,
}: {
  atBottom: boolean;
  back: boolean;
}): boolean {
  return atBottom && back;
}

/** 위로 가는 키인가(순수, S5 fix 5): ArrowUp · PageUp · Home · Shift 와 함께 누른 Space. */
export function talkLogUpKeyOf({
  key,
  shiftKey,
}: {
  key: string;
  shiftKey: boolean;
}): boolean {
  if (key === "ArrowUp" || key === "PageUp" || key === "Home") return true;
  return key === " " && shiftKey;
}

/**
 * 아이가 위로 넘기려는 중인가(순수, S5 fix 6): 위로 넘기려는 입력이 마지막으로 있던 때에서 TALK_LOG_UP_INTENT_MS 안이다(때로만 판단한다 —
 * 손가락이 아래로 충분히 가 있는 동안은 손이 움직일 때마다 그 때를 새로 적는다). 넘김 자리만으로는 아이가 넘긴 것과 브라우저가 자리를 줄인 것(지금
 * 턴이 줄었다가 다시 커짐)을 가를 수 없고, 칸 안을 누르기만 한 것도 넘김이 아니므로 위로 넘기려는 입력으로 가른다(rev-s5-3 I-1 · rev-s5-4 N-1).
 */
export function talkLogUpwardOf({
  now,
  upAt,
}: {
  /** 넘김 사건을 처리하는 때(ms). */
  now: number;
  /** 위로 넘기려는 입력이 마지막으로 있던 때(ms, 없었으면 -Infinity). */
  upAt: number;
}): boolean {
  return now - upAt <= TALK_LOG_UP_INTENT_MS;
}

/**
 * 넘김 사건 뒤 맨 아래에 붙어 있는가(순수, S5 fix 5): 맨 아래(talkLogPinnedOf)에 닿았으면 어떤 넘김이든 다시 붙고(rev-s5-3 M-2), 맨 아래가 아니고
 * 위로 넘기려는 중이면 풀린다. 그 밖(앱이 맞춤 · 브라우저가 자리를 줄임 · 누르기만 함)에는 바꾸지 않는다 — 남은 넘김 거리가 생겨 있어도
 * 따라가기를 잃지 않게. 맨 아래에 닿은 사건은 붙이기만 하고 넘기려는 입력을 지우지 않는다(S5 fix 6 · rev-s5-4 N-1 (가)).
 */
export function talkLogPinnedAfterScrollOf({
  pinned,
  atBottom,
  upward,
}: {
  /** 이 넘김 사건 앞의 붙어 있음. */
  pinned: boolean;
  /** 넘김 자리가 맨 아래(여유 안)인가. */
  atBottom: boolean;
  /** 위로 넘기려는 중인가(talkLogUpwardOf). */
  upward: boolean;
}): boolean {
  if (atBottom) return true;
  if (upward) return false;
  return pinned;
}

/**
 * 기록 칸을 맨 아래로 다시 맞출까(순수, 정본 03 4절 94줄 '지금 턴이 맨 아래' · '위로 넘겨 다시 본다', 화면 검토 C-1 · M-6 · C241 보완 3): 새 차례(줄
 * 수 · 지금 턴 열쇠가 바뀜)면 늘 맞춘다. 그 밖(크기 알림 — 지금 턴 · 지난 줄 영역 · 칸의 크기가 바뀜, 첫 알림 포함)에는 붙어 있을 때만 맞춘다. 아이가
 * 위로 넘겨 지난 말을 보는 중이면 끌어내리지 않는다.
 */
export function talkLogFollowOf({
  newTurn,
  pinned,
}: {
  newTurn: boolean;
  pinned: boolean;
}): boolean {
  return newTurn || pinned;
}

/**
 * 으뜸 단추 줄 아래에 남길 여유(px, 화면 꼴 값 — 실제 사파리의 도구 막대 · 홈 표시 줄이 보는 창 아래 끝을 가리는 몫을 감안, 화면 검토 I-2).
 * 보는 창 높이는 visualViewport(도구 막대를 뺀 보이는 높이)로 잰다. 세로에서 기록 칸을 남는 높이에 맞출 때도 같은 여유를 둔다(S5 fix 7).
 */
export const KEEP_IN_VIEW_MARGIN_PX = 16;

/**
 * 으뜸 단추 줄을 보는 창 안으로 옮길 넘김 거리(순수, 4절 7줄 '한 화면에 행동 하나, 큰 버튼' · 97줄 · 화면 검토 I-2): 줄의 아래 끝 + 여유가 보는 창
 * 아래를 넘으면 그만큼 아래로 넘긴다. 줄의 위 끝이 보는 창 위로 나가게는 넘기지 않고, 위로는 넘기지 않는다(이미 보이면 0).
 */
export function keepInViewScrollOf({
  top,
  bottom,
  viewportHeight,
  margin,
}: {
  top: number;
  bottom: number;
  viewportHeight: number;
  margin: number;
}): number {
  const over = bottom + margin - viewportHeight;
  if (over <= 0) return 0;
  return Math.max(0, Math.min(over, top));
}

/** 세로에서 남는 높이에 맞춘 기록 칸 높이의 상한(CSS 변수 — TalkLog 의 portrait 상한이 정한 비율과 이 값 가운데 작은 것을 쓴다, S5 fix 7). */
export const TALK_LOG_FIT_VAR = "--talk-log-fit";
/**
 * 가로에서 남는 높이에 맞춘 기록 칸 높이의 상한(CSS 변수 — TalkLog 의 landscape 상한, 마무리 제안 · 정리에서만 적음, S5 fix 8 · 13절 C241 보완 5).
 * 세로의 변수와 따로 두어, 맞추지 않는 차례에 기기를 돌려도 다른 방향에서 잰 값이 쓰이지 않는다.
 */
export const TALK_LOG_FIT_LANDSCAPE_VAR = "--talk-log-fit-landscape";
/** 쪽을 확대했다고 볼 보는 창 배율의 문턱(1 의 반올림 여유 — 화면 꼴 값, 코드 재검토 rev-s5-6 N-1). */
export const PAGE_ZOOM_SLACK = 0.01;

/** 쪽을 확대한 동안인가(순수, N-1): 보는 창의 배율이 1 보다 크면 보는 창 높이가 확대된 높이라 칸 높이를 그 값으로 맞추지 않는다. */
export function pageZoomedOf(scale: number): boolean {
  return scale > 1 + PAGE_ZOOM_SLACK;
}

/**
 * 가로에서도 기록 칸 높이를 맞추는 차례인가(순수, S5 fix 8 · 13절 C241 보완 5 · 화면 재검토 des-s5-2 D-7): 마무리 제안(고르기 차례)과 정리 화면이다.
 * 가로의 대화 장면(아이 차례 · 선생님 차례)은 정한 비율 그대로 둔다.
 */
export function lessonFitLandscapeOf({
  wrapShown,
  phase,
  koAsk = false,
}: {
  wrapShown: boolean;
  phase: string;
  /**
   * 한국어로 물어볼 수 있는 수업인가(talk.ko_ask_mode 가 켜진 수업 — 한국어 질문 화면 고침 b5-fix1, 13절 C226 (4)): '말하기' 아래 '한국어로 물어보기'가
   * 더해져 가로에서도 아래 조각이 크므로, 대화 장면(아이 차례 · 한국어 처리 중 · 선생님 차례)도 칸 높이를 남는 높이에 맞춘다(쪽을 넘기지 않아 위 띠가
   * 화면 안). 없으면 거짓 — 한국어로 묻지 않는 수업은 지금 그대로다(AC-N26).
   */
  koAsk?: boolean;
}): boolean {
  if (wrapShown || phase === "choice") return true;
  return (
    koAsk &&
    (phase === "child" ||
      phase === "ko_help" ||
      phase === "tori" ||
      phase === "moving")
  );
}

/**
 * 쪽은 넘기지 않고 기록 칸 높이만 다시 재는 차례인가(순수, S5 fix 8 · 화면 재검토 des-s5-2 D-6): 선생님 차례(말풍선 · 다음 말을 기다림)다. 아래 조각이
 * 큰 차례(마무리 제안 · 짧은 말 · 확인 칸) 뒤에 낮게 맞춘 칸이 그대로 남지 않게 한다. 짧은 준비 쪽지 · 쉼 · 닫힘 · 막힘은 지금 그대로 재지 않는다.
 */
export function lessonFitOnlyOf({
  inPrep,
  phase,
}: {
  inPrep: boolean;
  phase: string;
}): boolean {
  return !inPrep && (phase === "tori" || phase === "moving");
}

/**
 * 기기를 돌린 뒤 거둘 쪽 넘김(순수, S5 fix 8 · D-5 · 코드 재검토 rev-s5-6 N-2): 칸 높이를 맞춘 뒤 으뜸 단추 묶음의 아래 끝 + 여유와 보는 창 아래 끝
 * 사이에 남는 만큼(쪽 넘김보다 크지 않게) 위로 넘긴다. 돌리기 전 배치로 아이 차례 조각 · 브라우저가 내린 쪽을, 단추를 보는 창 밖으로 내보내지 않는
 * 데까지 되돌린다.
 */
export function turnedBackScrollOf({
  scrollY,
  keepBottom,
  viewportHeight,
  margin,
}: {
  scrollY: number;
  /** 으뜸 단추 묶음의 아래 끝(보는 창 위에서, px — keepBottomOf). */
  keepBottom: number;
  viewportHeight: number;
  margin: number;
}): number {
  const room = Math.floor(viewportHeight - margin - keepBottom);
  return Math.max(0, Math.min(Math.floor(scrollY), room));
}

/**
 * 세로에서 기록 칸 높이의 상한(순수, 13절 C241 보완 4 · 화면 재검토 des-s5 D-1): 쪽을 넘기지 않고 칸 아래의 조각(으뜸 단추 줄 · 빈 알림 줄 자리까지)이
 * 여유를 두고 보는 창 안에 들어오는 높이다. 보는 창이 낮아 그 높이가 지금 턴(가장 작은 높이)보다 작으면 가장 작은 높이를 지키고, 남는 몫은 으뜸
 * 단추를 들이는 쪽 넘김(keepInViewScrollOf)이 받친다. 칸의 위 끝은 쪽 위에서 잰 자리(쪽을 넘기지 않은 때의 자리)다.
 */
export function talkLogFitOf({
  viewportHeight,
  logTop,
  belowLog,
  margin,
  minHeight,
}: {
  viewportHeight: number;
  /** 기록 칸의 위 끝(쪽 위에서, px). */
  logTop: number;
  /** 기록 칸의 아래 끝에서 수업 판 마지막 조각의 아래 끝까지(px — 칸 높이와 무관). */
  belowLog: number;
  margin: number;
  /** 지금 턴(없으면 마지막 줄)이 온전히 보이는 칸 높이(px — 배치에서 잰 값). */
  minHeight: number;
}): number {
  return Math.max(
    Math.ceil(minHeight),
    Math.floor(viewportHeight - margin - logTop - belowLog),
  );
}

/** 쪽 넘김의 기준을 찾을 때 읽는 조각의 꼴(순수 함수가 DOM 없이 돌게 — 시험은 보통 객체를 넘긴다). */
export type KeepNodeAccess<T> = {
  top: (node: T) => number;
  bottom: (node: T) => number;
  /** 글이 없는 알림 줄(role status — 자리만 잡은 빈 줄)인가. */
  emptyStatus: (node: T) => boolean;
  children: (node: T) => readonly T[];
};

function endsInEmptyStatus<T>(node: T, at: KeepNodeAccess<T>): boolean {
  const last = at.children(node).at(-1);
  if (last === undefined) return false;
  return at.emptyStatus(last) || endsInEmptyStatus(last, at);
}

/**
 * 으뜸 단추를 보는 창 안으로 들이는 쪽 넘김의 기준(순수, 화면 재검토 des-s5 D-1 근거 2 · C241 보완 4): 수업 판 마지막 조각의 아래 끝이되, 그 끝이
 * 빈 알림 줄 자리면 그 자리를 뺀 내용(으뜸 단추 묶음)의 아래 끝이다. 알림 글이 뜨면 그 줄까지다. 빈 줄은 맨 끝 쪽(마지막 자식을 따라 내려간 길)에
 * 있는 것만 뺀다.
 */
export function keepBottomOf<T>(node: T, at: KeepNodeAccess<T>): number {
  if (!endsInEmptyStatus(node, at)) return at.bottom(node);
  const kids = at.children(node);
  for (let i = kids.length - 1; i >= 0; i--) {
    const kid = kids[i] as T;
    if (!at.emptyStatus(kid)) return keepBottomOf(kid, at);
  }
  return at.top(node);
}

const DOM_KEEP_ACCESS: KeepNodeAccess<Element> = {
  top: (el) => el.getBoundingClientRect().top,
  bottom: (el) => el.getBoundingClientRect().bottom,
  emptyStatus: (el) =>
    el.getAttribute("role") === "status" &&
    (el.textContent ?? "").trim() === "",
  children: (el) => Array.from(el.children),
};

/** 지금 턴 안의 곁 말풍선(한국어 문답 · 답을 기다리는 질문 — 수업 안 한국어로 묻기). 한국어로 묻지 않는 수업에는 없다. */
const TALK_LOG_SIDE_SELECTOR = "[data-ko-exchange], [data-ko-pending]";
/** 되묻는 차례 뒤 이어받은 도움(영어 글 · 뜻 · 듣기 단추 — C266). 문답 뒤에 그려지므로 문답이 있으면 문답부터 센다. */
const TALK_LOG_CARRY_SELECTOR = "[data-ko-carry]";

/** 칸이 온전히 보여야 할 곁 말풍선: 마지막 문답(기다리는 질문 포함), 없으면 이어받은 도움. 둘 다 없으면 undefined(지금 턴 전체). */
export function talkLogSideOf<T>(now: {
  querySelectorAll: (selector: string) => ArrayLike<T>;
}): T | undefined {
  const last = (selector: string) =>
    Array.from(now.querySelectorAll(selector)).at(-1);
  return last(TALK_LOG_SIDE_SELECTOR) ?? last(TALK_LOG_CARRY_SELECTOR);
}

/**
 * 칸이 온전히 보여야 할 조각의 높이(순수, 13절 C226 보완 2 (1)): 곁 말풍선이 없으면 지금 턴 전체, 있으면 마지막 곁 말풍선의 위 끝부터 지금 턴의 아래
 * 끝까지다 — 지금 질문과 앞 곁 말풍선은 칸 위로 넘어가 칸 안에서 넘겨 본다(C241 보완 5 가 받아들인 꼴). 그래서 한 차례에 두 번 묻거나 안내가 떠도
 * 칸이 더 줄어 쪽을 넘기지 않는다.
 */
export function talkLogKeepSpanOf({
  top,
  bottom,
  sideTop,
}: {
  /** 지금 턴(없으면 지난 줄의 마지막 줄)의 위 끝(px). */
  top: number;
  bottom: number;
  /** 마지막 곁 말풍선의 위 끝(px, 없으면 undefined). */
  sideTop?: number | undefined;
}): number {
  const from = sideTop === undefined ? top : Math.max(top, sideTop);
  return Math.max(0, bottom - from);
}

/** 지금 턴(없으면 지난 줄의 마지막 줄 · 곁 말풍선이 있으면 마지막 곁 말풍선부터)이 온전히 보이는 칸 높이(px): 그 높이 + 칸의 위아래 안쪽 여백. */
function talkLogMinHeightOf(log: HTMLElement): number {
  const now = log.querySelector(":scope > [data-talk-log-now]");
  const block =
    now ?? log.querySelector(':scope > [role="log"]')?.lastElementChild;
  const style = window.getComputedStyle(log);
  const pad =
    Number.parseFloat(style.paddingTop) +
    Number.parseFloat(style.paddingBottom);
  if (!block) return pad;
  const box = block.getBoundingClientRect();
  const side = now ? talkLogSideOf<Element>(now) : undefined;
  return (
    talkLogKeepSpanOf({
      top: box.top,
      bottom: box.bottom,
      sideTop: side?.getBoundingClientRect().top,
    }) + pad
  );
}

/** 붙은 질문의 자리(CSS 변수 — tori.tsx 의 붙은 띠가 top 으로 읽는다). */
export const TALK_LOG_PIN_TOP_VAR = "--talk-log-pin-top";

/**
 * 붙은 질문의 자리(순수, C266 고침 2): 붙은 질문과 가장 새 답이 칸에 함께 들면 칸 맨 위(0), 넘치면 넘친 만큼 위로 올린다 — 새 답은 가리지 않고, 질문은
 * 마지막 줄(물음)부터 남는다.
 */
export function talkLogPinTopOf({
  room,
  pin,
  newest,
}: {
  /** 칸의 보이는 높이에서 아래 안쪽 여백을 뺀 값(px). */
  room: number;
  /** 붙은 질문 띠의 높이(px). */
  pin: number;
  /** 가장 새 답의 위 끝에서 지금 턴의 아래 끝까지(px). */
  newest: number;
}): number {
  return Math.min(0, Math.floor(room - pin - newest));
}

/** 붙은 질문의 뜻 줄 자리(CSS 변수 — tori.tsx 의 뜻 줄 띠가 top 으로 읽는다). */
export const TALK_LOG_PIN_KO_TOP_VAR = "--talk-log-pin-ko-top";

/** 뜻 줄까지 붙여 둘 수 있는가(순수, C272 — 화면 재검토 N-1): 질문 · 뜻 · 가장 새 답이 칸에 함께 들 때만. 넘치면 뜻부터 뺀다. */
export function talkLogPinKoShownOf({
  room,
  pin,
  ko,
  newest,
}: Parameters<typeof talkLogPinTopOf>[0] & {
  /** 뜻 줄 띠의 높이(px). */
  ko: number;
}): boolean {
  return pin + ko + newest <= room;
}

/** 붙은 띠가 제자리에서 이만큼(px) 넘게 내려와 있으면 뒤로 글이 지나가는 것으로 본다(소수 화소 반올림만큼 — 화면 꼴 값). */
const TALK_LOG_PIN_MOVED_PX = 1;

/** 붙은 띠 뒤로 글이 지나가는 동안만 띠 아래 끝에 점선을 켠다(C272 — 화면 재검토 N-2). 값은 점선을 둘 띠다(뜻 줄이 보이면 ko, 아니면 en). */
function markTalkLogPinOver(now: HTMLElement): void {
  const pin = now.querySelector<HTMLElement>("[data-tori-pin]");
  const moved =
    pin !== null &&
    pin.getBoundingClientRect().top -
      now.getBoundingClientRect().top -
      Number.parseFloat(window.getComputedStyle(pin).marginTop) >
      TALK_LOG_PIN_MOVED_PX;
  if (!moved) {
    delete now.dataset.pinOver;
    return;
  }
  const ko = now.querySelector("[data-tori-pin-ko]");
  const over =
    ko !== null &&
    ko.getBoundingClientRect().bottom > pin.getBoundingClientRect().bottom + 1
      ? "ko"
      : "en";
  if (now.dataset.pinOver !== over) now.dataset.pinOver = over;
}

/** 가장 새 답: 마지막 선생님 답이나 기다리는 질문, 없으면(답이 빈 행 · 이어받은 도움) 곁 말풍선. */
const TALK_LOG_NEWEST_SELECTOR = "[data-ko-help], [data-ko-pending]";

/** 붙은 질문이 있으면 그 자리를 재서 지금 턴에 적는다(크기를 바꾸지 않아 크기 알림이 되풀이되지 않는다). */
function placeTalkLogPin(log: HTMLElement, now: HTMLElement): void {
  const pin = now.querySelector("[data-tori-pin]");
  const newest =
    Array.from(now.querySelectorAll(TALK_LOG_NEWEST_SELECTOR)).at(-1) ??
    talkLogSideOf<Element>(now);
  if (!pin || !newest) {
    now.style.removeProperty(TALK_LOG_PIN_TOP_VAR);
    now.style.removeProperty(TALK_LOG_PIN_KO_TOP_VAR);
    markTalkLogPinOver(now);
    return;
  }
  const size = {
    room:
      log.clientHeight -
      Number.parseFloat(window.getComputedStyle(log).paddingBottom),
    pin: pin.getBoundingClientRect().height,
    newest:
      now.getBoundingClientRect().bottom - newest.getBoundingClientRect().top,
  };
  const top = talkLogPinTopOf(size);
  now.style.setProperty(TALK_LOG_PIN_TOP_VAR, `${top}px`);
  const koBand = now.querySelector("[data-tori-pin-ko]");
  if (koBand) {
    const ko = koBand.getBoundingClientRect().height;
    // 함께 들면 말풍선 띠 바로 아래, 아니면 그 띠 뒤(아래 끝을 맞춤)
    const koTop =
      top + size.pin - (talkLogPinKoShownOf({ ...size, ko }) ? 0 : ko);
    now.style.setProperty(TALK_LOG_PIN_KO_TOP_VAR, `${koTop}px`);
  }
  markTalkLogPinOver(now);
}

/** keepLessonInView 의 갈래(S5 fix 8). 모두 없으면 fix 7 그대로(세로만 맞춤 · 아래로만 넘김). */
export type LessonKeepOptions = {
  /** 가로에서도 칸 높이를 맞춘다(마무리 제안 · 정리 — lessonFitLandscapeOf). */
  fitLandscape?: boolean;
  /** 칸 높이만 맞추고 쪽은 넘기지 않는다(선생님 차례 — lessonFitOnlyOf). */
  fitOnly?: boolean;
  /** 칸 아래 조각의 높이로 셈에 넣을 가장 작은 값(px — 선생님 차례에 앞 아이 차례의 보통 높이, 잠깐 생긴 조각을 뺀 값). */
  belowFloor?: number | undefined;
  /** 기기를 돌린 뒤다: 맞춘 뒤 남는 쪽 넘김을 거둔다(turnedBackScrollOf — 맞추는 방향에서만). */
  turned?: boolean;
  /**
   * 다시 맞출 때마다 남는 쪽 넘김을 거둔다(돌린 뒤와 같은 셈 — 맞추는 방향에서만). 한국어로 묻는 수업에서 아래 조각이 작아질 때(확인 칸이 닫힘 · 답이
   * 옴 · 안내 줄이 바뀜) 넘겨진 쪽이 남아 위 띠가 잘리지 않게(13절 C226 보완 2 (1)).
   */
  settle?: boolean;
};

/** keepLessonInView 의 결과: 넘긴 거리(위로 거두면 음수)와 이번에 잰 칸 아래 조각의 높이(칸을 맞춘 때만). */
export type LessonKeep = { by: number; below?: number };

/**
 * 수업 판을 보는 창 안에(S5 fix 7 · fix 8 · 13절 C241 보완 3 · 4 · 5): (1) 맞추는 방향(세로, 가로는 fitLandscape 일 때)이면 기록 칸 높이의 상한을
 * 남는 높이에 맞추고(talkLogFitOf — 맞추지 않는 방향의 변수는 지운다), (2) fitOnly 가 아니면 그래도 으뜸 단추 묶음이 보는 창 밖일 때(낮은 보는 창)
 * 그 아래 끝까지만 움직임 없이 넘기고(keepBottomOf · keepInViewScrollOf), 기기를 돌린 뒤면 남는 쪽 넘김을 거둔다(turnedBackScrollOf). 쪽을 확대한
 * 동안(pageZoomedOf)에는 아무것도 바꾸지 않는다(확대를 풀면 보는 창 높이 바뀜으로 다시 잼). panel 은 수업 판(대화 기록 칸 · 정리 기록 칸이 든 판)이다.
 */
export function keepLessonInView(
  panel: HTMLElement,
  options: LessonKeepOptions = {},
): LessonKeep {
  const target = panel.lastElementChild;
  if (!target) return { by: 0 };
  if (pageZoomedOf(window.visualViewport?.scale ?? 1)) return { by: 0 };
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
  const portrait = window.matchMedia("(orientation: portrait)").matches;
  const fits = portrait || options.fitLandscape === true;
  const log = panel.querySelector<HTMLElement>("[data-talk-log]");
  let below: number | undefined;
  if (log && !log.contains(target)) {
    const [fitVar, otherVar] = portrait
      ? [TALK_LOG_FIT_VAR, TALK_LOG_FIT_LANDSCAPE_VAR]
      : [TALK_LOG_FIT_LANDSCAPE_VAR, TALK_LOG_FIT_VAR];
    log.style.removeProperty(otherVar);
    if (fits) {
      const box = log.getBoundingClientRect();
      below = target.getBoundingClientRect().bottom - box.bottom;
      const fit = talkLogFitOf({
        viewportHeight,
        logTop: box.top + window.scrollY,
        belowLog: Math.max(below, options.belowFloor ?? 0),
        margin: KEEP_IN_VIEW_MARGIN_PX,
        minHeight: talkLogMinHeightOf(log),
      });
      const value = `${fit}px`;
      if (log.style.getPropertyValue(fitVar) !== value)
        log.style.setProperty(fitVar, value);
    } else log.style.removeProperty(fitVar);
  }
  const kept = below === undefined ? {} : { below };
  if (options.fitOnly) return { by: 0, ...kept };
  const rect = target.getBoundingClientRect();
  const keepBottom = keepBottomOf(target, DOM_KEEP_ACCESS);
  const by = keepInViewScrollOf({
    top: rect.top,
    bottom: keepBottom,
    viewportHeight,
    margin: KEEP_IN_VIEW_MARGIN_PX,
  });
  // 움직임 없이(저장소에 부드러운 넘김 CSS 가 없어 기본값이 곧바로) — behavior "instant" 열거값에 기대지 않는다(검토 rev-s5 M-3)
  if (by > 0) {
    window.scrollBy(0, by);
    return { by, ...kept };
  }
  if ((options.turned || options.settle) && fits) {
    const back = turnedBackScrollOf({
      scrollY: window.scrollY,
      keepBottom,
      viewportHeight,
      margin: KEEP_IN_VIEW_MARGIN_PX,
    });
    if (back > 0) {
      window.scrollBy(0, -back);
      return { by: -back, ...kept };
    }
  }
  return { by: 0, ...kept };
}

/**
 * 대화 기록 칸. entries 가 늘거나 지금 턴(children)이 바뀌면 맨 아래로 넘긴다(bottomKey). 그 밖에는 지금 턴 영역 · 지난 줄 영역 · 칸의 크기가 바뀔
 * 때마다(첫 알림 포함) 맨 아래에 붙어 있으면 다시 맨 아래로 맞춘다(talkLogFollowOf — 움직임 없이). 붙어 있음은 아이가 위로 넘기려는 입력이 있을 때만
 * 풀리고(talkLogUpwardOf), 어떤 넘김이든 맨 아래에 닿으면 다시 붙는다(talkLogPinnedAfterScrollOf · S5 fix 5 · S5 fix 6). 칸 높이는 부르는 쪽 배치가 정하고(className), 기본은 화면 높이의 상한(세로에서는 그 상한과 수업 판이 적은
 * 남는 높이 TALK_LOG_FIT_VAR 가운데 작은 것 — keepLessonInView · S5 fix 7) 안에서 넘겨 보는 칸이다.
 */
export function TalkLog({
  entries,
  englishName,
  teacherName,
  listening = false,
  onReplay,
  bottomKey,
  onPinnedChange,
  className,
  children,
}: {
  entries: readonly TalkLogEntry[];
  englishName: string;
  /** 세션 선생님 한글 이름(접근 이름 '[이름] 말 다시 듣기' — 없으면 '선생님'). */
  teacherName?: string | undefined;
  /** 아이 차례가 듣는 중인가. */
  listening?: boolean;
  /** 지난 선생님 말 누름 — 그 말을 문장마다 다시 읽는다(talkLogReplayOf — 읽기 줄 replay 에 그대로 넘긴다). */
  onReplay: (items: TalkLogReplayItem[]) => void;
  /** 지금 턴이 바뀐 열쇠(바뀌면 맨 아래로). */
  bottomKey?: string | number;
  /**
   * 맨 아래에 붙어 있음이 바뀔 때마다(넘김으로 풀림 · 다시 붙음) 알린다(이야기 방식 조용함 타이머의 넘김 입력, 13절 C243 보완 7 (7)). 넘김 · 맞춤
   * 동작은 바꾸지 않는다.
   */
  onPinnedChange?: ((pinned: boolean) => void) | undefined;
  className?: string;
  /** 지금 턴(선생님 말풍선 · 아이 차례). */
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const now = useRef<HTMLDivElement>(null);
  /** 지난 줄 영역(role log) — 글꼴이 늦게 바뀌거나 너비만 바뀌어 지난 줄이 자라도 지금 턴이 칸 아래로 밀리지 않게 함께 지켜본다(검토 rev-s5 M-2). */
  const past = useRef<HTMLDivElement>(null);
  /** 맨 아래에 붙어 있는가(위로 넘기려는 입력이 있는 넘김에서만 풀림 — 글이 자라거나 브라우저가 자리를 줄이는 것으로는 풀리지 않는다). */
  const pinned = useRef(true);
  /** 닿아 있는 손가락의 마지막 세로 자리(px, 닿아 있지 않으면 null). */
  const lastY = useRef<number | null>(null);
  /** 손가락이 touchstart 뒤 아래로 간 순거리(px, talkLogPullOf). */
  const pull = useRef(0);
  /** 위로 넘기려는 입력이 마지막으로 있던 때(ms). */
  const upAt = useRef(Number.NEGATIVE_INFINITY);
  /** 마지막 손 움직임이 맨 아래 쪽으로 돌아오는 것이었나(talkLogTouchStepOf · S5 fix 7). */
  const back = useRef(false);
  const hasNow = Boolean(children);
  const pinnedChange = useRef(onPinnedChange);
  pinnedChange.current = onPinnedChange;
  /** 붙어 있음을 바꾸고, 바뀌었으면 알린다. */
  const setPinned = useRef((next: boolean) => {
    if (pinned.current === next) return;
    pinned.current = next;
    pinnedChange.current?.(next);
  });
  /** 맞출 때면 맨 아래로(움직임 없이). */
  const follow = useRef((el: HTMLDivElement, newTurn: boolean) => {
    if (!talkLogFollowOf({ newTurn, pinned: pinned.current })) return;
    setPinned.current(true);
    if (newTurn) {
      upAt.current = Number.NEGATIVE_INFINITY;
      pull.current = 0;
    }
    el.scrollTop = el.scrollHeight;
  });
  // 칸이 새로 그려지면(짧은 준비 · 정리 뒤 다시 나옴) 붙어 있음에서 시작하므로 그것을 한 번 알린다 — 부르는 쪽이 앞 칸의 떠남을 들고 있지 않게
  useEffect(() => {
    pinnedChange.current?.(pinned.current);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 줄 수 · 지금 턴 열쇠가 바뀔 때만 맨 아래로(새 차례)
  useEffect(() => {
    const el = box.current;
    if (el) follow.current(el, true);
  }, [entries.length, bottomKey]);
  // 위로 넘기려는 입력(손가락을 아래로 끎 · 위로 가는 휠 · 위로 가는 키 · 키보드로 옮긴 초점)의 때를 적고, 넘김 사건에 맨 아래면 다시 붙이고 위로
  // 넘기려는 중이면 푼다. 지금 턴 영역 · 지난 줄 영역 · 칸의 크기가 바뀔 때마다(첫 알림 포함, 커졌든 줄었든) 붙어 있으면 다시 맨 아래로
  // (C-1 · M-6 · rev-s5 M-2 · S5 fix 5 · S5 fix 6)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 지금 턴 영역이 생기거나 없어지면(now.current 가 바뀜) 다시 지켜본다
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // 손이 아닌 입력(휠 · 키 · 초점)도 이 길로 적는다 — 돌아오던 손의 표시를 지워, 그 뒤 휠 · 키로 넘긴 첫 맨 아래 사건이 넘기려는 때를 지우지 않게
    const markUp = () => {
      upAt.current = performance.now();
      back.current = false;
    };
    // 합성 사건으로도 점검하므로 손가락 자리는 touches[0].clientY 로만 읽는다
    const onTouchStart = (event: Event) => {
      lastY.current = (event as TouchEvent).touches?.[0]?.clientY ?? null;
      pull.current = 0;
      back.current = false;
    };
    // 손가락이 아래로 가고 충분히 가 있는 동안은 움직일 때마다 넘기려는 때를 새로 적는다(손을 뗀 뒤 미끄러지는 넘김도 그 때에서 잰다 · S5 fix 6).
    // 맨 아래 쪽으로 되돌아오는 손은 적지 않는다(rev-s5-5 M-1)
    const onTouchMove = (event: Event) => {
      const y = (event as TouchEvent).touches?.[0]?.clientY;
      if (y === undefined) return;
      const step = talkLogTouchStepOf({
        pull: pull.current,
        back: back.current,
        dy: lastY.current === null ? 0 : y - lastY.current,
      });
      lastY.current = y;
      pull.current = step.pull;
      back.current = step.back;
      if (step.markUp) markUp();
    };
    // 칸에서만 받는다. 손이 닿은 요소가 사라져 오지 않아도 넘기려는 때가 지나면 넘기려는 중이 아니게 되고, 다음 touchstart 에서 0 이 된다(rev-s5-4 N-2)
    const onTouchEnd = () => {
      lastY.current = null;
      pull.current = 0;
    };
    const onWheel = (event: Event) => {
      if ((event as WheelEvent).deltaY < 0) markUp();
    };
    const onKeyDown = (event: Event) => {
      const { key, shiftKey } = event as KeyboardEvent;
      if (talkLogUpKeyOf({ key, shiftKey })) markUp();
    };
    // 키보드로 옮긴 초점만 센다(눌러서 생긴 초점은 넘기려는 입력이 아니다)
    const onFocusIn = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      let keyboard = false;
      try {
        keyboard = target.matches(":focus-visible");
      } catch {
        keyboard = false;
      }
      if (keyboard) markUp();
    };
    // 맨 아래면 붙인다. 넘기려는 입력은 지우지 않고(부드럽게 시작하는 넘김의 첫 사건은 아직 맨 아래에 있다 · rev-s5-4 N-1 (가)), 엿본 뒤 같은
    // 손으로 맨 아래까지 돌아온 때만 지운다(rev-s5-5 M-1)
    const onScroll = () => {
      if (now.current) markTalkLogPinOver(now.current);
      const atBottom = talkLogPinnedOf({
        scrollTop: el.scrollTop,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
      });
      if (talkLogClearUpOf({ atBottom, back: back.current }))
        upAt.current = Number.NEGATIVE_INFINITY;
      setPinned.current(
        talkLogPinnedAfterScrollOf({
          pinned: pinned.current,
          atBottom,
          upward: talkLogUpwardOf({
            now: performance.now(),
            upAt: upAt.current,
          }),
        }),
      );
    };
    const listeners: [string, (event: Event) => void][] = [
      ["touchstart", onTouchStart],
      ["touchmove", onTouchMove],
      ["touchend", onTouchEnd],
      ["touchcancel", onTouchEnd],
      ["wheel", onWheel],
      ["keydown", onKeyDown],
      ["focusin", onFocusIn],
      ["scroll", onScroll],
    ];
    for (const [type, fn] of listeners)
      el.addEventListener(type, fn, { passive: true });
    const unlisten = () => {
      for (const [type, fn] of listeners) el.removeEventListener(type, fn);
    };
    if (typeof ResizeObserver === "undefined") return unlisten;
    const observer = new ResizeObserver(() => {
      if (now.current) placeTalkLogPin(el, now.current);
      follow.current(el, false);
    });
    observer.observe(el);
    if (past.current) observer.observe(past.current);
    if (now.current) observer.observe(now.current);
    return () => {
      observer.disconnect();
      unlisten();
    };
  }, [hasNow]);
  return (
    <div
      ref={box}
      data-talk-log=""
      className={cn(
        // 정한 비율과 남는 높이(세로 TALK_LOG_FIT_VAR · 가로 TALK_LOG_FIT_LANDSCAPE_VAR — 수업 판이 keepLessonInView 로 적음, 없으면 정한 비율) 가운데
        // 작은 것(C241 보완 4 · 5)
        "flex max-h-[60dvh] min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-1 py-2 portrait:max-h-[min(60dvh,var(--talk-log-fit,60dvh))] landscape:max-h-[min(60dvh,var(--talk-log-fit-landscape,60dvh))]",
        className,
      )}
    >
      {/* 알림 칸(role log = aria-live polite)은 지난 줄만 — 흘러나오는 지금 턴은 넣지 않는다(검토 M-4) */}
      <div ref={past} role="log" className="flex flex-col gap-4">
        {entries.map((entry) =>
          entry.who === "teacher" ? (
            <PastTeacher
              key={entry.key}
              entry={entry}
              englishName={englishName}
              teacherName={teacherName}
              listening={listening}
              onReplay={onReplay}
            />
          ) : entry.who === "ko" ? (
            <PastKoHelp
              key={entry.key}
              entry={entry}
              englishName={englishName}
              listening={listening}
              onReplay={onReplay}
            />
          ) : (
            <ChildBubble key={entry.key} said={entry.said} />
          ),
        )}
      </div>
      {hasNow ? (
        <div
          ref={now}
          data-talk-log-now=""
          aria-live="off"
          className="group/now"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
