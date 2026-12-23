// 단어 상자로 쓰는 문장 틀의 앱 판정(13절 C273): 맞고 틀림 · 고칠 곳 · 고친 말은 시드의 칸별 맞는 말로 앱이 정하고, AI 는 칭찬과 까닭만 맡는다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SAFE_LINE_KO } from "@/core/ai/calls/common";
import type { WritingCheckOutput } from "@/core/ai/calls/writing";
import { LessonFileSchema } from "@/core/seed/schema/lesson";
import { boxedCheckOf, FIX_LEFT_LINE_KO } from "@/core/writing/boxed";
import {
  applyFix,
  assembleSentence,
  frameBlanks,
  type GuidedFrame,
  isBoxedRight,
  spokenSentencesOf,
} from "@/core/writing/guided";

type Boxed = GuidedFrame & {
  wordBox: string[];
  answers: string[][];
  model: string;
  whyKo: string;
};

const file = LessonFileSchema.parse(
  JSON.parse(
    readFileSync(
      join(__dirname, "..", "..", "seed/lessons/writing/4/1.json"),
      "utf8",
    ),
  ),
);
const lesson = file.area === "writing" ? file.lessons[0] : undefined;
if (lesson?.content.shape !== "guided") throw new Error("4단계 수업 꼴");
const seeded = lesson.content.sentences.flatMap((s) =>
  s.spare ? [s, s.spare] : [s],
) as Boxed[];
const solo = lesson.content.sentences as Boxed[];

/** 검토자가 모두 넣어 본 틀 여섯(짝 1 은 상자를 고치기 전 — 보고 task-des-writing4 '직접 풀어 본 결과'의 120가지). */
const REVIEWED: Boxed[] = seeded.map((f) =>
  f.frame === "I ___ a great ___."
    ? {
        ...f,
        wordBox: ["driver", "am", "student", "is", "cook"],
        answers: [["am"], ["driver", "student", "cook"]],
      }
    : f,
);

/** 바른 문장(손으로 적음 — answers 에서 만들지 않는다). */
const RIGHT = new Set(
  [
    ["I am a good", "singer artist dancer"],
    ["My friend is a good", "dancer singer artist"],
    ["I am a great", "driver student cook friend"],
    ["My teacher is a great", "singer cook driver"],
  ]
    .flatMap(([head, words]) =>
      (words ?? "").split(" ").map((w) => `${head} ${w}.`),
    )
    .concat(
      ["dad", "teacher", "mom"].map((w) => `My ${w} is a good driver.`),
      ["friend", "aunt", "uncle"].map((w) => `My ${w} is a great artist.`),
    ),
);

/** 상자의 말을 빈칸마다 하나씩 넣는 모든 방법. */
function placements(f: Boxed): string[][] {
  const go = (left: string[], n: number): string[][] =>
    n === 0
      ? [[]]
      : left.flatMap((w, i) =>
          go(
            left.filter((_, j) => j !== i),
            n - 1,
          ).map((rest) => [w, ...rest]),
        );
  return go(f.wordBox, frameBlanks(f.frame));
}

const flat = (frames: Boxed[]) =>
  frames.flatMap((f) =>
    placements(f).map((words) => ({
      f,
      words,
      sentence: assembleSentence(f.frame, words),
    })),
  );
const BE = /\b(am|is)\b/g;
const swapBe = (s: string) => s.replace(BE, (w) => (w === "am" ? "is" : "am"));

describe("칸마다 맞는 말로 가르기", () => {
  it.each([
    ["검토 보고의 120가지", REVIEWED, [120, 18, 18, 84]],
    ["지금 시드(짝 1 의 상자를 고친 뒤)", seeded, [112, 17, 17, 78]],
  ] as const)(
    "%s: 바른 문장 · am 과 is 만 틀린 문장 · 다른 칸에 넣은 문장이 모두 맞게 갈린다",
    (_name, frames, counts) => {
      const all = flat([...frames]);
      const right = all.filter((c) => RIGHT.has(c.sentence));
      const beOnly = all.filter((c) => RIGHT.has(swapBe(c.sentence)));
      expect([
        all.length,
        right.length,
        beOnly.length,
        all.length - right.length - beOnly.length,
      ]).toEqual(counts);
      for (const c of all)
        expect([c.sentence, isBoxedRight(c.f, c.sentence)]).toEqual([
          c.sentence,
          RIGHT.has(c.sentence),
        ]);
    },
  );

  it("틀린 문장마다 고칠 곳 하나: 고르면 바른 문장이 되고, 다른 보기는 모두 틀린 문장이며, 아이가 넣은 말이 보기에 있다", () => {
    for (const { f, sentence } of flat([...REVIEWED, ...seeded])) {
      const { correct, fixes } = boxedCheckOf([f], [sentence]);
      if (RIGHT.has(sentence)) {
        expect([correct, fixes]).toEqual([[true], []]);
        continue;
      }
      expect(correct).toEqual([false]);
      const fix = fixes[0];
      if (!fix) throw new Error(`고칠 곳 없음: ${sentence}`);
      expect(RIGHT).toContain(applyFix(sentence, fix.original, fix.corrected));
      expect(fix.distractors).toContain(fix.original);
      expect(fix.distractors.length).toBeLessThanOrEqual(2);
      for (const d of fix.distractors)
        expect([d, RIGHT.has(applyFix(sentence, fix.original, d))]).toEqual([
          d,
          false,
        ]);
      expect(fix.reason).toBe(f.whyKo);
    }
  });

  const fixOf = (f: Boxed | undefined, sentence: string) =>
    f && boxedCheckOf([f], [sentence]).fixes[0];
  it("한 칸이 틀리면 그 칸만, 두 칸이 틀리면 두 칸을 한 번에 고치고 아이가 고른 말을 살린다", () => {
    expect(fixOf(solo[0], "I is a good singer.")).toMatchObject({
      original: "is",
      corrected: "am",
      distractors: ["is"],
    });
    expect(fixOf(solo[2], "My is mom a good driver.")).toMatchObject({
      original: "is mom",
      corrected: "mom is",
      distractors: ["is mom", "mom am"],
    });
    expect(fixOf(solo[0], "I singer a good am.")).toMatchObject({
      original: "singer a good am",
      corrected: "am a good singer",
      distractors: ["singer a good am", "is a good singer"],
    });
    expect(fixOf(solo[0], "I is a good am.")).toMatchObject({
      corrected: "am a good singer",
    });
  });

  it("고칠 말이 문장 앞쪽에 또 있으면 고칠 곳을 넓혀 엉뚱한 자리를 칠하지 않는다", () => {
    const f = {
      frame: "The ___ in my bag ___ in a box.",
      wordBox: ["cat", "in", "is"],
      answers: [["cat"], ["is"]],
      whyKo: "cat 뒤에 is 를 써요.",
    };
    const fix = boxedCheckOf([f], ["The cat in my bag in in a box."]).fixes[0];
    expect(
      applyFix(
        "The cat in my bag in in a box.",
        fix?.original ?? "",
        fix?.corrected ?? "",
      ),
    ).toBe("The cat in my bag is in a box.");
  });

  it("고칠 곳은 한 문장까지이고, 배우는 칸이 틀린 문장을 먼저 고른다", () => {
    const { correct, fixes } = boxedCheckOf(solo, [
      "I am a good is.",
      "My friend am a good artist.",
      "My mom am a good driver.",
    ]);
    expect(correct).toEqual([false, false, false]);
    expect(fixes.map((f) => f.sentenceIndex)).toEqual([1]);
  });
});

describe("따라 말할 문장도 앱이 다시 확인한다", () => {
  const submitted = [
    "I is a good singer.",
    "My friend is a good artist.",
    "My is mom a good driver.",
  ];
  it("고친 문장이 바를 때만 들려주고, 한 칸만 고친 문장은 뺀다", () => {
    const say = (now: string[]) =>
      spokenSentencesOf(submitted, now, [false, true, false], solo);
    expect(say(submitted)).toEqual(["My friend is a good artist."]);
    expect(say(["I am a good singer.", ...submitted.slice(1)])).toEqual([
      "I am a good singer.",
      "My friend is a good artist.",
    ]);
    expect(
      say([...submitted.slice(0, 2), "My mom mom a good driver."]),
    ).toEqual(["My friend is a good artist."]);
  });
});

describe("AI 의 칭찬과 까닭은 앱의 판정과 맞을 때만 쓴다", () => {
  const sentences = [
    "I am a good singer.",
    "My friend am a good artist.",
    "My mom is a good driver.",
  ];
  const agree: WritingCheckOutput = {
    praise: "singer 를 골라 나를 잘 소개했어요.",
    sentences: [true, false, true].map((correct, index) => ({
      index,
      correct,
    })),
    fixes: [
      {
        sentenceIndex: 1,
        original: "am",
        corrected: "is",
        distractors: ["am"],
        reason: "친구는 한 사람이라서 is 를 써요.",
      },
    ],
  };
  const words = (ai: WritingCheckOutput | undefined) => {
    const out = boxedCheckOf(solo, sentences, ai);
    expect(out.correct).toEqual([true, false, true]);
    expect(out.fixes).toHaveLength(1);
    expect(out.fixes[0]).toMatchObject({ original: "am", corrected: "is" });
    return [out.praise, out.fixes[0]?.reason];
  };
  const fix = agree.fixes[0];
  if (!fix) throw new Error("고칠 곳");
  const seedWords = [FIX_LEFT_LINE_KO, solo[1]?.whyKo];

  it("맞으면 그대로 쓴다", () => {
    expect(words(agree)).toEqual([agree.praise, fix.reason]);
  });
  it("AI 를 못 불렀으면 칭찬은 정해진 글, 까닭은 시드의 '왜'다", () => {
    expect(words(undefined)).toEqual(seedWords);
  });
  it.each([
    [
      "바른 문장을 틀렸다고 함",
      {
        ...agree,
        sentences: agree.sentences.map((s) => ({ ...s, correct: false })),
      },
    ],
    [
      "틀린 문장을 맞다고 함",
      {
        ...agree,
        sentences: agree.sentences.map((s) => ({ ...s, correct: true })),
        fixes: [],
      },
    ],
    ["다른 문장을 고침", { ...agree, fixes: [{ ...fix, sentenceIndex: 0 }] }],
    ["다른 말로 고침", { ...agree, fixes: [{ ...fix, corrected: "are" }] }],
  ])("%s: 둘 다 쓰지 않는다", (_name, ai) => {
    expect(words(ai)).toEqual(seedWords);
  });
  it("틀린 말을 칭찬하거나 모두 맞았다고 하면 칭찬만 바꾼다", () => {
    for (const praise of [
      "am 을 잘 골랐어요.",
      "세 문장이 모두 맞았어요!",
      "다 맞혔어요!",
      "빈칸에 모두 알맞은 말을 넣었어요!",
      "모두 올바르게 썼어요!",
      "빈칸마다 알맞은 말을 골랐어요.",
    ])
      expect(words({ ...agree, praise })).toEqual([
        FIX_LEFT_LINE_KO,
        fix.reason,
      ]);
  });
  it("바른 말은 없이 틀린 말만 든 까닭 · 빈 까닭은 시드의 '왜'로 바꾼다", () => {
    for (const reason of ["My friend 뒤에는 am 을 써요.", ""])
      expect(words({ ...agree, fixes: [{ ...fix, reason }] })).toEqual([
        agree.praise,
        solo[1]?.whyKo,
      ]);
  });
  it("모두 맞은 문장에 AI 가 고칠 곳을 주면 고칠 곳을 보이지 않고 칭찬도 쓰지 않는다", () => {
    const all = solo.map((s) => s.model);
    const out = boxedCheckOf(solo, all, {
      ...agree,
      sentences: all.map((_, index) => ({ index, correct: true })),
    });
    expect(out).toEqual({
      correct: [true, true, true],
      praise: SAFE_LINE_KO,
      fixes: [],
    });
  });
});
