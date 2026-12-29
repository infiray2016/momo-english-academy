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
  meaningRulesOf,
  meaningWordsFor,
} from "@/core/speaking/meaning";
import { homophoneGroupsFor } from "@/core/speech/homophones";
import { normalizeForMatch } from "@/core/speech/match-rate";
import { TEST_SETTINGS } from "../fixtures/settings";
import {
  NAMED_SUBJECT_ANSWERS,
  NEGATION_ANSWERS,
  PREPOSITION_ANSWERS,
  SAME_SOUND_ANSWERS,
  SPEAKING_4_1_ANSWERS,
  STORY_MODIFIER_ANSWERS,
  TWIN_SOUND_ANSWERS,
} from "../fixtures/speaking-4-1-answers";

const SEED = resolve(__dirname, "../../seed");
const read = (path: string) =>
  JSON.parse(readFileSync(join(SEED, path), "utf8"));
const vocab: (MeaningWord & { meaningKo: string })[] = read("vocab.json").vocab;
/** 새 규칙이 걸리는 단계(이 파일의 답 표 수업)와 처음 규칙의 단계. */
const LEVEL = 4;
const LOW_LEVEL = 3;
const rules = meaningRulesOf(LEVEL);
const homophones = homophoneGroupsFor(read("lists/homophones.json"), LEVEL);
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
      judgeSpeakingQuestion(item, heard, {
        level: LEVEL,
        pass,
        homophones,
        words,
      }).final;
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
      judgeSpeakingQuestion(item, heard, {
        level: LEVEL,
        pass,
        homophones,
        words: table,
      }).final;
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

describe("소리가 같은 낱말 · 빠뜨리거나 바꾼 자리 말 · 사람을 넣은 답", () => {
  for (const c of [
    ...SAME_SOUND_ANSWERS,
    ...TWIN_SOUND_ANSWERS,
    ...PREPOSITION_ANSWERS,
    ...NAMED_SUBJECT_ANSWERS,
  ]) {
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
    // 혼자 질문은 AI 가 맞음이라 해도 앱이 다시로 바꾸는지가 문제라 AI 판정을 맞음으로 둔다
    const final = (heard: string, table: readonly MeaningWord[]) =>
      judgeSpeakingQuestion(
        item,
        heard,
        { level: LEVEL, pass, homophones, words: table },
        "correct",
      ).final;
    it.each(c.right)(`${c.question} 맞음: %s`, (heard) => {
      expect(final(heard, words)).toBe("correct");
      expect(final(heard, vocab)).toBe("correct");
    });
    it.each(c.wrong)(`${c.question} 다시: %s`, (heard) => {
      expect(final(heard, words)).toBe("retry");
      expect(final(heard, vocab)).toBe("retry");
    });
  }

  it("예 · 아니요 질문: 4단계는 to 를 빠뜨려도 맞고 3단계는 처음 규칙대로 다시다. 4단계는 know 를 no 로 세지 않되 답 첫머리의 no 는 방향이다", () => {
    const check = (
      question: string,
      modelAnswer: string,
      answer: string,
      level = LEVEL,
    ) =>
      checkMeaning({
        rules: meaningRulesOf(level),
        question,
        modelAnswer,
        answer,
        words: vocab,
        homophones: homophoneGroupsFor(read("lists/homophones.json"), level),
      });
    const go = "Do Dan and Tess go home?";
    const lake = "No, they go to the lake.";
    expect(check(go, lake, "No, they go the lake.")).toBe("ok");
    expect(check(go, lake, "No, they go the lake.", LOW_LEVEL)).toBe("key");
    expect(check(go, lake, "No, they go from the lake.")).toBe("key");
    expect(check(go, lake, "No, they go home.")).toBe("key");
    const know = "Do Dan and Tess know the song?";
    const yes = "Yes, they know the song.";
    expect(check(know, yes, "They know the song.")).toBe("ok");
    expect(check(know, yes, "No, they know the song.")).toBe("direction");
    expect(check(know, yes, "They do not know the song.")).toBe("negated");
    const wash = "Do Dan and Tess wash their cups?";
    const bike = "No, they wash their bike.";
    expect(
      check(wash, bike, "They don't wash their cups, they wash their bike."),
    ).toBe("ok");
  });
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
          rules,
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
        rules,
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
        rules,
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
        rules,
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
