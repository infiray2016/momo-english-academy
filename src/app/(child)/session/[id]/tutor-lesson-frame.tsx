"use client";

// AI 읽기 수업의 화면을 따로 나눠 받는다. 서버 컴포넌트에서 바로 가져오면 고정 수업의 세션 묶음에 함께 실린다.
import { type ComponentProps, lazy, Suspense } from "react";

const TutorLesson = lazy(() =>
  import("@/components/tutor/app").then((app) => ({
    default: app.TutorLesson,
  })),
);

export function TutorLessonFrame(props: ComponentProps<typeof TutorLesson>) {
  return (
    <Suspense fallback={null}>
      <TutorLesson {...props} />
    </Suspense>
  );
}
