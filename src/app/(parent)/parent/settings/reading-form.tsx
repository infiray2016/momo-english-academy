"use client";
// 읽기 수업의 확인 문제 수와 문제 더 풀기 고르기(13절 C333). 고르고 '변경'을 눌러야 바뀌고, 고른 칸만 보낸다.
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import { CHECK_COUNTS } from "@/core/parent/settings";
import { CHILD_TEXT } from "@/core/parent/text/child";
import { checkCountText, SETTINGS_TEXT } from "@/core/parent/text/settings";
import { cn } from "@/lib/utils";
import { changeParentReading } from "@/server/actions/parent-settings";
import type { ReadingSettings } from "@/server/parent/settings";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:bg-paper disabled:text-ink-off",
  FOCUS_RING,
);

type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };

export function ReadingForm({ settings }: { settings: ReadingSettings }) {
  const router = useRouter();
  const childId = useScreenChild()?.id;
  const [pending, startTransition] = useTransition();
  /** 이 화면에서 고르고 아직 저장하지 않은 칸. 나머지 칸은 저장된 값을 보인다. */
  const [picked, setPicked] = useState<Partial<ReadingSettings>>({});
  const [status, setStatus] = useState<Status>(NO_STATUS);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — PIN 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const shown = { ...settings, ...picked };
  const changed = <K extends keyof ReadingSettings>(key: K) =>
    shown[key] === settings[key] ? undefined : shown[key];
  const input = {
    checkCount: changed("checkCount"),
    extraPractice: changed("extraPractice"),
  };
  const isChanged =
    input.checkCount !== undefined || input.extraPractice !== undefined;

  function pick(part: Partial<ReadingSettings>) {
    if (pending) return;
    setPicked({ ...picked, ...part });
    setStatus(NO_STATUS);
  }

  function submit() {
    if (pending || !isChanged) return;
    setStatus(NO_STATUS);
    startTransition(async () => {
      const outcome = await changeParentReading(input, childId).catch(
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
            : SETTINGS_TEXT.failed;
        setStatus({ tone: "error", text });
        return;
      }
      setStatus({ tone: "ok", text: SETTINGS_TEXT.changed });
      // 고른 칸을 비워 저장된 값을 따르게 한다(남겨 두면 다른 창에서 바꾼 값을 되돌린다). 새 값과 함께 바뀌게 한 전환으로 묶는다
      startTransition(() => {
        setPicked({});
        router.refresh();
      });
    });
  }

  return (
    <div
      data-reading-form=""
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-4"
    >
      <Choices
        name={SETTINGS_TEXT.checkCount}
        options={CHECK_COUNTS.map((count) => ({
          value: count,
          text: checkCountText(count),
        }))}
        value={shown.checkCount}
        onPick={(checkCount) => pick({ checkCount })}
      />
      <Choices
        name={SETTINGS_TEXT.extraPractice}
        options={[
          { value: true, text: SETTINGS_TEXT.on },
          { value: false, text: SETTINGS_TEXT.off },
        ]}
        value={shown.extraPractice}
        onPick={(extraPractice) => pick({ extraPractice })}
      />
      <p className="text-ink-soft">{SETTINGS_TEXT.readingNote}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-label={`${SETTINGS_TEXT.reading} ${SETTINGS_TEXT.change}`}
          disabled={pending || !isChanged}
          onClick={submit}
          className={cn(BUTTON, "bg-ink text-paper")}
        >
          {SETTINGS_TEXT.change}
        </button>
        <StatusLine tone={status.tone}>{status.text}</StatusLine>
      </div>
    </div>
  );
}

/** 이름 하나와 나란한 단추들. 하나를 고른다. */
function Choices<T extends number | boolean>({
  name,
  options,
  value,
  onPick,
}: {
  name: string;
  options: readonly { value: T; text: string }[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="pb-2 font-bold">{name}</legend>
      {options.map((option) => (
        <button
          key={option.text}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onPick(option.value)}
          className={cn(
            BUTTON,
            "min-w-20 tabular-nums",
            option.value === value ? "bg-ink text-paper" : "bg-paper",
          )}
        >
          {option.text}
        </button>
      ))}
    </fieldset>
  );
}
