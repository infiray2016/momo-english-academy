"use client";
// PIN 화면(정본 03 PIN 문단, 부모 화면 1차 spec 설계 1). PIN 입력과 복구 코드로 다시 정하기 두 판이다.
// PIN 과 복구 코드는 화면 메모리에만 두고, 보낸 뒤에는 칸을 비운다. 복구 코드가 준비되지 않은 집에는 복구 길을 보이지 않는다.
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { BigButton, SmallButton, StatusLine } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import type { DoorOutcome } from "@/core/parent/door";
import { DOOR_TEXT, doorMessage } from "@/core/parent/text/door";
import { isPin, PIN_LENGTH } from "@/core/profile/start";
import {
  closeParentDoor,
  openParentDoor,
  resetParentPin,
} from "@/server/actions/parent-door";

const NOT_DIGIT = /\D/g;
const INPUT_CLASS =
  "min-h-14 w-full rounded-2xl border-2 border-ink-soft bg-paper px-4 text-2xl focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-ink";

type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };

/** 액션이 답을 주지 못한 때(끊김 · 접근 쿠키 만료)도 같은 안내로 둔다. */
async function settled(call: Promise<DoorOutcome>): Promise<DoorOutcome> {
  try {
    return await call;
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

function PinInput({
  label,
  value,
  onChange,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <label className="flex flex-col gap-2 text-lg">
      {label}
      <input
        ref={inputRef}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={PIN_LENGTH}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(NOT_DIGIT, ""))}
        className={INPUT_CLASS}
      />
    </label>
  );
}

export function PinForm({
  recovery,
  notice,
}: {
  /** 복구 코드가 서버에 준비되어 있는가. */
  recovery: boolean;
  /** 처음 보일 안내(잠김 · 시간이 지나 닫힘). 없으면 빈 글. */
  notice: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"open" | "recover">("open");
  const [status, setStatus] = useState<Status>({ tone: "info", text: notice });
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPinAgain, setNewPinAgain] = useState("");
  const pinRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  // 하이드레이션 끝 표시(e2e 가 칸을 채우기 전에 기다린다 — 첫 실행 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  function show(next: "open" | "recover", nextStatus: Status) {
    setMode(next);
    setStatus(nextStatus);
    setPin("");
    setCode("");
    setNewPin("");
    setNewPinAgain("");
  }

  function submitOpen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!isPin(pin)) {
      pinRef.current?.focus();
      return;
    }
    setStatus(NO_STATUS);
    startTransition(async () => {
      const outcome = await settled(openParentDoor(pin));
      setPin("");
      if (outcome.ok) {
        router.refresh();
        return;
      }
      setStatus({ tone: "error", text: doorMessage(outcome, "PIN") });
      pinRef.current?.focus();
    });
  }

  function submitRecover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (code.trim() === "") {
      codeRef.current?.focus();
      return;
    }
    if (!isPin(newPin)) {
      setStatus({
        tone: "error",
        text: doorMessage({ reason: "invalid" }, "PIN"),
      });
      return;
    }
    if (newPin !== newPinAgain) {
      setStatus({ tone: "error", text: DOOR_TEXT.mismatch });
      return;
    }
    setStatus(NO_STATUS);
    startTransition(async () => {
      const outcome = await settled(resetParentPin({ code, newPin }));
      if (outcome.ok) {
        show("open", { tone: "ok", text: DOOR_TEXT.changed });
        return;
      }
      setCode("");
      setStatus({
        tone: "error",
        text: doorMessage(outcome, DOOR_TEXT.recoveryCode),
      });
      codeRef.current?.focus();
    });
  }

  const recovering = mode === "recover";
  return (
    <ParentCard
      title={recovering ? DOOR_TEXT.recoveryTitle : DOOR_TEXT.title}
      className="mx-auto my-auto w-full max-w-md p-8"
    >
      {recovering ? (
        <form
          key="recover"
          onSubmit={submitRecover}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-2 text-lg">
            {DOOR_TEXT.recoveryCode}
            <input
              ref={codeRef}
              type="password"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <PinInput
            label={DOOR_TEXT.newPin}
            value={newPin}
            onChange={setNewPin}
          />
          <PinInput
            label={DOOR_TEXT.newPinAgain}
            value={newPinAgain}
            onChange={setNewPinAgain}
          />
          <StatusLine tone={status.tone}>{status.text}</StatusLine>
          <BigButton type="submit" disabled={pending}>
            {DOOR_TEXT.changePin}
          </BigButton>
          <SmallButton
            disabled={pending}
            onClick={() => show("open", NO_STATUS)}
          >
            {DOOR_TEXT.back}
          </SmallButton>
        </form>
      ) : (
        <form
          key="open"
          onSubmit={submitOpen}
          data-pin-form=""
          data-hydrated={hydrated ? "" : undefined}
          className="flex flex-col gap-4"
        >
          <PinInput
            label={DOOR_TEXT.pin}
            value={pin}
            onChange={setPin}
            inputRef={pinRef}
          />
          <StatusLine tone={status.tone}>{status.text}</StatusLine>
          <BigButton type="submit" disabled={pending}>
            {DOOR_TEXT.open}
          </BigButton>
          {recovery ? (
            <SmallButton
              disabled={pending}
              onClick={() => show("recover", NO_STATUS)}
            >
              {DOOR_TEXT.forgot}
            </SmallButton>
          ) : null}
        </form>
      )}
      <form action={closeParentDoor} className="flex flex-col">
        <SmallButton type="submit">{DOOR_TEXT.toChild}</SmallButton>
      </form>
    </ParentCard>
  );
}
