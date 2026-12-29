// '학습 현황' 탭 조각 넷의 그림과 글(부모 화면 1차 묶음 나 — AC-12f · AC-12g · AC-12h, 13절 C280 · C284 · C287).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProgressCellsView } from "@/app/(parent)/parent/panels/progress-cells";
import { TodayView } from "@/app/(parent)/parent/panels/today";
import { TopicView } from "@/app/(parent)/parent/panels/topic";
import { WeekView } from "@/app/(parent)/parent/panels/week";
import { type Activity, byArea, totalsOf } from "@/core/parent/activity";
import { plainWordsHits } from "@/core/parent/plain-words";
import {
  dateText,
  durationText,
  HOME_TEXT,
  kindName,
  rangeText,
  resultText,
  statusName,
  summaryText,
  titleText,
  topicTitle,
  unitPlace,
} from "@/core/parent/text/home";
import { weekOf } from "@/core/parent/week";

vi.mock("next/server", () => ({ after: () => {} }));

const TODAY = "2026-12-23";
const activity = (over: Partial<Activity> = {}): Activity => ({
  sessionId: "s1",
  area: "reading",
  kind: "regular",
  status: "completed",
  day: TODAY,
  minutes: 9,
  minutesByHour: [],
  spoken: 0,
  result: { type: "correct", right: 3, total: 4 },
  title: "형의 아침",
  ...over,
});
const today = (activities: Activity[]) =>
  renderToStaticMarkup(
    createElement(TodayView, {
      data: {
        day: TODAY,
        totals: totalsOf(activities),
        areas: byArea(activities),
      },
    }),
  );
const week = (activities: Activity[]) =>
  renderToStaticMarkup(
    createElement(WeekView, { week: weekOf(TODAY, activities) }),
  );

describe("오늘", () => {
  it("AC-12f 영역마다 마지막에 한 수업을 보이고, 펼치면 그날 한 수업마다 제목 · 종류 · 상태 · 걸린 시간 · 결과가 있다", () => {
    const html = today([
      activity(),
      activity({
        sessionId: "s2",
        kind: "review",
        title: "간식과 장난감",
        minutes: 4,
        status: "aborted",
        result: null,
      }),
    ]);
    const summary = html.match(/<summary.*?<\/summary>/)?.[0] ?? "";
    expect(summary).toContain("간식과 장난감");
    expect(summary).toContain("외 1개");
    const rows = html.match(/<tbody.*?<\/tbody>/)?.[0] ?? "";
    for (const text of ["형의 아침", "새 수업", "완료", "9분", "정답 3/4"])
      expect(rows).toContain(text);
    for (const text of ["간식과 장난감", "복습", "중단", "4분"])
      expect(rows).toContain(text);
    // 하지 않은 영역 셋
    expect(html.split(HOME_TEXT.notDone)).toHaveLength(4);
  });

  it("AC-12h 오늘 영어로 말한 문장의 합이 보인다", () => {
    const html = today([
      activity({ area: "speaking", spoken: 14 }),
      activity({ area: "talk", spoken: 19 }),
    ]);
    expect(html).toMatch(/data-spoken="">33개</);
    expect(html).toContain(HOME_TEXT.spoken);
  });

  it("한 것이 없는 날은 0 을 늘어놓지 않고 기록 없음만 보인다", () => {
    const html = today([]);
    expect(html).toContain(HOME_TEXT.noRecord);
    expect(html).not.toContain("0개");
  });
});

describe("이번 주", () => {
  it("요일 칸은 한 날 · 하지 않은 날을 글로도 읽어 주고, 아직 오지 않은 날은 비운다", () => {
    const html = week([activity(), activity({ area: "talk" })]);
    const count = (text: string) => html.split(`>${text}<`).length - 1;
    // 영역 둘 + 두 영역 이상 한 날 하나
    expect(count(HOME_TEXT.did)).toBe(3);
    // 월 · 화 · 수의 영역 넷 가운데 한 것 둘을 뺀 수
    expect(count(HOME_TEXT.didNot)).toBe(3 * 4 - 2);
    expect(html).toContain("12월 21일 – 27일");
    expect(html).not.toContain("연속");
    // 큰 수는 학습일 · 완료 수업 · 학습 시간 셋이다
    expect([...html.matchAll(/<dt[^>]*>([^<]+)/g)].map((m) => m[1])).toEqual([
      HOME_TEXT.studyDays,
      HOME_TEXT.finished,
      HOME_TEXT.time,
    ]);
  });

  it("이번 주 기록이 없으면 기록 없음만 보인다", () => {
    expect(week([])).toContain(HOME_TEXT.noRecord);
  });
});

describe("영역별 진도", () => {
  it("단계 · 단원 · 주제 · 정규 수업 수와 단원 칸 다섯을 보이고, 시작 전 영역은 시작 전이다", () => {
    const html = renderToStaticMarkup(
      createElement(ProgressCellsView, {
        areas: [
          {
            area: "reading",
            at: {
              level: 4,
              unit: 2,
              topic: "형의 아침",
              cells: ["passed", "current", "upcoming", "upcoming", "upcoming"],
              lessons: { done: 3, min: 8, available: 8 },
            },
          },
          {
            area: "talk",
            at: {
              level: 1,
              unit: 1,
              topic: null,
              cells: [],
              lessons: { done: 2, min: 2, available: 2 },
            },
          },
          { area: "speaking", at: null },
        ],
      }),
    );
    for (const text of ["4단계", "단원 2 · 형의 아침", "정규 수업 3 / 8회"])
      expect(html).toContain(text);
    // 진도·단계 탭의 조건 줄과 같은 글이다
    expect(html).toContain("완료한 대화 2 / 2회 · 충족");
    expect(html).toContain(`aria-label="${unitPlace(2, 5)}"`);
    expect(html.match(/data-unit-cell=/g)).toHaveLength(5);
    expect(html).toContain(HOME_TEXT.notStarted);
    expect(html).toContain('href="/parent/progress"');
  });

  it("알파벳 · 소리 단원은 번호 대신 이름으로 적는다", () => {
    const html = renderToStaticMarkup(
      createElement(ProgressCellsView, {
        areas: [
          {
            area: "reading",
            at: {
              level: 1,
              unit: 0,
              topic: null,
              cells: ["current"],
              lessons: { done: 1, min: 4, available: 4 },
            },
          },
        ],
      }),
    );
    expect(html).toContain("<p>알파벳 · 소리 단원</p>");
    expect(html).toContain('aria-label="알파벳 · 소리 단원"');
    expect(html).not.toMatch(/단원 0|0번째/);
  });
});

describe("대화 거리", () => {
  it("AC-12g 표현마다 뜻과 예문이 있고, 물어봐 달라는 한 줄은 한 번만 있다", () => {
    const html = renderToStaticMarkup(
      createElement(TopicView, {
        data: {
          when: "earlier",
          day: "2026-12-22",
          phrases: [
            { en: "jump", ko: "뛰다", example: "I can jump." },
            { en: "swim", ko: "수영하다", example: null },
          ],
        },
      }),
    );
    for (const text of ["지난 대화 거리", "jump", "뛰다", "I can jump."])
      expect(html).toContain(text);
    expect(html.split(HOME_TEXT.ask)).toHaveLength(2);
    expect(HOME_TEXT.ask).toBe("이 말을 언제 쓰는지 아이에게 물어봐 주세요");
  });
});

describe("글", () => {
  it("시간 · 날짜 · 기간의 꼴", () => {
    expect([0, 0.2, 9.4, 60, 109].map(durationText)).toEqual([
      "0분",
      "1분 미만",
      "9분",
      "1시간",
      "1시간 49분",
    ]);
    expect(dateText(TODAY)).toBe("12월 23일 (수)");
    expect(rangeText("2026-12-28", "2027-01-03")).toBe("12월 28일 – 1월 3일");
  });

  it("영역마다 결과 한 줄이 있고, 셀 수 없으면 비운다", () => {
    expect(resultText(null)).toBe("");
    expect(resultText({ type: "fixes", count: 1 })).toBe("고칠 곳 1개");
    expect(resultText({ type: "corrections", count: 2 })).toBe("교정 2개");
    expect(
      resultText({
        type: "speaking",
        score: 0.8,
        listening: { right: 1, total: 2 },
      }),
    ).toBe("점수 80% · 듣기 정답 1/2");
    expect(
      summaryText(
        activity({
          area: "talk",
          spoken: 19,
          result: { type: "talk", exchanges: 15 },
        }),
      ),
    ).toBe("9분 · 말 주고받기 15번 · 말한 문장 19개");
  });

  it("쉬운 말 규칙에 걸리는 글이 없다", () => {
    const texts = [
      ...Object.values(HOME_TEXT),
      ...(
        [
          "regular",
          "retry",
          "remedial",
          "practice",
          "untried",
          "review",
          "level_test",
          "placement",
        ] as const
      ).flatMap((kind) => [kindName(kind), titleText({ kind, title: null })]),
      ...(["completed", "aborted", "in_progress", "archived"] as const).map(
        statusName,
      ),
      ...(["today", "earlier"] as const).map(topicTitle),
      unitPlace(2, 5),
      dateText(TODAY),
      rangeText("2026-12-28", "2027-01-03"),
      resultText({ type: "feedback", state: "pending" }),
      resultText({ type: "feedback", state: "failed" }),
    ];
    expect(texts.flatMap((t) => plainWordsHits(t))).toEqual([]);
  });
});
