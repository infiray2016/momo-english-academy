"use client";
// 알림 기준 하나 고치기(13절 C343 · 목업 판 3 '기기와 알림'). '변경'을 누르면 칸이 열린다. 받는 값의 범위는 core/parent/settings 에 있다.
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import {
  ALERT_LIMITS,
  type AlertLimitKind,
  alertLimitOf,
} from "@/core/parent/settings";
import { CHILD_TEXT } from "@/core/parent/text/child";
import {
  ALERT_LIMIT_FIELD,
  ALERT_LIMIT_NAME,
  alertLimitRange,
  alertLimitText,
  SETTINGS_TEXT,
} from "@/core/parent/text/settings";
import { cn } from "@/lib/utils";
import { changeParentAlertLimit } from "@/server/actions/parent-settings";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
  FOCUS_RING,
);

type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };

export function AlertLimitForm({
  kind,
  value,
}: {
  kind: AlertLimitKind;
  /** 지금 기준. */
  value: number;
}) {
  const router = useRouter();
  const child = useScreenChild();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(NO_STATUS);
  const openRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — PIN 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // 칸을 열면 칸으로, 닫으면 '변경'으로 초점을 옮긴다(누르던 단추가 사라진다)
  const editing = draft !== null;
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) inputRef.current?.focus();
    else if (wasEditing.current) openRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  function show(next: string | null) {
    setDraft(next);
    setStatus(NO_STATUS);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || draft === null) return;
    const next = alertLimitOf(kind, draft);
    if (next === null) {
      setStatus({ tone: "error", text: alertLimitRange(kind) });
      inputRef.current?.focus();
      return;
    }
    setStatus(NO_STATUS);
    startTransition(async () => {
      const outcome = await changeParentAlertLimit(
        { kind, value: next },
        child?.id,
      ).catch((error: unknown) => {
        // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 아래 안내로 둔다
        unstable_rethrow(error);
        return null;
      });
      if (!outcome?.ok) {
        const text =
          outcome?.reason === "other_child"
            ? CHILD_TEXT.otherChild
            : SETTINGS_TEXT.failed;
        setStatus({ tone: "error", text });
        return;
      }
      setDraft(null);
      setStatus({ tone: "ok", text: SETTINGS_TEXT.changed });
      router.refresh();
    });
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      data-alert-limit={kind}
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-2"
    >
      {draft === null ? (
        <div className="flex flex-wrap items-center gap-3">
          <span data-alert-limit-now="" className="tabular-nums">
            {alertLimitText(kind, value, child?.several ?? false)}
          </span>
          <button
            key="open"
            ref={openRef}
            type="button"
            aria-label={`${ALERT_LIMIT_NAME[kind]} ${SETTINGS_TEXT.change}`}
            onClick={() => show(String(value))}
            className={cn(BUTTON, "bg-paper")}
          >
            {SETTINGS_TEXT.change}
          </button>
        </div>
      ) : (
        <>
          <label htmlFor={id}>{ALERT_LIMIT_FIELD[kind]}</label>
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              id={id}
              type="text"
              inputMode={
                ALERT_LIMITS[kind].decimals === 0 ? "numeric" : "decimal"
              }
              value={draft}
              onChange={(event) => show(event.target.value)}
              autoComplete="off"
              aria-invalid={status.tone === "error" || undefined}
              aria-describedby={`${id}-status`}
              className={cn(
                "min-h-11 w-32 rounded-md border-2 border-ink bg-paper px-3 tabular-nums aria-[invalid=true]:border-4",
                FOCUS_RING,
              )}
            />
            {/* key 가 없으면 '변경'을 누르는 동안 그 단추가 저장 단추로 바뀐다(부르는 이름 칸과 같은 까닭) */}
            <button
              key="save"
              type="submit"
              disabled={pending}
              className={cn(BUTTON, "bg-ink text-paper disabled:bg-paper")}
            >
              {SETTINGS_TEXT.save}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => show(null)}
              className={cn(BUTTON, "bg-paper")}
            >
              {SETTINGS_TEXT.cancel}
            </button>
          </div>
        </>
      )}
      <StatusLine id={`${id}-status`} tone={status.tone} collapse>
        {status.text}
      </StatusLine>
    </form>
  );
}
