"use client";
// 아이의 기록을 다루는 안내와 동의(다른 가족 spec 설계 8 · 그림 7, 13절 C366). 처음 시작과 부모 화면(다시 보기 · 다시 동의)이 함께 쓴다.
// 두 칸에 모두 표시해야 단추가 눌린다. 서버도 두 칸과 안내의 판을 다시 본다.
import { unstable_rethrow } from "next/navigation";
import { useRef, useState } from "react";
import { BigButton, FOCUS_RING, StatusLine } from "@/components/board/board";
import {
  CONSENT_CHECKS,
  CONSENT_SECTIONS,
  CONSENT_TEXT,
  CONSENT_VERSION,
} from "@/core/family/consent";
import type { SetupStep } from "@/core/family/setup";
import { cn } from "@/lib/utils";
import type { ConsentInput, ConsentOutcome } from "@/server/family/setup";

/** 안내의 칸들. 좁은 화면에서는 제목 아래에 글이 온다. */
export function ConsentNotice({
  isHome = false,
}: {
  /** 요청자의 집에서 보는가. */
  isHome?: boolean;
}) {
  return (
    <dl className="border-t border-ink-off-edge">
      {CONSENT_SECTIONS.filter((s) => !(isHome && s.guestOnly)).map(
        ({ title, lines }) => (
          <div
            key={title}
            className="grid gap-x-6 gap-y-1 border-b border-ink-off-edge py-3 sm:grid-cols-[9rem_1fr]"
          >
            <dt className="font-heading">{title}</dt>
            <dd className="flex flex-col gap-1">
              {lines.map(({ text, note }) => (
                <p
                  key={text}
                  className={cn("break-keep", note && "text-ink-soft")}
                >
                  {text}
                </p>
              ))}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

export function ConsentForm({
  submitLabel,
  needBoth,
  agree,
  onAgreed,
}: {
  submitLabel: string;
  /** 두 칸에 모두 표시하기 전에 보일 까닭. */
  needBoth: string;
  agree: (input: ConsentInput) => Promise<ConsentOutcome>;
  onAgreed: (next: SetupStep) => void;
}) {
  const [checked, setChecked] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  /** 보내는 중. busy 는 다시 그려진 뒤에야 바뀌어, 잇달아 누른 둘째 번을 이것으로 막는다. */
  const sending = useRef(false);

  async function submit() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const outcome = await agree({
        version: CONSENT_VERSION,
        guardian: true,
        abroad: true,
      });
      if (outcome.ok) {
        onAgreed(outcome.next);
        return;
      }
      if (outcome.reason === "stale") {
        window.location.reload();
        return;
      }
      setMessage(CONSENT_TEXT.failed);
    } catch (error) {
      // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다
      unstable_rethrow(error);
      setMessage(CONSENT_TEXT.failed);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const isReady = checked.length === CONSENT_CHECKS.length;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col">
        {CONSENT_CHECKS.map(({ id, label }) => (
          <label
            key={id}
            className="flex min-h-14 cursor-pointer items-center gap-4 py-2"
          >
            <input
              type="checkbox"
              checked={checked.includes(id)}
              onChange={(e) => {
                const isOn = e.target.checked;
                setChecked((before) =>
                  isOn ? [...before, id] : before.filter((c) => c !== id),
                );
              }}
              className={cn("size-8 shrink-0 accent-ink", FOCUS_RING)}
            />
            <span className="break-keep">{label}</span>
          </label>
        ))}
      </div>
      {isReady ? null : <p className="break-keep">{needBoth}</p>}
      <StatusLine tone="error" collapse>
        {message}
      </StatusLine>
      <BigButton
        className="self-end"
        disabled={busy || !isReady}
        onClick={() => void submit()}
      >
        {submitLabel}
      </BigButton>
    </div>
  );
}
