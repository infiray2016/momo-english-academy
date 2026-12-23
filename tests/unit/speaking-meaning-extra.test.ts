// 말하기 질문 의미 검사: 머뭇거리는 소리와 덧붙인 꾸밈말(C182 (1) · C187 의 덧붙인 정보 검사를 덜 까다롭게).
// 답 표는 tests/fixtures/speaking-4-1-answers.ts, 수업 · 낱말 품사 표 · 동음이의어는 저장소 시드다.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SpeakingLessonSchema } from "@/core/seed/schema/lesson";
import {
  type JudgeableQuestion,
  judgeSpeakingQuestion,
  questionTextsOf,
} from "@/core/speaking/judge";
import {
  checkMeaning,
  HESITATIONS,
  LEADING_HESITATION,
  type MeaningWord,
  meaningWordsFor,
} from "@/core/speaking/meaning";
import { normalizeForMatch } from "@/core/speech/match-rate";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  NEGATION_ANSWERS,
  SPEAKING_4_1_ANSWERS,
  STORY_MODIFIER_ANSWERS,
} from "../fixtures/speaking-4-1-answers";

const SEED = resolve(__dirname, "../../seed");
const read = (path: string) =>
  JSON.parse(readFileSync(join(SEED, path), "utf8"));
const vocab: (MeaningWord & { meaningKo: string })[] = read("vocab.json").vocab;
const homophones: string[][] = read("lists/homophones.json").groups;
const pass = TEST_SETTINGS["speaking.answer_match_pass"].value;

const lesson = SpeakingLessonSchema.parse(
  read("lessons/speaking/4/1.json").lessons[0],
);
const items: JudgeableQuestion[] = [
  ...(lesson.teach?.together ?? []).filter((t) => t.type === "question"),
  ...lesson.content.questions.flatMap((q) => (q.spare ? [q, q.spare] : [q])),
];
const narrow = meaningWordsFor(questionTextsOf(lesson), vocab, homophones);

describe("말하기 4단계 첫 수업 질문의 답 표", () => {
  it("수업의 질문 · 짝 · 같이 해 보기 전부에 답 표가 있다", () => {
    expect(SPEAKING_4_1_ANSWERS.map((c) => c.question).sort()).toEqual(
      items.map((i) => i.en).sort(),
    );
  });

  for (const c of SPEAKING_4_1_ANSWERS) {
    const item = items.find((i) => i.en === c.question);
    if (!item) continue;
    const final = (heard: string, words: readonly MeaningWord[]) =>
      judgeSpeakingQuestion(item, heard, { pass, homophones, words }).final;
    it.each(c.right)(`${c.question} 맞음: %s`, (heard) => {
      expect(final(heard, narrow)).toBe("correct");
      expect(final(heard, vocab)).toBe("correct");
    });
    it.each(c.wrong)(`${c.question} 다시: %s`, (heard) => {
      expect(final(heard, narrow)).toBe("retry");
      expect(final(heard, vocab)).toBe("retry");
    });
  }
});

describe("이야기 · 바른 답에 꾸밈말 · 때 · 부정이 있을 때", () => {
  for (const c of [...STORY_MODIFIER_ANSWERS, ...NEGATION_ANSWERS]) {
    const item: JudgeableQuestion = {
      en: c.question,
      storyEn: c.storyEn,
      modelAnswer: c.modelAnswer,
      accepted: [c.modelAnswer],
    };
    const words = meaningWordsFor(
      [c.storyEn, c.question, c.modelAnswer],
      vocab,
      homophones,
    );
    const final = (heard: string, table: readonly MeaningWord[]) =>
      judgeSpeakingQuestion(item, heard, { pass, homophones, words: table })
        .final;
    it.each(c.right)(`${c.storyEn} 맞음: %s`, (heard) => {
      expect(final(heard, words)).toBe("correct");
      expect(final(heard, vocab)).toBe("correct");
    });
    it.each(c.wrong)(`${c.storyEn} 다시: %s`, (heard) => {
      expect(final(heard, words)).toBe("retry");
      expect(final(heard, vocab)).toBe("retry");
    });
  }
});

describe("머뭇거리는 소리", () => {
  it("낱말로 가르치는 말(어휘 목록)과 겹치지 않는다 — oh 는 뜻 없는 기능어 행이고, well 은 답 첫머리에서만 뺀다", () => {
    const taught = new Map(
      vocab.flatMap((w) =>
        [w.word, ...w.forms].map((f) => [f.toLowerCase(), w.pos] as const),
      ),
    );
    const overlap = HESITATIONS.filter((h) => taught.has(h));
    expect(overlap).toEqual(["oh"]);
    expect(taught.get("oh")).toEqual(["function"]);
    expect(HESITATIONS).not.toContain(LEADING_HESITATION);
    expect(taught.get(LEADING_HESITATION)).toEqual(["adverb"]);
  });

  it("답이 머뭇거리는 소리뿐이면 바른 답에 핵심 낱말이 없어도 맞음이 아니다", () => {
    for (const answer of ["um", "uh, hmm", "Well, um."])
      expect(
        checkMeaning({
          question: "Do they?",
          modelAnswer: "Yes, they do.",
          answer,
          words: vocab,
          homophones,
        }),
        answer,
      ).toBe("key");
  });

  it("머뭇거리는 소리는 not 의 범위 · 방향을 바꾸지 않는다(3단계 꼴)", () => {
    const check = (answer: string) =>
      checkMeaning({
        question: "Do Dan and Tess drink juice?",
        modelAnswer: "No, they drink milk.",
        answer,
        words: vocab,
        homophones,
      });
    expect(check("Um, no, they, uh, drink milk.")).toBe("ok");
    expect(check("Um, yes, they drink milk.")).toBe("direction");
    expect(check("They do not um drink milk.")).toBe("negated");
    expect(check("They drink um juice and milk.")).toBe("wrong_info");
  });
});

describe("부정", () => {
  it("줄임말은 정규화 뒤 not 이 따로 선 꼴이다(곧은 · 굽은 따옴표 둘 다)", () => {
    const n = (text: string) => normalizeForMatch(text, homophones).join(" ");
    expect(n("doesn't")).toBe("does not");
    expect(n("doesn’t")).toBe("does not");
    expect(n("isn't")).toBe("is not");
    expect(n("don't")).toBe("do not");
    expect(n("can't")).toBe("can not");
  });

  it("'A 가 아니라 B' 로 맞게 말한 답은 뜻이 맞고, 뒤바꾼 답은 부정이다", () => {
    const check = (answer: string) =>
      checkMeaning({
        question: "What does the man drive?",
        modelAnswer: "He drives a bus.",
        answer,
        storyEn: "The man drives a bus. The girl drives a car.",
        words: vocab,
        homophones,
      });
    expect(check("he does not drive a car but a bus")).toBe("ok");
    expect(check("He doesn't drive a car, but a bus.")).toBe("ok");
    expect(check("he does not drive a bus but a car")).toBe("negated");
    expect(check("he does not drive a bus")).toBe("negated");
    expect(check("he drives a bus later")).toBe("wrong_info");
  });

  it("예 · 아니요 질문의 판정은 그대로다", () => {
    const check = (modelAnswer: string, answer: string) =>
      checkMeaning({
        question: "Do Dan and Tess drink juice?",
        modelAnswer,
        answer,
        words: vocab,
        homophones,
      });
    const no = "No, they drink milk.";
    expect(check(no, "They don't drink juice, they drink milk.")).toBe("ok");
    expect(check(no, "They drink milk, not juice.")).toBe("ok");
    expect(check(no, "They do not drink milk.")).toBe("negated");
    // 바른 답에 yes · no 가 없어도 do 로 묻는 질문이면 예 · 아니요 질문이다
    expect(check("They drink milk.", "Not juice. They drink milk.")).toBe("ok");
    expect(check("Yes, they drink juice.", "They do not drink juice.")).toBe(
      "negated",
    );
  });
});
