"use client";

// 회화 틀(plan-p13b 파일별 값 7 · 회화 plan 묶음 11 · 12, 4절 회화 세션 표 · 3.3 회화 블록 · 7절 · 8절 · 13절 C34 · C92 · C110 · C189).
// 새 꼴 카드 세션만 그린다(TalkLessonFrame — 옛 꼴 틀은 묶음 12 가 지움). 네 토막(인사 → 짧은 준비 → 대화 → 정리) → 마무리 세 장
// (closing-cards). 위 종이 띠(오늘 이야기 제목 · '회화 · n단계 · 단원 u' · 지금 토막 이름 · '말 주고받기 n'(분모 없음 — 마무리 물음 뒤 '다
// 했어요! 더 이야기하기 n / …') · '홈'), 구석 작은 '그만하기'(서버가 참여가 거의 없다고 할 때만 확인 쪽지 — 정한 것 12 · C34), 옆 칸 하나
// (오늘 이야기 목록 — 카드 todayTopicsKo), 아래 '선생님의 약속' 한 줄. 이름 자리 글은 문구 표(TEACHER_TEXT)에 세션 선생님의 한글 이름을
// 넘긴다(고르기 전 '선생님').
// 열 때 차례: 마이크를 쓸 수 없는 기기면 막힘 판(큰 '다시 해 볼래요' · 작은 '홈' — 7절 · UX3) → 1-가 하루 안전 상한이면 '[이름](이/가) 잠깐
// 쉬어요'(AiRest) → 고른 선생님이 없으면 '선생님을 골라요' → '시작!'(무음 모드 한 줄은 silent-mode-note) → 처음 마이크 안내(기기마다 한 번).
// 대화 기록 칸(TalkLog — 지금 말풍선이 맨 아래), 마무리 물음 · 마무리 제안의 두 버튼(정한 것 11), 받침의 한국어 설명(끝 줄 explanation),
// 들리지 않음 뒤 '잘 모르겠어요' 한 번 반짝임 · 막힘 화면(끝 줄 silentBlocked), 힌트 단(current · 끝 줄 hints → revealTalkLessonHint).
// 토막 넘김은 서버 화면 자료의 할 일(step)을 따른다(advanceTalkLesson). 턴 요청은 talk-stream 의 되풀이(같은 시도 id)가 stale · 끊김을 다루고,
// 그래도 안 되면 '인터넷이 끊겼어요 …' + 큰 '다시 해 볼래요'(UI · UX N-11). 선생님 말이 없는 마지막 아이 행(view.retryTurn)은 열 때 같은
// 시도 id 로 다시 보낸다(8절 · AC-15f). ①② 처음 안내는 프로필마다 한 번(noticesSeen.talk_answer_tip → markTalkNotice, R-29). 판정 · 점수 ·
// 퍼센트를 보이지 않는다(R2). 녹음 없음.
// iPad 버리는 듣기(13절 C213 · C214 · C215, spec 설계 2 · 3, plan 접점 표 '층' · '소리 끝'): speech.discard_mode 가 이 기기에서 켜지면 음성 접점을
// 버리는 듣기 층으로 감싸 선생님 목소리 감싸기 아래에 둔다(없으면 지금 객체 그대로 — AC-11). 틀은 아이 차례 · 정리에서 읽기 줄이 빈 때 소리 끝을,
// 턴을 보낸 뒤 끝 줄까지 서버 기다림을 알리고, 쉬는 안내 · 막힘 · 마무리 · 홈은 새 화면 줄보다 먼저 떠남을 보낸다(끝나는 화면은 층을 닫아 그 뒤
// 읽기가 버림을 다시 열지 않게). 버림 안 짧은 말은 시드 목록(talkShortLines)에서 자리마다 돌려 고르고, 아이 차례 칸 위에 선생님 줄 꼴로
// 보이며(1~4단계 뜻) 대화 기록 · talk_turns 에 넣지 않는다. 따라 말하기의 다시 말할 차례는 짧은 말 대신 그 들려줄 말을 읽힌다.
// AI 음성(읽어 주기 AI 음성 plan 정한 것 1 · 3 · 11 · 12 · 14 · 접점 라 · 마 · 사 · '이야기 방식과 만나는 자리', 13절 C223 · C228 · C229 · C255 ·
// C265, 묶음 마): 세션 쪽 서버 화면이 넘긴 tts 자료가 켬이고 쉬는 중이 아니며 이 기기에서 AI 음성을 쓰면(core/tts/mode ttsOnDevice — tts.mode
// non_ios 의 iOS · iPadOS WebKit 판정은 아님) 문서 단위 객체를 음성 접점에 넘기고 사슬을 음성 접점 → 버리는 듣기 층 → 준비 기다림 감싸개 →
// 선생님 감싸개로 잇는다(감싸개 하나가 수업 하나 — 만들 때 수업 상태를 비운다). 수업을 열 때 필수 목록을 미리 받고, 읽기 줄 · 따라 말하기 · 힌트 ·
// '인사 듣기'에 표지와 미리 받기를 넘긴다(보내기 전 이름 확인은 하지 않는다 — C265). 글이 온 뒤에도 그 차례의 첫
// 소리까지 '생각'과 점 셋을 잇고, talk.wait_line_seconds 가 찼는데 줄 머리 소리가 아직이면 맞장구를 앞에 끼운다. 가져오는 중 누름은 그 차례에
// 소리 줄이 있으면 들려주지 못함으로 적는다. tts 자료가 없거나(off) 켜지 않은 기기면 사슬 · 읽기 선택 칸 · 요청이 고치기 전과 같다(AC-28n).
// 이 판의 회화 화면 쓰임은 선생님 영어 하나라 그때 만든 한국어 글(한국어 도움 답의 sayKo · 뜻 줄)은 합성에 보내지 않는다(C255 보완 2).
// iPad Google 음성(iPad AI 음성 켜기 plan 묶음 사 '회화 틀 이음' 1 ~ 6 · spec 설계 1 · 6 · 7 · 9, 13절 C260 · C262 · C263): 처음 그릴 때(사슬
// 효과 안 — 그리는 때에는 되돌릴 수 없는 일을 하지 않는다) 그 세션의 '이 수업은 기기 음성' 표지를 읽고, 범위 설정(tts.mode all · iOS ·
// iPadOS WebKit · 버리는 듣기 켬)이면 '범위 설정에서 회화를 엶'을 세운다(떠날 때 지킴 조각이 새로 불러옴). 기기 음성을 부른 문서가 표지 없는
// 회화를 처음 그리거나 같은 문서에서 범위 안이었다가 아니게 되면 사슬 없이 쪽을 새로 불러온다. 수업 길이 ai(범위 안)면 문서 단위 객체 → 바꿈
// 관리자 → 음성 접점(iosAi) → 범위 안 감싸개 → 층(started 미루기) → 준비 기다림 감싸개, device(바뀐 수업)면 음성 접점 → 감싸개 → 층, 그 밖은
// 지금 그대로 짓는다. 떠나는 문서(지킴 조각이 새로 불러오기를 건 문서)에서는 AI 음성 사슬 · 미리 받기를 만들지 않는다. 서버 차례 기다림은 층과
// 바꿈 관리자에 함께 알리고, 끝 줄 close · 쉬는 안내 · 정리 · 마무리 카드로 넘어갈 때 마무리 단계를 알린다(그 뒤의 계기는 새로 불러오지 않음).
// 바꿈이 걸리면 읽기 줄을 비운다. 새로 불러온 쪽은 '시작!' 뒤 지금 수업 다시 열기가 마지막 선생님 말을 기기 음성으로 읽는다(새 화면 · 문구 없음).
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CHILD_SIZE } from "@/components/activities/common";
import {
  AREA_LABEL,
  BigButton,
  ChildScreen,
  ConfirmSheet,
  PaperBand,
  SmallButton,
  StatusLine,
} from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import { AiRest, useAiRestRetry } from "@/components/session/ai-rest";
import {
  MicBlockedPanel,
  useIpadSafari,
} from "@/components/session/mic-blocked";
import { MicNotice } from "@/components/session/mic-notice";
import {
  SOUND_TRACK_START,
  type SoundTrack,
  soundRetryStepOf,
  soundTrackOf,
} from "@/components/session/sound-retry";
import { MicReopenGuide } from "@/components/speech/mic-reopen";
import { TeacherChoice } from "@/components/teacher/teacher-choice";
import { useTeacherLayer } from "@/components/teacher/teacher-layer";
import { TeacherWindow } from "@/components/teacher/teacher-window";
import { fillName } from "@/core/ai/mask";
import {
  CHAT_QUIET_OFF,
  type ChatQuietEvent,
  type ChatQuietInput,
  type ChatQuietState,
  chatQuietDueAt,
  reduceChatQuiet,
} from "@/core/conversation/chat-quiet";
import type { ChatEndSignal } from "@/core/conversation/chat-turn-core";
import type { ChatOpen } from "@/core/conversation/chat-turn-plan";
import {
  CLIENT_LISTENS_MAX,
  type ClientListen,
  fitTalkRequestBody,
} from "@/core/conversation/client-listen";
import {
  type KoAskNotice,
  type KoCarryItem,
  type KoCarrySound,
  type KoHelpTurnEntry,
  koAnsweredOf,
  koCarrySoundsOf,
  koChildOpenOf,
  koHeardOf,
  koHelpSoundOf,
  koHelpTurnPartOf,
  koResumeOf,
  koSoundDroppedOf,
  koTaughtOf,
  koTaughtTextOf,
} from "@/core/conversation/ko-ask";
import { KO_ASK_SEGMENTS } from "@/core/conversation/ko-help";
import { koAskEndRuleOf } from "@/core/conversation/listen";
import {
  childLogEntryOf,
  koLogEntryOf,
  liveTeacherEntryOf,
  type TalkLogEntry,
  type TalkLogKoEntry,
  type TalkLogReplayItem,
  talkLogAppend,
  talkLogOf,
  talkLogWithKoOf,
} from "@/core/conversation/log";
import {
  ttsFetchPressHitchOf,
  ttsRequiredListOf,
  ttsSoundWaitOnFirstLine,
  ttsThinkingOf,
  ttsWaitCutInOf,
} from "@/core/conversation/tts-turn";
import { waitLineOf } from "@/core/conversation/wait-line";
import { TALK_LOW_BAND } from "@/core/seed/structure";
import {
  type SpeechEvent,
  type SpeechVerdict,
  speakingCounters,
  speakingCountersStart,
} from "@/core/speaking/judge";
import type { DeviceVerdict } from "@/core/speech/device";
import type { DiscardView } from "@/core/speech/discard";
import {
  type DiscardMode,
  discardOnDevice,
} from "@/core/speech/discard-settings";
import type { SpeechSettings } from "@/core/speech/listen";
import { speakHeardOutcomeOf, speakRateOf } from "@/core/speech/pace";
import { TEACHER_TEXT } from "@/core/teacher/name";
import { praiseUntilOf, teacherStateOf } from "@/core/teacher/state";
import {
  IOS_VOICE_PARAM,
  type IosSwitchWhy,
  type IosVoicePath,
  iosAudioStateOf,
  iosScopeSettingsOf,
  iosVoicePathOf,
} from "@/core/tts/ios-voice";
import { ttsOnDevice } from "@/core/tts/mode";
import type { TtsClientSettings } from "@/core/tts/settings";
import type { VoiceNoteEvent, VoiceNoteWhy } from "@/core/tts/voice-note";
import {
  markMicNoticeSeen,
  markMicUnavailable,
  micNoticeSeen,
  micUsable,
  micUsedBefore,
  readDeviceVerdict,
} from "@/lib/mic-state";
import { createBrowserSpeech } from "@/lib/speech/browser";
import {
  type DiscardLayer,
  type DiscardSoundLine,
  type DiscardSoundNeed,
  discardLayerFor,
} from "@/lib/speech/discard-layer";
import { createListenLog } from "@/lib/speech/listen-log";
import { listenPage } from "@/lib/speech/listen-page";
import { stashListens, takeStashedListens } from "@/lib/speech/listen-stash";
import { teacherSpeech } from "@/lib/speech/teacher";
import type {
  SpeakOptions,
  SpeakOutcome,
  SpeechPort,
  SpeechTraceSink,
} from "@/lib/speech/types";
import { createUnheardSender } from "@/lib/speech/unheard-send";
import { watchUnheard } from "@/lib/speech/unheard-watch";
import {
  chatExplainOfRaw,
  chatHintReplyOfRaw,
  OFFLINE_RETRIES_MAX,
  OFFLINE_RETRY_MS,
  sendTalkKoHelp,
  sendTalkLessonTurn,
  sendTalkLessonTurnRetrying,
  type TalkLeadOpenBody,
  type TalkTurnBody,
  type TalkTurnResult,
} from "@/lib/talk-stream";
import {
  deviceVoiceCalled,
  docLeaving,
  markScopeTalk,
} from "@/lib/tts/doc-marks";
import { type TtsDocument, ttsDocumentFor } from "@/lib/tts/document";
import { type TtsGatedPort, ttsGate, ttsLineFor } from "@/lib/tts/gate";
import {
  createIosSwitch,
  type IosSwitch,
  type IosSwitchState,
  iosVoicePort,
} from "@/lib/tts/ios-voice";
import { iosVoiceFlagOf } from "@/lib/tts/voice-mark";
import { holdVoiceNoter } from "@/lib/tts/voice-note";
import { cn } from "@/lib/utils";
import {
  advanceTalkLesson,
  chooseLessonMoreTalk,
  leaveTalkLesson,
  loadTalkLessonView,
  markTalkNotice,
  readTalkLessonWrap,
  revealTalkLessonHint,
  stopTalkLesson,
  talkClosingStatus,
} from "@/server/actions/conversation";
import { recheckAiRest, reportSessionMic } from "@/server/actions/session";
import type {
  ClosingStatus,
  HintView,
  LessonMoveOutcome,
  TalkLessonCurrent,
  TalkLessonPrep,
  TalkLessonView,
  WrapView,
} from "@/server/conversation";
import type {
  TalkLessonLine,
  TalkLessonNext,
} from "@/server/conversation/lesson-turn";
import type { TalkTtsView } from "@/server/tts/config";
import {
  type ChatHintFetch,
  type ChildKoAsk,
  type ChildSend,
  ChildTurn,
  childHeardOf,
  createSpeakHitchLog,
  speakHitchOf,
  type TurnDiscard,
  withSpeakHitches,
} from "./child-turn";
import { ClosingCards } from "./closing-cards";
import {
  type FollowDiscard,
  type FollowEnv,
  LessonWrapUp,
  lessonFollowSaver,
  PrepNote,
  prepNoteCardOf,
  prepWithDone,
  TalkPaper,
  TalkStart,
} from "./follow-along";
import { HintLoadingDots } from "./hint-loading-dots";
import {
  KoCarryHelp,
  KoHelpBubble,
  type KoHelpExchange,
} from "./ko-help-bubble";
import {
  keepLessonInView,
  lessonFitLandscapeOf,
  lessonFitOnlyOf,
  TALK_LOG_PIN_SLACK_PX,
  TalkLog,
  talkLogPinnedOf,
} from "./talk-log";
import {
  answerTipShownOf,
  BUBBLE_CLASS,
  BUBBLE_WIDTH,
  isKeptSoundLine,
  LESSON_BUBBLE_START,
  type LessonBubbleContent,
  type LessonBubbleLine,
  LessonToriBubble,
  lessonBubbleStep,
  lessonShownEnglishOf,
  lessonSoundsOf,
  lessonSpeakItemsOf,
  playedSoundsOf,
  type SpeakItem,
  type SpeakQueueTts,
  soundlessOf,
  useReducedMotion,
  useSpeakQueue,
  useWaitLine,
} from "./tori";

/** 화면 글(4절 회화 세션 표 · 3.3 · 7절 · C34 · 8절 · 정본 밖 문구 표). 이름 자리 글(약속 · 그만하기 확인)은 TEACHER_TEXT. */
export const TALK_TEXT = {
  home: "홈",
  stop: "그만하기",
  more: "더 이야기하기",
  levelUnit: (level: number, unit: number) =>
    `${AREA_LABEL.talk} · ${level}단계 · 단원 ${unit}`,
  /** 새 흐름 위 띠 — 분모 없음(참고 턴은 아이에게 보이지 않는다, 4절 위 띠 행 · C188 · C189). */
  talkCount: (n: number) => `말 주고받기 ${n}`,
  moreCount: (n: number, round: number) =>
    `다 했어요! 더 이야기하기 ${n} / ${round}`,
  /** 4절 옆 칸 '오늘 이야기 목록'(검토 M-3). */
  topics: "오늘 이야기 목록",
  /** C34 확인 쪽지 단추(물음 글은 TEACHER_TEXT.stopConfirm). */
  stopYes: "그만할래요",
  stopNo: "더 이야기할래요",
  offline: "인터넷이 끊겼어요. 연결되면 다시 해요",
  failed: "지금은 이야기할 수 없어요. 잠시 뒤에 다시 해 주세요",
  /** 8절 4단계부터 두 번 실패 — 'Oops' 뒤. */
  saved: "여기까지 이야기한 것은 저장했어요. 다음에 이어서 해요",
  lessons: "수업 목록",
  /** 끊김 · 실패 줄의 큰 단추(막힘 판과 같은 말 — UI · UX spec 설계 6 · N-11). */
  retry: "다시 해 볼래요",
  blocked: {
    needsMic: "마이크가 필요해요. 부모님께 말해 주세요",
    stalled: "마이크가 잘 안 돼요. 부모님께 말해 주세요",
    silent: "말소리가 잘 안 들려요. 부모님께 말해 주세요",
  },
} as const;

/** 막힘 판의 갈래. mic-reopen 은 되살림 차례의 끝('이 탭을 닫고 새로 열기' — 13절 C292 (3)). */
type Blocked = keyof typeof TALK_TEXT.blocked | "mic-reopen";

/**
 * 정리가 읽을 끝인사 고르기(순수 · 비동기 — 검토 B N-2): 끝맺음 상태를 한 번 묻고, 와 있으면 그 끝인사(closing), 아니거나 묻기가 실패하면
 * 카드 끝인사를 정리가 읽는다. bye 는 정리가 실제로 읽는 끝인사 — 실패해도 첫 장에 남긴다('읽은 것은 남김', C167 (1)).
 * 마무리 자료에 표지 farewellOnly 가 있으면(이야기 방식 · 13절 C258 FR-4) 묻지 않고 카드 끝인사다 — 끝인사가 AI 응답을 기다리지 않는다(AC-N37).
 */
export async function wrapFarewellOf(
  read: () => Promise<ClosingStatus>,
  card: { en: string; ko?: string },
  { farewellOnly = false }: { farewellOnly?: boolean } = {},
): Promise<{
  closing: { en: string; ko?: string } | undefined;
  bye: { en: string; ko?: string };
}> {
  if (farewellOnly) return { closing: undefined, bye: card };
  const status = await read().catch(() => undefined);
  const closing = status?.state === "ready" ? status.farewell : undefined;
  return { closing, bye: closing ?? card };
}

/**
 * 마무리 첫 장에 남길 끝인사 글(C167 (1) · 검토 B M-6, 순수 함수): 정리에서 읽은 끝인사(bye — 끝맺음 끝인사가 왔으면 그것, 아니면 카드
 * 끝인사)만 이름을 채워 넘긴다. 정리를 거치지 않고 첫 장만 보이는 길(목표 턴 뒤 '홈' · 열자마자 마무리)은 bye 가 없어 글을 두지 않는다.
 */
export function closingFarewellOf(
  bye: { en: string; ko?: string } | undefined,
  englishName: string,
): { en: string; ko?: string } | undefined {
  if (!bye) return undefined;
  return {
    en: fillName(bye.en, englishName),
    ...(bye.ko ? { ko: fillName(bye.ko, englishName) } : {}),
  };
}

const LESSONS_PATH = "/talk/lessons";

/** 대화 밖 큰 차례(토막 정리 · 마무리 세 장). */
type Stage = "talk" | "wrap" | "closing";

/**
 * 지금 떠나도 다시 열어 이어서 할 수 있는가(순수, 13절 C292 (3) 안내의 둘째 문장): 참여 완료 전의 대화 단계만 참이다. 마무리 물음이 나왔고 더는
 * 그 고를 차례가 아니면 답한 것(참여 완료 (1))이라 '홈'에서 수업이 닫힌다(leaveTalkLesson). 위치 자료의 closingAnswered 는 턴 끝 줄에 실리지
 * 않아 쓰지 않는다.
 */
export function lessonResumableOf(at: {
  stage: Stage;
  segment: TalkLessonView["segment"];
  closingAsked: boolean;
  choice: LessonPosition["choice"];
}): boolean {
  return (
    at.stage === "talk" &&
    at.segment !== "wrap_up" &&
    !(at.closingAsked && at.choice !== "closing")
  );
}

/** 인식 실패 셈의 상한 — 회화의 말소리 없음(C22)은 틀이 질문마다 따로 세므로 P11a 셈에는 그 상한을 두지 않는다(검토 M-6). */
export function talkCounterLimits(maxRetries: number) {
  return { maxRetries, silentItemsMax: Number.POSITIVE_INFINITY };
}

/**
 * 쉼이 풀릴 때 다시 보낼 턴을 꺼낸다(순수 — 손잡이 둘을 비움): 멈춘 턴(없으면 null)을 돌려주고, 말을 멈춘 때를 비워 그 턴의 체감 대기를
 * 재지 않는다(쉼 시간이 C125 체감 대기 칸에 들어가지 않게 — 검토 0-가 M5).
 */
export function takeRestResend<T>({
  resend,
  listenEndedAt,
}: {
  resend: { current: T | null };
  listenEndedAt: { current: number | undefined };
}): T | null {
  const body = resend.current;
  resend.current = null;
  listenEndedAt.current = undefined;
  return body;
}

/** 체감 대기(ms) = 첫 문장을 그린 때 − 아이가 말을 멈춘 때(C23 — 듣기 끝 대기 · 확인 시간 포함, 검토 M-1). 시작을 모르면 없음. */
export function perceivedWaitOf(
  endedAt: number | undefined,
  firstAt: number,
): number | undefined {
  return endedAt === undefined
    ? undefined
    : Math.max(0, Math.round(firstAt - endedAt));
}

/**
 * 선생님 창을 그리는가(선생님 화면 plan 값 13 · 4절 '처음 회화' · '회화 마무리 — 초상만'): 고른 선생님이 있고 막힘 · 쉼 · 마무리 세 장이
 * 아닐 때. 고르는 화면에는 없고 '시작!' 화면 · 처음 마이크 안내 · 토막 · 정리에는 있다.
 */
export function teacherWindowShown(s: {
  hasTeacher: boolean;
  blocked: boolean;
  resting: boolean;
  stage: Stage;
}): boolean {
  return s.hasTeacher && !s.blocked && !s.resting && s.stage !== "closing";
}

/** 목표 턴 칭찬(4절 '선생님 창' 칭찬 행 · R2): 목표 턴이 이번 턴 끝 줄에서 처음 참이 됐는가(이미 닿은 뒤 · 닿기 전은 아님). */
export function targetReachedNow(before: boolean, after: boolean): boolean {
  return !before && after;
}

/** 끊김 · 실패 줄(다시 부를 일이 있으면 큰 '다시 해 볼래요' — 검토 I-1 · M-11 · UI · UX N-11, 같은 시도 id 로 같은 턴). */
export function TroubleLine({
  phase,
  retry,
}: {
  phase: "offline" | "failed";
  retry: (() => void) | null;
}) {
  return (
    <div className="flex flex-col items-center gap-4">
      <StatusLine tone="error">
        {phase === "offline" ? TALK_TEXT.offline : TALK_TEXT.failed}
      </StatusLine>
      {retry ? (
        <BigButton
          data-talk-retry=""
          data-button-size="big"
          onClick={() => retry()}
        >
          {TALK_TEXT.retry}
        </BigButton>
      ) : null}
    </div>
  );
}

// ── 새 흐름(새 꼴 카드 세션 — 회화 plan 묶음 11, 정본 3.3 회화 블록 · 4절 회화 세션 표) ─────────────

/** 위 띠 토막 이름(4절 위 띠 행 — 인사 · 짧은 준비 · 대화 · 정리, 더 이야기하기도 대화). */
const LESSON_SEGMENT_LABEL = {
  greeting: "인사",
  prep: "짧은 준비",
  talk: "대화",
  more_talk: "대화",
  wrap_up: "정리",
} as const satisfies Record<TalkLessonView["segment"], string>;

export function lessonSegmentLabelOf(
  segment: TalkLessonView["segment"],
): string {
  return LESSON_SEGMENT_LABEL[segment];
}

type LessonPosition = TalkLessonView["position"];
/** 토막 넘김 · '더 이야기하기' · 다시 읽은 자료에서 화면에 둘 칸(LessonMoveOutcome 의 ok 갈래 · TalkLessonView 가 함께 갖는 꼴). */
type LessonMoveFields = {
  segment: TalkLessonView["segment"];
  step: TalkLessonView["step"];
  position: LessonPosition;
  current: TalkLessonCurrent | null;
  prep: TalkLessonPrep | null;
};

/**
 * 새 흐름 위 띠(순수 함수, 4절 위 띠 행 · C188 · C189): 토막 이름과 '말 주고받기 n'(분모 없음). 마무리 물음 뒤에는 '다 했어요! 더 이야기하기
 * n / talk.more_talk_round_turns'(C30). 셈은 인사 · 대화 · 더 이야기하기에서만 보이고, 짧은 준비(인사 뒤 · 대화 중) · 정리 · 마무리에서는 숨긴다
 * (자리는 부르는 쪽이 늘 잡는다 — 띠가 흔들리지 않게).
 */
export function lessonBandOf({
  stage,
  segment,
  inPrep,
  position,
  moreRoundTurns,
}: {
  stage: Stage;
  segment: TalkLessonView["segment"];
  /** 짧은 준비 쪽지를 보이는 중(대화 중 연 준비 포함). */
  inPrep: boolean;
  position: Pick<LessonPosition, "talkCount" | "closingAsked" | "moreInRound">;
  moreRoundTurns: number;
}): { segment: string | undefined; countShown: boolean; counter: string } {
  const counter = position.closingAsked
    ? TALK_TEXT.moreCount(position.moreInRound, moreRoundTurns)
    : TALK_TEXT.talkCount(position.talkCount);
  if (stage === "closing")
    return { segment: undefined, countShown: false, counter };
  if (stage === "wrap")
    return {
      segment: LESSON_SEGMENT_LABEL.wrap_up,
      countShown: false,
      counter,
    };
  if (inPrep || segment === "prep")
    return { segment: LESSON_SEGMENT_LABEL.prep, countShown: false, counter };
  return {
    segment: LESSON_SEGMENT_LABEL[segment],
    countShown:
      segment === "greeting" || segment === "talk" || segment === "more_talk",
    counter,
  };
}

/**
 * 마지막 선생님 행 → 말풍선(순수 함수, 이어 하기 · 토막 넘김 · '더 이야기하기' 뒤 — AI 없음, AC-15f). 차례는 턴 길과 같다(묶음 8 '붙일 줄
 * 규칙'): AI 글 → 뜻 → 소리 줄(따라 할 말 · 선택지) → 받침의 답 소리 → 앱이 붙인 화면 글(카드 질문 · 마무리 물음 · 4단계부터 답 글). 소리 줄은
 * move.sound 에만 있고, 말풍선이 글과 듣기 단추로 함께 보인다(13절 C272).
 */
export function lessonBubbleOf(
  current: TalkLessonCurrent | null,
): LessonBubbleContent {
  if (!current) return { lines: [], done: true };
  const own = current.lines.filter((l) => !l.app);
  // 글 사이에서 읽은 소리 줄(서버가 행의 소리 줄 자리 at 을 실은 줄 — 두 새 방식, 13절 C241 보완 7): 행 글 한 줄을 그 자리에서 나눠 앞 글 →
  // 소리 줄 → 뒤 글 차례로 둔다(말풍선을 누르면 이 차례로 다시 읽는다). 단추 자리는 말풍선이 정한다(글 뒤 그대로)
  const text = own.length === 1 ? (own[0]?.en ?? "") : null;
  const placed =
    text === null
      ? []
      : (current.leadSound ?? [])
          .filter(
            (l) =>
              l.at !== undefined &&
              l.at <= text.length &&
              text.slice(l.at).trim() !== "",
          )
          .sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const lines: LessonBubbleLine[] = [];
  if (text !== null && placed.length > 0) {
    let prev = 0;
    for (const { at, ...line } of placed) {
      const chunk = text.slice(prev, at).trim();
      if (chunk !== "") lines.push({ t: "s", en: chunk });
      lines.push(line);
      prev = at ?? prev;
    }
    const last = text.slice(prev).trim();
    if (last !== "") lines.push({ t: "s", en: last });
  } else lines.push(...own.map((l) => ({ t: "s" as const, en: l.en })));
  const sound = current.sound;
  // 새 엔진 행은 서버가 행에서 다시 만든 소리 줄(고르기 물음 ask · 되묻는 차례의 kept 표지 — 실시간 길과 같은 줄, 묶음 S5)
  if (current.leadSound)
    for (const line of current.leadSound) {
      if (placed.includes(line)) continue;
      const { at: _at, ...rest } = line;
      lines.push(rest);
    }
  else {
    if (sound?.model)
      lines.push({ t: "sound", kind: "model", say: sound.model });
    if (sound?.choices)
      lines.push({ t: "sound", kind: "choices", answers: sound.choices });
    if (sound?.answer)
      lines.push({ t: "sound", kind: "answer", say: sound.answer });
  }
  for (const l of current.lines)
    if (l.app)
      lines.push({
        t: "add",
        kind: "question",
        en: l.en,
        ...(l.ko ? { ko: l.ko } : {}),
      });
  const ko = current.lines
    .flatMap((l) => (!l.app && l.ko ? [l.ko] : []))
    .join(" ");
  return { lines, ...(ko ? { ko } : {}), done: true };
}

/** 선생님 말을 다 받고 글이 흐른 뒤 할 일. reload 는 화면 자료를 다시 읽어 서버의 할 일(step)을 따른다. */
export type LessonAfter =
  | { kind: "child" }
  | { kind: "choice" }
  | { kind: "advance"; to: "prep" | "talk" }
  | { kind: "prep" }
  | { kind: "reload" }
  | { kind: "retry" }
  | { kind: "wrap" };

/** 화면 자료 · 액션 결과의 할 일(step) → 틀의 할 일(순수 함수). 선생님 고르기 전은 틀이 고르는 화면을 그리므로 아이 차례로 둔다. */
export function lessonAfterOf(step: TalkLessonView["step"]): LessonAfter {
  switch (step.kind) {
    case "advance":
      return { kind: "advance", to: step.to };
    case "prep":
      return { kind: "prep" };
    case "choice":
      return { kind: "choice" };
    case "retry":
      return { kind: "retry" };
    case "closed":
      return { kind: "wrap" };
    default:
      return { kind: "child" };
  }
}

/**
 * 턴 끝 줄 → 틀의 할 일(순수 함수): 고르기(마무리 물음 · 마무리 제안)면 두 버튼, 대화 중 연 짧은 준비 · 대화 첫 질문 차례 · 인사 끝이면 화면
 * 자료를 다시 읽는다(쪽지 낱말 · 짧은 준비로 갈지는 서버가 안다 — 턴 길은 그 차례를 받지 않는다, 묶음 8 보고), 아니면 아이 차례.
 */
export function lessonAfterEndOf(
  n: Pick<
    TalkLessonNext,
    "choice" | "prep" | "firstQuestionDue" | "segment" | "greetingDone"
  >,
  /**
   * 이야기 방식 끝 줄 신호(칸이 있으면 이야기 방식 — 비어 있어도). 이야기 방식은 대화 첫 질문 차례 값으로 아이 차례를 막지 않는다(짧은 준비가 없는
   * 수업에서 그 값이 계속 참으로 남음 — 서버 턴 길 검토 rev-chat-s1 6절 W 3). 기존 두 방식은 칸이 없어 지금 그대로다.
   */
  chat?: ChatEndSignal,
): LessonAfter {
  if (n.choice) return { kind: "choice" };
  if (
    n.prep ||
    (n.firstQuestionDue && chat === undefined) ||
    (n.segment === "greeting" && n.greetingDone)
  )
    return { kind: "reload" };
  return { kind: "child" };
}

/**
 * 토막 넘김 · '더 이야기하기' 결과를 어떻게 둘까(순수 함수, 묶음 S3 — 'Claude 주도' spec 설계 3 · 13절 C241): 새 엔진 신호(leadTurn)가 없으면
 * 지금처럼 화면에 둔다(move). 있으면 서버가 선생님 행을 붙이지 않았으니 아이 말 없는 턴 요청으로 그 입구를 부른다(lead). 같은 입구를 이미
 * 보내는 중이면(연타로 액션이 두 번 돌아옴) 아무것도 하지 않는다(skip — 같은 요청을 두 번 보내지 않는다).
 */
export function lessonMoveActionOf(
  out: { leadTurn?: LeadOpen | undefined },
  sending: LeadOpen | null,
): { kind: "move" } | { kind: "lead"; open: LeadOpen } | { kind: "skip" } {
  const open = out.leadTurn;
  if (open === undefined) return { kind: "move" };
  return open === sending ? { kind: "skip" } : { kind: "lead", open };
}

/**
 * 아이 말 없는 요청의 입구(서버 chat-turn-plan CHAT_OPENS 와 같은 값): 새 엔진의 start · more 와 이야기 방식의 quiet(조용함) · back(짧은 준비 뒤
 * 돌아옴, 보완 4 (5)). 기존 두 방식에는 back · quiet 이 오지 않는다.
 */
type LeadOpen = ChatOpen;

// ── 이야기 방식 화면(회화 대화 구조 R plan 묶음 W — spec 설계 6 · 7 · 11, 보완 4 (4) · (9) · (11)) ──

/** 이야기 방식 아이 차례 하나: 차례 열쇠(선생님 행 번호로 만듦 — 다시 그려도 같고 차례마다 다름)와 그 끝 줄 신호. */
export type ChatTurn = { key: string; signal: ChatEndSignal };

/** 끝 줄 신호 → 이야기 방식 차례(순수). 신호가 없으면(기존 두 방식) 없음 — 그 차례에는 타이머 · 힌트 호출 · 설명 · 후보 수가 없다. */
export function chatTurnOf(
  sessionId: string,
  turnNo: number,
  signal: ChatEndSignal | undefined,
): ChatTurn | null {
  return signal === undefined
    ? null
    : { key: `${sessionId}:${turnNo}`, signal };
}

/**
 * 아이 차례가 열릴 때 조용함 타이머에 넣을 사건(순수, P6 보고의 화면 계약): 열림 한 번(끝 줄을 받은 때 — 설명 기다림 상한의 기준), 쪽이 이미
 * 가려져 있으면 곧바로 가림, '그만하기' 요청이 나가 있거나 확인 쪽지가 떠 있으면 곧바로 그만하기 입력, 대화 기록 칸이 맨 아래를 떠나 있으면
 * 곧바로 떠남(C243 보완 7 (7)), 읽는 중이 아니면(열림 전에 읽기가 끝남) 열림 바로 뒤에 읽기 끝. 차례가 없으면(신호 없음) 아무 사건도 없다.
 */
export function chatOpenEventsOf({
  turn,
  now,
  hidden,
  stopping,
  reading,
  logAway = false,
}: {
  turn: ChatTurn | null;
  now: number;
  hidden: boolean;
  stopping: boolean;
  reading: boolean;
  /** 대화 기록 칸이 맨 아래를 떠나 있는가(기록 칸이 알린 '맨 아래에 붙어 있음'의 반대). */
  logAway?: boolean;
}): ChatQuietEvent[] {
  if (turn === null) return [];
  const events: ChatQuietEvent[] = [
    {
      type: "open",
      now,
      turnKey: turn.key,
      signal: {
        ...(turn.signal.quietSeconds === undefined
          ? {}
          : { quietSeconds: turn.signal.quietSeconds }),
        ...(turn.signal.explainWait === undefined
          ? {}
          : { explainWait: turn.signal.explainWait }),
      },
    },
  ];
  if (hidden) events.push({ type: "hidden", now });
  if (stopping) events.push({ type: "input", now, input: "stop" });
  if (logAway) events.push({ type: "log-away", now });
  if (!reading) events.push({ type: "read-end", now });
  return events;
}

/**
 * 조용함 요청 뒤 지금 말풍선 아래 기다림 칸의 시작 때(순수, 13절 C243 보완 7 (3) · 정본 03 4절 97줄): 조용함 요청을 보내고 선생님 첫 줄을 아직
 * 받지 않은 동안만 그 기다림의 시작 때(선생님 생각 표시와 같은 때)이고, 그 밖에는 없음. 첫 줄 · 요청 실패에서 둘 다 내려가 칸이 지워진다.
 */
export function chatQuietWaitOf({
  quietWaiting,
  waitingSince,
}: {
  quietWaiting: boolean;
  waitingSince: number | null;
}): number | null {
  return quietWaiting ? waitingSince : null;
}

/**
 * 막힌 뒤 설명의 한 줄 자리를 잡을까(순수, 13절 C243 보완 7 (4)): 끝 줄에 설명 기다림 칸이 있는 차례이고 그 차례의 말풍선이 끝 줄까지 받았을 때
 * (새 선생님 차례가 흐르는 동안에는 앞 차례의 신호로 잡지 않음). 기존 두 방식(신호 없음)은 잡지 않는다.
 */
export function chatExplainSlotOf({
  turn,
  done,
}: {
  turn: ChatTurn | null;
  done: boolean;
}): boolean {
  return done && turn !== null && turn.signal.explainWait !== undefined;
}

/** 사건 하나를 넣은 상태와 이 걸음에서 조용함 요청을 보낼지(순수 — 상태가 sent 로 바뀐 걸음에서 한 번). */
export function chatQuietStepOf(
  state: ChatQuietState,
  event: ChatQuietEvent,
): { state: ChatQuietState; send: boolean } {
  const next = reduceChatQuiet(state, event);
  return { state: next, send: next.phase === "sent" && state.phase !== "sent" };
}

/**
 * 조용함 요청이 끝난 꼴 → 화면이 할 일(순수, V 검토 6절 · spec 설계 6): 줄을 하나도 받기 전에 거절(stale — 상한 등) · 끊김 · 오류 · 쉼으로
 * 끝나면 서버 기다림을 내리고 아이 차례를 다시 연다(reopen — 열림은 다시 넣지 않음). 선생님 줄을 받은 뒤 끊겼으면 지금의 끊김 · 실패 길(trouble),
 * 끝 줄을 받았거나 화면이 끊었으면 할 일 없음.
 */
export function chatQuietFailOf({
  result,
  lines,
}: {
  result: TalkTurnResult | "error" | "resting";
  lines: number;
}): "reopen" | "resume" | "trouble" | "none" {
  if (result === "done" || result === "aborted") return "none";
  // 연결 끊김은 다시 보내지 않고 이어 하기로 받는다(조용함 요청은 시도 id 가 없어 서버가 새 조용함 차례로 받음 — rev-chat-s1 6절 W 2)
  if (result === "offline") return "resume";
  return lines === 0 ? "reopen" : "trouble";
}

/**
 * 끊긴 조용함 요청의 이어 하기(순수, rev-chat-s1 6절 W 2): 다시 읽은 화면 자료가 그대로면(같은 선생님 행 · 끊긴 조용함 행 없음 — 서버가 받지 않음)
 * 아이 차례를 다시 연다. 새 선생님 행이 있거나(서버가 끝냄 — 아이가 듣지 못한 말을 보임) 끊긴 조용함 행이 있으면(서버가 그 행으로 이어 부름) 판을
 * 다시 읽어 이어 하기 길로 연다(refresh — 판이 바뀌어 틀이 새로 그려짐). 자료를 못 읽으면 줄을 받기 전이면 다시 열고, 받은 뒤면 끊김 줄(다시 해 볼래요
 * = 이 이어 하기)이다.
 */
export function chatQuietResumeOf({
  fresh,
  turnNo,
  lines,
}: {
  fresh:
    | { retryLead: "quiet" | null; current: { turnNo: number } | null }
    | undefined;
  /** 조용함 요청을 보낸 차례의 선생님 행 번호. */
  turnNo: number;
  lines: number;
}): "reopen" | "refresh" | "trouble" {
  if (fresh === undefined) return lines === 0 ? "reopen" : "trouble";
  if (fresh.retryLead === "quiet") return "refresh";
  return (fresh.current?.turnNo ?? 0) === turnNo ? "reopen" : "refresh";
}

/** 아이 말 없는 턴 요청 본문(순수 함수, 묶음 S3 — 서버 turn.ts 의 아이 말 없는 요청 꼴: 수업 id 와 입구 하나). */
export function leadOpenBodyOf(
  sessionId: string,
  open: LeadOpen,
): TalkLeadOpenBody {
  return { sessionId, lead: open };
}

/** 턴 요청을 처음 보내는가(아이 말 · 새 엔진 신호) · 다시 보내는가(다시 해 보기 · 연결이 돌아옴 · 쉬는 중이 풀림). */
export type SubmitSend = "first" | "again";

/**
 * 턴 요청을 보낼 때의 갈림(순수 함수, 묶음 S3 고침 1 — 검토 rev-s3 M-1 · M-4): 아이 말 요청은 지금처럼 늘 읽기 줄을 끊고 체감 대기를 잰다.
 * 아이 말 없는 요청(새 엔진 입구 start · more)은 아이가 말을 멈춘 때가 없어 체감 대기를 재지 않고(앞 차례에 잰 값은 다음 아이 말이 그대로
 * 싣는다), 신호를 받아 처음 보낼 때만 앞 말풍선(인사 끝 · 마무리 물음)을 읽는 중일 수 있어 끊지 않는다. 다시 보낼 때는 실패한 시도에서
 * 흘러온 문장을 두 번 듣지 않게 끊는다.
 */
export function submitPlanOf(
  body: TalkTurnBody | TalkLeadOpenBody,
  send: SubmitSend,
): { cancelReading: boolean; measurePerceived: boolean } {
  const childTurn = !("lead" in body);
  return {
    cancelReading: childTurn || send === "again",
    measurePerceived: childTurn,
  };
}

/**
 * 닫는 줄을 받은 화면의 처리(순수 함수, 묶음 S3 고침 1): 쉬는 중으로 닫혔고 정리 줄이 있으면(참여 완료 뒤 — 아이 차례 길 · '더 이야기하기'
 * 입구 모두) 정리로, 아니면 끝인사와 '수업 목록'이다. 표지 farewellOnly 가 있는 쉬는 중 닫기(이야기 방식 · 13절 C258 FR-5)는 정리 줄이 없어도
 * 정리(끝인사부터)로 간다 — 화면은 방식을 읽지 않고 표지만 읽는다(plan 접점 사).
 */
export function lessonCloseActionOf(
  line: Extract<TalkLessonLine, { t: "close" }>,
): "wrap" | "closed" {
  return line.reason === "resting" &&
    (line.farewellOnly === true || (line.lines?.length ?? 0) > 0)
    ? "wrap"
    : "closed";
}

/**
 * 마무리 자료를 받은 때 버리는 듣기 층을 곧바로 닫는가(순수 함수, 13절 C258 보완 2 (4) · FR-12): 표지 farewellOnly 가 있으면 서버가 수업을
 * 닫은 뒤라 끝인사 앞에 닫는다 — 닫힌 층은 끝인사 읽기를 음성 접점에 그대로 넘기므로 끝인사 동안 버림이 다시 열리지 않는다. 표지가 없으면
 * 지금처럼 정리 끝(onDone)에서 닫는다(정리 따라 말하기는 떠남이 아님).
 */
export function wrapClosesLayerOf(wrap: WrapView): boolean {
  return wrap.farewellOnly === true;
}

/**
 * 쉬는 중 닫는 줄을 받은 그 자리에서 버리는 듣기 층을 닫는가(순수 함수, 13절 C258 보완 2 (4) '쉬는 중 닫는 줄을 받은 때' · 묶음 C 고침 1 · 검토 M1):
 * 표지 farewellOnly 가 있고 정리(끝인사부터)로 가는 줄이면 참 — 마무리 자료를 읽으러 가기 전에 닫아 그 응답을 기다리는 사이 버림이 다시 열리지
 * 않게 한다. 표지가 없는 줄(기존 방식의 정리 줄 · 안전 닫기)은 거짓으로 지금 길 그대로다.
 */
export function restCloseClosesLayerOf(
  line: Extract<TalkLessonLine, { t: "close" }>,
): boolean {
  return line.farewellOnly === true && lessonCloseActionOf(line) === "wrap";
}

/** 닫힌 채 열 때의 단계(순수 함수, plan 어긋남 9): 표지 farewellOnly 가 있으면 끝인사부터(정리 단계), 없으면 지금처럼 마무리 첫 장. */
export function closedWrapStageOf(wrap: WrapView): "wrap" | "closing" {
  return wrap.farewellOnly === true ? "wrap" : "closing";
}

/**
 * 끝 줄까지 받고 글이 다 흘렀는가 — 턴 뒤 할 일(lessonAfterOf · lessonAfterEndOf)을 열 때(순수 함수, C166 R1 · U5-1 · 검토 A M-1). 읽어 주기
 * 끝은 기다리지 않는다(읽는 동안 말하기 단추가 열리고 누르면 읽기를 멈춘다, 7절 C53 (2)). 같은 말풍선에 줄을 이어 붙이는 중이면(흐른 줄 수가
 * 보일 줄 수보다 적으면) 그 줄까지 흐른 뒤다.
 */
export function lessonTurnReadyOf(s: {
  opening: boolean;
  phase: string;
  bubbleDone: boolean;
  typedDone: boolean;
  typedLines: number;
  shownLines: number;
}): boolean {
  return (
    !s.opening &&
    s.phase === "tori" &&
    s.bubbleDone &&
    s.typedDone &&
    s.typedLines >= s.shownLines
  );
}

/** 마무리 물음 · 마무리 제안 뒤 두 버튼(정한 것 11 — 앱 고정 대사는 붙이지 않음, 말로 답해도 된다). 꼴은 UI · UX 묶음 6 이 입힌다. */
export function LessonChoice({
  busy,
  onMore,
  onStop,
}: {
  busy: boolean;
  onMore: () => void;
  onStop: () => void;
}) {
  return (
    <div
      data-talk-choice=""
      className="flex flex-wrap items-center justify-center gap-4"
    >
      <BigButton disabled={busy} onClick={onMore}>
        {TALK_TEXT.more}
      </BigButton>
      <SmallButton disabled={busy} onClick={onStop}>
        {TALK_TEXT.stop}
      </SmallButton>
    </div>
  );
}

/** 고르기 차례에 말로도 답할 수 있나(02-2 295줄 · 정한 것 11): 마무리 제안이면 두 버튼과 함께 말하기, 마무리 물음(294줄)은 두 버튼만. */
export function lessonChoiceSpeechOf(
  choice: LessonPosition["choice"],
): boolean {
  return choice === "suggestion";
}

// 으뜸 단추 줄을 보는 창 안으로 옮기는 넘김 · 세로 기록 칸의 높이 맞춤은 기록 칸 조각에 둔다(실제 브라우저 점검 틀이 이 큰 조각 없이 묶게, S5 fix 7)
export { KEEP_IN_VIEW_MARGIN_PX, keepInViewScrollOf } from "./talk-log";

/**
 * 으뜸 단추 줄을 보는 창 안에 둘 차례인가(순수, 화면 검토 I-2): 대화 기록 칸 화면의 아이 차례(말하기) · 고르기 차례(마무리 차례의 두 단추 —
 * 마무리 제안이면 말하기도) · 정리 화면(정리의 말하기). 짧은 준비 쪽지 · 선생님 차례 · 쉼 · 닫힘은 아니다(쪽을 움직이지 않는다).
 */
export function lessonKeepInViewOf({
  wrapShown,
  inPrep,
  phase,
}: {
  wrapShown: boolean;
  inPrep: boolean;
  phase: string;
}): boolean {
  if (wrapShown) return true;
  // 한국어 처리 중(ko_help)도 아이 차례 조각이 그대로 보이는 차례다(한국어로 묻는 수업에만 있는 차례 — b5-fix1)
  return (
    !inPrep && (phase === "child" || phase === "choice" || phase === "ko_help")
  );
}

/**
 * 말풍선 전체의 읽기 차례(소리 줄 항목에 줄 차례를 싣는다 — 들려줬는지 되찾기, playedSoundsOf). 되묻는 차례에 그대로 둔 앞 차례의 소리 줄
 * (isKeptSoundLine)은 저절로 읽지 않고 말풍선 다시 읽기에도 넣지 않는다(정본 03 4절 98줄 '선생님 말만' · 화면 검토 I-1 — 단추를 눌러야 들림).
 */
export function lessonSpokenItemsOf(
  content: Pick<LessonBubbleContent, "lines">,
  level: number,
): SpeakItem[] {
  return content.lines.flatMap((l, i) =>
    isKeptSoundLine(l) ? [] : lessonSpeakItemsOf(l, level, i),
  );
}

/** 읽은 항목이 들려준 소리 줄이면 그 줄 차례(07절 34줄 — 들려주지 못함 · 읽지 않음은 들은 도움이 아니다). 아니면 null. */
export function lessonPlayedLineOf(
  item: SpeakItem,
  outcome: SpeakOutcome,
): number | null {
  if (item.w !== "sound" || item.line === undefined) return null;
  if (outcome.kind === "skipped") return null;
  return speakHeardOutcomeOf(outcome) === "not_played" ? null : item.line;
}

/** '소리가 안 나와서 글로 봐요' 세션 셈(07절 34줄 · 묶음 10 fix 1 soundlessOf): 들려주지 못한 선생님 글 말마다 하나 · 그때. 아니면 그대로. */
export function soundlessStepOf(
  state: { at: number | null; count: number },
  item: SpeakItem,
  outcome: SpeakOutcome,
  now: number,
): { at: number | null; count: number } {
  return soundlessOf(item, outcome)
    ? { at: now, count: state.count + 1 }
    : state;
}

/** 낱말 하나가 오늘 쓸 말인가(대소문자 · 끝 s · es 를 본다 — 원형 표는 화면 자료에 없어 근사, 보고 우려). */
/** 단원 단어마다 맞출 꼴(소문자): 원형 · 끝 s · es, 그리고 그 단어의 꼴 목록(vocab forms — ate · went · came, 묶음 11 재검토 N-4 (나)). */
function surfaceFormsOf(
  words: readonly string[],
  lemmaEntries: readonly { word: string; forms: readonly string[] }[],
): Set<string> {
  const out = new Set<string>();
  for (const w of words) {
    const word = w.toLowerCase();
    out.add(word);
    out.add(`${word}s`);
    out.add(`${word}es`);
    for (const e of lemmaEntries)
      if (e.word.toLowerCase() === word)
        for (const f of e.forms) out.add(f.toLowerCase());
  }
  return out;
}

/**
 * 정리에서 반짝일 기록 줄(03절 92줄): 아이가 말한 인식 글 가운데 오늘 쓸 말이 든 것(선생님 말 · '잘 모르겠어요' · '못 들었어요'는 아님).
 * 낱말 맞춤은 원형 · 끝 s · es 와 화면 자료의 꼴 목록(lemmaEntries)이다.
 */
export function wrapShineTextsOf(
  entries: readonly TalkLogEntry[],
  words: readonly string[],
  lemmaEntries: readonly { word: string; forms: readonly string[] }[] = [],
): string[] {
  if (words.length === 0) return [];
  const forms = surfaceFormsOf(words, lemmaEntries);
  return entries.flatMap((e) => {
    if (e.who !== "child" || e.said.kind !== "speech") return [];
    const tokens = e.said.text.toLowerCase().match(/[a-z']+/g) ?? [];
    return tokens.some((t) => forms.has(t)) ? [e.said.text] : [];
  });
}

/** 정리 반짝임 줄의 멈춘 강조(움직임 줄이기에서도 보임 — '잘 모르겠어요' 반짝임과 같은 테두리, 꼴은 UI · UX 묶음 6). */
const WRAP_SHINE_CLASS = ["ring-4", "ring-postit-talk"] as const;
/** 반짝임 한 바퀴(움직임을 허용한 기기만). */
const WRAP_SHINE_PULSE = "motion-safe:animate-pulse";
/** 반짝이는 줄의 멈춘 강조 테 두께(px, 화면 꼴 값 — WRAP_SHINE_CLASS 의 ring-4). 줄이 칸 안에 '온전히' 드는지는 테까지 넣어 센다. */
export const WRAP_SHINE_RING_PX = 4;

/**
 * 정리가 열릴 때 정리 칸의 넘김 자리(순수, 13절 C241 보완 8 · 정본 03 4절 92줄 '반짝인다'): 마지막 반짝이는 줄이 맨 아래에 붙은 칸 안에 이미 온전히
 * 들면 null(지금처럼 맨 아래). 아니면 그 줄이 칸 안에 온전히 드는 자리 가운데 맨 아래에서 가장 가까운 자리 — 줄은 맨 아래 자리보다 위에 있으므로
 * 줄의 위 끝이 칸 위 끝에 닿는 자리이고(그 아래로 뒤의 대화가 이어 보임), 줄이 칸보다 높아도 같은 자리다(줄의 첫머리가 보임). 길이는 칸 안 내용
 * 위 끝에서 잰 px 이고, 줄의 위아래는 강조 테까지 넣은 값이다.
 */
export function wrapShineScrollOf({
  lineTop,
  lineBottom,
  clientHeight,
  scrollHeight,
}: {
  lineTop: number;
  lineBottom: number;
  clientHeight: number;
  scrollHeight: number;
}): number | null {
  const bottom = Math.max(0, scrollHeight - clientHeight);
  if (lineTop >= bottom && lineBottom <= bottom + clientHeight) return null;
  return Math.max(0, Math.min(bottom, lineTop));
}

/** 정리 칸 안에서 줄의 자리(칸 안 내용 위 끝에서 잰 px, 강조 테까지)와 칸의 크기(wrapShineScrollOf 의 입력). */
function wrapShineGeometryOf(log: HTMLElement, line: Element) {
  const box = log.getBoundingClientRect();
  const rect = line.getBoundingClientRect();
  const top = rect.top - box.top - log.clientTop + log.scrollTop;
  return {
    lineTop: top - WRAP_SHINE_RING_PX,
    lineBottom: top + rect.height + WRAP_SHINE_RING_PX,
    clientHeight: log.clientHeight,
    scrollHeight: log.scrollHeight,
  };
}

/**
 * 정리 화면의 대화 기록 칸(03절 92줄 — 동작만, 꼴은 UI · UX 묶음 6): 기록을 다시 보이고, 오늘 쓸 말이 든 아이 말 줄(꼴 목록 포함)에 표지
 * data-wrap-shine 과 멈춘 강조를 달고, 움직임을 허용한 기기는 한 번 반짝인다(애니메이션 한 바퀴 뒤 반짝임만 꺼짐 — 움직임 줄이기에서도 강조는
 * 보인다, 묶음 11 재검토 N-4). 기록 칸 조각(묶음 10 talk-log)에 줄 표지 속성이 없어 그린 뒤 그 줄을 찾아 단다.
 */
function WrapLog({
  entries,
  words,
  lemmaEntries,
  englishName,
  teacherName,
  listening,
  onReplay,
}: {
  entries: readonly TalkLogEntry[];
  words: readonly string[];
  lemmaEntries: readonly { word: string; forms: readonly string[] }[];
  englishName: string;
  teacherName?: string | undefined;
  listening: boolean;
  onReplay: (items: TalkLogReplayItem[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  /**
   * 정리 칸을 둘 자리(13절 C241 보완 8): 'shine' 은 아이가 칸을 넘기기 전(마지막 반짝이는 줄이 드는 자리 — wrapShineScrollOf, 칸 크기가 바뀌면 같은
   * 규칙으로 다시 셈), 숫자는 아이가 손으로 넘겨 둔 자리, 'free' 는 아이가 맨 아래까지 넘긴 뒤(기록 칸의 맨 아래 붙음 그대로).
   */
  const rest = useRef<"shine" | number | "free">("shine");
  /** 정리가 열린 뒤 아이가 칸에 손 · 휠 · 키를 댔는가(그 뒤의 넘김만 아이의 넘김으로 센다). */
  const touched = useRef(false);
  const shine = useMemo(
    () => wrapShineTextsOf(entries, words, lemmaEntries),
    [entries, words, lemmaEntries],
  );
  useEffect(() => {
    const el = box.current;
    if (!el || shine.length === 0) return;
    const marked: Element[] = [];
    for (const said of el.querySelectorAll('[data-child-said="speech"]')) {
      if (!shine.includes(said.textContent?.trim() ?? "")) continue;
      said.setAttribute("data-wrap-shine", "");
      said.classList.add(...WRAP_SHINE_CLASS, WRAP_SHINE_PULSE);
      marked.push(said);
      // 한 번만 반짝인다(한 바퀴가 끝나면 반짝임만 끔 — 멈춘 강조는 남고, 움직임 줄이기면 반짝임 없이 강조만)
      said.addEventListener(
        "animationiteration",
        () => said.classList.remove(WRAP_SHINE_PULSE),
        { once: true },
      );
    }
    const unmark = () => {
      for (const said of marked)
        said.classList.remove(...WRAP_SHINE_CLASS, WRAP_SHINE_PULSE);
    };
    // 정리가 열릴 때 정리 칸을 마지막 반짝이는 줄이 온전히 드는 가장 가까운 자리로 움직임 없이 넘긴다(13절 C241 보완 8 — 정리 칸 안에서만, 쪽은
    // 넘기지 않음). 기록 칸(TalkLog)은 크기가 바뀔 때마다 맨 아래에 붙어 있으면 맨 아래로 맞추므로(그 크기 알림은 이 효과보다 먼저 만든 것이라 먼저
    // 돈다), 같은 그림 안에서 이 자리를 다시 둔다. 아이가 손으로 넘긴 자리는 끌어오지 않고, 맨 아래까지 넘기면 기록 칸의 맨 아래 붙음에 맡긴다.
    const log = el.querySelector<HTMLElement>("[data-talk-log]");
    const line = marked.at(-1);
    if (!log || !line) return unmark;
    const near = (a: number, b: number) =>
      Math.abs(a - b) <= TALK_LOG_PIN_SLACK_PX;
    const expected = (): number | null => {
      const at = rest.current;
      if (at === "free") return null;
      if (at !== "shine") return at;
      return wrapShineScrollOf(wrapShineGeometryOf(log, line));
    };
    const place = () => {
      const target = expected();
      if (target !== null && !near(log.scrollTop, target))
        log.scrollTop = target;
    };
    const onInput = () => {
      touched.current = true;
    };
    // 아이의 넘김(손 · 휠 · 키 뒤)으로 자리가 바뀌면 그 자리를 둔다. 맨 아래면 기록 칸에 맡긴다
    const onScroll = () => {
      if (!touched.current || rest.current === "free") return;
      const target =
        expected() ?? Math.max(0, log.scrollHeight - log.clientHeight);
      if (near(log.scrollTop, target)) return;
      rest.current = talkLogPinnedOf({
        scrollTop: log.scrollTop,
        scrollHeight: log.scrollHeight,
        clientHeight: log.clientHeight,
      })
        ? "free"
        : log.scrollTop;
    };
    const inputs = [
      "touchstart",
      "wheel",
      "keydown",
      "pointerdown",
      "focusin",
    ] as const;
    for (const type of inputs)
      log.addEventListener(type, onInput, { passive: true });
    log.addEventListener("scroll", onScroll, { passive: true });
    place();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(log);
    const past = log.querySelector(':scope > [role="log"]');
    if (past) observer?.observe(past);
    return () => {
      observer?.disconnect();
      for (const type of inputs) log.removeEventListener(type, onInput);
      log.removeEventListener("scroll", onScroll);
      unmark();
    };
  }, [shine]);
  if (entries.length === 0) return null;
  return (
    <div ref={box} data-wrap-log="">
      <TalkLog
        entries={entries}
        englishName={englishName}
        teacherName={teacherName}
        listening={listening}
        onReplay={onReplay}
      />
    </div>
  );
}

/** 새 흐름 화면 차례. moving 은 토막 넘김 · 자료 다시 읽기 · '더 이야기하기'를 기다리는 중이다. */
type LessonPhase =
  | "tori"
  | "child"
  | "choice"
  | "moving"
  | "prep"
  | "break"
  | "closed"
  | "offline"
  | "failed"
  /**
   * 수업 안 한국어로 묻기(plan 정한 것 11): 한국어 질문을 보내고 답을 기다리는 동안과 1~3단계 표현 답의 소리 앞 쉼 동안. 아이 차례 조각은 그대로
   * 두되(같은 질문 자리의 셈이 이어진다) 단추를 끄고, 소리가 시작한 알림이나 '들려주지 못함' 결과에 아이 차례로 돌린다. 소리 끝은 알리지 않는다.
   */
  | "ko_help";

// ── iPad 버리는 듣기(spec 설계 2 · 3, plan 접점 표 '층' · '소리 끝') ──

/** 틀이 소리 끝을 알리는 자리: 아이 차례(대화 child · choice) · 정리, 그 밖(선생님 차례 · 짧은 준비 · 막힘 · 쉼 · 마무리)은 알리지 않음. */
export type TalkSoundEndScene = "turn" | "wrap" | "none";
/** 소리 끝을 가르는 한 그림의 값(자리 · 틀의 읽기 줄이 읽는 중인가 — useSpeakQueue speaking). */
export type TalkSoundEndAt = { scene: TalkSoundEndScene; speaking: boolean };

/** 소리 끝 자리(순수). 짧은 준비 쪽지 · 정리의 따라 말하기 조각은 제 읽기 끝에 스스로 알린다(follow-along useSayer). */
export function talkSoundEndSceneOf({
  stage,
  phase,
  away,
}: {
  stage: Stage;
  phase: LessonPhase;
  /** 막힘 판 · 쉬는 안내가 대화를 덮음(떠남을 보낸 뒤). */
  away: boolean;
}): TalkSoundEndScene {
  if (away) return "none";
  if (stage === "wrap") return "wrap";
  if (stage === "talk" && (phase === "child" || phase === "choice"))
    return "turn";
  return "none";
}

/**
 * 틀이 지금 소리 끝을 알릴까(순수, 접점 표 '소리 끝' · spec 설계 2): 아이 차례로 넘긴 뒤 읽기 줄이 빈 때(들어올 때 비어 있었거나 읽던 줄이 끝남)와,
 * 아이 차례 · 정리에서 다시 듣기 · 힌트 · 말풍선 · 대화 기록 줄을 다시 읽고 줄이 빈 때다. 선생님 차례의 문장 사이 · 흘러 오는 문장 틈 · 정리에
 * 들어온 때(따라 말하기 조각이 읽기 전)는 알리지 않는다.
 */
export function talkSoundEndDue(
  prev: TalkSoundEndAt | undefined,
  next: TalkSoundEndAt,
): boolean {
  if (next.speaking || next.scene === "none") return false;
  if (next.scene === "turn")
    return prev?.scene !== "turn" || prev.speaking === true;
  return prev?.scene === "wrap" && prev.speaking;
}

/** 짧은 말 한 줄(시드 talk-short-lines — en · 1~4단계 뜻 ko). */
export type TalkShortLine = TalkLessonView["talkShortLines"]["again"][number];

/** 아이가 아직 말하지 않은 자리에서 피할 낱말(again · 'one more time' — 짧은 말 판정 M-5). */
const REPEAT_WORDS = /\b(again|more)\b/i;

/**
 * 버림 안 짧은 말 고르기(순수, 돌려 쓰기): 자리 목록에서 count 번째(목록 길이로 돌림). fresh(이 아이 차례에서 아직 진짜를 연 적이 없음 —
 * 읽는 중 끊김 · 버림부터 누름)면 again · more 가 든 줄을 빼고 고른다(남는 줄이 없으면 모두에서). 목록이 비면 없음.
 */
export function talkShortLineOf(
  lines: readonly TalkShortLine[],
  { fresh, count }: { fresh: boolean; count: number },
): TalkShortLine | undefined {
  const plain = fresh ? lines.filter((l) => !REPEAT_WORDS.test(l.en)) : lines;
  const pool = plain.length > 0 ? plain : lines;
  return pool.length === 0 ? undefined : pool[count % pool.length];
}

/**
 * 층의 대비 줄(순수, 층 fix 1 M-1): 자리마다 그 단계 구간 짧은 말의 첫 줄. 한 자리라도 비면 없음 — 틀은 층을 만들지 않고 지금 그대로 듣는다(대비 줄
 * 없이 걸린 누름이 소리 없는 버림에서 끝없이 기다리지 않게).
 */
export function discardFallbackOf(
  lines: Readonly<Record<DiscardSoundNeed, readonly TalkShortLine[]>>,
): Record<DiscardSoundNeed, TalkShortLine> | undefined {
  const again = lines.again[0];
  const mic = lines.mic[0];
  return again && mic ? { again, mic } : undefined;
}

/**
 * 켤 기기인데 짧은 말 목록이 비어 층을 만들지 않는가(순수, 묶음 3 fix 1 M-3 · plan 정한 것 3 '조용한 기본값 없음'): 그렇다면 자리마다 줄 수를
 * 돌려준다 — 틀이 개발 콘솔에 남긴다(아이 화면 글은 그대로). 켜지 않는 기기 · 버림을 열 수 없는 음성 접점 · 목록이 다 있으면 없음.
 */
export function talkDiscardMissOf({
  mode,
  verdict,
  canOpen,
  lines,
}: {
  mode: DiscardMode;
  verdict: Pick<DeviceVerdict, "name">;
  canOpen: boolean;
  lines: Readonly<Record<DiscardSoundNeed, readonly TalkShortLine[]>>;
}): Record<DiscardSoundNeed, number> | undefined {
  if (!canOpen || !discardOnDevice(mode, verdict)) return undefined;
  if (discardFallbackOf(lines)) return undefined;
  return { again: lines.again.length, mic: lines.mic.length };
}

/**
 * 수업을 열 때 미리 받을 짧은 말(순수, spec 설계 1 필수 목록의 '짧은 말'). 범위 안(ai)은 두 자리 목록 전부다: 층이 스스로 부르는 짧은 말은
 * 감싸개를 거치지 않아 받아 둔 소리가 없으면 음성 접점이 걸린 것 없는 줄(plain)로 보고 그 수업을 바꾸기 때문이다(돌려 쓰기 · 아직 말하지 않은
 * 자리 고르기가 첫 줄 밖을 고른다). 그 밖은 지금처럼 자리마다 첫 줄(대비 줄)이다.
 */
export function talkShortPrefetchOf(
  lines: Readonly<Record<DiscardSoundNeed, readonly TalkShortLine[]>>,
  path: IosVoicePath | null,
): string[] {
  const picked =
    path === "ai"
      ? [...lines.again, ...lines.mic]
      : [lines.again[0], lines.mic[0]];
  return picked
    .filter((l): l is TalkShortLine => l !== undefined)
    .map((l) => l.en);
}

// ── iPad Google 음성: 처음 그릴 때의 길과 사슬(iPad AI 음성 켜기 plan '회화 틀 이음' 1 ~ 3, spec 설계 1 · 6 (2) · 7) ──

/**
 * 이 문서(쪽을 불러온 뒤 새로 불러올 때까지)의 회화 틀 표지: 틀이 그린 세션 id(framed — 회화로 들어갈 때의 새로 불러오기는 그 세션 쪽을 처음
 * 그릴 때만, 판이 바뀌어 틀을 새로 그리면 아님) · 범위 안 사슬(문서 단위 객체)을 지은 적이 있는가(ai — 같은 문서에서 범위 안이 아니게 되면 새로
 * 불러오기로만) · '쉬는 중'으로 새로 불러온 세션 id(resting — tts.keep_ai 참일 때만. 주소의 표지를 지운 뒤 틀을 다시 그려도 이 문서에서는 기기
 * 음성을 잇는다, 13절 C363). 모듈 메모리라 새로 불러오면 없어진다(lib/tts/doc-marks 와 같은 뜻 — 이 틀만 쓰는 표지라 여기 둔다).
 */
export type TalkFrameDoc = {
  framed: Set<string>;
  ai: boolean;
  resting?: string;
};
const talkFrameDoc: TalkFrameDoc = { framed: new Set(), ai: false };

/**
 * 처음 그릴 때 정한 것: scopeTalk 범위 설정(markScopeTalk 를 세움), reload 이 문서를 새로 불러옴(사슬을 짓지 않음), path 수업 길(ai 범위 안 ·
 * device 바뀐 수업 · null 지금 그대로), ttsDoc 문서 단위 객체를 판정에 맡겨도 되는가(떠나는 문서 · 바뀐 수업 · 새로 불러옴이면 거짓).
 */
export type TalkVoiceStart = Readonly<{
  scopeTalk: boolean;
  reload: boolean;
  path: IosVoicePath | null;
  ttsDoc: boolean;
}>;

/** 수업의 방식(13절 C264 — 범위 안 수업은 이야기 방식 chat 만, 그 밖 두 방식은 other). */
export type TalkLead = "chat" | "other";

/**
 * 틀이 처음 그릴 때 읽는 수업의 방식(순수, 13절 C264 · 검토 review-sa I-1). 서버가 화면 자료에 싣는 이야기 방식 표지(TalkLessonView.chat —
 * 이야기 방식 수업에만 있다)만 읽는다. 선생님을 고르는 중(시작 스냅숏 전 — 서버가 아직 방식을 정하지 않아 칸이 없음)은 모름(null)이다.
 */
export function talkLeadOf(view: {
  chat?: true;
  step: { readonly kind: string };
}): TalkLead | null {
  if (view.chat === true) return "chat";
  return view.step.kind === "choose_teacher" ? null : "other";
}

/** 처음 그릴 때 읽는 세션 AI 음성 자료의 몫(쉬는 중 · 목소리 없음이어도 자료가 있으면 tts.mode 를 본다). */
type TalkVoiceTts = Readonly<{
  on: boolean;
  resting: boolean;
  settings: Pick<TtsClientSettings, "mode" | "keepAi">;
}>;

/**
 * 처음 그릴 때의 길(순수, plan '회화 틀 이음' 1 · 2 · 3). 범위 설정은 tts 자료가 있고(off 이면 없음) core/tts/ios-voice iosScopeSettingsOf 가
 * 참일 때다. 떠나는 문서(지킴 조각이 새로 불러오기를 건 문서 — docLeaving)면 AI 음성 사슬 · 문서 단위 객체 · 새로 불러오기를 만들지 않는다(검토
 * review-ba 조건 1). 범위 설정에서는 iosVoicePathOf 로 길을 정하되, 같은 문서에서 범위 안 사슬을 지은 뒤 범위 안이 아니게 되거나(검토 review-ra
 * 넘길 조건 4 · spec 설계 7 — 객체를 버리고 다시 만들지 않음), 기기 음성을 부른 문서가 그 세션 표지 없이 회화를 처음 그리면(설계 6 (2)) 새로
 * 불러온다. 범위 밖은 지금 그대로다. 이야기 방식이 아닌 수업(lead other — 13절 C264)은 범위 설정이어도 길이 없고(지금 iPad 동작) 회화로
 * 들어갈 때의 새로 불러오기도 하지 않는다. 범위 설정 표지(떠날 때 새로 불러오기)는 방식과 상관없이 세운다. 같은 문서에서 범위 안 사슬을 지은
 * 뒤라면(방식을 모르는 선생님 고르기 그림) 새로 불러오기로만 바꾼다(한 문서에서 섞지 않음, 검토 review-ra 조건 4와 같은 규칙). 방식을 모르면
 * (null) 고치기 전과 같다.
 */
export function talkVoiceStartOf({
  tts,
  verdict,
  discardMode,
  layerPlaced,
  lead,
  flag,
  marks,
}: {
  tts: TalkVoiceTts | null;
  verdict: Pick<DeviceVerdict, "name">;
  discardMode: DiscardMode;
  /** 버리는 듣기 층이 실제로 놓이는가(이 기기에서 켬 · 대비 줄 있음 — plan 어긋남 2). */
  layerPlaced: boolean;
  /** 수업의 방식(talkLeadOf — null 은 선생님을 고르는 중이라 모름). */
  lead: TalkLead | null;
  /** 그 세션의 표지 까닭(lib/tts/voice-mark iosVoiceFlagOf 의 flag). */
  flag: IosSwitchWhy | null;
  marks: {
    deviceVoiceCalled: boolean;
    leaving: boolean;
    aiMade: boolean;
    firstFrame: boolean;
  };
}): TalkVoiceStart {
  const scopeTalk =
    tts !== null &&
    iosScopeSettingsOf({ verdict, ttsMode: tts.settings.mode, discardMode });
  if (marks.leaving)
    return { scopeTalk, reload: false, path: null, ttsDoc: false };
  if (!scopeTalk || tts === null)
    return { scopeTalk, reload: false, path: null, ttsDoc: true };
  if (lead === "other")
    return marks.aiMade
      ? { scopeTalk, reload: true, path: null, ttsDoc: false }
      : { scopeTalk, reload: false, path: null, ttsDoc: true };
  const path = iosVoicePathOf({
    scopeSettings: true,
    ttsUsable: tts.on && !tts.resting,
    layerPlaced,
    deviceVoiceCalled: marks.deviceVoiceCalled,
    flag,
  });
  const reload =
    (marks.aiMade && path !== "ai") ||
    (marks.firstFrame && marks.deviceVoiceCalled && flag === null);
  if (reload) return { scopeTalk, reload: true, path: null, ttsDoc: false };
  return { scopeTalk, reload: false, path, ttsDoc: path !== "device" };
}

/**
 * 처음 그릴 때의 일(사슬 효과 안에서만 부른다 — 그리는 때에는 부르지 않는다, plan '회화 틀 이음' 1 · 2): 그 세션 id 로 표지를 읽고(flag 는 길에,
 * sw 는 주소 표지에서 읽은 것만 — 검토 review-da '사' 줄), 문서 표지를 읽어 talkVoiceStartOf 로 정한 뒤, 범위 설정이면 markScopeTalk, 새로
 * 불러올 때면 쪽을 한 번 새로 불러온다. deps 는 시험이 넘긴다(기본: 이 브라우저의 주소 · 기기 저장소 · 문서 표지 · window.location.reload).
 * tts.keep_ai 가 참이면(13절 C363) 기기 저장소의 표지는 지우고, 주소의 표지는 resting 만 기기 음성이다. 그 표지는 읽은 뒤 주소에서 지워, 손으로
 * 새로 고치면 AI 음성으로 돌아온다. sw(mic · ctx)는 AI 음성인 길에도 넘긴다: 감싸개가 '이미 한 번 새로 불러온 쪽'으로 본다.
 */
export function beginTalkVoice(
  input: {
    sessionId: string;
    tts: TalkVoiceTts | null;
    verdict: Pick<DeviceVerdict, "name">;
    discardMode: DiscardMode;
    layerPlaced: boolean;
    lead: TalkLead | null;
  },
  deps: {
    flagOf?: (
      sessionId: string,
      keep: boolean,
    ) => {
      flag: IosSwitchWhy | null;
      sw: IosSwitchWhy | null;
    };
    deviceVoiceCalled?: () => boolean;
    docLeaving?: () => boolean;
    markScopeTalk?: () => void;
    reload?: () => void;
    dropVoiceParam?: () => void;
    frameDoc?: TalkFrameDoc;
  } = {},
): {
  start: TalkVoiceStart;
  sw: IosSwitchWhy | null;
  flag: IosSwitchWhy | null;
} {
  const frameDoc = deps.frameDoc ?? talkFrameDoc;
  const keep = input.tts?.settings.keepAi === true;
  const read = (
    deps.flagOf ??
    ((id: string, keepAi: boolean) => iosVoiceFlagOf(id, { keep: keepAi }))
  )(input.sessionId, keep);
  const { sw } = read;
  let { flag } = read;
  if (keep && flag === "resting") {
    frameDoc.resting = input.sessionId;
    (deps.dropVoiceParam ?? dropVoiceParam)();
  } else if (keep && frameDoc.resting === input.sessionId) flag = "resting";
  const start = talkVoiceStartOf({
    ...input,
    flag,
    marks: {
      deviceVoiceCalled: (deps.deviceVoiceCalled ?? deviceVoiceCalled)(),
      leaving: (deps.docLeaving ?? docLeaving)(),
      aiMade: frameDoc.ai,
      firstFrame: !frameDoc.framed.has(input.sessionId),
    },
  });
  frameDoc.framed.add(input.sessionId);
  if (start.path === "ai") frameDoc.ai = true;
  if (start.scopeTalk) (deps.markScopeTalk ?? markScopeTalk)();
  if (start.reload) (deps.reload ?? (() => window.location.reload()))();
  return {
    start,
    sw: start.path === "device" || (keep && start.path === "ai") ? sw : null,
    flag,
  };
}

/**
 * 주소의 목소리 표지(voice 칸)를 지운다. Next 가 history 를 이어받은 뒤에 부르도록 다음 차례로 미룬다(효과는 라우터보다 먼저 돈다): 라우터가
 * 모르는 채 지우면 다음 갱신 때 옛 주소를 되살린다.
 */
function dropVoiceParam(): void {
  window.setTimeout(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(IOS_VOICE_PARAM)) return;
    url.searchParams.delete(IOS_VOICE_PARAM);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, 0);
}

/**
 * 회화 화면이 기기 음성으로 열린 까닭(순수, 목소리 기록 open_device 의 까닭 — 13절 C363). 차례: 쉬는 중(서버의 상태 · 주소의 표지) → 그
 * 선생님의 AI 음성이 없음 → 이야기 방식이 아닌 수업 → 버리는 듣기 층이 없음 → 이 문서가 이미 기기 음성을 부름. 이 기기에서 AI 음성을 쓰지 않는
 * 설정(tts.mode)이면 없음(기록하지 않는다).
 */
export function talkOpenWhyOf({
  tts,
  verdict,
  flag,
  lead,
  layerPlaced,
}: {
  tts: TalkVoiceTts;
  verdict: Pick<DeviceVerdict, "name">;
  flag: IosSwitchWhy | null;
  lead: TalkLead | null;
  layerPlaced: boolean;
}): VoiceNoteWhy | null {
  if (!ttsOnDevice(tts.settings.mode, verdict)) return null;
  if (tts.resting || flag === "resting") return "resting";
  if (!tts.on) return "no_voice";
  if (lead === "other") return "lead";
  return layerPlaced ? "device_called" : "no_layer";
}

/**
 * 길 셋의 음성 사슬(층 아래까지, plan '회화 틀 이음' 3 · 묶음 마 보고 '묶음 사가 알아야 할 꼴'). ai 는 바꿈 관리자 → 음성 접점(문서 단위 객체 ·
 * iosAi) → 범위 안 감싸개(path ai)이고 층은 started 를 tts.ios_open_wait_ms 까지 미룬다. device 는 문서 단위 객체 없이 음성 접점 → 감싸개(path
 * device, 주소 표지의 sw)이고 층은 지금처럼. null(또는 자료가 모자람)은 지금 그대로 음성 접점 하나(문서 단위 객체가 있으면 넘긴다). switcherOf 는
 * 시험이 넘긴다(기본: 이 브라우저의 기기 저장소 · 같은 길 새로 불러오기). tts.keep_ai 가 참이면(13절 C363) 음성 접점 · 감싸개 · 바꿈 관리자가 그
 * 규칙으로 돌고, ai 길도 sw(이미 새로 불러온 쪽인가)와 onStuck 을 받는다. onVoice 는 소리 없음 · 안내 · 새로 불러오기를 알린다.
 */
export function talkVoiceChainOf({
  path,
  doc,
  sessionId,
  speech,
  ttsSettings,
  sw,
  lead,
  closed = false,
  onTrace,
  onStuck,
  onVoice,
  switcherOf,
}: {
  path: IosVoicePath | null;
  doc: TtsDocument | undefined;
  sessionId: string;
  speech: SpeechSettings;
  ttsSettings: TtsClientSettings | undefined;
  sw: IosSwitchWhy | null;
  /** 수업의 방식(talkLeadOf). 모르면(null — 선생님을 고르는 그림) 첫 버림을 켜지 않는다('인사 듣기'가 마이크를 열지 않게). */
  lead: TalkLead | null;
  /** 닫힌 수업을 다시 연 때(정리만 보인다). 들을 것이 없으므로 '시작!'에 마이크를 열지 않는다. */
  closed?: boolean;
  onTrace: SpeechTraceSink;
  /** 바꾼 뒤에도 못 들은 듣기가 이어짐(되살림 차례의 끝 — 13절 C292 (3)). */
  onStuck?: () => void;
  /** tts.keep_ai 참에서 화면이 한 일(목소리 기록 — 글 없음). */
  onVoice?: (note: VoiceNoteEvent) => void;
  switcherOf?: (sessionId: string) => IosSwitch;
}): {
  /** 음성 접점(기기 판정 · 버림을 열 수 있는가를 읽는 자리). */
  created: SpeechPort;
  /** 층 바로 아래(감싸개 또는 음성 접점). */
  port: SpeechPort;
  switcher: IosSwitch | undefined;
  /** 층의 started 미루기(범위 안만). */
  startedOnAudio: { waitMs: number } | undefined;
  /** 첫 인사 앞에 버림을 먼저 여는가(13절 C267 — 범위 안만, 첫 마이크 안내를 지난 기기에서). */
  firstDiscard: { when: () => boolean; waitMs: number } | undefined;
} {
  const keep = {
    keepAi: ttsSettings?.keepAi === true,
    ...(onVoice ? { onVoice } : {}),
  };
  if (
    path === null ||
    ttsSettings === undefined ||
    (path === "ai" && doc === undefined)
  ) {
    const created = createBrowserSpeech({
      settings: speech,
      onTrace,
      ...(doc ? { tts: doc } : {}),
      ...keep,
    });
    return {
      created,
      port: created,
      switcher: undefined,
      startedOnAudio: undefined,
      firstDiscard: undefined,
    };
  }
  const switcher = (
    switcherOf ??
    ((id: string) => createIosSwitch({ sessionId: id, keep: keep.keepAi }))
  )(sessionId);
  const portSettings = {
    ...ttsSettings,
    deafButtonMinMs: speech.deafButtonMinMs,
    deafSkipAfter: speech.deafSkipAfter,
  };
  if (path === "ai" && doc !== undefined) {
    const created = createBrowserSpeech({
      settings: speech,
      onTrace,
      tts: doc,
      iosAi: { switcher },
      ...keep,
    });
    return {
      created,
      port: iosVoicePort(created, {
        path: "ai",
        doc,
        switcher,
        settings: portSettings,
        onTrace,
        ...(keep.keepAi ? { ...keep, sw, onStuck } : {}),
      }),
      switcher,
      startedOnAudio: { waitMs: ttsSettings.iosOpenWaitMs },
      firstDiscard:
        lead === null || closed
          ? undefined
          : { when: micUsedBefore, waitMs: ttsSettings.iosOpenWaitMs },
    };
  }
  const created = createBrowserSpeech({ settings: speech, onTrace, ...keep });
  return {
    created,
    port: iosVoicePort(created, {
      path: "device",
      switcher,
      settings: portSettings,
      sw,
      onTrace,
      onStuck,
    }),
    switcher,
    startedOnAudio: undefined,
    firstDiscard: undefined,
  };
}

/**
 * 그만하기 응답을 기다리는 동안 바꿈 관리자에 서버 기다림 끝을 넘기지 않는 문(검토 review-sa I-2 · 13절 C264 (3)). 그만하기 단추는 선생님
 * 차례에도 보이므로, 응답을 기다리는 사이 진행 중 턴의 끝(끝 줄 · submit 끝)이 기다리던 새로 불러오기를 하면 서버가 받아들인 그만하기의
 * 정리 · 마무리 카드를 잃는다. begin 은 그만하기 요청을 보낼 때, done 은 서버 기다림이 끝난 자리마다(그만하기를 기다리는 동안은 넘기지 않음),
 * settle 은 응답 뒤: 받아들여짐(떠남 — 부르는 쪽이 closing · dispose 를 먼저)이면 넘기지 않고, 확인 쪽지 · 실패로 돌아오면 진행 중 턴이
 * 없을 때 한 번 넘긴다(진행 중 턴이 있으면 그 턴의 끝이 넘긴다).
 */
export function talkStopHoldOf(
  target: () => Pick<IosSwitch, "serverWait"> | undefined,
): {
  begin(): void;
  done(): void;
  settle(outcome: { accepted: boolean; turnInFlight: boolean }): void;
} {
  let stopping = false;
  return {
    begin() {
      stopping = true;
    },
    done() {
      if (!stopping) target()?.serverWait(false);
    },
    settle({ accepted, turnInFlight }) {
      stopping = false;
      if (!accepted && !turnInFlight) target()?.serverWait(false);
    },
  };
}

/** 바꿈이 걸렸고 마무리 단계가 아닌가(순수 — 그 턴의 남은 문장을 읽기 줄에 넣지 않고 합성 요청을 내지 않음, 검토 review-sa M-1). */
export function talkSwitchHoldsOf(
  state: Pick<IosSwitchState, "why" | "closing"> | undefined,
): boolean {
  return state !== undefined && state.why !== null && !state.closing;
}

/**
 * 바꿈 뒤 읽기 막음(검토 review-sa M-1): 바꿈이 걸린 뒤(마무리 단계 밖)의 읽기는 감싸개(lib/tts/gate)에 닿지 않고 곧바로 끊김으로 끝나 합성
 * 요청을 내지 않는다(읽기 줄에 이미 들어 있던 문장 포함). 마무리 단계 · 바꿈 전은 그대로 넘기고, 관리자가 없으면(길 null) 접점 그대로다.
 */
export function switchHeldSpeech(
  port: SpeechPort,
  switcher: Pick<IosSwitch, "state"> | undefined,
): SpeechPort {
  if (switcher === undefined) return port;
  return {
    ...port,
    speak: (text, options) =>
      talkSwitchHoldsOf(switcher.state())
        ? Promise.resolve<SpeakOutcome>({ kind: "cancelled" })
        : port.speak(text, options),
  };
}

/** 따라 말하기 자리의 들려줄 말 칸이 받는 일: 장이 들어옴 · 다시 말할 차례 · 장을 떠남(그 장의 말을 함께 넘긴다). */
export type FollowWordEvent = {
  kind: "card" | "again" | "leave";
  word: string;
};

/**
 * 따라 말하기 자리의 들려줄 말 칸(순수, 묶음 3 fix 1 M-1): 장(쪽지 · 정리 줄)이 들어오거나 다시 말할 차례면 그 장의 말로 두고, 장을 떠나면
 * 비운다. 앞 장의 떠남이 새 장이 들어온 뒤에 오면 새 장의 말을 지우지 않는다. 앞 장의 말이 지금 장의 버림 안에서 읽히지 않게 한다.
 */
export function followWordStep(
  word: string | undefined,
  event: FollowWordEvent,
): string | undefined {
  if (event.kind !== "leave") return event.word;
  return word === event.word ? undefined : word;
}

/** 층의 소리 요청에 그 장의 들려줄 말로 답할까(순수, plan 정한 것 6): 따라 말하기 자리의 다시 말할 차례에 말이 있을 때만, 그 밖은 짧은 말. */
export function talkFollowWordOf(
  need: DiscardSoundNeed,
  { followScene, word }: { followScene: boolean; word: string | undefined },
): string | undefined {
  return need === "again" && followScene ? word : undefined;
}

/**
 * 떠남(쉬는 안내 · 막힘 · 마무리 · 홈 — 정리 따라 말하기는 떠남이 아님, 기계 검토 6절 7 · 8): 서버 기다림을 내리고 떠남을 보낸 뒤, 끝나는
 * 화면(close)이면 층을 닫는다. 닫힌 층은 읽기 · 듣기를 음성 접점에 그대로 넘기므로 그 화면의 줄이 버림을 다시 열지 않는다. 새 화면 줄을
 * 넣기 전에 부른다(떠남이 보류한 읽기를 거두므로).
 */
export function leaveDiscard(
  layer: Pick<DiscardLayer, "serverWait" | "leave" | "dispose"> | null,
  { close }: { close: boolean },
): void {
  if (!layer) return;
  layer.serverWait(false);
  layer.leave();
  if (close) layer.dispose();
}

/** 아이 차례 칸 위 짧은 말(선생님 줄 꼴 · 1~4단계 뜻 — 대화 기록 · talk_turns 에 넣지 않음, spec 설계 3 '다시 말할 차례의 소리' 행). */
function ShortLineBubble({
  line,
  koMeaning,
  englishName,
}: {
  line: TalkShortLine;
  koMeaning: boolean;
  englishName: string;
}) {
  return (
    <div data-talk-short-line="" className="mb-3 flex flex-col gap-1">
      <p
        lang="en"
        className={cn(
          BUBBLE_CLASS,
          BUBBLE_WIDTH,
          CHILD_SIZE.english,
          "font-en font-bold leading-snug",
        )}
      >
        {fillName(line.en, englishName)}
      </p>
      {koMeaning ? (
        <p data-talk-short-ko="" className={cn(CHILD_SIZE.guide, "px-2")}>
          {fillName(line.ko, englishName)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * 새 꼴 카드 회화 틀. 선생님이 바뀌면 틀을 새로 그려 음성 접점을 그 선생님 목소리로 감싼다(옛 틀과 같음). tts 는 세션 쪽 AI 음성 자료(plan 접점
 * 사 — tts.mode off 이면 null, 없으면 지금 그대로).
 */
export function TalkLessonFrame({
  view,
  tts = null,
}: {
  view: TalkLessonView;
  tts?: TalkTtsView | null;
}) {
  return (
    <TalkLessonFrameBody key={view.teacher?.key ?? ""} view={view} tts={tts} />
  );
}

/** 이 수업에서 AI 음성을 쓸 자료인가(켬 · 쉬는 중 아님 — 기기 판정은 음성 접점을 만들 때 ttsDocumentFor 가 한다). */
function ttsUsable(tts: TalkTtsView | null): TalkTtsView | null {
  return tts?.on === true && !tts.resting ? tts : null;
}

/**
 * 이어 열 때의 대화 기록(지금 말풍선인 마지막 선생님 행은 빼고 — 그 행은 말풍선이 그린다). 한국어 문답(koHelps)은 지금 차례의 곁 말풍선으로
 * 되살리는 것 말고는 그 턴의 자리에 합쳐 그린다(묶음 5-나 · AC-25i — 도움이 없으면 지금 그대로).
 */
function openingLogOf(view: TalkLessonView): readonly TalkLogEntry[] {
  const now = view.current?.turnNo;
  return talkLogWithKoOf(
    talkLogOf(
      view.log.filter((r) => r.speaker !== "teacher" || r.turnNo !== now),
      { koMeaning: view.spec.koMeaning },
    ),
    koResumeOf(view.koHelps, { turnNo: now }).log,
    { lowBand: view.spec.band === TALK_LOW_BAND },
  );
}

/** 표현 답 하나의 소리(1~3단계는 걸어 둔 답의 시작 · 결과로 아이 차례를 연다 — waitOpen). */
type KoSound = {
  key: string;
  text: string;
  low: boolean;
  waitOpen: boolean;
  started: boolean;
  track: SoundTrack;
  entry: KoHelpTurnEntry;
  /** 이어 하기로 되살린 도움(다시 열기 전에 들은 것으로 본다 — 다시 듣기가 소리를 못 내도 '들었음'을 내리지 않는다, 코드 검토 rev-b5b I-2). */
  heardBefore: boolean;
  /** 결과가 하나라도 왔는가(끊김 포함 — 그 뒤로는 차례를 연다, 재검토 rev-b5a-2 N-1). */
  settled: boolean;
  /** 줄이 빈 것을 '들려주지 못함'으로 이미 넣었는가(열쇠마다 한 번 — 되풀이하지 않게, N-1). */
  dropped: boolean;
};

/**
 * 이어 열 때 지금 차례의 한국어 문답(묶음 5-나 — 화면 자료 koHelps 가운데 지금 열린 아이 차례의 열린 도움, '알려 준 말 듣기' 포함). 1~3단계 표현
 * 답은 표현 글 · 한국어 뜻과 듣기 단추를 되살리고(C266 — 옛 행은 듣기 단추만) 저절로 다시 읽지 않는다. 다음 영어 턴 요청에 실을 도움 · 가르친
 * 표현 · 기록에 올릴 줄을 함께 짓는다.
 */
function openingKoOf(view: TalkLessonView) {
  const lowBand = view.spec.band === TALK_LOW_BAND;
  const { live, carried } = koResumeOf(view.koHelps, {
    turnNo: view.current?.turnNo,
  });
  // 답이 빈 행(호출 중에 끊긴 것)은 물은 말만 그리고 다시 부르지 않는다 — 소리 · koHelp · 가르친 표현은 답이 있는 도움만(rev-b5b I-1 (나))
  const answered = koAnsweredOf(live);
  const exchanges: KoHelpExchange[] = live.map((help) => {
    const has = answered.includes(help);
    return {
      key: `${help.turnNo}:${help.seq}`,
      question: help.question,
      sayKo: has ? (help.sayKo ?? "") : "",
      ...(has ? koTaughtTextOf(help, { lowBand }) : {}),
      listenButton:
        has &&
        lowBand &&
        koHelpSoundOf(help, { lowBand, soundPauseMs: 0 }).kind === "taught",
      retry: "none",
    };
  });
  const entries: KoHelpTurnEntry[] = answered.map((help) => ({
    turnNo: help.turnNo,
    seq: help.seq,
    heard: true,
    replays: 0,
  }));
  // 표현 답마다 '알려 준 말 듣기'가 그 표현을 읽는다(열쇠마다 — 코드 검토 rev-b5a I-6). 이어 연 차례는 기다리지 않는다
  const sounds: KoSound[] = answered.flatMap((help, i) =>
    help.teachEn !== undefined &&
    koHelpSoundOf(help, { lowBand, soundPauseMs: 0 }).kind === "taught"
      ? [
          {
            key: `${help.turnNo}:${help.seq}`,
            text: help.teachEn.trim(),
            low: lowBand,
            waitOpen: false,
            started: true,
            track: SOUND_TRACK_START,
            entry: entries[i] as KoHelpTurnEntry,
            heardBefore: true,
            settled: false,
            dropped: false,
          },
        ]
      : [],
  );
  return {
    exchanges,
    entries,
    taught: koTaughtOf(answered),
    sounds,
    logPending: live.flatMap((help) => {
      const entry = koLogEntryOf(help, { lowBand });
      return entry ? [entry] : [];
    }),
    carried: koCarrySoundsOf(carried, carried, { lowBand }),
  };
}

function TalkLessonFrameBody({
  view,
  tts,
}: {
  view: TalkLessonView;
  tts: TalkTtsView | null;
}) {
  const router = useRouter();
  const screenChild = useScreenChild();
  const teacherName = view.teacher?.nameKo;
  const lowLevel = view.spec.band === TALK_LOW_BAND;
  const koMeaning = view.spec.koMeaning;
  const [speech, setSpeech] = useState<SpeechPort | undefined>();
  const [blocked, setBlocked] = useState<Blocked | undefined>();
  const [noticeSeen, setNoticeSeen] = useState(true);
  const [micChecked, setMicChecked] = useState(false);
  const [resting, setResting] = useState(view.resting);
  const restResend = useRef<TalkTurnBody | TalkLeadOpenBody | null>(null);
  const restRetry = useAiRestRetry({
    recheck: recheckAiRest,
    onReleased: () => {
      const body = takeRestResend({ resend: restResend, listenEndedAt });
      setResting(false);
      if (body) void submit(body, "again");
    },
  });
  const [segment, setSegment] = useState(view.segment);
  const [position, setPosition] = useState<LessonPosition>(view.position);
  const [after, setAfter] = useState<LessonAfter>(() =>
    lessonAfterOf(view.step),
  );
  const [hints, setHints] = useState<HintView[]>(view.current?.hints ?? []);
  /** 받침의 한국어 설명(끝 줄 explanation · 이어 열면 current.explanation — 읽지 않음, 3.3 막힘 문단). */
  const [explanation, setExplanation] = useState<string | undefined>(
    view.current?.explanation,
  );
  /** 다음 아이 차례에 '잘 모르겠어요'를 한 번 반짝일까(들리지 않음 뒤 — 3.3 기기 쪽). */
  const [flash, setFlash] = useState(view.position.flashDontKnow);
  /** 1~3단계 그림 턴의 그림 키(C32 — current · 끝 줄 imageKey). */
  const [imageKey, setImageKey] = useState<string | undefined>(
    view.current?.imageKey,
  );
  /** 이 말풍선에서 들려준 소리 줄 차례(들은 도움 — playedSoundsOf, 07절 34줄). */
  const [played, setPlayed] = useState<ReadonlySet<number>>(() => new Set());
  /** '소리가 안 나와서 글로 봐요' 세션 셈(말풍선은 턴마다 새로 그려지므로 틀이 가진다 — 묶음 10 fix 1 우려 1). */
  const [soundless, setSoundless] = useState<{
    at: number | null;
    count: number;
  }>({ at: null, count: 0 });
  /** 보일 짧은 준비 쪽지(읽기가 끝나면 prep 으로 옮겨 그린다). */
  const [prepPending, setPrepPending] = useState<TalkLessonPrep | null>(
    view.step.kind === "prep" ? view.prep : null,
  );
  const [prep, setPrep] = useState<TalkLessonPrep | null>(null);
  const [bubble, setBubble] = useState<LessonBubbleContent>(() =>
    lessonBubbleOf(view.current),
  );
  const [log, setLog] = useState<readonly TalkLogEntry[]>(() =>
    openingLogOf(view),
  );
  /** 지금 말풍선의 선생님 행 번호(아이 행 번호와 같다 — 묶음 9 보고). 다음 선생님 행은 + 1. */
  const teacherTurnNo = useRef(view.current?.turnNo ?? 0);
  /** 지금 말풍선에 쌓은 줄 수(받은 소리 줄의 차례 — lessonSpeakItemsOf index). */
  const bubbleLines = useRef(lessonBubbleOf(view.current).lines.length);
  const [turnKey, setTurnKey] = useState(0);
  const [phase, setPhase] = useState<LessonPhase>("tori");
  const [typedDone, setTypedDone] = useState(false);
  const [typedLines, setTypedLines] = useState(0);
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [speakingNow, setSpeakingNow] = useState(false);
  const [praiseClock, setPraiseClock] = useState<{
    until: number;
    now: number;
  } | null>(null);
  const [praiseAfterReading, setPraiseAfterReading] = useState(false);
  const reducedMotion = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [closeLine, setCloseLine] = useState<{
    en: string;
    ko?: string;
  } | null>(null);
  const [nudge, setNudge] = useState(!view.noticesSeen.talk_hint_nudge);
  const nudgeMarked = useRef(false);
  const ipadSafari = useIpadSafari();
  const introFirst = !view.noticesSeen.talk_intro;
  const [started, setStarted] = useState(false);
  const [stage, setStage] = useState<Stage>("talk");
  const [wrap, setWrap] = useState<WrapView | null>(null);
  const [bye, setBye] = useState<{ en: string; ko?: string } | undefined>();
  const [closingMode, setClosingMode] = useState<"full" | "first">("full");
  const [answerTipTurn, setAnswerTipTurn] = useState<number | null>(null);
  const answerTipMarked = useRef(false);
  /** 이 말풍선의 소리 줄을 들려줬는가(들려주지 못함 — C184 · 묶음 10 soundRetry). */
  const [soundTrack, setSoundTrack] = useState<SoundTrack>(SOUND_TRACK_START);
  const counters = useRef(speakingCountersStart());
  const pendingSend = useRef<TalkTurnBody | TalkLeadOpenBody | null>(null);
  /** 보내는 중인 아이 말 없는 요청의 입구(묶음 S3 — 같은 입구를 두 번 보내지 않게, lessonMoveActionOf). */
  const leadSending = useRef<LeadOpen | null>(null);
  const retryAction = useRef<(() => void) | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const listenEndedAt = useRef<number | undefined>(undefined);
  const perceived = useRef<number | undefined>(undefined);
  /** 지난 끝 줄까지 마무리 물음을 붙였는가(칭찬은 마무리 물음을 붙인 턴의 읽기가 끝난 때 — 4절 선생님 창). */
  const closingAskedBefore = useRef(view.position.closingAsked);
  const praiseTimer = useRef<number | undefined>(undefined);
  const rate = speakRateOf(view.level, view.settings.speech);
  const counterLimits = talkCounterLimits(view.settings.maxRetries);
  const [hitchLog] = useState(createSpeakHitchLog);
  /** 이야기 방식 지금 차례(끝 줄 신호 · 다시 들어올 때 current.chat). 없으면 기존 두 방식처럼 아무 기능도 켜지 않는다. */
  const [chatTurn, setChatTurn] = useState<ChatTurn | null>(null);
  const chatTurnRef = useRef<ChatTurn | null>(null);
  /** 조용함 타이머에 열림을 넣은 차례 열쇠(설명 요청 · 읽기 끝 효과가 이 값으로 다시 돈다). */
  const [openedKey, setOpenedKey] = useState<string | null>(null);
  /** 조용함 요청을 보내고 선생님 줄을 아직 받지 않음(그동안 맞장구 · 다시 듣기 같은 다른 읽기를 넣지 않는다, V 검토 2b). */
  const [quietWaiting, setQuietWaiting] = useState(false);
  /** 대화 기록 칸이 맨 아래에 붙어 있는가(기록 칸이 알림 — 조용함 타이머의 넘김 입력, C243 보완 7 (7)). */
  const logPinned = useRef(true);
  /** 조용함 타이머(P6 reduceChatQuiet — 상태는 ref, 화면은 사건을 넣고 걸린 시각에 맞춰 시계를 다시 건다). */
  const quietRef = useRef<ChatQuietState>(CHAT_QUIET_OFF);
  const quietTimer = useRef<number | undefined>(undefined);
  /** 보낼 때가 된 걸음에서 지금 보내도 되는가(아이 차례 · 대화 · 막힘 · 쉼 · 고르는 중이 아님 — 그림마다 고침). */
  const quietAllowed = useRef(false);
  const sendQuietRef = useRef<() => void>(() => {});
  /** '그만하기' 요청이 나가 있는가(열림 때 곧바로 그만하기 입력 — P6 재검토 N6). */
  const stopping = useRef(false);
  const confirmStopRef = useRef(false);
  confirmStopRef.current = confirmStop;
  const explanationRef = useRef<string | undefined>(undefined);
  /** 막힌 뒤 설명 요청의 세대(턴을 보낼 때마다 올림 — 늦게 온 앞 차례의 설명을 다음 말풍선에 붙이지 않음, rev-chat-w I-1). */
  const explainGen = useRef(0);
  explanationRef.current = explanation;
  // ── 수업 안 한국어로 묻기(spec 판 3 설계 1 · 2, plan 정한 것 11 · 12 · 접점 다 · 마) ──
  const koSet = view.settings.koAsk;
  /** 그 수업 동안 단추를 숨김(꺼짐 · 실패 문턱 · 그 언어만 안 됨 · 끝점이 꺼짐을 알림). 다음에 열 때 다시 해 본다. */
  const [koHidden, setKoHidden] = useState(!koSet.on);
  /** 그 수업의 이어진 한국어 듣기 실패 수(글이 오면 0). */
  const [koFails, setKoFails] = useState(0);
  /** 안내 줄에 남긴 합친 안내(아이의 다음 누름에 지운다 — [N-3]). */
  const [koNotice, setKoNotice] = useState<KoAskNotice | undefined>();
  /** 한국어 질문을 보내고 답을 기다리는 동안(선생님 창 '생각' · 점 셋 · 맞장구). */
  const [koWaitingSince, setKoWaitingSince] = useState<number | null>(null);
  const [koPending, setKoPending] = useState<string | null>(null);
  /** 이어 열 때 되살릴 지금 차례의 한국어 문답(묶음 5-나 — 처음 그릴 때 한 번). */
  const [koOpening] = useState(() => openingKoOf(view));
  /** 지금 아이 차례의 한국어 문답(곁 말풍선 — 차례가 바뀌면 대화 기록이 잇는다, 묶음 5-나). */
  const [koExchanges, setKoExchanges] = useState<KoHelpExchange[]>(
    koOpening.exchanges,
  );
  /** 지금 아이 차례에서 받은 가르친 표현(인식 확인의 바로 보냄 견줌). */
  const [koTaught, setKoTaught] = useState<string[]>(koOpening.taught);
  /** 다음 영어 턴 요청에 실을 도움(접점 마). */
  const koEntries = useRef<KoHelpTurnEntry[]>(koOpening.entries);
  /**
   * 이 아이 차례에서 받은 표현 답의 소리(도움 열쇠마다 — 두 번 물어도 앞 도움의 '알려 준 말 듣기'가 그 표현을 읽는다, 코드 검토 rev-b5a I-6). 읽기 줄
   * 항목의 koKey 로 시작 · 결과를 짝짓는다.
   */
  const koSounds = useRef<Map<string, KoSound>>(
    new Map(koOpening.sounds.map((s) => [s.key, s])),
  );
  /** 지금 걸어 둔 답의 열쇠(1~3단계 표현 답은 그 소리의 시작 · 결과로 아이 차례를 연다 — 소리 앞 쉼을 기다리는 것은 이 하나뿐). */
  const koWaitKey = useRef<string | null>(null);
  /** 한국어 질문 요청의 끊기 손잡이와 세대(그만하기 · 홈 · 틀이 사라짐에 끊고, 늦게 온 답은 그리지 않는다 — 코드 검토 rev-b5a I-4). */
  const koInflight = useRef<AbortController | null>(null);
  const koGen = useRef(0);
  /** 지금 단계(늦게 온 한국어 답이 대화 장면에서만 그리고 읽게 — 처리기가 쥔 단계 값은 그린 때의 것이다). */
  const stageNow = useRef<Stage>(stage);
  stageNow.current = stage;
  /** 한국어 질문을 끊는다(늦게 온 답은 세대가 달라 버린다). 기다리던 차례는 아이 차례로 돌린다(단추가 꺼진 채 남지 않게). */
  function abortKo() {
    koInflight.current?.abort();
    koInflight.current = null;
    koGen.current += 1;
    if (!koAsking.current) return;
    koAsking.current = false;
    serverWait(false);
    setKoPending(null);
    setKoWaitingSince(null);
    setPhase((p) => (p === "ko_help" ? "child" : p));
  }
  /** 지금 차례의 한국어 문답 기록 줄 — 그 턴의 선생님 말을 기록에 올릴 때 바로 뒤에 함께 올린다(묶음 5-나, 아이 말보다 앞). */
  const koLogPending = useRef<TalkLogKoEntry[]>(koOpening.logPending);
  /** 이 수업에서 받은 도움의 가르친 표현(이어받은 차례의 '알려 준 말 듣기'가 끝 줄에 글이 없을 때 찾는다 — 접점 마). */
  const koKnown = useRef<readonly KoCarryItem[]>(view.koHelps);
  /** 되묻는 차례 뒤 이어받은 차례에 다시 둔 '알려 준 말 듣기'(1~3단계 — 끝 줄 lesson.koCarry · 이어 열면 koHelps 의 이어받은 도움). */
  const [koCarried, setKoCarried] = useState<KoCarrySound[]>(koOpening.carried);
  const koAsking = useRef(false);
  /** 첫 안내 '모르는 말은 한국어로 물어봐요'를 아직 보지 않았는가(프로필마다 한 번 — talk_ko_ask_tip, AC-25k). 보인 차례 뒤로는 거짓. */
  const [koTipUnseen, setKoTipUnseen] = useState(
    !view.noticesSeen.talk_ko_ask_tip,
  );
  const koTipMarked = useRef(false);
  /** 소리 결과 · 시작으로 1~3단계 표현 답의 아이 차례를 여는가(쉬는 동안은 ko_help 그대로). */
  function koOpenIfDue() {
    const sound =
      koWaitKey.current === null
        ? undefined
        : koSounds.current.get(koWaitKey.current);
    if (
      sound &&
      !koChildOpenOf({
        waitOpen: sound.waitOpen,
        started: sound.started,
        failed: sound.track.failed > 0,
        settled: sound.settled,
      })
    )
      return;
    setPhase((p) => (p === "ko_help" ? "child" : p));
  }
  /** 한국어 도움 답 소리의 결과(말풍선의 소리 줄 · '글로 봐요' 셈과 따로 — 1~3단계는 들려주지 못함 안내). */
  function koSpoken(item: SpeakItem, outcome: SpeakOutcome) {
    const sound =
      item.koKey === undefined ? undefined : koSounds.current.get(item.koKey);
    if (!sound) return;
    sound.track = soundTrackOf(sound.track, outcome);
    sound.settled = true;
    sound.entry.heard = koHeardOf(sound);
    if (sound.low) {
      const retry = soundRetryStepOf(sound.track, { canSkip: true });
      // 바뀐 것이 없으면 같은 배열(곁 말풍선 목록이 효과의 의존값이라 새 배열이면 다시 돈다 — N-1)
      setKoExchanges((list) =>
        list.some((x) => x.key === sound.key && x.retry !== retry)
          ? list.map((x) => (x.key === sound.key ? { ...x, retry } : x))
          : list,
      );
    }
    koOpenIfDue();
  }
  /** 아이 차례가 바뀔 때 한국어 문답 상태를 비운다(숨김 · 실패 셈은 수업 동안 이어진다). */
  function koResetTurn() {
    koEntries.current = [];
    koSounds.current = new Map();
    koWaitKey.current = null;
    setKoExchanges([]);
    setKoTaught([]);
    setKoNotice(undefined);
    setKoCarried([]);
  }
  // ── AI 음성(묶음 마 — 켠 기기에서만 값이 생긴다. 없으면 아래 몫이 모두 넘어가 지금 그대로) ──
  /** 이 수업에서 쓸 AI 음성 자료(켬 · 쉬는 중 아님). 처음 그릴 때의 값이다(감싸개 하나가 수업 하나). */
  const ttsData = useRef(ttsUsable(tts));
  /** 문서 단위 객체 · 준비 기다림 감싸개(음성 접점을 만들 때 이 기기에서 AI 음성을 쓰면 생긴다). */
  const [ttsDoc, setTtsDoc] = useState<TtsDocument | undefined>();
  const ttsGateRef = useRef<TtsGatedPort | undefined>(undefined);
  /** 글은 왔고 그 차례의 첫 소리가 아직(보낸 때 — '생각' · 점 셋 · 맞장구 끼우기, spec 설계 2). 켜지 않은 기기는 늘 없음. */
  const [soundWaitSince, setSoundWaitSince] = useState<number | null>(null);
  /** 이 차례에 소리가 한 번이라도 났는가(첫 소리 기다림 · 가져오는 중 누름 판정). 턴을 보낼 때 비운다. */
  const soundStartedTurn = useRef(false);
  /**
   * 말하기 누름(듣기 시작)으로 읽기 줄을 끊었다(틀이 듣기를 열기 직전에 세운다 — 가져오는 중 누름 기록은 이 표지가 있을 때만, 검토 rev-ma M-1).
   * 그 끊긴 읽기의 결과를 받거나 턴을 보내면 내린다.
   */
  const listenCut = useRef(false);
  /**
   * 읽기 · 미리 받기 줄의 열쇠 재료(감싸개와 같은 값 — 틀의 선생님 키 · 고른 목소리 · tts.rate_factor · speech.lang). 이 틀 동안 바뀌지 않는다(선생님이 바뀌거나
   * 판이 바뀌면 틀을 새로 그린다).
   */
  const ttsLineContext = useRef(
    ttsData.current
      ? {
          teacherKey: view.teacher?.key,
          voices: ttsData.current.voices,
          settings: ttsData.current.settings,
          speech: view.settings.speech,
        }
      : undefined,
  );
  /** 읽기 하나의 소리를 미리 받는다(이 판에서 AI 음성으로 읽지 않는 읽기면 아무것도 하지 않는다). */
  const ttsPrefetch = useCallback(
    (text: string, options: SpeakOptions) => {
      const context = ttsLineContext.current;
      // 바꿈이 걸린 뒤(마무리 단계 밖)에는 미리 받지 않는다(합성 요청 0, 검토 review-sa M-1)
      if (
        !ttsDoc ||
        !context ||
        talkSwitchHoldsOf(switcherRef.current?.state())
      )
        return;
      const line = ttsLineFor(text, options, context);
      if (line) ttsDoc.prefetch(line);
    },
    [ttsDoc],
  );
  const soundStartedRef = useRef<() => void>(() => {});
  soundStartedRef.current = () => {
    soundStartedTurn.current = true;
    setSoundWaitSince(null);
  };
  const queueTts = useMemo<SpeakQueueTts | undefined>(() => {
    const t = ttsData.current;
    if (!ttsDoc || !t) return undefined;
    return {
      prefetchLines: t.settings.prefetchLines,
      fetchTimeoutMs: t.settings.fetchTimeoutMs,
      prefetch: ttsPrefetch,
      isFetching: () => ttsGateRef.current?.isFetching() ?? false,
      hold: async (text, options, deadline, signal) => {
        const context = ttsLineContext.current;
        const line = context && ttsLineFor(text, options, context);
        if (!line) return false;
        return (await ttsDoc.whenReady(line, { deadline, signal })).ok;
      },
      onSound: () => soundStartedRef.current(),
    };
  }, [ttsDoc, ttsPrefetch]);
  /** 하위 조각(따라 말하기 · 힌트 · '인사 듣기')에 넘기는 AI 음성 몫(켠 기기에서만). */
  const childTts = useMemo(
    () => (ttsDoc ? { prefetch: ttsPrefetch } : undefined),
    [ttsDoc, ttsPrefetch],
  );
  const queue = useSpeakQueue(speech, {
    rate,
    pauseMs: view.settings.speech.sentencePauseMs,
    englishName: view.englishName,
    tts: queueTts,
    // 맞장구는 그 차례의 답이 아니라 첫 소리로 세지 않는다
    onSoundStart: (item) => {
      if (item.w !== "wait") listenLog.turnAt("a", performance.now());
    },
    onStarted: (item) => {
      const sound =
        item.koKey === undefined ? undefined : koSounds.current.get(item.koKey);
      if (!sound) return;
      sound.started = true;
      koOpenIfDue();
    },
    onSpoken: (item, outcome) => {
      // AI 음성: 그 읽기가 끝났으면 첫 소리 기다림도 끝(소리가 시작하지 못한 결과 · 끊김 — spec 설계 2 '선생님 창')
      if (ttsDoc) setSoundWaitSince(null);
      // 감싸개가 소리를 기다리는 동안 끊긴 읽기(가져오는 중 누름 — plan 정한 것 11): 들은 도움 · 소리 줄 셈에 넣지 않고, 그 차례의 첫 소리 전이고
      // 소리 줄이 있으면 들려주지 못함으로 적는다. 감싸개가 없으면 이 표지가 없다(지금 그대로)
      const fetchCut =
        outcome.kind === "cancelled" && outcome.fetching === true;
      const press = ttsFetchPressHitchOf({
        outcome,
        pressed: listenCut.current,
        soundStarted: soundStartedTurn.current,
        turnHasSound: lessonSoundsOf(bubble).length > 0,
      });
      if (press) hitchLog.record(press);
      if (fetchCut) {
        listenCut.current = false;
        if (item.ko !== undefined) koSpoken(item, outcome);
        return;
      }
      const hitch = speakHitchOf(item.w, outcome);
      if (hitch) hitchLog.record(hitch);
      // 한국어 도움 답의 소리: 1~3단계 표현은 말풍선의 셈에 넣지 않는다(들려주지 못함 안내는 곁 말풍선이 맡는다)
      if (item.ko !== undefined) {
        koSpoken(item, outcome);
        if (item.ko === "taught_low") return;
      }
      if (item.w === "sound") setSoundTrack((t) => soundTrackOf(t, outcome));
      const line = lessonPlayedLineOf(item, outcome);
      if (line !== null) setPlayed((p) => new Set(p).add(line));
      setSoundless((s) => soundlessStepOf(s, item, outcome, performance.now()));
    },
  });
  /** 지금 읽기 줄(바꿈 관리자 알림이 읽기 줄을 비울 때 쓴다 — 사슬 효과는 처음 그림의 값을 쥔다). */
  const queueRef = useRef(queue);
  queueRef.current = queue;
  // 걸어 둔 표현 답의 소리가 시작하기 전에 읽기 줄이 비면(쉬는 중 줄을 비움 · 음성 접점이 없음) '들려주지 못함'으로 보고 아이 차례를 연다 — 한국어
  // 처리 중에 단추가 모두 꺼진 채 남지 않게(코드 검토 rev-b5a I-2 (나)). 곁 말풍선이 '소리가 안 나왔어요'와 큰 '알려 준 말 듣기'를 띄운다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 차례 · 줄의 읽는 중 · 받은 답이 바뀔 때 다시 본다(소리 상태는 ref)
  useEffect(() => {
    const key = koWaitKey.current;
    const sound = key === null ? undefined : koSounds.current.get(key);
    if (
      key === null ||
      !koSoundDroppedOf({
        waiting: phase === "ko_help" && !koAsking.current,
        speaking: queue.speaking,
        sound: sound && {
          waitOpen: sound.waitOpen,
          started: sound.started,
          failed: sound.track.failed > 0,
          settled: sound.settled,
        },
      }) ||
      sound?.dropped
    )
      return;
    if (sound) sound.dropped = true;
    koSpoken(
      {
        text: sound?.text ?? "",
        w: "tori",
        ko: sound?.low ? "taught_low" : "taught",
        koKey: key,
      },
      { kind: "unsupported" },
    );
  }, [phase, queue.speaking, koExchanges]);

  /** 조용함 타이머에 사건 하나(모든 시각은 performance.now() 한 시계). 상태가 sent 로 바뀐 걸음에서 조용함 요청을 한 번 보낸다. */
  function quietEvent(event: ChatQuietEvent) {
    const step = chatQuietStepOf(quietRef.current, event);
    quietRef.current = step.state;
    window.clearTimeout(quietTimer.current);
    const due = chatQuietDueAt(step.state);
    if (due !== undefined)
      quietTimer.current = window.setTimeout(
        quietDue,
        Math.max(0, due - performance.now()),
      );
    if (step.send) sendQuietRef.current();
  }
  /** 걸린 시각: 지금 보내도 되면 시계 걸음, 아니면(아이 차례가 아님 · 막힘 · 쉼 · 고르는 중) 그 차례를 거둔다(늦게 보내는 쪽). */
  function quietDue() {
    const now = performance.now();
    // 선생님 말을 아직 읽는 중이면 보내지 않는다(두 겹 막음 — 읽기 줄이 비면 읽기 끝 효과가 재기 시작을 다시 넣고 시계를 다시 건다, rev-chat-w I-2)
    if (quietAllowed.current && queue.isSpeaking()) return;
    quietEvent(
      quietAllowed.current ? { type: "tick", now } : { type: "hidden", now },
    );
  }
  /** 아이의 입력 한 갈래(누름 처리의 첫 줄에서). */
  function quietInput(input: ChatQuietInput) {
    // 아이가 누른 뒤의 소리 · 글은 그 차례의 기다림이 아니다(tm)
    listenLog.turnClose();
    quietEvent({ type: "input", now: performance.now(), input });
  }
  /** 대화 기록 칸의 붙어 있음이 바뀜(넘김으로 맨 아래를 떠남 · 돌아옴). 이야기 방식 차례가 없으면(기존 두 방식) 사건을 넣지 않는다. */
  function logPinnedChange(pinned: boolean) {
    logPinned.current = pinned;
    if (chatTurnRef.current === null) return;
    quietEvent({
      type: pinned ? "log-back" : "log-away",
      now: performance.now(),
    });
  }
  /** 이야기 방식 차례를 둔다(끝 줄 · 다시 읽은 자료). 새 차례면 열림 사건들을 넣는다 — 같은 열쇠는 함수가 무시한다. */
  function chatOpen(turn: ChatTurn | null, reading: boolean) {
    chatTurnRef.current = turn;
    setChatTurn(turn);
    if (turn === null) return;
    for (const event of chatOpenEventsOf({
      turn,
      now: performance.now(),
      hidden: document.visibilityState === "hidden",
      stopping: stopping.current || confirmStopRef.current,
      reading,
      logAway: !logPinned.current,
    }))
      quietEvent(event);
    setOpenedKey(turn.key);
  }
  useEffect(() => () => window.clearTimeout(quietTimer.current), []);
  // 쪽이 가려지면 그 차례의 타이머를 거두고 돌아와도 다시 재지 않는다(spec 설계 6)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 한 번 건다(quietEvent 는 ref 만 읽는다)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden")
        quietEvent({ type: "hidden", now: performance.now() });
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (!micUsable()) setBlocked("needsMic");
    setNoticeSeen(micNoticeSeen());
    setMicChecked(true);
  }, []);
  useEffect(
    () => () => {
      inflight.current?.abort();
      koInflight.current?.abort();
      koGen.current += 1;
    },
    [],
  );

  const speechSettings = useRef(view.settings.speech);
  const teacherVoice = useRef(view.teacher?.voice);
  const [listenLog] = useState(() => createListenLog({ page: listenPage() }));
  // 버리는 듣기 층(켠 기기에서만 — 없으면 null 이고 아래 discard 몫이 모두 넘어가지 않는다, AC-11)
  const [discardLayer, setDiscardLayer] = useState<DiscardLayer | null>(null);
  const discardRef = useRef<DiscardLayer | null>(null);
  discardRef.current = discardLayer;
  /** iPad Google 음성의 바꿈 관리자(수업 길 ai · device 에서만 — 없으면 아래 알림이 모두 넘어간다). */
  const switcherRef = useRef<IosSwitch | undefined>(undefined);
  /** 이 수업의 길(iPad Google 음성 — device 면 바뀐 수업: 이어짐 안내 아래 무음 모드 한 줄). */
  const [voicePath, setVoicePath] = useState<IosVoicePath | null>(null);
  /** 처음 그릴 때의 세션 AI 음성 자료 그대로(쉬는 중 · 목소리 없음이어도 범위 설정을 tts.mode 로 본다 — plan '회화 틀 이음' 1). */
  const ttsViewRef = useRef(tts);
  /** 그만하기 응답을 기다리는 동안 바꿈 관리자에 서버 기다림 끝을 넘기지 않는 문(검토 review-sa I-2). */
  const stopHold = useRef<ReturnType<typeof talkStopHoldOf> | null>(null);
  stopHold.current ??= talkStopHoldOf(() => switcherRef.current);
  /**
   * 서버 차례 기다림을 버리는 듣기 층과 바꿈 관리자에 함께 알린다(바꿈 관리자는 기다림이 풀린 때 새로 불러온다 — 7-3). 기다림 끝은 그만하기
   * 응답을 기다리는 동안 관리자에 넘기지 않는다(talkStopHoldOf — 층에는 지금처럼 넘긴다).
   */
  function serverWait(on: boolean) {
    discardRef.current?.serverWait(on);
    if (on) switcherRef.current?.serverWait(true);
    else stopHold.current?.done();
  }
  /** 바꿈이 걸린 뒤(마무리 단계 밖)인가 — 그 턴의 남은 문장을 읽기 줄에 넣지 않는다(검토 review-sa M-1). */
  function switchHolds(): boolean {
    return talkSwitchHoldsOf(switcherRef.current?.state());
  }
  /**
   * 마무리 단계(끝 줄 close · 쉬는 안내 · 정리 · 마무리 카드)를 바꿈 관리자에 알린다 — 그 뒤의 계기 · 기다리던 새로 불러오기는 하지 않는다(7-7).
   * 서버 기다림을 내리기(waitDone · leave) 전에 부른다(관리자의 차례 약속 — 거꾸로면 마지막 턴에서 걸린 바꿈이 마무리 카드를 날린다).
   */
  function voiceClosing() {
    switcherRef.current?.closing();
  }
  /** 떠남(홈 · 그만하기 — 언마운트는 사슬 효과의 정리)에서 바꿈 관리자를 거둔다. 진행 중 요청 거둠(serverWait(false))보다 먼저 부른다. */
  function voiceLeave() {
    voiceClosing();
    switcherRef.current?.dispose();
  }
  /**
   * 떠남(leaveDiscard)과 함께 바꿈 관리자의 서버 기다림을 내린다. 마무리 단계로 가는 떠남은 그 전에 voiceClosing. 그만하기 응답을 기다리는
   * 동안(막힘 판 · 쉬는 안내가 그 사이 뜸)은 관리자에 넘기지 않는다(talkStopHoldOf).
   */
  function leave(close: boolean) {
    leaveDiscard(discardRef.current, { close });
    stopHold.current?.done();
  }
  const [discardView, setDiscardView] = useState<DiscardView | undefined>();
  /** 층이 버림 안에서 읽는 짧은 말 · 들려줄 말의 선생님 '말하기'(층이 teacherSpeech 아래라 따로 켠다, 층 fix 1 I-2). */
  const [shortSpeaking, setShortSpeaking] = useState(false);
  /** 아이 차례 칸 위에 보일 짧은 말(그 말을 고른 말풍선 차례 turn 에서만). */
  const [shortLine, setShortLine] = useState<{
    turn: number;
    line: TalkShortLine;
  } | null>(null);
  const discardSettings = useRef(view.settings.discard);
  const shortLines = useRef(view.talkShortLines);
  const englishNameRef = useRef(view.englishName);
  const rateRef = useRef(rate);
  const teacherKeyRef = useRef(view.teacher?.key);
  const sessionIdRef = useRef(view.sessionId);
  /** 처음 그릴 때의 수업 방식(iPad Google 음성의 범위 — 13절 C264). */
  const leadRef = useRef(talkLeadOf(view));
  /**
   * 이 판을 열 때의 AI 음성 재료(켠 자료일 때만 처음 그릴 때 한 번 만든다 — 끔이면 없음): 수업을 열 때의 필수 목록 재료(spec 설계 1).
   */
  const [ttsOpening] = useState(() =>
    ttsData.current
      ? {
          required: {
            current: view.current
              ? lessonSpokenItemsOf(lessonBubbleOf(view.current), view.level)
              : [],
            waitLines: view.waitLines,
            prepSays: (view.prep?.words ?? []).map(
              (w) =>
                prepNoteCardOf(w, { level: view.level, band: view.spec.band })
                  .say,
            ),
          },
        }
      : null,
  );
  const ttsOpeningRef = useRef(ttsOpening);
  /** 닫힌 수업을 다시 연 것인가(열 때 한 번 정한다 — 수업 도중 끝나도 음성 접점을 다시 만들지 않는다). */
  const openedClosed = useRef(view.step.kind === "closed");
  /** 자리마다 다음에 고를 짧은 말 차례(돌려 쓰기). */
  const shortCount = useRef<Record<DiscardSoundNeed, number>>({
    again: 0,
    mic: 0,
  });
  /** 진짜를 연 마지막 말풍선 차례(그 차례에서 아직 진짜가 없으면 again · more 없는 줄 — 짧은 말 판정 M-5). */
  const turnTried = useRef<number | null>(null);
  /** 지금 말풍선 차례 · 따라 말하기 자리인가 · 그 들려줄 말(소리 공급이 읽는다). */
  const turnNow = useRef(0);
  const followScene = useRef(false);
  const followWord = useRef<string | undefined>(undefined);
  /** 소리 공급(층이 need-sound 마다 부른다 — 그때의 차례 · 자리를 위 값들로 읽는다). */
  const soundSource = useRef<
    (need: DiscardSoundNeed) => DiscardSoundLine | undefined
  >(() => undefined);
  useEffect(() => {
    const ttsOn = ttsData.current;
    const verdict = readDeviceVerdict();
    const fallback = discardFallbackOf(shortLines.current);
    // iPad Google 음성: 그 세션 표지 · 문서 표지를 읽어 길을 정하고, 범위 설정이면 '범위 설정에서 회화를 엶'을 세우며, 새로 불러올 때면 사슬을
    // 짓지 않는다(그리는 때가 아니라 이 효과 안에서 — plan '회화 틀 이음' 1 · 2). 범위 밖은 길이 없어 아래가 지금 그대로다
    const layerPlaced =
      fallback !== undefined &&
      discardOnDevice(discardSettings.current.mode, verdict);
    const voiceStart = beginTalkVoice({
      sessionId: sessionIdRef.current,
      tts: ttsViewRef.current,
      verdict,
      discardMode: discardSettings.current.mode,
      layerPlaced,
      lead: leadRef.current,
    });
    if (voiceStart.start.reload) return;
    const path = voiceStart.start.path;
    // AI 음성: 이 기기에서 쓰면 문서 단위 객체를 음성 접점에 넘긴다(끔 · 범위 밖 iOS 판정 · 켜지 않은 자료 · 떠나는 문서 · 바뀐 수업이면 없음 —
    // 넘기지 않아 고치기 전과 같다). 범위 안 iPad 는 iosScope 로 만든다
    const doc =
      ttsOn && voiceStart.start.ttsDoc
        ? ttsDocumentFor(
            ttsOn.settings.mode,
            verdict,
            path === "ai" ? { iosScope: true } : {},
          )
        : undefined;
    // 목소리 기록(tts.keep_ai 참일 때만 — 13절 C363): 화면을 열 때 한 번, 그 뒤 소리 없음 · 안내 · 새로 불러오기마다
    const noter = ttsViewRef.current?.settings.keepAi
      ? holdVoiceNoter({
          sessionId: sessionIdRef.current,
          browser: verdict.name,
        })
      : undefined;
    const noteVoice = (event: VoiceNoteEvent) => {
      const ae = event.ae ?? iosAudioStateOf(doc?.output.state());
      noter?.note({ ...event, ...(ae === undefined ? {} : { ae }) });
    };
    // 새로 불러온 쪽이면 그 까닭(sw)도 남긴다: 새로 불러오기 직전에 보낸 기록은 쪽이 바뀌며 끊길 수 있다
    if (doc)
      noteVoice({
        did: "open_ai",
        ...(voiceStart.sw === null ? {} : { why: voiceStart.sw }),
      });
    else if (ttsViewRef.current && (voiceStart.start.ttsDoc || path !== null)) {
      // 떠나는 문서(곧 새로 불러옴)는 남기지 않는다
      const why = talkOpenWhyOf({
        tts: ttsViewRef.current,
        verdict,
        flag: voiceStart.flag,
        lead: leadRef.current,
        layerPlaced,
      });
      if (why !== null) noteVoice({ did: "open_device", why });
    }
    // 못 들은 듣기는 끝난 그 자리에서 서버로(13절 C378 — 새로 고침 · '홈' · 다른 수업으로 옮긴 뒤에도 남게). 앞서 보내지 못한 것도 이때 다시 보낸다
    const unheard = createUnheardSender({
      sessionId: sessionIdRef.current,
      browser: verdict.name,
    });
    void unheard.resend();
    const watch = watchUnheard(listenLog, unheard.send);
    const chain = talkVoiceChainOf({
      path,
      doc,
      sessionId: sessionIdRef.current,
      speech: speechSettings.current,
      ttsSettings: ttsViewRef.current?.settings,
      sw: voiceStart.sw,
      lead: leadRef.current,
      closed: openedClosed.current,
      onTrace: watch.record,
      onStuck: () => {
        // 안내대로 탭을 닫으면 아직 보내지 못한 듣기 요약이 사라진다 — 두었다가 같은 세션의 다음 기록에 붙인다
        watch.flush();
        stashListens(sessionIdRef.current, listenLog.take());
        setBlocked("mic-reopen");
      },
      onVoice: noteVoice,
    });
    const created = chain.created;
    const switcher = chain.switcher;
    switcherRef.current = switcher;
    setVoicePath(path);
    // 바꿈이 걸리면 읽기 줄을 비운다(바꿈 상태의 음성 접점은 읽기를 곧바로 끊는다 — 걸린 읽기 처리 밖에서 비운다)
    const unsubscribeSwitch = switcher?.subscribe((state) => {
      if (state.why === null || state.closing) return;
      noteVoice({ did: "reload", why: state.why });
      // 쪽을 새로 불러오기 전에(관리자가 이 알림 뒤에 부른다) 아직 보내지 못한 듣기 요약을 둔다(안내 때와 같음)
      watch.flush();
      stashListens(sessionIdRef.current, listenLog.take());
      window.setTimeout(() => queueRef.current.cancel(), 0);
    });
    const voice = teacherVoice.current;
    const options: SpeakOptions = {
      rate: rateRef.current,
      ...(voice ? { pitch: voice.pitch, voicePrefer: voice.prefer } : {}),
    };
    const miss = talkDiscardMissOf({
      mode: discardSettings.current.mode,
      verdict: created.device(),
      canOpen: chain.port.openDiscard !== undefined,
      lines: shortLines.current,
    });
    if (miss)
      console.warn(
        `버리는 듣기: 짧은 말 목록이 비어 이 수업은 층 없이 듣습니다(again ${miss.again} · mic ${miss.mic})`,
      );
    const lineOf = (line: TalkShortLine): DiscardSoundLine => ({
      text: fillName(line.en, englishNameRef.current),
      sound: "short",
      options,
      onStart: () => setShortSpeaking(true),
      onEnd: () => setShortSpeaking(false),
    });
    const layer = fallback
      ? discardLayerFor(chain.port, {
          discard: discardSettings.current,
          speech: speechSettings.current,
          verdict: created.device(),
          fallbackLines: {
            again: lineOf(fallback.again),
            mic: lineOf(fallback.mic),
          },
          onTrace: watch.record,
          ...(chain.startedOnAudio
            ? { startedOnAudio: chain.startedOnAudio }
            : {}),
          ...(chain.firstDiscard ? { firstDiscard: chain.firstDiscard } : {}),
        })
      : null;
    soundSource.current = (need) => {
      // 따라 말하기 자리의 다시 말할 차례는 짧은 말 대신 그 낱말 · 줄의 들려줄 말(plan 정한 것 6)
      const word = talkFollowWordOf(need, {
        followScene: followScene.current,
        word: followWord.current,
      });
      if (word !== undefined)
        return { ...lineOf({ en: word, ko: "" }), sound: "word" };
      const line = talkShortLineOf(shortLines.current[need], {
        fresh: need === "again" && turnTried.current !== turnNow.current,
        count: shortCount.current[need],
      });
      if (line === undefined) return undefined;
      shortCount.current[need] += 1;
      // 말풍선은 대화 차례에만(쪽지 · 정리의 회복 한마디는 쪽지 · 말풍선이 이미 그 자리를 보인다)
      if (!followScene.current) setShortLine({ turn: turnNow.current, line });
      return lineOf(line);
    };
    layer?.setSoundSource((need) => soundSource.current(need));
    const inner = layer?.port ?? chain.port;
    // 준비 기다림 감싸개(버리는 듣기 층 바깥 · 선생님 감싸개 안쪽 — plan 정한 것 1). 만들 때 그 수업 상태를 비운다
    const gate =
      doc && ttsOn
        ? ttsGate(inner, {
            document: doc,
            settings: ttsOn.settings,
            teacherKey: teacherKeyRef.current,
            voices: ttsOn.voices,
            verdict: created.device(),
            speech: speechSettings.current,
            sessionId: sessionIdRef.current,
          })
        : undefined;
    const port = gate ?? inner;
    ttsGateRef.current = gate;
    const opening = ttsOpeningRef.current;
    if (doc && gate && ttsOn && opening) {
      // 수업을 열 때의 필수 목록(spec 설계 1): 지금 말풍선 → 맞장구 → 짧은 준비 → 짧은 말(버리는 듣기 층이 있을 때만 읽히므로 그때만 —
      // 범위 안은 두 자리 목록 전부, talkShortPrefetchOf)
      const context = ttsLineContext.current ?? {
        teacherKey: teacherKeyRef.current,
        voices: ttsOn.voices,
        settings: ttsOn.settings,
        speech: speechSettings.current,
      };
      for (const { text, mark } of ttsRequiredListOf({
        ...opening.required,
        shortLines: layer ? talkShortPrefetchOf(shortLines.current, path) : [],
      })) {
        const line = ttsLineFor(
          fillName(text, englishNameRef.current),
          { rate: rateRef.current, tts: mark },
          context,
        );
        if (line) doc.prefetch(line);
      }
    }
    setTtsDoc(gate ? doc : undefined);
    setDiscardLayer(layer);
    // 바꿈이 걸린 뒤의 읽기는 감싸개에 닿지 않는다(읽기 줄에 이미 든 문장 포함 — 검토 review-sa M-1, 길이 없으면 그대로)
    const held = switchHeldSpeech(port, switcher);
    setSpeech(
      voice
        ? teacherSpeech(held, {
            pitch: voice.pitch,
            voicePrefer: voice.prefer,
            onSpeaking: setSpeakingNow,
          })
        : held,
    );
    return () => {
      // 언마운트는 떠남 — 관리자를 먼저 거둔다(그 뒤 층 · 접점 정리가 서버 기다림을 내려도 새로 불러오지 않는다)
      switcher?.dispose();
      unsubscribeSwitch?.();
      switcherRef.current = undefined;
      ttsGateRef.current = undefined;
      gate?.dispose();
      layer?.dispose();
      chain.port.dispose();
      // 닫으며 끊긴 듣기까지 넘긴다(떠난 뒤에는 다음 기록이 없다)
      watch.flush();
      noter?.release();
    };
  }, [listenLog]);
  useEffect(() => discardLayer?.subscribe(setDiscardView), [discardLayer]);
  turnNow.current = turnKey;
  followScene.current = stage === "wrap" || phase === "prep";
  // 소리 끝(접점 표 '소리 끝'): 아이 차례로 넘긴 뒤 · 아이 차례와 정리에서 다시 읽은 뒤 읽기 줄이 빈 때 알린다(talkSoundEndDue)
  const soundEndScene = talkSoundEndSceneOf({
    stage,
    phase,
    away: blocked !== undefined || resting,
  });
  const soundEndAt = useRef<TalkSoundEndAt | undefined>(undefined);
  useEffect(() => {
    const next = { scene: soundEndScene, speaking: queue.speaking };
    const due = talkSoundEndDue(soundEndAt.current, next);
    soundEndAt.current = next;
    if (due) discardLayer?.soundEnd();
  }, [soundEndScene, queue.speaking, discardLayer]);
  // 막힘 판 · 쉬는 안내는 떠남이다(돌아오면 다음 읽기가 버림을 다시 연다 — 층은 닫지 않음)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 막힘 · 쉼이 바뀔 때만(quietEvent 는 ref 만 읽는다)
  useEffect(() => {
    if (blocked !== undefined || resting) {
      leave(false);
      // 이야기 방식: 막힘 판 · 쉬는 안내가 덮은 차례의 조용함 타이머는 거둔다(쪽 가림과 같이 다시 재지 않음 — 늦게 보내는 쪽)
      quietEvent({ type: "hidden", now: performance.now() });
    }
  }, [blocked, resting]);

  const praiseSeconds = view.teacherSettings.praiseSeconds;
  const praise = useCallback(() => {
    const at = performance.now();
    const until = praiseUntilOf(at, praiseSeconds);
    setPraiseClock({ until, now: at });
    window.clearTimeout(praiseTimer.current);
    praiseTimer.current = window.setTimeout(
      () => setPraiseClock({ until, now: until }),
      until - at,
    );
  }, [praiseSeconds]);
  useEffect(() => () => window.clearTimeout(praiseTimer.current), []);

  const ready =
    Boolean(speech) &&
    view.teacher !== null &&
    started &&
    noticeSeen &&
    !blocked &&
    !resting;

  const opened = useRef(false);
  const [opening, setOpening] = useState(true);
  // 열 때(안내를 지난 뒤): 짧은 준비 차례면 쪽지부터(앞 선생님 말을 다시 읽지 않음), 선생님 말이 없는 아이 행이 있으면 같은 시도 id 로 다시
  // 보내고(AC-15f), 닫혔으면 마무리, 아니면 마지막 선생님 말을 읽는다(AI 없음)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 안내를 지난 첫 그림에 한 번
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    setOpening(false);
    if (after.kind === "prep") return;
    if (after.kind === "wrap") {
      void openClosedWrap();
      return;
    }
    // 이야기 방식: 끊긴 조용함 행이면 조용함 입구를 다시 보낸다(retryTurn 은 이때 null — 묶음 S2 lessonRetryLeadOf)
    if (after.kind === "retry" && view.retryLead === "quiet") {
      pushBubbleToLog();
      void submit(leadOpenBodyOf(view.sessionId, "quiet"), "first", "resume");
      return;
    }
    const retry = view.retryTurn;
    if (after.kind === "retry" && retry) {
      // 들리지 않음 행은 같은 입력(nospeech)으로 — 기록은 회색 '못 들었어요'(03절 94 · 100줄, 재검토 N-3)
      const input: TalkTurnBody["input"] =
        retry.mode === "dont_know"
          ? { mode: "dont_know", ...(retry.nospeech ? { nospeech: true } : {}) }
          : { mode: "speech", text: retry.text ?? "" };
      pushBubbleToLog();
      // 끊긴 아이 말도 기록에 둔다(화면 자료 log 는 살아 있는 행만이라 그 행이 없다 — 검토 M-1)
      setLog((l) =>
        talkLogAppend(l, childLogEntryOf(teacherTurnNo.current, input)),
      );
      void submit({
        sessionId: view.sessionId,
        clientAttemptId: retry.clientAttemptId,
        input,
        hint: { opened: 0, heard: [] },
      });
      return;
    }
    // 이야기 방식으로 다시 들어옴: 마지막 선생님 차례의 끝 줄 신호(current.chat)로 차례를 연다(읽기는 지금 시작 — 읽기 끝은 그 뒤에)
    if (view.current)
      chatOpen(
        chatTurnOf(view.sessionId, view.current.turnNo, view.current.chat),
        true,
      );
    queue.enqueue(lessonSpokenItemsOf(bubble, view.level));
  }, [ready]);

  // 조용함 타이머의 읽기 끝: 아이 차례가 열려 있고 읽기 줄이 빈 때(그 선생님 차례의 마지막 읽기 끝 — 소리 줄 포함, 버리는 듣기 층의 보류 읽기도
  // 끝나야 줄이 빈다). 열림 전에 끝난 읽기는 열림 뒤 이 효과가 다시 넣는다. 아이가 연 읽기는 이미 입력으로 거두었으므로 늦은 읽기 끝은 일이 없다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 차례 · 읽기 · 열림이 바뀔 때만(quietEvent 는 ref 만 읽는다)
  useEffect(() => {
    if (phase !== "child" || queue.speaking || openedKey === null) return;
    quietEvent({ type: "read-end", now: performance.now() });
  }, [phase, queue.speaking, openedKey]);

  // 막힌 뒤 설명(spec 설계 7 · 보완 4 (4)): 끝 줄에 설명 기다림 칸이 있으면(값이 0 이어도) 힌트 받는 액션으로 청하고, 오면 말풍선 아래 늦은
  // 글로 붙인다. 오지 않거나 실패하면 문구 없이 차례를 잇는다 — 설명이 보이지 않고 끝난 모든 길에 설명 실패를 넣는다(타이머가 상한까지 기다리지 않게)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 열린 차례가 바뀔 때만
  useEffect(() => {
    const turn = chatTurnRef.current;
    if (
      openedKey === null ||
      turn?.key !== openedKey ||
      turn.signal.explainWait === undefined
    )
      return;
    // 다시 들어온 차례에 저장된 설명이 이미 보이면 그때를 설명이 보인 때로
    if (explanationRef.current) {
      quietEvent({ type: "explain-shown", now: performance.now() });
      return;
    }
    let live = true;
    const gen = explainGen.current;
    void revealTalkLessonHint({
      sessionId: view.sessionId,
      tier: 0,
      explain: true,
    })
      .catch(() => undefined)
      .then((raw) => {
        // 그사이 턴을 보냈으면(아이의 말 · '잘 모르겠어요' · 조용함) 이 설명은 버린다 — 다음 말풍선 아래에 붙이지 않음(rev-chat-w I-1)
        if (
          !live ||
          chatTurnRef.current?.key !== turn.key ||
          explainGen.current !== gen
        )
          return;
        const text = chatExplainOfRaw(raw);
        const now = performance.now();
        if (text === undefined) {
          quietEvent({ type: "explain-failed", now });
          return;
        }
        setExplanation(text);
        quietEvent({ type: "explain-shown", now });
      });
    return () => {
      live = false;
    };
  }, [openedKey]);

  // 끝 줄까지 받고 글이 다 흐르면 할 일(C166 R1 — 읽어 주기 끝은 기다리지 않는다). 같은 말풍선에 줄을 이어 붙이는 중이면 그 줄까지 흐른 뒤
  // biome-ignore lint/correctness/useExhaustiveDependencies: 말풍선 · 흐름 · 할 일이 바뀔 때만
  useEffect(() => {
    // 조용함 요청 뒤 선생님 줄을 기다리는 동안은 앞 말풍선이 다 흘렀어도 아이 차례를 다시 열지 않는다(차례는 닫힌 채 — 줄을 받으면 새 말풍선)
    if (quietWaiting) return;
    if (
      !lessonTurnReadyOf({
        opening,
        phase,
        bubbleDone: bubble.done,
        typedDone,
        typedLines,
        shownLines: lessonShownEnglishOf(bubble).length,
      })
    )
      return;
    switch (after.kind) {
      case "child":
        setPhase("child");
        return;
      case "choice":
        setPhase("choice");
        return;
      case "advance":
        setPhase("moving");
        void advance(after.to);
        return;
      case "reload":
        setPhase("moving");
        void reload();
        return;
      default:
        return;
    }
  }, [opening, phase, bubble, typedDone, typedLines, after, quietWaiting]);

  // 짧은 준비 쪽지는 선생님 말 읽기가 끝난 뒤 그린다(쪽지가 들려줄 말을 읽는다 — 두 읽기가 겹치지 않게)
  useEffect(() => {
    if (opening || !prepPending || queue.speaking) return;
    setPrep(prepPending);
    setPrepPending(null);
    setPhase("prep");
  }, [opening, prepPending, queue.speaking]);

  // 마무리 물음을 붙인 턴의 읽어 주기가 끝나면 칭찬(4절 선생님 창 — 대화 턴의 맞고 틀림과 무관, R2)
  useEffect(() => {
    if (!praiseAfterReading || !bubble.done || queue.speaking) return;
    setPraiseAfterReading(false);
    praise();
  }, [praiseAfterReading, bubble.done, queue.speaking, praise]);

  // 끊긴 턴은 다시 연결될 때 같은 시도 id 로
  // biome-ignore lint/correctness/useExhaustiveDependencies: 끊긴 동안만
  useEffect(() => {
    if (phase !== "offline") return;
    const again = () => {
      const body = pendingSend.current;
      if (body) void submit(body, "again");
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [phase]);

  // 맞장구(정한 것 20 · 4절 선생님 차례 · AC-N10): 보낸 뒤 talk.wait_line_seconds 안에 첫 문장이 없으면 한 줄 — 읽기 줄이 차례대로라 첫
  // 문장은 그 뒤에 읽힌다. 대화 기록에 넣지 않는다
  // 한국어 질문을 기다리는 동안의 맞장구(회화 턴과 같다 — 한국어 질문 spec 설계 2 '선생님의 답')
  useWaitLine({
    waitingSince: koWaitingSince,
    seconds: view.settings.talk.waitLineSeconds,
    line: waitLineOf(view.waitLines, teacherTurnNo.current + 1),
    onDue: (line) => queue.enqueue([{ text: line, w: "wait" }]),
  });
  useWaitLine({
    // 조용함 요청 뒤에는 맞장구를 읽지 않는다(조용함 입력과 그 차례 선생님 말 사이에 다른 읽기를 넣지 않음, V 검토 2b)
    waitingSince: quietWaiting ? null : waitingSince,
    seconds: view.settings.talk.waitLineSeconds,
    line: waitLineOf(view.waitLines, teacherTurnNo.current + 1),
    onDue: (line) => queue.enqueue([{ text: line, w: "wait" }]),
  });
  // AI 음성(켠 기기만 — 끔이면 soundWaitSince 가 늘 없어 걸리지 않는다): 보낸 뒤 talk.wait_line_seconds 가 찼을 때 글은 왔는데 그 차례의 첫 소리가
  // 아직이고 줄 머리가 소리를 기다리면 맞장구를 그 앞에 끼운다(plan 정한 것 12 · spec 설계 2 '맞장구')
  useWaitLine({
    waitingSince: quietWaiting ? null : soundWaitSince,
    seconds: view.settings.talk.waitLineSeconds,
    line: waitLineOf(view.waitLines, teacherTurnNo.current + 1),
    onDue: (line) => {
      if (
        ttsWaitCutInOf({
          soundWaiting: true,
          fetching: ttsGateRef.current?.isFetching() ?? false,
        })
      )
        queue.cutIn({ text: line, w: "wait" });
    },
  });

  /** 지금 말풍선을 대화 기록에 올린다(다음 선생님 말풍선이 그 아래 새로 그려질 때). */
  function pushBubbleToLog() {
    const entry = liveTeacherEntryOf({
      turnNo: teacherTurnNo.current,
      content: bubble,
      koMeaning,
    });
    // 그 턴의 한국어 문답은 선생님 말 바로 뒤에(곁 말풍선이 사라지는 자리를 기록이 잇는다 — 묶음 5-나). 없으면 지금 그대로
    const ko = koLogPending.current;
    koLogPending.current = [];
    setLog((l) => ko.reduce(talkLogAppend, talkLogAppend(l, entry)));
  }

  /** 새 선생님 행 → 새 말풍선(앞 말풍선은 기록으로, 읽기 줄에 넣음). */
  function showTeacherRow(current: TalkLessonCurrent) {
    pushBubbleToLog();
    teacherTurnNo.current = current.turnNo;
    const next = lessonBubbleOf(current);
    setTurnKey((k) => k + 1);
    setTypedDone(false);
    setTypedLines(0);
    setSoundTrack(SOUND_TRACK_START);
    setPlayed(new Set());
    bubbleLines.current = next.lines.length;
    setBubble(next);
    queue.enqueue(lessonSpokenItemsOf(next, view.level));
  }

  /** 토막 넘김 · '더 이야기하기' · 다시 읽은 자료의 토막 · 자리 · 지금 행 칸을 화면에 둔다(applyMove · openLead 가 함께 쓴다). */
  function applyMoveFields(out: LessonMoveFields) {
    setSegment(out.segment);
    setPosition(out.position);
    setFlash(out.position.flashDontKnow);
    setExplanation(out.current?.explanation);
    explanationRef.current = out.current?.explanation;
    setHints(out.current?.hints ?? []);
    setImageKey(out.current?.imageKey);
    // 이야기 방식: 토막 넘김 · 다시 읽은 자료의 끝 줄 신호(current.chat — 같은 차례면 열림은 무시된다)
    chatOpen(
      out.current
        ? chatTurnOf(view.sessionId, out.current.turnNo, out.current.chat)
        : null,
      queue.isSpeaking(),
    );
  }

  /** 토막 넘김 · '더 이야기하기' · 다시 읽은 자료를 화면에 둔다(새 선생님 행이면 새 말풍선, 짧은 준비면 읽기가 끝난 뒤 쪽지). */
  function applyMove(out: LessonMoveFields) {
    applyMoveFields(out);
    const next = lessonAfterOf(out.step);
    setAfter(next);
    if (next.kind === "prep") {
      setPrepPending(out.prep);
      setPhase("moving");
      return;
    }
    if (out.current && out.current.turnNo !== teacherTurnNo.current)
      showTeacherRow(out.current);
    setPhase("tori");
  }

  /**
   * 토막 넘김 · '더 이야기하기' 결과(lessonMoveActionOf): 새 엔진 신호가 없으면 지금처럼(applyMove), 있으면 그 입구를 아이 말 없는 턴 요청으로
   * 부른다(openLead), 같은 입구를 보내는 중이면 그대로 둔다.
   */
  function applyMoveOutcome(out: LessonMoveFields & { leadTurn?: LeadOpen }) {
    const action = lessonMoveActionOf(out, leadSending.current);
    if (action.kind === "move") applyMove(out);
    else if (action.kind === "lead") void openLead(out, action.open);
  }

  /**
   * 새 엔진의 아이 말 없는 차례(묶음 S3 — 대화 토막의 첫 차례 · '더 이야기하기' 뒤). 서버가 붙인 행이 없으니 토막 · 자리만 두고, 지금 말풍선을
   * 기록으로 올린 뒤 턴 요청을 보낸다. 흘려 받은 선생님 말은 아이 차례 뒤와 같은 꼴로 보이고 읽는다(submit — 끊김 · stale · 쉼 · 실패의
   * 다시 보내기도 같은 꼴, 서버는 그 차례가 쓰이기 전이면 같은 신호 · 쓰인 뒤면 저장한 행을 다시 흘린다). 할 일은 끝 줄이 정한다.
   */
  async function openLead(out: LessonMoveFields, open: LeadOpen) {
    leadSending.current = open;
    applyMoveFields(out);
    setAfter({ kind: "child" });
    pushBubbleToLog();
    // 아이가 말을 멈춘 때가 없는 차례 — 체감 대기를 재지 않는다(submitPlanOf). 신호로 처음 보내므로 앞 말풍선 읽기는 끊지 않는다
    listenEndedAt.current = undefined;
    try {
      await submit(leadOpenBodyOf(view.sessionId, open), "first");
    } finally {
      if (leadSending.current === open) leadSending.current = null;
    }
  }

  /** 실패 줄 · '다시 해 볼래요'(같은 일을 다시). 다른 기기에서 닫혔으면 수업 목록. */
  function moveFailed(
    out: Extract<LessonMoveOutcome, { ok: false }> | undefined,
    again: () => void,
  ) {
    if (out?.reason === "not_found") {
      router.push(LESSONS_PATH);
      return;
    }
    retryAction.current = () => {
      setPhase("moving");
      again();
    };
    setPhase("failed");
  }

  /** 토막 넘김(advanceTalkLesson — 서버가 차례를 본다, AI 없음). */
  async function advance(to: "prep" | "talk") {
    const out = await advanceTalkLesson({
      sessionId: view.sessionId,
      to,
    }).catch(() => undefined);
    if (!out?.ok) {
      moveFailed(out, () => void advance(to));
      return;
    }
    retryAction.current = null;
    applyMoveOutcome(out);
  }

  /** 화면 자료를 다시 읽어 서버의 할 일을 따른다(대화 중 짧은 준비 · 인사 끝 · 대화 첫 질문 차례 — 턴 길은 그 차례를 받지 않는다). */
  async function reload() {
    const fresh = await loadTalkLessonView({
      sessionId: view.sessionId,
    }).catch(() => undefined);
    if (!fresh) {
      retryAction.current = () => {
        setPhase("moving");
        void reload();
      };
      setPhase("failed");
      return;
    }
    retryAction.current = null;
    applyMove(fresh);
  }

  /** 짧은 준비 쪽지를 다 함 → 대화(대화 첫 질문 · 대화 중 연 준비면 'Now let's talk.' + 다음 필수 질문). 다 하지 않아도 넘어간다. */
  function afterPrep() {
    setPrep(null);
    setPhase("moving");
    void advance("talk");
  }

  /** 닫힌 채로 열렸다(정리 토막) — 마무리 첫 장. 표지 farewellOnly 가 있으면 끝인사부터(closedWrapStageOf, 층은 닫은 채). */
  async function openClosedWrap() {
    const out = await readTalkLessonWrap({ sessionId: view.sessionId }).catch(
      () => undefined,
    );
    if (!out?.ok) {
      router.push(LESSONS_PATH);
      return;
    }
    voiceClosing();
    leave(true);
    showWrap(out.wrap);
    if (closedWrapStageOf(out.wrap) === "wrap") {
      setStage("wrap");
      return;
    }
    setClosingMode("first");
    setStage("closing");
  }

  function onSpeech(event: SpeechEvent): SpeechVerdict {
    const step = speakingCounters(counters.current, event, counterLimits);
    counters.current = step.state;
    const code =
      event.type === "error"
        ? event.code
        : event.type === "stalled"
          ? "stalled"
          : "no-result";
    const report = (
      kind: "mic_unavailable" | "mic_stalled" | "speech_silent",
      c: string,
    ) =>
      void reportSessionMic(
        {
          kind,
          code: c || kind,
          browser: readDeviceVerdict().name,
        },
        screenChild?.id,
      ).catch(() => {});
    if (step.verdict === "mic-unavailable") {
      markMicUnavailable(code);
      report("mic_unavailable", code);
      setBlocked("needsMic");
    }
    if (step.verdict === "mic-stalled") {
      report("mic_stalled", code);
      setBlocked("stalled");
    }
    if (step.verdict === "speech-silent") {
      report("speech_silent", "no-speech");
      setBlocked("silent");
    }
    return step.verdict;
  }

  /** 정리 자료를 화면에 둔다. */
  function showWrap(next: WrapView) {
    setWrap(next);
  }

  function showClosed(farewell: { en: string; ko?: string }) {
    // 마무리(끝인사)는 떠남 — 끝인사 줄을 넣기 전에(기계 검토 6절 8). 마무리 단계라 그 뒤의 바꿈 계기는 새로 불러오지 않는다(7-7)
    voiceClosing();
    leave(true);
    setCloseLine(farewell);
    pushBubbleToLog();
    setTurnKey((k) => k + 1);
    bubbleLines.current = 1;
    setBubble({
      lines: [{ t: "s", en: farewell.en }],
      ...(farewell.ko ? { ko: farewell.ko } : {}),
      done: true,
    });
    queue.enqueue([farewell.en]);
    setPhase("closed");
  }

  function abortInflight() {
    inflight.current?.abort();
    inflight.current = null;
    // 기다리는 한국어 질문도 거둔다(그만하기 · 홈 — 늦게 온 답이 정리 화면에서 읽히지 않게, 코드 검토 rev-b5a I-4)
    abortKo();
    // 거둔 턴은 끝 줄이 오지 않는다 — 서버 기다림을 내린다(새 턴이면 submit 이 다시 켠다)
    serverWait(false);
  }

  /** 턴 끝 줄(TalkLessonNext)을 화면에 둔다. chat 은 이야기 방식 끝 줄 신호(없으면 기존 두 방식 — 아무것도 켜지 않음). */
  function applyEnd(n: TalkLessonNext, chat?: ChatEndSignal) {
    // 이 차례 선생님 행 번호는 서버가 싣는다(어림하지 않음 — 검토 M-2)
    teacherTurnNo.current = n.turnNo;
    setSegment(n.segment);
    setPosition((p) => ({
      ...p,
      greetingDone: n.greetingDone,
      talkCount: n.talkCount,
      choice: n.choice,
      closingAsked: n.closingAsked,
      moreRound: n.moreRound,
      moreInRound: n.moreInRound,
      flashDontKnow: n.flashDontKnow,
      silentBlocked: n.silentBlocked,
      stuckInSlot: n.stuckInSlot,
    }));
    setHints(n.hints);
    setImageKey(n.imageKey);
    setExplanation(n.explanation);
    explanationRef.current = n.explanation;
    setFlash(n.flashDontKnow);
    // 이야기 방식 차례(끝 줄을 받은 때가 열림 — 설명 기다림 상한의 기준)
    // 읽는 중인지는 읽기 줄의 지금 상태로(같은 처리 안에서 막 넣은 문장 — 한 덩이로 온 응답, rev-chat-w I-2)
    chatOpen(chatTurnOf(view.sessionId, n.turnNo, chat), queue.isSpeaking());
    if (targetReachedNow(closingAskedBefore.current, n.closingAsked))
      setPraiseAfterReading(true);
    closingAskedBefore.current = n.closingAsked;
    setAfter(lessonAfterEndOf(n, chat));
    if (n.silentBlocked) {
      // 들리지 않음으로 닫힌 자리가 speech.silent_items_max 번 이어짐(7절 막힘 화면 · 부모 알림 — C22, 셈은 서버)
      void reportSessionMic(
        {
          kind: "speech_silent",
          code: "no-speech",
          browser: readDeviceVerdict().name,
        },
        screenChild?.id,
      ).catch(() => {});
      setBlocked("silent");
    }
  }

  /**
   * 턴 하나를 보내고 새 꼴 줄을 받는다(끊김 · stale 은 talk-stream 되풀이 — 같은 시도 id · 아이 말 없는 요청은 같은 본문). 읽기 줄을 끊는지 ·
   * 체감 대기를 재는지는 submitPlanOf(다시 보내는 길은 send "again").
   * quiet 는 이야기 방식 조용함 입구(spec 설계 6 · V 검토 6절): "timer" 는 타이머가 보낸 것 — 버리는 듣기 층에 quiet 를 넣고, 한 번만 보내며(되풀이 없음),
   * 선생님 줄이 오기 전에는 지금 말풍선을 그대로 둔다(줄이 오면 그 말풍선을 기록에 올리고 새 말풍선 — 아이 말풍선 없이 잇달아 쌓임). 줄을 받기 전에
   * 거절 · 끊김 · 오류 · 쉼으로 끝나면 서버 기다림을 내리고 아이 차례를 다시 연다(chatQuietFailOf). "resume" 은 끊긴 조용함 행을 다시 보내는 것
   * (지금 되풀이 길 그대로, 층에 quiet). 둘 다 그 사이 맞장구를 읽지 않는다.
   */
  async function submit(
    body: TalkTurnBody | TalkLeadOpenBody,
    send: SubmitSend = "first",
    quiet?: "timer" | "resume",
  ) {
    const plan = submitPlanOf(body, send);
    // 시간 묶음(tm): 쉬었다 다시 보낸 차례는 버리고, 아이 말 없는 요청이면 앞 차례를 그만 잰다
    if ("lead" in body) listenLog.turnClose();
    else if (send === "again") listenLog.turnDrop(body.clientAttemptId);
    // 아이 차례가 바뀐다 — 그 차례의 한국어 문답은 비운다(숨김 · 실패 셈은 수업 동안 이어진다)
    koResetTurn();
    abortInflight();
    // 기다리는 막힌 뒤 설명은 이 턴으로 무효(rev-chat-w I-1)
    explainGen.current += 1;
    // 앞 차례에 걸린 조용함 타이머는 거둔다(새 턴을 보냄 — 늦게 보내는 쪽)
    if (quietRef.current.phase === "armed")
      quietEvent({ type: "hidden", now: performance.now() });
    const controller = new AbortController();
    inflight.current = controller;
    pendingSend.current = quiet === "timer" ? null : body;
    retryAction.current = () => void submit(body, "again");
    if (quiet === "timer") retryAction.current = () => router.refresh();
    if (plan.cancelReading) queue.cancel();
    setPhase("tori");
    // 이야기 방식 조용함 입구: 층에 quiet(대기 · 열린 죽은 버림 · 닫는 중 · 간격에서 버림을 다시 엶 — spec 설계 6 '고른 길')
    if (quiet) discardRef.current?.quiet();
    // 조용함 요청이면 첫 줄까지 기다림 표지(끊긴 앞 요청이 남긴 표지는 새 요청이 지운다)
    setQuietWaiting(quiet !== undefined);
    // 서버 차례 기다림(끝 줄 · 쉼 줄 · 닫는 줄 · 오류 전 — 그동안 버림의 안전 상한을 세지 않는다, N-1)
    serverWait(true);
    const waitDone = () => serverWait(false);
    let first = true;
    /** 보낸 때(첫 소리 기다림 · 맞장구의 기준 — 되풀이마다 새로). */
    let sentAt = performance.now();
    // 새 차례: 첫 소리 기다림과 이 차례의 소리 셈을 비운다(켜지 않은 기기는 늘 없음)
    soundStartedTurn.current = false;
    listenCut.current = false;
    setSoundWaitSince(null);
    /** 받은 선생님 줄 수(조용함 요청의 실패 갈래 — chatQuietFailOf). */
    let lines = 0;
    /** 보낸 때의 선생님 행 번호(끊긴 조용함 요청의 이어 하기 — chatQuietResumeOf). */
    const sentTurnNo = teacherTurnNo.current;
    /** 타이머 조용함: 첫 줄이 오기 전에는 지금 말풍선을 그대로 둔다. */
    let deferred = quiet === "timer";
    const resetForAttempt = () => {
      setTurnKey((k) => k + 1);
      setTypedDone(false);
      setTypedLines(0);
      setSoundTrack(SOUND_TRACK_START);
      setPlayed(new Set());
      // 새 턴이 흐르는 동안 앞 턴의 그림 · 받침 설명을 붙이지 않는다(끝 줄이 이 턴 값을 다시 싣는다 — 재검토 N-2)
      setImageKey(undefined);
      setExplanation(undefined);
      explanationRef.current = undefined;
      bubbleLines.current = 0;
      setBubble(LESSON_BUBBLE_START);
    };
    const lineIn = () => {
      lines += 1;
      setQuietWaiting(false);
      if (!deferred) return;
      deferred = false;
      // 조용함 차례: 아이 말풍선 없이 지금 말풍선을 기록에 올리고 새 선생님 말풍선을 연다
      pushBubbleToLog();
      resetForAttempt();
    };
    /** 조용함 요청이 줄을 받기 전에 끝남: 서버 기다림을 내리고 아이 차례를 다시 연다(열림은 다시 넣지 않음 — 그 차례 상태는 보냄). */
    const quietFailed = (result: TalkTurnResult | "error" | "resting") => {
      if (quiet !== "timer") return false;
      const next = chatQuietFailOf({ result, lines });
      if (next !== "reopen" && next !== "resume") return false;
      waitDone();
      pendingSend.current = null;
      retryAction.current = null;
      setWaitingSince(null);
      setQuietWaiting(false);
      if (next === "resume") void quietResume(lines, sentTurnNo);
      else setPhase("child");
      return true;
    };
    const firstLine = () => {
      if (!first) return;
      first = false;
      listenLog.turnAt("r", performance.now());
      if (plan.measurePerceived)
        perceived.current = perceivedWaitOf(
          listenEndedAt.current,
          performance.now(),
        );
      setWaitingSince(null);
      // AI 음성: 그 차례의 첫 소리가 아직이면 '생각' · 점 셋을 첫 소리까지 잇는다(켜지 않은 기기는 없음 — 지금처럼 글에서 풀림)
      if (!soundStartedTurn.current)
        setSoundWaitSince(
          ttsSoundWaitOnFirstLine({ ttsOn: ttsDoc !== undefined, sentAt }),
        );
    };
    const handlers = {
      onSentence: (en: string) => {
        lineIn();
        firstLine();
        bubbleLines.current += 1;
        setBubble((b) => lessonBubbleStep(b, { t: "s", en }));
        // 바꿈이 걸린 뒤의 남은 문장은 읽지 않는다(합성 요청 0 — 새 쪽이 기기 음성으로 다시 읽는다, 검토 review-sa M-1)
        if (!switchHolds()) queue.enqueue([{ text: en, w: "tori" }]);
      },
      onKo: (ko: string) => {
        lineIn();
        setBubble((b) => lessonBubbleStep(b, { t: "ko", ko }));
      },
      onAdd: (line: Extract<TalkLessonLine, { t: "add" }>) => {
        lineIn();
        firstLine();
        bubbleLines.current += 1;
        setBubble((b) => lessonBubbleStep(b, line));
        if (!switchHolds()) queue.enqueue([{ text: line.en, w: "card" }]);
      },
      onSound: (line: Extract<TalkLessonLine, { t: "sound" }>) => {
        lineIn();
        firstLine();
        // 쌓기 전 줄 차례를 싣는다(들려줬는지 되찾기 — playedSoundsOf)
        const index = bubbleLines.current;
        bubbleLines.current += 1;
        setBubble((b) => lessonBubbleStep(b, line));
        // 되묻는 차례에 그대로 둔 앞 차례의 소리 줄은 단추만 두고 읽지 않는다(I-1 — 들은 도움 · 힌트 종류의 입력도 그대로)
        if (!isKeptSoundLine(line) && !switchHolds())
          queue.enqueue(lessonSpeakItemsOf(line, view.level, index));
      },
      onEnd: (n: TalkLessonNext, chat?: ChatEndSignal) => {
        lineIn();
        waitDone();
        pendingSend.current = null;
        retryAction.current = null;
        setWaitingSince(null);
        // AI 음성: 그 차례에 읽을 줄이 하나도 없으면(되묻는 차례에 둔 소리 줄만 · 빈 줄) 첫 소리 기다림을 끈다(검토 rev-ma M-2)
        if (!queue.isSpeaking()) setSoundWaitSince(null);
        counters.current = speakingCounters(
          counters.current,
          { type: "next-activity" },
          counterLimits,
        ).state;
        applyEnd(n, chat);
        // 되묻는 차례 뒤 이어받은 도움(접점 마 — 끝 줄 형 TalkLessonNext 의 koCarry 칸, 서버가 칸을 보내는 길은 묶음 4-라). 칸이 없으면 지금
        // 그대로다(상태도 바꾸지 않는다)
        const carried = koCarrySoundsOf(n.koCarry, koKnown.current, {
          lowBand: lowLevel,
        });
        setKoCarried((prev) =>
          carried.length === 0 && prev.length === 0 ? prev : carried,
        );
        setBubble((b) => ({ ...b, done: true }));
      },
      onResting: () => {
        if (quietFailed("resting")) {
          // 쉬는 안내로 간다(떠남은 쉼 효과가 보낸다). 풀리면 다시 연 아이 차례로 돌아온다 — 조용함 요청은 다시 보내지 않는다
          setResting(true);
          return;
        }
        waitDone();
        pendingSend.current = null;
        retryAction.current = null;
        restResend.current = quiet === "timer" ? null : body;
        setQuietWaiting(false);
        setResting(true);
      },
      onBreak: (line: { en: string; ko?: string }) => {
        lineIn();
        // 쉬는 안내는 떠남 — 그 줄을 넣기 전에 층을 닫는다(기계 검토 6절 8). 마무리 단계(7-7)
        voiceClosing();
        leave(true);
        pendingSend.current = null;
        retryAction.current = null;
        setWaitingSince(null);
        bubbleLines.current = 1;
        setBubble({
          lines: [{ t: "s", en: line.en }],
          ...(line.ko ? { ko: line.ko } : {}),
          done: true,
        });
        queue.enqueue([line.en]);
        setPhase("break");
      },
      onClose: (line: Extract<TalkLessonLine, { t: "close" }>) => {
        lineIn();
        // 끝 줄 close 를 받은 뒤는 마무리 단계 — 기다림을 내리기 전에 알려 이 턴에 걸린 바꿈이 닫힌 세션을 새로 불러오지 않게 한다(7-7)
        voiceClosing();
        waitDone();
        pendingSend.current = null;
        retryAction.current = null;
        setWaitingSince(null);
        if (lessonCloseActionOf(line) === "wrap") {
          // 표지가 있는 닫는 줄은 서버가 닫은 뒤라 받은 그 자리에서 층을 닫는다 — 마무리 자료를 읽으러 가기 전(13절 C258 보완 2 (4) · 고침 1)
          if (restCloseClosesLayerOf(line)) leave(true);
          // 참여 완료 뒤 1-가 하루 안전 상한: 정리 → 마무리(8절). 마무리 자료를 못 읽으면 끝인사와 '수업 목록'
          void readTalkLessonWrap({ sessionId: view.sessionId })
            .catch(() => undefined)
            .then((out) => {
              if (out?.ok) {
                showWrap(out.wrap);
                setStage("wrap");
                return;
              }
              showClosed(line.farewell);
            });
          return;
        }
        showClosed(line.farewell);
      },
      onError: () => {
        if (quietFailed("error")) return;
        waitDone();
        setQuietWaiting(false);
        setWaitingSince(null);
        setPhase("failed");
      },
    };
    let result: TalkTurnResult;
    if (quiet === "timer") {
      // 한 번만 보낸다(되풀이가 같은 조용함을 두 번 부르지 않게). 선생님 생각 표시는 켜되 말풍선은 첫 줄까지 그대로
      sentAt = performance.now();
      setWaitingSince(sentAt);
      result = await sendTalkLessonTurn(body, handlers, {
        signal: controller.signal,
      });
    } else {
      result = await sendTalkLessonTurnRetrying(body, handlers, {
        signal: controller.signal,
        refresh: () => router.refresh(),
        onAttempt: () => {
          first = true;
          resetForAttempt();
          sentAt = performance.now();
          listenLog.turnAt("s", sentAt);
          setWaitingSince(sentAt);
        },
      });
    }
    const current = inflight.current === controller;
    if (current) inflight.current = null;
    if (quietFailed(result)) return;
    if (result === "offline" || result === "stale") {
      waitDone();
      setQuietWaiting(false);
      setWaitingSince(null);
      setPhase("offline");
      return;
    }
    // 이 턴이 끝났는데(끝 줄 없이 흐름이 닫힘 포함) 다른 턴이 시작되지 않았으면 바꿈 관리자의 서버 기다림을 내린다 — 기다리던 바꿈이 남아
    // 소리 · 마이크 없이 멈추지 않게(검토 rev-ipad-ma 넘길 조건 2). 층에는 보내지 않는다(범위 밖은 지금 그대로)
    if (current) stopHold.current?.done();
  }

  /**
   * 끊긴 조용함 요청의 이어 하기(rev-chat-s1 6절 W 2 — 같은 요청을 다시 보내지 않음): 화면 자료를 다시 읽어 서버가 받지 않았으면 아이 차례를 다시
   * 열고(열림은 다시 넣지 않음), 서버가 끝냈거나 끊긴 조용함 행이 있으면 판을 다시 읽어 이어 하기 길로 연다(chatQuietResumeOf). 자료를 못 읽었고
   * 선생님 줄을 이미 받았으면 끊김 줄이고, '다시 해 볼래요'가 이 이어 하기를 다시 한다. 읽는 동안은 아이 차례를 열지 않는다(moving).
   */
  async function quietResume(lines: number, turnNo: number) {
    setPhase("moving");
    const fresh = await loadTalkLessonView({ sessionId: view.sessionId }).catch(
      () => undefined,
    );
    const next = chatQuietResumeOf({ fresh, turnNo, lines });
    if (next === "reopen") {
      setPhase("child");
      return;
    }
    if (next === "refresh") {
      router.refresh();
      return;
    }
    retryAction.current = () => void quietResume(lines, turnNo);
    setPhase("offline");
  }

  /** 앞 기록 뒤 끝난 듣기 · 선생님 쪽 발화 감시의 요약(C149 · 정한 것 10 — 글 · 소리 없음). */
  function takeClientListen(): ClientListen {
    return withSpeakHitches(
      {
        br: readDeviceVerdict().name,
        r3d: layerRef.current?.render === "3d",
        // 바꿈 · 새로 열기 안내 직전에 둔 것이 있으면 앞에 붙인다(한 번)
        listens: [
          ...takeStashedListens(view.sessionId),
          ...listenLog.take(),
        ].slice(-CLIENT_LISTENS_MAX),
        mf: counters.current.micFailures,
      },
      hitchLog.take(),
    );
  }

  /**
   * 한국어 질문 하나를 보내고 답을 곁 말풍선 · 소리로 잇는다(접점 다). 회화 턴은 부르지 않고 위 띠의 셈도 오르지 않는다. 기다리는 동안은 회화 턴과
   * 같다(선생님 창 '생각' · 점 셋 · talk.wait_line_seconds 뒤 맞장구 · 버리는 듣기의 서버 기다림 알림). 그동안 아이 차례의 단추는 꺼진다.
   */
  async function askKo({
    question,
    hintOpened,
  }: {
    question: string;
    hintOpened: number;
  }) {
    if (koAsking.current) return;
    koAsking.current = true;
    // 한국어 질문은 조용함 타이머를 거두는 입력이다(korean_help — spec 설계 6 · AC-6, 코드 검토 rev-bk 4절). 도움이 기한 전에 끝나 아이 차례로 돌아와도
    // 선생님이 끼어들지 않게, 단추 쪽의 누름 보고와 관계없이 여기서 넣는다
    quietInput("korean_help");
    const gen = ++koGen.current;
    const controller = new AbortController();
    koInflight.current = controller;
    /** 이 질문이 아직 살아 있는가(끊김 · 그만하기 · 홈 · 정리 · 틀이 사라짐 뒤의 답은 그리지도 읽지도 않는다). */
    const live = () =>
      gen === koGen.current &&
      !controller.signal.aborted &&
      stageNow.current === "talk";
    setKoNotice(undefined);
    setPhase("ko_help");
    setKoPending(question);
    setKoWaitingSince(performance.now());
    serverWait(true);
    // 새 질문은 새 시도 id. 같은 id 로 다시 보내는 때는 응답 실패 · 끊김뿐이다(plan '접점 다 · 라 보충' — 서버가 저장된 답을 돌려준다)
    const body = fitTalkRequestBody({
      sessionId: view.sessionId,
      clientAttemptId: crypto.randomUUID(),
      question,
      hint: { opened: hintOpened },
      // 이 질문까지의 듣기 요약(한국어 듣기는 언어 칸 lg 가 있다 — 다음 영어 턴의 요약에 섞이지 않게 여기서 꺼낸다, 코드 검토 묶음 3 O-2)
      clientListen: takeClientListen(),
    });
    const send = () => sendTalkKoHelp(body, { signal: controller.signal });
    let reply = await send();
    for (
      let tries = 0;
      live() &&
      tries < OFFLINE_RETRIES_MAX &&
      (reply.t === "offline" || reply.t === "error") &&
      navigator.onLine;
      tries++
    ) {
      await new Promise((r) => window.setTimeout(r, OFFLINE_RETRY_MS));
      if (!live()) break;
      reply = await send();
    }
    // 끊긴 질문의 정리는 끊은 쪽(abortKo)이 이미 했다. 끊지 않았는데 대화 장면을 떠났으면 여기서 거둔다
    if (!live()) {
      if (gen === koGen.current) abortKo();
      return;
    }
    koInflight.current = null;
    serverWait(false);
    koAsking.current = false;
    setKoPending(null);
    setKoWaitingSince(null);
    /** 아이 차례로 돌린다(그 사이 차례가 바뀌었으면 그대로 — 한국어 처리 중일 때만). */
    const reopen = () => setPhase((p) => (p === "ko_help" ? "child" : p));
    switch (reply.t) {
      case "ok": {
        const help = reply.help;
        // 저장된 답으로 돌아온 도움이 지금 아이 차례의 것이 아니면 그리지 않는다(plan '접점 다 · 라 보충')
        if (help.turnNo !== teacherTurnNo.current) {
          reopen();
          return;
        }
        const key = `${help.turnNo}:${help.seq}`;
        const sound = koHelpSoundOf(help, {
          lowBand: lowLevel,
          soundPauseMs: koSet.soundPauseMs,
        });
        const entry: KoHelpTurnEntry = {
          turnNo: help.turnNo,
          seq: help.seq,
          heard: true,
          replays: 0,
        };
        koEntries.current = [...koEntries.current, entry];
        // 차례가 바뀌어 곁 말풍선이 사라지면 대화 기록이 잇는다(가르친 표현 글 · 한국어 뜻 포함 — 묶음 5-나 · C266)
        const logEntry = koLogEntryOf(help, { lowBand: lowLevel });
        if (logEntry)
          koLogPending.current = [
            ...koLogPending.current.filter((e) => e.key !== logEntry.key),
            logEntry,
          ];
        koKnown.current = [...koKnown.current, help];
        setKoTaught((list) =>
          koTaughtOf([...list.map((teachEn) => ({ teachEn })), help]),
        );
        setKoExchanges((list) => [
          ...list,
          {
            key,
            question: help.question,
            sayKo: help.sayKo ?? "",
            // 가르친 표현 글과 한국어 뜻은 모든 단계에서 함께 보인다(C266)
            ...koTaughtTextOf(help, { lowBand: lowLevel }),
            listenButton: lowLevel && sound.kind === "taught",
            retry: "none",
          },
        ]);
        if (sound.kind === "taught") {
          koSounds.current.set(key, {
            key,
            text: sound.text,
            low: lowLevel,
            waitOpen: sound.waitOpen,
            started: false,
            track: SOUND_TRACK_START,
            entry,
            heardBefore: false,
            settled: false,
            dropped: false,
          });
          koWaitKey.current = key;
          if (lowLevel) entry.heard = false;
          queue.enqueue([
            {
              text: sound.text,
              w: "tori",
              ko: lowLevel ? "taught_low" : "taught",
              koKey: key,
              ...(sound.pauseMs > 0 ? { pauseMs: sound.pauseMs } : {}),
            },
          ]);
          if (!sound.waitOpen) reopen();
          return;
        }
        // 뜻 · 불분명 · 그 밖 · 대신 줄: 선생님의 지금 말을 소리 줄까지 한 번 다시 읽고 바로 연다(말풍선을 누른 것과 같다)
        koWaitKey.current = null;
        queue.enqueue(lessonSpokenItemsOf(bubble, view.level));
        reopen();
        return;
      }
      case "resting":
        // 'AI 쉬는 중' 안내(회화 턴의 resting 과 같다 — 수업은 닫지 않고, 풀리면 같은 아이 차례로 돌아온다. 질문은 다시 보내지 않는다)
        restResend.current = null;
        reopen();
        setResting(true);
        return;
      case "stale":
        // 수업 상태가 바뀌었다 — 단추가 꺼진 채 남지 않게 아이 차례로 돌리고 화면 자료를 새로 읽는다(코드 검토 rev-b5a I-3)
        reopen();
        router.refresh();
        return;
      case "off":
        // 되돌림 스위치가 꺼졌다 — 그 수업 동안 숨기고 왜 없어졌는지 안내 줄에 남긴다(글은 아이 차례가 그 턴의 힌트 상태로 고른다 — C226 보완 2 (5))
        setKoHidden(true);
        setKoNotice({ kind: "unavailable" });
        reopen();
        return;
      case "offline":
        setKoNotice({ kind: "text", text: TALK_TEXT.offline });
        reopen();
        return;
      case "aborted":
        reopen();
        return;
      default:
        // 오류: 단추가 남으므로 '한 번 더 물어봐요'(C226 보완 2 (5) — 아이 차례가 koAskNoticeTextOf 로 그린다)
        setKoNotice({ kind: "retry" });
        reopen();
        return;
    }
  }

  /** 1~3단계 '알려 준 말 듣기': 그 도움의 가르친 표현을 다시 읽는다(그 아이 차례가 열려 있는 동안 몇 번이든 — 도움마다 제 표현, I-6). */
  function koReplay(key: string) {
    const sound = koSounds.current.get(key);
    if (!sound) return;
    quietInput("replay");
    speech?.unlockFromGesture();
    sound.entry.replays += 1;
    queue.replay([
      {
        text: sound.text,
        w: "tori",
        ko: sound.low ? "taught_low" : "taught",
        koKey: key,
      },
    ]);
  }

  /** 이어받은 차례의 '알려 준 말 듣기'(1~3단계 — 되묻는 차례 앞에서 알려 준 표현을 다시 읽는다, 접점 마). */
  function koCarryReplay(sound: KoCarrySound) {
    quietInput("replay");
    speech?.unlockFromGesture();
    queue.replay([{ text: sound.text, w: "tori", ko: "taught_low" }]);
  }

  function onChildSend(send: ChildSend) {
    setFlash(false);
    // 지금 말풍선과 보낸 아이 말을 기록에 올린다(인식 글 · '잘 모르겠어요' · '못 들었어요' — 4절 대화 기록, 바로 보낸 턴도)
    pushBubbleToLog();
    setLog((l) =>
      talkLogAppend(l, childLogEntryOf(teacherTurnNo.current, send.input)),
    );
    const body = fitTalkRequestBody<TalkTurnBody>({
      sessionId: view.sessionId,
      clientAttemptId: crypto.randomUUID(),
      input: send.input,
      hint: send.hint,
      ...(send.listenEndSeconds === undefined
        ? {}
        : { listenEndSeconds: send.listenEndSeconds }),
      ...(send.confirmSkipped === undefined
        ? {}
        : { confirmSkipped: send.confirmSkipped }),
      ...(perceived.current === undefined
        ? {}
        : { prevPerceivedWaitMs: perceived.current }),
      clientListen: takeClientListen(),
      // 이야기 방식: 후보 수를 넘긴 차례의 인식기 칸(다른 후보 글은 이 본문에만 — spec 설계 11). 없으면 칸 없음
      ...(send.recognizer === undefined ? {} : { recognizer: send.recognizer }),
      // 그 아이 차례에서 받은 한국어 도움(없으면 칸 자체가 없다 — AC-N26)
      ...koHelpTurnPartOf(koEntries.current),
    });
    perceived.current = undefined;
    listenEndedAt.current = send.listenEndedAt;
    // 앞 차례의 시간 묶음은 위 요약에 실렸다 — 이 차례를 새로 잰다
    const confirm = send.confirmTime;
    listenLog.turnSent({
      id: body.clientAttemptId,
      ...(send.input.mode === "dont_know" && send.input.nospeech !== true
        ? { dontKnowAt: send.listenEndedAt }
        : {}),
      ...(confirm === undefined ? {} : { confirmEnd: confirm.end }),
      ...(confirm?.from === undefined
        ? {}
        : { confirmFrom: confirm.from, confirmTo: confirm.to }),
    });
    void submit(body);
  }

  /** '홈': 참여 완료 전이면 그대로(진행), 뒤면 닫히고 마무리 첫 장 뒤 홈. 막힘 · 쉼의 '홈'은 바로 홈. 정리 · 마무리 중이면 바로 홈. */
  async function home({ firstCard = true }: { firstCard?: boolean } = {}) {
    // 떠나는 중에는 조용함 요청을 보내지 않는다(그 차례를 거둠)
    quietEvent({ type: "hidden", now: performance.now() });
    setBusy(true);
    // 홈은 떠남(마무리 첫 장 · 홈으로 — 층을 닫는다). 바꿈 관리자를 먼저 거둔다(마무리 단계로 둔 뒤 — 마무리 첫 장은 7-7, 홈으로 가면 지킴
    // 조각이 새로 불러온다)
    voiceLeave();
    leave(true);
    abortInflight();
    queue.cancel();
    if (stage !== "talk") {
      router.push("/");
      return;
    }
    const out = await leaveTalkLesson({ sessionId: view.sessionId }).catch(
      () => undefined,
    );
    if (firstCard && out?.ok && out.closed && out.wrap) {
      setBusy(false);
      showWrap(out.wrap);
      setClosingMode("first");
      setStage("closing");
      return;
    }
    router.push("/");
  }

  /**
   * '그만하기'(정한 것 12 · 3.3 끝난 길 표): 서버가 참여가 거의 없다고 하면(needs_confirm) 확인 쪽지(C34) — 쪽지를 묻는 동안 대화는 그대로다.
   * 아니면 정리 → 마무리(끝맺음은 응답 뒤 — C33 · AC-8c).
   */
  async function stop(confirmed: boolean) {
    setBusy(true);
    stopping.current = true;
    // 응답을 기다리는 동안 진행 중 턴의 끝이 기다리던 바꿈의 새로 불러오기를 하지 않게(검토 review-sa I-2)
    stopHold.current?.begin();
    const out = await stopTalkLesson({
      sessionId: view.sessionId,
      confirmed,
    }).catch(() => undefined);
    stopping.current = false;
    setBusy(false);
    /** 확인 쪽지 · 실패로 돌아옴: 진행 중 턴이 없으면 그동안 넘기지 않은 서버 기다림 끝을 관리자에 한 번 넘긴다. */
    const backToTalk = () =>
      stopHold.current?.settle({
        accepted: false,
        turnInFlight: inflight.current !== null || koAsking.current,
      });
    if (out && !out.ok && out.reason === "needs_confirm") {
      backToTalk();
      setConfirmStop(true);
      return;
    }
    if (out && !out.ok && out.reason === "not_found") {
      // 세션이 없어 수업 목록으로 떠난다 — 바꿈 관리자를 먼저 거둔다(떠나는 길의 차례 약속)
      voiceLeave();
      stopHold.current?.settle({ accepted: true, turnInFlight: false });
      router.push(LESSONS_PATH);
      return;
    }
    if (!out?.ok) {
      backToTalk();
      retryAction.current = () => {
        setPhase("moving");
        void stop(confirmed);
      };
      setPhase("failed");
      return;
    }
    // 받아들여진 그만하기는 떠남 — 서버 기다림을 내리기 전에 바꿈 관리자를 마무리 단계로 두고 거둔다(7-7, 관리자의 차례 약속)
    voiceLeave();
    stopHold.current?.settle({ accepted: true, turnInFlight: false });
    abortInflight();
    queue.cancel();
    // 서버가 받아들였고 표지가 있으면 끝인사 앞에 층을 닫는다(13절 C258 보완 2 (4)) — 확인 쪽지 · 실패 갈래는 위에서 돌아가 층이 그대로다
    if (wrapClosesLayerOf(out.wrap)) leave(true);
    retryAction.current = null;
    // 지금 말풍선(마지막 선생님 말)도 정리의 대화 기록 칸에 남긴다(묶음 11 재검토 N-4 (라))
    pushBubbleToLog();
    showWrap(out.wrap);
    setStage("wrap");
  }

  /** '더 이야기하기'(정한 것 11 — 앱이 더 이야기할 거리 하나를 붙임, AI 호출 · 턴 셈 없음). */
  async function more() {
    setBusy(true);
    setPhase("moving");
    const out = await chooseLessonMoreTalk({
      sessionId: view.sessionId,
    }).catch(() => undefined);
    setBusy(false);
    if (!out?.ok) {
      moveFailed(out, () => void more());
      return;
    }
    retryAction.current = null;
    applyMoveOutcome(out);
  }

  // 이야기 방식: 타이머가 보낼 때가 되면 조용함 입구를 한 번(층의 quiet · 서버 기다림 · 아이 차례 닫기를 같은 처리 안에서 — submit)
  sendQuietRef.current = () => {
    void submit(leadOpenBodyOf(view.sessionId, "quiet"), "first", "timer");
  };
  quietAllowed.current =
    phase === "child" &&
    stage === "talk" &&
    blocked === undefined &&
    !resting &&
    !busy &&
    !confirmStop &&
    started &&
    noticeSeen;
  /** 이야기 방식 힌트 단 하나(힌트 받는 서버 액션 — 응답 읽기는 talk-stream chatHintReplyOfRaw 한 곳). */
  const chatHintFetch: ChatHintFetch = async ({ tier, retry }) => {
    setNudge(false);
    const raw = await revealTalkLessonHint({
      sessionId: view.sessionId,
      tier,
      ...(retry > 0 ? { retry } : {}),
    }).catch(() => undefined);
    return chatHintReplyOfRaw(raw);
  };

  // 버리는 듣기 층의 화면 몫(층이 없으면 넘기지 않는다 — 아이 차례 · 따라 말하기가 지금 그대로)
  const turnDiscard: TurnDiscard | undefined =
    discardLayer && discardView
      ? {
          view: discardView,
          again: discardLayer.again,
          dontKnow: discardLayer.dontKnow,
          listenAuto: discardLayer.listenAuto,
          soundEnd: discardLayer.soundEnd,
        }
      : undefined;
  const followDiscard: FollowDiscard | undefined =
    discardLayer && discardView
      ? {
          view: discardView,
          listenAuto: discardLayer.listenAuto,
          soundEnd: discardLayer.soundEnd,
          again: (word) => {
            followWord.current = followWordStep(followWord.current, {
              kind: "again",
              word,
            });
            discardLayer.again();
          },
          card: (word) => {
            followWord.current = followWordStep(followWord.current, {
              kind: "card",
              word,
            });
            return () => {
              followWord.current = followWordStep(followWord.current, {
                kind: "leave",
                word,
              });
            };
          },
        }
      : undefined;
  const followEnv: FollowEnv = {
    sessionId: view.sessionId,
    speech,
    level: view.level,
    lowLevel,
    englishName: view.englishName,
    teacherName,
    rate,
    homophones: view.homophones,
    settings: {
      speech: view.settings.speech,
      talkSpeech: view.settings.talkSpeech,
      matchPhraseLevels: view.settings.ui.matchPhraseLevels,
      autoNextSeconds: view.settings.ui.autoNextSeconds,
      hintReadMatch: view.settings.talk.hintReadMatch,
      waitHintSeconds: view.settings.ui.waitHintSeconds,
    },
    onSpeech,
    onNextItem: () => {
      counters.current = speakingCounters(
        counters.current,
        { type: "next-activity" },
        counterLimits,
      ).state;
    },
    onListening: setListening,
    onPraise: praise,
    clientListen: takeClientListen,
    saveFollow: lessonFollowSaver({
      sessionId: view.sessionId,
      clientListen: takeClientListen,
    }),
    discard: followDiscard,
    ...(childTts ? { tts: childTts } : {}),
    voiceSwitched: voicePath === "device",
  };

  const teacherState = teacherStateOf({
    listening,
    thinking: ttsThinkingOf({ waitingSince, koWaitingSince, soundWaitSince }),
    speaking: speakingNow || shortSpeaking,
    praiseUntil: praiseClock?.until ?? null,
    now: praiseClock?.now ?? 0,
  });
  const windowShown = teacherWindowShown({
    hasTeacher: view.teacher !== null,
    blocked: blocked !== undefined,
    resting,
    stage,
  });
  const layer = useTeacherLayer();
  const layerRef = useRef(layer);
  layerRef.current = layer;
  useEffect(() => {
    if (micChecked && windowShown) layer?.want();
  }, [layer, micChecked, windowShown]);
  useEffect(() => {
    layer?.setPose(teacherState, reducedMotion);
  }, [layer, teacherState, reducedMotion]);
  useEffect(() => {
    if (stage === "closing") layer?.close();
  }, [layer, stage]);

  const inPrep = phase === "prep" && prep !== null;
  // 듣기 기록에 토막이 바뀐 것을 알린다(sc — 13절 C301 보완 1, 화면과 듣기는 바뀌지 않는다)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 토막이 바뀔 때마다
  useEffect(() => {
    listenLog.scene();
  }, [stage, segment, inPrep]);
  // 수업 안 한국어로 묻기: 인사 · 대화 · 더 이야기하기 토막의 아이 차례(마무리 물음 · 제안 턴은 아님 — 서버 koAskTurnOpenOf 와 같은 자리)
  const koTurn =
    koSet.on &&
    (phase === "child" || phase === "ko_help") &&
    position.choice === null &&
    (KO_ASK_SEGMENTS as readonly string[]).includes(segment);
  const childKoAsk: ChildKoAsk | undefined = koTurn
    ? {
        rule: koAskEndRuleOf(view.settings.speech, {
          level: view.level,
          endSilenceMs: koSet.endSilenceMs,
          lang: koSet.lang,
        }),
        confirmMs: koSet.confirmMs,
        failHideAfter: koSet.failHideAfter,
        hidden: koHidden,
        fails: koFails,
        onFails: (fails, hide) => {
          setKoFails(fails);
          if (hide) setKoHidden(true);
        },
        busy: phase === "ko_help",
        notice: koNotice,
        onNotice: setKoNotice,
        taught: koTaught,
        onAsk: (ask) => void askKo(ask),
        tip: koTipUnseen,
        onTipShown: () => {
          if (koTipMarked.current) return;
          koTipMarked.current = true;
          setKoTipUnseen(false);
          void markTalkNotice(
            { kind: "talk_ko_ask_tip" },
            screenChild?.id,
          ).catch(() => {});
        },
      }
    : undefined;
  // 1~3단계 그림 턴(C32 — 그림 파일이 있을 때만, 말풍선 옆에 크게)
  const picture =
    lowLevel && imageKey !== undefined ? view.pictures[imageKey] : undefined;
  const inDialogue = segment === "talk" || segment === "more_talk";
  const soundRetry = soundRetryStepOf(soundTrack, { canSkip: true });

  // 으뜸 단추 줄(아이 차례 · 두 단추 · 정리의 말하기 — 수업 판의 마지막 조각)이 열리거나 판이 자라거나 기기를 돌리면 보는 창 안으로
  // (화면 검토 I-2 — 버리는 듣기 기기의 child-turn 처리를 모든 기기로 넓힘). 세로(가로는 마무리 제안 · 정리만)에서는 기록 칸 높이를 남는 높이에 맞춰
  // 쪽을 넘기지 않고, 낮은 보는 창에서만 으뜸 단추 묶음의 아래 끝까지 움직임 없이 넘긴다(keepLessonInView · C241 보완 4 · 5 · S5 fix 7 · 8). 이미
  // 보이면 그대로다. 선생님 차례에는 쪽을 넘기지 않고 칸 높이만 앞 아이 차례의 보통 높이로 다시 잰다(D-6)
  const panelRef = useRef<HTMLElement>(null);
  const panelOpen =
    !blocked &&
    !resting &&
    Boolean(view.teacher) &&
    started &&
    noticeSeen &&
    !(stage === "closing" && wrap);
  const wrapShown = stage === "wrap" && Boolean(wrap);
  const keepActive =
    panelOpen && lessonKeepInViewOf({ wrapShown, inPrep, phase });
  const fitOnly =
    panelOpen && !keepActive && lessonFitOnlyOf({ inPrep, phase });
  const fitLandscape = lessonFitLandscapeOf({
    wrapShown,
    phase,
    koAsk: koSet.on,
  });
  // 앞 아이 차례에 잰 칸 아래 조각의 가장 작은 높이(잠깐 생긴 짧은 말 · 확인 칸을 뺀 보통 높이 — 선생님 차례의 칸 높이를 이 값으로 셈)
  const childBelow = useRef<number | undefined>(undefined);
  // 지금 차례에 한국어 도움이 닿았는가(문답 · 답을 기다리는 질문 · 한국어 안내 · 도움 처리 중). 남는 쪽 넘김을 거두는 일(settle)은 이런 차례에만
  // 건다 — 스위치가 켜져 있어도 한국어로 묻지 않는 차례는 고치기 전과 똑같이 움직인다(13절 C226 보완 2 (1). 수업 전체에 걸면 묻지 않는 차례의
  // 쪽 넘김까지 달라져, 재현 틀 chat-log-remount 의 흔들림이 6번 가운데 1번에서 3번으로 늘었다). 효과의 의존 배열을 건드리지 않게 ref 로 읽는다
  const koTouched = useRef(false);
  koTouched.current =
    koSet.on &&
    (koExchanges.length > 0 ||
      koPending !== null ||
      koNotice !== undefined ||
      phase === "ko_help");
  // 그린 바로 뒤 한 번 맞춘다 — 아이 차례 조각이 짧은 말 · 안내 줄에 따라 스스로 하는 화면 안 넘김(child-turn 의 효과)이 맞춘 배치를 보게(D-5)
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (keepActive && panel) keepLessonInView(panel, { fitLandscape });
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: 차례 · 단계 · 지금 턴이 바뀔 때 다시 건다
  useEffect(() => {
    const panel = panelRef.current;
    if (!(keepActive || fitOnly) || !panel) return;
    // 다음 그림에서 한 번 — 크기 알림 안에서 칸 높이를 바꾸면 알림이 같은 그림에 다 닿지 못한다(ResizeObserver loop)
    let frame = 0;
    let rotated = false;
    let least = Number.POSITIVE_INFINITY;
    const run = () => {
      const out = keepLessonInView(panel, {
        fitLandscape,
        fitOnly,
        belowFloor: fitOnly ? childBelow.current : undefined,
        turned: rotated,
        // 한국어 도움이 닿은 차례: 아래 조각이 작아지면 남는 쪽 넘김을 거둔다(C226 보완 2 (1) — 묻지 않는 차례 · 수업은 그대로)
        settle: koTouched.current,
      });
      rotated = false;
      if (phase === "child" && out.below !== undefined) {
        least = Math.min(least, out.below);
        childBelow.current = least;
      }
    };
    const keep = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(run);
    };
    const turn = () => {
      rotated = true;
      keep();
    };
    keep();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(keep);
    // 판 · 기록 칸 · 지금 턴(칸 안에서 자람) · 아이 화면 한 장(위 띠 · 선생님 창의 높이가 바뀌어 칸의 위 끝이 움직임)
    for (const el of [
      panel,
      panel.querySelector("[data-talk-log]"),
      panel.querySelector("[data-talk-log-now]"),
      panel.closest("[data-child-screen]"),
    ])
      if (el) observer?.observe(el);
    const turned = window.matchMedia("(orientation: portrait)");
    turned.addEventListener("change", turn);
    // 보는 창 높이(사파리 도구 막대가 나고 짐 · 확대를 풂)가 바뀌면 남는 높이를 다시 잰다
    const viewport = window.visualViewport ?? window;
    viewport.addEventListener("resize", keep);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      turned.removeEventListener("change", turn);
      viewport.removeEventListener("resize", keep);
    };
  }, [keepActive, fitOnly, fitLandscape, phase, stage, turnKey]);

  let body: ReactNode;
  let panelShown = false;
  if (blocked === "mic-reopen") {
    body = (
      <TalkPaper data-blocked={blocked}>
        {/* 되살림 차례의 끝(13절 C292 (3)): 새로 열기 안내 · 행동은 '홈' 하나 */}
        <MicReopenGuide
          busy={busy}
          resumable={lessonResumableOf({
            stage,
            segment,
            closingAsked: position.closingAsked,
            choice: position.choice,
          })}
          home={{ onClick: () => void home({ firstCard: false }) }}
        />
      </TalkPaper>
    );
  } else if (blocked) {
    body = (
      <TalkPaper data-blocked={blocked}>
        {/* 막힘 판(7절 '막힘 화면' · [승인 UX3]): 큰 '다시 해 볼래요' · 작은 '홈' */}
        <MicBlockedPanel
          kind={blocked}
          ipadSafari={ipadSafari}
          busy={busy}
          retry={{
            speech,
            disabled: busy,
            onRecovered: () => {
              counters.current = speakingCountersStart();
              setBlocked(undefined);
            },
          }}
          home={{ onClick: () => void home({ firstCard: false }) }}
        />
      </TalkPaper>
    );
  } else if (resting) {
    body = (
      <TalkPaper data-talk-rest="">
        <AiRest
          busy={busy}
          teacherName={teacherName}
          onHome={() => void home({ firstCard: false })}
          retry={restRetry}
        />
      </TalkPaper>
    );
  } else if (!view.teacher) {
    body = (
      <TeacherChoice
        choices={view.teacherChoices}
        speech={speech}
        rate={rate}
        onChosen={() => router.refresh()}
        tts={childTts}
      />
    );
  } else if (!started) {
    body = (
      <TalkStart
        first={introFirst}
        teacherName={teacherName}
        disabled={!speech}
        onStart={() => {
          speech?.unlockFromGesture();
          setStarted(true);
          if (introFirst)
            void markTalkNotice({ kind: "talk_intro" }, screenChild?.id).catch(
              () => {},
            );
        }}
      />
    );
  } else if (!noticeSeen) {
    body = (
      <MicNotice
        speech={speech}
        onOk={() => {
          speech?.unlockFromGesture();
          markMicNoticeSeen();
          setNoticeSeen(true);
        }}
        onUnavailable={(code) => onSpeech({ type: "error", code })}
      />
    );
  } else if (stage === "closing" && wrap) {
    body = (
      <ClosingCards
        wrap={wrap}
        farewell={closingFarewellOf(bye, view.englishName)}
        teacherName={teacherName}
        lowLevel={lowLevel}
        mode={closingMode}
        waitHintSeconds={view.settings.ui.waitHintSeconds}
        onListen={(word) => {
          speech?.unlockFromGesture();
          queue.replay([word]);
        }}
        onHome={() => router.push("/")}
        onLessons={() => router.push(LESSONS_PATH)}
      />
    );
  } else {
    let main: ReactNode;
    if (stage === "wrap" && wrap)
      main = (
        <>
          {/* 정리에도 대화 기록 칸 — 오늘 쓸 말이 든 아이 말 줄이 한 번 반짝인다(03절 92줄, 꼴은 UI · UX 묶음 6) */}
          <WrapLog
            entries={log}
            words={wrap.metWords.map((w) => w.word)}
            lemmaEntries={view.lemmaEntries}
            englishName={view.englishName}
            teacherName={teacherName}
            listening={listening}
            onReplay={(texts) => {
              speech?.unlockFromGesture();
              queue.replay(texts);
            }}
          />
          <LessonWrapUp
            lines={wrap.lines}
            farewell={wrap.farewell}
            env={followEnv}
            closingFarewell={async () => {
              const { closing, bye } = await wrapFarewellOf(
                () => talkClosingStatus({ sessionId: view.sessionId }),
                wrap.farewell,
                { farewellOnly: wrap.farewellOnly === true },
              );
              setBye(bye);
              return closing;
            }}
            onDone={() => {
              // 마무리는 떠남 — 층을 닫는다(정리 따라 말하기는 떠남이 아님)
              voiceClosing();
              leave(true);
              setClosingMode("full");
              setStage("closing");
            }}
          />
        </>
      );
    else if (inPrep && prep)
      main = (
        <PrepNote
          key={prep.place}
          prep={prep}
          band={view.spec.band}
          pictures={view.pictures}
          env={followEnv}
          onDone={afterPrep}
          // 끝낸 낱말을 쪽지 상태에 더한다 — 막힘 판이 쪽지를 내렸다 풀려 다시 그리면 막힌 그 낱말부터(7절 32줄 · e2e 분류 N1)
          onWordDone={(index) =>
            setPrep((p) => (p ? prepWithDone(p, index) : p))
          }
        />
      );
    panelShown = true;
    // 들려준 소리 줄만 들은 도움이다(07절 34줄 — 바로 보내기 견줌 · 힌트 종류 '영어' 기록)
    const heard = childHeardOf(playedSoundsOf(bubble, played));
    body = (
      <section
        ref={panelRef}
        data-talk-panel=""
        data-talk-phase={phase}
        data-talk-lesson=""
        data-talk-reading={queue.speaking ? "" : undefined}
        className="relative flex min-w-0 flex-1 flex-col gap-5 bg-paper px-6 py-6 shadow-postit landscape:gap-3 landscape:py-4"
      >
        <span
          aria-hidden
          className="absolute -top-3 left-1/2 h-7 w-28 -translate-x-1/2 -rotate-2 bg-postit-talk/90"
        />
        {main ? (
          <>
            {main}
            {phase === "offline" || phase === "failed" ? (
              <TroubleLine phase={phase} retry={retryAction.current} />
            ) : null}
          </>
        ) : (
          <>
            {/* 대화 기록 칸(묶음 10 — 지난 턴이 위로, 지금 말풍선이 맨 아래). 짧은 준비 · 정리에는 없다(4절 대화 기록 행) */}
            <TalkLog
              entries={log}
              englishName={view.englishName}
              teacherName={teacherName}
              // 조용함 요청 뒤 선생님 줄이 오기 전에는 다시 듣기를 막는다(그 사이 다른 읽기를 넣지 않음). 한국어 질문 처리 중 · 소리 앞 쉼도 같다
              listening={listening || quietWaiting || phase === "ko_help"}
              bottomKey={turnKey}
              onPinnedChange={logPinnedChange}
              onReplay={(texts) => {
                quietInput("replay");
                speech?.unlockFromGesture();
                queue.replay(texts);
              }}
            >
              <LessonToriBubble
                key={turnKey}
                content={bubble}
                level={view.level}
                englishName={view.englishName}
                teacherName={teacherName}
                // 한국어 도움이 떠 있는 동안 지금 질문을 기록 칸 맨 위에 붙여 둔다(C266 고침 2)
                pinned={
                  koExchanges.length > 0 ||
                  koPending !== null ||
                  koCarried.length > 0
                }
                soundWait={soundWaitSince !== null}
                waiting={waitingSince}
                waitSeconds={view.settings.ui.waitHintSeconds}
                // 이야기 방식: 조용함 요청 뒤 말풍선 아래 기다림 칸 · 막힌 뒤 설명의 한 줄 자리(C243 보완 7 (3) · (4))
                quietWait={chatQuietWaitOf({ quietWaiting, waitingSince })}
                explainSlot={chatExplainSlotOf({
                  turn: chatTurn,
                  done: bubble.done,
                })}
                {...(explanation ? { explanation } : {})}
                {...(picture ? { picture } : {})}
                listening={listening || quietWaiting || phase === "ko_help"}
                soundRetry={soundRetry}
                soundless={{
                  ...soundless,
                  noticeMs: view.settings.speech.skipNoticeMs,
                }}
                answerTip={answerTipShownOf({
                  seen: view.noticesSeen.talk_answer_tip,
                  tipTurn: answerTipTurn,
                  turn: turnKey,
                })}
                onAnswerTipShown={() => {
                  if (answerTipMarked.current) return;
                  answerTipMarked.current = true;
                  setAnswerTipTurn(turnKey);
                  void markTalkNotice(
                    { kind: "talk_answer_tip" },
                    screenChild?.id,
                  ).catch(() => {});
                }}
                onFirstDrawn={() => listenLog.turnAt("g", performance.now())}
                onAllTyped={(done) => {
                  setTypedDone(done);
                  setTypedLines(lessonShownEnglishOf(bubble).length);
                }}
                onReplay={() => {
                  quietInput("replay");
                  speech?.unlockFromGesture();
                  queue.replay(lessonSpokenItemsOf(bubble, view.level));
                }}
                onSound={(items) => {
                  quietInput("sound_line");
                  speech?.unlockFromGesture();
                  queue.replay(items);
                }}
              />
              {/* 한국어 문답: 지금 질문 턴 아래 곁 말풍선(B1 '한국어 도움' 딱지). 기다리는 동안은 질문과 점 셋 */}
              {koExchanges.map((exchange) => (
                <KoHelpBubble
                  key={exchange.key}
                  exchange={exchange}
                  englishName={view.englishName}
                  canReplay={phase === "child" && !listening}
                  onReplay={() => koReplay(exchange.key)}
                  onNext={() =>
                    setKoExchanges((list) =>
                      list.map((x) =>
                        x.key === exchange.key ? { ...x, retry: "none" } : x,
                      ),
                    )
                  }
                />
              ))}
              {/* 되묻는 차례 뒤 이어받은 차례: 앞에서 알려 준 표현 글 · 한국어 뜻과 '알려 준 말 듣기'를 다시 둔다(1~3단계 — 접점 마 · C266) */}
              {koCarried.length > 0 ? (
                <div data-ko-carry="" className="mt-3 flex flex-col gap-2">
                  {koCarried.map((sound) => (
                    <KoCarryHelp
                      key={sound.key}
                      sound={sound}
                      englishName={view.englishName}
                      disabled={phase !== "child" || listening}
                      onReplay={() => koCarryReplay(sound)}
                    />
                  ))}
                </div>
              ) : null}
              {koPending !== null ? (
                <div data-ko-pending="" className="mt-3 flex flex-col gap-3">
                  <p
                    lang="ko"
                    className="self-end rounded-[18px_4px_18px_18px] border-[3px] border-ink bg-postit-reading px-5 py-3 font-heading text-2xl"
                  >
                    {fillName(koPending, view.englishName)}
                  </p>
                  <div className={cn(BUBBLE_CLASS, BUBBLE_WIDTH, "self-start")}>
                    <HintLoadingDots />
                  </div>
                </div>
              ) : null}
            </TalkLog>
            <div className="mt-auto border-t-2 border-dashed border-ink/30 pt-4">
              {shortLine &&
              shortLine.turn === turnKey &&
              (phase === "child" || phase === "choice") ? (
                <ShortLineBubble
                  line={shortLine.line}
                  koMeaning={koMeaning}
                  englishName={view.englishName}
                />
              ) : null}
              {phase === "child" ||
              phase === "ko_help" ||
              (phase === "choice" && lessonChoiceSpeechOf(position.choice)) ? (
                <ChildTurn
                  key={`${turnKey}:${position.talkCount}:${position.childTurns}`}
                  sessionId={view.sessionId}
                  speech={speech}
                  tts={childTts}
                  voiceSwitched={voicePath === "device"}
                  level={view.level}
                  lowLevel={lowLevel}
                  englishName={view.englishName}
                  teacherName={teacherName}
                  hints={hints}
                  dontKnowCount={position.stuckInSlot}
                  heard={heard}
                  settings={{
                    speech: view.settings.speech,
                    talkSpeech: view.settings.talkSpeech,
                    confirmSeconds: view.settings.talk.confirmSeconds,
                    hintReadMatch: view.settings.talk.hintReadMatch,
                    nospeechDontknowCount:
                      view.settings.talk.nospeechDontknowCount,
                  }}
                  rate={rate}
                  homophones={view.homophones}
                  nudge={nudge}
                  onNudgeShown={() => {
                    if (nudgeMarked.current) return;
                    nudgeMarked.current = true;
                    void markTalkNotice(
                      { kind: "talk_hint_nudge" },
                      screenChild?.id,
                    ).catch(() => {});
                  }}
                  onSpeech={onSpeech}
                  onHintListen={() => queue.cancel()}
                  onListenStart={() => {
                    // AI 음성: 듣기를 열려고 끊는다는 표지(가져오는 중 누름 기록 — 켜지 않은 기기는 읽히지 않는 값)
                    listenCut.current = ttsDoc !== undefined;
                    queue.cancel();
                    setNudge(false);
                  }}
                  onListening={(on) => {
                    // 진짜를 연 차례(버리는 듣기 짧은 말 고르기 — talkShortLineOf fresh)
                    if (on) turnTried.current = turnKey;
                    setListening(on);
                  }}
                  reveal={async (tier) => {
                    setNudge(false);
                    const out = await revealTalkLessonHint({
                      sessionId: view.sessionId,
                      tier,
                    }).catch(() => undefined);
                    return out?.ok ? out.text : undefined;
                  }}
                  onSend={onChildSend}
                  flashDontKnow={flash}
                  discard={turnDiscard}
                  // 이야기 방식(끝 줄 신호가 있는 차례만): 힌트 단추 · 후보 수 · 조용함 입력
                  chatHint={chatTurn?.signal.hint ? chatHintFetch : undefined}
                  alternatives={chatTurn?.signal.alternatives}
                  waitSeconds={view.settings.ui.waitHintSeconds}
                  onInput={quietInput}
                  onHintAutoOpen={() =>
                    quietEvent({
                      type: "hint-auto-open",
                      now: performance.now(),
                    })
                  }
                  // 위에 보이는 짧은 말 말풍선(아이 차례를 화면 안으로 — 화면 판정 I-2)
                  shortLine={
                    shortLine?.turn === turnKey ? shortLine : undefined
                  }
                  // 수업 안 한국어로 묻기(그 차례에 받을 때만 — 없으면 지금 그대로, AC-N26)
                  koAsk={childKoAsk}
                />
              ) : null}
              {phase === "choice" ? (
                <LessonChoice
                  busy={busy}
                  onMore={() => void more()}
                  onStop={() => {
                    quietInput("stop");
                    void stop(false);
                  }}
                />
              ) : null}
              {phase === "break" ? (
                <div
                  data-talk-break=""
                  className="flex flex-col items-center gap-6"
                >
                  <p className={cn(CHILD_SIZE.guide, "text-center")}>
                    {TALK_TEXT.saved}
                  </p>
                  <BigButton onClick={() => router.push(LESSONS_PATH)}>
                    {TALK_TEXT.lessons}
                  </BigButton>
                </div>
              ) : null}
              {phase === "closed" && closeLine ? (
                <div data-talk-closed="" className="flex justify-center">
                  <BigButton onClick={() => router.push(LESSONS_PATH)}>
                    {TALK_TEXT.lessons}
                  </BigButton>
                </div>
              ) : null}
              {phase === "offline" || phase === "failed" ? (
                <TroubleLine phase={phase} retry={retryAction.current} />
              ) : null}
            </div>
          </>
        )}
      </section>
    );
  }

  const shown =
    windowShown && view.teacher ? (
      <div data-talk-layout="" className="flex flex-col gap-6 lg:flex-row">
        <div
          data-teacher-column=""
          className={cn(
            "flex shrink-0 flex-row items-stretch gap-6 lg:w-[260px] lg:flex-col lg:justify-start",
            !panelShown && "justify-center",
          )}
        >
          <TeacherWindow
            key="teacher-window"
            teacher={view.teacher}
            state={teacherState}
            reducedMotion={reducedMotion}
            started={started}
          />
          {panelShown ? (
            <aside
              data-talk-topics=""
              className="flex min-w-0 flex-1 flex-col gap-3 bg-postit-talk px-6 py-6 shadow-postit lg:flex-none lg:rotate-[1.5deg]"
            >
              <p className="font-heading text-[24px] leading-tight">
                {TALK_TEXT.topics}
              </p>
              <ul
                className={cn(
                  CHILD_SIZE.guide,
                  "flex list-disc flex-col gap-2 pl-6",
                )}
              >
                {view.card.todayTopicsKo.map((topic) => (
                  <li key={topic}>{topic}</li>
                ))}
              </ul>
            </aside>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">{body}</div>
      </div>
    ) : (
      body
    );

  // '그만하기'는 대화 · 더 이야기하기 동안 구석에(4절 마무리 물음 행 — 짧은 준비 쪽지 · 닫힘 · 쉼 차례에는 숨김, 자리는 늘 잡음)
  const showStop =
    !blocked &&
    !resting &&
    started &&
    noticeSeen &&
    stage === "talk" &&
    inDialogue &&
    !inPrep &&
    phase !== "closed" &&
    phase !== "break";
  const band = lessonBandOf({
    stage,
    segment,
    inPrep: inPrep || prepPending !== null,
    position,
    moreRoundTurns: view.settings.talk.moreRoundTurns,
  });
  const bandShown = started && !blocked && !resting;
  const showCount = bandShown && band.countShown;
  const segmentName = bandShown ? band.segment : undefined;
  const showHome = !blocked && !resting && stage !== "closing";
  return (
    <ChildScreen>
      <PaperBand
        heading
        title={view.title}
        detail={
          <span className="flex flex-wrap items-center gap-x-4">
            <span>{TALK_TEXT.levelUnit(view.level, view.unit)}</span>
            {segmentName ? (
              <span
                data-talk-segment=""
                className="rounded-lg bg-postit-talk px-3 font-heading"
              >
                {segmentName}
              </span>
            ) : null}
            <span
              data-talk-count={showCount ? "" : undefined}
              aria-hidden={showCount ? undefined : true}
              className={cn(!showCount && "invisible")}
            >
              {band.counter}
            </span>
          </span>
        }
        right={
          <>
            <SmallButton
              data-talk-stop={showStop ? "" : undefined}
              aria-hidden={showStop ? undefined : true}
              tabIndex={showStop ? undefined : -1}
              className={cn(!showStop && "invisible")}
              disabled={busy || !showStop}
              onClick={() => {
                // 구석 '그만하기' 누름도 그 차례의 입력이다(입력 갈래 여덟 — 보완 4 (9))
                quietInput("stop");
                void stop(false);
              }}
            >
              {TALK_TEXT.stop}
            </SmallButton>
            <SmallButton
              aria-hidden={showHome ? undefined : true}
              tabIndex={showHome ? undefined : -1}
              className={cn(!showHome && "invisible")}
              disabled={busy || !showHome}
              onClick={() => void home()}
            >
              {TALK_TEXT.home}
            </SmallButton>
          </>
        }
      />
      {shown}
      <p
        data-tori-promise=""
        className={cn(
          CHILD_SIZE.guide,
          "mt-auto rounded bg-paper/80 px-4 py-2",
        )}
      >
        <span className="font-heading">{TEACHER_TEXT.promiseLabel}</span>{" "}
        {TEACHER_TEXT.promise(teacherName)}
      </p>
      <ConfirmSheet
        open={confirmStop}
        message={TEACHER_TEXT.stopConfirm(teacherName)}
        confirmLabel={TALK_TEXT.stopYes}
        cancelLabel={TALK_TEXT.stopNo}
        onConfirm={() => {
          setConfirmStop(false);
          void stop(true);
        }}
        onCancel={() => setConfirmStop(false)}
      />
    </ChildScreen>
  );
}
