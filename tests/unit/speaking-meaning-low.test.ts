// 말하기 3단계 질문의 판정은 처음 규칙(커밋 133985f)의 결과 그대로다(13절 C285: 1~3단계의 판정 결과를 바꾸지 않는다).
// 답마다의 값은 133985f 의 judgeSpeakingQuestion 을 돌려 얻었다. 4단계 규칙을 고치다가 이 표가 달라지면 고친 쪽이 틀린 것이다.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SpeakingLessonSchema } from "@/core/seed/schema/lesson";
import { judgeSpeakingQuestion, questionTextsOf } from "@/core/speaking/judge";
import {
  type MeaningVerdict,
  type MeaningWord,
  meaningRulesOf,
  meaningWordsFor,
} from "@/core/speaking/meaning";
import { homophoneGroupsFor } from "@/core/speech/homophones";
import { TEST_SETTINGS } from "../fixtures/settings";

const SEED = resolve(__dirname, "../../seed");
const read = (path: string) =>
  JSON.parse(readFileSync(join(SEED, path), "utf8"));
const vocab: MeaningWord[] = read("vocab.json").vocab;
const LEVEL = 3;
const homophones = homophoneGroupsFor(read("lists/homophones.json"), LEVEL);
const pass = TEST_SETTINGS["speaking.answer_match_pass"].value;
const lesson = SpeakingLessonSchema.parse(
  read("lessons/speaking/3/1.json").lessons[0],
);
const narrow = meaningWordsFor(questionTextsOf(lesson), vocab, homophones);
const question = (en: string) => {
  const item = lesson.content.questions
    .flatMap((q) => (q.spare ? [q, q.spare] : [q]))
    .find((q) => q.en === en);
  if (!item) throw new Error(`질문 없음: ${en}`);
  return item;
};

/** 질문 → [답, 의미 검사 결과, AI 가 맞음이라 한 때의 최종 판정]. */
const PINNED: Record<
  string,
  readonly (readonly [string, MeaningVerdict, "correct" | "retry"])[]
> = {
  "Do Dan and Tess go home?": [
    ["No, they go to the lake.", "ok", "correct"],
    ["Know, they go to the lake.", "ok", "correct"],
    // 4단계부터 맞음으로 바뀐 답
    ["No, they go the lake.", "key", "retry"],
    ["They go the lake.", "key", "retry"],
    ["No, they go to the big lake.", "wrong_info", "retry"],
    ["No, they go to the lake now.", "wrong_info", "retry"],
    ["Um, no, they go to the lake.", "wrong_info", "retry"],
    // 어느 단계에서나 다시인 답
    ["No, they go from the lake.", "key", "retry"],
    ["Yes, they go to the lake.", "direction", "retry"],
  ],
  "Do Dan and Tess eat rice?": [
    ["No, they eat pizza.", "ok", "correct"],
    ["They do not eat rice. They eat pizza.", "ok", "correct"],
    ["Dan and Tess ate pizza.", "key", "retry"],
    ["They ate pizza.", "key", "retry"],
    ["No, they eat hot pizza.", "wrong_info", "retry"],
    ["Well, they eat pizza.", "wrong_info", "retry"],
    ["No, they eat pizza and rice.", "wrong_info", "retry"],
    ["They do not eat pizza.", "negated", "retry"],
  ],
};

describe("말하기 3단계 판정 고정(133985f)", () => {
  for (const [en, answers] of Object.entries(PINNED))
    it.each(answers)(`${en} %s → %s · %s`, (heard, meaning, final) => {
      for (const words of [narrow, vocab]) {
        const judge = judgeSpeakingQuestion(
          question(en),
          heard,
          { level: LEVEL, pass, homophones, words },
          "correct",
        );
        expect(judge.meaning).toBe(meaning);
        expect(judge.final).toBe(final);
      }
    });

  it("처음 규칙은 1~3단계 구간에만 걸린다", () => {
    expect([1, 2, 3].map(meaningRulesOf)).toEqual(["low", "low", "low"]);
    expect([4, 7, 12].map(meaningRulesOf)).toEqual(["full", "full", "full"]);
  });
});
