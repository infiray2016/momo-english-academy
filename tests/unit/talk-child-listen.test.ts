// 회화 아이 차례의 듣기 끝 처리(iPad '결과 없음' 고침 N1 · N3 · N4, 13절 C148 · 3.3 막힘 문단 · 7절 오류 · 말하기 버튼 행 · C23).
// N1: 같은 질문 말소리 없음 셈에는 no-speech 로 끝난 듣기만 든다(결과 없음은 들지 않음).
// N3: 듣는 동안 선생님 말 다시 듣기 · 답 듣기 ①②(선택지 소리 줄) · 힌트 문장 듣기 단추는 꺼진다(누르면 듣기가 안내 없이 끝나므로 —
// 회화 plan 묶음 12 가 옛 말풍선 시험을 새 꼴 말풍선 LessonToriBubble 로 옮김).
// N4: 결과 없음 · 오류로 끝난 듣기는 말을 멈춘 때 = 듣기 끝(끝 조용함을 빼지 않음).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  ChildTurn,
  type ChildTurnProps,
  koFailAfter,
  nospeechStepOf,
  silentListenOf,
  speechStoppedAt,
  turnVerdictOf,
} from "@/components/conversation/child-turn";
import { perceivedWaitOf } from "@/components/conversation/talk-frame";
import {
  LESSON_BUBBLE_START,
  type LessonBubbleContent,
  LessonToriBubble,
  lessonBubbleStep,
} from "@/components/conversation/tori";
import { OPEN_ALL_HINTS_FROM_DONT_KNOW } from "@/core/conversation/hints";
import {
  talkEndRuleFor,
  talkSpeechSettingsFrom,
} from "@/core/conversation/listen";
import type { ListenOutcome } from "@/core/speech/listen";
import { speechSettingsFrom } from "@/core/speech/listen";
import { withIosUnheard } from "@/core/tts/ios-voice";
import type { SpeechPort } from "@/lib/speech/types";
import { testSettingValues } from "../fixtures/settings";

vi.mock("client-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/server/actions/conversation", () => ({}));
vi.mock("@/server/actions/session", () => ({}));

const values = testSettingValues();
const read = (key: string) => values[key];
const speech = speechSettingsFrom(read);
const talkSpeech = talkSpeechSettingsFrom(read);
/** 1단계 대화 듣기 규칙(끝 조용함 speech.end_silence_seconds.talk.1-3). */
const RULE = talkEndRuleFor({ level: 1, mode: "dialogue" }, speech, talkSpeech);
const END_SILENCE_MS = RULE.endSilenceMs ?? 0;

const noSpeech: ListenOutcome = {
  kind: "error",
  code: "no-speech",
  group: "retry",
  partialText: "",
};
const heard: ListenOutcome = {
  kind: "result",
  text: "I'm good",
  pieces: ["I'm good"],
  endedBy: "silence",
  restarts: 0,
  watchdogRestarts: 0,
};

describe("N1 같은 질문 말소리 없음 셈(C148 · 3.3 막힘 문단)", () => {
  it("C148 회화 아이 차례의 말소리 없음 셈에는 no-speech 로 끝난 듣기만 들고 결과 없음 · 다른 오류는 들지 않는다", () => {
    expect(silentListenOf({ type: "error", code: "no-speech" })).toBe(true);
    expect(silentListenOf({ type: "no-result" })).toBe(false);
    expect(silentListenOf({ type: "error", code: "aborted" })).toBe(false);
    expect(silentListenOf({ type: "heard", text: "hi" })).toBe(false);
  });
});

describe("알아챈 무음은 '모름'으로 가지 않는다(13절 C292 (2))", () => {
  const LIMIT = values["talk.nospeech_dontknow_count"] as number;
  const silent = { type: "error", code: "no-speech" } as const;

  it("못 들은 듣기 표지가 있으면 몇 번이어도 셈이 오르지 않고, 표지 없는 말소리 없음은 지금처럼 문턱에서 '모름'으로 넘어간다", () => {
    let count = 0;
    for (let i = 0; i < LIMIT * 2; i += 1) {
      const step = nospeechStepOf(count, silent, true, LIMIT);
      expect(step).toEqual({ count: 0, move: false });
      count = step.count;
    }
    const moves: boolean[] = [];
    for (let i = 0; i < LIMIT; i += 1) {
      const step = nospeechStepOf(count, silent, false, LIMIT);
      moves.push(step.move);
      count = step.count;
    }
    expect(moves).toEqual([...Array(LIMIT - 1).fill(false), true]);
  });

  it("12-23 밤의 첫 턴 차례(긴 무음 · 227ms 누름)는 말소리 없음 하나뿐이라 '모름'에 닿지 않고, 결과 없음은 지금처럼 들지 않는다", () => {
    const first = nospeechStepOf(0, silent, true, LIMIT);
    expect(nospeechStepOf(first.count, silent, false, LIMIT)).toEqual({
      count: 1,
      move: false,
    });
    expect(nospeechStepOf(1, { type: "no-result" }, false, LIMIT)).toEqual({
      count: 1,
      move: false,
    });
  });
});

describe("못 들은 듣기는 아이의 실패 셈에 닿지 않는다(13절 C292 (2), 검토 I-3)", () => {
  const unheard = withIosUnheard(noSpeech, { n: 1 });
  const event = { type: "error", code: "no-speech" } as const;

  it("영어 차례: 표지가 있으면 틀의 실패 셈(onSpeech)을 부르지 않고 다시 말할 차례(retry)이며, 없으면 틀의 판정 그대로다", () => {
    const onSpeech = vi.fn(() => "skip" as const);
    expect(turnVerdictOf(unheard, event, onSpeech)).toBe("retry");
    expect(onSpeech).not.toHaveBeenCalled();
    expect(turnVerdictOf(noSpeech, event, onSpeech)).toBe("skip");
    expect(onSpeech).toHaveBeenCalledExactlyOnceWith(event);
  });

  it("한국어 물음: 표지가 있으면 몇 번이어도 실패 수가 오르지 않아 단추를 숨기지 않고, 없으면 지금처럼 문턱에서 숨긴다", () => {
    const hideAfter = values["talk.ko_ask_fail_hide_after"] as number;
    const run = (outcome: ListenOutcome) => {
      let step = { fails: 0, hide: false };
      for (let i = 0; i < hideAfter; i += 1)
        step = koFailAfter(step.fails, outcome, hideAfter);
      return step;
    };
    expect(run(unheard)).toEqual({ fails: 0, hide: false });
    expect(run(noSpeech)).toEqual({ fails: hideAfter, hide: true });
    expect(koFailAfter(1, unheard, hideAfter)).toEqual({
      fails: 1,
      hide: false,
    });
  });
});

describe("N4 말을 멈춘 때(C23 · NFR-8)", () => {
  it("AC-N8 말소리 없음 '모름' 뒤 체감 대기는 첫 문장 − 마지막 듣기 끝이고 들은 턴만 끝 조용함을 뺀다", () => {
    expect(END_SILENCE_MS).toBeGreaterThan(0);
    const doneAt = 20_000;
    const firstSentenceAt = 21_600;
    const stopped = speechStoppedAt(noSpeech, doneAt, RULE.endSilenceMs);
    expect(stopped).toBe(doneAt);
    expect(perceivedWaitOf(stopped, firstSentenceAt)).toBe(
      firstSentenceAt - doneAt,
    );
    expect(speechStoppedAt({ kind: "no-result" }, doneAt, END_SILENCE_MS)).toBe(
      doneAt,
    );
    expect(
      speechStoppedAt(
        { kind: "stalled", partialText: "" },
        doneAt,
        END_SILENCE_MS,
      ),
    ).toBe(doneAt);
    // 들은 턴은 그대로(듣기 끝 − 끝 조용함 — AC-N8 은 listen_end_seconds 로 뺀다)
    expect(speechStoppedAt(heard, doneAt, END_SILENCE_MS)).toBe(
      doneAt - END_SILENCE_MS,
    );
    expect(speechStoppedAt(heard, doneAt, undefined)).toBe(doneAt);
  });
});

describe("N3 듣는 동안 읽어 주기 단추(7절 말하기 버튼 행)", () => {
  const bubbleContent: LessonBubbleContent = {
    ...[
      { t: "s", en: "How are you?" } as const,
      {
        t: "sound",
        kind: "choices",
        answers: ["I'm good.", "I'm OK."],
      } as const,
    ].reduce(lessonBubbleStep, LESSON_BUBBLE_START),
    done: true,
  };
  const bubble = (listening: boolean) =>
    renderToStaticMarkup(
      createElement(LessonToriBubble, {
        content: bubbleContent,
        level: 1,
        englishName: "Momo",
        waiting: null,
        waitSeconds: values["ui.wait_hint_seconds"] as [number, number],
        listening,
        onReplay: () => {},
        onSound: () => {},
      }),
    );
  const disabledOf = (html: string, attr: string) => {
    const tags = html.match(new RegExp(`<button[^>]*${attr}[^>]*>`, "g")) ?? [];
    return tags.map((t) => / disabled=""/.test(t));
  };

  it("7절 말하기 버튼 행(분석 A2 · N3) 듣는 동안 토리 말 다시 듣기와 답 듣기 ①② 단추는 꺼지고 듣지 않을 때는 켜져 있다", () => {
    expect(disabledOf(bubble(true), "data-tori-bubble")).toEqual([true]);
    expect(disabledOf(bubble(true), "data-answer-listen")).toEqual([
      true,
      true,
    ]);
    expect(disabledOf(bubble(false), "data-tori-bubble")).toEqual([false]);
    expect(disabledOf(bubble(false), "data-answer-listen")).toEqual([
      false,
      false,
    ]);
  });

  it("7절 말하기 버튼 행(분석 A2 · N3) 듣지 않을 때 힌트 문장 듣기 단추는 켜져 있다(듣는 동안 꺼짐은 e2e)", () => {
    const port = {} as SpeechPort;
    const props: ChildTurnProps = {
      sessionId: "s",
      speech: port,
      level: 1,
      lowLevel: true,
      englishName: "Momo",
      hints: [{ kind: "sentence", text: "I'm good.", listen: true }],
      // 둘째 '모름'부터 모든 단이 열린 채(힌트 문장 듣기 단추가 보임)
      dontKnowCount: OPEN_ALL_HINTS_FROM_DONT_KNOW,
      heard: {},
      settings: {
        speech,
        talkSpeech,
        confirmSeconds: values["talk.confirm_seconds"] as number,
        hintReadMatch: values["talk.hint_read_match"] as number,
        nospeechDontknowCount: values["talk.nospeech_dontknow_count"] as number,
      },
      rate: speech.rate["1-3"],
      homophones: [],
      nudge: false,
      onNudgeShown: () => {},
      onSpeech: () => "heard",
      onListenStart: () => {},
      onHintListen: () => {},
      onListening: () => {},
      reveal: async () => undefined,
      onSend: () => {},
    };
    const html = renderToStaticMarkup(createElement(ChildTurn, props));
    expect(disabledOf(html, "data-hint-listen")).toEqual([false]);
  });
});
