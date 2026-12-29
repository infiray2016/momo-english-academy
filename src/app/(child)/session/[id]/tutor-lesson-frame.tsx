"use client";

// AI 읽기 수업의 화면을 따로 나눠 받는다. 서버 컴포넌트에서 바로 가져오면 고정 수업의 세션 묶음에 함께 실린다.
// React.lazy 를 쓰지 않는다. lazy 는 한 번 실패한 것을 문서가 살아 있는 동안 기억해, 망이 돌아와도 다시 청하지 않는다.
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { AppErrorBoard } from "@/components/session/app-trouble";
import { reopenCode } from "@/components/tutor/lesson-code";
import { TutorOpening } from "@/components/tutor/opening";

const load = () => import("@/components/tutor/app");
type Code = Awaited<ReturnType<typeof load>>;
/** 서버에 닿는지 묻고 기다리는 가장 긴 시간(ms). 수업의 끝점과 같다(tutor-http.ts). */
const REACH_MS = 8000;

export function TutorLessonFrame({
  waitHintSeconds,
  ...props
}: Omit<ComponentProps<Code["TutorLesson"]>, "onOpening"> &
  ComponentProps<typeof TutorOpening>) {
  const [code, setCode] = useState<Code | null>(null);
  const [trouble, setTrouble] = useState<"failed" | "retrying" | null>(null);
  const [isOpening, setIsOpening] = useState(true);
  const isHere = useRef(false);
  const hasCode = useRef(false);
  const take = (got: Code) => {
    hasCode.current = true;
    setCode(got);
    setTrouble(null);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: 붙을 때 한 번만 받는다(부르는 쪽이 세션마다 새로 붙인다)
  useEffect(() => {
    isHere.current = true;
    load().then(take, (error) => {
      console.error("AI 읽기 수업 화면의 코드를 받지 못했습니다", error);
      setTrouble("failed");
    });
    return () => {
      isHere.current = false;
      // 코드를 받은 뒤에는 수업 화면이 스스로 재운다(voice-page.ts 의 holdVoice)
      if (hasCode.current) return;
      import("@/components/tutor/voice/wake")
        .then((voice) => {
          if (!isHere.current) voice.sleepTutorVoice();
        })
        .catch(() => undefined);
    };
  }, []);

  const retry = async () => {
    setTrouble("retrying");
    const got = await reopenCode({
      load,
      isReachable: () =>
        fetch(`/api/tutor/${encodeURIComponent(props.sessionId)}?pulse=1`, {
          cache: "no-store",
          signal: AbortSignal.timeout(REACH_MS),
        }).then(
          () => true,
          () => false,
        ),
      // 기다리는 동안 다른 쪽으로 떠났으면 그 쪽을 새로 부르지 않는다
      reload: () => {
        if (isHere.current) window.location.reload();
      },
    });
    if (got.kind === "open") take(got.code);
    else if (got.kind === "failed") setTrouble("failed");
  };

  if (trouble)
    return <AppErrorBoard onRetry={retry} retrying={trouble === "retrying"} />;
  return (
    <>
      {code ? <code.TutorLesson {...props} onOpening={setIsOpening} /> : null}
      {isOpening ? <TutorOpening waitHintSeconds={waitHintSeconds} /> : null}
    </>
  );
}
