"use client";
// '단계 변경'의 고르기(부모 화면 1차 묶음 라 · spec 설계 6 — AC-12b · AC-12f): 영역 → 단계 → 바뀌는 것을 읽음 → '변경'. 단계를 고르는 것만으로는 바뀌지 않는다.
// 진도 칸의 '단계 변경' 단추(LevelChangeButton)는 이 칸의 같은 영역 단추를 대신 누르고 그 자리로 옮긴다.
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import { changeUnitOf, type LevelPlace } from "@/core/parent/level-reason";
import { CHILD_TEXT } from "@/core/parent/text/child";
import { areaName, levelText } from "@/core/parent/text/home";
import {
  areaChangeName,
  areaLevelsName,
  changedText,
  changeText,
  levelPreparingName,
  nowPlaceText,
  PROGRESS_TEXT as TEXT,
} from "@/core/parent/text/progress";
import type { Area } from "@/core/seed/structure";
import { cn } from "@/lib/utils";
import { changeParentLevel } from "@/server/actions/parent-level";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
  FOCUS_RING,
);
const tone = (on: boolean) => (on ? "bg-ink text-paper" : "bg-paper text-ink");
const areaButtonId = (area: Area) => `level-change-${area}`;

export type ChangeableArea = {
  area: Area;
  /** 이 영역의 단계들. open 이 거짓이면 수업이 아직 없어 고를 수 없다. */
  levels: readonly { level: number; open: boolean }[];
  /** 알파벳 · 소리 단원을 마치지 않았는가. */
  alphabetOpen: boolean;
  /** 하던 수업이 있는가. */
  inProgress: boolean;
  /** 기다리거나 아직 보지 않은 첨삭이 있는가. */
  unseenFeedback: boolean;
} & LevelPlace;

type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };

/** 진도 칸에서 그 영역의 단계 변경으로 가는 단추. */
export function LevelChangeButton({ area }: { area: Area }) {
  return (
    <button
      type="button"
      aria-label={areaChangeName(area)}
      onClick={() => {
        const target = document.getElementById(areaButtonId(area));
        target?.click();
        target?.focus();
      }}
      className={cn(BUTTON, "ml-auto bg-paper")}
    >
      {TEXT.change}
    </button>
  );
}

export function LevelChangeForm({
  areas,
}: {
  /** 배치 평가를 마친 영역(하나 이상). */
  areas: readonly ChangeableArea[];
}) {
  const router = useRouter();
  const childId = useScreenChild()?.id;
  const [pending, startTransition] = useTransition();
  const [picked, setPicked] = useState<Area | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const [status, setStatus] = useState<Status>(NO_STATUS);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — PIN 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const now = areas.find(({ area }) => area === picked) ?? areas[0];
  if (!now) return null;
  const { area } = now;

  /** 고른 단계를 거둔다. 누르던 단추가 사라지므로 초점을 영역 단추로 옮긴다. */
  function close() {
    setLevel(null);
    document.getElementById(areaButtonId(area))?.focus();
  }

  function submit(to: number) {
    if (pending) return;
    setStatus(NO_STATUS);
    startTransition(async () => {
      const outcome = await changeParentLevel(
        { area, level: to },
        childId,
      ).catch((error: unknown) => {
        // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 아래 안내로 둔다
        unstable_rethrow(error);
        return null;
      });
      if (!outcome?.ok) {
        const text =
          outcome?.reason === "other_child"
            ? CHILD_TEXT.otherChild
            : TEXT.failed;
        setStatus({ tone: "error", text });
        return;
      }
      close();
      setStatus({ tone: "ok", text: changedText(outcome.area, outcome) });
      router.refresh();
    });
  }

  return (
    <div
      data-level-change=""
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-4"
    >
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">{TEXT.area}</legend>
        {areas.map((a) => (
          <button
            key={a.area}
            id={areaButtonId(a.area)}
            type="button"
            aria-pressed={a.area === area}
            onClick={() => {
              if (pending) return;
              setPicked(a.area);
              setLevel(null);
              setStatus(NO_STATUS);
            }}
            className={cn(BUTTON, tone(a.area === area))}
          >
            {areaName(a.area)}
          </button>
        ))}
      </fieldset>
      <p className="text-ink-soft">{nowPlaceText(now)}</p>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">{areaLevelsName(area)}</legend>
        {now.levels.map(({ level: n, open }) => (
          <button
            key={n}
            type="button"
            data-level-choice={n}
            disabled={!open}
            aria-label={open ? levelText(n) : levelPreparingName(n)}
            aria-pressed={n === level}
            onClick={() => {
              if (pending) return;
              setLevel(n);
              setStatus(NO_STATUS);
            }}
            className={cn(
              BUTTON,
              "min-w-11 gap-1.5 px-2 tabular-nums",
              tone(n === level),
            )}
          >
            {n}
            {open ? null : <span>{TEXT.preparing}</span>}
          </button>
        ))}
      </fieldset>
      {level === null ? null : (
        <LevelConfirm
          key={level}
          area={area}
          to={{ level, unit: changeUnitOf(area, level, now.alphabetOpen) }}
          inProgress={now.inProgress}
          unseenFeedback={now.unseenFeedback}
          pending={pending}
          onSubmit={() => submit(level)}
          onCancel={close}
        />
      )}
      <StatusLine tone={status.tone} collapse>
        {status.text}
      </StatusLine>
    </div>
  );
}

/** 바뀌는 것을 읽고 한 번 더 누르는 자리. 단계를 고르면 초점이 읽을 글로 온다. */
export function LevelConfirm({
  area,
  to,
  inProgress,
  unseenFeedback,
  pending,
  onSubmit,
  onCancel,
}: {
  area: Area;
  to: LevelPlace;
  inProgress: boolean;
  unseenFeedback: boolean;
  pending: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const textRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => textRef.current?.focus(), []);
  return (
    <div data-level-confirm={to.level} className="flex flex-col gap-3">
      <p ref={textRef} tabIndex={-1} className={FOCUS_RING}>
        {[
          changeText(area, to),
          ...(inProgress ? [TEXT.inProgress] : []),
          ...(unseenFeedback ? [TEXT.unseenFeedback] : []),
        ].join(" ")}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={onSubmit}
          className={cn(BUTTON, "bg-ink text-paper disabled:bg-paper")}
        >
          {TEXT.submit}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className={cn(BUTTON, "bg-paper")}
        >
          {TEXT.cancel}
        </button>
      </div>
    </div>
  );
}
