"use client";
// PIN 화면(정본 03 PIN 문단, 부모 화면 1차 spec 설계 1). PIN 입력, 다시 정하기(복구 코드나 요청자가 보낸 링크), 새 복구 코드 보이기의 세 판이다.
// PIN 과 복구 코드는 화면 메모리에만 두고, 보낸 뒤에는 칸을 비운다. 복구 코드가 준비되지 않은 집에는 복구 길을 보이지 않는다.
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { BigButton, SmallButton, StatusLine } from "@/components/board/board";
import { RecoveryCode } from "@/components/family/recovery-code";
import { ParentCard } from "@/components/parent/card";
import { PIN_INPUT_CLASS, PinInput } from "@/components/parent/pin-input";
import { SELF_TEXT } from "@/core/family/setup-text";
import type { DoorOutcome } from "@/core/parent/door";
import { DOOR_TEXT, doorMessage } from "@/core/parent/text/door";
import { isPin } from "@/core/profile/start";
import { dropLinkCode } from "@/lib/link-code";
import {
  closeParentDoor,
  openParentDoor,
  resetParentPin,
} from "@/server/actions/parent-door";
import { usePinLink } from "./use-pin-link";

/** shown 은 PIN 을 다시 정한 뒤 새 복구 코드를 한 번 보이는 판이다. */
type Mode = "open" | "recover" | "shown";
type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };

/** 액션이 답을 주지 못한 때(끊김 · 접근 쿠키 만료)도 같은 안내로 둔다. 코드가 바뀌거나 집이 멈춘 신호는 그 화면으로 잇는다. */
async function settled(call: Promise<DoorOutcome>): Promise<DoorOutcome> {
  try {
    return await call;
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, reason: "unavailable" };
  }
}

export function PinForm({
  recovery,
  isGuest = false,
  notice,
  onLeave,
}: {
  /** 다시 정할 길(복구 코드나 링크)이 이 집에 있는가. */
  recovery: boolean;
  /** 초대받은 집인가. 복구 코드도 없을 때 초대한 분에게 부탁하는 길을 알린다. */
  isGuest?: boolean;
  /** 처음 보일 안내(잠김 · 시간이 지나 닫힘). 없으면 빈 글. */
  notice: string;
  /** PIN 다시 정하기를 마치거나 그만둔 때. 링크로 열린 자리(PinLinkGate)가 원래 화면으로 돌아간다. */
  onLeave?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<Mode>("open");
  const [status, setStatus] = useState<Status>({ tone: "info", text: notice });
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  /** 링크로 온 값. 있으면 복구 코드 칸을 보이지 않는다. */
  const [linkCode, setLinkCode] = useState("");
  const [newRecovery, setNewRecovery] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPinAgain, setNewPinAgain] = useState("");
  const pinRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  // 하이드레이션 끝 표시(e2e 가 칸을 채우기 전에 기다린다 — 첫 실행 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  usePinLink(
    useCallback((linked: string) => {
      setLinkCode(linked);
      setMode("recover");
      setStatus(NO_STATUS);
    }, []),
  );

  function show(next: Mode, nextStatus: Status) {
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
    if (linkCode === "" && code.trim() === "") {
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
      const outcome = await resetParentPin({
        code: linkCode || code,
        newPin,
      }).catch((error: unknown) => {
        unstable_rethrow(error);
        return null;
      });
      if (outcome === null) {
        // 서버에서는 이미 바뀌었을 수 있다. 그때는 쓴 값이 버려져 다시 넣어도 통하지 않는다
        setStatus({ tone: "error", text: SELF_TEXT.resetNoAnswer });
        return;
      }
      if (outcome.ok) {
        forgetLink();
        show("shown", NO_STATUS);
        setNewRecovery(outcome.recoveryCode);
        return;
      }
      if (linkCode !== "") {
        // 기한이 지났거나 이미 쓴 링크다. 이 집에 다시 정할 길이 하나도 없으면 서버가 unavailable 로 답한다. 그 밖의 장애에는 링크를 버리지 않는다
        const isDead =
          outcome.reason === "wrong" ||
          (outcome.reason === "unavailable" && !recovery);
        if (isDead) {
          forgetLink();
          show(recovery ? "recover" : "open", {
            tone: "error",
            text: SELF_TEXT.linkFailed,
          });
          return;
        }
      }
      setCode("");
      setStatus({
        tone: "error",
        text: doorMessage(outcome, DOOR_TEXT.recoveryCode),
      });
      codeRef.current?.focus();
    });
  }

  function forgetLink() {
    dropLinkCode();
    setLinkCode("");
  }

  if (mode === "shown") {
    return (
      <ParentCard
        title={SELF_TEXT.newRecovery}
        className="mx-auto my-auto w-full max-w-md p-8"
      >
        <p role="status">{DOOR_TEXT.changed}</p>
        <p>{SELF_TEXT.recoveryShown}</p>
        <RecoveryCode
          code={newRecovery}
          text={SELF_TEXT}
          onNoted={() => {
            setNewRecovery("");
            show("open", { tone: "ok", text: DOOR_TEXT.changed });
            onLeave?.();
            // 열려 있던 부모 화면에서 왔으면 그 세션은 닫혔다. 쪽을 다시 그려 PIN 화면으로 잇는다
            router.refresh();
          }}
        />
      </ParentCard>
    );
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
          {linkCode === "" ? (
            <label className="flex flex-col gap-2 text-lg">
              {DOOR_TEXT.recoveryCode}
              <input
                ref={codeRef}
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={PIN_INPUT_CLASS}
              />
            </label>
          ) : null}
          {linkCode === "" && isGuest ? (
            <p className="text-ink-soft">{SELF_TEXT.noRecoveryCode}</p>
          ) : null}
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
            onClick={() => {
              forgetLink();
              show("open", NO_STATUS);
              onLeave?.();
            }}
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
