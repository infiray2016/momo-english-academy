// 학습 기록을 날 · 시간 · 말한 문장 · 결과로 바꾸는 규칙(부모 화면 1차 spec 설계 2 '공통 규칙', 정본 4절 부모 화면 · C12 · C41).
// DB · 시계를 가져오지 않는다. 기록을 읽는 곳은 server/parent/activity 하나이고, 저장 꼴이 바뀌면 그 파일과 이 파일의 '기록 꼴'만 고친다.
import type { SessionKind, SessionLite } from "@/core/lesson-list/state";
import { AREAS, type Area } from "@/core/seed/structure";
import {
  type AttemptInput,
  isSpareInput,
  parseAttemptInput,
} from "@/core/session/attempt";
import { englishSentencesOf } from "@/core/speaking/judge";
import { feedbackStateOf } from "@/core/writing/feedback";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

export type ActivityStatus = SessionLite["status"];
export type RightOf = { right: number; total: number };
/** 영역마다 더해 보이는 결과(정본 4절 '영역별 오늘 한 수업'). 기록이 없어 셀 수 없으면 null 이다. */
export type ActivityResult =
  /** 읽기 · 쓰기 1~3단계: 첫 시도에 맞힌 문항. */
  | ({ type: "correct" } & RightOf)
  /** 쓰기 4 · 5단계: 확인이 찾은 고칠 곳. */
  | { type: "fixes"; count: number }
  /** 쓰기 6단계부터: 첨삭의 교정 수. */
  | { type: "corrections"; count: number }
  | { type: "feedback"; state: "pending" | "failed" }
  /** 말하기: 세션 점수(0~1)와 듣기 문항. */
  | { type: "speaking"; score: number | null; listening: RightOf | null }
  /** 회화: 말 주고받기 수(3.3). */
  | { type: "talk"; exchanges: number };

/** 세션 하나(plan '접점' readActivity 의 꼴). */
export type Activity = {
  sessionId: string;
  area: Area;
  kind: SessionKind;
  status: ActivityStatus;
  /** 학습일('YYYY-MM-DD'). */
  day: string;
  /** 학습 시간(분, 반올림하지 않음). */
  minutes: number;
  /** 0시부터 23시까지 시간대마다의 분. 합은 minutes 다. */
  minutesByHour: readonly number[];
  /** 영어로 말한 문장 수. */
  spoken: number;
  result: ActivityResult | null;
  /** 수업 제목. 평가처럼 수업이 없는 세션은 null. */
  title: string | null;
};

// ── 기록 꼴(server/parent/activity 가 채운다) ──

export type AttemptRecord = {
  activityNo: number;
  input: unknown;
  aiFeedback: unknown;
  score: number | null;
  at: Date;
};
export type TurnRecord = {
  speaker: "tori" | "child";
  segment: string;
  inputMode: string | null;
  stuckPhrase: string | null;
  askAgain: boolean | null;
  at: Date;
};
export type SessionRecord = {
  sessionId: string;
  area: Area;
  kind: SessionKind;
  status: ActivityStatus;
  score: number | null;
  englishSentences: number;
  startedAt: Date;
  completedAt: Date | null;
  learningDay: string | null;
  title: string | null;
  attempts: readonly AttemptRecord[];
  turns: readonly TurnRecord[];
  /** AI 읽기 수업의 차례. 이 수업에는 시도(attempts)가 없다. */
  tutorTurns?: readonly { at: Date }[];
};

// ── 날 ──

type RecordTimes = Pick<
  SessionRecord,
  "startedAt" | "attempts" | "turns" | "tutorTurns"
>;
const recordsOf = ({ attempts, turns, tutorTurns = [] }: RecordTimes) => [
  ...attempts,
  ...turns,
  ...tutorTurns,
];

/** 마지막 기록의 시각(시도 · 회화와 AI 읽기 수업의 차례, 없으면 시작). */
export function lastRecordAt(record: RecordTimes): Date {
  return recordsOf(record).reduce(
    (last, { at }) => (at > last ? at : last),
    record.startedAt,
  );
}

/**
 * 세션의 날. 끝낸 세션은 learning_day, 그 밖은 마지막 기록의 학습일이다. 두고 간 세션은 나중에 들어올 때 닫히며 그날의 learning_day 를 받으므로
 * 그 값을 쓰면 하지 않은 날에 '중단'이 뜬다.
 */
export function activityDayOf(
  record: RecordTimes & Pick<SessionRecord, "status" | "learningDay">,
  dayOf: (at: Date) => string,
): string {
  return record.status === "completed" && record.learningDay !== null
    ? record.learningDay
    : dayOf(lastRecordAt(record));
}

// ── 시간 ──

const clocks = new Map<string, Intl.DateTimeFormat>();

/** 그 시간대 벽시계의 시와, 그 시가 끝날 때까지 남은 ms. */
function hourAt(ms: number, timeZone: string): { hour: number; left: number } {
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    clocks.set(timeZone, clock);
  }
  const parts = clock.formatToParts(ms);
  const of = (type: "hour" | "minute") =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    hour: of("hour"),
    left:
      (MINUTES_PER_HOUR - of("minute")) * MS_PER_MINUTE - (ms % MS_PER_MINUTE),
  };
}

/**
 * 학습 시간: 시각을 차례로 놓고 이웃한 간격을 더한다. 간격 하나는 capMinutes(parent.activity_gap_cap_minutes)까지만 센다. 센 몫은 간격의
 * 앞에서부터 놓고 시가 바뀌는 곳에서 나눠 담는다.
 */
export function spentOf(
  times: readonly Date[],
  { capMinutes, timeZone }: { capMinutes: number; timeZone: string },
): { minutes: number; minutesByHour: number[] } {
  const cap = capMinutes * MS_PER_MINUTE;
  const byHour = Array.from({ length: HOURS_PER_DAY }, () => 0);
  const sorted = times.map((t) => t.getTime()).sort((a, b) => a - b);
  let total = 0;
  for (const [i, end] of sorted.entries()) {
    const start = sorted[i - 1] ?? end;
    let left = Math.min(end - start, cap);
    total += left;
    for (let at = start; left > 0; ) {
      const slot = hourAt(at, timeZone);
      const part = Math.min(left, slot.left);
      byHour[slot.hour] = (byHour[slot.hour] ?? 0) + part;
      at += part;
      left -= part;
    }
  }
  return {
    minutes: total / MS_PER_MINUTE,
    minutesByHour: byHour.map((ms) => ms / MS_PER_MINUTE),
  };
}

// ── 말한 문장 · 결과 ──

type Final = { row: AttemptRecord; input: AttemptInput };

/** 활동마다 가장 먼저 저장된 끝 시도(세션을 끝낼 때와 같은 고르기 — server/session finalRowsOf). */
function finalsOf(rows: readonly AttemptRecord[]): Final[] {
  const out = new Map<number, Final>();
  for (const row of [...rows].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (out.has(row.activityNo)) continue;
    const input = parseAttemptInput(row.input);
    if (input?.step === "final") out.set(row.activityNo, { row, input });
  }
  return [...out.values()];
}

/**
 * 말한 문장: sessions.english_sentences. 말하기 세션은 끝낼 때만 그 값이 차므로 끝나지 않은 말하기는 끝낼 때와 같은 함수로 시도에서 센다.
 */
function spokenOf(record: SessionRecord, finals: readonly Final[]): number {
  return record.area === "speaking" && record.status !== "completed"
    ? englishSentencesOf(finals.map((f) => f.input))
    : record.englishSentences;
}

/** 첫 시도에 맞힌 문항 수. 짝과 점수 없는 시도(기술 오류 · 건너뜀)는 세지 않는다. 센 문항이 없으면 null. */
function rightOf(
  finals: readonly Final[],
  kinds: readonly AttemptInput["kind"][],
): RightOf | null {
  const scores = finals.flatMap(({ row, input }) =>
    kinds.includes(input.kind) && !isSpareInput(input) && row.score !== null
      ? [row.score]
      : [],
  );
  return scores.length === 0
    ? null
    : { right: scores.filter((s) => s >= 1).length, total: scores.length };
}

/** 쓰기 확인(4 · 5단계)의 고칠 곳 수. 확인을 못 했으면 undefined. */
function fixCountOf(aiFeedback: unknown): number | undefined {
  const { state, value } = (aiFeedback ?? {}) as {
    state?: unknown;
    value?: { fixes?: unknown };
  };
  return state === "ok" && Array.isArray(value?.fixes)
    ? value.fixes.length
    : undefined;
}

function writingResultOf(finals: readonly Final[]): ActivityResult | null {
  const items = rightOf(finals, ["writing-item"]);
  if (items) return { type: "correct", ...items };
  const draft = finals.find(({ input }) => input.kind === "draft");
  if (draft) {
    const feedback = feedbackStateOf(draft.row.aiFeedback);
    if (feedback?.state === "ready")
      return { type: "corrections", count: feedback.value.corrections.length };
    return {
      type: "feedback",
      state: feedback?.state === "failed" ? "failed" : "pending",
    };
  }
  // 둘째 세션(고쳐 쓰기)은 교정 하나가 활동 하나다
  const corrections = finals.filter(
    ({ input }) => input.kind === "feedback-correction",
  ).length;
  if (corrections > 0) return { type: "corrections", count: corrections };
  const guided = finals.find(
    ({ input }) => input.kind === "writing-guided" && !isSpareInput(input),
  );
  const fixes = guided && fixCountOf(guided.row.aiFeedback);
  return fixes === undefined ? null : { type: "fixes", count: fixes };
}

/** 말 주고받기 수를 세는 토막(3.3 — 인사 · 대화). */
const EXCHANGE_SEGMENTS: ReadonlySet<string> = new Set(["greeting", "talk"]);

/** 말 주고받기 수(3.3): 인사 · 대화 토막에서 말로 답한 아이 차례. 막힌 차례 · 들리지 않음 · 되물은 차례는 세지 않는다. */
export function exchangesOf(turns: readonly TurnRecord[]): number {
  return turns.filter(
    (t) =>
      t.speaker === "child" &&
      EXCHANGE_SEGMENTS.has(t.segment) &&
      // 입력 방식이 빈 옛 행은 말이다(server/conversation childInputModeOf 와 같음)
      (t.inputMode === "speech" || t.inputMode === null) &&
      t.stuckPhrase === null &&
      t.askAgain !== true,
  ).length;
}

function resultOf(
  record: SessionRecord,
  finals: readonly Final[],
): ActivityResult | null {
  if (record.kind === "placement") return null;
  switch (record.area) {
    case "reading": {
      const right = rightOf(finals, ["reading-question"]);
      return right && { type: "correct", ...right };
    }
    case "writing":
      return writingResultOf(finals);
    case "speaking": {
      const listening = rightOf(finals, ["listening"]);
      return record.score === null && listening === null
        ? null
        : { type: "speaking", score: record.score, listening };
    }
    case "talk":
      return { type: "talk", exchanges: exchangesOf(record.turns) };
  }
}

/** 기록 하나 → 세션 하나. */
export function activityOf(
  record: SessionRecord,
  rules: {
    dayOf: (at: Date) => string;
    capMinutes: number;
    timeZone: string;
  },
): Activity {
  const finals = finalsOf(record.attempts);
  return {
    sessionId: record.sessionId,
    area: record.area,
    kind: record.kind,
    status: record.status,
    day: activityDayOf(record, rules.dayOf),
    ...spentOf(
      [
        record.startedAt,
        ...recordsOf(record).map((r) => r.at),
        ...(record.completedAt ? [record.completedAt] : []),
      ],
      rules,
    ),
    spoken: spokenOf(record, finals),
    result: resultOf(record, finals),
    title: record.title,
  };
}

// ── 합 ──

/** 하나 끝낸 것으로 세는 세션(3.5 — 회화는 참여 완료만 completed 가 된다). 배치 평가도 그날 공부한 것으로는 센다(홈 '이번 주 n일'과 같음). */
export const isFinished = (a: Pick<Activity, "status">): boolean =>
  a.status === "completed";

export type ActivityTotals = {
  minutes: number;
  /** 끝낸 수업(배치 평가를 뺌). */
  finished: number;
  spoken: number;
};

/** 학습 시간 · 끝낸 수업 · 말한 문장의 합. 오늘과 이번 주가 같은 함수를 쓴다. */
export function totalsOf(activities: readonly Activity[]): ActivityTotals {
  return {
    minutes: activities.reduce((n, a) => n + a.minutes, 0),
    finished: activities.filter((a) => isFinished(a) && a.kind !== "placement")
      .length,
    spoken: activities.reduce((n, a) => n + a.spoken, 0),
  };
}

export type AreaActivities = { area: Area; activities: Activity[] };

/** 영역마다 그날 한 수업(readActivity 의 차례 그대로 — 끝이 마지막에 한 수업). */
export function byArea(activities: readonly Activity[]): AreaActivities[] {
  return AREAS.map((area) => ({
    area,
    activities: activities.filter((a) => a.area === area),
  }));
}
