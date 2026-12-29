"use client";

// 선생님 말풍선(plan-p13b 파일별 값 8, 4절 회화 세션 '선생님 차례' 행 · 3.3 · 7절 · C32 · C96 · C103 · 검토 I-3). 선생님 그림은 회화 틀의
// 선생님 창(src/components/teacher/teacher-window.tsx — 선생님 화면 plan 값 13)이 맡는다. ToriBubble: 받은 차례대로 문장이 흘러나오듯 보이고(TYPE_MS_PER_CHAR,
// 움직임 줄이기면 바로), 1~4단계 뜻은 영어가 다 흐른 뒤 아래에 한 번에(20px), 붙인 카드 질문은 같은 말풍선 끝에. 옛 꼴의 1~3단계 아이가 말할
// 영어(답 예시 say · 답 두 개 answers)는 읽어 주기만 하고 글로 보이지 않는다 — 1단계 처음 묻는 턴 · 인사 턴은 글 없는 듣기 단추 둘(원 안 1 · 2).
// 말풍선을 누르면 그 말을 다시 읽는다(답 두 개까지, AC-15l). 기다리는 동안 점 셋(data-wait-hint) → ui.wait_hint_seconds 둘째 값 뒤
// '[이름](이/가) 생각하고 있어요'(data-wait-line). 설명(explanation)은 말풍선 아래 글로만(읽지 않음). 녹음 없음.
// 이름 자리 글은 문구 표(src/core/teacher/name.ts — 선생님 화면 plan 값 9)이고 부르는 쪽이 세션 선생님 이름(teacherName)을 넘긴다.
// 불편 1차 묶음(13절 C166 · UX 검토 3판 U5-11): ①② 듣기 단추가 처음 뜰 때 '번호를 누르면 답을 들려줘요' 한 줄. 프로필마다 한 번이고 처음 회화
// 안내 · '막히면 눌러요'와 같이 profiles.notices_seen(talk_answer_tip)에 남긴다(UI · UX 묶음 0-다 · R-29 — 틀이 보일지를 넘기고 본 뒤 기록).
// 회화 plan 묶음 10(정본 03 4절 '선생님 차례' 행 · 3.3 소리 줄 · 7절 읽어 주기 · '들려주지 못함' 행 · C125 · C166 R1 · 정한 것 10 · 20): 새 꼴 줄
// (s · ko · add · sound)을 받은 차례대로 쌓는 LessonToriBubble. 1~3단계 소리 줄도 글로 보인다(13절 C272 — 앞 규칙 T2 를 바꿈):
// 따라 할 말 · 받침의 답 · 고르기 물음은 받은 자리의 말풍선 글과 말풍선 아래 듣기 단추, 선택지는 글이 든 듣기 단추 ①②로 그 줄만 다시 읽는다. 1단계 선택지 둘 사이에는 'Or'. 말풍선을 누르면 지금 턴을 소리 줄까지
// 다시 읽는다. 보낸 뒤 talk.wait_line_seconds 안에 첫 문장이 없으면 맞장구 한 줄을 선생님 목소리로 읽고(useWaitLine — 읽기 줄에 먼저 넣으니
// 첫 문장은 그 뒤), 맞장구는 말풍선 글 · 기록에 넣지 않는다. 읽기 줄은 줄마다 무엇을 읽었는지(w)를 받아 감시가 끝낸 발화를 알린다(onSpoken).
// AI 음성(읽어 주기 AI 음성 plan 정한 것 12 · 14 · '이야기 방식과 만나는 자리' 4 · 5, 묶음 마): 회화 틀이 tts 몫을 넘긴 때만(켠 기기) 읽기 줄이
// 항목마다 갈래 · '호칭 든 글' 표지를 읽기 선택 칸 tts 로 싣고, 넣을 때 미리 받기(그때 만든 글은 곧바로, 고정 글은 tts.prefetch_lines 줄 앞까지)를
// 걸며, 맞장구를 소리를 기다리는 줄 머리 앞에 끼운다(cutIn). 말풍선은 글이 온 뒤에도 첫 소리까지 점 셋을 글 끝에 둔다(soundWait). tts 몫이
// 없으면(끔 · iOS · 켜지 않은 기기) 읽기 선택 칸과 차례가 고치기 전과 같다(AC-28n).
import { Volume2 } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { CHILD_SIZE } from "@/components/activities/common";
import { FOCUS_RING } from "@/components/board/board";
import { SilentModeNote } from "@/components/conversation/silent-mode-note";
import {
  SOUND_RETRY_TEXT,
  type SoundRetryStep,
} from "@/components/session/sound-retry";
import { fillName } from "@/core/ai/mask";
import type { PictureInfo } from "@/core/answer/display";
import type { ClientSpeakEntry } from "@/core/conversation/client-listen";
import {
  TTS_CUT_START,
  type TtsCutRole,
  type TtsCutState,
  ttsCutInAllowedOf,
  ttsCutStepOf,
  ttsItemMarkOf,
  ttsPrefetchIndicesOf,
} from "@/core/conversation/tts-turn";
import {
  createSleeper,
  pauseLeftMs,
  speakHeardOutcomeOf,
} from "@/core/speech/pace";
import { TEACHER_TEXT } from "@/core/teacher/name";
import type {
  SpeakOptions,
  SpeakOutcome,
  SpeechPort,
} from "@/lib/speech/types";
import { cn } from "@/lib/utils";

/** 이름 자리 없는 말풍선 글(이름 자리 글은 TEACHER_TEXT). */
export const BUBBLE_TEXT = {
  answer: (n: number) => `${n === 1 ? "첫째" : "둘째"} 답 듣기`,
  /** 따라 할 말 · 받침의 답 듣기 단추(plan 문구 표 — 정본 밖 문구). */
  model: "따라 할 말 듣기",
  /** 새 엔진 1~3단계 막힌 뒤 고르기 물음의 듣기 단추(정본 밖 문구 — 화면 검토 M-1, 묶음 S5). */
  ask: "물어본 말 듣기",
  /** ①② 한 번 안내(U5-11 — 정본 밖 문구). */
  answerTip: "번호를 누르면 답을 들려줘요",
  /**
   * 선생님 문장 · 붙인 줄을 들려주지 못했을 때 말풍선 아래 한 줄(정본 07 34줄 '소리가 안 나와서 글로 봐요' — 세 영역 수업의 선생님 줄과 같은
   * 글이지만 회화 쪽 문구로 둔다, 묶음 10 재검토 N-3).
   */
  soundless: "소리가 안 나와서 글로 봐요.",
} as const;

/**
 * ①② 안내를 이 턴 말풍선에 보일까(순수 함수, R-29): 프로필이 아직 보지 않았고(notices_seen), 이 회화에서 안내한 턴이 아직 없거나 그 턴일 때.
 * 말풍선은 답 두 개(①②)가 있을 때만 그리므로 처음 ①② 가 뜬 턴이 안내한 턴이 되고, 그 말풍선이 있는 동안은 그대로 둔다.
 */
export function answerTipShownOf({
  seen,
  tipTurn,
  turn,
}: {
  seen: boolean;
  tipTurn: number | null;
  turn: number;
}): boolean {
  if (seen) return false;
  return tipTurn === null || tipTurn === turn;
}

/** 한 글자가 흘러나오는 간격(ms, 화면 꼴 값). */
export const TYPE_MS_PER_CHAR = 30;
/** 초 → ms(단위 바꿈 상수). */
const MS_PER_SECOND = 1000;
/** 생각 중 점 수 · 점마다 늦춤(화면 꼴 값). */
const DOTS = [0, 1, 2] as const;
const DOT_DELAY_MS = 150;
/** 그림 턴 그림 한 변(px, 화면 꼴 값 — 단어 그림보다 크게, C32). */
const TURN_PICTURE_PX = 240;
/** 답 두 개 사이에 읽는 말(3.3 'I'm nine.' · 'Or' · 'I'm ten.' — a TWO_ANSWERS_JOINER 와 같은 글, 단위 시험이 견준다). */
export const ANSWERS_JOINER = "Or";
/** 답 두 개를 읽는 한 줄(회화 턴 규격 모듈을 화면 묶음에 끌어오지 않게 여기 둔다). */
export function answersLine(pair: readonly [string, string]): string {
  return `${pair[0]} ${ANSWERS_JOINER} ${pair[1]}`;
}

/** 말풍선 상한 폭(px, 화면 꼴 값 — 목업 B_Talk1 의 480~520). 글이 짧으면 글 길이만큼(화면 검토 M-3). */
export const TORI_BUBBLE_MAX_PX = 520;
/** 위 상한을 글자 그대로(Tailwind 는 소스 글을 훑어 클래스를 만든다 — 템플릿 글로 만들지 않는다, 단위 시험이 같은 수인지 본다). */
export const BUBBLE_WIDTH = "w-fit max-w-[520px]";

/** 그림 턴 그림을 그릴까: 파일이 있고 깨지지 않았을 때만(깨지면 자리도 접는다 — 화면 검토 I-2). */
export function turnPictureShown(
  picture: PictureInfo | undefined,
  broken: boolean,
): picture is PictureInfo & { src: string } {
  return picture?.src !== undefined && !broken;
}

/** 그림 턴 그림(꾸밈 — alt 비움). 파일을 못 열면 그리지 않는다(P11 SafePicture 와 같은 깨짐 확인). */
function TurnPicture({ picture }: { picture: PictureInfo }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
    if (!picture.src) return;
    const probe = new window.Image();
    probe.onerror = () => setBroken(true);
    probe.src = picture.src;
    return () => {
      probe.onerror = null;
    };
  }, [picture.src]);
  if (!turnPictureShown(picture, broken)) return null;
  return (
    <Image
      data-turn-picture=""
      src={picture.src}
      // 꾸밈 그림 — 그림 키의 낱말(아이가 말할 영어)을 대체 글로 내지 않는다(C32 · T2 · 검토 M-4)
      alt=""
      width={TURN_PICTURE_PX}
      height={TURN_PICTURE_PX}
      unoptimized
      onError={() => setBroken(true)}
      className="size-60 shrink-0 object-contain"
    />
  );
}

/** 토리 말풍선 꼴(단추 · 기다림 칸 · 대화 기록 칸의 지난 말이 같이 쓴다 — 목업 B_Talk1 연두 옅은 바탕 · 먹색 테). */
export const BUBBLE_CLASS =
  "flex flex-col gap-2 rounded-[4px_18px_18px_18px] border-[3px] border-ink bg-[color-mix(in_srgb,var(--color-postit-talk)_30%,var(--color-paper))] px-5 py-4 text-ink";

/**
 * 붙은 질문의 띠(C266 고침 2): 기록 칸 너비를 종이색으로 채워 뒤로 지나가는 글이 비치지 않는다. 브라우저는 칸의 안쪽 여백(py-2)
 * 안에 붙이므로, 그만큼 더 올리고 위 여백으로 채워 칸의 위 끝까지 덮는다.
 */
const PIN_CLASS =
  "sticky top-[calc(var(--talk-log-pin-top,0px)-0.5rem)] z-10 -mx-1 -mt-2 -mb-1 bg-paper px-1 pt-2 pb-1";

/**
 * 붙은 질문의 뜻 줄 띠(C272 — 화면 재검토 N-1): 말풍선 띠 바로 아래에 붙는다. 질문 · 뜻 · 새 답이 함께 들지 않으면 기록 칸이 이 띠의 자리를 올려
 * 말풍선 띠 뒤로 숨긴다(talk-log placeTalkLogPin — 뜻부터 뺀다). 배치 크기는 그대로라 칸 높이가 흔들리지 않는다.
 */
const PIN_KO_CLASS =
  "sticky top-[calc(var(--talk-log-pin-ko-top,0px)-0.5rem)] z-[9] -mx-1 !mt-0 bg-paper px-3 pt-1 pb-2";

/** 붙은 띠 뒤로 글이 지나가는 동안만 그 아래 끝에 두는 점선(화면 재검토 N-2 — 아래 단추 묶음 위의 점선과 같은 꼴, 켜는 것은 talk-log). */
const PIN_EDGE_CLASS =
  "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:hidden after:border-ink/30 after:border-b-2 after:border-dashed";

/** 답 두 개 단추 표(글 없는 번호). */
/** 답 두 개 듣기 단추의 차례 숫자(보드 글꼴 Fredoka 숫자를 원 테 안에 — 동그라미 숫자 글자는 Jua 에 없어 대체 글꼴로 떨어짐, 전체 디자인 리뷰 M-5). */
const ANSWER_MARKS = [1, 2] as const;

/** 움직임 줄이기(prefers-reduced-motion). 렌더 뒤에 읽는다(말풍선 흘림 · 선생님 창 표시가 같이 쓴다). */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const on = () => setReduced(query.matches);
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** 문장 하나가 흘러나오듯(움직임 줄이기면 바로). 다 흐르면 onDone, 첫 글자가 화면에 그려진 뒤 onDrawn(시각 기록만). */
function TypedText({
  text,
  onDone,
  onDrawn,
}: {
  text: string;
  onDone?: () => void;
  onDrawn?: (() => void) | undefined;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  const drawn = useRef(onDrawn);
  drawn.current = onDrawn;
  useEffect(() => {
    // 첫 글자를 둔 그림이 화면에 나간 뒤: 다음 그림 틀이 그리기 앞이라 그다음 틀에서 알린다
    let frame = 0;
    const reportDrawn = () => {
      if (!drawn.current) return;
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => drawn.current?.());
      });
    };
    if (reduced) {
      setShown(text.length);
      done.current?.();
      reportDrawn();
      return () => window.cancelAnimationFrame(frame);
    }
    setShown(0);
    let n = 0;
    const timer = window.setInterval(() => {
      n += 1;
      setShown(n);
      if (n === 1) reportDrawn();
      if (n >= text.length) {
        window.clearInterval(timer);
        done.current?.();
      }
    }, TYPE_MS_PER_CHAR);
    return () => {
      window.clearInterval(timer);
      window.cancelAnimationFrame(frame);
    };
  }, [text, reduced]);
  return (
    <>
      <span aria-hidden>{text.slice(0, shown)}</span>
      <span className="sr-only">{text}</span>
    </>
  );
}

/** 선생님을 기다리는 동안(점 셋 → 둘째 값 뒤 '[이름](이/가) 생각하고 있어요'). */
export function ToriWaiting({
  startedAt,
  seconds,
  teacherName,
}: {
  startedAt: number;
  /** ui.wait_hint_seconds. */
  seconds: readonly [number, number];
  /** 세션 선생님 한글 이름(없으면 '선생님'). */
  teacherName?: string | undefined;
}) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const left = seconds[1] * MS_PER_SECOND - (performance.now() - startedAt);
    if (left <= 0) {
      setLate(true);
      return;
    }
    setLate(false);
    const timer = window.setTimeout(() => setLate(true), left);
    return () => window.clearTimeout(timer);
  }, [startedAt, seconds]);
  return (
    <div data-wait-hint="" role="status" className="flex flex-col gap-2">
      <span aria-hidden className="flex gap-3 py-2">
        {DOTS.map((i) => (
          <span
            key={i}
            className="size-4 rounded-full bg-ink motion-safe:animate-bounce"
            style={{ animationDelay: `${i * DOT_DELAY_MS}ms` }}
          />
        ))}
      </span>
      {late ? (
        <p data-wait-line="" className={CHILD_SIZE.guide}>
          {TEACHER_TEXT.thinking(teacherName)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * AI 음성을 켠 기기에서 누른 듣기 단추가 소리 시작까지 보이는 눌린 표시(spec 설계 1 '누른 때 받는 줄' — 새 문구 없음, 화면 꼴 값). 힌트 듣기 ·
 * 따라 말하기의 듣기 · '인사 듣기'가 같이 쓴다. 표지 data-tts-pressed 와 aria-busy 를 함께 둔다.
 */
export const TTS_PRESSED_CLASS = "translate-y-0.5 ring-4 ring-ink/30";

/** 글이 온 뒤 첫 소리를 기다리는 점 셋(말풍선 글 끝 — spec 설계 2 '말풍선'. 글은 없고 '생각하고 있어요' 줄도 띄우지 않는다). */
function SoundWaitDots() {
  return (
    <span data-tori-sound-wait="" aria-hidden className="flex gap-3 py-2">
      {DOTS.map((i) => (
        <span
          key={i}
          className="size-4 rounded-full bg-ink motion-safe:animate-bounce"
          style={{ animationDelay: `${i * DOT_DELAY_MS}ms` }}
        />
      ))}
    </span>
  );
}

/** 정리 말풍선의 내용(되짚을 말 · 끝인사 문장과 뜻). */
export type BubbleContent = {
  sentences: string[];
  ko?: string;
  /** 끝 줄까지 받았다(뜻을 보일 때). */
  done: boolean;
};

/**
 * 정리 말풍선(LessonWrapUp 의 한 장 — 되짚을 말 · 끝인사): 문장이 흘러나오듯 보이고 1~4단계 뜻은 영어가 다 흐른 뒤 아래에 한 번에.
 * 말풍선을 누르면 다시 읽는다. 대화 턴 말풍선은 LessonToriBubble 이다.
 */
export function ToriBubble({
  content,
  englishName,
  teacherName,
  onReplay,
  onAllTyped,
}: {
  content: BubbleContent;
  /** {NAME} 을 채울 이름(저장 글은 틀 그대로). */
  englishName: string;
  /** 세션 선생님 한글 이름(접근 이름 '[이름] 말 다시 듣기' — 없으면 '선생님'). */
  teacherName?: string | undefined;
  onReplay: () => void;
  /** 받은 글이 다 흘러나왔는가(바뀔 때마다). */
  onAllTyped?: (done: boolean) => void;
}) {
  const english = content.sentences;
  const ko = content.ko ? [content.ko] : [];
  // 부르는 쪽이 장마다 key 를 바꿔 새로 그린다(흘러나온 수가 처음부터)
  const [typed, setTyped] = useState(0);
  const allTyped = typed >= english.length;
  const empty = english.length === 0;
  const onTyped = useCallback(() => setTyped((n) => n + 1), []);
  const reportTyped = useRef(onAllTyped);
  reportTyped.current = onAllTyped;
  useEffect(() => {
    reportTyped.current?.(allTyped);
  }, [allTyped]);
  return (
    <div className="flex items-start gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <button
          type="button"
          data-tori-bubble=""
          aria-label={TEACHER_TEXT.replay(teacherName)}
          disabled={empty}
          onClick={onReplay}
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
            className="flex flex-col gap-1 font-en text-[28px] font-bold leading-snug"
          >
            {/* 받은 차례대로 앞 줄이 다 흐른 뒤 다음 줄(검토 M-5) */}
            {english.slice(0, typed + 1).map((line, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 흘러 받은 차례가 곧 열쇠다
              <span key={i} data-tori-line="" className="block">
                <TypedText
                  text={fillName(line, englishName)}
                  onDone={onTyped}
                />
              </span>
            ))}
          </span>
        </button>
        {ko.length > 0 ? (
          <div
            data-tori-under=""
            className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-2"
          >
            {content.done && allTyped ? (
              <p data-tori-ko="" className={CHILD_SIZE.guide}>
                {ko.map((line) => fillName(line, englishName)).join(" ")}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ── 새 꼴 말풍선(회화 plan 묶음 10) ─────────────────────────────

/** 선생님 쪽 발화의 종류(정한 것 10 — client_listen sp 의 w). */
export type SpeakWhat = ClientSpeakEntry["w"];
/**
 * 읽기 줄 한 항목: 읽을 글과 무엇을 읽는지(감시 기록용). 글만 넘기면 선생님 말(tori)이다. line 은 지금 말풍선 줄 차례(소리 줄을 들려줬는지
 * 되찾는 열쇠 — fix 1 M-5, playedSoundsOf).
 */
export type SpeakItem = {
  text: string;
  w: SpeakWhat;
  line?: number;
  /**
   * 이 항목을 읽기 전에 더 쉴 ms(수업 안 한국어로 묻기 정한 것 11 · [N-2] — 1~3단계 표현 답의 talk.ko_ask_sound_pause_ms). 문장 사이 쉼과
   * 같은 꼴이라 쉬는 동안에도 줄은 읽는 중이다(틀의 소리 끝 판정이 나가지 않는다). 없으면 지금 그대로다.
   */
  pauseMs?: number;
  /** 한국어 도움 답의 소리(틀이 시작 · 결과를 따로 듣는다 — 말풍선의 소리 줄 · '글로 봐요' 셈에 넣지 않는다). */
  ko?: "taught_low" | "taught";
  /** 한국어 도움 답의 열쇠(차례 번호:순번 — 틀이 시작 · 결과를 글자가 아니라 이 열쇠로 그 도움에 짝짓는다, 코드 검토 rev-b5a I-6). */
  koKey?: string;
};

/**
 * 1~3단계 소리 줄(서버 TalkLessonLine 의 sound 와 같은 꼴). lead 는 새 엔진만 싣는 표지다(core lead-turn-core LeadSoundMark): ask 는 고르기
 * 물음(접근 이름), kept 는 되묻는 차례에 그대로 둔 앞 차례의 소리 줄(저절로 읽지 않고 말풍선 다시 읽기에도 넣지 않음 — 단추를 누르면 들림).
 */
export type LessonSoundLine =
  | {
      t: "sound";
      kind: "model" | "answer";
      say: string;
      lead?: { ask?: true; kept?: true };
    }
  | { t: "sound"; kind: "choices"; answers: readonly [string, string] };

/** 되묻는 차례에 그대로 둔 앞 차례의 소리 줄인가(순수 — 저절로 읽는 차례 · 말풍선 다시 읽기에서 뺀다, 정본 03 4절 98줄 · 화면 검토 I-1). */
export function isKeptSoundLine(line: { t: string; lead?: unknown }): boolean {
  return (
    line.t === "sound" &&
    typeof line.lead === "object" &&
    line.lead !== null &&
    (line.lead as { kept?: unknown }).kept === true
  );
}

/** 따라 할 말 · 받침의 답 · 고르기 물음 듣기 단추의 접근 이름(순수, 화면 검토 M-1 — 새 엔진의 고르기 물음은 따라 할 말이 아니다). */
export function soundListenLabelOf(line: {
  lead?: { ask?: true } | undefined;
}): string {
  return line.lead?.ask === true ? BUBBLE_TEXT.ask : BUBBLE_TEXT.model;
}
/** 말풍선에 쌓는 새 꼴 줄: 선생님 문장 · 붙인 화면 글 줄(카드 질문 · 마무리 물음 · 4단계부터 답 글) · 소리 줄. */
export type LessonBubbleLine =
  | { t: "s"; en: string }
  | {
      t: "add";
      kind: "question" | "more_prompt" | "answer";
      en: string;
      ko?: string;
    }
  | LessonSoundLine;

/** 새 꼴 말풍선 한 턴(받은 차례 그대로의 줄 · 선생님 문장 뜻 · 끝 줄을 받았나). */
export type LessonBubbleContent = {
  lines: LessonBubbleLine[];
  ko?: string;
  done: boolean;
};

export const LESSON_BUBBLE_START: LessonBubbleContent = {
  lines: [],
  done: false,
};

/** 받은 줄 하나를 말풍선에 쌓는다(순수). 뜻은 ko 에, 그 밖의 줄(끝 · 쉼 · 닫기 · 오류)은 틀이 다루므로 그대로 둔다. */
export function lessonBubbleStep(
  content: LessonBubbleContent,
  line: { t: string } & Partial<Record<string, unknown>>,
): LessonBubbleContent {
  switch (line.t) {
    case "s":
    case "add":
    case "sound":
      return {
        ...content,
        lines: [...content.lines, line as unknown as LessonBubbleLine],
      };
    case "ko":
      return typeof line.ko === "string"
        ? { ...content, ko: line.ko }
        : content;
    default:
      return content;
  }
}

/**
 * 말풍선에 글로 보일 영어(순수, 받은 차례): 선생님 문장 · 붙인 화면 글 줄 · 소리 줄(따라 할 말 · 받침의 답 · 고르기 물음 — 13절 C272). 되묻는
 * 차례에 그대로 둔 앞 차례의 소리 줄과 선택지 둘은 제 듣기 단추에 글이 있어 넣지 않는다.
 */
export function lessonShownEnglishOf(
  content: Pick<LessonBubbleContent, "lines">,
): string[] {
  return content.lines.flatMap((l) => {
    if (l.t !== "sound") return [l.en];
    return l.kind === "choices" || isKeptSoundLine(l) ? [] : [l.say];
  });
}

/** 말풍선 아래에 보일 뜻(순수): 선생님 문장 뜻 + 붙인 줄 뜻. */
function lessonShownKoOf(content: LessonBubbleContent): string[] {
  return [
    ...(content.ko ? [content.ko] : []),
    ...content.lines.flatMap((l) => (l.t === "add" && l.ko ? [l.ko] : [])),
  ];
}

/** 글이 든 듣기 단추의 접근 이름(순수): 하는 일과 보이는 글. */
function listenTextLabelOf(label: string, text: string): string {
  return `${label}: ${text}`;
}

/** 이 턴의 소리 줄(순수). */
export function lessonSoundsOf(
  content: Pick<LessonBubbleContent, "lines">,
): LessonSoundLine[] {
  return content.lines.filter((l): l is LessonSoundLine => l.t === "sound");
}

/**
 * 받은 줄 하나에서 읽을 것(순수, 7절 읽어 주기 행 · 3.3 소리 줄): 선생님 문장은 tori, 붙인 화면 글 줄은 card, 소리 줄은 sound. 1단계 선택지는
 * 'Or' 를 사이에 둔 한 줄, 2~3단계는 둘을 차례로 읽는다(문장 사이 쉼, C125).
 */
export function lessonSpeakItemsOf(
  line: LessonBubbleLine,
  level: number,
  /** 말풍선 줄 차례(소리 줄 항목에만 싣는다 — 들려줬는지 되찾기, playedSoundsOf). 받은 줄이면 쌓기 전 content.lines.length. */
  index?: number,
): SpeakItem[] {
  switch (line.t) {
    case "s":
      return [{ text: line.en, w: "tori" }];
    case "add":
      return [{ text: line.en, w: "card" }];
    case "sound": {
      const at = index === undefined ? {} : { line: index };
      if (line.kind !== "choices")
        return [{ text: line.say, w: "sound", ...at }];
      return level === 1
        ? [{ text: answersLine(line.answers), w: "sound", ...at }]
        : line.answers.map((text) => ({ text, w: "sound" as const, ...at }));
    }
  }
}

/**
 * 들려준 소리 줄(순수, fix 1 M-5 · 7절 34줄 '들려주지 못한 소리는 들은 도움으로 적지 않는다'): played 는 읽기 결과가 들려주지 못함이 아니었던
 * 소리 항목의 line 차례(틀이 onSpoken 에서 모은다). 2~3단계 선택지처럼 한 줄이 두 항목이면 하나라도 들려줬으면 들려준 줄이다.
 */
export function playedSoundsOf(
  content: Pick<LessonBubbleContent, "lines">,
  played: ReadonlySet<number>,
): LessonSoundLine[] {
  return content.lines.flatMap((l, i) =>
    l.t === "sound" && played.has(i) ? [l] : [],
  );
}

/** 한 세션에서 '소리가 안 나와서 글로 봐요'가 이 번째부터 아이패드 사파리 무음 모드 줄을 더한다(정본 07 33줄 '두 번 나오면' — 차례이지 설정값이 아님). */
export const SILENT_MODE_FROM_SOUNDLESS = 2;

/**
 * '소리가 안 나와서 글로 봐요' 대상인가(순수, 정본 07 34줄 '글이 함께 보이는 설명 자리 … 회화 말풍선' · C179 (2)): 글로 보이는 선생님 문장
 * (tori) · 붙인 화면 글 줄(card)을 들려주지 못했을 때(speakHeardOutcomeOf not_played — 시작 전 오류 · 읽을 수 없는 기기 포함). 소리 줄은
 * 소리가 과제 자극이라 다시 듣기 안내(soundRetry)가 맡고, 맞장구는 글이 없으며, 읽지 않음(skipped) · 끊김 · 들려줌은 아니다.
 */
export function soundlessOf(item: SpeakItem, outcome: SpeakOutcome): boolean {
  if (item.w !== "tori" && item.w !== "card") return false;
  if (outcome.kind === "skipped") return false;
  return speakHeardOutcomeOf(outcome) === "not_played";
}

/** 안내를 더 보일 ms(순수): 마지막으로 들려주지 못한 때(at)부터 speech.skip_notice_seconds, 없거나 지났으면 0. */
export function soundlessNoticeLeftMs(
  at: number | null,
  now: number,
  noticeMs: number,
): number {
  if (at === null) return 0;
  return Math.max(0, at + noticeMs - now);
}

/**
 * 지금 턴 말풍선을 누를 때 읽을 차례(순수): 받은 차례 그대로 소리 줄까지(정본 03 4절 '지금 턴은 소리 줄까지'). 되묻는 차례에 그대로 둔 앞 차례의
 * 소리 줄(isKeptSoundLine)은 이 차례의 말이 아니므로 넣지 않는다(그 단추를 눌러야 들림).
 */
export function lessonSpokenOf(
  content: Pick<LessonBubbleContent, "lines">,
  level: number,
): SpeakItem[] {
  return content.lines.flatMap((l, i) =>
    isKeptSoundLine(l) ? [] : lessonSpeakItemsOf(l, level, i),
  );
}

/** 맞장구를 읽을 때까지 남은 ms(순수): 보낸 때부터 talk.wait_line_seconds, 이미 지났으면 0. */
export function waitLineDelayMs(
  startedAt: number,
  now: number,
  seconds: number,
): number {
  return Math.max(0, startedAt + seconds * MS_PER_SECOND - now);
}

/**
 * 맞장구 한 줄(정본 03 4절 '선생님 차례' · AC-N10): 기다리기 시작한 때(waitingSince)부터 talk.wait_line_seconds 안에 첫 문장이 오지 않으면
 * 한 번 onDue(line). 틀은 onDue 에서 읽기 줄에 { text, w: "wait" } 로 넣는다 — 줄이 차례대로 읽으므로 뒤에 온 첫 문장은 맞장구가 끝난 뒤
 * 읽힌다. 첫 문장이 와서 waitingSince 가 null 이 되면 타이머를 거둔다. 목록이 비었으면(line null) 읽지 않는다.
 */
export function useWaitLine({
  waitingSince,
  seconds,
  line,
  onDue,
}: {
  waitingSince: number | null;
  seconds: number;
  line: string | null;
  onDue: (line: string) => void;
}): void {
  const due = useRef(onDue);
  due.current = onDue;
  useEffect(() => {
    if (waitingSince === null || line === null) return;
    const timer = window.setTimeout(
      () => due.current(line),
      waitLineDelayMs(waitingSince, performance.now(), seconds),
    );
    return () => window.clearTimeout(timer);
  }, [waitingSince, seconds, line]);
}

/** 소리 줄 단추 꼴(답 두 개 단추와 같은 종이 원 — 들려주지 못한 뒤 다시 듣기는 크게). */
const SOUND_BUTTON_CLASS =
  "inline-flex items-center gap-2 rounded-full border-2 border-ink bg-paper px-5 font-heading text-[26px]";
const SOUND_BUTTON_BIG_CLASS = "min-h-16 px-7";

/** 듣기 단추 안의 영어 글(선택지 · 되묻는 차례에 그대로 둔 말 — 13절 C272). */
function SoundText({ text }: { text: string }) {
  return (
    <span
      lang="en"
      data-sound-text=""
      className={cn(CHILD_SIZE.english, "py-1 text-left font-en font-bold")}
    >
      {text}
    </span>
  );
}

/**
 * 말풍선 자리의 기다림 칸(순수): 말풍선이 비어 있고 소리 줄도 없으면 그 자리에(in-place — 보통 선생님 차례), 이야기 방식 조용함 요청 뒤
 * (quietWait)에 지금 말풍선이 있으면 그 아래에(below — 13절 C243 보완 7 (3)), 그 밖에는 없다. 제자리 칸이 있으면 아래 칸은 더 그리지 않는다.
 */
export function lessonBubbleWaitOf({
  waiting,
  quietWait,
  empty,
  sounds,
}: {
  waiting: number | null;
  quietWait: number | null;
  empty: boolean;
  sounds: number;
}): "in-place" | "below" | "none" {
  if (waiting !== null && empty && sounds === 0) return "in-place";
  return quietWait !== null ? "below" : "none";
}

/**
 * 새 꼴 선생님 말풍선(회화 plan 묶음 10). 글은 선생님 문장 · 붙인 화면 글 줄 · 소리 줄(받은 차례대로 앞 줄이 다 흐른 뒤 다음 줄 — C272), 1~4단계 뜻은
 * 끝 줄을 받고 영어가 다 흐른 뒤 한 번에. 소리 줄에는 듣기 단추도 있다(onSound 로 그 줄만 다시 읽음). 들려주지 못한 소리 줄이 있으면(soundRetry —
 * sound-retry soundRetryStepOf) 안내 한 줄과 큰 다시 듣기, 다시도 못 들려주면 아이패드 사파리 무음 모드 줄을 더한다(저절로 건너뛰지 않음 —
 * 아이 차례 말하기 단추는 그대로 열려 있다).
 */
export function LessonToriBubble({
  content,
  level,
  englishName,
  teacherName,
  waiting,
  waitSeconds,
  quietWait = null,
  explainSlot = false,
  picture,
  explanation,
  listening = false,
  soundRetry = "none",
  soundless,
  onReplay,
  onSound,
  onAllTyped,
  onFirstDrawn,
  answerTip,
  onAnswerTipShown,
  soundWait = false,
  pinned = false,
}: {
  content: LessonBubbleContent;
  level: number;
  englishName: string;
  teacherName?: string | undefined;
  waiting: number | null;
  waitSeconds: readonly [number, number];
  /**
   * 이야기 방식 조용함 요청 뒤 첫 줄까지의 기다림 시작 때(talk-frame chatQuietWaitOf). 있으면 지금 말풍선은 그대로 두고 그 아래에 보통 차례와
   * 같은 기다림 칸(점 셋 → 둘째 값 뒤 '[이름](이/가) 생각하고 있어요')을 둔다. 없으면(기존 두 방식) 그리지 않는다.
   */
  quietWait?: number | null;
  /**
   * 이야기 방식 설명 기다림 차례(talk-frame chatExplainSlotOf): 설명이 아직 없으면 그 자리에 글 없는 한 줄을 잡아 둔다(늦게 붙는 설명이 아이 차례
   * 단추 묶음을 밀지 않게 — 기다리는 표시가 아님, C243 보완 7 (4)).
   */
  explainSlot?: boolean;
  picture?: PictureInfo;
  explanation?: string | undefined;
  listening?: boolean;
  /** 들려주지 못한 소리 줄의 다음 할 일(sound-retry soundRetryStepOf — 없음이면 안내 없음). */
  soundRetry?: SoundRetryStep;
  /**
   * 선생님 문장 · 붙인 줄을 들려주지 못함(soundlessOf — 틀이 onSpoken 에서 센다): 마지막 때(performance.now) · 이 세션의 번째 ·
   * speech.skip_notice_seconds(ms). 그동안 '소리가 안 나와서 글로 봐요'를 보이고, 둘째부터 아이패드 사파리 무음 모드 줄을 더한다.
   */
  soundless?: { at: number | null; count: number; noticeMs: number };
  /** 말풍선 누름 — 지금 턴을 소리 줄까지 다시 읽는다(lessonSpokenOf). */
  onReplay: () => void;
  /** 소리 줄 단추 누름 — 그 줄만 다시 읽는다. */
  onSound: (items: SpeakItem[]) => void;
  onAllTyped?: (done: boolean) => void;
  /** 이 말풍선의 첫 글자가 화면에 그려진 뒤(듣기 기록의 시간 묶음 tm.g 에만 쓴다). */
  onFirstDrawn?: () => void;
  answerTip?: boolean;
  onAnswerTipShown?: () => void;
  /**
   * AI 음성을 켠 기기에서 글은 왔고 그 차례의 첫 소리가 아직이다(talk-frame 첫 소리 기다림 칸). 참이면 점 셋을 말풍선 글 끝에 둔다. 없으면 지금
   * 그대로다.
   */
  soundWait?: boolean;
  /**
   * 지금 차례에 한국어 도움이 떠 있다: 영어 말풍선과 그 뜻 줄을 기록 칸 맨 위에 붙여 두고(칸을 내려도 지금 질문이 보임 — C266 고침 2 · C272), 그 아래
   * 줄들(듣기 단추 …)은 곁 말풍선과 함께 그 뒤로 지나간다. 붙는 자리는 기록 칸이 잰다(talk-log talkLogPinTopOf). 없으면 지금 그대로다.
   */
  pinned?: boolean;
}) {
  const english = lessonShownEnglishOf(content);
  const ko = lessonShownKoOf(content);
  const sounds = lessonSoundsOf(content);
  const choices = sounds.find(
    (s): s is Extract<LessonSoundLine, { kind: "choices" }> =>
      s.kind === "choices",
  );
  const models = sounds.filter(
    (s): s is Extract<LessonSoundLine, { kind: "model" | "answer" }> =>
      s.kind !== "choices",
  );
  const tipShown = choices !== undefined && answerTip === true;
  const reportTip = useRef(onAnswerTipShown);
  reportTip.current = onAnswerTipShown;
  useEffect(() => {
    if (tipShown) reportTip.current?.();
  }, [tipShown]);
  const [typed, setTyped] = useState(0);
  const allTyped = typed >= english.length;
  const empty = english.length === 0;
  const onTyped = useCallback(() => setTyped((n) => n + 1), []);
  const reportTyped = useRef(onAllTyped);
  reportTyped.current = onAllTyped;
  useEffect(() => {
    reportTyped.current?.(allTyped);
  }, [allTyped]);
  const retrying = soundRetry !== "none";
  // '소리가 안 나와서 글로 봐요'(정본 07 34줄): 그린 때 남은 시간이 있으면 보이고, 남은 시간 뒤 거둔다 — 글은 그대로 이어 간다
  const [soundlessShown, setSoundlessShown] = useState(
    () =>
      soundlessNoticeLeftMs(
        soundless?.at ?? null,
        performance.now(),
        soundless?.noticeMs ?? 0,
      ) > 0,
  );
  const soundlessAt = soundless?.at ?? null;
  const soundlessMs = soundless?.noticeMs ?? 0;
  useEffect(() => {
    const left = soundlessNoticeLeftMs(
      soundlessAt,
      performance.now(),
      soundlessMs,
    );
    setSoundlessShown(left > 0);
    if (left <= 0) return;
    const timer = window.setTimeout(() => setSoundlessShown(false), left);
    return () => window.clearTimeout(timer);
  }, [soundlessAt, soundlessMs]);
  const silentModeLine = (soundless?.count ?? 0) >= SILENT_MODE_FROM_SOUNDLESS;
  const sized = (base: string) =>
    cn(
      FOCUS_RING,
      CHILD_SIZE.target,
      base,
      retrying ? SOUND_BUTTON_BIG_CLASS : undefined,
    );
  const sizeMark = retrying ? { "data-size": "big" } : {};
  // 소리 줄은 선생님 문장 뒤에 오므로(3.3 · 묶음 8 lessonAfterLinesOf) 받은 때 단추를 둔다 — 자리를 먼저 잡아 뜻이 늦게 들어도 뛰지 않는다
  const soundShown = sounds.length > 0;
  const koLine =
    content.done && allTyped && ko.length > 0 ? (
      <p data-tori-ko="" className={CHILD_SIZE.guide}>
        {ko.map((line) => fillName(line, englishName)).join(" ")}
      </p>
    ) : null;
  const wait = lessonBubbleWaitOf({
    waiting,
    quietWait,
    empty,
    sounds: sounds.length,
  });
  return (
    // 붙이는 동안 두 감싸개를 배치에서 뺀다(contents): 붙은 말풍선이 제 감싸개가 아니라 지금 턴 전체를 따라 붙어 있게
    <div className={pinned ? "contents" : "flex items-start gap-4"}>
      <div
        className={
          pinned
            ? "contents [&>*+*]:mt-3"
            : "flex min-w-0 flex-1 flex-col gap-3"
        }
      >
        <div
          {...(pinned ? { "data-tori-pin": "" } : {})}
          className={
            pinned
              ? cn(
                  PIN_CLASS,
                  PIN_EDGE_CLASS,
                  "group-data-[pin-over=en]/now:after:block",
                )
              : undefined
          }
        >
          {wait === "in-place" && waiting !== null ? (
            <div
              data-tori-waiting=""
              className={cn(BUBBLE_CLASS, BUBBLE_WIDTH)}
            >
              <ToriWaiting
                startedAt={waiting}
                seconds={waitSeconds}
                teacherName={teacherName}
              />
            </div>
          ) : (
            <button
              type="button"
              data-tori-bubble=""
              aria-label={TEACHER_TEXT.replay(teacherName)}
              disabled={(empty && sounds.length === 0) || listening}
              onClick={onReplay}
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
                className="flex flex-col gap-1 font-en text-[28px] font-bold leading-snug"
              >
                {english.slice(0, typed + 1).map((line, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 흘러 받은 차례가 곧 열쇠다
                  <span key={i} data-tori-line="" className="block">
                    <TypedText
                      text={fillName(line, englishName)}
                      onDone={onTyped}
                      onDrawn={i === 0 ? onFirstDrawn : undefined}
                    />
                  </span>
                ))}
              </span>
              {soundWait ? <SoundWaitDots /> : null}
            </button>
          )}
        </div>
        {pinned && koLine ? (
          <div
            data-tori-pin-ko=""
            className={cn(
              PIN_KO_CLASS,
              PIN_EDGE_CLASS,
              "group-data-[pin-over=ko]/now:after:block",
            )}
          >
            {koLine}
          </div>
        ) : null}
        {soundShown || (!pinned && ko.length > 0) ? (
          <div
            data-tori-under=""
            className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-2"
          >
            {soundShown ? (
              <div data-sound-lines="" className="flex flex-wrap gap-4">
                {models.map((line, i) => {
                  // 그대로 둔 앞 차례의 말은 말풍선에 없어 단추에 글을 둔다(C272)
                  const text = isKeptSoundLine(line)
                    ? fillName(line.say, englishName)
                    : undefined;
                  const label = soundListenLabelOf(line);
                  return (
                    <button
                      // biome-ignore lint/suspicious/noArrayIndexKey: 받은 차례가 곧 열쇠다
                      key={i}
                      type="button"
                      data-sound-listen={line.kind}
                      {...(isKeptSoundLine(line)
                        ? { "data-sound-kept": "" }
                        : {})}
                      {...sizeMark}
                      aria-label={
                        text === undefined
                          ? label
                          : listenTextLabelOf(label, text)
                      }
                      disabled={listening}
                      onClick={() => onSound(lessonSpeakItemsOf(line, level))}
                      className={sized(SOUND_BUTTON_CLASS)}
                    >
                      <Volume2 aria-hidden className="size-7 shrink-0" />
                      {text === undefined ? null : <SoundText text={text} />}
                    </button>
                  );
                })}
                {choices
                  ? ANSWER_MARKS.map((mark, i) => {
                      const answer = choices.answers[i] as string;
                      const text = fillName(answer, englishName);
                      return (
                        <button
                          key={mark}
                          type="button"
                          data-answer-listen={i + 1}
                          {...sizeMark}
                          aria-label={listenTextLabelOf(
                            BUBBLE_TEXT.answer(i + 1),
                            text,
                          )}
                          disabled={listening}
                          onClick={() =>
                            onSound([{ text: answer, w: "sound" }])
                          }
                          className={sized(SOUND_BUTTON_CLASS)}
                        >
                          <span
                            aria-hidden
                            data-answer-mark={mark}
                            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-ink font-en text-[20px] font-bold leading-none"
                          >
                            {mark}
                          </span>
                          <SoundText text={text} />
                          <Volume2 aria-hidden className="size-6 shrink-0" />
                        </button>
                      );
                    })
                  : null}
              </div>
            ) : null}
            {tipShown && soundShown ? (
              <p data-answer-tip="" className={CHILD_SIZE.guide}>
                {BUBBLE_TEXT.answerTip}
              </p>
            ) : null}
            {pinned ? null : koLine}
          </div>
        ) : null}
        {retrying && sounds.length > 0 ? (
          <div
            data-sound-retry={soundRetry}
            className="flex flex-col gap-1 px-2"
          >
            <p role="status" className={CHILD_SIZE.guide}>
              {SOUND_RETRY_TEXT.notice}
            </p>
            {soundRetry !== "retry" ? <SilentModeNote /> : null}
          </div>
        ) : null}
        {soundlessShown ? (
          <div
            data-tori-soundless=""
            {...(silentModeLine ? { "data-silent-mode": "" } : {})}
            className="flex flex-col gap-1 px-2"
          >
            <p role="status" className={CHILD_SIZE.guide}>
              {BUBBLE_TEXT.soundless}
            </p>
            {silentModeLine ? <SilentModeNote /> : null}
          </div>
        ) : null}
        {explanation ? (
          <p data-tori-explanation="" className={cn(CHILD_SIZE.guide, "px-2")}>
            {fillName(explanation, englishName)}
          </p>
        ) : explainSlot ? (
          // 글 없는 한 줄 자리(설명과 같은 꼴 · 같은 높이, 읽지 않음)
          <p
            data-tori-explanation-slot=""
            aria-hidden
            className={cn(CHILD_SIZE.guide, "px-2")}
          >
            {"\u00a0"}
          </p>
        ) : null}
        {wait === "below" && quietWait !== null ? (
          <div
            data-tori-waiting=""
            data-tori-waiting-quiet=""
            className={cn(BUBBLE_CLASS, BUBBLE_WIDTH)}
          >
            <ToriWaiting
              startedAt={quietWait}
              seconds={waitSeconds}
              teacherName={teacherName}
            />
          </div>
        ) : null}
      </div>
      {picture ? <TurnPicture picture={picture} /> : null}
    </div>
  );
}

/**
 * 읽기 줄의 AI 음성 몫(회화 틀이 켠 기기에서만 넘긴다 — 읽어 주기 AI 음성 plan 정한 것 12 · '이야기 방식과 만나는 자리' 4 · 5). 미리 받기와
 * 붙잡기는 읽기와 같은 글(이름 자리를 채운 글) · 같은 선택 칸으로 부르므로 줄 열쇠가 같다.
 */
export type SpeakQueueTts = {
  /** tts.prefetch_lines. */
  prefetchLines: number;
  /** tts.fetch_timeout_ms(맞장구를 끼운 줄 머리의 기다림 상한을 그 문장이 줄 머리에 온 때부터 잰다). */
  fetchTimeoutMs: number;
  /** 그 읽기의 소리를 미리 받는다(문서 단위 객체 — 멈춘 수업 · 글 길이는 객체가 거른다). */
  prefetch(text: string, options: SpeakOptions): void;
  /** 감싸개가 소리를 기다리는 읽기가 있는가. */
  isFetching(): boolean;
  /** 그 읽기의 소리가 deadline 까지 준비되면 참(기다리는 동안 그 줄 요청을 붙잡는다 — 끊긴 감싸개 기다림이 요청을 버리지 않게). */
  hold(
    text: string,
    options: SpeakOptions,
    deadline: number,
    signal: AbortSignal,
  ): Promise<boolean>;
  /** 한 항목의 소리가 시작한 때(모든 항목 — 틀의 첫 소리 기다림을 끈다). */
  onSound(item: SpeakItem): void;
};

/** 줄 머리에서 소리를 기다리는 읽기(맞장구 끼우기의 재료). */
type SpeakHead = {
  item: SpeakItem;
  text: string;
  options: SpeakOptions;
  /** 그 항목이 줄 머리에 온 때(읽기를 부른 때, performance.now). */
  at: number;
};

/** 맞장구를 끼운 상태: 줄 머리 문장을 다시 넣었고(head) 맞장구(wait)를 먼저 읽는다. */
type SpeakCut = {
  head: SpeakItem;
  wait: SpeakItem;
  controller: AbortController;
  /** 끼운 상태(core/conversation/tts-turn ttsCutStepOf 가 넘긴다). */
  state: TtsCutState;
};

/**
 * 읽어 주기 줄(문장마다 차례대로 — 한 번에 하나, plan 위험 3). 빠르기는 단계 구간의 speech.rate.<구간>, 앞 문장이 끝난 뒤
 * speech.sentence_pause_ms 만큼 쉬고 다음 문장을 읽는다(C125 — 쉼은 앞 문장이 끝난 때부터 재므로 늦게 온 문장은 덜 기다린다).
 * 줄을 비우면 읽기와 쉼을 멈춘다. speaking 은 줄에 남은 글이 있거나 읽는 중 · 쉬는 중이면 참.
 * tts 가 있으면(AI 음성을 켠 기기) 항목마다 표지를 싣고 미리 받으며, cutIn 으로 맞장구를 소리를 기다리는 줄 머리 앞에 끼운다. 없으면 지금 그대로다.
 */
export function useSpeakQueue(
  speech: SpeechPort | undefined,
  {
    rate,
    pauseMs,
    englishName,
    onSpoken,
    onStarted,
    onSoundStart,
    tts,
  }: {
    rate: number;
    pauseMs: number;
    englishName: string;
    /** 한 항목을 읽은 결과(묶음 10 — 감시 기록 sp · 들려주지 못함 셈은 틀이 speakHitchOf · soundTrackOf 로). */
    onSpoken?: (item: SpeakItem, outcome: SpeakOutcome) => void;
    /** 한 항목의 소리가 시작한 때(음성 접점의 시작 알림 — 한국어 도움 답이 아이 차례를 여는 때, 정한 것 11). 없으면 부르지 않는다. */
    onStarted?: (item: SpeakItem) => void;
    /** 모든 항목의 소리가 시작한 때(AI 음성 · 기기 음성 — 듣기 기록의 시간 묶음 tm.a 에만 쓴다). */
    onSoundStart?: (item: SpeakItem) => void;
    /** AI 음성 몫(켠 기기에서만). 없으면 지금 그대로. */
    tts?: SpeakQueueTts | undefined;
  },
) {
  const queue = useRef<SpeakItem[]>([]);
  const spoken = useRef(onSpoken);
  spoken.current = onSpoken;
  const startedRef = useRef(onStarted);
  startedRef.current = onStarted;
  const soundStartRef = useRef(onSoundStart);
  soundStartRef.current = onSoundStart;
  const ttsRef = useRef(tts);
  ttsRef.current = tts;
  const generation = useRef(0);
  /** 늘 지금 음성 접점으로 읽는다(처리기가 보낸 때의 함수를 쥐고 있어도 — 재검토 N-1). */
  const port = useRef(speech);
  port.current = speech;
  /** 틀이 사라진 뒤 늦게 온 문장은 읽지 않는다(검토 I-2). */
  const disposed = useRef(false);
  const running = useRef(false);
  const [speaking, setSpeaking] = useState(false);
  /** 문장 사이 쉼(멈추면 함께 끝남). */
  const [sleeper] = useState(createSleeper);
  /** 이 줄에서 앞 문장이 끝난 때(performance.now — 끝나지 않았거나 끊겼으면 없음). */
  const endedAt = useRef<number | undefined>(undefined);
  /** 지금 읽는 항목(AI 음성 몫이 있을 때만 — 맞장구 끼우기). */
  const head = useRef<SpeakHead | undefined>(undefined);
  const cut = useRef<SpeakCut | undefined>(undefined);

  /** 항목의 읽기 선택 칸(AI 음성 몫이 있으면 표지를 싣는다 — 미리 받기와 읽기가 같은 값을 쓴다). */
  const optionsOf = useCallback(
    (item: SpeakItem): SpeakOptions =>
      ttsRef.current ? { rate, tts: ttsItemMarkOf(item) } : { rate },
    [rate],
  );

  /** 아직 읽지 않은 항목 가운데 지금 미리 받을 것(그때 만든 글은 모두, 고정 글은 tts.prefetch_lines 줄 앞까지). */
  const prefetchAhead = useCallback(() => {
    const t = ttsRef.current;
    if (!t) return;
    const waiting = queue.current;
    const marks = waiting.map((item) => ttsItemMarkOf(item));
    for (const i of ttsPrefetchIndicesOf(marks, t.prefetchLines)) {
      const item = waiting[i];
      if (item) t.prefetch(fillName(item.text, englishName), optionsOf(item));
    }
  }, [englishName, optionsOf]);

  const endCut = useCallback(() => {
    cut.current?.controller.abort();
    cut.current = undefined;
  }, []);
  /** 끼운 상태에서 그 항목이 맡은 몫. */
  const roleOf = useCallback((item: SpeakItem): TtsCutRole => {
    const c = cut.current;
    if (!c) return "other";
    if (item === c.head) return "head";
    return item === c.wait ? "wait" : "other";
  }, []);
  /** 끼운 상태의 한 걸음(순수 함수 ttsCutStepOf — 끼움이 끝나면 붙잡기를 거둔다). */
  const cutStep = useCallback(
    (event: Parameters<typeof ttsCutStepOf>[1]) => {
      const c = cut.current;
      const step = ttsCutStepOf(c ? c.state : null, event);
      if (c) {
        if (step.state === null) endCut();
        else c.state = step.state;
      }
      return step;
    },
    [endCut],
  );

  const pump = useCallback(async () => {
    if (running.current || !port.current) return;
    running.current = true;
    setSpeaking(true);
    const mine = generation.current;
    while (queue.current.length > 0 && mine === generation.current) {
      const item = queue.current.shift() as SpeakItem;
      prefetchAhead();
      const wait = Math.max(
        pauseLeftMs({
          endedAt: endedAt.current,
          now: performance.now(),
          pauseMs,
        }),
        item.pauseMs ?? 0,
      );
      if (!(await sleeper.sleep(wait)) || mine !== generation.current) return;
      const current = port.current;
      if (!current) break;
      // 맞장구 끼움: 줄 머리 소리가 이미 준비된 뒤의 맞장구는 읽지 않는다(알리지도 않는다)
      if (cutStep({ type: "before", role: roleOf(item) }).skip) continue;
      const text = fillName(item.text, englishName);
      const t = ttsRef.current;
      let options: SpeakOptions;
      if (t) {
        // AI 음성: 모든 항목의 시작 알림을 틀에 알린다(첫 소리 기다림) — 한국어 도움 답은 지금처럼 그 걸이도 부른다
        options = {
          ...optionsOf(item),
          onStart: () => {
            soundStartRef.current?.(item);
            ttsRef.current?.onSound(item);
            if (item.ko !== undefined) startedRef.current?.(item);
          },
        };
        head.current = { item, text, options, at: performance.now() };
      } else {
        options = {
          rate,
          // 시작 알림은 시각을 적는 데에만 쓴다. 한국어 도움 답은 지금처럼 그 걸이도 부른다
          onStart: () => {
            soundStartRef.current?.(item);
            if (item.ko !== undefined) startedRef.current?.(item);
          },
        };
      }
      const outcome = await current.speak(text, options);
      head.current = undefined;
      // 끼운 동안: 끼우려고 끊은 줄 머리의 첫 기다림 · 줄 머리가 먼저 준비돼 버린 맞장구는 알리지 않는다(다시 넣은 줄 머리의 결과로 끼움이 끝남)
      if (!cutStep({ type: "spoken", role: roleOf(item), outcome }).report) {
        endedAt.current = undefined;
        continue;
      }
      endedAt.current =
        outcome.kind === "ended" ? performance.now() : undefined;
      spoken.current?.(item, outcome);
    }
    if (mine !== generation.current) return;
    running.current = false;
    setSpeaking(false);
  }, [
    rate,
    pauseMs,
    englishName,
    sleeper,
    optionsOf,
    prefetchAhead,
    cutStep,
    roleOf,
  ]);

  const enqueue = useCallback(
    (texts: readonly (string | SpeakItem)[]) => {
      if (disposed.current) return;
      queue.current.push(
        ...texts
          .map((t) =>
            typeof t === "string" ? { text: t, w: "tori" as const } : t,
          )
          .filter((t) => t.text.trim() !== ""),
      );
      prefetchAhead();
      void pump();
    },
    [pump, prefetchAhead],
  );
  const cancel = useCallback(() => {
    generation.current += 1;
    queue.current = [];
    running.current = false;
    endedAt.current = undefined;
    endCut();
    sleeper.cancel();
    setSpeaking(false);
    port.current?.cancelSpeaking();
  }, [sleeper, endCut]);
  const replay = useCallback(
    (texts: readonly (string | SpeakItem)[]) => {
      cancel();
      enqueue(texts);
    },
    [cancel, enqueue],
  );
  /**
   * 맞장구를 줄 머리 앞에 끼운다(AI 음성 plan 정한 것 12): 줄 머리 문장이 소리를 기다리는 중이면 그 기다림을 끊고 맞장구 → 그 문장 차례로 다시
   * 넣는다. 그 문장의 요청은 붙잡아 두고(hold — 줄 머리에 온 때 + tts.fetch_timeout_ms 까지), 맞장구가 소리를 기다리는 동안 그 문장 소리가 먼저
   * 준비되면 맞장구를 버린다. 끼우지 못하면(AI 음성 몫 없음 · 기다리는 중 아님 · 이미 끼움) 거짓.
   */
  const cutIn = useCallback(
    (wait: SpeakItem): boolean => {
      const t = ttsRef.current;
      const h = head.current;
      if (
        !t ||
        !h ||
        !ttsCutInAllowedOf({
          ttsOn: true,
          head: h.item,
          running: running.current,
          cutting: cut.current !== undefined,
          fetching: t.isFetching(),
        })
      )
        return false;
      const controller = new AbortController();
      const c: SpeakCut = {
        head: h.item,
        wait,
        controller,
        state: TTS_CUT_START,
      };
      cut.current = c;
      void t
        .hold(h.text, h.options, h.at + t.fetchTimeoutMs, controller.signal)
        .then((ready) => {
          if (!ready || cut.current !== c) return;
          const now = head.current;
          const step = cutStep({
            type: "head-ready",
            current: now ? roleOf(now.item) : undefined,
            fetching: ttsRef.current?.isFetching() ?? false,
          });
          if (step.cancelSpeaking) port.current?.cancelSpeaking();
        });
      queue.current.unshift(wait, h.item);
      // 감싸개의 기다림을 끊는다(그 읽기는 { cancelled, fetching } 로 끝나고 위 차례대로 다시 읽힌다)
      port.current?.cancelSpeaking();
      return true;
    },
    [cutStep, roleOf],
  );
  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      generation.current += 1;
      queue.current = [];
      cut.current?.controller.abort();
      cut.current = undefined;
      sleeper.cancel();
    };
  }, [sleeper]);
  /**
   * 지금 읽기 줄이 읽는 중인가(그림을 기다리지 않는 값 — 같은 처리 안에서 막 넣은 줄도 셈). speaking 은 그린 뒤의 값이라, 흘림 줄과 끝 줄이 한 덩이로
   * 와 처리기가 한 번에 돌면 아직 거짓이다(이야기 방식 조용함 타이머의 열림 · 걸린 때 — 코드 검토 rev-chat-w I-2).
   */
  const isSpeaking = useCallback(
    () => running.current || queue.current.length > 0,
    [],
  );
  return { enqueue, cancel, replay, speaking, isSpeaking, cutIn };
}
