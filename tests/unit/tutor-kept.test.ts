// 셈의 보관(perRun)은 inPack 을 한 번 부르는 동안만 쓴다. 같은 낱말과 같은 글이라도 수업이 다르면 셈이 다르므로, 번갈아 부르거나 겹쳐 불러도 다른 수업의 것이 나오지 않아야 한다.
// 수업 전체를 번갈아 돌리는 시험은 tutor-replay 에 있다.
import { describe, expect, it } from "vitest";
import { inPack, type LessonPack, perRun } from "@/core/tutor/reading/pack";
import {
  type CountRules,
  contentWords,
  heardIn,
  linesOf,
} from "@/core/tutor/reading/spots";
import { seedSource } from "../fixtures/tutor/engine/seed-lesson";

// 두 수업이 낱말 목록 객체 하나를 함께 써도 갈려야 한다
const { lesson: story, lexicon } = seedSource("six-story");
const { lesson: fact } = seedSource("six-fact");

/** 한 수업의 글에만 두루 나오는 낱말. 그 수업에서만 내용으로 세지 않는다. */
const onlyCommonIn = (own: LessonPack, other: LessonPack) =>
  [...own.common].filter((word) => !other.common.has(word));

const both = [...onlyCommonIn(story, fact), ...onlyCommonIn(fact, story)].join(
  " ",
);
/** 두 수업에 똑같이 놓인 다른 글. */
const placed = {
  title: "",
  sentences: [{ id: "s1", en: `${both}.`, ko: "같은 글" }],
  glossary: [],
};
const rules: CountRules = { isLineScoped: true, placed };
/** 글의 문장을 하나씩 읽은 말. */
const said = [...story.story.sentences, ...fact.story.sentences]
  .map((s) => s.en)
  .join("\n");
const countNow = () => ({
  words: [...contentWords(both, lexicon)],
  lines: linesOf(rules).map((l) => l.en),
  heard: heardIn(said, lexicon, { isAsk: false }, rules),
});

describe("셈의 보관", () => {
  it("같은 낱말과 같은 글을 수업마다 그 수업의 것으로 센다", () => {
    const alone = {
      story: inPack(story, countNow),
      fact: inPack(fact, countNow),
    };
    // 두 수업의 셈이 정말 다른 입력이다
    expect(alone.story.words).not.toEqual(alone.fact.words);
    expect(alone.story.lines).not.toEqual(alone.fact.lines);

    for (let i = 0; i < 2; i++) {
      expect(inPack(story, countNow)).toEqual(alone.story);
      expect(inPack(fact, countNow)).toEqual(alone.fact);
    }
    inPack(story, () => {
      expect(countNow()).toEqual(alone.story);
      expect(inPack(fact, countNow)).toEqual(alone.fact);
      expect(countNow()).toEqual(alone.story);
    });
  });

  it("같은 수업이라도 부를 때마다 새로 만들고, 부르는 동안에는 하나를 쓴다", async () => {
    const kept = perRun(() => ({ id: Symbol() }));
    const [one, two] = await Promise.all(
      [1, 2].map(() =>
        inPack(story, async () => {
          const first = kept();
          await Promise.resolve();
          expect(kept()).toBe(first);
          return first;
        }),
      ),
    );
    expect(one).not.toBe(two);
  });
});
