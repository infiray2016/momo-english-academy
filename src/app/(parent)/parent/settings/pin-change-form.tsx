"use client";
// 부모 PIN 바꾸기(AC-P1): '변경'을 누르면 지금 PIN · 새 PIN · 새 PIN 한 번 더의 세 칸이 열린다. 판정은 서버가 하고, 틀린 횟수와 잠금은 PIN 화면과 같은 셈이다.
// PIN 은 화면 메모리에만 두고, 보낸 뒤에는 세 칸을 비운다. 바뀌면 서버가 새 쿠키를 주어 이 화면은 닫히지 않는다.
import { unstable_rethrow } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { PinInput } from "@/components/parent/pin-input";
import { DOOR_TEXT, doorMessage } from "@/core/parent/text/door";
import { isPin } from "@/core/profile/start";
import { cn } from "@/lib/utils";
import { changeParentPin } from "@/server/actions/parent-door";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
  FOCUS_RING,
);

type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };
const EMPTY = { pin: "", newPin: "", again: "" };

export function PinChangeForm() {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(EMPTY);
  const [status, setStatus] = useState<Status>(NO_STATUS);
  /** 보내는 중. pending 은 다시 그려진 뒤에야 바뀌어, 잇달아 누른 둘째 번을 이것으로 막는다. */
  const sending = useRef(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const newPinRef = useRef<HTMLInputElement>(null);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — PIN 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  // 칸을 열면 첫 칸으로, 닫으면 '변경'으로 초점을 옮긴다(누르던 단추가 사라진다)
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) pinRef.current?.focus();
    else if (wasEditing.current) openRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  function show(open: boolean, next: Status) {
    setEditing(open);
    setDraft(EMPTY);
    setStatus(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const { pin, newPin, again } = draft;
    if (!isPin(pin) || !isPin(newPin)) {
      const text = doorMessage({ reason: "invalid" }, "PIN");
      setStatus({ tone: "error", text });
      (isPin(pin) ? newPinRef : pinRef).current?.focus();
      return;
    }
    if (newPin !== again) {
      setStatus({ tone: "error", text: DOOR_TEXT.mismatch });
      newPinRef.current?.focus();
      return;
    }
    sending.current = true;
    setStatus(NO_STATUS);
    startTransition(async () => {
      try {
        const outcome = await changeParentPin({ pin, newPin }).catch(
          (error: unknown) => {
            // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 이미 바뀌었을 수 있어 따로 알린다
            unstable_rethrow(error);
            return null;
          },
        );
        if (outcome?.ok) {
          show(false, { tone: "ok", text: DOOR_TEXT.changed });
          return;
        }
        const text = outcome
          ? doorMessage(outcome, DOOR_TEXT.nowPinName)
          : DOOR_TEXT.noAnswer;
        show(true, { tone: "error", text });
        pinRef.current?.focus();
      } finally {
        sending.current = false;
      }
    });
  }

  const set = (key: keyof typeof EMPTY) => (value: string) =>
    setDraft((before) => ({ ...before, [key]: value }));

  return (
    <form
      onSubmit={submit}
      data-pin-change=""
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-4"
    >
      {editing ? (
        <>
          <div className="flex max-w-md flex-col gap-4">
            <PinInput
              label={DOOR_TEXT.nowPin}
              value={draft.pin}
              onChange={set("pin")}
              inputRef={pinRef}
            />
            <PinInput
              label={DOOR_TEXT.newPin}
              value={draft.newPin}
              onChange={set("newPin")}
              inputRef={newPinRef}
            />
            <PinInput
              label={DOOR_TEXT.newPinAgain}
              value={draft.again}
              onChange={set("again")}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {/* key 가 없으면 '변경'을 누르는 동안 그 단추가 보내는 단추로 바뀐다(부르는 이름 칸과 같은 까닭) */}
            <button
              key="submit"
              type="submit"
              disabled={pending}
              className={cn(BUTTON, "bg-ink text-paper disabled:bg-paper")}
            >
              {DOOR_TEXT.changePin}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => show(false, NO_STATUS)}
              className={cn(BUTTON, "bg-paper")}
            >
              {DOOR_TEXT.cancel}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span>{DOOR_TEXT.pinSet}</span>
          <button
            key="open"
            ref={openRef}
            type="button"
            aria-label={`${DOOR_TEXT.parentPin} ${DOOR_TEXT.change}`}
            onClick={() => show(true, NO_STATUS)}
            className={cn(BUTTON, "bg-paper")}
          >
            {DOOR_TEXT.change}
          </button>
        </div>
      )}
      <StatusLine tone={status.tone} collapse>
        {status.text}
      </StatusLine>
    </form>
  );
}
