// 수업이 있는 단계만 여는 규칙(운영 열기 spec 설계 3 — AC-O3 · AC-O4)의 순수한 몫: 시작 단계 맞추기 · 준비 범위 알림 · 목록의 안내 두 줄 ·
// 부모 화면의 수업 수 · 오늘 완료. DB 몫은 tests/integration/open-levels 이다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  LessonBoard,
  ListBandDetail,
} from "@/app/(child)/[area]/lessons/lesson-board";
import { HomeCards, startHereAreaOf } from "@/app/(child)/home-cards";
import { AreaConditions } from "@/app/(parent)/parent/panels/conditions";
import { LevelChangeView } from "@/app/(parent)/parent/panels/level-change";
import { ProgressCellsView } from "@/app/(parent)/parent/panels/progress-cells";
import {
  type LessonCellView,
  type ListInput,
  lessonListState,
  lessonSlotCount,
  lessonsShort,
  newLessonLeft,
  type SessionLite,
} from "@/core/lesson-list/state";
import { conditionsOf, lessonCondition } from "@/core/parent/conditions";
import { alertViewOf } from "@/core/parent/text/alerts";
import { conditionLine } from "@/core/parent/text/progress";
import {
  checkFirstRunInput,
  type FirstRunInput,
  householdRowsOf,
  rangeEndThresholdKey,
  trackStartsOf,
} from "@/core/profile/start";
import {
  highestOpenLevel,
  type OpenLevels,
  openAtOrBelow,
  placementStartOf,
} from "@/core/seed/open-levels";
import { todayDone } from "@/core/today/done";
import type { HomeCard } from "@/server/home";
import { loadableSettings } from "../fixtures/seed/loadable";
import { TEST_SETTINGS } from "../fixtures/settings";

vi.mock("client-only", () => ({}));
vi.mock("@/server/actions/session", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: () => {},
  unstable_rethrow: () => {},
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/server/actions/parent-level", () => ({
  changeParentLevel: async () => ({ ok: false, reason: "unavailable" }),
}));

/** 2026-12-29 의 수업(쓰기 · 말하기 · 읽기 고정 1 · 3 · 4, 회화 3 · 4 · 6). */
const OPEN: OpenLevels = {
  reading: [1, 3, 4],
  writing: [1, 3, 4],
  speaking: [1, 3, 4],
  talk: [3, 4, 6],
};
const STARTED = new Date("2026-12-20T10:00:00+09:00");
const NOW = new Date("2026-12-29T19:00:00+09:00");
const TODAY = "2026-12-29";
const EMPTY_TEXT = "이 단계 수업을 준비하고 있어요";
const NEXT_TEXT = "다음 단원을 준비하고 있어요";

describe("시작 단계를 열린 단계에 맞추기", () => {
  it.each([
    [null, 1, 1],
    [1, 1, 1],
    [2, 1, 1],
    [3, 2, 3],
    [4, 3, 3],
    [5, 4, 4],
    [6, 5, 4],
  ])(
    "AC-O3 넘은 가장 높은 단계가 %s 이면 배치 결과 %i 단계를 %i 단계로 맞춘다",
    (highest, start, expected) => {
      expect(placementStartOf({ start, highest, open: OPEN.reading })).toBe(
        expected,
      );
    },
  );

  it("AC-O3 AI 읽기 수업으로 6단계가 열리면 6단계를 넘은 아이는 6단계에서 시작하고, 5단계까지 넘은 아이는 그대로 4단계다", () => {
    const open = [...OPEN.reading, 6];
    expect(placementStartOf({ start: 5, highest: 6, open })).toBe(6);
    expect(placementStartOf({ start: 4, highest: 5, open })).toBe(4);
    // 넘지 못한 단계로 올리지 않는다
    expect(placementStartOf({ start: 5, highest: 5, open })).toBe(4);
  });

  it("AC-O3 열린 단계가 아래에도 위에도 없으면 정한 단계에 그대로 둔다", () => {
    expect(placementStartOf({ start: 1, highest: 1, open: [3] })).toBe(1);
    expect(placementStartOf({ start: 2, highest: 3, open: [] })).toBe(2);
  });

  it("AC-O3 회화가 말하기를 따를 때는 바로 아래의 열린 단계이고, 없으면 지금 규칙의 단계다", () => {
    expect([1, 2, 3, 4, 5].map((l) => openAtOrBelow(l, OPEN.talk))).toEqual([
      1, 2, 3, 4, 4,
    ]);
  });

  it("준비 범위의 끝은 가장 높은 열린 단계이고, 열린 단계가 없으면 없다", () => {
    expect(highestOpenLevel(OPEN.talk)).toBe(6);
    expect(highestOpenLevel([])).toBeUndefined();
  });
});

describe("첫 실행", () => {
  const input = (startLevels: FirstRunInput["startLevels"]): FirstRunInput => ({
    pin: "246813",
    displayName: "모모",
    englishName: "Momo",
    avatar: "yellow",
    topicBundle: "1",
    alphabetUnknown: false,
    startLevels,
    mic: { result: "not_checked" },
  });

  it("AC-O3 영역마다 열린 단계만 받는다", () => {
    const ok = (startLevels: FirstRunInput["startLevels"]) =>
      checkFirstRunInput(input(startLevels), { open: OPEN }).ok;
    expect(ok({ reading: 4, talk: 6 })).toBe(true);
    expect(ok({ reading: 6 })).toBe(false);
    expect(ok({ reading: 2 })).toBe(false);
    expect(ok({ talk: 1 })).toBe(false);
  });

  it("AC-O3 말하기 1단계를 고르면 회화는 수업이 없어도 1단계이고, 3단계를 고르면 3단계다", () => {
    const talkOf = (speaking: number) =>
      trackStartsOf({
        chosen: { speaking },
        alphabetUnknown: false,
        open: OPEN,
        placementCap: 4,
      }).talk;
    expect(talkOf(1)).toMatchObject({ level: 1, source: "speaking_start" });
    expect(talkOf(3)).toMatchObject({ level: 3 });
  });

  it("AC-O3 준비 범위 알림은 그 영역의 가장 높은 열린 단계를 읽는다", () => {
    const values = Object.fromEntries(
      loadableSettings().settings.map((row) => [row.key, row.value]),
    );
    const { alerts } = householdRowsOf(input({ reading: 4, talk: 3 }), {
      profileId: "00000000-0000-4000-8000-000000000001",
      values,
      open: OPEN,
      seedRevision: 1,
      settingsVersion: 1,
      now: NOW,
    });
    // 읽기는 4단계까지라 알리고, 회화는 6단계까지 있어 3단계에서는 알리지 않는다
    expect(alerts.map(({ kind, value }) => ({ kind, value }))).toEqual([
      { kind: "seed_range_end_near", value: { level: 4, through: 4 } },
    ]);
  });
});

// ── 수업 목록 ──

const cell = (
  lessonNo: number,
  over: Partial<LessonCellView> = {},
): LessonCellView => ({
  unit: 1,
  kind: "assigned",
  lessonNo,
  lessonId: `l${lessonNo}`,
  variant: 1,
  title: `수업 ${lessonNo}`,
  newWords: [],
  unitWords: [],
  revision: 1,
  correction: 0,
  ...over,
});
const doneOf = (lessonNo: number): SessionLite => ({
  id: `s${lessonNo}`,
  status: "completed",
  kind: "regular",
  ref: { unit: 1, kind: "assigned", lessonNo },
  startedAt: NOW,
  completedAt: NOW,
  unit: 1,
});
const listInput = (over: Partial<ListInput> = {}): ListInput => ({
  area: "reading",
  level: 4,
  unit: 1,
  roundStartedAt: STARTED,
  currentPassed: false,
  unitsPassed: [],
  lessonsByUnit: { 1: [cell(1), cell(2)] },
  sessions: [],
  gate: { remainingLessons: 8, remainingDays: 5 },
  state: "normal",
  feedbackReady: [],
  remedialIssued: [],
  practice: [],
  reviewDue: false,
  unitsPerLevel: 5,
  ...over,
});
const tutorOf = (...cells: string[]): ListInput["tutor"] => ({
  lessons: cells.map((c) => ({ cell: c, lessonId: c, title: c })),
  hasFixed: false,
});
const boardHtml = (input: ListInput) =>
  renderToStaticMarkup(
    createElement(LessonBoard, {
      area: input.area,
      view: { ...lessonListState(input), aiRestLessonIds: [] },
      titles: {},
      tutorTeacherName: "미나",
      waitHintSeconds: TEST_SETTINGS["ui.wait_hint_seconds"].value as [
        number,
        number,
      ],
    }),
  );

describe("수업 목록의 안내", () => {
  it("AC-O4 수업이 하나도 없는 목록에는 준비하고 있다는 안내가 보이고, 빈 묶음은 두지 않는다", () => {
    const html = boardHtml(
      listInput({ lessonsByUnit: { 1: [] }, nextUnitEmpty: true }),
    );
    expect(html).toContain(EMPTY_TEXT);
    expect(html).toContain(NEXT_TEXT);
    expect(html).not.toContain("더 하면 열려요");
    expect(html).not.toContain("data-current-unit");
  });

  it("AC-O4 발급되지 않은 보강만 있는 단원도 아이에게는 빈 목록이다", () => {
    const only = [cell(1, { kind: "remedial" })];
    expect(boardHtml(listInput({ lessonsByUnit: { 1: only } }))).toContain(
      EMPTY_TEXT,
    );
  });

  it("AC-O4 다음 단원에 수업이 없으면 수업 수 · 학습일 어느 조건이 남았어도 할 수 없는 일을 말하지 않는다", () => {
    const lines = [
      { remainingLessons: 8, remainingDays: 5 },
      { remainingLessons: 0, remainingDays: 2 },
    ].map(
      (gate) =>
        lessonListState(listInput({ gate, nextUnitEmpty: true })).lockedNext,
    );
    expect(lines).toEqual([
      { unit: 2, line: { kind: "preparing" } },
      { unit: 2, line: { kind: "preparing" } },
    ]);
    const html = boardHtml(listInput({ nextUnitEmpty: true }));
    expect(html).toContain(NEXT_TEXT);
    expect(html).not.toContain(EMPTY_TEXT);
  });

  it("AC-O4 다음 단원에 수업이 있으면 지금 글 그대로다", () => {
    const html = boardHtml(listInput());
    expect(html).toContain("수업 8개를 더 하면 열려요");
    expect(html).not.toContain("준비하고 있어요");
  });

  it("AC-O4 AI 읽기 수업이 있는 목록은 빈 목록이 아니다", () => {
    const html = boardHtml(
      listInput({ lessonsByUnit: { 1: [] }, tutor: tutorOf("a") }),
    );
    expect(html).not.toContain("준비하고 있어요");
  });

  it("부모 확인 대기 안내가 있으면 그 안내 하나만 보인다", () => {
    const view = lessonListState(
      listInput({ lessonsByUnit: { 1: [] }, state: "parent_check" }),
    );
    expect(view.notice).toBe("parent_check");
    expect(view.empty).toBeUndefined();
  });
});

describe("오늘 할 수 있는 새 수업", () => {
  it("끝내지 않은 정규 · 연습 · AI 읽기 수업이 하나라도 있으면 남아 있다", () => {
    const all = [doneOf(1), doneOf(2)];
    expect(newLessonLeft(listInput({ sessions: [doneOf(1)] }))).toBe(true);
    expect(newLessonLeft(listInput({ sessions: all }))).toBe(false);
    expect(
      newLessonLeft(listInput({ sessions: all, tutor: tutorOf("a") })),
    ).toBe(true);
    expect(
      newLessonLeft(
        listInput({
          sessions: all,
          state: "practice",
          practice: [cell(3)],
        }),
      ),
    ).toBe(true);
  });

  it("끝낸 AI 읽기 수업만 있으면 남아 있지 않다", () => {
    const finished: SessionLite = {
      id: "t",
      status: "completed",
      kind: "tutor",
      tutor: { cell: "a", title: "a" },
      startedAt: NOW,
      completedAt: NOW,
    };
    const input = listInput({
      lessonsByUnit: { 1: [] },
      sessions: [finished],
      tutor: tutorOf("a"),
    });
    expect(newLessonLeft(input)).toBe(false);
  });

  it("첨삭을 기다리는 글은 오늘 할 수 있는 새 수업이 아니고, 첨삭이 오면 다시 새 수업이다", () => {
    const draft = (state: "awaiting" | "ready") =>
      listInput({
        area: "writing",
        level: 6,
        lessonsByUnit: { 1: [cell(1)] },
        writingDrafts: [
          {
            ref: { unit: 1, kind: "assigned", lessonNo: 1 },
            variant: 1,
            draftSessionId: "d",
            lessonRowId: "l1",
            kind: "regular",
            state,
          },
        ],
      });
    expect(newLessonLeft(draft("awaiting"))).toBe(false);
    expect(newLessonLeft(draft("ready"))).toBe(true);
  });

  it("다시 끝낸 AI 읽기 수업은 다시 하기로 세어, 새 수업이 없는 날에만 오늘 완료를 켠다", () => {
    const done = (isFirstFinish: boolean, noNewLessonPossible: boolean) =>
      todayDone({
        today: TODAY,
        sessions: [
          {
            kind: "tutor",
            status: "completed",
            learningDay: TODAY,
            isFirstFinish,
          },
        ],
        reviewDue: false,
        reviewDoneToday: false,
        noNewLessonPossible,
      });
    expect(done(false, true)).toEqual({ done: true, newLessonDone: false });
    expect(done(false, false)).toEqual({ done: false, newLessonDone: false });
    expect(done(true, false)).toEqual({ done: true, newLessonDone: true });
  });
});

// ── 부모 화면 ──

describe("부모 화면", () => {
  it("그 단원의 수업이 통과에 필요한 수보다 적으면 분모 대신 지금 있는 수업 수를 적고, 같거나 많으면 전과 같다", () => {
    const line = (area: "reading" | "talk", available: number) =>
      conditionLine(lessonCondition(area, { done: 1, min: 8, available }));
    expect(line("reading", 4)).toBe("정규 수업 1회 · 지금 있는 수업 4개");
    expect(line("talk", 3)).toBe("완료한 대화 1회 · 지금 있는 수업 3개");
    expect(line("reading", 8)).toBe("정규 수업 1 / 8회");
    expect(line("reading", 10)).toBe("정규 수업 1 / 8회");
  });

  it("AI 읽기 수업만 있는 단계에는 정규 수업 줄이 없고 학습일 줄은 그대로이며, 수업이 하나도 없는 단계의 글은 전과 같다", () => {
    const none = { done: 0, min: 8, available: 0 };
    const tutorOnly = { ...none, tutorOnly: true as const };
    const ids = (lessons: typeof none) =>
      conditionsOf({
        area: "reading",
        lessons,
        days: { done: 0, min: 5 },
      }).map((c) => c.id);
    expect(ids(tutorOnly)).toEqual(["days"]);
    expect(ids(none)).toEqual(["lessons", "days"]);
    const home = (lessons: typeof none) =>
      renderToStaticMarkup(
        createElement(ProgressCellsView, {
          areas: [
            {
              area: "reading",
              at: { level: 6, unit: 1, topic: null, cells: [], lessons },
            },
          ],
        }),
      );
    expect(home(tutorOnly)).toContain("6단계");
    expect(home(tutorOnly)).not.toContain("정규 수업");
    expect(home(none)).toContain("정규 수업 0회 · 지금 있는 수업 0개");
  });

  it("채울 수 없는 조건에는 막대를 그리지 않는다", () => {
    const html = (available: number) =>
      renderToStaticMarkup(
        createElement(AreaConditions, {
          area: "reading",
          conditions: conditionsOf({
            area: "reading",
            lessons: { done: 1, min: 8, available },
            days: { done: 1, min: 5 },
          }),
        }),
      );
    expect(html(4).match(/width:/g)).toHaveLength(1);
    expect(html(8).match(/width:/g)).toHaveLength(2);
  });

  it("AC-O3 단계 변경은 영역마다 그 영역의 단계를 보이고, 닫힌 단계는 누를 수 없고 '수업 준비 중'이다", () => {
    const place = {
      level: 3,
      unit: 1,
      since: null,
      conditions: [],
      alphabetOpen: false,
      inProgress: false,
      unseenFeedback: false,
    };
    const choices = (open: readonly number[]) =>
      [1, 2, 3].map((level) => ({ level, open: open.includes(level) }));
    const html = renderToStaticMarkup(
      createElement(LevelChangeView, {
        levels: {
          reading: choices(OPEN.reading),
          writing: choices(OPEN.writing),
          speaking: choices(OPEN.speaking),
          talk: choices(OPEN.talk),
        },
        areas: [{ area: "talk", at: place }],
      }),
    );
    const buttons = html.match(
      /<button[^>]*data-level-choice[^>]*>.*?<\/button>/g,
    );
    expect(buttons).toHaveLength(3);
    expect(buttons?.map((b) => b.includes("disabled=")) ?? []).toEqual([
      true,
      true,
      false,
    ]);
    expect(buttons?.map((b) => b.includes("수업 준비 중"))).toEqual([
      true,
      true,
      false,
    ]);
  });
});

// ── 고침 2: 홈과 아이 화면의 채울 수 없는 수 ──

describe("홈 카드", () => {
  const card = (area: HomeCard["area"], over = {}): HomeCard => ({
    area,
    gate: null,
    level: 1,
    unit: 1,
    thisWeek: 0,
    today: { done: false, newLessonDone: false },
    firstLesson: true,
    ...over,
  });
  const html = (one: HomeCard) =>
    renderToStaticMarkup(createElement(HomeCards, { cards: [one] }));

  it("AC-O4 보일 수업이 없는 카드는 준비 중이라고 알리고 시작 단추를 두지 않으며, 누르면 목록으로 간다", () => {
    const empty = html(card("reading", { empty: true }));
    expect(empty).toContain(EMPTY_TEXT);
    expect(empty).not.toMatch(/첫 수업을 해 봐요|시작!|이번 주|여기부터 해요/);
    expect(empty).toContain('href="/reading/lessons"');
    // 전에 수업을 한 영역이면 이번 주에 한 날은 그대로 보인다
    const before = html(
      card("reading", { empty: true, firstLesson: false, thisWeek: 2 }),
    );
    expect(before).toContain(EMPTY_TEXT);
    expect(before).toContain("이번 주 2일");
    expect(before).not.toContain("오늘 아직이에요");
  });

  it("AC-O4 '여기부터 해요'는 보일 수업이 없는 카드를 건너뛴다", () => {
    const done = { today: { done: true, newLessonDone: true } };
    const talk = card("talk", { empty: true });
    const cards = [card("reading", { empty: true }), card("writing"), talk];
    expect(startHereAreaOf(cards, true)).toBe("writing");
    expect(
      startHereAreaOf(
        [card("reading", done), card("writing", done), talk],
        true,
      ),
    ).toBeUndefined();
  });
});

describe("지금 단원의 수업이 최소 수업 수보다 적을 때", () => {
  it("AC-O4 다음 단원에 수업이 있어도 '더 하면 열려요' 대신 준비 중이다", () => {
    const html = boardHtml(listInput({ lessonsShort: true }));
    expect(html).toContain(NEXT_TEXT);
    expect(html).not.toContain("더 하면 열려요");
  });

  it("AC-O4 회화 위 띠의 끝낸 대화는 분모와 막대 없이 끝낸 수만 적는다", () => {
    const band = (talks: { done: number; min?: number }) =>
      renderToStaticMarkup(
        createElement(ListBandDetail, {
          area: "talk",
          band: {
            level: 3,
            unit: 1,
            cells: [],
            bars: {
              kind: "talk",
              known: { n: 0, of: 30 },
              talks,
              friendship: { n: 3, max: 10, teacherName: "미나" },
            },
          },
        }),
      );
    const short = band({ done: 1 });
    expect(short).toContain("끝낸 대화 1번");
    expect(short).not.toContain("끝낸 대화 1/");
    expect(short.match(/width:/g)).toHaveLength(2);
    expect(band({ done: 1, min: 6 })).toContain("끝낸 대화 1/6");
    expect(band({ done: 1, min: 6 }).match(/width:/g)).toHaveLength(3);
  });

  it("부모 화면과 목록이 같은 조건을 쓴다: 보강은 세지 않고, 같은 번호의 주제 변형은 하나로 센다", () => {
    const cells = [
      cell(1),
      cell(1, { variant: 2 }),
      cell(2),
      cell(1, { kind: "remedial" }),
    ];
    const available = lessonSlotCount(cells);
    expect(available).toBe(2);
    expect(lessonsShort({ available, min: 3 })).toBe(true);
    expect(lessonsShort({ available, min: 2 })).toBe(false);
    expect(
      lessonCondition("reading", { done: 0, min: 2, available })?.onlyLessons,
    ).toBeUndefined();
  });
});

describe("준비 범위 알림의 글", () => {
  const record = (thresholdKey: string) =>
    alertViewOf(
      {
        id: "a",
        kind: "seed_range_end_near",
        thresholdKey,
        value: { level: 4, through: 4 },
        learningDay: TODAY,
        createdAt: NOW,
        acknowledgedAt: null,
      } as Parameters<typeof alertViewOf>[0],
      "Asia/Seoul",
    );
  it("가장 높은 단계를 적고, 기준 키에 그 단계가 들어 더 높은 단계가 열리면 새 알림이 된다", () => {
    const key = rangeEndThresholdKey("writing", 4);
    expect(key).not.toBe(rangeEndThresholdKey("writing", 6));
    expect(JSON.stringify(record(key))).toContain(
      "쓰기 수업은 지금 4단계가 가장 높은 단계입니다",
    );
  });

  it("앞서 만든 알림(기준 키에 단계가 없음)은 이름과 글이 그대로다", () => {
    const text = JSON.stringify(record("seed.range_end_alert_margin:writing"));
    expect(text).toContain("쓰기 수업 준비 범위");
    expect(text).toContain("쓰기 수업은 4단계까지 준비되어 있습니다.");
  });
});
