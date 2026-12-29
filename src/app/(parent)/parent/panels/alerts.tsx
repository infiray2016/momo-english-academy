// '알림 내역' 조각(부모 화면 1차 묶음 사 · 정본 03 '알림 목록' 행, AC-5c · AC-8e). 확인하지 않은 것부터 새 차례로, 그 뒤 확인한 것을 보인다.
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import {
  ALERT_TEXT,
  type AlertView,
  openCountText,
} from "@/core/parent/text/alerts";
import { readAlerts } from "@/server/parent/alerts";
import type { ParentContext } from "@/server/parent/context";
import { AlertList } from "../records/alert-list";

export async function AlertsPanel(ctx: ParentContext): Promise<ReactNode> {
  return <AlertsView alerts={await readAlerts(ctx)} />;
}

export function AlertsView({ alerts }: { alerts: readonly AlertView[] }) {
  const open = alerts.filter((alert) => !alert.acknowledged).length;
  return (
    <ParentCard
      title={ALERT_TEXT.title}
      right={
        open === 0 ? null : (
          <span className="text-ink-soft">{openCountText(open)}</span>
        )
      }
    >
      {alerts.length === 0 ? (
        <p>{ALERT_TEXT.none}</p>
      ) : (
        <AlertList alerts={alerts} />
      )}
    </ParentCard>
  );
}
