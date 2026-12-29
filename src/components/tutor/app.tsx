"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import "./parts/styles.css";
import "./live.css";
import "./waiting.css";
import "./after.css";
import "./passage.css";
import { Classroom } from "./classroom";
import { LeaveContext } from "./leave";
import { isOpeningOf, type Trouble } from "./lesson-state";
import { TutorNotice } from "./notice";
import { RecapRoom } from "./recap";
import { useLesson } from "./use-lesson";
import { SpeechProvider, useVoiceState } from "./voice/speech";
import { canSound, holdVoice, setTapLesson } from "./voice/voice-page";
import type { PlayLimits } from "./voice/voice-player";
import { WordingContext, wordingOf } from "./wording";

const TROUBLE_KO: Record<Trouble["kind"], string> = {
  unsent: "보내지 못했어요. 쓰던 것은 그대로 있어요. 다시 눌러 주세요.",
  offline: "서버에 닿지 않아요. 쓰던 것은 그대로 있어요.",
  moved: "화면을 새로 불러왔어요. 쓰던 것은 그대로 있어요.",
  refused: "보내지 못했어요. 쓰던 것은 그대로 있어요.",
};
/** 소리가 켜져 있는데 나지 않을 때의 알림. */
const NO_SOUND_KO = {
  off: "지금은 소리를 낼 수 없어요.",
  asleep: "화면을 한 번 누르면 소리가 나요.",
  failed: "소리가 안 나와요. 글은 그대로 볼 수 있어요.",
} as const;
/** 쓰는 칸을 떠난 뒤 배치를 되돌리기까지 두는 시간(ms). 바로 되돌리면 누르려던 단추가 움직인다(시안과 같다). */
const BLUR_MS = 300;
/** 소리가 깨어난 뒤 알림을 거두기까지 두는 시간(ms). 손을 떼는 순간 거두면 종이가 올라가, 누른 낱말이 아니라 그 옆 문장이 눌린다. */
const AWAKE_MS = 300;

type Visible = { height: number; top: number };
/** 화면 자판이 가리지 않은 자리. 창의 높이를 줄이지 않는 기기에서도 쓰는 칸과 단추가 보이게 한다. */
function useVisible(): Visible | null {
  const [view, setView] = useState<Visible | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let timer = 0;
    const isTyping = () =>
      document.activeElement instanceof HTMLTextAreaElement ||
      document.activeElement instanceof HTMLInputElement;
    const update = () => {
      // 손가락으로 확대한 때에는 배치를 바꾸지 않는다
      if (Math.abs(vv.scale - 1) > 0.01) return;
      const isCovered = isTyping() && vv.height < window.innerHeight - 1;
      setView({
        height: isCovered ? vv.height : 0,
        top: isCovered ? vv.offsetTop : 0,
      });
    };
    const onChange = () => {
      window.clearTimeout(timer);
      if (isTyping()) update();
      else timer = window.setTimeout(update, BLUR_MS);
    };
    update();
    vv.addEventListener("resize", onChange);
    vv.addEventListener("scroll", onChange);
    document.addEventListener("focusin", onChange);
    document.addEventListener("focusout", onChange);
    return () => {
      window.clearTimeout(timer);
      vv.removeEventListener("resize", onChange);
      vv.removeEventListener("scroll", onChange);
      document.removeEventListener("focusin", onChange);
      document.removeEventListener("focusout", onChange);
    };
  }, []);
  return view;
}

/** 켜질 때는 바로, 꺼질 때는 조금 뒤에 따라간다. */
function useLateOff(isOn: boolean, ms: number) {
  const [isLate, setIsLate] = useState(isOn);
  useEffect(() => {
    if (isOn) return setIsLate(true);
    const timer = window.setTimeout(() => setIsLate(false), ms);
    return () => window.clearTimeout(timer);
  }, [isOn, ms]);
  return isOn || isLate;
}

type TutorLessonProps = {
  /** AI 읽기 수업의 세션 id. */
  sessionId: string;
  /** 이 영역의 수업 목록 주소. 닫힌 수업이거나 '한 번 더 하기'를 누르면 간다. */
  listHref: string;
  /** 서버가 설정에서 읽은 재생기의 한도. */
  playLimits: PlayLimits;
  /** 아직 보일 것이 없는가(첫 상태를 읽는 동안). 참인 동안에는 감싼 틀이 기다림 표시와 '홈'을 보인다(opening.tsx). */
  onOpening: (isOpening: boolean) => void;
};
/** AI 읽기 수업의 화면. 세션이 바뀌면 모두 새로 붙인다. */
export const TutorLesson = (props: TutorLessonProps) => (
  <LessonApp key={props.sessionId} {...props} />
);

function LessonApp({
  sessionId,
  listHref,
  playLimits,
  onOpening,
}: TutorLessonProps) {
  const lesson = useLesson(sessionId);
  const { state, refresh } = lesson;
  const { view, isSending, isBack, exit } = state;
  const router = useRouter();
  const leave = useMemo(
    () => ({
      home: () => router.push("/"),
      lessons: () => router.push(listHref),
    }),
    [router, listHref],
  );
  // 닫힌 수업은 뒤로 가기로도 돌아오지 않게 자리를 바꾼다
  useEffect(() => {
    if (exit === "list") router.replace(listHref);
  }, [exit, router, listHref]);
  const [isSoundOn, setIsSoundOn] = useState(true);
  const visible = useVisible();
  const trouble = state.trouble;
  const [isNudged, setIsNudged] = useState(false);
  useEffect(() => {
    if (!isNudged) return;
    const timer = window.setTimeout(() => setIsNudged(false), 4000);
    return () => window.clearTimeout(timer);
  }, [isNudged]);
  // 수업의 말은 첫 상태를 읽은 뒤에 붙으므로, 한도는 언제나 읽기보다 먼저 정해진다.
  // 떠날 때는 화면이 바뀌는 그 순간에 멈춘다. useEffect 의 정리는 새 화면을 그린 뒤라, 그 틈에 듣지 않을 소리를 하나 더 청할 수 있다
  useLayoutEffect(() => holdVoice(playLimits), [playLimits]);
  const voice = useVoiceState();
  const isAsleep = useLateOff(voice.isAsleep, AWAKE_MS);
  useEffect(() => setTapLesson(view), [view]);
  const canHear = view !== null && canSound(view);
  const isOver = view?.phase === "closed" || view?.phase === "halted";
  const noSound =
    !view || !isSoundOn
      ? null
      : !canHear
        ? "off"
        : // 끝난 수업에는 스스로 읽는 말이 없고, 누른 소리는 그 누름이 깨운다
          isAsleep && !isOver
          ? "asleep"
          : voice.hasFailed
            ? "failed"
            : null;
  const sound = {
    isOn: isSoundOn,
    toggle: () => setIsSoundOn(!isSoundOn),
    isNudged,
    // 낼 수 없는 서버에서는 '켜면 들려요'라고 하지 않는다
    nudge: canHear ? () => setIsNudged(true) : undefined,
    noticeKo: noSound && NO_SOUND_KO[noSound],
  };
  const screen =
    !view || view.phase === "idle" ? null : view.phase === "closed" ||
      view.phase === "halted" ? (
      <RecapRoom view={view} sound={sound} onAgain={leave.lessons} />
    ) : (
      <Classroom
        key={view.lessonId}
        view={view}
        lesson={lesson}
        sound={sound}
      />
    );

  const isOpening = isOpeningOf(state);
  // 그리기 전에 알려, 수업이 보이는 그때 기다림 표시가 함께 걷힌다
  useLayoutEffect(() => onOpening(isOpening), [onOpening, isOpening]);

  if (exit === "version")
    return <TutorNotice kind="version" listHref={listHref} />;
  if (!view && trouble)
    return (
      <TutorNotice
        kind={trouble.kind === "offline" ? "offline" : "error"}
        ko={TROUBLE_KO.offline}
        onRetry={() => refresh()}
      />
    );
  return (
    <div className="tutor-app">
      <div
        className="live-shell"
        data-phase={view?.phase}
        data-busy={isSending ? "" : undefined}
        style={
          visible?.height
            ? {
                height: visible.height,
                transform: visible.top
                  ? `translateY(${visible.top}px)`
                  : undefined,
              }
            : undefined
        }
      >
        {trouble ? (
          <div className="trouble" role="alert">
            <span>{TROUBLE_KO[trouble.kind]}</span>
            {trouble.kind === "offline" ? (
              <button
                type="button"
                className="plain-button"
                onClick={() => refresh()}
              >
                다시 해 보기
              </button>
            ) : null}
          </div>
        ) : isBack ? (
          <p className="trouble is-back" role="status">
            하던 수업을 이어서 열었어요.
          </p>
        ) : null}
        <main className="live-stage">
          <SpeechProvider isOn={isSoundOn} canSound={canHear}>
            <WordingContext value={wordingOf(view ?? {})}>
              <LeaveContext value={leave}>{exit ? null : screen}</LeaveContext>
            </WordingContext>
          </SpeechProvider>
        </main>
      </div>
    </div>
  );
}
