// 'AI 음성 쉬는 중'(spec 설계 5 · 13절 C229 (5), plan 정한 것 10). 'AI 쉬는 중'(ai_status)과 따로 둔 집 전체 상태 하나이고 tts_status
// 한 행과 같은 꼴이다. 들어감 · 실패 세기 · 풀림 · 다음 확인 시각을 정하는 순수 함수만 둔다(DB 읽기 · 쓰기 · 알림 행은 서버 몫).
// 시각은 부르는 쪽이 넘긴다.
//
// 들어가는 조건 셋: (1) 그 학습일의 합성 글자 수가 tts.safety_daily_chars 에 닿음 → 다음 학습일 시작에 시각만 보고 풂.
// (2) 연결 · 서버 오류 · 타임아웃 · 한도가 성공 없이 ai.down_after_failures 번(서로 다른 때로 셈 — 앞서 센 실패에서
//     tts.down_failure_gap_seconds 넘게 지난 실패만 새로 셈) → 확인 호출이 성공하면 풂, 간격은 ai.down_retry_minutes 차례(끝 값을 되풀이).
// (3) 계정 · 권한 오류(401 · 403) 한 번 → 확인 호출이 성공하면 풂, 간격은 ai.probe_interval_minutes.
import { learningDayOf } from "@/core/learning-day";

/** 쉬는 까닭(tts_status.reason). */
export type TtsRestReason = "safety_chars" | "outage" | "account";

/**
 * 합성 호출 하나의 결과(서버가 Google 답을 가른 것). ok 성공 · timeout 서버 상한 넘김 · error 연결 · 서버 오류(5xx) · limit 한도(429) ·
 * account 계정 · 권한(401 · 403) · rejected 그 밖의 요청 오류(400 꼴 — 장애가 아니라 셈에 넣지 않고 셈을 돌리지도 않는다).
 */
export type TtsCallResult =
  | "ok"
  | "timeout"
  | "error"
  | "limit"
  | "account"
  | "rejected";

/** tts_status 한 행(id 칸 밖). */
export type TtsStatus = Readonly<{
  resting: boolean;
  reason: TtsRestReason | null;
  startedAt: Date | null;
  /** 안전 상한일 때 풀리는 때(다음 학습일 시작). */
  resumesAt: Date | null;
  /** 장애 · 계정일 때 다음 확인 호출 시각. */
  nextCheckAt: Date | null;
  /** 실패한 확인 호출 수(장애 간격 차례의 자리). */
  checkStep: number;
  /** 마지막 성공 뒤 서로 다른 때로 센 실패 수. */
  failures: number;
  /** 마지막으로 센 실패의 시각. */
  lastFailureAt: Date | null;
}>;

/** 쉬지 않는 처음 상태. */
export const TTS_STATUS_CLEAR: TtsStatus = {
  resting: false,
  reason: null,
  startedAt: null,
  resumesAt: null,
  nextCheckAt: null,
  checkStep: 0,
  failures: 0,
  lastFailureAt: null,
};

/** 판정에 쓰는 설정값(같은 뜻의 기존 키를 쓴다, spec 설계 10). */
export type TtsDownRules = {
  /** ai.down_after_failures. */
  downAfterFailures: number;
  /** tts.down_failure_gap_seconds(ms). */
  failureGapMs: number;
  /** ai.down_retry_minutes(차례, 끝 값을 되풀이). */
  retryMinutes: readonly number[];
  /** ai.probe_interval_minutes. */
  probeIntervalMinutes: number;
  /** tts.safety_daily_chars. */
  safetyDailyChars: number;
  /** app.timezone. */
  timeZone: string;
  /** app.day_start_hour. */
  dayStartHour: number;
};

const MS_PER_MINUTE = 60_000;
/** 다음 학습일 시작을 찾는 범위(학습일 하나는 하루라 이틀 안에 반드시 바뀐다 — 일광 절약 시간 여유 포함, 기술 값). */
const SEARCH_SPAN_MS = 2 * 24 * 60 * MS_PER_MINUTE;

const addMinutes = (at: Date, minutes: number) =>
  new Date(at.getTime() + minutes * MS_PER_MINUTE);

/**
 * 그 순간 다음에 학습일이 바뀌는 첫 순간(다음 학습일의 시작). 학습일은 시각에 대해 단조로 바뀌므로 이틀 범위에서 반으로 나눠 찾는다
 * (시간대의 시차를 따로 셈하지 않는다).
 */
export function nextLearningDayStart(
  instant: Date,
  timeZone: string,
  dayStartHour: number,
): Date {
  const today = learningDayOf(instant, timeZone, dayStartHour);
  let low = instant.getTime();
  let high = low + SEARCH_SPAN_MS;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (learningDayOf(new Date(mid), timeZone, dayStartHour) === today)
      low = mid;
    else high = mid;
  }
  return new Date(high);
}

function retryMinutesAt(rules: TtsDownRules, step: number): number {
  const { retryMinutes } = rules;
  const minutes = retryMinutes[Math.min(step, retryMinutes.length - 1)];
  if (minutes === undefined)
    throw new RangeError("ai.down_retry_minutes 가 비어 있다");
  return minutes;
}

function rest(
  reason: Exclude<TtsRestReason, "safety_chars">,
  at: Date,
  rules: TtsDownRules,
  checkStep: number,
): TtsStatus {
  const minutes =
    reason === "account"
      ? rules.probeIntervalMinutes
      : retryMinutesAt(rules, checkStep);
  return {
    ...TTS_STATUS_CLEAR,
    resting: true,
    reason,
    startedAt: at,
    nextCheckAt: addMinutes(at, minutes),
    checkStep,
  };
}

/** 이 순간 쉬는 중인가. 안전 상한은 풀리는 때(다음 학습일 시작)가 지나면 행을 고치지 않아도 쉬지 않는다. */
export function ttsRestingAt(status: TtsStatus, now: Date): boolean {
  if (!status.resting) return false;
  if (status.reason === "safety_chars")
    return status.resumesAt === null || now < status.resumesAt;
  return true;
}

/** 이 순간의 상태: 안전 상한의 풀리는 때가 지났으면 처음 상태다(서버가 행을 고칠 때 쓴다). */
export function ttsStatusAt(status: TtsStatus, now: Date): TtsStatus {
  if (status.resting && !ttsRestingAt(status, now)) return TTS_STATUS_CLEAR;
  return status;
}

/** 확인 호출을 보낼 때인가(장애 · 계정으로 쉬는 중이고 다음 확인 시각이 지남). 안전 상한은 확인 호출로 풀지 않는다. */
export function ttsProbeDue(status: TtsStatus, now: Date): boolean {
  return (
    status.resting &&
    status.reason !== "safety_chars" &&
    status.nextCheckAt !== null &&
    now >= status.nextCheckAt
  );
}

/**
 * 합성 호출 하나(확인 호출 밖)가 끝난 뒤의 상태. 쉬는 중에 끝난 호출(들어가기 전에 나간 것)은 상태를 바꾸지 않는다.
 * 성공이면 실패 셈을 처음으로. 계정 · 권한 오류는 곧바로 쉰다. 오류 · 타임아웃 · 한도는 앞서 센 실패에서 간격을 넘게 지났을 때만(또는 처음
 * 실패면) 하나 세고, ai.down_after_failures 에 닿으면 쉰다. 요청 오류(rejected)는 셈에 손대지 않는다.
 */
export function ttsStatusAfterCall(
  status: TtsStatus,
  { result, at }: { result: TtsCallResult; at: Date },
  rules: TtsDownRules,
): TtsStatus {
  if (ttsRestingAt(status, at)) return status;
  const base = ttsStatusAt(status, at);
  if (result === "ok") return TTS_STATUS_CLEAR;
  if (result === "rejected") return base;
  if (result === "account") return rest("account", at, rules, 0);
  const isNew =
    base.failures === 0 ||
    base.lastFailureAt === null ||
    at.getTime() - base.lastFailureAt.getTime() > rules.failureGapMs;
  if (!isNew) return base;
  const failures = base.failures + 1;
  if (failures >= rules.downAfterFailures) return rest("outage", at, rules, 0);
  return { ...base, failures, lastFailureAt: at };
}

/**
 * 그 학습일의 합성 글자 수(확인 호출 제외)를 본 뒤의 상태: tts.safety_daily_chars 에 닿으면 다음 학습일 시작까지 쉰다(장애 · 계정으로
 * 이미 쉬는 중이면 그대로 — 확인 호출이 풀어도 그 학습일 글자 수는 다음 합성 뒤에 다시 본다).
 */
export function ttsStatusAfterChars(
  status: TtsStatus,
  { dayChars, at }: { dayChars: number; at: Date },
  rules: TtsDownRules,
): TtsStatus {
  if (ttsRestingAt(status, at)) return status;
  if (dayChars < rules.safetyDailyChars) return ttsStatusAt(status, at);
  return {
    ...TTS_STATUS_CLEAR,
    resting: true,
    reason: "safety_chars",
    startedAt: at,
    resumesAt: nextLearningDayStart(at, rules.timeZone, rules.dayStartHour),
  };
}

/**
 * 확인 호출 하나가 끝난 뒤의 상태. 성공이면 풀린다. 실패면 다시 쉬고 다음 확인 시각을 정한다: 계정 · 권한 오류는
 * ai.probe_interval_minutes 뒤, 그 밖은 장애로 ai.down_retry_minutes 의 다음 차례 뒤(끝 값을 되풀이). 안전 상한으로 쉬는 중이면 그대로다.
 */
export function ttsStatusAfterProbe(
  status: TtsStatus,
  { result, at }: { result: TtsCallResult; at: Date },
  rules: TtsDownRules,
): TtsStatus {
  if (status.resting && status.reason === "safety_chars")
    return ttsStatusAt(status, at);
  if (result === "ok") return TTS_STATUS_CLEAR;
  const startedAt = status.resting ? (status.startedAt ?? at) : at;
  if (result === "account")
    return { ...rest("account", at, rules, 0), startedAt };
  const step = status.reason === "outage" ? status.checkStep + 1 : 0;
  return { ...rest("outage", at, rules, step), startedAt };
}

/**
 * 이 상태 바뀜이 쉬는 중에 새로 들어간 것인가(부모 알림을 그 학습일에 한 번 만들 때 서버가 본다). 그 때(at) 쉬는 중이 아니었다가 쉬게
 * 되었는지를 본다: 지난 학습일의 안전 상한 행이 풀린 때가 지난 채 남아 있어도(before.resting 이 참) 오늘 새로 쉬게 되면 참이다.
 */
export function ttsRestStarted(
  before: TtsStatus,
  after: TtsStatus,
  at: Date,
): boolean {
  return !ttsRestingAt(before, at) && ttsRestingAt(after, at);
}
