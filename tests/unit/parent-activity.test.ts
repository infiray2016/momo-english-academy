// 학습 기록의 날 · 학습 시간 · 말한 문장 · 결과 규칙(부모 화면 1차 묶음 나 — 정본 4절 부모 화면 · C12 · C41, AC-12h · AC-P2 · AC-P3).
import { describe, expect, it } from "vitest";
import { learningDayOf } from "@/core/learning-day";
import {
  type ActivityResult,
  type AttemptRecord,
  activityOf,
  byArea,
  exchangesOf,
  type SessionRecord,
  spentOf,
  type TurnRecord,
  totalsOf,
} from "@/core/parent/activity";
import { TEST_SETTINGS } from "../fixtures/settings";

const TZ = TEST_SETTINGS["app.timezone"].value;
const DAY_START = TEST_SETTINGS["app.day_start_hour"].value;
const CAP = TEST_SETTINGS["parent.activity_gap_cap_minutes"].value;
const RULES = {
  dayOf: (at: Date) => learningDayOf(at, TZ, DAY_START),
  capMinutes: CAP,
  timeZone: TZ,
};
const at = (time: string, day = "2026-12-23") =>
  new Date(`${day}T${time}:00+09:00`);

const attempt = (
  activityNo: number,
  input: object,
  over: Partial<AttemptRecord> = {},
): AttemptRecord => ({
  activityNo,
  input: { v: 2, step: "final", ...input },
  aiFeedback: null,
  score: null,
  at: at("18:01"),
  ...over,
});
const turn = (over: Partial<TurnRecord> = {}): TurnRecord => ({
  speaker: "child",
  segment: "talk",
  inputMode: "speech",
  stuckPhrase: null,
  askAgain: null,
  at: at("18:01"),
  ...over,
});
const record = (over: Partial<SessionRecord> = {}): SessionRecord => ({
  sessionId: "s1",
  area: "reading",
  kind: "regular",
  status: "completed",
  score: null,
  englishSentences: 0,
  startedAt: at("18:00"),
  completedAt: at("18:04"),
  learningDay: "2026-12-23",
  title: "형의 아침",
  attempts: [],
  turns: [],
  ...over,
});
const of = (over: Partial<SessionRecord> = {}) =>
  activityOf(record(over), RULES);
const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0);
/** 인식 글이 있는 말 하나씩. */
const said = (kind: string, count: number, from = 1) =>
  Array.from({ length: count }, (_, i) =>
    attempt(from + i, { kind, heard: ["I like milk."], failures: 0 }),
  );

describe("학습 시간", () => {
  it("학습 시간(AC-P3): 이웃한 기록의 간격을 더하고, 긴 쉼은 상한만큼만 든다", () => {
    const a = of({
      attempts: [
        attempt(1, { kind: "today" }, { at: at("18:03") }),
        attempt(2, { kind: "today" }, { at: at("19:00") }),
      ],
      completedAt: at("19:02"),
    });
    expect(a.minutes).toBe(3 + CAP + 2);
  });

  it("학습 시간(AC-P3): 중단한 세션도 완료 시각 없이 시간이 나온다", () => {
    const a = of({
      area: "talk",
      status: "aborted",
      completedAt: null,
      turns: [turn({ at: at("18:02") }), turn({ at: at("18:06") })],
    });
    expect(a.minutes).toBe(6);
  });

  it("시도와 회화 차례가 섞이거나 차례가 뒤바뀌어 와도 시각 순서로 센다", () => {
    const a = of({
      attempts: [attempt(1, { kind: "today" }, { at: at("18:04") })],
      turns: [turn({ at: at("18:02") })],
      completedAt: at("18:05"),
    });
    expect(a.minutes).toBe(5);
  });

  it("시간대마다의 분은 시가 바뀌는 곳에서 나뉘고 합이 학습 시간과 같다", () => {
    const spent = spentOf([at("18:58"), at("19:01"), at("21:30")], RULES);
    expect(spent.minutesByHour).toHaveLength(24);
    expect(spent.minutesByHour[18]).toBe(2);
    expect(spent.minutesByHour[19]).toBe(1 + CAP);
    expect(spent.minutesByHour[21]).toBe(0);
    expect(sum(spent.minutesByHour)).toBe(spent.minutes);
  });

  it("기록이 시작 하나뿐이면 0분이다", () => {
    expect(spentOf([at("18:00")], RULES).minutes).toBe(0);
  });
});

describe("세션의 날", () => {
  it("두고 간 세션(AC-P2): 며칠 뒤 닫힌 세션의 날은 닫힌 날이 아니라 마지막 기록의 날이다", () => {
    const a = of({
      status: "aborted",
      completedAt: null,
      learningDay: "2026-12-26",
      attempts: [attempt(1, { kind: "today" }, { at: at("18:03") })],
    });
    expect(a.day).toBe("2026-12-23");
  });

  it("기록이 없으면 시작한 날이고, 하루 시작 시각 전의 기록은 앞 학습일이다", () => {
    const left = { status: "in_progress", completedAt: null } as const;
    expect(of({ ...left, learningDay: null }).day).toBe("2026-12-23");
    const beforeStart = `0${DAY_START - 1}:30`;
    expect(
      of({ ...left, learningDay: null, startedAt: at(beforeStart) }).day,
    ).toBe("2026-12-22");
  });

  it("끝낸 세션의 날은 learning_day 다", () => {
    expect(of({ learningDay: "2026-12-22" }).day).toBe("2026-12-22");
  });
});

describe("영어로 말한 문장", () => {
  it("AC-12h 말하기 1단계(따라 말하기 10 · 질문 답 4)와 회화(짧은 준비 3 · 말 15 · 모름 2 · 정리 1)를 한 날은 33문장이다", () => {
    const speaking = of({
      area: "speaking",
      englishSentences: 14,
      attempts: [...said("repeat-sentence", 10), ...said("question", 4, 11)],
    });
    // 회화는 차례마다 세어 세션에 적은 값(3 + 15 + 1)이고 '모름'은 들지 않는다
    const talk = of({ area: "talk", englishSentences: 3 + 15 + 1 });
    expect(totalsOf([speaking, talk]).spoken).toBe(33);
  });

  it("AC-12h 끝내지 않은 말하기도 같은 함수로 시도에서 세고, 인식 글이 없는 시도는 세지 않는다", () => {
    const a = of({
      area: "speaking",
      status: "aborted",
      completedAt: null,
      englishSentences: 0,
      attempts: [
        ...said("repeat-sentence", 10),
        ...said("question", 4, 11),
        attempt(15, { kind: "question", heard: [""], failures: 1 }),
        attempt(16, { kind: "repeat-sentence", heard: [], failures: 2 }),
      ],
    });
    expect(a.spoken).toBe(14);
  });
});

describe("결과", () => {
  const question = (no: number, score: number | null, extra = {}) =>
    attempt(no, { kind: "reading-question", tries: [1], ...extra }, { score });

  it("읽기는 첫 시도에 맞힌 문항이고 짝 문항은 세지 않는다", () => {
    const a = of({
      attempts: [
        question(1, 1),
        question(2, 0),
        question(3, 1),
        question(4, 1, { slot: "spare" }),
      ],
    });
    expect(a.result).toEqual({ type: "correct", right: 2, total: 3 });
  });

  it("한 활동에 끝 시도가 둘이면 먼저 저장된 것만 센다", () => {
    const a = of({
      attempts: [
        { ...question(1, 1), at: at("18:03") },
        { ...question(1, 0), at: at("18:02") },
      ],
    });
    expect(a.result).toEqual({ type: "correct", right: 0, total: 1 });
  });

  it("쓰기 1 ~ 3단계는 맞힌 수, 4단계부터는 고칠 곳, 6단계부터는 교정 수와 첨삭 상태다", () => {
    const writing = (attempts: AttemptRecord[]) =>
      of({ area: "writing", attempts }).result;
    const guided = (aiFeedback: unknown) =>
      writing([
        attempt(
          1,
          { kind: "writing-guided", sentences: ["I am ten."] },
          { aiFeedback },
        ),
      ]);
    const draft = (aiFeedback: unknown) =>
      writing([
        attempt(1, { kind: "draft", text: "I am ten." }, { aiFeedback }),
      ]);
    expect(
      writing([
        attempt(
          1,
          { kind: "writing-item", tries: [{ kind: "choice", no: 1 }] },
          { score: 1 },
        ),
      ]),
    ).toEqual({ type: "correct", right: 1, total: 1 });
    expect(guided({ state: "ok", value: { fixes: [{}] } })).toEqual({
      type: "fixes",
      count: 1,
    });
    expect(guided({ state: "failed" })).toBeNull();
    expect(draft({ state: "pending", failures: 0, refusals: 0 })).toEqual({
      type: "feedback",
      state: "pending",
    });
    expect(
      draft({ state: "failed", reason: "failures", failures: 3, refusals: 0 }),
    ).toEqual({ type: "feedback", state: "failed" });
    expect(
      writing([
        attempt(1, { kind: "feedback-correction" }),
        attempt(2, { kind: "feedback-correction" }),
      ]),
    ).toEqual({ type: "corrections", count: 2 });
  });

  it("말하기는 세션 점수와 듣기 문항이고, 둘 다 없으면 비운다", () => {
    const heard = attempt(1, { kind: "listening", tries: [2] }, { score: 0 });
    expect(
      of({ area: "speaking", score: 0.8, attempts: [heard] }).result,
    ).toEqual({
      type: "speaking",
      score: 0.8,
      listening: { right: 0, total: 1 },
    });
    expect(of({ area: "speaking" }).result).toBeNull();
  });

  it("셀 문항이 없으면 0 이 아니라 비운다", () => {
    expect(of().result).toBeNull();
  });

  it("회화의 말 주고받기는 인사와 대화 토막에서 말로 답한 차례만 센다", () => {
    const counted = [
      turn(),
      turn({ segment: "greeting" }),
      turn({ inputMode: null }),
    ];
    const skipped = [
      turn({ speaker: "tori" }),
      turn({ segment: "prep" }),
      turn({ segment: "wrap_up" }),
      turn({ segment: "more_talk" }),
      turn({ inputMode: "dont_know" }),
      turn({ inputMode: "quiet" }),
      turn({ stuckPhrase: "Tell me more." }),
      turn({ askAgain: true }),
    ];
    expect(exchangesOf([...counted, ...skipped])).toBe(counted.length);
    const result: ActivityResult | null = of({
      area: "talk",
      turns: [...counted, ...skipped],
    }).result;
    expect(result).toEqual({ type: "talk", exchanges: counted.length });
  });
});

describe("합과 영역 줄", () => {
  it("끝낸 수업에는 중단 · 진행 중 · 배치 평가가 들지 않고, 학습 시간에는 든다", () => {
    const all = [
      of(),
      of({ kind: "review" }),
      of({ kind: "placement" }),
      of({ status: "aborted" }),
      of({ status: "in_progress" }),
    ];
    expect(totalsOf(all)).toEqual({ minutes: 4 * 5, finished: 2, spoken: 0 });
  });

  it("영역 넷이 차례로 나오고 하지 않은 영역은 빈 줄이다", () => {
    const rows = byArea([of({ area: "talk" }), of()]);
    expect(rows.map((r) => [r.area, r.activities.length])).toEqual([
      ["reading", 1],
      ["writing", 0],
      ["speaking", 0],
      ["talk", 1],
    ]);
  });
});

describe("AI 읽기 수업의 학습 시간", () => {
  const tutor = (over: Partial<SessionRecord> = {}) =>
    of({
      kind: "tutor",
      tutorTurns: [{ at: at("18:02") }, { at: at("18:05") }],
      completedAt: at("18:06"),
      ...over,
    });

  it("AC-R13 차례의 시각을 회화처럼 더하고, 맺은 뒤의 추가 연습도 든다", () => {
    expect(tutor().minutes).toBe(6);
    expect(tutor({ completedAt: at("18:03") }).minutes).toBe(5);
    expect(tutor()).toMatchObject({ spoken: 0, result: null });
  });

  it("AC-R13 끝내지 않은 수업의 날은 마지막 차례의 날이다", () => {
    const left = tutor({
      status: "aborted",
      completedAt: null,
      learningDay: "2026-12-25",
      startedAt: at("23:50", "2026-12-22"),
    });
    expect(left.day).toBe("2026-12-23");
  });
});
