"use client";
// 알림 줄과 '확인'(부모 화면 1차 묶음 사 · AC-8e). 폭 390 에서도 단추가 처음부터 보이도록 표가 아니라 목록으로 둔다.
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FOCUS_RING, StatusLine } from "@/components/board/board";
import {
  ALERT_TEXT,
  type AlertView,
  acknowledgeName,
  DEVICE_TEXT,
  DEVICES_ID,
} from "@/core/parent/text/alerts";
import { USAGE_AI_TEXT } from "@/core/parent/text/usage-ai";
import { cn } from "@/lib/utils";
import { acknowledgeParentAlert } from "@/server/actions/parent-alerts";

const BUTTON = cn(
  "inline-flex min-h-11 items-center justify-center rounded-md border-2 border-ink bg-paper px-4 whitespace-nowrap disabled:cursor-not-allowed disabled:border-ink-off-edge disabled:text-ink-off",
  FOCUS_RING,
);
const LINKS = {
  mic: { href: `/parent/settings#${DEVICES_ID}`, name: DEVICE_TEXT.howTo },
  usage: { href: "/parent/usage", name: USAGE_AI_TEXT.title },
} as const;

export function AlertList({ alerts }: { alerts: readonly AlertView[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  /** 확인을 저장하지 못한 알림. */
  const [failedId, setFailedId] = useState<string | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  // 하이드레이션 끝 표시(e2e 가 누르기 전에 기다린다 — PIN 화면과 같은 꼴)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  function acknowledge(id: string) {
    if (pending) return;
    setSaved(false);
    setFailedId(null);
    startTransition(async () => {
      const outcome = await acknowledgeParentAlert({ id }).catch(
        (error: unknown) => {
          // 부모 세션이 끝나 PIN 화면으로 가는 신호는 실패가 아니다. 그 밖(끊김 등)은 아래 안내로 둔다
          unstable_rethrow(error);
          return null;
        },
      );
      if (!outcome?.ok) {
        setFailedId(id);
        return;
      }
      setSaved(true);
      // 누른 단추가 사라지므로 초점을 결과 줄로 옮긴다
      statusRef.current?.focus({ preventScroll: true });
      router.refresh();
    });
  }

  return (
    <div data-alert-list="" data-hydrated={hydrated ? "" : undefined}>
      <div ref={statusRef} tabIndex={-1} className="outline-none">
        <StatusLine tone="ok" collapse>
          {saved ? ALERT_TEXT.acknowledged : ""}
        </StatusLine>
      </div>
      <ul className="flex flex-col">
        {alerts.map((alert) => (
          <AlertRow
            key={alert.id}
            alert={alert}
            failed={alert.id === failedId}
            pending={pending}
            onAcknowledge={() => acknowledge(alert.id)}
          />
        ))}
      </ul>
    </div>
  );
}

/** 알림 한 줄. 확인을 저장하지 못하면 누른 줄에 알린다(긴 목록의 아래쪽을 눌러도 보이도록). */
export function AlertRow({
  alert,
  failed,
  pending,
  onAcknowledge,
}: {
  alert: AlertView;
  failed: boolean;
  pending: boolean;
  onAcknowledge: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  // 저장하는 동안 단추를 잠가 초점이 풀리므로, 못 했으면 누른 단추로 돌려준다
  useEffect(() => {
    if (failed && !pending) buttonRef.current?.focus({ preventScroll: true });
  }, [failed, pending]);
  const failedLineId = `alert-failed-${alert.id}`;
  return (
    <li
      data-alert-open={alert.acknowledged ? undefined : ""}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-ink-off-edge py-3"
    >
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
        <p className="text-ink-soft tabular-nums">{alert.at}</p>
        <p className={alert.acknowledged ? undefined : "font-bold"}>
          {alert.title}
        </p>
        {alert.lines.map((line) => (
          <p key={line} className="text-ink-soft">
            {line}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {alert.link === null ? null : (
          <Link href={LINKS[alert.link].href} className={BUTTON}>
            {LINKS[alert.link].name}
          </Link>
        )}
        {alert.acknowledged ? (
          <span className="text-ink-soft">{ALERT_TEXT.acknowledged}</span>
        ) : (
          <button
            ref={buttonRef}
            type="button"
            data-alert-ack=""
            aria-label={acknowledgeName(alert)}
            aria-describedby={failed ? failedLineId : undefined}
            disabled={pending}
            onClick={onAcknowledge}
            className={BUTTON}
          >
            {ALERT_TEXT.acknowledge}
          </button>
        )}
      </div>
      {failed ? (
        <div id={failedLineId} className="basis-full">
          <StatusLine tone="error">{ALERT_TEXT.failed}</StatusLine>
        </div>
      ) : null}
    </li>
  );
}
