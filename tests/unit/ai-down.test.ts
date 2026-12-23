// 'AI 쉬는 중'의 순수 판정(정본 8절 표 · C1 · C17 · C18 과 보완 1 · C46, 부모 화면 1차 묶음 가). 들어가는 조건 넷 · 한 차례를 하나로 세기 · 서로
// 다른 때로 세기 · 확인 호출 간격과 까닭 바꾸기 · 풀림. 규칙 값은 시험용 설정값에서 읽는다. 콘솔 한도 오류 글은 손으로 만든 고정값이다(실제 표본 H12 대기).
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_PROBE_MODEL,
  AI_STATUS_CLEAR,
  type AiAttemptResult,
  type AiDownRules,
  type AiStatus,
  aiProbeDue,
  aiRestingAt,
  aiStatusAfterCall,
  aiStatusAfterProbe,
  aiStatusAt,
  aiStatusDailyCap,
  consoleResumeAtOf,
} from "@/core/ai/down";
import { type AttemptFailure, httpFailureOf } from "@/core/ai/failure";
import { learningDayOf } from "@/core/learning-day";
import { consoleLimitBody, errorBody } from "../fixtures/ai/fake-anthropic";
import { TEST_SETTINGS } from "../fixtures/settings";

const MINUTE = 60_000;
const SECOND = 1000;
const GAP_SECONDS = TEST_SETTINGS["ai.down_failure_gap_seconds"].value;
const WINDOW_MINUTES = TEST_SETTINGS["ai.down_failure_window_minutes"].value;
const RULES: AiDownRules = {
  downAfterFailures: TEST_SETTINGS["ai.down_after_failures"].value,
  failureGapMs: GAP_SECONDS * SECOND,
  failureWindowMs: WINDOW_MINUTES * MINUTE,
  retryMinutes: [...TEST_SETTINGS["ai.down_retry_minutes"].value],
  probeIntervalMinutes: TEST_SETTINGS["ai.probe_interval_minutes"].value,
  timeZone: TEST_SETTINGS["app.timezone"].value,
  dayStartHour: TEST_SETTINGS["app.day_start_hour"].value,
};
const T0 = new Date("2026-10-20T03:00:00Z"); // 서울 12:00
const later = (minutes: number) => new Date(T0.getTime() + minutes * MINUTE);
const OPUS = TEST_SETTINGS["ai.model.writing_feedback"].value;
const SONNET = TEST_SETTINGS["ai.model.writing_check"].value;
const ANSWERED: AiAttemptResult = { kind: "answered" };
const CONNECTION: AttemptFailure = { kind: "connection" };
const TIMEOUT: AttemptFailure = { kind: "timeout" };
const http = (status: number, type = "api_error", message = "x") =>
  httpFailureOf(status, errorBody(status, type, message), false);
const consoleFailure = (which: "workspace" | "tier") => {
  const { status, body } = consoleLimitBody(which);
  return httpFailureOf(status, body, false);
};

function call(
  status: AiStatus,
  attempts: readonly AiAttemptResult[],
  minutes = 0,
  model: string = SONNET,
  counted = true,
) {
  return aiStatusAfterCall(
    status,
    { attempts, model, at: later(minutes), counted },
    RULES,
  );
}

/** 간격을 막 넘긴 때마다 하나씩 실패해 끝 실패가 T0 인 쉼. */
function downByConnection(model: string = SONNET): AiStatus {
  let status = AI_STATUS_CLEAR;
  for (let i = RULES.downAfterFailures - 1; i >= 0; i -= 1)
    status = call(status, [TIMEOUT], (-i * (GAP_SECONDS + 1)) / 60, model);
  return status;
}
/** 서로 다른 때의 실패 둘(T0 과 1분 뒤). */
const twoFailures = () => call(call(AI_STATUS_CLEAR, [TIMEOUT]), [TIMEOUT], 1);
/** T0 에서 이만큼(초) 지난 때마다 529 하나씩. */
const overloadedAt = (
  seconds: readonly number[],
  rules: AiDownRules = RULES,
  from: AiStatus = AI_STATUS_CLEAR,
) =>
  seconds.reduce(
    (status, s) =>
      aiStatusAfterCall(
        status,
        {
          attempts: [http(529)],
          model: SONNET,
          at: new Date(T0.getTime() + s * SECOND),
          counted: true,
        },
        rules,
      ),
    from,
  );

describe("AC-8g 이어진 실패", () => {
  it("AC-8g 연결 · 타임아웃 · 서버 오류 · 그 밖의 429 가 설정한 번수만큼 이어지면 connection 으로 쉰다", () => {
    let status = call(AI_STATUS_CLEAR, [CONNECTION]);
    status = call(status, [http(529)], 1);
    expect(status).toMatchObject({ resting: false, consecutiveFailures: 2 });
    status = call(status, [http(429, "rate_limit_error")], 2, OPUS);
    expect(status).toEqual({
      resting: true,
      reason: "connection",
      startedAt: later(2),
      resumesAt: null,
      nextCheckAt: later(2 + (RULES.retryMinutes[0] as number)),
      checkStep: 0,
      checkModel: OPUS,
      consecutiveFailures: RULES.downAfterFailures,
      lastFailureAt: later(2),
    });
  });

  it("AC-8n 앱의 다시 부름까지 함께 실패한 한 차례는 하나로 센다", () => {
    const status = call(AI_STATUS_CLEAR, [CONNECTION, CONNECTION]);
    expect(status.consecutiveFailures).toBe(1);
  });

  it("다시 불러 답을 받으면 셈이 처음으로 돌아가고, 답 뒤에 끊긴 차례는 새로 하나다", () => {
    const two = twoFailures();
    expect(two.consecutiveFailures).toBe(2);
    expect(call(two, [CONNECTION, ANSWERED], 2)).toEqual(AI_STATUS_CLEAR);
    expect(call(two, [ANSWERED], 2)).toEqual(AI_STATUS_CLEAR);
    expect(call(two, [ANSWERED, TIMEOUT], 2)).toMatchObject({
      resting: false,
      consecutiveFailures: 1,
      lastFailureAt: later(2),
    });
  });

  it("AC-8n 다시 보내도 같은 오류(400 · 404 · 413)는 세지도, 셈을 돌리지도 않는다", () => {
    const two = twoFailures();
    for (const code of [400, 404, 413])
      expect(call(two, [http(code, "invalid_request_error")], 2)).toEqual(two);
    expect(call(two, [], 2)).toEqual(two);
  });

  it("셈 밖 목적은 실패도 성공도 셈을 바꾸지 않고, 콘솔 한도와 계정 오류만 쉬게 한다", () => {
    const two = twoFailures();
    expect(call(two, [TIMEOUT], 2, SONNET, false)).toEqual(two);
    expect(call(two, [ANSWERED], 2, SONNET, false)).toEqual(two);
    expect(call(two, [http(401)], 2, SONNET, false).reason).toBe("account");
  });

  it("쉬는 중에 끝난 호출은 상태를 바꾸지 않는다", () => {
    const down = downByConnection();
    expect(call(down, [ANSWERED], 1)).toEqual(down);
    expect(call(down, [http(401)], 1)).toEqual(down);
  });
});

describe("C18 보완 1 실패를 서로 다른 때로 센다", () => {
  const ONE = { resting: false, consecutiveFailures: 1, lastFailureAt: T0 };

  it("AC-8g 한 때의 장애(0초 · 5초 · 15초의 529)는 셈 1 이고 쉬지 않는다", () => {
    expect(overloadedAt([0, 5, 15])).toMatchObject(ONE);
  });

  it("AC-8g 같은 시각에 나란히 끝난 실패 넷은 셈 1 이다", () => {
    expect(overloadedAt([0, 0, 0, 0])).toMatchObject(ONE);
  });

  it("AC-8g 간격을 넘긴 실패 셋(0초 · 21초 · 42초)은 연결 장애로 쉰다. 간격과 꼭 같은 때는 세지 않는다", () => {
    const step = GAP_SECONDS + 1;
    expect(overloadedAt([0, step, step * 2])).toMatchObject({
      resting: true,
      reason: "connection",
      consecutiveFailures: RULES.downAfterFailures,
    });
    expect(overloadedAt([0, GAP_SECONDS])).toMatchObject(ONE);
  });

  it("간격 안의 실패와 늦게 닿은 앞선 실패는 마지막으로 센 때를 옮기지 않는다: 잇단 실패도 간격마다 하나씩 세어 쉰다", () => {
    const one = overloadedAt([0]);
    expect(overloadedAt([5, 15, -30], RULES, one)).toEqual(one);
    const every5 = Array.from({ length: 11 }, (_, i) => i * 5);
    expect(overloadedAt(every5.slice(0, -1))).toMatchObject({
      resting: false,
      consecutiveFailures: 2,
    });
    expect(overloadedAt(every5)).toMatchObject({ resting: true });
  });

  it("AC-8g 실패 둘 뒤 창을 넘겨(사흘) 온 실패는 1 부터 다시 세고 쉬지 않는다", () => {
    const threeDays = 3 * 24 * 60;
    expect(call(twoFailures(), [TIMEOUT], threeDays)).toMatchObject({
      resting: false,
      consecutiveFailures: 1,
      lastFailureAt: later(threeDays),
    });
    // 창과 꼭 같은 때까지는 이어진 실패다
    expect(call(twoFailures(), [TIMEOUT], 1 + WINDOW_MINUTES).resting).toBe(
      true,
    );
  });

  it("답을 받으면 셈과 마지막으로 센 때를 함께 비워, 간격 안의 다음 실패도 새로 하나다", () => {
    const cleared = call(twoFailures(), [ANSWERED], 1);
    expect(cleared).toEqual(AI_STATUS_CLEAR);
    expect(cleared.lastFailureAt).toBeNull();
    expect(call(cleared, [TIMEOUT], 1)).toMatchObject({
      consecutiveFailures: 1,
      lastFailureAt: later(1),
    });
  });

  it("간격과 창은 넘긴 설정값을 따른다", () => {
    expect(
      overloadedAt([0, 5, 15], { ...RULES, failureGapMs: 4 * SECOND }).resting,
    ).toBe(true);
    const step = GAP_SECONDS + 1;
    expect(
      overloadedAt([0, step, step * 2], {
        ...RULES,
        failureWindowMs: GAP_SECONDS * SECOND,
      }),
    ).toMatchObject({ resting: false, consecutiveFailures: 1 });
  });
});

describe("콘솔 한도와 계정", () => {
  it.each(["workspace", "tier"] as const)(
    "AC-8b 콘솔 한도 오류(%s) 한 번에 쉬고, 풀리는 시각은 오류 글의 시각이다",
    (which) => {
      expect(call(AI_STATUS_CLEAR, [consoleFailure(which)])).toMatchObject({
        resting: true,
        reason: "console_limit",
        resumesAt: new Date("2026-11-01T00:00:00Z"),
        nextCheckAt: later(RULES.probeIntervalMinutes),
        checkModel: ACCOUNT_PROBE_MODEL,
      });
    },
  );

  it("콘솔 한도: 글에 시각이 없거나 이미 지난 시각이면 다음 달 1일 09시(한국 시간)다", () => {
    const first = new Date("2026-11-01T00:00:00Z");
    expect(consoleResumeAtOf("한도", T0)).toEqual(first);
    expect(
      consoleResumeAtOf(
        "You will regain access on 2026-10-01 at 00:00 UTC.",
        T0,
      ),
    ).toEqual(first);
    // 한국 시간 1일 0시 30분은 UTC 로 아직 지난달이라 그날 09시에 풀린다
    expect(consoleResumeAtOf("", new Date("2026-10-31T15:30:00Z"))).toEqual(
      first,
    );
    expect(consoleResumeAtOf("", new Date("2026-12-10T00:00:00Z"))).toEqual(
      new Date("2027-01-01T00:00:00Z"),
    );
  });

  it("콘솔 한도: 풀리는 시각이 간격보다 먼저 오면 그 시각에 확인한다", () => {
    const at = new Date("2026-10-31T23:30:00Z");
    const status = aiStatusAfterCall(
      AI_STATUS_CLEAR,
      {
        attempts: [consoleFailure("workspace")],
        model: SONNET,
        at,
        counted: true,
      },
      RULES,
    );
    expect(status.nextCheckAt).toEqual(new Date("2026-11-01T00:00:00Z"));
  });

  it.each([401, 402, 403])(
    "AC-8l %i 한 번에 계정 확인 필요로 쉬고 풀리는 시각은 비운다",
    (code) => {
      expect(call(AI_STATUS_CLEAR, [http(code)], 0, OPUS)).toMatchObject({
        resting: true,
        reason: "account",
        resumesAt: null,
        nextCheckAt: later(RULES.probeIntervalMinutes),
        checkModel: ACCOUNT_PROBE_MODEL,
      });
    },
  );
});

describe("확인 호출 뒤", () => {
  it("AC-8g 실패하면 까닭을 두고 간격이 다음 차례로 넘어가며 끝 값을 되풀이한다", () => {
    let status = downByConnection(OPUS);
    const waits: number[] = [];
    let at = 0;
    for (let i = 0; i < RULES.retryMinutes.length + 1; i += 1) {
      const next = status.nextCheckAt as Date;
      const due = (next.getTime() - T0.getTime()) / MINUTE;
      waits.push(due - at);
      expect(aiProbeDue(status, new Date(next.getTime() - 1))).toBe(false);
      expect(aiProbeDue(status, next)).toBe(true);
      at = due;
      status = aiStatusAfterProbe(status, { result: TIMEOUT, at: next }, RULES);
    }
    expect(waits).toEqual([...RULES.retryMinutes, RULES.retryMinutes.at(-1)]);
    expect(status).toMatchObject({
      reason: "connection",
      checkModel: OPUS,
      startedAt: T0,
    });
  });

  it("AC-8n 연결 장애로 쉬는 중 확인 호출이 401 이면 까닭이 계정으로 바뀌고 60분 뒤 Haiku 로 확인한다", () => {
    const status = aiStatusAfterProbe(
      downByConnection(OPUS),
      { result: http(401), at: later(5) },
      RULES,
    );
    expect(status).toMatchObject({
      resting: true,
      reason: "account",
      startedAt: T0,
      nextCheckAt: later(5 + RULES.probeIntervalMinutes),
      checkModel: ACCOUNT_PROBE_MODEL,
    });
  });

  it("콘솔 한도로 쉬는 중 확인 호출이 연결 오류면 까닭과 풀리는 시각을 두고 같은 간격으로 다시 본다", () => {
    const before = call(AI_STATUS_CLEAR, [consoleFailure("tier")]);
    const after = aiStatusAfterProbe(
      before,
      { result: CONNECTION, at: later(60) },
      RULES,
    );
    expect(after).toMatchObject({
      reason: "console_limit",
      resumesAt: before.resumesAt,
      nextCheckAt: later(60 + RULES.probeIntervalMinutes),
      checkStep: 1,
    });
  });

  it("AC-8n 성공하면 풀리고 이어진 실패 수와 확인 차례가 0 이다", () => {
    const failed = aiStatusAfterProbe(
      downByConnection(),
      { result: TIMEOUT, at: later(5) },
      RULES,
    );
    expect(failed.checkStep).toBe(1);
    expect(
      aiStatusAfterProbe(failed, { result: ANSWERED, at: later(20) }, RULES),
    ).toEqual(AI_STATUS_CLEAR);
  });

  it("이미 풀린 상태에 늦게 닿은 확인 결과는 다시 쉬게 하지 않는다", () => {
    expect(
      aiStatusAfterProbe(
        AI_STATUS_CLEAR,
        { result: TIMEOUT, at: later(5) },
        RULES,
      ),
    ).toEqual(AI_STATUS_CLEAR);
  });
});

describe("하루 안전 상한", () => {
  it("AC-8p 풀리는 시각과 다음 확인 시각이 다음 학습일 시작이고, 확인 호출 없이 그 시각에 풀린다", () => {
    const status = aiStatusDailyCap(AI_STATUS_CLEAR, T0, RULES);
    const resumes = status.resumesAt as Date;
    expect(status).toMatchObject({ resting: true, reason: "daily_cap" });
    expect(status.nextCheckAt).toEqual(resumes);
    const dayOf = (at: Date) =>
      learningDayOf(at, RULES.timeZone, RULES.dayStartHour);
    expect(dayOf(new Date(resumes.getTime() - 1))).toBe(dayOf(T0));
    expect(dayOf(resumes)).not.toBe(dayOf(T0));

    const before = new Date(resumes.getTime() - 1);
    expect(aiRestingAt(status, before)).toBe(true);
    expect(aiStatusAt(status, before)).toEqual(status);
    expect(aiRestingAt(status, resumes)).toBe(false);
    expect(aiProbeDue(status, resumes)).toBe(false);
    expect(aiStatusAt(status, resumes)).toEqual(AI_STATUS_CLEAR);
    expect(
      aiStatusAfterProbe(status, { result: ANSWERED, at: before }, RULES),
    ).toEqual(status);
  });

  it("다른 까닭으로 이미 쉬는 중이면 그대로 둔다", () => {
    const down = downByConnection();
    expect(aiStatusDailyCap(down, later(1), RULES)).toEqual(down);
  });
});
