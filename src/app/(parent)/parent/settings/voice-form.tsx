"use client";
// 선생님 목소리와 말 빠르기 고르기(13절 C362). 고른 것을 저장하기 전에 들을 수 있고, '변경'을 눌러야 바뀐다. 고른 칸만 보낸다.
import { unstable_rethrow, useRouter } from "next/navigation";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import { useScreenChild } from "@/components/child/screen-child";
import { CHILD_TEXT } from "@/core/parent/text/child";
import { SETTINGS_TEXT } from "@/core/parent/text/settings";
import {
  teacherVoiceText,
  VOICE_SPEED_TEXT,
  VOICE_TEXT,
} from "@/core/parent/text/voice";
import type { VoiceSpeed } from "@/core/tts/choice";
import { cn } from "@/lib/utils";
import { changeParentVoice } from "@/server/actions/parent-voice";
import type { VoiceSettings } from "@/server/parent/voice";
import { voiceSample } from "./voice-sample";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink px-4 disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:bg-paper disabled:text-ink-off",
  FOCUS_RING,
);
const DOOR_PATH = "/parent";
const SPEEDS = Object.keys(VOICE_SPEED_TEXT) as VoiceSpeed[];

type Status = { tone: "info" | "ok" | "error"; text: string };
const NO_STATUS: Status = { tone: "info", text: "" };
type Picked = { voices: Record<string, string>; speed?: VoiceSpeed };
const NOTHING: Picked = { voices: {} };

export function VoiceForm({ settings }: { settings: VoiceSettings }) {
  const router = useRouter();
  const childId = useScreenChild()?.id;
  const form = useRef<HTMLDivElement>(null);
  const [pending, startTransition] = useTransition();
  /** 이 화면에서 고르고 아직 저장하지 않은 것. 나머지는 저장된 값을 보인다. */
  const [picked, setPicked] = useState(NOTHING);
  const [status, setStatus] = useState(NO_STATUS);
  /** 지금 목소리를 들려주는 선생님. */
  const [playing, setPlaying] = useState<string | null>(null);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — PIN 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  // 칸 밖을 누르거나 쪽이 숨거나 떠나면 멈춘다. 켜진 소리 출력이 같은 탭의 마이크 확인 옆에 남지 않게 한다
  useEffect(() => {
    const onPress = ({ target }: PointerEvent) => {
      if (!form.current?.contains(target as Node)) voiceSample.stop();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") voiceSample.stop();
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("visibilitychange", onVisibility);
      voiceSample.stop();
    };
  }, []);

  const { teachers, playLimits } = settings;
  const voiceOf = (teacher: VoiceSettings["teachers"][number]) =>
    picked.voices[teacher.key] ?? teacher.picked;
  const speed = picked.speed ?? settings.speed;
  const changedVoices = teachers.filter((t) => voiceOf(t) !== t.picked);
  const isChanged = changedVoices.length > 0 || speed !== settings.speed;

  function pick(part: Partial<Picked>) {
    if (pending) return;
    // 듣던 것은 앞에 고른 목소리다. 멈춰 두어 다음 '듣기'가 새로 고른 것을 들려주게 한다
    voiceSample.stop();
    setPicked({ ...picked, ...part });
    setStatus(NO_STATUS);
  }

  async function listen(teacher: string, voice: string) {
    if (playing === teacher) {
      voiceSample.stop();
      return;
    }
    // 소리 출력은 누름 안에서 깨워야 하므로 첫 await 보다 앞에서 부른다
    const reading = voiceSample.play(
      { teacher, voice, speed },
      childId,
      playLimits,
    );
    setPlaying(teacher);
    setStatus(NO_STATUS);
    const end = await reading;
    // 다른 '듣기'로 바뀌었으면 그것이 읽는 중이다
    setPlaying((now) => (now === teacher ? null : now));
    if (end === "door") window.location.replace(DOOR_PATH);
    if (end === "failed" || end === "other_child")
      setStatus({
        tone: "error",
        text: end === "failed" ? VOICE_TEXT.failed : CHILD_TEXT.otherChild,
      });
  }

  function submit() {
    if (pending || !isChanged) return;
    setStatus(NO_STATUS);
    const input = {
      voices: Object.fromEntries(changedVoices.map((t) => [t.key, voiceOf(t)])),
      speed: speed === settings.speed ? undefined : speed,
    };
    startTransition(async () => {
      const outcome = await changeParentVoice(input, childId).catch(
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
      // 고른 것을 비워 저장된 값을 따르게 한다. 새 값과 함께 바뀌게 한 전환으로 묶는다(reading-form 과 같은 꼴)
      startTransition(() => {
        setPicked(NOTHING);
        router.refresh();
      });
    });
  }

  return (
    <div
      ref={form}
      data-voice-form=""
      data-hydrated={hydrated ? "" : undefined}
      className="flex flex-col gap-4"
    >
      {teachers.map((teacher) => {
        const name = teacherVoiceText(teacher.nameKo);
        const voice = voiceOf(teacher);
        return (
          <Row key={teacher.key} name={name}>
            {teacher.choices.map((choice, index) => (
              <Choice
                key={choice}
                name={`${name} ${index + 1}`}
                isPicked={choice === voice}
                onPick={() =>
                  pick({ voices: { ...picked.voices, [teacher.key]: choice } })
                }
                className="w-11 px-0"
              >
                {index + 1}
              </Choice>
            ))}
            <button
              type="button"
              aria-label={`${name} ${VOICE_TEXT.listen}`}
              aria-pressed={playing === teacher.key}
              onClick={() => void listen(teacher.key, voice)}
              className={cn(
                BUTTON,
                playing === teacher.key ? "bg-ink text-paper" : "bg-paper",
              )}
            >
              {VOICE_TEXT.listen}
            </button>
          </Row>
        );
      })}
      <Row name={VOICE_TEXT.speed}>
        {SPEEDS.map((one) => (
          <Choice
            key={one}
            isPicked={one === speed}
            onPick={() => pick({ speed: one })}
            className="min-w-20"
          >
            {VOICE_SPEED_TEXT[one]}
          </Choice>
        ))}
      </Row>
      <p className="text-ink-soft">{VOICE_TEXT.scope}</p>
      <p className="text-ink-soft">{VOICE_TEXT.nextLesson}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-label={`${VOICE_TEXT.title} ${SETTINGS_TEXT.change}`}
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

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="pb-2 font-bold">{name}</legend>
      {children}
    </fieldset>
  );
}

function Choice({
  name,
  isPicked,
  onPick,
  className,
  children,
}: {
  /** 보이는 글이 번호뿐일 때 읽어 주는 이름. */
  name?: string;
  isPicked: boolean;
  onPick: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={isPicked}
      onClick={onPick}
      className={cn(
        BUTTON,
        "tabular-nums",
        isPicked ? "bg-ink text-paper" : "bg-paper",
        className,
      )}
    >
      {children}
    </button>
  );
}
