// 쓰기 4~5 문장 틀 · 고칠 곳(plan-p11b 값 7 · 3.3 쓰기 4~5 행). 화면과 서버가 같은 함수로 문장을 만들고 고칠 곳 자리를 찾는다.
import { describe, expect, it } from "vitest";
import { INPUT_JSON_MAX, parseAttemptInput } from "@/core/session/attempt";
import {
  applyFix,
  assembleSentence,
  BLANK_TEXT_MAX,
  fixSpotOf,
  frameBlanks,
  frameFits,
  ownRepeatStopOf,
  settleFixes,
  spokenSentencesOf,
} from "@/core/writing/guided";
import {
  defaultSettings,
  referenceSet,
  writingLesson,
} from "../fixtures/seed/builders";

const sample = writingLesson(referenceSet(defaultSettings()), 4).lesson;

describe("쓰기 4~5 문장 틀", () => {
  it("문장 틀: 빈칸(밑줄 셋 이상) 수를 세고 채운 낱말로 온 문장을 만든다 — 견본 4단계 모범 문장과 같다", () => {
    expect(frameBlanks("I like the ___ and the ___.")).toBe(2);
    expect(frameBlanks("It is very _____.")).toBe(1);
    expect(frameBlanks("No blank here.")).toBe(0);
    expect(
      assembleSentence("I like the ___ and the ___.", ["cat", "dog"]),
    ).toBe("I like the cat and the dog.");
    // 덜 채운 빈칸은 빈 글 · 앞뒤 빈칸은 다듬는다
    expect(assembleSentence("We can ___ with Momo.", [" run "])).toBe(
      "We can run with Momo.",
    );
    if (sample.content.shape !== "guided") throw new Error("견본 꼴");
    for (const s of sample.content.sentences) {
      // 모범 문장의 빈칸 자리 낱말을 단어 상자 앞 낱말들로 채우면 모범 문장이 된다
      const words = (s.wordBox ?? []).slice(0, frameBlanks(s.frame));
      expect(assembleSentence(s.frame, words)).toBe(s.model);
    }
  });

  it("고칠 곳: 아이 문장에서 원문 자리를 대소문자 없이 찾고 바른 말로 바꾼다 — 없으면 바꾸지 않는다", () => {
    expect(fixSpotOf("He like apples.", "he like")).toBe(0);
    expect(fixSpotOf("I like apples.", "likes")).toBe(-1);
    expect(applyFix("He like apples.", "He like", "He likes")).toBe(
      "He likes apples.",
    );
    expect(applyFix("We can swim with Momo.", "SWIM", "run")).toBe(
      "We can run with Momo.",
    );
    expect(applyFix("I like apples.", "likes", "like")).toBe("I like apples.");
  });

  it("고칠 곳은 낱말 단위로 찾는다 — family 안의 am, This 안의 is 를 짚지 않는다", () => {
    const family = "My family am happy.";
    expect(fixSpotOf(family, "am")).toBe("My family ".length);
    expect(applyFix(family, "am", "is")).toBe("My family is happy.");
    expect(applyFix("This is right.", "is", "was")).toBe("This was right.");
    // 낱말 속에만 있으면 없음 · 줄임꼴의 앞부분도 낱말이 아니다
    expect(fixSpotOf("My name is Sam.", "am")).toBe(-1);
    expect(fixSpotOf("I'm a singer.", "I")).toBe(-1);
    // 원문 끝이 문장 부호여도 찾는다
    expect(applyFix("I am a singer.", "singer.", "dancer.")).toBe(
      "I am a dancer.",
    );
  });

  it("모범 문장이 틀 · 단어 상자와 맞는지: 상자의 말을 빈칸마다 하나씩 써서 만들 수 있어야 한다", () => {
    const box = ["singer", "is", "artist", "am", "dancer"];
    expect(frameFits("I ___ a good ___.", box, "I am a good singer.")).toBe(
      true,
    );
    expect(frameFits("I ___ a good ___.", box, "I am a good cook.")).toBe(
      false,
    );
    expect(frameFits("I ___ a good ___.", box, "I am a great singer.")).toBe(
      false,
    );
    // 같은 말은 상자에 있는 수만큼만 쓴다
    expect(frameFits("___ and ___", ["a", "b"], "a and a")).toBe(false);
    // 단어 상자가 없는 틀(5단계)은 틀만 본다
    expect(frameFits("I ___ a ___.", undefined, "I am a cook.")).toBe(true);
    expect(frameFits("I ___ a ___.", undefined, "I am a .")).toBe(false);
  });

  it("빈칸 글자 상한: 견본 문장 틀의 빈칸을 모두 상한만큼 채워도 쓰기 확인 시도 꼴 상한 안이다", () => {
    if (sample.content.shape !== "guided") throw new Error("견본 꼴");
    const full = "x".repeat(BLANK_TEXT_MAX);
    // 견본 문장을 두 번 이어 붙여(문장 · 빈칸 수 두 배) 실시드의 많은 쪽을 덮는다
    const frames = [...sample.content.sentences, ...sample.content.sentences];
    const sentences = frames.map((s) =>
      assembleSentence(
        s.frame,
        Array.from({ length: frameBlanks(s.frame) }, () => full),
      ),
    );
    const input = { v: 1, kind: "writing-guided", step: "final", sentences };
    expect(JSON.stringify(input).length).toBeLessThan(INPUT_JSON_MAX);
    expect(parseAttemptInput(input)).toBeDefined();
  });

  it("AI 가 판정하는 틀(5단계)의 고칠 곳은 고친 문장이 틀에 맞을 때만 받고, 버려도 AI 의 맞고 틀림은 그대로다", () => {
    const settle = (original: string, corrected: string, correct = false) =>
      settleFixes(
        {
          sentences: [{ index: 0, correct }],
          fixes: [{ sentenceIndex: 0, original, corrected }],
        },
        ["I like dog."],
        [{ frame: "I like ___." }],
      );
    expect(settle("dog", "dogs")).toEqual({
      sentences: [{ index: 0, correct: false }],
      fixes: [{ sentenceIndex: 0, original: "dog", corrected: "dogs" }],
    });
    // 틀의 글을 바꾸거나, 고칠 자리가 없거나, 고쳐도 그대로인 답은 버린다
    for (const [original, corrected] of [
      ["I like dog", "I love dogs"],
      ["cat", "cats"],
      ["dog", "dog"],
    ] as const)
      for (const correct of [true, false])
        expect(settle(original, corrected, correct)).toEqual({
          sentences: [{ index: 0, correct }],
          fixes: [],
        });
  });

  it("내 문장 듣고 따라 말하기: 맞은 문장과 고친 문장만 들려주고, 틀린 채 남은 문장은 뺀다", () => {
    const submitted = [
      "I am a good singer.",
      "My friend am a good artist.",
      "My mom am a good driver.",
    ];
    const now = submitted.map((s, i) => (i === 1 ? s.replace("am", "is") : s));
    expect(spokenSentencesOf(submitted, now, [true, false, false], [])).toEqual(
      ["I am a good singer.", "My friend is a good artist."],
    );
    // 고치지 않았으면 맞은 문장만, 모두 틀린 채면 빈 목록(활동을 건너뜀)
    expect(
      spokenSentencesOf(submitted, submitted, [true, false, false], []),
    ).toEqual(["I am a good singer."]);
    expect(
      spokenSentencesOf(submitted, submitted, [false, false, false], []),
    ).toEqual([]);
    // 판정이 없으면(AI 쉼 · 확인 실패) 낸 문장 그대로
    expect(spokenSentencesOf(submitted, submitted, undefined, [])).toEqual(
      submitted,
    );
  });

  it("내 문장 말하기: 마이크를 쓸 수 없음은 기기 상태를 남기고 이 활동만 건너뛰며 멈춤 · 말소리 없음은 건너뛰기만, 그 밖은 그대로다", () => {
    expect(ownRepeatStopOf("mic-unavailable")).toEqual({ markDevice: true });
    expect(ownRepeatStopOf("mic-stalled")).toEqual({ markDevice: false });
    expect(ownRepeatStopOf("speech-silent")).toEqual({ markDevice: false });
    for (const verdict of [
      "heard",
      "retry",
      "skip",
      "offline",
      "none",
    ] as const)
      expect(ownRepeatStopOf(verdict)).toBeUndefined();
  });
});
