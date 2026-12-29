"use client";
// 회화 선생님 바꾸기(부모 화면 1차 묶음 마 · AC-P7): 선생님을 고르고 '변경'을 눌러야 바뀐다.
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import { TeacherPortrait } from "@/components/teacher/teacher-portrait";
import { CHILD_TEXT } from "@/core/parent/text/child";
import { TALK_TEXT, teacherChangedText } from "@/core/parent/text/talk";
import type { TeacherView } from "@/core/teacher/roster";
import { cn } from "@/lib/utils";
import { changeParentTeacher } from "@/server/actions/parent-talk";

/** 초상의 지름(px). */
const PORTRAIT_SIZE = 56;

type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };

export function TeacherForm({
  teachers,
  currentKey,
}: {
  teachers: readonly TeacherView[];
  currentKey: string;
}) {
  const router = useRouter();
  const childId = useScreenChild()?.id;
  const [pending, startTransition] = useTransition();
  const [picked, setPicked] = useState(currentKey);
  const [status, setStatus] = useState<Status>(NO_STATUS);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — PIN 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const stateText = (key: string) => {
    if (key === currentKey) return TALK_TEXT.using;
    return key === picked ? TALK_TEXT.selected : TALK_TEXT.selectable;
  };

  function submit() {
    if (pending || picked === currentKey) return;
    setStatus(NO_STATUS);
    startTransition(async () => {
      const outcome = await changeParentTeacher({ key: picked }, childId).catch(
        (error: unknown) => {
          // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 아래 안내로 둔다
          unstable_rethrow(error);
          return null;
        },
      );
      if (!outcome?.ok) {
        const text =
          outcome?.reason === "other_child"
            ? CHILD_TEXT.otherChild
            : TALK_TEXT.failed;
        setStatus({ tone: "error", text });
        return;
      }
      setStatus({ tone: "ok", text: teacherChangedText(outcome.nameKo) });
      router.refresh();
    });
  }

  return (
    <div
      data-teacher-form=""
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-4"
    >
      <fieldset className="flex flex-wrap gap-3">
        <legend className="sr-only">{TALK_TEXT.teachers}</legend>
        {teachers.map((teacher) => {
          const on = teacher.key === picked;
          return (
            <button
              key={teacher.key}
              type="button"
              aria-pressed={on}
              onClick={() => {
                if (pending) return;
                setPicked(teacher.key);
                setStatus(NO_STATUS);
              }}
              className={cn(
                "flex min-w-56 flex-1 items-center gap-3 rounded-md border-ink bg-paper text-left",
                // 고르면 테가 굵어져도 카드의 크기는 그대로(안 여백을 테 차이만큼 줄임)
                on ? "border-4 px-3.5 py-2.5" : "border-2 px-4 py-3",
                FOCUS_RING,
              )}
            >
              <TeacherPortrait teacher={teacher} size={PORTRAIT_SIZE} />
              <span className="flex flex-col">
                <span className="font-heading text-xl">{teacher.nameKo}</span>
                <span className="text-ink-soft">{stateText(teacher.key)}</span>
              </span>
            </button>
          );
        })}
      </fieldset>
      <p className="text-ink-soft">{TALK_TEXT.teacherNote}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || picked === currentKey}
          onClick={submit}
          className={cn(
            "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink bg-ink px-4 text-paper disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:bg-paper disabled:text-ink-off",
            FOCUS_RING,
          )}
        >
          {TALK_TEXT.change}
        </button>
        <StatusLine tone={status.tone}>{status.text}</StatusLine>
      </div>
    </div>
  );
}
