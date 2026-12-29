// 'AI 음성 쉬는 중'의 순수 판정(읽어 주기 AI 음성 plan 묶음 나 · AC-28j 의 순수 몫, spec 설계 5 · 13절 C229 (5)). 들어가는 조건 둘 · 서로 다른
// 때로 세기 · 성공이면 처음으로 · 확인 호출 간격과 풀림 · 없앤 글자 수 상한의 지난 행. 규칙 값은 시드 기본값(ai.down_*)과 spec 잠정값이다.
import { describe, expect, it } from "vitest";
import {
  TTS_STATUS_CLEAR,
  type TtsDownRules,
  type TtsStatus,
  ttsProbeDue,
  ttsRestingAt,
  ttsRestStarted,
  ttsStatusAfterCall,
  ttsStatusAfterProbe,
  ttsStatusAt,
} from "@/core/tts/down";

const RULES: TtsDownRules = {
  downAfterFailures: 3,
  failureGapMs: 20_000,
  retryMinutes: [5, 15, 30],
  probeIntervalMinutes: 60,
  timeZone: "Asia/Seoul",
  dayStartHour: 4,
};
const MINUTE = 60_000;
const T0 = new Date("2026-12-04T03:00:00Z"); // 서울 12:00
const later = (ms: number) => new Date(T0.getTime() + ms);

function fail(
  status: TtsStatus,
  ms: number,
  result: "timeout" | "error" | "limit" = "error",
) {
  return ttsStatusAfterCall(status, { result, at: later(ms) }, RULES);
}

describe("이어진 실패로 들어감", () => {
  it("같은 순간에 끝난 실패 여럿은 한 번으로 센다", () => {
    let status = TTS_STATUS_CLEAR;
    for (let i = 0; i < 6; i += 1) status = fail(status, i * 100);
    expect(status.resting).toBe(false);
    expect(status.failures).toBe(1);
  });

  it("간격을 넘게 떨어진 실패가 ai.down_after_failures 번 이어지면 쉰다", () => {
    const gap = RULES.failureGapMs + 1;
    let status = fail(TTS_STATUS_CLEAR, 0, "timeout");
    status = fail(status, gap, "limit");
    expect(status.resting).toBe(false);
    status = fail(status, gap * 2, "error");
    expect(status).toMatchObject({
      resting: true,
      reason: "outage",
      startedAt: later(gap * 2),
      nextCheckAt: later(gap * 2 + 5 * MINUTE),
      checkStep: 0,
    });
  });

  it("간격과 같은 때의 실패는 새로 세지 않는다(넘게 지나야 센다)", () => {
    const status = fail(fail(TTS_STATUS_CLEAR, 0), RULES.failureGapMs);
    expect(status.failures).toBe(1);
  });

  it("사이에 성공이 있으면 셈이 처음으로 돌아간다", () => {
    const gap = RULES.failureGapMs + 1;
    let status = fail(fail(TTS_STATUS_CLEAR, 0), gap);
    status = ttsStatusAfterCall(
      status,
      { result: "ok", at: later(gap + 1) },
      RULES,
    );
    expect(status).toEqual(TTS_STATUS_CLEAR);
    status = fail(status, gap * 2);
    expect(status.failures).toBe(1);
    expect(status.resting).toBe(false);
  });

  it("요청 오류(400 꼴)는 셈에 손대지 않는다", () => {
    const one = fail(TTS_STATUS_CLEAR, 0);
    expect(
      ttsStatusAfterCall(one, { result: "rejected", at: later(1) }, RULES),
    ).toEqual(one);
  });
});

describe("계정 · 권한 오류로 들어감", () => {
  it("401 · 403 을 한 번 받으면 곧바로 쉬고 다음 확인은 ai.probe_interval_minutes 뒤다", () => {
    const status = ttsStatusAfterCall(
      TTS_STATUS_CLEAR,
      { result: "account", at: T0 },
      RULES,
    );
    expect(status).toMatchObject({
      resting: true,
      reason: "account",
      nextCheckAt: later(60 * MINUTE),
    });
    expect(ttsRestStarted(TTS_STATUS_CLEAR, status, T0)).toBe(true);
    expect(ttsRestStarted(status, status, later(1000))).toBe(false);
  });
});

describe("쉬는 동안과 확인 호출", () => {
  const resting = ttsStatusAfterCall(
    TTS_STATUS_CLEAR,
    { result: "account", at: T0 },
    RULES,
  );
  const outage = (() => {
    const gap = RULES.failureGapMs + 1;
    return fail(fail(fail(TTS_STATUS_CLEAR, 0), gap), gap * 2);
  })();

  it("쉬는 중에 끝난 호출은 상태를 바꾸지 않는다", () => {
    expect(fail(resting, 1000)).toBe(resting);
    expect(
      ttsStatusAfterCall(resting, { result: "ok", at: later(1000) }, RULES),
    ).toBe(resting);
  });

  it("다음 확인 시각이 지나야 확인 호출을 보낸다", () => {
    expect(ttsProbeDue(resting, later(60 * MINUTE - 1))).toBe(false);
    expect(ttsProbeDue(resting, later(60 * MINUTE))).toBe(true);
    expect(ttsProbeDue(TTS_STATUS_CLEAR, later(0))).toBe(false);
  });

  it("확인 호출이 성공하면 풀린다", () => {
    expect(
      ttsStatusAfterProbe(
        outage,
        { result: "ok", at: later(10 * MINUTE) },
        RULES,
      ),
    ).toEqual(TTS_STATUS_CLEAR);
  });

  it("장애의 확인 호출이 실패하면 5 · 15 · 30분 차례로, 끝 값을 되풀이한다", () => {
    let status = outage;
    const start = status.startedAt;
    let now = status.nextCheckAt?.getTime() ?? 0;
    for (const minutes of [15, 30, 30, 30]) {
      status = ttsStatusAfterProbe(
        status,
        { result: "timeout", at: new Date(now) },
        RULES,
      );
      expect(status.reason).toBe("outage");
      expect(status.nextCheckAt?.getTime()).toBe(now + minutes * MINUTE);
      expect(status.startedAt).toEqual(start);
      now = status.nextCheckAt?.getTime() ?? 0;
    }
  });

  it("계정 쉼의 확인 호출이 다시 계정 오류면 같은 간격, 다른 실패면 장애 차례로 간다", () => {
    const again = ttsStatusAfterProbe(
      resting,
      { result: "account", at: later(60 * MINUTE) },
      RULES,
    );
    expect(again).toMatchObject({
      reason: "account",
      nextCheckAt: later(120 * MINUTE),
      startedAt: T0,
    });
    const other = ttsStatusAfterProbe(
      resting,
      { result: "error", at: later(60 * MINUTE) },
      RULES,
    );
    expect(other).toMatchObject({
      reason: "outage",
      nextCheckAt: later(65 * MINUTE),
      checkStep: 0,
    });
  });
});

describe("하루 글자 수 상한으로 쉬는 중이라고 적힌 지난 행(C343)", () => {
  const past: TtsStatus = {
    ...TTS_STATUS_CLEAR,
    resting: true,
    reason: "safety_chars",
    startedAt: T0,
    resumesAt: later(16 * 60 * MINUTE),
  };

  it("AC-O11 풀리는 시각 전이어도 쉬지 않고 처음 상태로 읽으며, 확인 호출도 보내지 않는다", () => {
    for (const status of [past, { ...past, resumesAt: null }])
      for (const at of [T0, later(MINUTE), later(24 * 60 * MINUTE)]) {
        expect(ttsRestingAt(status, at)).toBe(false);
        expect(ttsStatusAt(status, at)).toEqual(TTS_STATUS_CLEAR);
        expect(ttsProbeDue(status, at)).toBe(false);
      }
  });

  it("AC-O11 그 행이 있어도 계정 오류로는 그대로 쉬고, 새로 들어간 것으로 본다", () => {
    const at = later(MINUTE);
    const status = ttsStatusAfterCall(past, { result: "account", at }, RULES);
    expect(status).toMatchObject({ resting: true, reason: "account" });
    expect(ttsRestStarted(past, status, at)).toBe(true);
    expect(ttsStatusAfterCall(past, { result: "ok", at }, RULES)).toEqual(
      TTS_STATUS_CLEAR,
    );
  });
});
