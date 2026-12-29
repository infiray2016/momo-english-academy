"use client";

// 아이 차례(plan-p13b 파일별 값 9, 4절 회화 세션 '아이 차례' · '힌트' · '인식 확인' 행 · 3.3 · 7절 · C10 · C22 · C23 · C44 · C53 (2)).
// 말하기 단추 하나를 크게(P11a SpeakButton — 고리 틈 연두), 옆에 작은 '힌트' · '잘 모르겠어요'. 듣기는 a talkEndRuleFor(대화). 읽어 주는
// 중에 누르면 읽기를 멈추고 듣는다. '힌트'는 누를 때마다 한 단 — 1~3단계 영어 단은 서버가 미리 내려 주지 않아 연 단만 revealTalkHint 로
// 받는다(영어 문장 단에 작은 듣기 단추 · 단계 구간 빠르기). 같은 질문 둘째 '모름'부터 마지막 단까지 열린 채. 첫 회화 수업에서 '막히면 눌러요' 한 번.
// 인식 확인은 a confirmPlanOf — 바로 보냄 · talk.confirm_seconds 동안 아이 말풍선 + '다시 말하기' · '보내기'(아무것도 안 누르면 보냄).
// '모름'은 단추 · 같은 질문에서 no-speech 로 끝난 듣기 talk.nospeech_dontknow_count 번(7절 말하기 버튼 행(분석 A2 · N3)). 듣는 동안 힌트 문장 듣기는 끈다. 녹음하지
// 않는다(브라우저 인식만).
// 13절 C166(UX 검토 U4-2 · U5-1 · U5-3 · U5-4 · U5-9 · R1): 틀은 선생님이 읽는 중에도 이 차례를 연다(누르면 읽기를 멈추고 듣는다, 7절 C53
// (2)). 듣는 동안 '듣고 있어요' · 소리 들어옴 표시. 말소리 없음이 이어져 '모름'으로 넘어갈 때 '잘 안 들려서 다음으로 가요'를
// speech.skip_notice_seconds 보인 뒤 보낸다.
// 회화 plan 묶음 10(정본 03 4절 '인식 확인 · 아이 말풍선' · '힌트' 행 · 3.3 기기 쪽 · 정한 것 10): 보낸 말은 대화 기록 칸에
// 남고(core/conversation/log childLogEntryOf), ChildBubble 은 인식 글 · '잘 모르겠어요' · 회색 '못 들었어요' 셋을 그린다. 인식이 실패한
// 시도는 그 자리에 회색 '못 들었어요'를 보이고 다음 시도가 덮는다(attemptSaidStep). 들리지 않음 뒤 다음 차례에는 '잘 모르겠어요' 단추를 문구
// 없이 한 번 반짝인다(flashDontKnow). '힌트' 단추는 아이 차례 안에 있고 아이 차례는 끝 줄 뒤에 열리므로, 응답이 끝날 때까지 흐린 단추를
// 따로 두지 않는다(정본 03 4절 '힌트' 행을 끝 줄 전에 단추가 없는 것으로 지킴 — fix 1 M-2 · plan 보정 11-05 (11)). 선생님 쪽 발화 가운데 감시가 끝낸 것은 sp 로 모아 듣기 사건 기록(C149 client_listen)에 싣는다(createSpeakHitchLog · withSpeakHitches).
// iPad 버리는 듣기(13절 C213 · C214 · C215, spec 설계 3 · FR-2 · FR-3, 정본 03 97줄 · 07 26 · 29 · 31줄): 틀이 discard 를 넘긴 때만(버리는 듣기를 켠
// 기기) 누름은 손잡이를 바로 받고, 진짜가 실제로 열린 때(on.started) '듣는 중'을 켠다. 그 전에는 단추 글 '준비 중이에요'와 점 셋이고, 기다린
// 누름 · 회복으로 열린 진짜면 '말해 보세요'를 보였다가 소리가 들어오면 지운다. 마이크 안 잡힘은 '잠깐만요, 마이크를 다시 켤게요'와 누름 없는
// 듣기(listenAuto)로 잇고, 누름 없이 다시 말할 차례만 보이는 때(못 들었어요 안내)는 again 을 알린다. 넘김 · 건너뜀에는 알리지 않는다.
// discard 가 없으면(끔 · 켜지 않은 기기) 지금 그대로다.
// 화면 · 문구 판정(2026-11-07): 켠 기기의 말하기 단추는 세 상태 글을 겹쳐 너비가 그대로(I-1, SpeakButton steady)이고, 안내 줄은 단추 묶음 바로
// 아래(단추 쪽 정렬, M-3)이며, 짧은 말 말풍선이나 안내 줄이 나타나면 아이 차례를 움직임 없이 화면 안으로 옮긴다(I-2 — 방향이 바뀌어도).
// AI 음성(읽어 주기 AI 음성 spec 설계 1 '누른 때 받는 줄', 묶음 마): 틀이 tts 를 넘긴 때만(켠 기기) 힌트 글이 보일 때 그 소리를 미리 받고, 힌트
// 듣기는 그때 만든 글 표지(이름 자리가 있으면 '호칭 든 글')를 싣고 누른 단추가 소리 시작까지 눌린 표시를 보인다(새 문구 없음). 없으면 지금 그대로다.
// iPad Google 음성(iPad AI 음성 켜기 plan '회화 틀 이음' 6 · spec 설계 3 · C259 (3)): 틀이 voiceSwitched 를 넘긴 바뀐 수업(p device)에서만
// speech.deaf_skip_after 이어짐 안내 아래에 지금 있는 무음 모드 한 줄(SilentModeNote, C111 문구 그대로)을 둔다. 새 문구는 없다.
import { Volume2 } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { CHILD_SIZE } from "@/components/activities/common";
import { SpeakButton } from "@/components/answer/speak-button";
import {
  BigButton,
  FOCUS_RING,
  SmallButton,
  StatusLine,
} from "@/components/board/board";
import { fillName } from "@/core/ai/mask";
import type {
  ChatHintReply,
  ChatHintTierView,
} from "@/core/conversation/chat-hints";
import type { ChatQuietInput } from "@/core/conversation/chat-quiet";
import {
  CLIENT_LISTENS_MAX,
  type ClientListen,
  type ClientSpeakEntry,
} from "@/core/conversation/client-listen";
import { OPEN_ALL_HINTS_FROM_DONT_KNOW } from "@/core/conversation/hints";
import {
  KO_ASK_TIP,
  type KoAskNotice,
  koAskNoticeTextOf,
  koFailStepOf,
  koListenEndOf,
  koSentencesOf,
  koTipShownOf,
} from "@/core/conversation/ko-ask";
import {
  confirmPlanOf,
  type TalkSpeechSettings,
  talkEndRuleFor,
} from "@/core/conversation/listen";
import type { ChildSaid } from "@/core/conversation/log";
import { ttsMarkOf } from "@/core/conversation/tts-turn";
import type { SpeechEvent, SpeechVerdict } from "@/core/speaking/judge";
import { speechEventOf } from "@/core/speaking/judge";
import type { DiscardView } from "@/core/speech/discard";
import {
  type EndRule,
  type ListenOutcome,
  NO_SPEECH_CODE,
  type SpeechSettings,
} from "@/core/speech/listen";
import { josa, TEACHER_TEXT, teacherNameOf } from "@/core/teacher/name";
import { iosUnheardOf } from "@/core/tts/ios-voice";
import type { DiscardLayer } from "@/lib/speech/discard-layer";
import type {
  ListenCallbacks,
  ListenHandle,
  RecognizerInfo,
  SpeakOptions,
  SpeakOutcome,
  SpeechPort,
} from "@/lib/speech/types";
import {
  chatRecognizerBodyOf,
  type TalkRecognizerBody,
} from "@/lib/talk-stream";
import { cn } from "@/lib/utils";
import type { HintView } from "@/server/conversation";
import { chatHintLoadingMinHOf, HintLoadingDots } from "./hint-loading-dots";
import { SilentModeNote } from "./silent-mode-note";
import { TTS_PRESSED_CLASS } from "./tori";

export const CHILD_TURN_TEXT = {
  speak: "말하기",
  /** 8단계부터 듣는 동안(C37 — c 가 켬). */
  doneSpeaking: "다 말했어요",
  hint: "힌트",
  nudge: "막히면 눌러요",
  dontKnow: "잘 모르겠어요",
  /** 인식 실패 시도 · 들리지 않음 차례의 회색 아이 말풍선(plan 문구 표 — 정본 밖 문구). */
  notHeard: "못 들었어요",
  /**
   * 마이크 안 잡힘(듣기 deaf — iPad WebKit 326069 · 321436 꼴, 잠정 11-06 · 정본 밖 문구): 아이의 말소리 없음이 아니므로 '못 들었어요' ·
   * 셈 없이 이 한 줄과 말하기 단추 그대로. 대화 차례 · 짧은 준비 쪽지 · 정리가 같이 쓴다.
   */
  micDeaf: "마이크가 안 잡혔어요. 한 번 더 눌러 주세요",
  /**
   * 같은 자리에서 마이크 안 잡힘이 speech.deaf_skip_after 번 이어짐(잠정 11-06 fix 2, 13절 C210 보완 · 정본 밖 문구). 쪽지 · 정리는 이 줄 뒤 기술
   * 사유로 다음 항목, 대화 차례는 '잘 모르겠어요'가 길이라 이 줄만 보인다.
   */
  micDeafSkip: "마이크가 계속 안 잡혀서 다음으로 넘어가요",
  /** 수업 안 한국어로 묻기(plan '옮겨 적는 문구' · 정본 03 4절 '한국어로 물어보기' 행 — A2 '말하기' 아래 한 줄, C226). */
  koAsk: "한국어로 물어보기",
  /** 한국어 듣는 동안의 안내 줄(spec 설계 2 '누른 뒤'). */
  koListening: "한국어로 물어보세요",
  /** 단추의 언어 표지(동그라미 안 한 글자 — 표본 A2 · B1 의 잠정 꼴, 화면 검토에서 굳힘). 글자가 아니라 표지라 읽지 않는다. */
  koMark: "가",
  /** 대화 차례에서 마이크 안 잡힘이 speech.deaf_skip_after 번 이어짐 — 넘어가지 않으므로 '잘 모르겠어요'로 안내한다(fix 3 · 정본 밖 문구). */
  micDeafStuck: "마이크가 계속 안 잡혀요. '잘 모르겠어요'를 눌러 넘어가 주세요",
  /** 버리는 듣기: 기다린 누름 · 회복으로 진짜가 열림 — 소리가 들어오면 지운다(iPad 버리는 듣기 spec 설계 3 · 정본 밖 문구). */
  sayNow: "말해 보세요",
  /** 버리는 듣기: 마이크 안 잡힘 뒤 누름 없이 다시 듣는 동안(F10 · spec 설계 3 · 정본 밖 문구). */
  micRecover: "잠깐만요, 마이크를 다시 켤게요",
  again: "다시 말하기",
  send: "보내기",
  offline: "인터넷이 끊겼어요. 연결되면 다시 해요",
  listenHint: "힌트 문장 듣기",
  /** 이야기 방식: 힌트를 받지 못한 단의 한 줄(회화 대화 구조 R plan 문구 표 — 그 단 자리에, 읽지 않음). */
  hintFailed: "힌트를 못 가져왔어요",
  /** 이야기 방식: 그 단 안의 다시 받기 단추(plan 문구 표 — 누르는 곳 56 × 56px 이상, 03:7). 상한 · 'AI 쉬는 중'이면 단추 없이 위 한 줄만. */
  hintRetry: "다시 받기",
  /**
   * 말소리 없음이 이어져 '모름'으로 넘어감(U5-4). '모름' 뒤 선생님이 답 예시를 들려주고 같은 질문을 다시 묻는다(3.3 막힘 문단) — 그 일과
   * 맞게 '도와줄게요'(검토 A I-2 · 컨트롤러 결정, UX 검토 꼴). 이름 · 조사는 문구 표의 이름 채움(선생님 이름 — 없으면 '선생님').
   */
  nospeechMove: (teacherName: string | null | undefined) => {
    const name = teacherNameOf(teacherName);
    return `말소리가 안 들려서 ${name}${josa(name, "이/가")} 도와줄게요`;
  },
} as const;

/** 아이 말풍선 꼴(인식 확인 · 보낸 뒤 남긴 말풍선이 같이 씀). */
const CHILD_BUBBLE_CLASS =
  "rounded-[18px_4px_18px_18px] border-[3px] border-ink bg-postit-reading px-5 py-3 font-en text-2xl font-bold";
/** '잘 모르겠어요' 말풍선(한국어 — 영어 글꼴이 아님). */
const CHILD_BUBBLE_KO_CLASS =
  "rounded-[18px_4px_18px_18px] border-[3px] border-ink bg-postit-reading px-5 py-3 font-heading text-2xl";
/** 회색 '못 들었어요' 말풍선(흐린 단추와 같은 종이 · 테 — 5.2, 글은 읽히게 ink-soft). */
const CHILD_BUBBLE_GRAY_CLASS =
  "rounded-[18px_4px_18px_18px] border-[3px] border-ink-off-edge bg-paper px-5 py-3 font-heading text-2xl text-ink-soft";
/** '잘 모르겠어요' 한 번 반짝임 길이(ms, 화면 꼴 값 — animate-pulse 한 바퀴). */
const FLASH_MS = 2000;

/** 초 → ms(단위 바꿈 상수). */
const MS_PER_SECOND = 1000;

/**
 * 마이크 안 잡힘으로 끝난 듣기인가(순수, speech.deaf_* — 잠정 11-06). 이런 듣기는 셈의 일이 없고(speechEventOf → 없음) 같은 질문 말소리 없음
 * 셈(talk.nospeech_dontknow_count)에도 들지 않으며 턴을 보내지 않는다.
 */
export function deafListenOf(outcome: ListenOutcome): boolean {
  return outcome.kind === "deaf";
}

/**
 * 같은 자리 '마이크 안 잡힘' 이어짐(순수, speech.deaf_skip_after — 잠정 11-06 fix 2): 마이크 안 잡힘이면 하나 늘리고 다른 결과면 0 으로 되돌린다.
 * 늘린 수가 문턱에 닿으면 over — 쪽지 · 정리는 기술 사유로 건너뛰고 대화 차례는 안내 한 줄만. 셈(실패 · 말소리 없음 · 건너뜀)에는 넣지 않는다.
 */
export function deafStreakOf(
  streak: number,
  deaf: boolean,
  skipAfter: number,
): { streak: number; over: boolean } {
  const next = deaf ? streak + 1 : 0;
  return { streak: next, over: deaf && next >= skipAfter };
}

/** 버리는 듣기 층에서 아이 차례 · 따라 말하기가 쓰는 몫(틀이 층이 있을 때만 넘긴다 — 없으면 지금 그대로). */
export type TurnDiscard = Pick<
  DiscardLayer,
  "again" | "dontKnow" | "listenAuto" | "soundEnd"
> & {
  /** 층 view(틀이 subscribe 로 받은 지금 값). */
  view: DiscardView;
};

/**
 * 버리는 듣기의 안내 한 줄(순수, spec 설계 3): 회복 중이면 '잠깐만요, 마이크를 다시 켤게요', 기다린 누름 · 회복으로 열린 진짜를 듣는 중이고 소리가
 * 아직 없으면 '말해 보세요', 그 밖은 없음(부르는 쪽의 지금 안내). 층이 없으면 늘 없음.
 */
export function discardLineOf(
  view: DiscardView | undefined,
  { listening, soundIn }: { listening: boolean; soundIn: boolean },
): string | undefined {
  if (view === undefined) return undefined;
  if (view.recovering) return CHILD_TURN_TEXT.micRecover;
  if (view.sayNow && listening && !soundIn) return CHILD_TURN_TEXT.sayNow;
  return undefined;
}

/**
 * 이어짐 안내 아래에 무음 모드 한 줄을 둘까(순수, iPad AI 음성 켜기 plan '회화 틀 이음' 6 · C259 (3)): 바뀐 수업(틀이 넘긴 voiceSwitched — 새로
 * 불러와 지금 iPad 동작으로 잇는 수업)에서 speech.deaf_skip_after 이어짐 안내(대화 차례 micDeafStuck · 쪽지 · 정리 micDeafSkip)가 보일 때만
 * 참이다. 범위 안 · 범위 밖 수업과 다른 안내는 지금 그대로다.
 */
export function voiceSwitchNoteOf(
  message: string | undefined,
  voiceSwitched: boolean,
): boolean {
  return (
    voiceSwitched &&
    (message === CHILD_TURN_TEXT.micDeafStuck ||
      message === CHILD_TURN_TEXT.micDeafSkip)
  );
}

/**
 * 아이 차례를 화면 안으로 옮길까(순수, 화면 판정 I-2): 버리는 듣기를 켠 기기에서 짧은 말 말풍선이나 안내 줄이 보일 때다(말풍선이 아이 차례 칸을
 * 밀어 단추가 첫 화면 아래로 내려가지 않게). 끈 기기는 지금 그대로 옮기지 않는다.
 */
export function keepTurnInViewOf({
  on,
  discardLine,
  shortLine,
  koLine,
}: {
  on: boolean;
  discardLine: string | undefined;
  shortLine: object | undefined;
  /**
   * 한국어 안내 줄('한국어로 물어보세요' · 합친 안내 — 수업 안 한국어로 묻기 표본 보고 5절 2 · C226 (4)). 어느 기기든 그 줄이 보이면 옮긴다
   * (가로 820 높이에서 누른 뒤 안내 줄이 화면 아래에 걸린다). 칸이 없으면 지금 그대로다.
   */
  koLine?: string | undefined;
}): boolean {
  return (
    (on && (discardLine !== undefined || shortLine !== undefined)) ||
    koLine !== undefined
  );
}

/** 아이 차례 듣기 하나의 끝(버리는 듣기가 다음에 할 일을 가르는 몫). */
export type TurnListenEnd =
  | "heard"
  | "not-heard"
  | "nospeech-move"
  | "offline"
  | "blocked"
  | "deaf"
  | "deaf-over"
  /** 소리 출력이 깨지 않아 열지 못한 듣기(13절 C363): 다음 누름이 깨우므로 누름 없이 다시 듣지 않는다. */
  | "press"
  | "none";

/**
 * 듣기가 끝난 뒤 층에 알릴 것(순수, plan 정한 것 5 · 기계 검토 6절 9 · 층 검토 5절 1): 마이크 안 잡힘이고 이어진 수가 speech.deaf_skip_after 전이면
 * 누름 없는 듣기(recover), 누름 없이 다시 말할 차례 안내만 보이는 때(말소리 없음 · 결과 없음 · 다시 듣는 오류 — 회색 '못 들었어요')는 again, 그 밖
 * (들음 · 넘김 · 건너뜀 · 막힘 · 끊김 · 끊긴 연결)은 없음. '다시 말하기' 누름은 누름만으로 짧은 말이 나오므로 again 을 보내지 않는다.
 */
export function turnDiscardAfterOf(
  end: TurnListenEnd,
): "recover" | "again" | "none" {
  if (end === "deaf") return "recover";
  if (end === "not-heard") return "again";
  return "none";
}

/**
 * 같은 질문 말소리 없음 셈에 드는 듣기인가(순수): no-speech 로 끝난 듣기만(3.3 막힘 문단 · 7절 오류 행). iPad WebKit 의 'aborted · No speech
 * detected' 는 듣기 층이 no-speech 로 읽으므로 여기 든다(C148). 결과 없음은 들지 않는다.
 */
export function silentListenOf(event: SpeechEvent): boolean {
  return event.type === "error" && event.code === NO_SPEECH_CODE;
}

/**
 * 같은 질문 말소리 없음 셈의 한 걸음(순수, C44 · 13절 C292 (2)): no-speech 로 끝난 듣기면 하나 늘리고 문턱(talk.nospeech_dontknow_count)에 닿으면
 * move('모름'으로 넘어감)다. 못 들은 듣기 표지가 있으면(unheard — 기기 쪽) 세지 않는다.
 */
export function nospeechStepOf(
  count: number,
  event: SpeechEvent,
  unheard: boolean,
  limit: number,
): { count: number; move: boolean } {
  if (unheard || !silentListenOf(event)) return { count, move: false };
  const next = count + 1;
  return { count: next, move: next >= limit };
}

/**
 * 듣기 끝 하나의 판정(13절 C292 (2)): 못 들은 듣기 표지가 있으면(기기 쪽) 틀의 실패 셈(onSpeech)을 부르지 않고 다시 말할 차례(retry)만 보인다.
 * 표지가 없으면 틀의 판정 그대로다.
 */
export function turnVerdictOf(
  outcome: ListenOutcome,
  event: SpeechEvent,
  onSpeech: (event: SpeechEvent) => SpeechVerdict,
): SpeechVerdict {
  return iosUnheardOf(outcome) === undefined ? onSpeech(event) : "retry";
}

/**
 * 한국어 듣기 실패 셈의 한 걸음(순수, 13절 C292 (2)): 못 들은 듣기 표지가 있으면(기기 쪽) 셈도 숨김도 그대로다 — 단추를 숨기지 않고 되살림
 * 차례를 잇는다. 표지가 없으면 지금 규칙(koFailStepOf)이다.
 */
export function koFailAfter(
  fails: number,
  outcome: ListenOutcome,
  hideAfter: number,
): { fails: number; hide: boolean } {
  return iosUnheardOf(outcome) === undefined
    ? koFailStepOf(fails, koListenEndOf(outcome).kind, hideAfter)
    : { fails, hide: false };
}

/**
 * 아이가 말을 멈춘 때(순수, 체감 대기의 시작 — C23 · NFR-8): 들은 결과면 듣기 끝 − 끝 조용함(그 대기는 체감 대기에 든다), 결과 없음 · 오류 ·
 * 멈춤이면 듣기 끝 그대로(말이 없었으므로 끝 조용함을 빼지 않는다).
 */
export function speechStoppedAt(
  outcome: ListenOutcome,
  doneAt: number,
  endSilenceMs: number | undefined,
): number {
  return outcome.kind === "result" ? doneAt - (endSilenceMs ?? 0) : doneAt;
}

export type ChildSend = {
  input: { mode: "speech" | "dont_know"; text?: string; nospeech?: boolean };
  hint: { opened: number; heard: ("two_answers" | "answer_example")[] };
  listenEndSeconds?: number;
  confirmSkipped?: boolean;
  /** 아이가 말을 멈춘 때(performance.now() — 인식 결과가 온 때 − 끝 조용함, '모름' 단추는 누른 때). 체감 대기의 시작(C23). */
  listenEndedAt: number;
  /** 인식 확인의 시각과 끝난 방식(performance.now — 듣기 기록의 시간 묶음 tm 에만 쓴다). from 은 확인이 뜬 때이고 바로 보냈으면 없다. */
  confirmTime?: { from?: number; to: number; end: "timer" | "send" | "skip" };
  /** 이야기 방식: 후보 수를 넘긴 듣기의 인식기 칸(말 입력만 — spec 설계 11). 없으면 칸 없음. */
  recognizer?: TalkRecognizerBody;
};

/**
 * 수업 안 한국어로 묻기의 아이 차례 몫(틀이 그 차례에 한국어 질문을 받을 때만 넘긴다 — 없으면 지금 그대로, AC-N26). 숨김 · 실패 셈 · 안내 줄은
 * 수업 동안 이어지므로 틀이 가진다(아이 차례는 턴마다 새로 그려진다).
 */
export type ChildKoAsk = {
  /** 한국어 질문 끝 규칙(koAskEndRuleOf — speech.lang_ko · speech.end_silence_seconds.ko_ask). */
  rule: EndRule;
  /** talk.ko_ask_confirm_seconds(ms) — 한국어 인식 글을 보이고 '다시 말하기' · '보내기'를 받는 시간. 1~3단계 바로 보냄은 쓰지 않는다. */
  confirmMs: number;
  /** talk.ko_ask_fail_hide_after. */
  failHideAfter: number;
  /** 그 수업 동안 단추를 숨김(실패 문턱 · 그 언어만 안 됨 · 꺼짐). */
  hidden: boolean;
  /** 그 수업의 이어진 한국어 듣기 실패 수. */
  fails: number;
  onFails: (fails: number, hide: boolean) => void;
  /** 틀이 한국어 질문을 처리하는 중(보냄 · 기다림 · 1~3단계 표현 답의 쉼) — 그동안 모든 단추를 끈다. */
  busy: boolean;
  /**
   * 안내 줄에 남긴 안내(아이가 그 차례에서 '말하기' · '힌트' · '잘 모르겠어요'를 누를 때까지 — [N-3]). 합친 안내 · 오류 안내의 글은 그리는 때 그
   * 턴의 힌트 상태로 고른다(koAskNoticeTextOf — C226 보완 2 (5)).
   */
  notice: KoAskNotice | undefined;
  onNotice: (notice: KoAskNotice | undefined) => void;
  /** 이 차례에서 받은 도움의 가르친 표현(인식 확인의 들려준 답과 같이 견준다 — 맞으면 1~3단계 바로 보냄). */
  taught: readonly string[];
  /** 인식 확인을 지난 한국어 질문(보냄 · 연 힌트 단 수). */
  onAsk: (ask: { question: string; hintOpened: number }) => void;
  /**
   * 첫 안내 '모르는 말은 한국어로 물어봐요'를 아직 보지 않았는가(프로필마다 한 번 — notices_seen.talk_ko_ask_tip, 묶음 5-나 · AC-25k). 없으면 거짓.
   * '막히면 눌러요'가 보이는 차례에는 보이지 않고, 그 차례의 아이 누름에 지운다.
   */
  tip?: boolean;
  /** 첫 안내를 보였다(틀이 한 번 남긴다). */
  onTipShown?: () => void;
};

export type ChildTurnProps = {
  sessionId: string;
  speech: SpeechPort | undefined;
  level: number;
  /** 1~3단계 꼴(카드 턴). */
  lowLevel: boolean;
  englishName: string;
  /** 세션 선생님 한글 이름(7절 '[이름]에게 잘 안 들렸어요 …' — 없으면 '선생님'). */
  teacherName?: string | undefined;
  hints: readonly HintView[];
  dontKnowCount: number;
  /** 그 턴에 토리가 읽어 준 답(1단계 답 두 개 · '모름' 뒤 답 예시) — 인식 확인 견줌 · 들은 도움. */
  heard: {
    twoAnswers?: readonly [string, string];
    answerExample?: string;
  };
  settings: {
    speech: SpeechSettings;
    talkSpeech: TalkSpeechSettings;
    confirmSeconds: number;
    hintReadMatch: number;
    nospeechDontknowCount: number;
  };
  /** 힌트 문장 듣기 빠르기(단계 구간마다 speech.rate.<구간>, C125). */
  rate: number;
  homophones: string[][];
  /** '막히면 눌러요'를 보일까(프로필의 첫 회화 수업 — notices_seen). */
  nudge: boolean;
  onNudgeShown: () => void;
  /** 인식 결과를 틀의 셈에 넣고 판정을 받는다(막힌 안내 · 알림은 틀이 한다). */
  onSpeech: (event: SpeechEvent) => SpeechVerdict;
  /** 듣기를 시작한다(읽어 주기를 멈추게 — C53 (2)). */
  onListenStart: () => void;
  /** 힌트 문장 듣기 전에 틀의 읽기 줄을 멈춘다(검토 A I-1 — 아이 행동이 읽기를 이긴다, C53 (2)). */
  onHintListen: () => void;
  onListening: (listening: boolean) => void;
  /** 1~3단계 영어 단의 글(연 단만, 서버 액션). */
  reveal: (tier: number) => Promise<string | undefined>;
  onSend: (send: ChildSend) => void;
  /** 들리지 않음 차례 뒤 이 차례에 '잘 모르겠어요' 단추를 문구 없이 한 번 반짝인다(3.3 기기 쪽 — 끝 줄 flashDontKnow). */
  flashDontKnow?: boolean;
  /** 버리는 듣기 층(켠 기기에서만 틀이 넘긴다 — iPad 버리는 듣기 spec 설계 3). 없으면 지금 그대로다. */
  discard?: TurnDiscard | undefined;
  /** 바뀐 수업(iPad Google 음성 — 그 세션 표지로 새로 불러온 지금 iPad 동작, 틀이 넘긴다). 참이면 이어짐 안내 아래 무음 모드 한 줄. */
  voiceSwitched?: boolean | undefined;
  /** 이 아이 차례 위에 보이는 짧은 말 말풍선(틀의 값 — 새 줄마다 새 값, 화면 판정 I-2). 없으면 없음. */
  shortLine?: object | undefined;
  /**
   * 이야기 방식(끝 줄에 힌트 표지가 있는 차례만 — spec 설계 7): 힌트 단추를 두고, 누르면 이 함수로 단을 받는다(단 목록은 응답이 정함). 없으면
   * 지금 그대로(hints 의 단).
   */
  chatHint?: ChatHintFetch | undefined;
  /** 이야기 방식: 끝 줄의 후보 수(talk.chat_alternatives) — 이 차례의 모든 듣기에 넘긴다(spec 설계 11). 없으면 지금처럼 넘기지 않는다. */
  alternatives?: number | undefined;
  /** 이야기 방식 힌트 받기 단의 5초 줄(ui.wait_hint_seconds, C243 보완 7 (5)). chatHint 가 없으면(기존 방식) 쓰지 않는다. */
  waitSeconds?: readonly [number, number] | undefined;
  /** 이야기 방식 조용함 타이머의 입력(누름 처리의 첫 줄에서 — 막힌 누름도). 없으면 부르지 않는다. */
  onInput?: ((input: ChatQuietInput) => void) | undefined;
  /** 이야기 방식: 이어진 둘째 막힘으로 힌트 단이 저절로 열림(입력이 아님 — 조용함 타이머는 그대로 돈다). */
  onHintAutoOpen?: (() => void) | undefined;
  /** 수업 안 한국어로 묻기(그 차례에 받을 때만). 없으면 지금 그대로다. */
  koAsk?: ChildKoAsk | undefined;
  /** AI 음성 몫(켠 기기에서만 틀이 넘긴다 — 묶음 마). 없으면 지금 그대로다. */
  tts?: ChildTts | undefined;
};

/** 아이 차례가 쓰는 AI 음성 몫: 그 읽기의 소리를 미리 받는다(읽기와 같은 글 · 선택 칸 — 줄 열쇠가 같다). */
export type ChildTts = {
  prefetch(text: string, options: SpeakOptions): void;
};

/** 힌트 듣기의 읽기 선택 칸(AI 음성 몫이 있으면 그때 만든 글 표지 — 채우기 전 글에 이름 자리가 있으면 '호칭 든 글'). */
export function hintSpeakOptionsOf(
  rawText: string,
  rate: number,
  ttsOn: boolean,
): SpeakOptions {
  return ttsOn ? { rate, tts: ttsMarkOf({ rawText, kind: "made" }) } : { rate };
}

/** 힌트 글이 보일 때 그 소리를 미리 받는다(켜지 않은 기기는 그리지 않는다 — 화면 꼴 없음). */
function HintPrefetch({
  tts,
  text,
  englishName,
  rate,
}: {
  tts: ChildTts;
  text: string;
  englishName: string;
  rate: number;
}) {
  useEffect(() => {
    tts.prefetch(
      fillName(text, englishName),
      hintSpeakOptionsOf(text, rate, true),
    );
  }, [tts, text, englishName, rate]);
  return null;
}

/** 이야기 방식 힌트 단 하나 받기(틀이 서버 액션과 응답 읽기를 감싼다 — 실패도 응답 꼴로 돌려준다). */
export type ChatHintFetch = (args: {
  tier: number;
  retry: number;
}) => Promise<ChatHintReply>;

// ── 이야기 방식 힌트 단(spec 설계 7 '누를 때' · '실패와 다시 받기', 보완 4 (11)) ──

/** 단 하나의 자리: 받는 중(점 셋) · 글 · 받지 못함(다시 받기가 남았는가). */
export type ChatHintSlot =
  | { state: "loading" }
  | { state: "text"; text: string }
  | { state: "failed"; retry: boolean };

/**
 * 한 아이 차례의 힌트 단 상태: 단 목록(첫 응답 전에는 null — 단 수 · 종류는 응답이 정함), 연 자리들(차례대로), 쓴 다시 받기 수, 둘째 막힘으로
 * 저절로 열렸는가(단 목록을 알면 남은 단을 모두 연다).
 */
export type ChatHintTiers = {
  tiers: readonly ChatHintTierView[] | null;
  slots: readonly ChatHintSlot[];
  retries: number;
  auto: boolean;
};

export const CHAT_HINT_START: ChatHintTiers = {
  tiers: null,
  slots: [],
  retries: 0,
  auto: false,
};

/** 받으러 갈 단(retry 는 그 선생님 행에서 지금까지 쓴 다시 받기 수 — 서버 표지 행의 차례). */
export type ChatHintFetchArgs = { tier: number; retry: number };

function busySlotOf(s: ChatHintTiers): boolean {
  return s.slots.some((slot) => slot.state !== "text");
}

/** 힌트 단추를 누를 수 있나(순수): 받는 중 · 받지 못한 단이 없고, 단 목록을 모르면 아직 연 단이 없을 때, 알면 열 단이 남았을 때. */
export function chatHintCanPressOf(s: ChatHintTiers): boolean {
  if (busySlotOf(s)) return false;
  return s.tiers === null
    ? s.slots.length === 0
    : s.slots.length < s.tiers.length;
}

/** 힌트 누름(순수): 다음 단을 점 셋으로 열고 그 단을 받으러 간다. 누를 수 없으면 그대로(받으러 가지 않음). */
export function chatHintPressOf(s: ChatHintTiers): {
  state: ChatHintTiers;
  fetch: ChatHintFetchArgs | null;
} {
  if (!chatHintCanPressOf(s)) return { state: s, fetch: null };
  const tier = s.slots.length;
  return {
    state: { ...s, slots: [...s.slots, { state: "loading" }] },
    fetch: { tier, retry: s.retries },
  };
}

/** 단 목록을 아는 저절로 열림에서 남은 단을 모두 점 셋으로 연다(순수). */
function openRest(s: ChatHintTiers): {
  state: ChatHintTiers;
  fetches: ChatHintFetchArgs[];
} {
  if (s.tiers === null) return { state: s, fetches: [] };
  const fetches: ChatHintFetchArgs[] = [];
  const slots = [...s.slots];
  for (let tier = slots.length; tier < s.tiers.length; tier++) {
    slots.push({ state: "loading" });
    fetches.push({ tier, retry: s.retries });
  }
  return { state: { ...s, slots }, fetches };
}

/**
 * 이어진 둘째 막힘으로 저절로 열림(순수, spec 설계 7 끝 · 아이의 입력이 아님): 단 목록을 모르고 연 단이 없으면 단 0 을 받으러 가고(목록을 알면 남은
 * 단을 연다 — chatHintReplyStepOf), 목록을 알면 남은 단을 모두 연다.
 */
export function chatHintAutoOf(s: ChatHintTiers): {
  state: ChatHintTiers;
  fetches: ChatHintFetchArgs[];
} {
  const marked = { ...s, auto: true };
  if (s.tiers !== null) return openRest(marked);
  if (s.slots.length > 0) return { state: marked, fetches: [] };
  return {
    state: { ...marked, slots: [{ state: "loading" }] },
    fetches: [{ tier: 0, retry: s.retries }],
  };
}

/**
 * 단 응답(순수): 받는 중인 그 단만 바꾼다(다른 차례 · 늦게 온 응답은 그대로). 성공이면 글과 단 목록(처음이면 둔다 — 목록 밖의 단이면 실패), 실패면
 * 그 단 자리에 실패(다시 받기 여부는 응답 그대로). 저절로 열린 차례에서 단 목록을 처음 알면 남은 단을 연다.
 */
export function chatHintReplyStepOf(
  s: ChatHintTiers,
  tier: number,
  reply: ChatHintReply,
): { state: ChatHintTiers; fetches: ChatHintFetchArgs[] } {
  if (s.slots[tier]?.state !== "loading") return { state: s, fetches: [] };
  const slots = [...s.slots];
  if (!reply.ok) {
    slots[tier] = { state: "failed", retry: reply.retry };
    return { state: { ...s, slots }, fetches: [] };
  }
  const tiers = s.tiers ?? reply.tiers;
  if (tier >= tiers.length) {
    slots[tier] = { state: "failed", retry: false };
    return { state: { ...s, slots }, fetches: [] };
  }
  slots[tier] = { state: "text", text: reply.text };
  const next = { ...s, tiers, slots };
  return s.tiers === null && s.auto
    ? openRest(next)
    : { state: next, fetches: [] };
}

/** 다시 받기(순수): 받지 못했고 다시 받기가 남은 단만 — 쓴 수를 하나 늘리고 그 번호로 받으러 간다. */
export function chatHintRetryOf(
  s: ChatHintTiers,
  tier: number,
): { state: ChatHintTiers; fetch: ChatHintFetchArgs | null } {
  const slot = s.slots[tier];
  if (slot?.state !== "failed" || !slot.retry) return { state: s, fetch: null };
  const retries = s.retries + 1;
  const slots = [...s.slots];
  slots[tier] = { state: "loading" };
  return { state: { ...s, slots, retries }, fetch: { tier, retry: retries } };
}

/** 다음 턴 요청의 연 단 수(순수): 누른 수가 아니라 글이 실제로 보인 단 수(실패 문구로 끝난 단 · 받는 중인 단은 세지 않음). */
export function chatHintOpenedOf(s: ChatHintTiers): number {
  return s.slots.filter((slot) => slot.state === "text").length;
}

/**
 * 영어 문장 단에 함께 보일 한국어 뜻(순수, 13절 C272): 앞서 연 뜻 단의 글이다(힌트 호출은 두 글을 같은 말로 쓴다 — talk-chat-hint 안내문). 다른
 * 단이거나(빈칸 틀 단은 뜻 단 바로 아래라 겹쳐 적지 않는다) 뜻 단의 글이 없으면 undefined.
 */
export function chatHintMeaningOf(
  s: ChatHintTiers,
  index: number,
): string | undefined {
  if (s.tiers?.[index]?.kind !== "sentence") return undefined;
  const slot = s.slots[s.tiers.findIndex((tier) => tier.kind === "ko")];
  return slot?.state === "text" ? slot.text : undefined;
}

/**
 * 힌트 문장 듣기(검토 A I-1): 틀의 읽기 줄을 먼저 멈추고(stopReading — 줄이 끊긴 발화 뒤 다음 문장을 이어 읽어 힌트를 덮지 않게) 힌트를
 * 단계 구간 빠르기로 읽는다. 누름 처리 안에서 부른다.
 */
export function listenHint({
  speech,
  text,
  rate,
  stopReading,
  onSpoken,
  options,
}: {
  speech: SpeechPort | undefined;
  text: string;
  rate: number;
  stopReading: () => void;
  /** 그 읽기가 끝난 뒤(끝 · 끊김 · 오류 모두) — 버리는 듣기의 소리 끝 알림(spec 설계 2 '힌트 듣기' 행). */
  onSpoken?: () => void;
  /** AI 음성을 켠 기기의 읽기 선택 칸(표지 · 시작 알림). 없으면 { rate } 그대로. */
  options?: SpeakOptions;
}): void {
  if (!speech) return;
  stopReading();
  speech.unlockFromGesture();
  const spoken = speech.speak(text, options ?? { rate });
  if (onSpoken) void spoken.then(onSpoken, onSpoken);
}

/** 힌트 단 하나의 꼴(순수, U5-10 · 검토 A M-6): 글이 있으면 글, 받는 중이면 점 셋, 받기에 실패하면 빈 단(전과 같음). */
export function hintTierStateOf(
  text: string | undefined,
  failed: boolean,
): "text" | "loading" | "empty" {
  if (text !== undefined) return "text";
  return failed ? "empty" : "loading";
}

/**
 * 아이 말풍선(U5-3 · U5-9): said 는 대화 기록 칸 · 지금 시도 자리의 인식 글 · '잘 모르겠어요' · 회색 '못 들었어요'(묶음 10 — 표지
 * data-child-said 의 값이 그 종류), text 는 짧은 준비 쪽지에서 따라 말한 인식 글(표지 값은 빔).
 */
export function ChildBubble(
  props:
    | { text: string; said?: undefined }
    | { said: ChildSaid; text?: undefined },
) {
  if (props.said === undefined)
    return (
      <div data-child-said="" className="flex justify-end">
        <p lang="en" className={CHILD_BUBBLE_CLASS}>
          {props.text}
        </p>
      </div>
    );
  const { said } = props;
  return (
    <div data-child-said={said.kind} className="flex justify-end">
      {said.kind === "speech" ? (
        <p lang="en" className={CHILD_BUBBLE_CLASS}>
          {said.text}
        </p>
      ) : said.kind === "dont_know" ? (
        <p className={CHILD_BUBBLE_KO_CLASS}>{CHILD_TURN_TEXT.dontKnow}</p>
      ) : (
        <p className={CHILD_BUBBLE_GRAY_CLASS}>{CHILD_TURN_TEXT.notHeard}</p>
      )}
    </div>
  );
}

/**
 * 지금 시도 자리의 아이 말풍선(순수, 정본 03 4절 '인식 확인 · 아이 말풍선' 행): 인식이 실패한 시도 · 말소리 없음으로 '모름'으로 넘어감은 회색
 * '못 들었어요', 다음 시도(듣기 시작)가 덮는다.
 */
export function attemptSaidStep(
  _current: ChildSaid | undefined,
  event: { kind: "failed" | "nospeech_move" | "listen" },
): ChildSaid | undefined {
  return event.kind === "listen" ? undefined : { kind: "not_heard" };
}

/** 1~3단계 소리 줄 꼴(tori.tsx LessonSoundLine 과 같은 꼴 — 구조로 받는다). */
type HeardSoundLine =
  | { t: "sound"; kind: "model" | "answer"; say: string }
  | { t: "sound"; kind: "choices"; answers: readonly [string, string] };

/**
 * 그 턴에 들려준 소리 줄 → 아이 차례의 들은 답(순수): 선택지는 답 두 개, 따라 할 말 · 받침의 답은 답 예시(마지막 것). 인식 확인 견줌 ·
 * 들은 도움(정한 것 8 — two_answers · answer_example)이 된다. 들려주지 못한 소리 줄은 부르는 쪽이 넘기지 않는다(7절 '들려주지 못함' 행).
 */
export function childHeardOf(
  sounds: readonly HeardSoundLine[],
): ChildTurnProps["heard"] {
  let twoAnswers: readonly [string, string] | undefined;
  let answerExample: string | undefined;
  for (const s of sounds) {
    if (s.kind === "choices") twoAnswers = s.answers;
    else answerExample = s.say;
  }
  return {
    ...(twoAnswers ? { twoAnswers } : {}),
    ...(answerExample !== undefined ? { answerExample } : {}),
  };
}

/** 선생님 쪽 발화의 종류(정한 것 10 — client_listen sp 의 w). */
export type TalkSpeakWhat = ClientSpeakEntry["w"];

/**
 * 읽어 주기 결과 → sp 한 줄(순수, 정한 것 10 · 7절 읽어 주기 행): 감시가 끝낸 발화만(끝 알림 없음 no_end · 들려주지 못함 not_played).
 * 들려줌 · 끊김(앱이나 아이 누름이 멈춤) · 읽지 않음 · 오류는 남기지 않는다. 글은 남기지 않는다.
 */
export function speakHitchOf(
  what: TalkSpeakWhat,
  outcome: SpeakOutcome,
): ClientSpeakEntry | undefined {
  if (outcome.kind !== "ended" || outcome.heard === "played") return undefined;
  return { w: what, h: outcome.heard };
}

export type SpeakHitchLog = {
  record(entry: ClientSpeakEntry): void;
  /** 앞 기록 뒤 모은 것을 꺼낸다(최근 CLIENT_LISTENS_MAX 개) — 꺼낸 것은 비운다. */
  take(): ClientSpeakEntry[];
};

/** 감시 기록 하나(회화 틀이 세션 동안 하나 — 아이 행 · 따라 말하기 시도를 보낼 때 꺼낸다). */
export function createSpeakHitchLog(): SpeakHitchLog {
  let kept: ClientSpeakEntry[] = [];
  return {
    record(entry) {
      kept.push(entry);
      if (kept.length > CLIENT_LISTENS_MAX)
        kept = kept.slice(kept.length - CLIENT_LISTENS_MAX);
    },
    take() {
      const out = kept;
      kept = [];
      return out;
    },
  };
}

/** 듣기 사건 기록에 sp 싣기(순수): 모은 것이 없으면 칸을 두지 않는다(옛 기록과 같은 꼴). */
export function withSpeakHitches(
  clientListen: ClientListen,
  sp: readonly ClientSpeakEntry[],
): ClientListen {
  return sp.length === 0
    ? clientListen
    : { ...clientListen, sp: sp.slice(-CLIENT_LISTENS_MAX) };
}

/** '막히면 눌러요'를 보았다고 남길까 — 힌트 단추가 있어 글이 보인 턴만(AC-15l '한 번 보이고', 검토 M-8). */
export function shouldMarkNudge(nudge: boolean, hintCount: number): boolean {
  return nudge && hintCount > 0;
}

/** 아이 차례 한 턴(턴마다 부르는 쪽이 key 를 바꿔 새로 그린다). */
export function ChildTurn(props: ChildTurnProps) {
  const {
    speech,
    level,
    lowLevel,
    hints,
    dontKnowCount,
    heard,
    settings,
    onSend,
  } = props;
  const [pressed, setPressed] = useState(0);
  /** AI 음성: 누른 힌트 듣기 단추의 글(소리 시작까지 눌린 표시 — 켜지 않은 기기는 늘 없음). */
  const [hintPressed, setHintPressed] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<number, string>>({});
  const [listening, setListening] = useState(false);
  /** 이 듣기에서 소리가 들어왔는가(U4-2). */
  const [soundIn, setSoundIn] = useState(false);
  /** 글 받기에 실패한 힌트 단(점 셋을 거둔다 — 검토 A M-6). */
  const [failedTiers, setFailedTiers] = useState<Record<number, true>>({});
  /** 말소리 없음 '모름'으로 넘어가는 안내 중(U5-4 — 그동안 단추를 끈다). */
  const [moving, setMoving] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  /** 지금 시도 자리의 회색 '못 들었어요'(다음 시도가 덮는다). */
  const [attemptSaid, setAttemptSaid] = useState<ChildSaid | undefined>();
  /** '잘 모르겠어요' 한 번 반짝임(처음 그릴 때 켜고 FLASH_MS 뒤 끔). */
  const [flashing, setFlashing] = useState(props.flashDontKnow === true);
  const [confirm, setConfirm] = useState<{
    text: string;
    bigRetry: boolean;
  } | null>(null);
  /** 지금 듣기가 한국어 질문 듣기인가 · 한국어 인식 확인 글(수업 안 한국어로 묻기). */
  const [koListening, setKoListening] = useState(false);
  const [koConfirm, setKoConfirm] = useState<string | null>(null);
  const koConfirmTimer = useRef<number | undefined>(undefined);
  const handle = useRef<ListenHandle | undefined>(undefined);
  /** 아이 차례 칸 · 동작 줄(화면 안으로 옮김 — I-2). */
  const turnRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const nospeech = useRef(0);
  /** 이 차례에서 마이크 안 잡힘이 이어진 수(deafStreakOf). */
  const deafStreak = useRef(0);
  const sent = useRef(false);
  const confirmTimer = useRef<number | undefined>(undefined);
  const moveTimer = useRef<number | undefined>(undefined);
  /** 이 턴에 아이가 말을 멈춘 때(체감 대기 시작). */
  const endedAt = useRef<number | undefined>(undefined);
  /** 이야기 방식 힌트 단(chatHint 가 있을 때만 쓴다 — 응답이 비동기로 오므로 지금 값은 ref 에도 둔다). */
  const [chatTiers, setChatTiers] = useState<ChatHintTiers>(CHAT_HINT_START);
  const chatRef = useRef<ChatHintTiers>(CHAT_HINT_START);
  /** 이 듣기의 인식기 정보(후보 수를 넘긴 듣기만 — spec 설계 11). 듣기를 시작할 때 비운다. */
  const recognizerInfo = useRef<RecognizerInfo | undefined>(undefined);
  /** 그려져 있는가(늦게 온 힌트 응답을 버림). */
  const alive = useRef(true);

  const chatHint = props.chatHint;
  const opened = chatHint
    ? chatHintOpenedOf(chatTiers)
    : dontKnowCount >= OPEN_ALL_HINTS_FROM_DONT_KNOW
      ? hints.length
      : Math.min(pressed, hints.length);
  const heardHelp: ("two_answers" | "answer_example")[] = [
    ...(heard.twoAnswers ? (["two_answers"] as const) : []),
    ...(heard.answerExample ? (["answer_example"] as const) : []),
  ];

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** 이야기 방식 힌트 단 상태를 바꾼다(ref 와 그림 둘 다). */
  function chatSet(next: ChatHintTiers) {
    chatRef.current = next;
    setChatTiers(next);
  }

  /** 이야기 방식 힌트 단 하나를 받는다(실패도 응답 꼴 — 던지면 다시 받기가 있는 실패). 저절로 열린 차례면 남은 단을 이어 받는다. */
  function chatFetch(args: ChatHintFetchArgs) {
    if (!chatHint) return;
    void chatHint(args)
      .catch((): ChatHintReply => ({ ok: false, retry: true }))
      .then((reply) => {
        if (!alive.current) return;
        const step = chatHintReplyStepOf(chatRef.current, args.tier, reply);
        chatSet(step.state);
        for (const next of step.fetches) chatFetch(next);
      });
  }

  // 이야기 방식: 이어진 둘째 막힘이면 힌트 단을 저절로 연다(아이의 입력이 아님 — 조용함 타이머는 그대로, spec 설계 6 의 예외)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 처음 그릴 때 한 번
  useEffect(() => {
    if (!chatHint || dontKnowCount < OPEN_ALL_HINTS_FROM_DONT_KNOW) return;
    if (chatRef.current.auto) return;
    const step = chatHintAutoOf(chatRef.current);
    chatSet(step.state);
    for (const next of step.fetches) chatFetch(next);
    props.onHintAutoOpen?.();
  }, []);

  // 연 단 가운데 글이 없는 단(1~3단계 영어)을 그때 받는다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 연 단 수가 늘 때만
  useEffect(() => {
    if (chatHint) return;
    for (let i = 0; i < opened; i++) {
      const tier = hints[i];
      if (!tier || tier.text !== undefined || revealed[i] !== undefined)
        continue;
      void props
        .reveal(i)
        .catch(() => undefined)
        .then((text) => {
          if (text !== undefined) setRevealed((r) => ({ ...r, [i]: text }));
          // 받기에 실패하면 점 셋을 거둔다(검토 A M-6)
          else setFailedTiers((f) => ({ ...f, [i]: true }));
        });
    }
  }, [opened]);

  // '막히면 눌러요'를 보인 때만 한 번 남긴다(힌트 단추가 있는 턴 — 다른 기기에서도 한 번, 검토 M-8)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 처음 그릴 때 한 번
  useEffect(() => {
    if (shouldMarkNudge(props.nudge, chatHint ? 1 : hints.length))
      props.onNudgeShown();
  }, []);

  useEffect(() => {
    if (!flashing) return;
    const timer = window.setTimeout(() => setFlashing(false), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flashing]);

  useEffect(
    () => () => {
      handle.current?.cancel();
      window.clearTimeout(confirmTimer.current);
      window.clearTimeout(moveTimer.current);
      window.clearTimeout(koConfirmTimer.current);
    },
    [],
  );

  const textOf = (i: number) => hints[i]?.text ?? revealed[i];
  const openedSentence = (() => {
    if (chatHint) {
      for (const [i, slot] of chatTiers.slots.entries())
        if (chatTiers.tiers?.[i]?.kind === "sentence" && slot.state === "text")
          return slot.text;
      return undefined;
    }
    for (let i = 0; i < opened; i++)
      if (hints[i]?.kind === "sentence") return textOf(i);
    return undefined;
  })();

  function send(payload: Omit<ChildSend, "hint" | "listenEndedAt">) {
    if (sent.current) return;
    sent.current = true;
    window.clearTimeout(confirmTimer.current);
    onSend({
      ...payload,
      hint: {
        // 이야기 방식은 글이 실제로 보인 단 수(누른 수가 아님 — 실패 문구로 끝난 단은 세지 않음, spec 설계 7)
        opened: chatHint ? chatHintOpenedOf(chatRef.current) : opened,
        heard: heardHelp,
      },
      listenEndedAt: endedAt.current ?? performance.now(),
    });
  }

  /** 인식 확인이 뜬 때(tm 의 c0). */
  const confirmFrom = useRef<number | undefined>(undefined);
  function confirmTimeOf(
    end: "timer" | "send",
  ): Pick<ChildSend, "confirmTime"> {
    const from = confirmFrom.current;
    return {
      confirmTime: {
        ...(from === undefined ? {} : { from }),
        to: performance.now(),
        end,
      },
    };
  }

  /** 말 입력에 실을 인식기 칸(후보 수를 넘긴 차례의 듣기만 — 다른 후보 글은 이 요청 본문에만, spec 설계 11). */
  function recognizerPart(): { recognizer?: TalkRecognizerBody } {
    if (props.alternatives === undefined) return {};
    const body = chatRecognizerBodyOf(recognizerInfo.current);
    return body ? { recognizer: body } : {};
  }

  const rule = talkEndRuleFor(
    { level, mode: "dialogue" },
    settings.speech,
    settings.talkSpeech,
  );

  /** 듣기 하나. auto 는 회복(마이크 안 잡힘 뒤 누름 없는 듣기 — 버리는 듣기 층이 있을 때만, plan 정한 것 5). */
  async function speak(auto = false) {
    // 조용함 타이머의 입력은 누름 처리의 첫 줄에서(막힌 누름도 — 회복 듣기는 누름이 아님)
    if (!auto) props.onInput?.("talk");
    if (!speech || sent.current || moving) return;
    // 합친 안내 · 첫 안내는 아이의 다음 누름에 지운다(한국어로 묻기 [N-3] · AC-25k)
    if (!auto) setKoTipOn(false);
    if (!auto && props.koAsk?.notice !== undefined)
      props.koAsk.onNotice(undefined);
    if (handle.current) {
      handle.current.press();
      return;
    }
    const discard = props.discard;
    if (!auto) {
      speech.unlockFromGesture();
      // 읽어 주는 중에 누르면 읽기를 멈추고 듣는다(C53 (2))
      props.onListenStart();
    }
    setMessage(undefined);
    setAttemptSaid((c) => attemptSaidStep(c, { kind: "listen" }));
    setConfirm(null);
    setSoundIn(false);
    // 듣는 중 표시: 층이 없으면 누른 때, 있으면 진짜가 실제로 열린 때(on.started — 버림 동안은 켜지 않음, spec 설계 3 '버림 동안의 화면')
    const opened = () => {
      setListening(true);
      props.onListening(true);
    };
    const sound = () => setSoundIn(true);
    // 이야기 방식: 끝 줄의 후보 수를 이 차례의 모든 듣기(다시 말하기 · 회복 듣기 포함)에 넘기고 인식기 정보를 받는다(spec 설계 11)
    recognizerInfo.current = undefined;
    const chatOn: Pick<ListenCallbacks, "alternatives" | "recognizer"> =
      props.alternatives === undefined
        ? {}
        : {
            alternatives: props.alternatives,
            recognizer: (info) => {
              recognizerInfo.current = info;
            },
          };
    let current: ListenHandle;
    if (!discard) {
      opened();
      current = speech.listen(rule, { sound, ...chatOn });
    } else if (auto) {
      current = discard.listenAuto(rule, { sound, started: opened, ...chatOn });
    } else {
      current = speech.listen(rule, { sound, started: opened, ...chatOn });
    }
    handle.current = current;
    const outcome = await current.outcome;
    // 말을 멈춘 때 = 들은 결과면 듣기가 끝난 때 − 끝 조용함(C23 — 체감 대기는 듣기 끝 대기 · 확인 시간을 포함해 잰다), 결과 없음 · 오류면 듣기 끝
    endedAt.current = speechStoppedAt(
      outcome,
      performance.now(),
      rule.endSilenceMs,
    );
    handle.current = undefined;
    setListening(false);
    setSoundIn(false);
    props.onListening(false);
    const end = listenEnded(outcome);
    if (!discard) return;
    // 버리는 듣기: 회복은 누름 없는 듣기, 못 들었어요 안내는 again(기계 검토 6절 9), 넘김 · 건너뜀은 알리지 않는다
    const next = turnDiscardAfterOf(end);
    if (next === "recover") void speak(true);
    else if (next === "again") discard.again();
  }

  /** 듣기 결과를 안내 · 보냄으로 옮기고 그 끝의 갈래를 돌려준다. */
  function listenEnded(outcome: ListenOutcome): TurnListenEnd {
    const unheard = iosUnheardOf(outcome);
    // 되살림 차례의 끝: 틀이 '이 탭을 닫고 새로 열기' 안내를 보인다 — 회복 · 안내 줄 없이 멈춘다(13절 C292 (3))
    if (unheard?.stage === "guide") return "deaf-over";
    // 소리 출력이 깨지 않아 열지 못했다: 이 누름의 셈 없이 한 번 더 눌러 달라고 한다(그 누름이 소리 출력을 깨운다 — 13절 C363)
    if (unheard?.stage === "press") {
      setMessage(CHILD_TURN_TEXT.micDeaf);
      return "press";
    }
    const deaf = deafStreakOf(
      deafStreak.current,
      deafListenOf(outcome),
      settings.speech.deafSkipAfter,
    );
    deafStreak.current = deaf.streak;
    if (deafListenOf(outcome)) {
      if (props.discard && !deaf.over) {
        // 버리는 듣기: 선생님 한마디 뒤 '잠깐만요, 마이크를 다시 켤게요'(층 view — discardLineOf)로 누름 없이 다시 듣는다(F10)
        return "deaf";
      }
      // 마이크 안 잡힘(기기 쪽): '못 들었어요' · 같은 질문 말소리 없음 셈 · 틀의 실패 셈 없이 한 줄 안내, 턴을 보내지 않는다(잠정 11-06).
      // speech.deaf_skip_after 번 이어지면 안내만 바꾼다 — 대화 차례의 길은 '잘 모르겠어요'(fix 2, C210 보완)
      setMessage(
        deaf.over ? CHILD_TURN_TEXT.micDeafStuck : CHILD_TURN_TEXT.micDeaf,
      );
      return deaf.over ? "deaf-over" : "deaf";
    }
    const event = speechEventOf(outcome);
    if (!event) return "none";
    const verdict = turnVerdictOf(outcome, event, props.onSpeech);
    if (verdict === "heard" && event.type === "heard") {
      nospeech.current = 0;
      const text = event.text.trim();
      const plan = confirmPlanOf({
        lowLevel,
        heard: text,
        ...(openedSentence === undefined ? {} : { openedSentence }),
        heardAnswers: [
          ...(heard.twoAnswers ?? []),
          ...(heard.answerExample ? [heard.answerExample] : []),
          // 한국어 도움에서 가르친 표현도 들려준 답과 같이 견준다(맞으면 1~3단계 바로 보냄 — 수업 안 한국어로 묻기 묶음 5)
          ...(props.koAsk?.taught ?? []),
        ].map((t) => fillName(t, props.englishName)),
        matchPass: settings.hintReadMatch,
        homophones: props.homophones,
        confirmMs: settings.confirmSeconds * MS_PER_SECOND,
      });
      const payload = {
        input: { mode: "speech" as const, text },
        listenEndSeconds: (rule.endSilenceMs ?? 0) / MS_PER_SECOND,
        ...recognizerPart(),
      };
      if (plan.autoSend) {
        send({
          ...payload,
          confirmSkipped: true,
          confirmTime: { to: performance.now(), end: "skip" },
        });
        return "heard";
      }
      setConfirm({ text, bigRetry: plan.bigRetry });
      confirmFrom.current = performance.now();
      confirmTimer.current = window.setTimeout(
        () =>
          send({
            ...payload,
            confirmSkipped: false,
            ...confirmTimeOf("timer"),
          }),
        plan.waitMs,
      );
      return "heard";
    }
    if (verdict === "offline") {
      setMessage(CHILD_TURN_TEXT.offline);
      return "offline";
    }
    if (
      verdict === "mic-unavailable" ||
      verdict === "mic-stalled" ||
      verdict === "speech-silent"
    )
      return "blocked";
    // no-speech 로 끝난 듣기가 이어지면 '모름'과 같이(C44 — 같은 질문 talk.nospeech_dontknow_count 번, 결과 없음은 세지 않음 C148)
    // 못 들은 듣기로 센 것은 기기 쪽이라 들지 않는다(13절 C292 (2))
    const silent = nospeechStepOf(
      nospeech.current,
      event,
      unheard !== undefined,
      settings.nospeechDontknowCount,
    );
    nospeech.current = silent.count;
    if (silent.move) {
      // 말없이 '모름'이 가지 않게 한 줄 안내 뒤 보낸다(U5-4)
      setMessage(CHILD_TURN_TEXT.nospeechMove(props.teacherName));
      setAttemptSaid((c) => attemptSaidStep(c, { kind: "nospeech_move" }));
      setMoving(true);
      moveTimer.current = window.setTimeout(
        () => send({ input: { mode: "dont_know", nospeech: true } }),
        settings.speech.skipNoticeMs,
      );
      return "nospeech-move";
    }
    setMessage(TEACHER_TEXT.notHeard(props.teacherName));
    setAttemptSaid((c) => attemptSaidStep(c, { kind: "failed" }));
    return "not-heard";
  }

  function retry() {
    window.clearTimeout(confirmTimer.current);
    setConfirm(null);
    void speak();
  }

  const showHint = hints.length > 0 || chatHint !== undefined;

  // ── 수업 안 한국어로 묻기(spec 판 3 설계 2 · 3, plan 정한 것 3 · 12) ──
  // 누른 그 한 번만 한국어로 듣는다(끝 규칙의 lang). 결과는 koListenEndOf 로 가르고, 영어 셈 기계(onSpeech)에는 '마이크를 쓸 수 없음' · network 만
  // 넘긴다. 같은 질문 자리의 말소리 없음 셈 · 마이크 안 잡힘 이어짐(영어 차례의 셈)은 건드리지 않는다([N-5]).
  const ko = props.koAsk;
  /** 그 차례에 한국어로 물어볼 수 있는가(단추를 그린다). */
  const koShown = ko !== undefined && !ko.hidden;
  /**
   * 첫 안내(AC-25k): 이 차례에 보이는가. 한국어 단추가 이 차례에 처음 생긴 때 한 번만 정한다 — '막히면 눌러요'가 보이는 차례면 그 차례에는 켜지 않는다
   * (아이가 말하기를 눌러 '막히면 눌러요'가 사라진 뒤 듣는 중에 끼어들지 않게). 아이 누름에 지운다.
   */
  const [koTipOn, setKoTipOn] = useState(false);
  const koTipChecked = useRef(false);
  const koTipDue = koTipShownOf({
    unseen: ko?.tip === true,
    buttonShown: koShown,
    nudgeShown: shouldMarkNudge(props.nudge, chatHint ? 1 : hints.length),
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: 단추가 생긴 그 한 번만 정한다(틀의 남김은 한 번)
  useEffect(() => {
    if (koTipChecked.current || ko === undefined) return;
    koTipChecked.current = true;
    if (!koTipDue) return;
    setKoTipOn(true);
    ko.onTipShown?.();
  }, [ko !== undefined]);
  /**
   * 이어진 한국어 듣기 실패 수(누를 때 틀의 값으로 맞추고 걸음마다 바로 고친다 — 회복은 같은 처리 안에서 다시 불러 그린 때의 값을 쥐고 있으므로, 코드
   * 검토 rev-b5a I-1).
   */
  const koFailsNow = useRef(0);

  /** 한국어 듣기 하나. auto 는 버리는 듣기의 마이크 안 잡힘 회복(같은 언어로 누름 없이 다시 듣는다). */
  async function koSpeak(auto = false) {
    if (!auto) props.onInput?.("talk");
    if (!ko || !speech || sent.current || moving || ko.busy) return;
    if (handle.current) {
      handle.current.press();
      return;
    }
    const discard = props.discard;
    if (!auto) koFailsNow.current = ko.fails;
    if (!auto) {
      setKoTipOn(false);
      speech.unlockFromGesture();
      // 읽어 주는 중에 누르면 읽기를 멈추고 듣는다('말하기' 누름과 같은 누름 — spec 설계 3 차례 1)
      props.onListenStart();
    }
    window.clearTimeout(koConfirmTimer.current);
    setKoConfirm(null);
    setMessage(undefined);
    setAttemptSaid((c) => attemptSaidStep(c, { kind: "listen" }));
    setSoundIn(false);
    setKoListening(true);
    const opened = () => {
      setListening(true);
      props.onListening(true);
    };
    const sound = () => setSoundIn(true);
    let current: ListenHandle;
    if (!discard) {
      opened();
      current = speech.listen(ko.rule, { sound });
    } else if (auto) {
      current = discard.listenAuto(ko.rule, { sound, started: opened });
    } else {
      current = speech.listen(ko.rule, { sound, started: opened });
    }
    handle.current = current;
    const outcome = await current.outcome;
    handle.current = undefined;
    setListening(false);
    setSoundIn(false);
    setKoListening(false);
    props.onListening(false);
    const unheard = iosUnheardOf(outcome);
    // 되살림 차례의 끝은 틀의 안내가 맡는다(영어 차례와 같게 — 13절 C292 (3))
    if (unheard?.stage === "guide") return;
    if (unheard?.stage === "press") {
      setMessage(CHILD_TURN_TEXT.micDeaf);
      return;
    }
    const end = koListenEndOf(outcome);
    const step = koFailAfter(koFailsNow.current, outcome, ko.failHideAfter);
    koFailsNow.current = step.fails;
    ko.onFails(step.fails, step.hide);
    if (step.hide) {
      // 합친 안내 한 줄을 아이의 다음 누름까지 남기고 그 수업 동안 단추를 숨긴다(설계 3 표 · [N-3])
      setAttemptSaid((c) =>
        end.kind === "not-heard" ? attemptSaidStep(c, { kind: "failed" }) : c,
      );
      ko.onNotice({ kind: "unavailable" });
      if (end.kind === "not-heard") discard?.again();
      return;
    }
    switch (end.kind) {
      case "heard":
        setKoConfirm(end.text);
        koConfirmTimer.current = window.setTimeout(
          () => koSend(end.text),
          ko.confirmMs,
        );
        return;
      case "english": {
        // '마이크를 쓸 수 없음' · network 는 7절 그대로(영어 셈 기계가 막힘 · 안내를 정한다)
        const verdict = props.onSpeech(end.event);
        if (verdict === "offline") setMessage(CHILD_TURN_TEXT.offline);
        return;
      }
      case "not-heard":
        setMessage(TEACHER_TEXT.notHeard(props.teacherName));
        setAttemptSaid((c) => attemptSaidStep(c, { kind: "failed" }));
        discard?.again();
        return;
      case "deaf":
        // 켠 기기는 '잠깐만요, 마이크를 다시 켤게요'(층 view)와 같은 언어로 누름 없이 다시 듣는다. "'잘 모르겠어요'를 눌러 넘어가 주세요"는 쓰지 않는다
        if (discard) void koSpeak(true);
        else setMessage(CHILD_TURN_TEXT.micDeaf);
        return;
      default:
        return;
    }
  }

  /** 인식 확인을 지난 한국어 질문을 틀에 넘긴다(턴을 보내지 않는다 — 같은 질문 자리의 아이 차례가 이어진다). */
  function koSend(question: string) {
    window.clearTimeout(koConfirmTimer.current);
    setKoConfirm(null);
    setAttemptSaid(undefined);
    if (!ko || sent.current) return;
    ko.onAsk({
      question,
      hintOpened: chatHint ? chatHintOpenedOf(chatRef.current) : opened,
    });
  }

  /** 합친 안내를 지운다(아이의 다음 누름 — '말하기' · '힌트' · '잘 모르겠어요'). */
  function koNoticeClear() {
    setKoTipOn(false);
    if (ko?.notice !== undefined) ko.onNotice(undefined);
  }
  /** 한국어 듣기 · 한국어 인식 확인 · 틀의 한국어 질문 처리 중(그동안 '말하기' · '힌트' · '잘 모르겠어요'를 누를 수 없다, AC-N28). */
  const koBusy = koListening || koConfirm !== null || ko?.busy === true;
  /** 힌트 단추 자리의 눌림(이야기 방식 — 막힌 단추도, rev-chat-w M-1). 단추 밖(안내 글)의 눌림은 세지 않는다. */
  const hintPointerDown = (event: {
    clientX: number;
    clientY: number;
    currentTarget: Element;
  }) => {
    const button = event.currentTarget.querySelector("[data-hint-button]");
    if (!button) return;
    const box = button.getBoundingClientRect();
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    if (inside) props.onInput?.("hint");
  };
  /** 힌트 단추를 이미 다 열었거나(지금 꼴) 받는 중 · 받지 못한 단이 있음(이야기 방식). */
  const hintSpent = chatHint
    ? !chatHintCanPressOf(chatTiers)
    : opened >= hints.length;
  /** 힌트 문장 듣기 단추(두 꼴이 같이 쓴다 — 누름 처리의 첫 줄에서 조용함 입력). */
  const hintListenButton = (text: string) => {
    const tts = props.tts;
    const pressedHere = hintPressed === text;
    return (
      <button
        type="button"
        data-hint-listen=""
        aria-label={CHILD_TURN_TEXT.listenHint}
        {...(pressedHere ? { "data-tts-pressed": "", "aria-busy": true } : {})}
        // 듣는 동안은 끈다(누르면 듣기가 안내 없이 끝남 — 7절 말하기 버튼 행(분석 A2 · N3)). 한국어 질문 처리 중(보냄 · 기다림 · 표현 답의 쉼)도
        // 끈다 — 누르면 읽기 줄이 걸어 둔 표현을 지운다(코드 검토 rev-b5a I-2)
        disabled={listening || koBusy}
        onClick={() => {
          props.onInput?.("hint_listen");
          // AI 음성: 누른 단추가 소리 시작까지 눌린 표시(끝 · 끊김 · 오류에서도 거둔다)
          if (tts) setHintPressed(text);
          const settle = () =>
            setHintPressed((now) => (now === text ? null : now));
          listenHint({
            speech,
            text: fillName(text, props.englishName),
            rate: props.rate,
            // 선생님이 읽는 중이면 읽기 줄을 멈춘다(검토 A I-1)
            stopReading: props.onHintListen,
            // 버리는 듣기: 힌트 읽기가 끝나면 소리 끝(spec 설계 2 '힌트 듣기' 행). AI 음성은 눌린 표시도 거둔다
            ...(props.discard || tts
              ? {
                  onSpoken: () => {
                    props.discard?.soundEnd();
                    if (tts) settle();
                  },
                }
              : {}),
            ...(tts
              ? {
                  options: {
                    ...hintSpeakOptionsOf(text, props.rate, true),
                    onStart: settle,
                  },
                }
              : {}),
          });
        }}
        className={cn(
          FOCUS_RING,
          CHILD_SIZE.target,
          "inline-flex items-center justify-center rounded-full border-2 border-ink bg-paper",
          pressedHere && TTS_PRESSED_CLASS,
        )}
      >
        <Volume2 aria-hidden className="size-6" />
        {tts ? (
          <HintPrefetch
            tts={tts}
            text={text}
            englishName={props.englishName}
            rate={props.rate}
          />
        ) : null}
      </button>
    );
  };
  /** 이야기 방식 힌트 단(응답의 단 목록으로 — 받는 중 점 셋 · 실패 한 줄과 다시 받기, spec 설계 7). */
  const chatTierList =
    chatHint && chatTiers.slots.length > 0 ? (
      <ol data-hint-tiers="" className="flex min-w-0 flex-1 flex-col gap-2">
        {chatTiers.slots.map((slot, i) => {
          const tier = chatTiers.tiers?.[i];
          const meaning = chatHintMeaningOf(chatTiers, i);
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: 단 차례가 곧 열쇠다
              key={i}
              data-hint-tier={tier?.kind ?? ""}
              data-hint-state={slot.state}
              className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-dashed border-ink bg-paper px-4 py-2"
            >
              {slot.state === "loading" ? (
                // 글 단과 같은 높이 · 둘째 값 뒤 5초 줄(C243 보완 7 (5))
                <HintLoadingDots
                  chat={{
                    minH: chatHintLoadingMinHOf(tier, meaning !== undefined),
                    ...(props.waitSeconds
                      ? { waitSeconds: props.waitSeconds }
                      : {}),
                  }}
                />
              ) : slot.state === "failed" ? (
                <>
                  <span data-hint-failed="" className={CHILD_SIZE.guide}>
                    {CHILD_TURN_TEXT.hintFailed}
                  </span>
                  {slot.retry ? (
                    <SmallButton
                      data-hint-retry=""
                      disabled={listening || confirm !== null || moving}
                      onClick={() => {
                        props.onInput?.("hint");
                        const step = chatHintRetryOf(chatRef.current, i);
                        chatSet(step.state);
                        if (step.fetch) chatFetch(step.fetch);
                      }}
                    >
                      {CHILD_TURN_TEXT.hintRetry}
                    </SmallButton>
                  ) : null}
                </>
              ) : tier?.kind === "ko" ? (
                <span className={CHILD_SIZE.guide}>
                  {fillName(slot.text, props.englishName)}
                </span>
              ) : (
                <span className="flex min-w-0 flex-col gap-1">
                  <span
                    lang="en"
                    className={cn(CHILD_SIZE.english, "font-en font-bold")}
                  >
                    {fillName(slot.text, props.englishName)}
                  </span>
                  {meaning === undefined ? null : (
                    <span
                      lang="ko"
                      data-hint-meaning=""
                      className={CHILD_SIZE.guide}
                    >
                      {fillName(meaning, props.englishName)}
                    </span>
                  )}
                </span>
              )}
              {tier?.listen && slot.state === "text"
                ? hintListenButton(slot.text)
                : null}
            </li>
          );
        })}
      </ol>
    ) : null;
  const discardLine = discardLineOf(props.discard?.view, {
    listening,
    soundIn,
  });
  // 한국어 안내 줄: 듣는 동안 '한국어로 물어보세요', 그 밖은 남긴 합친 안내(없으면 없음 — 한국어로 묻지 않는 차례는 늘 없음)
  // 첫 안내는 남긴 합친 안내가 없을 때 같은 줄에(한 줄 — AC-25k, 그 줄도 화면 안으로 옮긴다 C226 (4))
  const koTipLine =
    !koListening && ko?.notice === undefined && koTipOn && koShown;
  const koNoticeText =
    ko?.notice === undefined
      ? undefined
      : koAskNoticeTextOf(ko.notice, {
          hintButton: showHint,
          tiersLeft: !hintSpent,
          hidden: ko.hidden,
        });
  const koLine = koListening
    ? CHILD_TURN_TEXT.koListening
    : (koNoticeText ?? (koTipLine ? KO_ASK_TIP : undefined));
  // 안내 줄 한 줄: 마이크 다시 켬(회복)이 먼저, 그다음 한국어 안내 줄, 그다음 버리는 듣기의 '말해 보세요'
  const turnLine =
    props.discard?.view.recovering === true
      ? discardLine
      : (koLine ?? discardLine);
  const keepInView = keepTurnInViewOf({
    on: props.discard !== undefined,
    discardLine,
    shortLine: props.shortLine,
    ...(ko ? { koLine } : {}),
  });
  // 짧은 말 말풍선 · 안내 줄이 나타날 때(새 줄마다)와 방향이 바뀔 때 동작 줄 · 맨 아래 알림 줄을 움직임 없이 화면 안으로(I-2). 이미 보이면 그대로다.
  // 줄이 사라질 때(소리가 들어와 '말해 보세요'가 지워질 때 등)는 옮기지 않는다 — 아이가 올려 둔 쪽을 되돌리지 않게(코드 확인 m-1)
  const shownRef = useRef<{ line: unknown; short: unknown; ko: unknown }>({
    line: undefined,
    short: undefined,
    ko: undefined,
  });
  useEffect(() => {
    const prev = shownRef.current;
    shownRef.current = {
      line: discardLine,
      short: props.shortLine,
      ko: koLine,
    };
    if (!keepInView) return;
    const keep = () => {
      actionsRef.current?.scrollIntoView({ block: "nearest" });
      turnRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
    };
    const appeared =
      (discardLine !== undefined && discardLine !== prev.line) ||
      (props.shortLine !== undefined && props.shortLine !== prev.short) ||
      (koLine !== undefined && koLine !== prev.ko);
    if (appeared) keep();
    const turned = window.matchMedia("(orientation: portrait)");
    turned.addEventListener("change", keep);
    return () => turned.removeEventListener("change", keep);
  }, [keepInView, discardLine, props.shortLine, koLine]);
  return (
    <div ref={turnRef} data-child-turn="" className="flex flex-col gap-3">
      {attemptSaid && !confirm && koConfirm === null ? (
        <div data-child-attempt="">
          <ChildBubble said={attemptSaid} />
        </div>
      ) : null}
      {confirm ? (
        <div
          data-child-confirm=""
          className="flex flex-col items-end gap-3 self-end"
        >
          <p lang="en" data-child-bubble="" className={CHILD_BUBBLE_CLASS}>
            {confirm.text}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {confirm.bigRetry ? (
              <BigButton data-retry-size="big" onClick={retry}>
                {CHILD_TURN_TEXT.again}
              </BigButton>
            ) : (
              <SmallButton data-retry-size="small" onClick={retry}>
                {CHILD_TURN_TEXT.again}
              </SmallButton>
            )}
            <SmallButton
              onClick={() => {
                props.onInput?.("talk");
                send({
                  input: { mode: "speech", text: confirm.text },
                  listenEndSeconds: (rule.endSilenceMs ?? 0) / MS_PER_SECOND,
                  confirmSkipped: false,
                  ...confirmTimeOf("send"),
                  ...recognizerPart(),
                });
              }}
            >
              {CHILD_TURN_TEXT.send}
            </SmallButton>
          </div>
        </div>
      ) : null}
      {koConfirm !== null ? (
        // 한국어 인식 확인: 아이 말풍선(한국어 글꼴)과 '다시 말하기'(한국어 듣기를 다시 연다) · '보내기'. 1~3단계 바로 보냄은 쓰지 않는다
        <div
          data-child-confirm=""
          data-ko-confirm=""
          className="flex flex-col items-end gap-3 self-end"
        >
          <p lang="ko" data-child-bubble="" className={CHILD_BUBBLE_KO_CLASS}>
            {koConfirm}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <SmallButton
              data-ko-again=""
              onClick={() => {
                window.clearTimeout(koConfirmTimer.current);
                setKoConfirm(null);
                void koSpeak();
              }}
            >
              {CHILD_TURN_TEXT.again}
            </SmallButton>
            <SmallButton
              data-ko-send=""
              onClick={() => {
                props.onInput?.("talk");
                koSend(koConfirm);
              }}
            >
              {CHILD_TURN_TEXT.send}
            </SmallButton>
          </div>
        </div>
      ) : null}
      {/* 가로(넓은 칸)에서는 힌트 단을 왼쪽(넓게) · 단추 묶음을 오른쪽 끝에 — 힌트가 없는 턴에도 단추는 오른쪽(목업 B_Talk1 · 화면 검토 I-1 ·
          전체 디자인 리뷰 M-3) */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
        {chatHint ? chatTierList : null}
        {!chatHint && opened > 0 ? (
          <ol data-hint-tiers="" className="flex min-w-0 flex-1 flex-col gap-2">
            {hints.slice(0, opened).map((tier, i) => {
              const text = textOf(i);
              return (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: 단 차례가 곧 열쇠다
                  key={i}
                  data-hint-tier={tier.kind}
                  className="flex items-center gap-3 rounded-xl border-2 border-dashed border-ink bg-paper px-4 py-2"
                >
                  {text === undefined ? (
                    // 서버에서 글을 받는 동안 점 셋(U5-10 — B 조각), 받기에 실패하면 빈 단(검토 A M-6)
                    hintTierStateOf(text, failedTiers[i] === true) ===
                    "loading" ? (
                      <HintLoadingDots />
                    ) : null
                  ) : tier.kind === "ko" ? (
                    <span className={CHILD_SIZE.guide}>{text}</span>
                  ) : (
                    <span
                      lang="en"
                      className={cn(CHILD_SIZE.english, "font-en font-bold")}
                    >
                      {fillName(text, props.englishName)}
                    </span>
                  )}
                  {tier.listen && text !== undefined
                    ? hintListenButton(text)
                    : null}
                </li>
              );
            })}
          </ol>
        ) : null}
        <div
          ref={actionsRef}
          data-child-actions=""
          className="flex shrink-0 flex-wrap items-center justify-center gap-4 lg:ml-auto lg:justify-start"
        >
          {(() => {
            const speakButton = (
              <SpeakButton
                label={CHILD_TURN_TEXT.speak}
                listening={listening}
                soundIn={soundIn}
                // 버리는 듣기: 누름이 진짜를 기다리는 동안 '준비 중이에요'와 점 셋(C215), 세 상태 글을 겹쳐 너비 그대로(I-1)
                preparing={props.discard?.view.waiting === true}
                steady={props.discard !== undefined}
                capAt={() => handle.current?.capAt}
                gapClassName="bg-postit-talk"
                disabled={
                  !speech ||
                  confirm !== null ||
                  moving ||
                  koConfirm !== null ||
                  ko?.busy === true
                }
                // 한국어 듣는 동안은 큰 단추가 한국어 듣기 표시다 — 다시 누르면 그 듣기를 끝낸다
                onPress={() => void (koListening ? koSpeak() : speak())}
              />
            );
            if (!ko) return speakButton;
            // A2(13절 C226): '말하기' 아래 한 줄에 같은 너비로 '한국어로 물어보기'. 사이 20px · 점선 테 · 보라 표지 '가'로 '말하기'와 가른다(C226 (1))
            return (
              <div
                data-speak-stack=""
                className="flex flex-col items-stretch gap-5"
              >
                {speakButton}
                {koShown ? (
                  <button
                    type="button"
                    data-ko-ask=""
                    // 영어 듣기 · 영어 인식 확인 동안은 누를 수 없다(AC-N28). 버리는 듣기 기기는 누름이 진짜를 기다리는 '준비 중이에요'와 회복 동안도
                    // 영어 듣기다(listening 은 진짜가 열린 뒤에야 참 — 코드 검토 rev-b5a I-5)
                    disabled={
                      !speech ||
                      moving ||
                      ko.busy ||
                      koListening ||
                      koConfirm !== null ||
                      listening ||
                      confirm !== null ||
                      props.discard?.view.waiting === true ||
                      props.discard?.view.recovering === true
                    }
                    onClick={() => void koSpeak()}
                    // mx-3: '말하기' 감싸개의 고리 자리(양옆 12px)만큼 비워 '말하기'와 같은 너비 · '잘 모르겠어요'와 사이 28px(표본 — C226 보완 2 (3)).
                    // 꺼진 꼴은 공용 단추와 같은 옅은 값이고 '가' 표지도 함께 옅어진다(group-disabled — C226 보완 2 (4))
                    className={cn(
                      FOCUS_RING,
                      CHILD_SIZE.target,
                      "group mx-3 inline-flex items-center justify-center gap-3 rounded-2xl border-[3px] border-dashed border-ink bg-paper px-5 font-heading text-[22px] text-ink disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
                    )}
                  >
                    <span
                      aria-hidden
                      className="inline-flex size-8 items-center justify-center rounded-full border-2 border-ink bg-tape-3 text-lg group-disabled:border-ink-off-edge group-disabled:bg-paper group-disabled:text-ink-off"
                    >
                      {CHILD_TURN_TEXT.koMark}
                    </span>
                    {CHILD_TURN_TEXT.koAsk}
                  </button>
                ) : null}
              </div>
            );
          })()}
          <div className="flex flex-col items-start gap-2">
            {showHint ? (
              <div
                className="flex items-center gap-3"
                // 이야기 방식: 막힌 힌트 단추를 누른 것도 조용함 타이머의 입력이다(누름은 막힌 채 — 단추의 모습 · 동작은 그대로, rev-chat-w M-1).
                // 막힌 단추는 누름 처리기가 돌지 않아 그 자리의 눌림을 묶음에서 받는다
                {...(chatHint ? { onPointerDown: hintPointerDown } : {})}
              >
                <SmallButton
                  data-hint-button=""
                  // 인식 확인 중에는 힌트를 열지 않는다(한 화면 한 행동 — 화면 검토 M-4)
                  disabled={
                    hintSpent ||
                    listening ||
                    confirm !== null ||
                    moving ||
                    koBusy
                  }
                  onClick={() => {
                    props.onInput?.("hint");
                    koNoticeClear();
                    if (!chatHint) {
                      setPressed((n) => n + 1);
                      return;
                    }
                    const step = chatHintPressOf(chatRef.current);
                    chatSet(step.state);
                    if (step.fetch) chatFetch(step.fetch);
                  }}
                >
                  {CHILD_TURN_TEXT.hint}
                </SmallButton>
                {props.nudge ? (
                  <span data-hint-nudge="" className={CHILD_SIZE.guide}>
                    {CHILD_TURN_TEXT.nudge}
                  </span>
                ) : null}
              </div>
            ) : null}
            <SmallButton
              data-dont-know=""
              // 들리지 않음 뒤 한 번 반짝임(문구 없음 — 움직임 줄이기면 테만 굵게, 3.3 기기 쪽)
              {...(flashing ? { "data-flash": "" } : {})}
              className={
                flashing
                  ? "ring-4 ring-postit-talk motion-safe:animate-pulse"
                  : undefined
              }
              disabled={listening || confirm !== null || moving || koBusy}
              onClick={() => {
                props.onInput?.("dont_know");
                koNoticeClear();
                endedAt.current = performance.now();
                // 버리는 듣기: 걸린 누름 · 회복 · 다시 말할 차례를 거둔다(층이 걸린 손잡이를 끊김으로 끝낸다)
                props.discard?.dontKnow();
                send({ input: { mode: "dont_know" } });
              }}
            >
              {CHILD_TURN_TEXT.dontKnow}
            </SmallButton>
          </div>
          {/* 버리는 듣기 안내 줄: 단추 묶음 바로 아래 — 세로는 가운데, 가로는 말하기 단추 왼쪽 끝에 맞춤(M-3). 그동안 아래 알림 줄은 비운다(한 줄).
              w-0 min-w-full: 둘째 줄을 다 쓰되 동작 줄의 내용 너비에는 들지 않는다 — 가로에서 줄이 나고 질 때 단추 묶음이 좌우로 밀리지 않게(화면 판정 N-1).
              가로의 lg:-mr-4 는 동작 줄 gap-4 가 내용 너비에 더하는 사이 하나를 지운다(동작 줄이 단추 줄 너비 그대로라 lg:justify-start 로 단추 줄이 제자리다) */}
          {turnLine && !moving ? (
            <StatusLine className="w-0 min-w-full justify-center lg:-mr-4 lg:justify-start">
              {turnLine === discardLine ? (
                <span data-discard-line="">{discardLine}</span>
              ) : (
                <span
                  data-ko-line=""
                  {...(koTipLine && turnLine === KO_ASK_TIP
                    ? { "data-ko-tip": "" }
                    : {})}
                >
                  {/* 문장마다 감싸 두 문장 안내는 문장 사이에서만 줄이 바뀐다(C226 보완 2 (5) · 화면 검토 M-4) */}
                  {koSentencesOf(turnLine).map((sentence, i, all) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: 문장 차례가 곧 열쇠다
                    <Fragment key={i}>
                      <span data-ko-sentence="" className="inline-block">
                        {sentence}
                      </span>
                      {i < all.length - 1 ? " " : null}
                    </Fragment>
                  ))}
                </span>
              )}
            </StatusLine>
          ) : null}
        </div>
      </div>
      <StatusLine tone={message && !moving && !turnLine ? "error" : "info"}>
        {moving ? (
          <span data-nospeech-move="">{message}</span>
        ) : turnLine ? undefined : (
          message
        )}
      </StatusLine>
      {voiceSwitchNoteOf(message, props.voiceSwitched === true) ? (
        <SilentModeNote />
      ) : null}
    </div>
  );
}
