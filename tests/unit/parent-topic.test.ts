// 오늘의 대화 거리의 고르기(부모 화면 1차 묶음 나 — 정본 4절 · C11 · C41 · C184, AC-12g).
import { describe, expect, it } from "vitest";
import {
  isTopicLesson,
  phrasesOf,
  pickPhrases,
  topicWhenOf,
} from "@/core/parent/topic";

const word = (w: string, example = `I ${w}.`) => ({
  word: w,
  meaningKo: `${w} 뜻`,
  example,
});
const talk = (...words: string[]) => ({
  area: "talk" as const,
  content: { card: { todayWords: words.map((w) => word(w)) } },
});
const reading = (...models: string[]) => ({
  area: "reading" as const,
  content: { teach: { models: models.map((en) => ({ en, ko: `${en} 뜻` })) } },
});

const tutor = {
  area: "reading" as const,
  kind: "tutor" as const,
  content: {
    newWords: [
      { en: "hurry", ko: "서두르다" },
      { en: "oil", ko: "기름" },
    ],
    story: {
      sentences: [{ en: "The water boiled." }, { en: "He hurried home." }],
      glossary: [{ en: "hurry", ko: "서두르다", forms: ["hurried"] }],
    },
  },
};

describe("대화 거리", () => {
  it("AC-12g 회화 표현을 먼저 놓고 정한 수까지만 고르며, 예문과 뜻이 함께 있다", () => {
    const picked = pickPhrases([reading("He runs."), talk("jump", "swim")], 2);
    expect(picked).toEqual([
      { en: "jump", ko: "jump 뜻", example: "I jump." },
      { en: "swim", ko: "swim 뜻", example: "I swim." },
    ]);
    expect(
      pickPhrases([reading("He runs."), talk("jump")], 2).map((p) => p.en),
    ).toEqual(["jump", "He runs."]);
  });

  it("같은 영어는 한 번만 고른다", () => {
    expect(
      pickPhrases([talk("jump"), talk("jump", "swim")], 3).map((p) => p.en),
    ).toEqual(["jump", "swim"]);
  });

  it("보여 주기의 본보기가 없는 수업은 새 단어 미리보기에서 고르고, 빈 예문은 비운다", () => {
    expect(phrasesOf("reading", { preview: [word("milk", "")] })).toEqual([
      { en: "milk", ko: "milk 뜻", example: null },
    ]);
  });

  it("읽을 칸이 없는 수업은 표현을 내지 않는다", () => {
    expect(phrasesOf("talk", { card: {} })).toEqual([]);
    expect(phrasesOf("writing", null)).toEqual([]);
  });

  it("AC-12g 복습 · 다시 하기 · 평가는 대화 거리에 들지 않는다", () => {
    const kinds = (
      [
        "regular",
        "remedial",
        "practice",
        "untried",
        "retry",
        "review",
        "level_test",
        "placement",
      ] as const
    ).filter((kind) => isTopicLesson({ kind }));
    expect(kinds).toEqual(["regular", "remedial", "practice", "untried"]);
  });

  it("AC-R21 AI 읽기 수업은 새 낱말을 뜻과 함께 내고, 예문은 그 낱말(바뀐 꼴도)이 든 글의 첫 문장이다", () => {
    expect(isTopicLesson({ kind: "tutor" })).toBe(true);
    expect(phrasesOf("reading", tutor.content)).toEqual([
      { en: "hurry", ko: "서두르다", example: "He hurried home." },
      { en: "oil", ko: "기름", example: null },
    ]);
  });

  it("AC-R21 AI 읽기 수업의 것은 마지막이라 다른 수업의 차례와 개수를 바꾸지 않는다", () => {
    const others = [reading("He runs."), talk("jump")];
    const enOf = (max: number) =>
      pickPhrases([tutor, ...others], max).map((p) => p.en);
    expect(enOf(2)).toEqual(pickPhrases(others, 2).map((p) => p.en));
    expect(enOf(3)).toEqual(["jump", "He runs.", "hurry"]);
  });

  it("오늘의 것이 아니면, 지난 학습일이 어제여도 지난 것이다", () => {
    expect(topicWhenOf("2027-01-01", "2027-01-01")).toBe("today");
    expect(topicWhenOf("2026-12-31", "2027-01-01")).toBe("earlier");
    expect(topicWhenOf("2026-12-29", "2027-01-01")).toBe("earlier");
  });
});
