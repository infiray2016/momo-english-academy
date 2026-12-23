// 'AI 쉬는 중'(정본 8절 표 · 13절 C1 · C17 · C18 과 보완 1 · C46, 부모 화면 1차 묶음 가). ai_status 한 행과 같은 꼴의 집 전체 상태 하나이고, 'AI 음성 쉬는
// 중'(core/tts/down.ts)과 서로를 바꾸지 않는다. 들어감 · 이어진 실패 세기 · 풀림 · 다음 확인 시각을 정하는 순수 함수만 둔다(DB 읽기 · 쓰기와
// 알림 행은 서버 몫). 시각은 부르는 쪽이 넘긴다.
//
// 들어가는 조건 넷: (1) 하루 안전 상한 → 다음 학습일 시작에 시각만 보고 풂. (2) 콘솔 지출 한도 오류 한 번. (3) 연결 · 서버 오류 · 타임아웃 · 그
// 밖의 429 가 성공 없이 ai.down_after_failures 번(서로 다른 때로 셈 — 앞서 센 실패에서 ai.down_failure_gap_seconds 넘게 지난 실패만 새로 세고,
// ai.down_failure_window_minutes 넘게 지났으면 1 부터 다시 셈). (4) 계정 오류(401 · 402 · 403) 한 번. (2)~(4)는 확인 호출이 성공하면 풀린다.
import { type AttemptFailure, classifyFailure } from "@/core/ai/failure";
import { nextLearningDayStart } from "@/core/tts/down";

/** 쉬는 까닭(ai_status.reason). */
export type AiRestReason =
  | "daily_cap"
  | "console_limit"
  | "connection"
  | "account";

/** ai_status 한 행(id 칸 밖). */
export type AiStatus = Readonly<{
  resting: boolean;
  reason: AiRestReason | null;
  startedAt: Date | null;
  /** 풀리는 때: 안전 상한은 다음 학습일 시작, 콘솔 한도는 오류 글의 시각. 연결 · 계정은 비운다. */
  resumesAt: Date | null;
  nextCheckAt: Date | null;
  /** 실패한 확인 호출 수(연결 장애 간격 차례의 자리). */
  checkStep: number;
  /** 확인 호출의 모델. */
  checkModel: string | null;
  /** 마지막 성공 뒤 서로 다른 때로 센 실패 수. */
  consecutiveFailures: number;
  /** 마지막으로 센 실패의 시각. */
  lastFailureAt: Date | null;
}>;

/** 쉬지 않는 처음 상태. */
export const AI_STATUS_CLEAR: AiStatus = {
  resting: false,
  reason: null,
  startedAt: null,
  resumesAt: null,
  nextCheckAt: null,
  checkStep: 0,
  checkModel: null,
  consecutiveFailures: 0,
  lastFailureAt: null,
};

/** 판정에 쓰는 설정값(모두 집 전체 값). */
export type AiDownRules = {
  /** ai.down_after_failures. */
  downAfterFailures: number;
  /** ai.down_failure_gap_seconds(ms). */
  failureGapMs: number;
  /** ai.down_failure_window_minutes(ms). */
  failureWindowMs: number;
  /** ai.down_retry_minutes(차례, 끝 값을 되풀이). */
  retryMinutes: readonly number[];
  /** ai.probe_interval_minutes. */
  probeIntervalMinutes: number;
  /** app.timezone. */
  timeZone: string;
  /** app.day_start_hour. */
  dayStartHour: number;
};

/** 시도 하나의 끝: 답을 받음(HTTP 200 — 거절 · 검증 실패도 서버가 답한 것이다) 또는 실패. */
export type AiAttemptResult = { kind: "answered" } | AttemptFailure;

/** 콘솔 한도 · 계정 확인의 모델(정본 8절 '확인 호출' — 한도와 키는 워크스페이스 전체에 걸려 가장 싼 모델로 본다). */
export const ACCOUNT_PROBE_MODEL = "claude-haiku-5-5";

const MS_PER_MINUTE = 60_000;
/** 콘솔 한도 오류 글의 풀리는 시각(Anthropic 문서의 꼴 'regain access on YYYY-MM-DD at HH:MM UTC'). */
const REGAIN_PATTERN =
  /regain access on (\d{4}-\d{2}-\d{2}) at (\d{2}:\d{2}) UTC/;

const addMinutes = (at: Date, minutes: number) =>
  new Date(at.getTime() + minutes * MS_PER_MINUTE);

/**
 * 콘솔 한도가 풀리는 시각. 오류 글에 앞으로의 시각이 있으면 그 시각이고, 없으면 다음 달 1일 09시(한국 시간)다(C1). 콘솔의 달은 UTC 달력
 * 달이라 09시(한국 시간)는 UTC 다음 달 1일 0시다.
 */
export function consoleResumeAtOf(message: string, at: Date): Date {
  const found = REGAIN_PATTERN.exec(message);
  if (found) {
    const told = new Date(`${found[1]}T${found[2]}:00Z`);
    if (told > at) return told;
  }
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));
}

function retryMinutesAt(rules: AiDownRules, step: number): number {
  const { retryMinutes } = rules;
  const minutes = retryMinutes[Math.min(step, retryMinutes.length - 1)];
  if (minutes === undefined)
    throw new RangeError("ai.down_retry_minutes 가 비어 있다");
  return minutes;
}

/** 이어진 실패의 셈(쉬게 된 뒤에도 풀릴 때까지 둔다). */
type FailureCount = Pick<AiStatus, "consecutiveFailures" | "lastFailureAt">;

/**
 * at 에 끝난 실패를 넣은 셈. 처음이거나 앞서 센 실패에서 창을 넘겼으면 1 부터, 간격을 넘겼으면 하나 더한다. 간격 안이거나 앞서 센 때보다
 * 먼저 끝난 실패면 null(세지 않는다 — 센 때도 옮기지 않아 이어지는 장애는 간격마다 하나씩 세어진다).
 */
function countFailure(
  { consecutiveFailures, lastFailureAt }: FailureCount,
  at: Date,
  rules: AiDownRules,
): FailureCount | null {
  const first = { consecutiveFailures: 1, lastFailureAt: at };
  if (consecutiveFailures === 0 || lastFailureAt === null) return first;
  const elapsed = at.getTime() - lastFailureAt.getTime();
  if (elapsed > rules.failureWindowMs) return first;
  if (elapsed > rules.failureGapMs)
    return { consecutiveFailures: consecutiveFailures + 1, lastFailureAt: at };
  return null;
}

function restConnection(
  at: Date,
  rules: AiDownRules,
  model: string,
  count: FailureCount,
): AiStatus {
  return {
    ...AI_STATUS_CLEAR,
    resting: true,
    reason: "connection",
    startedAt: at,
    nextCheckAt: addMinutes(at, retryMinutesAt(rules, 0)),
    checkModel: model,
    ...count,
  };
}

/** 콘솔 한도의 다음 확인: 간격 뒤와 풀리는 시각 가운데 먼저 오는 때(풀리는 시각이 지난 첫 앱 진입에서 바로 보낸다). */
function consoleCheckAt(at: Date, resumesAt: Date, rules: AiDownRules): Date {
  const byInterval = addMinutes(at, rules.probeIntervalMinutes);
  return resumesAt > at && resumesAt < byInterval ? resumesAt : byInterval;
}

function restHard(
  reason: "console_limit" | "account",
  failure: AttemptFailure,
  at: Date,
  rules: AiDownRules,
  { consecutiveFailures, lastFailureAt }: FailureCount,
): AiStatus {
  const resumesAt =
    reason === "console_limit"
      ? consoleResumeAtOf(failure.kind === "http" ? failure.message : "", at)
      : null;
  return {
    ...AI_STATUS_CLEAR,
    resting: true,
    reason,
    startedAt: at,
    resumesAt,
    nextCheckAt:
      resumesAt === null
        ? addMinutes(at, rules.probeIntervalMinutes)
        : consoleCheckAt(at, resumesAt, rules),
    checkModel: ACCOUNT_PROBE_MODEL,
    consecutiveFailures,
    lastFailureAt,
  };
}

/** 이 순간 쉬는 중인가. 안전 상한은 풀리는 때가 지나면 행을 고치지 않아도 쉬지 않는다. */
export function aiRestingAt(status: AiStatus, now: Date): boolean {
  if (!status.resting) return false;
  if (status.reason === "daily_cap")
    return status.resumesAt === null || now < status.resumesAt;
  return true;
}

/** 이 순간의 상태: 안전 상한의 풀리는 때가 지났으면 처음 상태다. */
export function aiStatusAt(status: AiStatus, now: Date): AiStatus {
  if (status.resting && !aiRestingAt(status, now)) return AI_STATUS_CLEAR;
  return status;
}

/** 확인 호출을 보낼 때인가. 안전 상한은 확인 호출로 풀지 않는다. */
export function aiProbeDue(status: AiStatus, now: Date): boolean {
  return (
    status.resting &&
    status.reason !== "daily_cap" &&
    status.nextCheckAt !== null &&
    now >= status.nextCheckAt
  );
}

/**
 * 호출 한 차례(확인 호출 밖)가 끝난 뒤의 상태. attempts 는 그 차례의 시도 결과(차례대로)이고, 앱의 다시 부름까지 실패해도 하나로 센다(C18).
 * 마지막 시도가 콘솔 한도 · 계정 오류면 곧바로 쉰다. 답을 받은 시도가 있으면 셈을 처음으로 돌리고, 마지막 시도가 셈에 드는 실패면 서로 다른
 * 때로 센다(countFailure — C18 보완 1: 한 턴 안의 힌트 · 다시 받기 · 도움, 홈 진입에 나란히 나간 첨삭 · 끝맺음은 하나다). 다시 보내도 같은 오류는 셈에 손대지 않는다. counted 가 거짓인 목적(기록 전용 평가 호출)은 셈을 바꾸지 않는다. 쉬는 중에 끝난 호출(들어가기
 * 전에 보낸 것)도 상태를 바꾸지 않는다.
 */
export function aiStatusAfterCall(
  status: AiStatus,
  {
    attempts,
    model,
    at,
    counted,
  }: {
    attempts: readonly AiAttemptResult[];
    model: string;
    at: Date;
    counted: boolean;
  },
  rules: AiDownRules,
): AiStatus {
  if (aiRestingAt(status, at)) return status;
  const base = aiStatusAt(status, at);
  const last = attempts.at(-1);
  if (last === undefined) return base;
  const failure = last.kind === "answered" ? null : classifyFailure(last);
  if (failure?.rest && last.kind !== "answered")
    return restHard(failure.rest, last, at, rules, base);
  if (!counted) return base;
  const from = attempts.some((a) => a.kind === "answered")
    ? AI_STATUS_CLEAR
    : base;
  if (!failure?.countsTowardDown) return from;
  const count = countFailure(from, at, rules);
  if (count === null) return from;
  if (count.consecutiveFailures >= rules.downAfterFailures)
    return restConnection(at, rules, model, count);
  return { ...from, ...count };
}

/** 하루 안전 상한에 닿은 뒤의 상태(다른 까닭으로 이미 쉬는 중이면 그대로). 풀리는 시각과 다음 확인 시각은 다음 학습일 시작이다(AC-8p). */
export function aiStatusDailyCap(
  status: AiStatus,
  at: Date,
  rules: Pick<AiDownRules, "timeZone" | "dayStartHour">,
): AiStatus {
  if (aiRestingAt(status, at)) return status;
  const resumesAt = nextLearningDayStart(
    at,
    rules.timeZone,
    rules.dayStartHour,
  );
  return {
    ...AI_STATUS_CLEAR,
    resting: true,
    reason: "daily_cap",
    startedAt: at,
    resumesAt,
    nextCheckAt: resumesAt,
  };
}

/**
 * 확인 호출 하나가 끝난 뒤의 상태. 답을 받으면 풀리고 셈과 확인 차례가 0 이 된다. 콘솔 한도 · 계정 오류면 까닭을 그것으로 바꾸고, 그 밖의
 * 실패는 까닭을 두고 확인 차례를 하나 올린다(C17). 안전 상한이거나 이미 풀린 상태면 그대로다.
 */
export function aiStatusAfterProbe(
  status: AiStatus,
  { result, at }: { result: AiAttemptResult; at: Date },
  rules: AiDownRules,
): AiStatus {
  if (!status.resting || status.reason === "daily_cap") return status;
  if (result.kind === "answered") return AI_STATUS_CLEAR;
  const { rest } = classifyFailure(result);
  if (rest)
    return {
      ...restHard(rest, result, at, rules, status),
      startedAt: status.startedAt,
    };
  const checkStep = status.checkStep + 1;
  let nextCheckAt = addMinutes(at, rules.probeIntervalMinutes);
  if (status.reason === "connection")
    nextCheckAt = addMinutes(at, retryMinutesAt(rules, checkStep));
  else if (status.resumesAt !== null)
    nextCheckAt = consoleCheckAt(at, status.resumesAt, rules);
  return { ...status, checkStep, nextCheckAt };
}
