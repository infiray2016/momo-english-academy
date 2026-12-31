// '학습 시간' · '저장 공간' · '학습 기록' 조각의 셈과 그림(부모 화면 1차 묶음 바 — AC-P2 · AC-P3 · AC-P4 · AC-P11 의 저장 공간 몫, 13절 C280 · C284 · C287).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RecentView } from "@/app/(parent)/parent/panels/recent";
import { UsageLearningView } from "@/app/(parent)/parent/panels/usage-learning";
import { UsageStorageView } from "@/app/(parent)/parent/panels/usage-storage";
import { RecordView } from "@/app/(parent)/parent/records/item/[id]/page";
import { type Activity, totalsOf } from "@/core/parent/activity";
import { learningWeekOf } from "@/core/parent/learning-usage";
import { durationText, summaryText } from "@/core/parent/text/home";
import {
  hoursText,
  megabytes,
  recordResultText,
  USAGE_LEARNING_TEXT as TEXT,
} from "@/core/parent/text/usage-learning";
import type { RecentRecord } from "@/server/parent/recent";

vi.mock("next/server", () => ({ after: () => {} }));

const TODAY = "2026-12-23"; // 수요일
const MONDAY = "2026-12-21";
const HOURS_PER_DAY = 24;

/** 시각(시)마다의 분에서 세션 하나. */
function activity(
  hours: Record<number, number>,
  over: Partial<Activity> = {},
): Activity {
  const minutesByHour = Array.from(
    { length: HOURS_PER_DAY },
    (_, h) => hours[h] ?? 0,
  );
  return {
    sessionId: "s1",
    area: "reading",
    kind: "regular",
    status: "completed",
    day: TODAY,
    minutes: minutesByHour.reduce((a, b) => a + b, 0),
    minutesByHour,
    spoken: 0,
    result: null,
    title: "형의 그림 숙제",
    ...over,
  };
}
const week = (activities: Activity[], day = TODAY) =>
  learningWeekOf(TODAY, day, activities);

describe("학습 사용량의 셈", () => {
  const activities = [
    activity({ 16: 10, 17: 2 }, { day: MONDAY }),
    activity({ 17: 6 }, { day: MONDAY, area: "writing", status: "aborted" }),
    activity({ 9: 4 }, { area: "talk" }),
    activity({ 17: 3 }, { area: "talk", status: "in_progress" }),
    activity({ 18: 5 }, { area: "speaking", kind: "placement" }),
    // 지난주 일요일
    activity({ 20: 7 }, { day: "2026-12-20" }),
  ];

  it("학습 시간(AC-P2): 요일 · 영역 · 시간대의 합이 모두 합계와 같고, 월요일 앞의 기록은 지난주다", () => {
    const w = week(activities);
    expect([w.fromDay, w.toDay]).toEqual([MONDAY, "2026-12-27"]);
    expect(w.minutes).toBe(30);
    expect(w.days.map((d) => d.minutes)).toEqual([
      18,
      null,
      12,
      null,
      null,
      null,
      null,
    ]);
    expect(w.days.map((d) => d.ahead)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
    expect(w.areas.reduce((n, a) => n + a.minutes, 0)).toBe(30);
    expect(w.hours).toEqual([
      { hour: 9, minutes: 4 },
      { hour: 16, minutes: 10 },
      { hour: 17, minutes: 11 },
      { hour: 18, minutes: 5 },
    ]);
    expect(week(activities, "2026-12-20")).toMatchObject({
      fromDay: "2026-12-14",
      toDay: "2026-12-20",
      minutes: 7,
    });
  });

  it("학습 시간(AC-P2)과 끝낸 수업은 학습 현황 탭이 쓰는 합과 같다", () => {
    const w = week(activities);
    const totals = totalsOf(activities.filter((a) => a.day >= MONDAY));
    expect(w.minutes).toBe(totals.minutes);
    expect(w.total.finished).toBe(totals.finished);
  });

  it("시작 · 완료 · 중단은 영역마다 세고, 배치 평가는 시간에만 든다", () => {
    const w = week(activities);
    const counts = w.areas.map((a) => [
      a.area,
      a.started,
      a.finished,
      a.aborted,
    ]);
    expect(counts).toEqual([
      ["reading", 1, 1, 0],
      ["writing", 1, 0, 1],
      ["speaking", 0, 0, 0],
      ["talk", 2, 1, 0],
    ]);
    expect(w.total).toEqual({ started: 4, finished: 2, aborted: 1 });
    expect(w.areas[2]?.minutes).toBe(5);
    expect(w.placement).toBe(true);
  });

  it("공부한 날 평균은 공부한 날로 나누고, 수업 하나 평균은 완료한 수업만 센다", () => {
    const w = week(activities);
    expect(w.dayAverage).toBe(15);
    expect(w.lessonAverage).toBe(8);
  });

  it("첫 활동도 넘기지 않은 수업은 시작에도 중단에도 없고, 그런 수업만 있는 날과 주는 기록 없음이다", () => {
    const left = (over: Partial<Activity>) => activity({}, over);
    const only = [
      left({ status: "aborted" }),
      left({ status: "in_progress", day: MONDAY }),
      left({ status: "archived", area: "talk" }),
    ];
    const none = week(only);
    expect(none.any).toBe(false);
    expect(none.days.every((d) => d.minutes === null)).toBe(true);
    expect(none.total).toEqual({ started: 0, finished: 0, aborted: 0 });
    // 끝낸 수업은 0분이어도 세고, 다른 날의 수는 그대로다
    const some = week([...only, left({ day: MONDAY }), activity({ 9: 4 })]);
    expect(some.total).toEqual({ started: 2, finished: 2, aborted: 0 });
    expect(some.days.slice(0, 3).map((d) => d.minutes)).toEqual([0, null, 4]);
    // 0분인 날은 공부한 날 평균에서 나누지 않는다
    expect(some.dayAverage).toBe(4);
  });

  it("부모가 단계를 바꿔 보관된 수업은 중단이고, 진행 중인 수업은 시작에만 든다", () => {
    const w = week([
      activity({ 9: 4 }, { status: "archived" }),
      activity({ 9: 4 }, { status: "in_progress" }),
    ]);
    expect(w.total).toEqual({ started: 2, finished: 0, aborted: 1 });
  });

  it("기록이 없거나(AC-P4) 완료한 수업이 없으면 평균은 0 이 아니라 없음이다", () => {
    const none = week([]);
    expect(none).toMatchObject({
      any: false,
      dayAverage: null,
      lessonAverage: null,
      mainHours: null,
      hours: [],
    });
    expect(
      week([activity({ 9: 3 }, { status: "aborted" })]).lessonAverage,
    ).toBeNull();
  });

  it("주로 하는 시간대는 가장 많이 한 이어진 두 시간이고, 빈 시간은 떼어 낸다", () => {
    expect(week(activities).mainHours).toEqual({ from: 16, to: 18 });
    expect(week([activity({ 16: 5 })]).mainHours).toEqual({ from: 16, to: 17 });
    // 같으면 이른 쪽이다
    expect(week([activity({ 9: 5, 16: 5 })]).mainHours).toEqual({
      from: 9,
      to: 10,
    });
    expect(week([activity({ 23: 5 })]).mainHours).toEqual({ from: 23, to: 24 });
    expect(week([activity({ 0: 5, 1: 1 })]).mainHours).toEqual({
      from: 0,
      to: 2,
    });
  });
});

describe("학습 시간 칸", () => {
  const view = (current: Activity[], last: Activity[] = []) =>
    renderToStaticMarkup(
      createElement(UsageLearningView, {
        data: {
          thisWeek: week(current),
          lastWeek: week(last, "2026-12-20"),
        },
      }),
    );
  const current = [
    activity({ 16: 41 }, { day: MONDAY }),
    activity({ 17: 9 }, { area: "talk", status: "aborted" }),
  ];

  it("막대마다 값이 글로 있고, 막대 그림은 읽어 주지 않는다", () => {
    const html = view(current);
    const days = html.match(/<ol data-day-bars.*?<\/ol>/)?.[0] ?? "";
    expect(days).toContain("41분");
    expect(days).toContain("9분");
    // 지나간 화요일만 '기록 없음'이고 오지 않은 날에는 글이 없다
    expect(days.split(TEXT.noRecord)).toHaveLength(2);
    const hours = html.match(/<ol data-hour-bars.*?<\/ol>/)?.[0] ?? "";
    expect(hours).toContain("16시");
    expect(hours).toContain("17시");
    for (const bar of html.match(/<span[^>]*data-bar=""[^>]*>/g) ?? [])
      expect(bar).toContain('aria-hidden="true"');
    expect(html).toContain(hoursText({ from: 16, to: 18 }));
    expect(html).toContain("시작하자마자 닫은 수업은 세지 않습니다.");
    for (const name of ["공부한 날 평균", "주로 하는 시간대"])
      expect(html).toContain(name);
  });

  it("이번 주와 지난주를 고를 수 있고 처음에는 이번 주다", () => {
    const html = view(current, [activity({ 20: 7 }, { day: "2026-12-20" })]);
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(2);
    expect(radios[0]).toContain("checked");
    expect(radios[1]).not.toContain("checked");
    expect(html).toContain("12월 14일 – 20일");
    expect(html).toContain("12월 21일 – 27일");
  });

  it("기록이 없는 주(AC-P4)는 막대나 0 대신 기록 없음이다", () => {
    const html = view([]);
    expect(html.split(TEXT.noRecord)).toHaveLength(3);
    expect(html).not.toContain("data-bar");
    expect(html).not.toContain("0분");
  });

  it("배치 평가가 든 주에만 배치 평가의 셈을 적는다", () => {
    expect(view(current)).not.toContain(TEXT.placementBasis);
    expect(view([activity({ 9: 3 }, { kind: "placement" })])).toContain(
      TEXT.placementBasis,
    );
  });
});

describe("저장 공간 칸", () => {
  it("저장 공간(AC-P11): 쓴 크기 · 한도와 비율 · 저장된 대화 수를 받은 값으로 적는다", () => {
    const html = renderToStaticMarkup(
      createElement(UsageStorageView, {
        data: { size: { usedMb: 38.4, limitMb: 500 }, talks: 62 },
      }),
    );
    for (const text of ["38MB", "500MB", "8%", "62개"])
      expect(html).toContain(text);
  });

  it("1MB 가 안 되는 크기와 1% 가 안 되는 비율을 0 으로 적지 않는다", () => {
    expect(megabytes(0.3)).toBe("1MB 미만");
    const html = renderToStaticMarkup(
      createElement(UsageStorageView, {
        data: { size: { usedMb: 0.3, limitMb: 500 }, talks: 0 },
      }),
    );
    expect(html).toContain("1% 미만");
  });

  it("크기를 받지 못한 집(C366)에는 크기 줄 없이 저장된 대화 수만 적는다", () => {
    const html = renderToStaticMarkup(
      createElement(UsageStorageView, { data: { size: null, talks: 62 } }),
    );
    expect(html).toContain("62개");
    expect(html).not.toMatch(/MB|%|data-storage-used/);
  });
});

const record = (over: Partial<RecentRecord> = {}): RecentRecord => ({
  activity: activity({ 16: 9 }, { area: "writing", title: "내 방 물건" }),
  firstLine: "I have a red bag.",
  erased: false,
  itemId: "a1",
  ...over,
});

describe("학습 기록 칸", () => {
  const view = (records: RecentRecord[]) =>
    renderToStaticMarkup(createElement(RecentView, { records }));

  it("날짜 · 영역 · 수업 제목 · 첫 문장 · 결과와 보기가 있고, 회화는 대화 기록으로 간다", () => {
    const talk = activity(
      { 17: 14 },
      { sessionId: "t1", area: "talk", title: "주말 이야기", spoken: 22 },
    );
    const html = view([
      record({ activity: talk, itemId: null, firstLine: "I played soccer." }),
      record(),
    ]);
    for (const text of [
      "12월 23일 (수)",
      "내 방 물건",
      "I have a red bag.",
      TEXT.noRecording,
    ])
      expect(html).toContain(text);
    expect(html.replace(/<[^>]*>/g, "")).toContain(summaryText(talk));
    // 줄은 가운뎃점에서만 바뀌고 토막은 끊기지 않는다
    expect(html).toContain('<span class="whitespace-nowrap">말한 문장 22개<');
    expect(html).toContain('href="/parent/records/talk/t1"');
    expect(html).toContain('href="/parent/records/item/a1"');
  });

  it("지운 원문은 삭제된 기록이고 보기가 없다", () => {
    const html = view([
      record({ erased: true, itemId: null, firstLine: null }),
    ]);
    expect(html).toContain(TEXT.erased);
    expect(html).not.toContain("href=");
    // 원문을 지워도 수업과 시간은 남는다
    expect(html).toContain("내 방 물건");
  });

  it("기록이 없으면(AC-P4) 기록 없음이고 표가 없다", () => {
    const html = view([]);
    expect(html).toContain(TEXT.noRecord);
    expect(html).not.toContain("<table");
  });

  it("끝내지 않은 수업은 상태를 함께 적고, 끝낸 수업은 적지 않는다", () => {
    const done = activity({ 9: 9 });
    expect(recordResultText(done)).toBe(summaryText(done));
    expect(recordResultText({ ...done, status: "aborted" })).toBe(
      `${durationText(9)} · 중단`,
    );
  });
});

describe("기록 하나의 전체 보기", () => {
  type Item = Parameters<typeof RecordView>[0]["item"];
  const view = (
    lines: (Omit<Item["lines"][number], "spare"> & { spare?: boolean })[],
    over: Partial<Item> = {},
  ) =>
    renderToStaticMarkup(
      createElement(RecordView, {
        item: {
          activity: activity({ 16: 9 }),
          lines: lines.map((line) => ({ spare: false, ...line })),
          feedback: [],
          erased: false,
          ...over,
        },
      }),
    );
  const cellsOf = (html: string) =>
    [...html.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map((m) =>
      (m[1] ?? "").replace(/<[^>]+>/g, " ").trim(),
    );

  it("물음과 아이의 답을 모두 보이고, 정답을 매기는 문항이 있을 때만 정답 칸이 있다", () => {
    const wrong = view([
      {
        key: "1",
        prompt: "Who is Tom?",
        answers: ["A cat", "A dog"],
        right: "A dog",
        graded: true,
      },
    ]);
    for (const text of ["Who is Tom?", "A cat", "A dog", TEXT.right])
      expect(wrong).toContain(text);
    const free = view([
      {
        key: "1",
        prompt: null,
        answers: ["I like it."],
        right: null,
        graded: false,
      },
    ]);
    expect(free).toContain("I like it.");
    expect(free).not.toContain(TEXT.right);
  });

  it("정답 칸에는 빈칸이 없다. 맞은 문항과 짝이 글로 갈린다", () => {
    const line = { answers: ["A cat"], right: null, graded: true };
    const html = view([
      { ...line, key: "1", prompt: "맞은 문항" },
      { ...line, key: "2", prompt: "짝", right: "A dog", spare: true },
    ]);
    expect(cellsOf(html).slice(3)).toEqual(
      ["맞은 문항", "A cat", "맞음", `한 번 더 짝`, "A cat", "A dog"].map(
        (text) => expect.stringMatching(text.replaceAll(" ", "\\s+")),
      ),
    );
    // 채점한 줄뿐이면 이름을 따로 붙이지 않는다
    expect(html).not.toContain(TEXT.graded);
    // 물음 칸이 없어도 한 번 더 한 줄을 안다
    expect(
      view([{ ...line, key: "1", prompt: null, graded: false, spare: true }]),
    ).toContain("한 번 더");
  });

  it("채점한 문제와 채점하지 않은 답은 표가 갈리고, 뒤의 표에는 정답 칸이 없다", () => {
    const line = { answers: ["A cat"], right: null };
    const html = view([
      { ...line, key: "1", prompt: "따라 말하기", graded: false },
      { ...line, key: "2", prompt: "듣고 고르기", graded: true },
      { ...line, key: "3", prompt: "말하기 질문", graded: false },
    ]);
    const tables = html.match(/<table.*?<\/table>/g) ?? [];
    expect(tables.map(cellsOf)).toEqual([
      [TEXT.prompt, TEXT.answer, TEXT.right, "듣고 고르기", "A cat", "맞음"],
      [
        TEXT.prompt,
        TEXT.answer,
        "따라 말하기",
        "A cat",
        "말하기 질문",
        "A cat",
      ],
    ]);
    expect(html.indexOf(TEXT.graded)).toBeLessThan(html.indexOf(TEXT.ungraded));
    expect(html).not.toContain("해당 없음");
  });

  it("첨삭은 아이의 글 아래에 칭찬 · 고칠 곳 · 까닭으로 있고, 모범 답안은 받은 때만 있다", () => {
    const one = {
      key: "1",
      spare: false,
      failed: false,
      praise: "잘 썼어요.",
      fixes: [
        { original: "I has", corrected: "I have", reason: "I 뒤에는 have" },
      ],
      modelAnswer: null,
    };
    const wrote = {
      key: "1",
      prompt: null,
      answers: ["I has a dog."],
      right: null,
      graded: false,
    };
    const html = view([wrote], { feedback: [one] });
    const at = html.indexOf("data-record-feedback");
    expect(at).toBeGreaterThan(html.indexOf("I has a dog."));
    for (const text of ["잘 썼어요.", "I has", "I have", "I 뒤에는 have"])
      expect(html.slice(at)).toContain(text);
    expect(html).not.toContain(TEXT.modelAnswer);
    const after = view([wrote], {
      feedback: [{ ...one, modelAnswer: "I have a dog." }],
    });
    expect(after).toContain(TEXT.modelAnswer);
    expect(after).toContain("I have a dog.");
    const failed = view([wrote], {
      feedback: [{ ...one, spare: true, failed: true, praise: "", fixes: [] }],
    });
    expect(failed).toContain("첨삭 못 함");
    expect(failed).toContain("첨삭 · 한 번 더");
    expect(failed).not.toContain(TEXT.praise);
  });

  it("첨삭이 오지 않은 글은 결과 줄의 상태 글이 말한다", () => {
    const waiting = activity(
      { 16: 9 },
      { area: "writing", result: { type: "feedback", state: "pending" } },
    );
    const html = view([], { activity: waiting });
    expect(html).toContain("첨삭 대기");
    expect(html).not.toContain("data-record-feedback");
  });

  it("지운 원문은 삭제된 기록이다", () => {
    const html = renderToStaticMarkup(
      createElement(RecordView, {
        item: {
          activity: activity({ 16: 9 }),
          lines: [],
          feedback: [],
          erased: true,
        },
      }),
    );
    expect(html).toContain(TEXT.erased);
    expect(html).not.toContain("<table");
  });
});
