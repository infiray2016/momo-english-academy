"use client";
// '가족' 탭과 '우리 가족' 칸의 지우기가 함께 쓰는 단추와 한 줄(그림 4 · 5 · 10).
import type { ComponentProps, ReactNode } from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { cn } from "@/lib/utils";

export type Status = { tone: "info" | "ok" | "error"; text: string };
export const NO_STATUS: Status = { tone: "info", text: "" };

export function FamilyButton({
  strong = false,
  className,
  ...props
}: ComponentProps<"button"> & {
  /** 그 자리에서 가장 앞서는 단추. */
  strong?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
        strong ? "bg-ink text-paper disabled:bg-paper" : "bg-paper",
        FOCUS_RING,
        className,
      )}
    />
  );
}

/** 이름과 짧은 안내, 오른쪽 단추. 누른 결과는 그 줄 아래에 보인다. */
export function FamilyLine({
  id,
  title,
  note,
  button,
  status = NO_STATUS,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  button?: ReactNode;
  status?: Status;
  /** 펼친 칸. */
  children?: ReactNode;
}) {
  return (
    <section
      data-family-line={id}
      className="flex flex-col gap-3 border-t border-ink-off-edge pt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1">
          <h3 className="font-heading text-xl leading-tight">{title}</h3>
          {note ? <p className="text-ink-soft">{note}</p> : null}
        </div>
        {button}
      </div>
      {children}
      <StatusLine tone={status.tone} collapse>
        {status.text}
      </StatusLine>
    </section>
  );
}

/** 글 한 줄을 넣는 칸. */
export function FamilyField({
  label,
  className,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="flex max-w-md flex-col gap-2">
      {label}
      <input
        type="text"
        autoComplete="off"
        {...props}
        className={cn(
          "min-h-11 rounded-md border-2 border-ink bg-paper px-3 aria-[invalid=true]:border-4",
          FOCUS_RING,
          className,
        )}
      />
    </label>
  );
}
