// 4단계부터 거는 듣기 고침(speech.listen_fix_from_level — 13절 C378): 단추로 끝낸 듣기는 다시 열지 않고 speech.watchdog_extra_seconds 안에 끝내며,
// 그 사이에 온 결과는 살린다. 1 ~ 3단계 · 배치 평가 · 설정이 없는 때는 규칙과 동작이 지금 그대로다.
// 시각(ms)은 장면을 적은 자료이고 설계 숫자는 시험용 설정에서 읽는다.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  koAskEndRuleOf,
  talkEndRuleFor,
  talkSpeechSettingsFrom,
} from "@/core/conversation/listen";
import { silenceKindOf } from "@/core/speaking/mic-silence";
import {
  type EndRule,
  endRuleFor,
  LISTEN_FIX_FROM_LEVEL_KEY,
  LISTEN_FIX_SCHEMAS,
  type ListenInput,
  type ListenOutcome,
  type ListenStep,
  listenFixFrom,
  type SpeechSettings,
  speechSettingsFrom,
  startListen,
  stepListen,
} from "@/core/speech/listen";
import { iosHeardOf } from "@/core/tts/ios-voice";
import { testSettingValues } from "../fixtures/settings";

const values = testSettingValues();
const read = (key: string) => values[key];
const before = speechSettingsFrom(read);
const speech: SpeechSettings = { ...before, ...listenFixFrom(read) };
const talk = talkSpeechSettingsFrom(read);
const FROM = values[LISTEN_FIX_FROM_LEVEL_KEY] as number;
const END_WAIT = speech.watchdogExtraMs;
const OPEN_WAIT_KEY = "tts.ios_open_wait_ms";
const OPEN_WAIT = values[OPEN_WAIT_KEY] as number;
const LEVELS = Array.from({ length: 12 }, (_, i) => i + 1);

/** 그 단계의 여섯 규칙(말하기 한 문장 · 두 문장 이상, 회화 셋, 한국어 물음). */
const rulesAt = (level: number, settings: SpeechSettings): EndRule[] => [
  endRuleFor({ area: "speaking", level, answer: "one-sentence" }, settings),
  endRuleFor(
    { area: "speaking", level, answer: "multi-sentence", capSeconds: 40 },
    settings,
  ),
  endRuleFor({ area: "speaking", level, answer: "multi-sentence" }, settings),
  ...(["dialogue", "follow", "test"] as const).map((mode) =>
    talkEndRuleFor({ level, mode }, settings, talk),
  ),
  koAskEndRuleOf(settings, { level, endSilenceMs: 2500, lang: "ko-KR" }),
];

describe("어디에 거는가(speech.listen_fix_from_level)", () => {
  it("설정값의 단계부터 회화 · 한국어 물음 · 말하기 · 쓰기의 규칙에만 실리고, 그 앞 단계의 규칙은 설정이 없던 때와 똑같다", () => {
    for (const level of LEVELS)
      for (const [i, rule] of rulesAt(level, speech).entries()) {
        const old = rulesAt(level, before)[i];
        expect(old).not.toHaveProperty("firm");
        if (level < FROM) expect(rule).toEqual(old);
        else
          expect(rule).toEqual({
            ...old,
            firm: { endWaitMs: END_WAIT, openWaitMs: OPEN_WAIT },
          });
      }
  });

  it("배치 평가는 문항의 단계가 높아도 규칙이 그대로다", () => {
    for (const level of LEVELS)
      for (const answer of ["one-sentence", "multi-sentence"] as const) {
        const input = {
          area: "placement",
          level,
          answer,
          capSeconds: 40,
        } as const;
        expect(endRuleFor(input, speech)).toEqual(endRuleFor(input, before));
      }
  });

  it("설정 행이 아직 없으면 걸지 않고(코드가 먼저 나가도 수업이 열린다), 있는데 꼴이 틀리면 던진다", () => {
    expect(listenFixFrom(() => undefined)).toEqual({});
    expect(listenFixFrom(read)).toEqual({
      listenFixFromLevel: FROM,
      listenOpenWaitMs: OPEN_WAIT,
    });
    for (const key of [LISTEN_FIX_FROM_LEVEL_KEY, OPEN_WAIT_KEY]) {
      const but = (value: unknown) => (k: string) =>
        k === key ? value : read(k);
      expect(listenFixFrom(but(undefined)), key).toEqual({});
      for (const bad of [0, 1.5, "4", null])
        expect(() => listenFixFrom(but(bad)), `${key} ${bad}`).toThrow();
    }
    // getSettings 는 optional 인 꼴만 행이 없어도 던지지 않는다
    for (const schema of Object.values(LISTEN_FIX_SCHEMAS))
      expect(schema).toBeInstanceOf(z.ZodOptional);
  });
});

/** 손으로 적은 일과 상태 기계의 기한을 시각 차례로 흘린다. */
function run(rule: EndRule, inputs: ListenInput[]) {
  let step: ListenStep = startListen(rule, speech, 0);
  const opened: number[] = [];
  let done: { outcome: ListenOutcome; at: number } | undefined;
  const take = (next: ListenStep, at: number) => {
    step = next;
    for (const effect of next.effects) {
      if (effect.type === "start-recognizer") opened.push(at);
      if (effect.type === "done") done = { outcome: effect.outcome, at };
    }
  };
  take(step, 0);
  const left = [...inputs];
  for (let guard = 0; done === undefined; guard += 1) {
    if (guard > 1000) throw new Error("끝나지 않는다");
    const head = left[0];
    const wake = step.wakeAt ?? Number.POSITIVE_INFINITY;
    if (head !== undefined && head.now <= wake) {
      left.shift();
      take(stepListen(step.state, head), head.now);
    } else take(stepListen(step.state, { type: "timer", now: wake }), wake);
  }
  return { ...done, opened };
}

const ruleAt = (level: number, settings = speech) =>
  endRuleFor({ area: "speaking", level, answer: "one-sentence" }, settings);
const press = (now: number): ListenInput => ({ type: "button", now });
const says = (now: number, text: string, recognizer = 1): ListenInput => ({
  type: "result",
  now,
  recognizer,
  text,
});
const audio = (now: number): ListenInput => ({
  type: "audio",
  now,
  recognizer: 1,
});

describe("단추로 끝낸 듣기(4단계부터)", () => {
  it("인식이 아무 답도 하지 않으면 다시 열지 않고 누름 뒤 3초 안에 '결과 없음'으로 끝난다. 3단계는 지금처럼 다시 연다", () => {
    const at = 5000;
    const fixed = run(ruleAt(FROM), [press(at)]);
    expect(fixed.opened).toEqual([0]);
    expect(fixed.at).toBe(at + END_WAIT);
    expect(fixed.outcome).toEqual({ kind: "no-result", unanswered: at });
    const old = run(ruleAt(FROM - 1), [press(at)]);
    expect(old.opened).toHaveLength(2);
    expect(old.at).toBeGreaterThan(at + END_WAIT * 2);
    expect(old).toEqual(run(ruleAt(FROM - 1, before), [press(at)]));
  });

  it("누름 뒤에 늦게 온 결과를 살린다: 끝 알림이 오면 그때, 오지 않으면 3초에 그 글로 끝난다", () => {
    const late = [press(2000), says(3500, "I like"), says(4200, "I like red")];
    const cut = run(ruleAt(FROM), late);
    expect(cut.at).toBe(2000 + END_WAIT);
    expect(cut.outcome).toMatchObject({
      kind: "result",
      text: "I like red",
      endedBy: "stall-after-stop",
    });
    const ended = run(ruleAt(FROM), [
      ...late,
      { type: "end", now: 4300, recognizer: 1 },
    ]);
    expect(ended.at).toBe(4300);
    expect(ended.outcome).toMatchObject({
      kind: "result",
      text: "I like red",
      endedBy: "button",
    });
  });

  it("앱이 상한 · 조용함 · 끊어 듣기로 멈추는 중에 누른 때에도 다시 열지 않고 누름 뒤 3초 안에 끝난다", () => {
    const cap = speech.maxListenMs;
    const capped = run(ruleAt(FROM), [press(cap + 500)]);
    expect(capped.opened).toEqual([0]);
    expect(capped.at).toBe(cap + 500 + END_WAIT);
    const silence = speech.endSilenceMs["4-6"];
    const quiet = run(ruleAt(FROM), [
      says(1000, "yes"),
      press(1000 + silence + 500),
    ]);
    expect(quiet.opened).toEqual([0]);
    expect(quiet.at).toBe(1000 + silence + 500 + END_WAIT);
    expect(quiet.outcome).toMatchObject({ kind: "result", text: "yes" });
    const long = endRuleFor(
      { area: "speaking", level: 6, answer: "multi-sentence", capSeconds: 40 },
      speech,
    );
    const chunk = run(long, [press(cap + 500)]);
    expect(chunk.opened).toEqual([0]);
    expect(chunk.at).toBe(cap + 500 + END_WAIT);
  });

  it("여러 번 눌러도 첫 누름부터 재고, 어느 때 눌러도 3초를 넘기지 않으며 누른 뒤 새 인식을 열지 않는다", () => {
    expect(run(ruleAt(FROM), [press(1000), press(3500)]).at).toBe(
      1000 + END_WAIT,
    );
    for (let at = 0; at < speech.maxListenMs + END_WAIT; at += 250)
      for (const extra of [[], [audio(8)], [says(100, "a")]]) {
        const inputs = [...extra, press(at)].sort((a, b) => a.now - b.now);
        const out = run(ruleAt(FROM), inputs);
        if (out.at < at) continue;
        expect(out.at, String(at)).toBeLessThanOrEqual(at + END_WAIT);
        expect(out.opened.every((o) => o <= at)).toBe(true);
      }
  });

  it("감시가 한 번 다시 연 뒤에 누르면, 기다린 길이는 다시 연 때가 아니라 듣기를 처음 연 때부터 잰다", () => {
    const at = speech.maxListenMs + speech.watchdogExtraMs + 1000;
    const out = run(ruleAt(FROM), [press(at)]);
    expect(out.opened).toHaveLength(2);
    expect(out.at).toBe(at + END_WAIT);
    expect(out.outcome).toEqual({ kind: "no-result", unanswered: at });
  });

  it("아이가 누르지 않은 듣기의 감시(한 번 다시 열기)는 그대로다", () => {
    const { firm: _firm, ...plain } = ruleAt(FROM);
    expect(run(ruleAt(FROM), [])).toEqual(run(plain, []));
    expect(run(ruleAt(FROM), []).opened).toHaveLength(2);
  });
});

describe("인식이 답하지 않은 듣기의 셈", () => {
  const button = speech.deafButtonMinMs;
  const facts = (unanswered: number) => ({
    outcome: { kind: "no-result", unanswered } as const,
    pressedAt: 90_000,
    sound: false,
  });
  it("마이크가 열렸다는 알림이 없어도 2초 넘게 기다렸다 누른 것이면 못 들은 듣기이고, 짧은 누름은 지금 규칙대로다", () => {
    for (const [ms, kind] of [
      [button + 1, "silent"],
      [button, "other"],
    ] as const) {
      expect(silenceKindOf(facts(ms), { buttonMinMs: button })).toBe(kind);
      const seen = { sound: false, text: false, button: true };
      expect(iosHeardOf(facts(ms).outcome, seen, button)).toBe(kind);
    }
  });
});
