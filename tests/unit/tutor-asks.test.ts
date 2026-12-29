// 마친 뒤의 약속(13절 C333 · C334)에서 새 출력 칸 둘(isCheck · askExamples)을 읽는 법과, 읽기 확인의 폭을 본다. 모델을 부르지 않는다.
import { describe, expect, it } from "vitest";
import { TEXT_MAX } from "@/core/tutor/reading/input";
import {
  ASKS_MAX,
  ASKS_MIN,
  asksOf,
  parseLive,
  WIRE_LIVE,
} from "@/core/tutor/reading/live-schema";
import { checkRangeOf } from "@/core/tutor/reading/source";
import { inBasePack } from "../fixtures/tutor/engine/base-pack";
import { rulesWith } from "../fixtures/tutor/engine/seed-lesson";

inBasePack();

/** 새 칸이 생기기 전의 응답. */
const PAST = {
  say: [{ talkKo: "좋아요.", en: "", meaningKo: "" }],
  offers: [],
  read: { signal: "other", guessKo: "모름", confidence: "mid" },
  move: { nameKo: "방법", whyKo: "까닭" },
  help: "none",
  useMaterial: "",
  stage: {
    kind: "none",
    taskKo: "",
    story: { title: "", sentences: [], glossary: [] },
    bodyJson: "",
    category: "other",
    answerSentenceId: null,
  },
  point: { sentenceId: "", word: "" },
  done: false,
  kept: { decision: "none", whyKo: "" },
};
const readOf = (more: object) => {
  const read = parseLive(JSON.stringify({ ...PAST, ...more }));
  if (!read.ok) throw new Error(read.issues.join(" · "));
  const { isCheck, askExamples } = read.value;
  return { isCheck, askExamples, issues: read.issues };
};
const ASKS = [
  "He 는 언제 써요?",
  "왜 drinks 예요?",
  "이 글 한 번 더 읽어 줘요.",
];

describe("읽기 확인의 표시와 질문 예시", () => {
  it("API 에 보내는 규격의 맨 뒤에 차례대로 있다", () => {
    expect(Object.keys(WIRE_LIVE.shape).slice(-3)).toEqual([
      "kept",
      "isCheck",
      "askExamples",
    ]);
    const whole = { ...PAST, isCheck: true, askExamples: ASKS };
    expect(WIRE_LIVE.safeParse(whole).success).toBe(true);
    expect(WIRE_LIVE.safeParse(PAST).success).toBe(false);
  });

  it("맞게 온 것은 그대로 읽는다", () => {
    expect(readOf({ isCheck: true, askExamples: ASKS })).toEqual({
      isCheck: true,
      askExamples: ASKS,
      issues: [],
    });
    expect(readOf({ isCheck: false, askExamples: [] })).toEqual({
      isCheck: false,
      askExamples: [],
      issues: [],
    });
  });

  it("칸이 없는 지난 응답은 거짓과 빈 목록으로 읽고, 어긋난 것으로 적지 않는다", () => {
    expect(readOf({})).toEqual({ isCheck: false, askExamples: [], issues: [] });
  });

  it("어긋난 값은 응답을 버리지 않고 거짓과 빈 목록으로 읽으며, 칸마다 적는다", () => {
    for (const isCheck of ["true", 1, null]) {
      const read = readOf({ isCheck });
      expect(read.isCheck).toBe(false);
      expect(read.issues).toEqual([expect.stringContaining("(isCheck)")]);
    }
    for (const askExamples of ["왜요?", { 0: "왜요?" }, null]) {
      const read = readOf({ askExamples });
      expect(read.askExamples).toEqual([]);
      expect(read.issues).toEqual([expect.stringContaining("(askExamples)")]);
    }
    expect(readOf({ isCheck: "예", askExamples: 3 }).issues).toHaveLength(2);
  });

  it("질문 예시는 앞뒤 빈칸을 떼고, 글이 아닌 것 · 빈 글 · 겹치는 말 · 너무 긴 말을 뺀다", () => {
    const longest = "가".repeat(TEXT_MAX);
    const askExamples = [
      " 왜요? ",
      "",
      "  ",
      7,
      "왜요?",
      `${longest}가`,
      longest,
    ];
    const read = readOf({ askExamples });
    expect(read.askExamples).toEqual(["왜요?", longest]);
    expect(read.issues).toEqual([expect.stringContaining("(askExamples)")]);
  });

  it("다섯을 넘으면 앞의 다섯만 남기고 적는다. 셋보다 적은 것은 그대로 둔다", () => {
    expect([ASKS_MIN, ASKS_MAX]).toEqual([3, 5]);
    const six = ["하나", "둘", "셋", "넷", "다섯", "여섯"];
    const read = readOf({ askExamples: six });
    expect(read.askExamples).toEqual(six.slice(0, 5));
    expect(read.issues).toEqual([expect.stringContaining("(askExamples)")]);
    expect(readOf({ askExamples: six.slice(0, 5) }).issues).toEqual([]);
    expect(readOf({ askExamples: ["하나"] })).toMatchObject({
      askExamples: ["하나"],
      issues: [],
    });
    expect(asksOf(undefined)).toEqual([]);
  });
});

describe("읽기 확인의 폭", () => {
  it("기준 수에 둘을 더해 늘리되 7 을 넘지 않고, 줄이면 2 까지다", () => {
    expect(checkRangeOf(rulesWith({ checkBase: 3 }))).toEqual({
      base: 3,
      min: 2,
      max: 5,
    });
    expect(checkRangeOf(rulesWith({ checkBase: 5 }))).toEqual({
      base: 5,
      min: 2,
      max: 7,
    });
    expect(checkRangeOf(rulesWith({ checkBase: 7 }))).toEqual({
      base: 7,
      min: 2,
      max: 7,
    });
  });
});
