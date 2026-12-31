// '기기와 알림' 조각(부모 화면 1차 묶음 사 · 정본 03 '마이크' · '선생님 목소리' · 'AI 쉬는 중' 행, AC-5c · AC-24d · AC-28j). 쉬는 상태를 푸는 버튼은
// 두지 않는다(T1). 까닭마다의 안내와 호출 내역은 사용량 탭에 있어 그리로 잇는다. 알림 기준 둘은 여기서 바꾼다(C343). 초대받은 집에는 까닭과 계정 안내,
// 알림 기준을 보이지 않는다. 그 부모가 할 수 있는 일이 없고 비용 알림은 요청자의 집이 받는다(13절 C366).
import Link from "next/link";
import type { ReactNode } from "react";
import { FOCUS_RING } from "@/components/board/board";
import { ParentCard } from "@/components/parent/card";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { FAMILY_SELF_TEXT } from "@/core/family/text";
import { ALERT_LIMIT_KINDS } from "@/core/parent/settings";
import {
  aiOkText,
  DEVICE_TEXT,
  DEVICES_ID,
  voiceReasonName,
} from "@/core/parent/text/alerts";
import { ALERT_LIMIT_NAME, SETTINGS_TEXT } from "@/core/parent/text/settings";
import {
  AI_REST_TEXT,
  instantText,
  restReasonName,
  USAGE_AI_TEXT,
} from "@/core/parent/text/usage-ai";
import { cn } from "@/lib/utils";
import { type DeviceStatus, readDeviceStatus } from "@/server/parent/alerts";
import type { ParentContext } from "@/server/parent/context";
import {
  type AlertLimitValues,
  readAlertLimits,
} from "@/server/parent/settings";
import { AlertLimitForm } from "../settings/alert-limit-form";
import { MicRow } from "../settings/mic-row";

export async function DevicesPanel(ctx: ParentContext): Promise<ReactNode> {
  const [status, limits] = await Promise.all([
    readDeviceStatus(ctx),
    ctx.familyId === HOME_FAMILY_ID ? readAlertLimits(ctx) : null,
  ]);
  return <DevicesView status={status} limits={limits} />;
}

export function DevicesView({
  status,
  limits,
}: {
  status: DeviceStatus;
  /** 요청자의 집이 아니면 null. */
  limits: AlertLimitValues | null;
}) {
  return (
    <div id={DEVICES_ID}>
      <ParentCard title={DEVICE_TEXT.title}>
        <Row id="mic" name={DEVICE_TEXT.mic}>
          <MicRow
            speechSettings={status.speech}
            discardMode={status.discardMode}
            timeZone={status.timeZone}
            lastAlert={status.lastMicAlert}
          />
        </Row>
        <Row id="ai" name={DEVICE_TEXT.ai}>
          {limits === null && status.ai !== null ? (
            <GuestRest title={DEVICE_TEXT.aiRest} />
          ) : (
            <AiState status={status} />
          )}
        </Row>
        <Row id="voice" name={DEVICE_TEXT.voice}>
          {limits === null && status.voice.state === "rest" ? (
            <GuestRest title={DEVICE_TEXT.voiceRest} />
          ) : (
            <VoiceState status={status} />
          )}
        </Row>
        {limits === null ? null : (
          <>
            {ALERT_LIMIT_KINDS.map((kind) => (
              <Row key={kind} id={kind} name={ALERT_LIMIT_NAME[kind]}>
                <AlertLimitForm kind={kind} value={limits[kind]} />
              </Row>
            ))}
            <p className="text-ink-soft">{SETTINGS_TEXT.alertNote}</p>
          </>
        )}
      </ParentCard>
    </div>
  );
}

function Row({
  id,
  name,
  children,
}: {
  id: string;
  name: string;
  children: ReactNode;
}) {
  return (
    <section
      data-device={id}
      className="flex flex-col gap-2 border-t border-ink-off-edge pt-4"
    >
      <h3 className="font-heading text-xl leading-tight">{name}</h3>
      {children}
    </section>
  );
}

/** 쉬는 중일 때 초대받은 집에 보이는 글. */
function GuestRest({ title }: { title: string }) {
  return (
    <div data-guest-rest="">
      <p className="font-bold">{title}</p>
      <p>{FAMILY_SELF_TEXT.aiRest}</p>
    </div>
  );
}

type Fact = readonly [name: string, value: string];

function Facts({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
      {facts.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-ink-soft">{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function AiState({
  status: { ai, aiAnsweredAt, timeZone },
}: {
  status: DeviceStatus;
}) {
  if (ai === null)
    return <p data-ai-ok="">{aiOkText(aiAnsweredAt, timeZone)}</p>;
  // 연결 장애와 계정 확인 필요는 풀리는 때가 정해지지 않아 칸을 비운다(C46 · AC-8p)
  const textOf = (at: Date | null) =>
    at === null ? "" : instantText(at, timeZone);
  return (
    <>
      <p className="font-bold">{DEVICE_TEXT.aiRest}</p>
      <Facts
        facts={[
          [AI_REST_TEXT.reason, restReasonName(ai.reason)],
          [AI_REST_TEXT.resumesAt, textOf(ai.resumesAt)],
          [AI_REST_TEXT.nextCheckAt, textOf(ai.nextCheckAt)],
        ]}
      />
      <Link
        href="/parent/usage"
        className={cn(
          "inline-flex min-h-11 w-fit items-center rounded-md border-2 border-ink bg-paper px-4",
          FOCUS_RING,
        )}
      >
        {USAGE_AI_TEXT.title}
      </Link>
    </>
  );
}

function VoiceState({ status: { voice, timeZone } }: { status: DeviceStatus }) {
  if (voice.state === "off") return <p>{DEVICE_TEXT.deviceVoice}</p>;
  if (voice.state === "ok") return <p>{DEVICE_TEXT.ok}</p>;
  const { reason, resumesAt, nextCheckAt } = voice;
  // 지금은 다음 확인 시각만 정해진다. 풀리는 시각은 옛 판이 남긴 행에만 있을 수 있다(C343)
  const facts: Fact[] = [[AI_REST_TEXT.reason, voiceReasonName(reason)]];
  if (resumesAt !== null)
    facts.push([AI_REST_TEXT.resumesAt, instantText(resumesAt, timeZone)]);
  if (nextCheckAt !== null)
    facts.push([AI_REST_TEXT.nextCheckAt, instantText(nextCheckAt, timeZone)]);
  return (
    <>
      <p className="font-bold">{DEVICE_TEXT.voiceRest}</p>
      <Facts facts={facts} />
      {reason === "account" ? <p>{DEVICE_TEXT.voiceAccount}</p> : null}
    </>
  );
}
