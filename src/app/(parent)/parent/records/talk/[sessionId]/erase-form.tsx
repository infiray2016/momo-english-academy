"use client";
// '이 대화 지우기'(부모 화면 1차 묶음 마 · AC-16c). 첫 단추는 지워지는 것과 남는 것을 보일 뿐이고, 읽은 뒤 '지우기'를 한 번 더 눌러야 지워진다.
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import { CHILD_TEXT } from "@/core/parent/text/child";
import { eraseBlockText, TALK_TEXT } from "@/core/parent/text/talk";
import { cn } from "@/lib/utils";
import { eraseParentTalk } from "@/server/actions/parent-talk";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
  FOCUS_RING,
);

function failureText(reason: string | undefined): string {
  if (reason === "open" || reason === "closing") return eraseBlockText(reason);
  return reason === "other_child"
    ? CHILD_TEXT.otherChild
    : TALK_TEXT.eraseFailed;
}

export function EraseForm({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const childId = useScreenChild()?.id;
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const openRef = useRef<HTMLButtonElement>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  function submit() {
    if (pending) return;
    setError("");
    startTransition(async () => {
      const outcome = await eraseParentTalk({ sessionId }, childId).catch(
        (failure: unknown) => {
          // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 아래 안내로 둔다
          unstable_rethrow(failure);
          return null;
        },
      );
      if (!outcome?.ok) {
        setError(failureText(outcome?.reason));
        return;
      }
      // 다시 읽은 쪽에는 전문 대신 '삭제된 기록'이 있고 이 칸은 없다
      router.refresh();
    });
  }

  return (
    <div
      data-erase-talk=""
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-3"
    >
      {asking ? (
        <EraseConfirm
          pending={pending}
          onSubmit={submit}
          onCancel={() => {
            setAsking(false);
            setError("");
            // 단추가 다시 그려진 뒤에 초점을 돌려놓는다
            requestAnimationFrame(() => openRef.current?.focus());
          }}
        />
      ) : (
        <button
          ref={openRef}
          type="button"
          onClick={() => setAsking(true)}
          className={cn(BUTTON, "w-fit bg-paper")}
        >
          {TALK_TEXT.erase}
        </button>
      )}
      <StatusLine tone="error" collapse>
        {error}
      </StatusLine>
    </div>
  );
}

/** 지워지는 것과 남는 것을 읽고 한 번 더 누르는 자리. 열리면 초점이 읽을 글로 온다. */
export function EraseConfirm({
  pending,
  onSubmit,
  onCancel,
}: {
  pending: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const textRef = useRef<HTMLDivElement>(null);
  useEffect(() => textRef.current?.focus(), []);
  return (
    <div data-erase-confirm="" className="flex flex-col gap-3">
      <div
        ref={textRef}
        tabIndex={-1}
        className={cn("flex flex-col gap-1", FOCUS_RING)}
      >
        <p className="font-bold">{TALK_TEXT.eraseWarn}</p>
        <p>{TALK_TEXT.eraseGone}</p>
        <p>{TALK_TEXT.eraseKept}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className={cn(BUTTON, "bg-paper")}
        >
          {TALK_TEXT.cancel}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onSubmit}
          className={cn(BUTTON, "bg-ink text-paper disabled:bg-paper")}
        >
          {TALK_TEXT.eraseSubmit}
        </button>
      </div>
    </div>
  );
}
