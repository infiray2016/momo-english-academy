// 마친 뒤에 쓰는 재료(13절 C333): 답의 열쇠와 얽힘(LINKS), 오늘 글의 추가 문항, 새로운 짧은 이야기, 준비된 질문 예시. 모델을 부르지 않는다.
import { describe, expect, it } from "vitest";
import { lemmasOf, sentenceWords, tokenize } from "@/core/seed/text";
import { ASKS_MAX, ASKS_MIN, asksOf } from "@/core/tutor/reading/live-schema";
import { contentWords } from "@/core/tutor/reading/spots";
import { ANSWER_IN, MATERIALS } from "../fixtures/tutor/engine/base-material";
import { inBasePack, loadLiveSource } from "../fixtures/tutor/engine/base-pack";
import {
  ANSWER_CUES,
  ASK_CARDS_KO,
  FIND_DEMANDS,
  LINKS,
  MORE_ITEMS,
  NEW_STORIES,
  PRACTICE,
  SHELF_ITEMS,
} from "../fixtures/tutor/engine/base-practice";
import { type Prepared, STORY } from "../fixtures/tutor/engine/past-material";
import { systemFor } from "../fixtures/tutor/engine/seed-lesson";

inBasePack();

const source = loadLiveSource();
const { lexicon } = source;
const itemOf = (id: string) => SHELF_ITEMS.find((m) => m.id === id) as Prepared;
const linkOf = (id: string) => {
  const own = LINKS[id];
  if (!own) throw new Error(`열쇠가 없는 문항: ${id}`);
  return own;
};
const idsOf = (story: string, use?: string) =>
  Object.keys(LINKS).filter(
    (id) =>
      linkOf(id).story === story &&
      (use === undefined || linkOf(id).use === use),
  );
const keysOf = (ids: readonly string[]) =>
  new Set(ids.map((id) => linkOf(id).answerKey));
/** 이미 놓인 문항이 있을 때 더 낼 수 있는 문항: 놓이지 않았고, 답이 같지 않고, 답이 알려지지 않은 것. */
const leftOf = (ids: readonly string[], placed: readonly string[]) => {
  const known = new Set(
    placed.flatMap((id) => [linkOf(id).answerKey, ...linkOf(id).tells]),
  );
  return ids.filter(
    (id) => !placed.includes(id) && !known.has(linkOf(id).answerKey),
  );
};
/** 어떤 차례로 골라도 낼 수 있는 가장 적은 수. 남은 것이 같으면 뒤의 수도 같으므로 한 번만 센다. */
const fewestOf = (
  ids: readonly string[],
  placed: readonly string[],
  seen = new Map<string, number>(),
): number => {
  const left = leftOf(ids, placed);
  const known = seen.get(left.join());
  if (known !== undefined) return known;
  const fewest =
    left.length === 0
      ? 0
      : 1 +
        Math.min(...left.map((id) => fewestOf(left, [...placed, id], seen)));
  seen.set(left.join(), fewest);
  return fewest;
};
/** 답의 열쇠가 서로 다른 것만 하나씩 고르는 모든 길. */
const waysOf = (ids: readonly string[]): string[][] =>
  [...keysOf(ids)].reduce<string[][]>(
    (ways, key) =>
      ways.flatMap((way) =>
        ids
          .filter((id) => linkOf(id).answerKey === key)
          .map((id) => [...way, id]),
      ),
    [[]],
  );

/** 문항이 묻는 글과 보기. 함께 놓이는 새 문장(m8 · m9)도 아이에게 보인다. */
const shownOf = (id: string) => {
  const { stage } = itemOf(id);
  if (stage.kind === "write") return "";
  const own = linkOf(id).story === "main" ? stage.story : null;
  return [
    itemOf(id).shownKo,
    stage.find?.questionKo,
    stage.choose?.stemKo,
    ...(stage.choose?.options ?? []),
    ...(own?.sentences ?? []).flatMap(({ en, ko }) => [en, ko]),
  ]
    .filter(Boolean)
    .join("\n");
};
/** 답의 열쇠마다, 아이가 읽으면 그 답을 알게 되는 말. LINKS 와 따로 적어 서로 견준다. */
const TOLD_BY: Readonly<Record<string, RegExp>> = {
  "main-bus": /버스|\bbus\b/,
  "main-milk": /우유|\bmilk\b/,
  "main-cat-bed": /고양이가 자는|침대에서/,
  "main-egg": /달걀|\begg\b/,
  "main-diligent": /부지런|늦지 않/,
  "main-writer": /글을 쓴 아이도|주스를 마셔|\bI drink\b/,
  "main-bed-owner": /형 침대|\bhis bed\b/,
  "main-new-bus": /일찍 버스를/,
  "main-new-cat": /고양이는 우유를|\bcat drinks\b/,
  "main-not-late": /늦지 않|일찍 도착|\barrives\b/,
  "main-both": /무언가를 마셔/,
  "n1-evening": /저녁|\bevening\b/,
  "n1-sing": /노래|\bsings\b/,
  "n1-floor": /바닥|\bfloor\b/,
  "n1-smiler": /아빠가 웃|아빠는 .*웃|\bdad smiles\b/,
  "n2-frog": /개구리|\bfrog\b/,
  "n2-finder": /할머니가 .*발견|\bgrandmother finds\b/,
  "n2-picture": /그림|\bpicture\b/,
  "n2-garden": /정원|\bgarden\b/,
};

describe("답의 열쇠와 얽힘", () => {
  it("고르기와 찾기인 준비된 문항에는 모두 열쇠가 있고, 그 밖의 활동에는 없다", () => {
    const asks = SHELF_ITEMS.filter(({ stage }) =>
      ["choose", "find"].includes(stage.kind),
    ).map(({ id }) => id);
    expect(Object.keys(LINKS).sort()).toEqual(asks.sort());
    expect(new Set(SHELF_ITEMS.map(({ id }) => id)).size).toBe(
      SHELF_ITEMS.length,
    );
  });

  it("오늘 글의 확인 물음은 답이 일곱 가지 이상이고 세 갈래가 모두 있다", () => {
    const checks = idsOf("main", "check");
    expect(keysOf(checks).size).toBeGreaterThanOrEqual(7);
    expect(new Set(checks.map((id) => linkOf(id).kind))).toEqual(
      new Set(["info", "content", "relation"]),
    );
    for (const id of checks)
      expect(itemOf(id).whenKo, id).toContain("읽기 확인");
    for (const id of idsOf("main", "more"))
      expect(itemOf(id).whenKo, id).toContain("더 풀기");
  });

  it("확인에 일곱을 어떻게 골라 써도 추가 문항이 두 묶음만큼 남고, 어떤 차례로 내도 줄지 않는다", () => {
    const need = PRACTICE.size * PRACTICE.sets;
    const checks = idsOf("main", "check");
    const more = idsOf("main", "more");
    for (const key of keysOf(more)) expect(keysOf(checks)).not.toContain(key);
    const ways = waysOf(checks);
    expect(ways.length).toBeGreaterThan(1);
    for (const way of ways)
      expect(fewestOf(more, way), way.join()).toBeGreaterThanOrEqual(need);
  });

  it("기본 3문제를 어떻게 골라 써도 오늘 글에서 두 묶음을 낼 수 있다", () => {
    const main = idsOf("main");
    const checks = idsOf("main", "check");
    for (const a of checks)
      for (const b of leftOf(checks, [a]))
        for (const c of leftOf(checks, [a, b]))
          expect(
            fewestOf(main, [a, b, c]),
            [a, b, c].join(),
          ).toBeGreaterThanOrEqual(PRACTICE.size * PRACTICE.sets);
  });

  it("tells 는 물음과 보기와 새 문장에 실제로 보이는 답과 같다", () => {
    for (const [id, { story, answerKey, tells }] of Object.entries(LINKS)) {
      const others = [...keysOf(idsOf(story))].filter((k) => k !== answerKey);
      const seen = others.filter((key) => TOLD_BY[key]?.test(shownOf(id)));
      expect([...tells].sort(), id).toEqual(seen.sort());
    }
  });

  it("다른 고르기의 답이 글자 그대로 보이면 tells 에 적혀 있다(사람을 묻는 답은 이름이 보여도 답이 아니다)", () => {
    const WHO = ["우리 형", "우리 고양이"];
    for (const [id, { story, answerKey, tells }] of Object.entries(LINKS))
      for (const other of idsOf(story)) {
        const { stage } = itemOf(other);
        const answer =
          stage.kind === "choose" ? (stage.choose?.answer ?? "") : "";
        const key = linkOf(other).answerKey;
        if (answer === "" || WHO.includes(answer) || key === answerKey)
          continue;
        if (shownOf(id).includes(answer))
          expect(tells, `${id} → ${other}`).toContain(key);
      }
  });
});

describe("문항의 꼴", () => {
  const added = [
    ...MATERIALS.filter(({ id }) => ["m24", "m25"].includes(id)),
    ...MORE_ITEMS,
    ...NEW_STORIES.flatMap(({ items }) => items),
  ];

  it.each(added.map((item) => [item.id, item] as const))(
    "%s: 고르기나 찾기이고, 답이 하나이며, 물음과 보기가 우리말 해요체다",
    (id, { stage, category }) => {
      expect(category).toBe("comprehension");
      if (stage.kind === "write") throw new Error(id);
      if (stage.kind === "find") {
        const lines = stage.story ?? STORY;
        expect(
          lines.sentences.filter((s) => s.id === stage.find?.answerId),
        ).toHaveLength(1);
        expect(stage.find?.questionKo).toMatch(/찾아 눌러요\.$/);
        expect(stage.find?.questionKo).not.toMatch(/[A-Za-z]/);
        return;
      }
      const {
        stemEn,
        stemKo = "",
        options = [],
        answer = "",
      } = stage.choose ?? {};
      expect(stage.kind).toBe("choose");
      expect(stemEn).toBeNull();
      expect(stemKo).toMatch(/요\?$/);
      expect([stemKo, ...options].join()).not.toMatch(/[A-Za-z]/);
      expect(options).toHaveLength(3);
      expect(new Set(options).size).toBe(3);
      expect(options).toContain(answer);
      // 답이 한 글자이면 선생님이 그 말만 해도 답이 보인 것으로 세어진다(task144 I1)
      expect(answer.length).toBeGreaterThan(1);
      const sizes = options.map((o) => o.length);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(3);
    },
  );

  it("고르기의 답이 한자리에 몰리지 않는다", () => {
    const placesOf = (ids: readonly string[]) =>
      ids.flatMap((id) => {
        const { stage } = itemOf(id);
        return stage.kind === "choose" && stage.choose
          ? [stage.choose.options.indexOf(stage.choose.answer)]
          : [];
      });
    for (const ids of [idsOf("main", "check"), Object.keys(LINKS)]) {
      const places = placesOf(ids);
      for (const at of [0, 1, 2]) {
        const count = places.filter((p) => p === at).length;
        expect(count).toBeGreaterThan(0);
        expect(count * 2).toBeLessThanOrEqual(places.length);
      }
    }
    for (const { items } of NEW_STORIES)
      expect(new Set(placesOf(items.map(({ id }) => id))).size).toBe(3);
    // 가리키는 사람을 묻는 문항의 답은 편마다 자리가 다르다
    expect(new Set(placesOf(["n1d", "n2d"])).size).toBe(2);
  });

  it("오늘 글의 추가 문항은 답 문장이 적혀 있고, 수업을 여는 글에는 추가 문항도 새 글도 실리지 않는다", () => {
    const ids = STORY.sentences.map(({ id }) => id);
    for (const { id, stage } of MORE_ITEMS) {
      expect(ids).toEqual(expect.arrayContaining([...(ANSWER_IN[id] ?? [])]));
      expect(ANSWER_IN[id]?.length, id).toBeGreaterThan(0);
      // 제 글이 없어 책상의 오늘 글이 함께 놓인다
      expect(stage.kind !== "write" && stage.story, id).toBeNull();
    }
    for (const { id } of [
      ...MORE_ITEMS,
      ...NEW_STORIES.flatMap(({ paper, items }) => [paper, ...items]),
    ])
      expect(source.startText).not.toContain(`"id":"${id}"`);
    for (const { paper } of NEW_STORIES)
      if (paper.stage.kind !== "write")
        expect(source.startText).not.toContain(paper.stage.story?.title);
  });
});

describe.each(NEW_STORIES.map((s) => [s.id, s] as const))(
  "새로운 짧은 이야기 %s",
  (id, { aboutKo, paper, items }) => {
    const story = paper.stage.kind === "write" ? null : paper.stage.story;
    if (!story) throw new Error(id);
    const lines = story.sentences;

    it("네 문장 안팎이고 id 가 s1 부터이며, 한 문장이 이 단계의 길이를 넘지 않는다", () => {
      expect(paper).toMatchObject({ id, category: "other" });
      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(lines.length).toBeLessThanOrEqual(5);
      expect(lines.map((s) => s.id)).toEqual(lines.map((_, i) => `s${i + 1}`));
      const max = Number(
        /영어 한 문장은 (\d+)낱말/.exec(systemFor(source))?.[1],
      );
      expect(max).toBeGreaterThan(0);
      for (const { en, ko } of lines) {
        expect(sentenceWords(en), en).toBeLessThanOrEqual(max);
        expect(ko).toMatch(/요\.$/);
      }
    });

    it("이 단원과 앞 단계의 낱말만 쓰고, 낱말 뜻은 글에 나온 말의 것이다", () => {
      const unknown = [story.title, ...lines.map((s) => s.en)].flatMap((en) =>
        lemmasOf(tokenize(en), lexicon)
          .filter(({ parts }) => parts.some((p) => p.ids.length === 0))
          .map(({ surface }) => surface),
      );
      expect(unknown).toEqual([]);
      const used = contentWords(lines.map((s) => s.en).join("\n"), lexicon);
      for (const { en, ko } of story.glossary) {
        expect(ko).not.toBe("");
        const own = contentWords(en, lexicon);
        for (const word of own) expect(used, en).toContain(word);
      }
    });

    it("하는 이는 I 와 다른 한 사람이고, 아직 보지 않은 꼴이 없다", () => {
      const all = lines.map((s) => s.en).join(" ");
      expect(all).toMatch(/\bI\b/);
      expect(all).toMatch(/\b(He|She)\b/);
      expect(all).not.toMatch(/\bHe\b.*\bShe\b|\bShe\b.*\bHe\b/);
      expect(all).not.toMatch(
        /\b(has|does|goes|we|they|\w+(?:sh|ch|x|ss)es|\w+[^aeiou]ies)\b/i,
      );
    });

    it("오늘 글과 문장도 내용 낱말도 겹치지 않는다", () => {
      const main = contentWords(
        STORY.sentences.map((s) => s.en).join("\n"),
        lexicon,
      );
      const own = contentWords(lines.map((s) => s.en).join("\n"), lexicon);
      expect([...own].filter((word) => main.has(word))).toEqual([]);
      const bare = (en: string) => en.toLowerCase().replace(/[^a-z ]/g, "");
      for (const a of lines)
        for (const b of STORY.sentences) {
          expect(bare(a.en)).not.toContain(bare(b.en));
          expect(bare(b.en)).not.toContain(bare(a.en));
        }
    });

    it("문항은 한 묶음보다 많고, 제 글과 답 문장이 채워져 있으며, 답이 서로 다르다. 답 문장이 같은 문항은 서로 답을 알려 주어 함께 나오지 않는다", () => {
      expect(items.length).toBeGreaterThan(PRACTICE.size);
      for (const a of items)
        for (const b of items)
          if (a !== b && a.answerLineId === b.answerLineId)
            expect(linkOf(a.id).tells, `${a.id} → ${b.id}`).toContain(
              linkOf(b.id).answerKey,
            );
      const ids = items.map((i) => i.id);
      // 어느 차례로 내도 한 묶음을 채우고, 그 답 문장은 서로 다르다
      expect(fewestOf(ids, [])).toBeGreaterThanOrEqual(PRACTICE.size);
      expect(keysOf(items.map((i) => i.id)).size).toBe(items.length);
      expect(
        new Set(items.map((i) => linkOf(i.id).kind)).size,
      ).toBeGreaterThanOrEqual(2);
      for (const item of items) {
        expect(linkOf(item.id)).toMatchObject({ story: id, use: "more" });
        // 오늘 글의 문장 id 만 다루는 표에는 넣지 않는다
        expect(ANSWER_IN[item.id]).toBeUndefined();
        expect(lines.map((s) => s.id)).toContain(item.answerLineId);
        const { stage } = item;
        if (stage.kind === "write") throw new Error(item.id);
        expect(stage.story).toEqual(story);
        if (stage.kind === "find")
          expect(stage.find?.answerId).toBe(item.answerLineId);
      }
    });

    it("제목과 소개가 문항의 답을 알려 주지 않는다", () => {
      for (const { id: item } of items)
        expect(`${story.title}\n${aboutKo}`, item).not.toMatch(
          TOLD_BY[linkOf(item).answerKey] ?? /./,
        );
    });
  },
);

describe("새 글의 문항마다의 답의 단서", () => {
  const all = NEW_STORIES.flatMap(({ paper, items }) =>
    items.map((item) => ({ paper, item, items })),
  );
  const cueOf = (id: string) => ANSWER_CUES[id] ?? /^$/;

  it("새 글의 문항에만 모두 있고, 답 문장의 뜻에는 들어 있다", () => {
    expect(Object.keys(ANSWER_CUES).sort()).toEqual(
      all.map(({ item }) => item.id).sort(),
    );
    for (const { paper, item } of all) {
      const story = paper.stage.kind === "write" ? null : paper.stage.story;
      const line = story?.sentences.find((s) => s.id === item.answerLineId);
      expect(line?.ko, item.id).toMatch(cueOf(item.id));
    }
  });

  it("제 물음에는 들어 있지 않고, 다른 문항의 물음과 보기에는 tells 에 적은 만큼만 들어 있다", () => {
    for (const { item, items } of all) {
      const { stage } = item;
      if (stage.kind === "write") throw new Error(item.id);
      const asked = stage.find?.questionKo ?? stage.choose?.stemKo;
      expect(asked, item.id).not.toMatch(cueOf(item.id));
      for (const { id } of items)
        if (id !== item.id)
          expect(cueOf(item.id).test(shownOf(id)), `${id} → ${item.id}`).toBe(
            linkOf(id).tells.includes(linkOf(item.id).answerKey),
          );
    }
  });

  it("준비된 문장 찾기에는 모두 요구 수준이 있다", () => {
    expect(Object.keys(FIND_DEMANDS).sort()).toEqual(
      SHELF_ITEMS.filter(({ stage }) => stage.kind === "find")
        .map(({ id }) => id)
        .sort(),
    );
  });
});

describe("준비된 질문 예시", () => {
  it("여덟이고 겹치지 않으며, 보낼 수 있는 글이고, 다섯을 보낸 뒤에도 카드 셋을 채운다", () => {
    expect(ASK_CARDS_KO).toHaveLength(8);
    expect(new Set(ASK_CARDS_KO).size).toBe(8);
    expect(ASK_CARDS_KO.length - ASKS_MAX).toBeGreaterThanOrEqual(ASKS_MIN);
    for (const card of ASK_CARDS_KO) {
      expect(asksOf([card])).toEqual([card]);
      expect(card).toMatch(/요[.?]$/);
    }
  });

  it("영어를 적은 넷은 오늘 글에 있는 말이고, 나머지 넷은 어느 글 뒤에도 맞게 영어를 적지 않는다", () => {
    const main = STORY.sentences.map((s) => s.en.toLowerCase()).join(" ");
    const english = ASK_CARDS_KO.flatMap((card) => {
      // 'drinks 에는 s 가 붙어요'의 s 는 글자의 이름이다
      const words = card.match(/[A-Za-z]+(?: [A-Za-z]+)*/g) ?? [];
      return words.length > 0 ? [words.filter((w) => w !== "s")] : [];
    });
    expect(english).toHaveLength(4);
    for (const words of english) {
      expect(words.length).toBeGreaterThan(0);
      for (const word of words) expect(main).toContain(word.toLowerCase());
    }
  });
});
