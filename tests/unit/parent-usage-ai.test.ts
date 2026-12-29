// 부모 화면 'AI 사용량' 조각의 그림과 글(부모 화면 1차 묶음 가 · AC-8b · AC-8h · AC-8l · AC-8p · AC-P11). 까닭 안내 문장은 정본 11절의 글자와 견준다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { UsageAiView } from "@/app/(parent)/parent/panels/usage-ai";
import { AI_PURPOSES } from "@/core/ai/combo";
import { plainWordsHits } from "@/core/parent/plain-words";
import {
  AI_REST_TEXT,
  costLines,
  dollars,
  instantText,
  purposeName,
  restNotice,
  USAGE_AI_TEXT,
} from "@/core/parent/text/usage-ai";
import { aiUsageOf } from "@/server/ai/usage";
import type { AiUsage, AiUsagePanelData } from "@/server/session/ai-gate";
import { TEST_SETTINGS } from "../fixtures/settings";

vi.mock("next/server", () => ({ after: () => {} }));

const TZ = TEST_SETTINGS["app.timezone"].value;
const INTERVAL = TEST_SETTINGS["ai.probe_interval_minutes"].value;
type RestReason = NonNullable<AiUsagePanelData["rest"]>["reason"];
const REASONS: RestReason[] = ["console_limit", "connection", "account"];

const usage = (over: Partial<AiUsage> = {}): AiUsage => ({
  ...aiUsageOf([]),
  voice: { chars: 0, costMicros: 0, failures: 0, unpricedFamilies: [] },
  bySession: [],
  byDay: [],
  ...over,
});
const data = (over: Partial<AiUsagePanelData> = {}): AiUsagePanelData => ({
  rest: null,
  monthKey: "2026-10",
  month: usage(),
  day: usage(),
  forecastMicros: null,
  child: { callsToday: 12, alertCalls: 150 },
  alerts: { dayMicros: 1_000_000, monthMicros: 12_000_000 },
  timeZone: TZ,
  dayStartHour: TEST_SETTINGS["app.day_start_hour"].value,
  ...over,
});
const html = (over: Partial<AiUsagePanelData> = {}) =>
  renderToStaticMarkup(
    createElement(UsageAiView, {
      data: data(over),
      today: "2026-10-20",
    }),
  );

const RESUMES = new Date("2026-11-01T00:00:00Z");
const NEXT = new Date("2026-10-20T04:00:00Z");
const rest = (reason: RestReason, resumesAt: Date | null) => ({
  reason,
  resumesAt,
  nextCheckAt: NEXT,
  probeIntervalMinutes: INTERVAL,
});

describe("AI 쉬는 중 안내", () => {
  it("AC-8b 콘솔 한도: 까닭 · 풀리는 시각(한국 시간) · 다음 확인 시각 · 안내 문장이 있고 버튼은 없다", () => {
    const out = html({ rest: rest("console_limit", RESUMES) });
    expect(out).toContain('data-ai-rest-reason="console_limit"');
    expect(out).toContain(
      "한도를 올리지 않으면 11월 1일 09:00에 풀려요. Anthropic 콘솔 Billing 에서 한도를 올리면 앱을 쓰는 동안 한 시간 안에 저절로 풀려요",
    );
    expect(out).toContain('data-resumes-at="">11월 1일 09:00<');
    expect(out).toContain('data-next-check-at="">10월 20일 13:00<');
    expect(out).not.toMatch(/<button|<a |<form/);
  });

  it("AC-8p 확인 간격을 30 으로 바꾸면 콘솔 한도 문구가 '30분 안에'가 된다", () => {
    const text = (probeIntervalMinutes: number) =>
      restNotice("console_limit", { until: "", probeIntervalMinutes });
    expect(text(30)).toContain("앱을 쓰는 동안 30분 안에");
    expect(text(120)).toContain("앱을 쓰는 동안 2시간 안에");
  });

  it("AC-8p 연결 장애 · 계정 확인 필요는 풀리는 시각 칸이 비고 다음 확인 시각은 보인다", () => {
    for (const reason of ["connection", "account"] as const) {
      const out = html({ rest: rest(reason, null) });
      expect(out).toContain('data-resumes-at=""></span>');
      expect(out).toContain('data-next-check-at="">10월 20일 13:00<');
    }
  });

  it("AC-8l 까닭마다 안내 문장이 정본과 같다", () => {
    const text = (reason: RestReason) =>
      restNotice(reason, {
        until: "10월 21일 04:00",
        probeIntervalMinutes: INTERVAL,
      });
    expect(text("connection")).toBe(
      "AI 서버에 닿지 않아요. 아이가 앱을 쓰는 동안 몇 분마다 다시 확인해요",
    );
    expect(text("account")).toBe(
      "Anthropic 콘솔에서 API 키(만료 · 사용 중지)와 결제 정보를 확인해 주세요",
    );
  });

  it("쉬지 않으면 안내가 없다", () => {
    expect(html()).not.toContain(AI_REST_TEXT.title);
  });
});

describe("사용량", () => {
  it("AC-8h 오늘 호출과 비용이 종류마다 · 수업마다 보이고, 비용이 큰 수업은 다섯까지다", () => {
    const sessions = Array.from({ length: 7 }, (_, i) => ({
      sessionId: `s${i}`,
      calls: 2,
      costMicros: 900_000 - i * 100_000,
      lesson: {
        area: "talk" as const,
        level: 3,
        title: `이야기 ${i}`,
        startedAt: NEXT,
      },
    }));
    const out = html({
      day: usage({
        calls: 14,
        costMicros: 4_200_000,
        byPurpose: [
          {
            purpose: "talk_turn",
            models: ["claude-sonnet-5-5"],
            calls: 14,
            sentTokens: 12_345,
            receivedTokens: 678,
            costMicros: 4_200_000,
          },
        ],
        bySession: sessions,
      }),
    });
    expect(out).toContain(purposeName("talk_turn"));
    expect(out).toContain("claude-sonnet-5-5");
    expect(out).toContain("12,345");
    expect(out).toContain("4.20달러");
    expect(out).toContain("회화 · 3단계 · 이야기 4");
    expect(out).not.toContain("이야기 5");
  });

  const purpose = (costMicros: number) => ({
    purpose: "talk_turn" as const,
    models: ["claude-sonnet-5-5"],
    calls: 3,
    sentTokens: 10,
    receivedTokens: 5,
    costMicros,
  });
  const costDay = (learningDay: string, costMicros: number) => ({
    learningDay,
    calls: 3,
    costMicros,
    voiceMicros: 10_000,
  });
  /** 이번 달과 오늘에 기록이 있는 집. */
  const used = (): Partial<AiUsagePanelData> => ({
    month: usage({
      calls: 6,
      costMicros: 600_000,
      voice: {
        chars: 90,
        costMicros: 20_000,
        failures: 0,
        unpricedFamilies: [],
      },
      byPurpose: [purpose(600_000)],
      byDay: [costDay("2026-10-18", 400_000), costDay("2026-10-20", 200_000)],
    }),
    day: usage({
      calls: 12,
      costMicros: 200_000,
      voice: {
        chars: 40,
        costMicros: 10_000,
        failures: 0,
        unpricedFamilies: [],
      },
      byPurpose: [purpose(200_000)],
    }),
    forecastMicros: 961_000,
  });
  const totalsOf = (out: string) =>
    [
      ...out.matchAll(
        /<dt[^>]*>([^<]*)<\/dt><dd class="font-heading[^>]*>([^<]*)</g,
      ),
    ].map((m) => [m[1], m[2]]);

  it("AI 사용량(AC-P11): 큰 숫자 넷(이번 달 · 월말 예상 · 알림 기준 · 오늘과 호출 수)이 먼저이고 같은 값을 아래에서 되풀이하지 않는다", () => {
    const out = html(used());
    expect(totalsOf(out)).toEqual([
      ["이번 달", "0.62달러"],
      ["월말 예상", "0.96달러"],
      ["알림 기준", "12.00달러"],
      ["오늘 · 호출 12번", "0.21달러"],
    ]);
    expect(out.indexOf("오늘 · 호출 12번")).toBeLessThan(
      out.indexOf("data-cost-bars"),
    );
    for (const once of ["0.62달러", "0.96달러", "12.00달러", "12번"])
      expect(out.split(once), once).toHaveLength(2);
    // Claude 와 선생님 목소리의 나눔은 비용 표에 남는다
    expect(out).toMatch(/선생님 목소리<\/th><td[^>]*><span[^>]*>0\.01달러/);
    expect(out).toContain("하루 알림 기준");
  });

  it("AI 사용량(AC-P11): 일별 비용 막대는 1일부터 오늘까지이고 날마다 값이 글로도 있다", () => {
    const out = html(used());
    const bars = out.match(/<ol data-cost-bars.*?<\/ol>/)?.[0] ?? "";
    expect(bars.match(/data-bar=""/g)).toHaveLength(20);
    for (const bar of bars.match(/<span[^>]*data-bar=""[^>]*>/g) ?? [])
      expect(bar).toContain('aria-hidden="true"');
    expect(bars).toContain(">10월 18일 0.41달러<");
    expect(bars).toContain(">10월 19일 0.00달러<");
    expect(bars).toContain(">10월 20일 0.21달러<");
    expect(out).toContain("10월 1일 – 20일");
  });

  it("AI 사용량(AC-P4): 기록이 없는 달에는 막대 대신 기록 없음이 한 번만 있다", () => {
    const out = html();
    expect(out).not.toContain("data-cost-bars");
    expect(out.split(USAGE_AI_TEXT.noRecord)).toHaveLength(2);
  });

  it("AI 사용량(AC-P11): 그 아이만 센 칸과 집 전체를 센 표를 이름으로 가른다", () => {
    const titles = [...html(used()).matchAll(/<h3[^>]*>([^<]*)</g)].map(
      (m) => m[1],
    );
    const [own, ...others] = titles.filter((t) => t?.includes("아이"));
    expect(own).toBe(USAGE_AI_TEXT.childToday);
    expect(others).toEqual([]);
    const household = titles.filter((t) => t !== own);
    expect(household.length).toBeGreaterThan(0);
    for (const title of household) expect(title).toMatch(/^집 전체 · /);
    // 그 아이의 호출 수(견본 12)는 집 전체의 수와 다를 때만 그 칸에 있다
    const own12 = html({ day: usage({ calls: 20 }) });
    expect(own12.split(USAGE_AI_TEXT.childToday)[1]).toMatch(
      /^<\/h3><dl[^>]*><dt[^>]*>호출<\/dt><dd>12번/,
    );
  });

  it("AI 사용량(AC-P11): 월말 예상은 값이 있을 때만 보이고, 셀 수 없는 값은 0 으로 적지 않는다", () => {
    expect(html()).not.toContain(USAGE_AI_TEXT.forecast);
    expect(html({ forecastMicros: 31_000_000 })).toContain("31.00달러");
    const out = html(used());
    expect(out).toContain(`>${USAGE_AI_TEXT.unknown}<`);
    expect(out).not.toContain("0.0초");
    expect(out).not.toContain("NaN");
  });

  it("AI 사용량(AC-P11): 단가 없는 호출과 목소리 종류는 있을 때만 수로 보인다", () => {
    const names = [USAGE_AI_TEXT.unpriced, USAGE_AI_TEXT.voiceUnpriced];
    for (const name of names) expect(html()).not.toContain(name);
    // 없앤 하루 상한의 줄도 없다(C343)
    expect(html()).not.toContain("안전 상한");
    const out = html({
      month: usage({
        calls: 2,
        unpriced: 2,
        voice: {
          chars: 10,
          costMicros: 0,
          failures: 0,
          unpricedFamilies: ["other"],
        },
      }),
    });
    for (const name of names) expect(out).toContain(name);
  });

  it("AI 사용량(AC-P11): 돈 · 시각의 글", () => {
    expect(dollars(0)).toBe("0.00달러");
    expect(dollars(9_999)).toBe("0.01달러 미만");
    expect(dollars(1_234_567)).toBe("1.23달러");
    expect(instantText(new Date("2026-12-31T15:30:00Z"), TZ)).toBe(
      "1월 1일 00:30",
    );
  });

  it("조립한 글도 쓰지 않는 말 검사를 지난다(AC-P8)", () => {
    const texts = [
      html({ rest: rest("console_limit", RESUMES) }).replace(/<[^>]*>/g, " "),
      ...AI_PURPOSES.map(purposeName),
      ...REASONS.map((reason) =>
        restNotice(reason, {
          until: "10월 21일 04:00",
          probeIntervalMinutes: INTERVAL,
        }),
      ),
    ];
    for (const text of texts) expect(plainWordsHits(text), text).toEqual([]);
  });

  it("AC-R13 비용을 모르는 호출은 0달러로 보이지 않고 수를 따로 적는다. 없으면 그 글이 없다", () => {
    expect(html({ day: usage({ calls: 3 }) })).not.toContain(
      USAGE_AI_TEXT.costUnknown,
    );
    const out = html({
      month: usage({
        calls: 5,
        costMicros: 1_230_000,
        costUnknown: 2,
        byPurpose: [
          {
            purpose: "reading_tutor",
            models: [],
            calls: 2,
            sentTokens: 0,
            receivedTokens: 0,
            costMicros: 0,
            costUnknown: 2,
          },
        ],
      }),
    });
    const text = out.replace(/<[^>]+>/g, "|");
    expect(text).toMatch(/1\.23달러\|+비용을 모르는 호출 2번/);
    expect(text).toMatch(
      /AI 읽기 수업\|(?:[^달]|달(?!러))*비용을 모르는 호출 2번/,
    );
    expect(costLines(0, 2)).toEqual(["비용을 모르는 호출 2번"]);
    expect(costLines(0)).toEqual(["0.00달러"]);
  });
});
