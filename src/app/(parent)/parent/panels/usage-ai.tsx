// 'AI 사용량' 조각(부모 화면 1차 묶음 가 · spec 설계 5 · 정본 4절 'AI 쉬는 중' 행, AC-8b · AC-8h · AC-8p · AC-P11). 쉬는 중이면 맨 위에 까닭 ·
// 풀리는 시각 · 다음 확인 시각을 보이고 버튼은 두지 않는다. 그 아래는 목업 판 3 의 차례대로 큰 숫자 넷과 일별 비용 막대가 먼저다. 이 화면을 여는 것만으로 AI 를 부르지 않는다(확인 호출은 응답 뒤 일).
import type { ReactNode } from "react";
import { ParentCard } from "@/components/parent/card";
import { ParentTable, type ParentTableRow } from "@/components/parent/table";
import { HOME_FAMILY_ID } from "@/core/family/home";
import { rangeText } from "@/core/parent/text/home";
import {
  AI_REST_TEXT,
  amount,
  chars,
  costLines,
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
  todayCallsText,
} from "@/core/parent/text/usage-ai";
import { costDaysOf } from "@/core/parent/usage-days";
import { cn } from "@/lib/utils";
import type { ParentContext } from "@/server/parent/context";
import {
  type AiUsage,
  type AiUsagePanelData,
  readAiUsagePanel,
} from "@/server/session/ai-gate";
import { Total, Totals } from "./today";

/** '비용이 큰 수업'에 보이는 줄 수(spec 설계 5 '비용이 큰 수업 다섯' — 화면 꼴 상수). */
const SESSION_ROWS = 5;
/** 일별 비용 막대의 가장 긴 길이(rem). */
const COST_BAR_REM = 5;

/** 초대받은 집에는 보이지 않는다. 비용과 계정은 요청자가 돌본다(13절 C366). */
export async function UsageAiPanel(ctx: ParentContext): Promise<ReactNode> {
  if (ctx.familyId !== HOME_FAMILY_ID) return null;
  const data = await readAiUsagePanel(ctx);
  return <UsageAiView data={data} today={ctx.today} />;
}

const totalMicros = (usage: AiUsage) =>
  usage.costMicros + usage.voice.costMicros;

export function UsageAiView({
  data,
  today,
}: {
  data: AiUsagePanelData;
  /** 오늘 학습일. */
  today: string;
}) {
  const { monthKey, month, day, child, forecastMicros } = data;
  const days = costDaysOf({
    byDay: month.byDay.map((d) => ({
      learningDay: d.learningDay,
      micros: d.costMicros + d.voiceMicros,
    })),
    monthKey,
    today,
  });
  const anyCall = month.calls + day.calls > 0;
  return (
    <ParentCard
      title={TEXT.title}
      right={
        days[0] ? (
          <span className="text-ink-soft">
            {rangeText(days[0].day, days.at(-1)?.day ?? today)}
          </span>
        ) : null
      }
    >
      <RestNotice data={data} />
      <Totals>
        <Total name={TEXT.month}>
          <Cost micros={totalMicros(month)} unknown={month.costUnknown} />
        </Total>
        {forecastMicros === null ? null : (
          <Total name={TEXT.forecast}>{dollars(forecastMicros)}</Total>
        )}
        <Total name={TEXT.alertAt}>{dollars(data.alerts.monthMicros)}</Total>
        <Total name={todayCallsText(day.calls)}>
          <Cost micros={totalMicros(day)} unknown={day.costUnknown} />
        </Total>
      </Totals>
      <Part title={householdPart(TEXT.dailyCost)}>
        {days.length === 0 ? (
          <p>{TEXT.noRecord}</p>
        ) : (
          <CostBars
            days={days}
            today={today}
            unknownOf={
              new Map(month.byDay.map((d) => [d.learningDay, d.costUnknown]))
            }
          />
        )}
      </Part>
      <CostTable data={data} />
      <Part title={TEXT.childToday}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
          {/* 집 전체의 오늘 호출 수(위의 큰 숫자)와 같으면 되풀이하지 않는다 */}
          {child.callsToday === day.calls ? null : (
            <Fact name={TEXT.calls}>{times(child.callsToday)}</Fact>
          )}
          <Fact name={TEXT.alertAt}>{times(child.alertCalls)}</Fact>
        </dl>
      </Part>
      <RangeTables name={TEXT.day} usage={day} data={data} />
      <RangeTables name={TEXT.month} usage={month} data={data} />
      {month.byDay.length === 0 ? null : (
        <Part title={householdPart(TEXT.byDay)}>
          <ParentTable
            caption={householdPart(TEXT.byDay)}
            head={[TEXT.date, TEXT.calls, TEXT.claude, TEXT.voice, TEXT.total]}
            rows={month.byDay.map((d) => ({
              key: d.learningDay,
              cells: [
                ...valueCells([
                  dayText(d.learningDay),
                  times(d.calls),
                  <Cost
                    key="claude"
                    micros={d.costMicros}
                    unknown={d.costUnknown}
                  />,
                  dollars(d.voiceMicros),
                  <Cost
                    key="total"
                    micros={d.costMicros + d.voiceMicros}
                    unknown={d.costUnknown}
                  />,
                ]),
              ],
            }))}
          />
        </Part>
      )}
      {anyCall || month.voice.chars + month.voice.failures > 0 ? (
        <Part title={householdPart(TEXT.quality)}>
          <ParentTable
            caption={householdPart(TEXT.quality)}
            head={[TEXT.item, TEXT.day, TEXT.month]}
            rows={qualityRows(day, month)}
          />
        </Part>
      ) : null}
      <p className="text-ink-soft">{countBasis(data.dayStartHour)}</p>
      <p className="text-ink-soft">{TEXT.costBasis}</p>
    </ParentCard>
  );
}

/** 일별 비용 막대. 날짜와 값은 읽어 주는 글과 아래 '날짜별' 표에 있고, 보이는 날짜는 양 끝뿐이다(한 달이면 칸이 좁다). */
function CostBars({
  days,
  today,
  unknownOf,
}: {
  days: readonly { day: string; micros: number }[];
  today: string;
  /** 날마다 비용을 모르는 호출 수. */
  unknownOf: ReadonlyMap<string, number | undefined>;
}) {
  const most = Math.max(...days.map((d) => d.micros));
  return (
    <div className="flex flex-col gap-1 tabular-nums">
      <ol
        data-cost-bars=""
        className="flex items-end gap-px sm:gap-1"
        style={{ height: `${COST_BAR_REM}rem` }}
      >
        {days.map(({ day, micros }) => (
          <li key={day} className="flex h-full min-w-0 flex-1 items-end">
            <span className="sr-only">
              {[dayText(day), ...costLines(micros, unknownOf.get(day))].join(
                " ",
              )}
            </span>
            <span
              data-bar=""
              aria-hidden="true"
              className={cn(
                "w-full rounded-t-sm",
                micros === 0
                  ? "h-1 bg-ink-off-edge"
                  : cn(
                      "min-h-1 border border-ink",
                      day === today ? "bg-ink" : "bg-kraft",
                    ),
              )}
              style={
                micros === 0
                  ? undefined
                  : { height: `${(micros / most) * COST_BAR_REM}rem` }
              }
            />
          </li>
        ))}
      </ol>
      <div aria-hidden className="flex justify-between text-sm text-ink-soft">
        <span>{dayText(days[0]?.day ?? today)}</span>
        {days.length > 1 ? (
          <span>{dayText(days.at(-1)?.day ?? today)}</span>
        ) : null}
      </div>
    </div>
  );
}

/** 비용 하나. 비용을 모르는 호출이 있으면 그 수를 아랫줄에 작게 적는다. */
function Cost({ micros, unknown }: { micros: number; unknown?: number }) {
  return costLines(micros, unknown).map((line, at) =>
    at === 0 ? (
      line
    ) : (
      <span key={line} className="block font-sans text-sm text-ink-soft">
        {line}
      </span>
    ),
  );
}

/** 표의 값 칸들. 좁은 화면에서 숫자가 줄 가운데서 끊기지 않게 한다(표가 옆으로 밀린다). */
function valueCells(values: readonly ReactNode[]): ReactNode[] {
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

/** 비용의 나눔. 합계 · 이번 달 알림 기준 · 월말 예상은 위의 큰 숫자에 있다. */
function CostTable({
  data: { day, month, alerts },
}: {
  data: AiUsagePanelData;
}) {
  const row = (name: string, today: ReactNode, thisMonth: ReactNode) => ({
    key: name,
    cells: [name, ...valueCells([today, thisMonth])],
  });
  return (
    <Part title={householdPart(TEXT.cost)}>
      <ParentTable
        caption={householdPart(TEXT.cost)}
        head={[TEXT.item, TEXT.day, TEXT.month]}
        rows={[
          row(
            TEXT.claude,
            <Cost micros={day.costMicros} unknown={day.costUnknown} />,
            <Cost micros={month.costMicros} unknown={month.costUnknown} />,
          ),
          row(
            TEXT.voice,
            dollars(day.voice.costMicros),
            dollars(month.voice.costMicros),
          ),
          row(TEXT.dayAlertAt, dollars(alerts.dayMicros), ""),
        ]}
      />
    </Part>
  );
}

/** 한 기간의 종류별 · 비용이 큰 수업(AC-8h — 오늘도 목적별 · 세션별로 보인다). 기록이 없는 표는 두지 않는다. */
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
      {usage.byPurpose.length === 0 ? null : (
        <Part title={title(TEXT.byPurpose)}>
          <ParentTable
            caption={title(TEXT.byPurpose)}
            stack="plain"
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
                  <Cost
                    key="cost"
                    micros={p.costMicros}
                    unknown={p.costUnknown}
                  />,
                ]),
              ],
            }))}
          />
        </Part>
      )}
      {usage.bySession.length === 0 ? null : (
        <Part title={title(TEXT.bySession)}>
          <ParentTable
            caption={title(TEXT.bySession)}
            stack="plain"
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
                  <Cost
                    key="cost"
                    micros={s.costMicros}
                    unknown={s.costUnknown}
                  />,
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
    ...((month.costUnknown ?? 0) + (day.costUnknown ?? 0) > 0
      ? [row(TEXT.costUnknown, (u) => u.costUnknown ?? 0, times)]
      : []),
    row(TEXT.voiceChars, (u) => u.voice.chars, chars),
    row(TEXT.voiceFailures, (u) => u.voice.failures, times),
    ...(month.voice.unpricedFamilies.length > 0
      ? [row(TEXT.voiceUnpriced, (u) => u.voice.unpricedFamilies.length, kinds)]
      : []),
  ];
}
