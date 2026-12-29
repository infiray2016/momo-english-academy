"use client";
// 선생님이 부르는 이름 고치기(부모 화면 1차 묶음 마 · AC-28q). 거부하는 값과 그때의 글은 첫 실행과 같고, 판정은 서버가 한다.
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
import { CHILD_TEXT } from "@/core/parent/text/child";
import { emptyCallNameText, TALK_TEXT } from "@/core/parent/text/talk";
import { callNameOf } from "@/core/profile/call-name";
import { NAME_MAX_LENGTH } from "@/core/profile/start";
import { TEACHER_TEXT } from "@/core/teacher/name";
import { cn } from "@/lib/utils";
import { saveParentCallName } from "@/server/actions/parent-talk";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
  FOCUS_RING,
);

type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };

function failureText(reason: string | undefined): string {
  if (reason === "rejected") return TEACHER_TEXT.firstRunNameRejected;
  return reason === "other_child" ? CHILD_TEXT.otherChild : TALK_TEXT.failed;
}

export function CallNameForm({
  englishName,
  nickname,
}: {
  englishName: string;
  nickname: string | null;
}) {
  const router = useRouter();
  const childId = useScreenChild()?.id;
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(NO_STATUS);
  const editRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // 칸을 열면 칸으로, 닫으면 '수정'으로 초점을 옮긴다(누르던 단추가 사라진다)
  const editing = draft !== null;
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) inputRef.current?.focus();
    else if (wasEditing.current) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || draft === null) return;
    setStatus(NO_STATUS);
    startTransition(async () => {
      const outcome = await saveParentCallName(
        { nickname: draft },
        childId,
      ).catch((error: unknown) => {
        unstable_rethrow(error);
        return null;
      });
      if (!outcome?.ok) {
        setStatus({ tone: "error", text: failureText(outcome?.reason) });
        return;
      }
      setDraft(null);
      setStatus({ tone: "ok", text: TALK_TEXT.callNameSaved });
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={submit}
      data-call-name=""
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-2 border-t border-ink-off-edge pt-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        {editing ? (
          <>
            <label htmlFor={id} className="font-bold">
              {TALK_TEXT.callName}
            </label>
            <input
              ref={inputRef}
              id={id}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={NAME_MAX_LENGTH}
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              aria-describedby={`${id}-note ${id}-status`}
              aria-invalid={status.tone === "error"}
              className={cn(
                "min-h-11 w-56 rounded-md border-2 border-ink bg-paper px-3",
                FOCUS_RING,
              )}
            />
            {/* key 가 없으면 '수정'을 누르는 동안 그 단추가 저장 단추로 바뀌어, 연 칸이 그대로 저장되고 닫힌다 */}
            <button
              key="save"
              type="submit"
              disabled={pending}
              className={cn(BUTTON, "bg-ink text-paper disabled:bg-paper")}
            >
              {TALK_TEXT.save}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setDraft(null);
                setStatus(NO_STATUS);
              }}
              className={cn(BUTTON, "bg-paper")}
            >
              {TALK_TEXT.cancel}
            </button>
          </>
        ) : (
          <>
            <span className="font-bold">{TALK_TEXT.callName}</span>
            <span data-call-name-now="">
              {callNameOf({ englishName, nickname })}
            </span>
            <button
              key="edit"
              ref={editRef}
              type="button"
              aria-label={`${TALK_TEXT.callName} ${TALK_TEXT.edit}`}
              onClick={() => {
                setDraft(nickname ?? "");
                setStatus(NO_STATUS);
              }}
              className={cn(BUTTON, "bg-paper")}
            >
              {TALK_TEXT.edit}
            </button>
          </>
        )}
      </div>
      {editing ? (
        <p id={`${id}-note`} className="text-ink-soft">
          {emptyCallNameText(englishName)}
        </p>
      ) : null}
      <StatusLine id={`${id}-status`} tone={status.tone} collapse>
        {status.text}
      </StatusLine>
    </form>
  );
}
