// 'AI 사용량' 조각(부모 화면 1차 묶음 가 · spec 설계 5 · 정본 4절 'AI 쉬는 중' 행, AC-8b · AC-8h · AC-8p · AC-P11). 쉬는 중이면 맨 위에 까닭 ·
// 풀리는 시각 · 다음 확인 시각을 보이고 버튼은 두지 않는다. 이 화면을 여는 것만으로 AI 를 부르지 않는다(확인 호출은 응답 뒤 일).
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { ParentTable, type ParentTableRow } from "@/components/parent/table";
import {
  AI_REST_TEXT,
  amount,
  chars,
  countBasis,
  dayText,
  dollars,
  FAILURE_KINDS,
  failureName,
  householdPart,
  instantText,
  kinds,
  lessonName,
  percent,
  purposeName,
  restNotice,
  restReasonName,
  seconds,
  USAGE_AI_TEXT as TEXT,
  times,
} from "@/core/parent/text/usage-ai";
import type { ParentContext } from "@/server/parent/context";
import {
  type AiUsage,
  type AiUsagePanelData,
  readAiUsagePanel,
} from "@/server/session/ai-gate";

/** '비용이 큰 수업'에 보이는 줄 수(spec 설계 5 '비용이 큰 수업 다섯' — 화면 꼴 상수). */
const SESSION_ROWS = 5;

export async function UsageAiPanel(ctx: ParentContext): Promise<ReactNode> {
  return <UsageAiView data={await readAiUsagePanel(ctx)} />;
}

export function UsageAiView({ data }: { data: AiUsagePanelData }) {
  const { month, day } = data;
  return (
    <ParentCard title={TEXT.title}>
      <RestNotice data={data} />
      <CostTable data={data} />
      <Part title={TEXT.childToday}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
          <Fact name={TEXT.calls}>{times(data.child.callsToday)}</Fact>
          <Fact name={TEXT.alertAt}>{times(data.child.alertCalls)}</Fact>
          <Fact name={TEXT.safetyAt}>{times(data.child.safetyCalls)}</Fact>
        </dl>
      </Part>
      <RangeTables name={TEXT.day} usage={day} data={data} />
      <RangeTables name={TEXT.month} usage={month} data={data} />
      <Part title={householdPart(TEXT.byDay)}>
        {month.byDay.length === 0 ? (
          <p>{TEXT.noRecord}</p>
        ) : (
          <ParentTable
            caption={householdPart(TEXT.byDay)}
            head={[TEXT.date, TEXT.calls, TEXT.claude, TEXT.voice, TEXT.total]}
            rows={month.byDay.map((d) => ({
              key: d.learningDay,
              cells: [
                ...valueCells([
                  dayText(d.learningDay),
                  times(d.calls),
                  dollars(d.costMicros),
                  dollars(d.voiceMicros),
                  dollars(d.costMicros + d.voiceMicros),
                ]),
              ],
            }))}
          />
        )}
      </Part>
      <Part title={householdPart(TEXT.quality)}>
        <ParentTable
          caption={householdPart(TEXT.quality)}
          head={[TEXT.item, TEXT.day, TEXT.month]}
          rows={qualityRows(day, month)}
        />
      </Part>
      <p className="text-ink-soft">{countBasis(data.dayStartHour)}</p>
      <p className="text-ink-soft">{TEXT.costBasis}</p>
    </ParentCard>
  );
}

/** 표의 값 칸들. 좁은 화면에서 숫자가 줄 가운데서 끊기지 않게 한다(표가 옆으로 밀린다). */
function valueCells(values: readonly string[]): ReactNode[] {
  return values.map((value, at) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: 칸의 자리가 곧 이름이다
    <span key={at} className="whitespace-nowrap">
      {value}
    </span>
  ));
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-heading text-xl leading-tight">{title}</h3>
      {children}
    </div>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-soft">{name}</dt>
      <dd>{children}</dd>
    </>
  );
}

function RestNotice({ data: { rest, timeZone } }: { data: AiUsagePanelData }) {
  if (rest === null) return null;
  // 연결 장애와 계정 확인 필요는 풀리는 때가 정해지지 않아 칸을 비운다(AC-8p)
  const textOf = (at: Date | null) =>
    at === null ? "" : instantText(at, timeZone);
  return (
    <div
      data-ai-rest-reason={rest.reason}
      className="flex flex-col gap-2 rounded-card border-2 border-ink p-4"
    >
      <h3 className="font-heading text-xl leading-tight">
        {AI_REST_TEXT.title}
      </h3>
      <p>
        {restNotice(rest.reason, {
          until: textOf(rest.resumesAt),
          probeIntervalMinutes: rest.probeIntervalMinutes,
        })}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
        <Fact name={AI_REST_TEXT.reason}>{restReasonName(rest.reason)}</Fact>
        <Fact name={AI_REST_TEXT.resumesAt}>
          <span data-resumes-at="">{textOf(rest.resumesAt)}</span>
        </Fact>
        <Fact name={AI_REST_TEXT.nextCheckAt}>
          <span data-next-check-at="">{textOf(rest.nextCheckAt)}</span>
        </Fact>
      </dl>
    </div>
  );
}

function CostTable({ data }: { data: AiUsagePanelData }) {
  const { day, month, alerts, forecastMicros } = data;
  const row = (
    name: string,
    today: number,
    thisMonth: number,
  ): ParentTableRow => ({
    key: name,
    cells: [name, ...valueCells([dollars(today), dollars(thisMonth)])],
  });
  return (
    <Part title={householdPart(TEXT.cost)}>
      <ParentTable
        caption={householdPart(TEXT.cost)}
        head={[TEXT.item, TEXT.day, TEXT.month]}
        rows={[
          row(TEXT.claude, day.costMicros, month.costMicros),
          row(TEXT.voice, day.voice.costMicros, month.voice.costMicros),
          row(
            TEXT.total,
            day.costMicros + day.voice.costMicros,
            month.costMicros + month.voice.costMicros,
          ),
          row(TEXT.alertAt, alerts.dayMicros, alerts.monthMicros),
          ...(forecastMicros === null
            ? []
            : [
                {
                  key: TEXT.forecast,
                  cells: [
                    TEXT.forecast,
                    ...valueCells(["", dollars(forecastMicros)]),
                  ],
                },
              ]),
        ]}
      />
    </Part>
  );
}

/** 한 기간의 종류마다 · 비용이 큰 수업(AC-8h — 오늘도 목적별 · 세션별로 보인다). */
function RangeTables({
  name,
  usage,
  data,
}: {
  name: string;
  usage: AiUsage;
  data: AiUsagePanelData;
}) {
  const title = (part: string) => householdPart(name, part);
  return (
    <>
      <Part title={title(TEXT.byPurpose)}>
        {usage.byPurpose.length === 0 ? (
          <p>{TEXT.noRecord}</p>
        ) : (
          <ParentTable
            caption={title(TEXT.byPurpose)}
            head={[
              TEXT.purpose,
              TEXT.model,
              TEXT.calls,
              TEXT.sent,
              TEXT.received,
              TEXT.cost,
            ]}
            rows={usage.byPurpose.map((p) => ({
              key: p.purpose,
              cells: [
                purposeName(p.purpose),
                p.models.join(", "),
                ...valueCells([
                  times(p.calls),
                  amount(p.sentTokens),
                  amount(p.receivedTokens),
                  dollars(p.costMicros),
                ]),
              ],
            }))}
          />
        )}
      </Part>
      {usage.bySession.length === 0 ? null : (
        <Part title={title(TEXT.bySession)}>
          <ParentTable
            caption={title(TEXT.bySession)}
            head={[TEXT.lesson, TEXT.date, TEXT.calls, TEXT.cost]}
            rows={usage.bySession.slice(0, SESSION_ROWS).map((s) => ({
              key: s.sessionId ?? TEXT.outside,
              cells: [
                s.lesson === null ? TEXT.outside : lessonName(s.lesson),
                ...valueCells([
                  s.lesson === null
                    ? ""
                    : instantText(s.lesson.startedAt, data.timeZone),
                  times(s.calls),
                  dollars(s.costMicros),
                ]),
              ],
            }))}
          />
        </Part>
      )}
    </>
  );
}

function qualityRows(day: AiUsage, month: AiUsage): ParentTableRow[] {
  const row = (
    name: string,
    of: (usage: AiUsage) => number | null | undefined,
    format: (n: number) => string,
  ): ParentTableRow => ({
    key: name,
    cells: [
      name,
      ...valueCells(
        [day, month].map((usage) => {
          const value = of(usage);
          return value === null || value === undefined
            ? TEXT.unknown
            : format(value);
        }),
      ),
    ],
  });
  const failures = FAILURE_KINDS.filter(
    (kind) => (month.failures[kind] ?? day.failures[kind] ?? 0) > 0,
  );
  return [
    row(TEXT.latencyAverage, (u) => u.latency.averageMs, seconds),
    row(TEXT.latencySlowest, (u) => u.latency.slowestMs, seconds),
    row(TEXT.firstAverage, (u) => u.latency.firstSentenceAverageMs, seconds),
    row(TEXT.firstSlowest, (u) => u.latency.firstSentenceSlowestMs, seconds),
    ...failures.map((kind) =>
      row(failureName(kind), (u) => u.failures[kind] ?? 0, times),
    ),
    row(TEXT.cache, (u) => u.cacheRatio, percent),
    ...(month.unpriced + day.unpriced > 0
      ? [row(TEXT.unpriced, (u) => u.unpriced, times)]
      : []),
    row(TEXT.voiceChars, (u) => u.voice.chars, chars),
    row(TEXT.voiceFailures, (u) => u.voice.failures, times),
    ...(month.voice.unpricedFamilies.length > 0
      ? [row(TEXT.voiceUnpriced, (u) => u.voice.unpricedFamilies.length, kinds)]
      : []),
  ];
}
