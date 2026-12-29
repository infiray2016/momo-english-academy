// '진도·단계' 탭의 판정 · 글 · 그림(부모 화면 1차 묶음 라 — AC-12b · AC-12f · AC-21a · AC-21b · AC-21c). DB 몫은 tests/integration/parent-level 이다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { GateNote } from "@/app/(parent)/parent/panels/conditions";
import { LevelChangeView } from "@/app/(parent)/parent/panels/level-change";
import { LevelHistoryView } from "@/app/(parent)/parent/panels/level-history";
import { PositionView } from "@/app/(parent)/parent/panels/position";
import { LevelConfirm } from "@/app/(parent)/parent/progress/level-change-form";
import { type SessionKind, unitGateOf } from "@/core/lesson-list/state";
import { conditionsOf, unitDaysOf } from "@/core/parent/conditions";
import {
  changeUnitOf,
  LEVEL_CHANGE_SOURCE,
  type LevelEvent,
  levelEventOf,
  levelHistoryOf,
  levelNoticeOf,
  levelSinceOf,
  reasonOf,
} from "@/core/parent/level-reason";
import {
  changedText,
  conditionText,
  dayText,
  PROGRESS_TEXT,
  placementFirstLines,
  reasonName,
  sinceText,
} from "@/core/parent/text/progress";
import { AREAS, type Area } from "@/core/seed/structure";
import { homeNoticeText } from "@/server/home/notice";
import type { AreaLevel } from "@/server/parent/level";

vi.mock("next/navigation", () => ({
  redirect: () => {},
  unstable_rethrow: () => {},
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("@/server/actions/parent-level", () => ({
  changeParentLevel: async () => ({ ok: false, reason: "unavailable" }),
}));

const TODAY = "2026-12-28";
const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 0, minute));
let made = 0;
function event(
  area: Area,
  from: number | null,
  to: number,
  minute: number,
  source: string | null = LEVEL_CHANGE_SOURCE,
  kind = "parent_adjustment",
): LevelEvent {
  made += 1;
  return {
    id: `e${made}`,
    kind,
    area,
    source,
    from: from === null ? null : { level: from, unit: 1 },
    to: { level: to, unit: 1 },
    at: at(minute),
  };
}

describe("그 단계가 된 까닭", () => {
  it("AC-12f 까닭 다섯을 사건의 종류와 까닭 값에서 가린다", () => {
    const placement = event(
      "reading",
      null,
      3,
      0,
      "placement",
      "auto_judgement",
    );
    const cases: [LevelEvent, string | null][] = [
      [placement, "placement"],
      [event("reading", null, 1, 0, "first_run"), "first_run"],
      [event("reading", null, 1, 0, "first_run_alphabet"), "first_run"],
      [event("reading", 3, 4, 0), "parent"],
      [event("reading", 3, 4, 0, "preview_jump"), "parent"],
      [event("reading", 3, 4, 0, null, "auto_judgement"), "level_test"],
      [event("reading", 3, 4, 0, null, "promoted_without_pass"), "not_passed"],
      [event("reading", 3, 3, 0, null, "auto_judgement"), null],
      [event("reading", 3, 4, 0, null, "seed_correction_recalc"), null],
    ];
    for (const [e, reason] of cases)
      expect(reasonOf(e, [e]), `${e.kind} ${e.source}`).toBe(reason);
  });

  it("AC-12f 말하기를 따라 정해진 회화의 까닭은 같은 때에 정해진 말하기의 까닭이다", () => {
    const talk = event("talk", null, 2, 5, "speaking_start", "auto_judgement");
    const placed = event("speaking", null, 2, 5, "placement", "auto_judgement");
    const chosen = event("speaking", null, 2, 5, "first_run");
    const later = event("speaking", 2, 3, 9);
    expect(reasonOf(talk, [later, placed, talk])).toBe("placement");
    expect(reasonOf(talk, [later, chosen, talk])).toBe("first_run");
    expect(reasonOf(talk, [later, talk])).toBeNull();
  });

  it("AC-12f 지금 단계가 된 사건은 그 단계로 바뀐 가장 늦은 것이고, 같은 단계에서 다시 시작한 것은 아니다", () => {
    const first = event("reading", null, 3, 0, "placement", "auto_judgement");
    const up = event("reading", 3, 4, 1);
    const again = event("reading", 4, 4, 2);
    const other = event("writing", 2, 4, 3);
    const events = [again, other, up, first];
    expect(levelSinceOf(events, "reading", 4)).toBe(up);
    expect(levelSinceOf(events, "reading", 5)).toBeUndefined();
    expect(levelHistoryOf(events)).toEqual([other, again, up, first]);
  });

  it("단원만 넘어간 자동 판정은 단계 이력에 들지 않는다", () => {
    expect(
      levelHistoryOf([event("reading", 3, 3, 0, null, "auto_judgement")]),
    ).toEqual([]);
  });

  it("자리가 없는 사건 행은 읽지 않고, 배치 전의 빈 값은 앞 단계 없음으로 읽는다", () => {
    const row = {
      id: "r",
      kind: "parent_adjustment",
      target: { area: "talk", source: LEVEL_CHANGE_SOURCE },
      oldValue: { level: null, unit: null },
      newValue: { level: 2, unit: 1 },
      occurredAt: at(0),
    };
    expect(levelEventOf(row)).toMatchObject({
      area: "talk",
      from: null,
      to: { level: 2, unit: 1 },
    });
    expect(levelEventOf({ ...row, newValue: null })).toBeUndefined();
    expect(levelEventOf({ ...row, target: { lesson: 1 } })).toBeUndefined();
  });
});

describe("아이 홈 안내", () => {
  it("AC-12b 올리면 올려 준 단계, 내리면 조금 더 연습할 단계를 영역 이름과 함께 적고, 네 영역 모두 조사가 맞는다", () => {
    const texts = AREAS.map((area) => {
      const up = levelNoticeOf([event(area, 3, 4, 1)], {});
      const down = levelNoticeOf([event(area, 5, 3, 1)], {});
      return [up && homeNoticeText(up), down && homeNoticeText(down)];
    });
    expect(texts).toEqual([
      [
        "부모님이 읽기를 4단계로 올려 줬어요",
        "읽기는 3단계를 조금 더 연습해요",
      ],
      [
        "부모님이 쓰기를 4단계로 올려 줬어요",
        "쓰기는 3단계를 조금 더 연습해요",
      ],
      [
        "부모님이 말하기를 4단계로 올려 줬어요",
        "말하기는 3단계를 조금 더 연습해요",
      ],
      [
        "부모님이 회화를 4단계로 올려 줬어요",
        "회화는 3단계를 조금 더 연습해요",
      ],
    ]);
  });

  it("AC-12b 본 뒤에는 없고, 그 뒤에 또 바뀌면 다시 있다", () => {
    const first = event("reading", 3, 4, 1);
    expect(levelNoticeOf([first], { reading: at(2) })).toBeNull();
    expect(
      levelNoticeOf([first, event("reading", 4, 5, 3)], { reading: at(2) }),
    ).toEqual({ area: "reading", to: "up", level: 5 });
  });

  it("AC-12b 보기 전에 여러 번 바뀌었으면 처음과 지금을 견주고, 단계가 그대로면 안내하지 않는다", () => {
    expect(
      levelNoticeOf([event("reading", 5, 4, 2), event("reading", 3, 5, 1)], {}),
    ).toEqual({ area: "reading", to: "up", level: 4 });
    expect(
      levelNoticeOf([event("reading", 3, 5, 1), event("reading", 5, 3, 2)], {}),
    ).toBeNull();
    expect(levelNoticeOf([event("reading", 3, 3, 1)], {})).toBeNull();
  });

  it("AC-12b 두 영역이 바뀌었으면 먼저 바뀐 것부터 하나씩이고, 부모 화면에서 바꾼 것만 안내한다", () => {
    const events = [
      event("talk", 3, 2, 2),
      event("reading", 3, 4, 1),
      event("writing", null, 2, 0, "first_run"),
      event("speaking", 1, 2, 0, "preview_jump"),
    ];
    expect(levelNoticeOf(events, {})?.area).toBe("reading");
    expect(levelNoticeOf(events, { reading: at(3) })?.area).toBe("talk");
    expect(levelNoticeOf(events, { reading: at(3), talk: at(3) })).toBeNull();
  });
});

describe("시작하는 단원", () => {
  it("단원 1이고, 알파벳 · 소리 단원을 마치지 않은 아이의 읽기 · 쓰기 1단계만 그 단원이다", () => {
    for (const area of AREAS)
      for (const level of [1, 2]) {
        const early = level === 1 && (area === "reading" || area === "writing");
        expect(changeUnitOf(area, level, true)).toBe(early ? 0 : 1);
        expect(changeUnitOf(area, level, false)).toBe(1);
      }
  });

  it("그 단원은 '단원 0'이 아니라 '알파벳 · 소리 단원'으로 적고 조사도 맞는다", () => {
    expect(changedText("reading", { level: 1, unit: 0 })).toBe(
      "읽기 1단계 알파벳 · 소리 단원으로 바뀜",
    );
    expect(changedText("reading", { level: 1, unit: 1 })).toBe(
      "읽기 1단계 단원 1로 바뀜",
    );
    const areas = [placed("reading", { level: 1, unit: 0 })];
    const html = position(areas) + change(areas);
    expect(html).toContain("1단계(앱 자체 단계) · 알파벳 · 소리 단원");
    expect(html).toContain("지금 1단계 알파벳 · 소리 단원");
    expect(html).not.toContain("단원 0");
  });
});

describe("단원 통과 조건", () => {
  const START = at(10);
  const session = (
    kind: SessionKind,
    learningDay: string,
    completedAt: Date | null = at(20),
  ) => ({ kind, learningDay, completedAt });

  it("학습일은 이 회차에서 정규 · 보강 · 연습 · 다시 하기를 끝낸 서로 다른 날이다", () => {
    expect(
      unitDaysOf(
        [
          session("regular", "2026-12-01"),
          session("retry", "2026-12-01"),
          session("practice", "2026-12-02"),
          session("remedial", "2026-12-03"),
          session("untried", "2026-12-04"),
          session("review", "2026-12-05"),
          session("regular", "2026-11-30", at(5)),
        ],
        START,
      ),
    ).toBe(3);
  });

  it("학습일로 세는 수업 종류가 수업 목록의 잠긴 단원 셈과 같다", () => {
    const kinds: Record<SessionKind, true> = {
      regular: true,
      remedial: true,
      practice: true,
      untried: true,
      retry: true,
      review: true,
      level_test: true,
      placement: true,
      tutor: true,
    };
    for (const kind of Object.keys(kinds) as SessionKind[]) {
      const one = session(kind, "2026-12-01");
      const gate = unitGateOf({
        unit: 1,
        roundStartedAt: START,
        minLessons: 1,
        minDays: 1,
        sessions: [
          { ...one, id: "s", status: "completed", unit: 1, startedAt: START },
        ],
      });
      expect(unitDaysOf([one], START), kind).toBe(1 - gate.remainingDays);
    }
  });

  it("줄은 둘뿐이고, 회화는 완료한 대화로 부르며, 채운 줄에만 충족이 붙는다", () => {
    const input = {
      lessons: { done: 9, min: 6, available: 10 },
      days: { done: 3, min: 4 },
    };
    const writing = conditionsOf({ area: "writing", ...input });
    expect(writing.map((c) => [c.id, conditionText(c)])).toEqual([
      ["lessons", "9 / 6회 · 충족"],
      ["days", "3 / 4일"],
    ]);
    expect(conditionsOf({ area: "talk", ...input }).map((c) => c.id)).toEqual([
      "talks",
      "days",
    ]);
  });
});

const placed = (area: Area, over: object = {}): AreaLevel => ({
  area,
  at: {
    level: 4,
    unit: 1,
    since: { day: "2026-12-12", reason: "placement" },
    conditions: conditionsOf({
      area,
      lessons: { done: 0, min: 8, available: 10 },
      days: { done: 0, min: 5 },
    }),
    alphabetOpen: false,
    inProgress: false,
    unseenFeedback: false,
    ...over,
  },
});
const waiting = (area: Area): AreaLevel => ({ area, at: null });
const MIXED = [
  placed("reading"),
  waiting("writing"),
  placed("speaking", { since: null }),
  waiting("talk"),
];
const NONE = (["reading", "writing", "speaking", "talk"] as const).map(waiting);
const SIX = [1, 2, 3, 4, 5, 6].map((level) => ({ level, open: true }));
const LEVELS = { reading: SIX, writing: SIX, speaking: SIX, talk: SIX };
const position = (areas: AreaLevel[]) =>
  renderToStaticMarkup(createElement(PositionView, { areas, today: TODAY }));
const change = (areas: AreaLevel[]) =>
  renderToStaticMarkup(
    createElement(LevelChangeView, { levels: LEVELS, areas }),
  );
const note = (areas: AreaLevel[]) =>
  renderToStaticMarkup(createElement(GateNote, { areas }));

describe("진도 · 조건 칸", () => {
  it("AC-21a · AC-12f 단계는 'n단계(앱 자체 단계)'로 적고 그 단계가 된 날과 까닭을 함께 보인다", () => {
    const html = position(MIXED);
    expect(html).toContain("4단계(앱 자체 단계) · 단원 1");
    expect(html).toContain("12월 12일 4단계 시작 · 배치 평가로 정함");
    expect(html.match(/4단계 시작/g)).toHaveLength(1);
  });

  it("조건은 같은 칸 안에 두 줄이고, 배치 평가 전 영역에는 조건도 단추도 없다", () => {
    const html = position(MIXED);
    expect(html.match(/data-condition="/g)).toHaveLength(4);
    expect(html.match(/<button/g)).toHaveLength(2);
    const writing = html.match(/data-position-area="writing".*?<\/li>/)?.[0];
    expect(writing).toContain(PROGRESS_TEXT.notPlaced);
    expect(writing).not.toContain("<button");
    expect(writing).not.toContain("0 /");
  });

  it("셀 수 없는 조건은 줄이 없고 판정이 꺼져 있다는 안내는 한 번이며, 보일 조건이 없으면 안내도 없다", () => {
    expect(position(MIXED)).not.toMatch(/단어 숙달|최근 5회/);
    expect(note(MIXED).split(PROGRESS_TEXT.gateOff)).toHaveLength(2);
    expect(note(NONE)).toBe("");
  });

  it("AC-21b · AC-21c 참고 범위 · 학년 · 추천 · 관리용 기준이 어느 칸에도 없다", () => {
    const html = [
      position(MIXED),
      change(MIXED),
      note(MIXED),
      ...Object.values(PROGRESS_TEXT),
    ].join("\n");
    expect(html).not.toMatch(/CEFR|참고|공식|학년|초등|초4|초5|추천|교과서/);
  });
});

describe("단계 변경 칸", () => {
  const confirm = (over: Partial<Parameters<typeof LevelConfirm>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(LevelConfirm, {
        area: "reading",
        to: { level: 5, unit: 1 },
        inProgress: false,
        unseenFeedback: false,
        pending: false,
        onSubmit: () => {},
        onCancel: () => {},
        ...over,
      }),
    );

  it("AC-12f 단계를 고르기 전에는 '변경' 단추가 없고, 고를 수 있는 단계만 있다", () => {
    const html = change(MIXED);
    for (const n of [1, 6]) expect(html).toContain(`aria-label="${n}단계"`);
    expect(html).not.toContain('aria-label="7단계"');
    expect(html).not.toContain(`>${PROGRESS_TEXT.submit}<`);
    expect(html).toContain("지금 4단계 단원 1");
  });

  it("AC-12f 바뀌는 것을 읽는 글과 '변경' · '취소'가 함께 있고, 하던 수업과 보지 않은 첨삭은 있을 때만 그 줄이 붙는다", () => {
    const html = confirm();
    expect(html).toContain(
      "읽기 5단계 단원 1부터 시작합니다. 수업 수와 학습한 날은 처음부터 다시 셉니다. 이전 학습 기록은 그대로 남습니다.",
    );
    expect(html).toContain(`>${PROGRESS_TEXT.submit}<`);
    expect(html).toContain(`>${PROGRESS_TEXT.cancel}<`);
    expect(html).not.toContain(PROGRESS_TEXT.inProgress);
    expect(html).not.toContain(PROGRESS_TEXT.unseenFeedback);
    expect(confirm({ inProgress: true })).toContain(PROGRESS_TEXT.inProgress);
    expect(confirm({ unseenFeedback: true })).toContain(
      "아직 보지 않은 첨삭이 있습니다. 바꾼 뒤에는 기록 탭의 그 글에서 볼 수 있습니다.",
    );
    expect(confirm({ to: { level: 1, unit: 0 } })).toContain(
      "읽기 1단계 알파벳 · 소리 단원부터 시작합니다.",
    );
  });

  it("배치 평가 전 영역은 단추 없이 배치 평가를 먼저 하라는 줄에만 있고, 회화는 말하기의 배치 평가를 가리킨다", () => {
    const html = change(MIXED);
    expect(html).not.toContain('id="level-change-writing"');
    expect(html.match(/data-placement-first=""[^>]*>[^<]*/g)).toHaveLength(2);
    for (const line of placementFirstLines(["writing", "talk"]))
      expect(html).toContain(line);
    expect(placementFirstLines(["reading", "writing", "talk"])).toEqual([
      "읽기 · 쓰기는 배치 평가를 마친 뒤에 바꿀 수 있습니다.",
      "회화는 말하기 배치 평가를 마친 뒤에 바꿀 수 있습니다.",
    ]);
    expect(change(NONE)).not.toContain("<button");
  });
});

describe("단계 이력 칸", () => {
  const history = (rows: Parameters<typeof LevelHistoryView>[0]["rows"]) =>
    renderToStaticMarkup(
      createElement(LevelHistoryView, { rows, today: TODAY }),
    );

  it("날짜 · 영역 · 앞 단계와 새 단계 · 까닭이 한 줄이고, 처음 정해진 단계의 앞은 시작 전이다", () => {
    const html = history([
      {
        id: "1",
        day: "2026-12-12",
        area: "reading",
        from: null,
        to: { level: 4, unit: 1 },
        reason: "placement",
      },
    ]);
    for (const text of [
      "12월 12일",
      "읽기",
      PROGRESS_TEXT.notStarted,
      "4단계 단원 1",
      reasonName("placement"),
    ])
      expect(html).toContain(text);
  });

  it("AC-P4 이력이 없으면 표 없이 '이력 없음'만 보인다", () => {
    const html = history([]);
    expect(html).toContain(PROGRESS_TEXT.noHistory);
    expect(html).not.toContain("<table");
  });

  it("올해가 아닌 날에는 해가 붙고, 까닭을 모르면 날만 적는다", () => {
    expect(dayText("2025-12-31", TODAY)).toBe("2025년 12월 31일");
    expect(sinceText({ day: "2026-01-02", reason: null }, 3, TODAY)).toBe(
      "1월 2일 3단계 시작",
    );
  });
});
