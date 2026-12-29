// 6단계 수업에서 앞 차례의 말을 도움으로 세는 범위의 시험: 답을 드러낸 것만 세고, 같은 낱말이 나왔을 뿐인 것은 세지 않는다. 네트워크를 쓰지 않는다.
import { describe, expect, it } from "vitest";
import { causesBefore } from "@/core/tutor/reading/causes";
import { type DidStep, rulesNow } from "@/core/tutor/reading/chain";
import type { LiveAct } from "@/core/tutor/reading/contract";
import { openTable1 } from "@/core/tutor/reading/desk";
import { eventOfLive, readTalkAs } from "@/core/tutor/reading/input";
import { inPack, shelfNow } from "@/core/tutor/reading/pack";
import { recapOf } from "@/core/tutor/reading/recap";
import {
  COUNT_RULES,
  inBasePack,
  loadLiveSource,
} from "../fixtures/tutor/engine/base-pack";
import { loadPack } from "../fixtures/tutor/engine/seed-lesson";

inBasePack();

const PACKS = {
  story: loadLiveSource(loadPack("six-story")),
  fact: loadLiveSource(loadPack("six-fact")),
};
type Which = keyof typeof PACKS;
type Row = [
  on: string,
  /** 맞는 답을 냄 · 넘김 · 모른다고 함 · 물음 */
  act: "right" | "seen" | "stuck" | { ask: string },
  after: string,
  more?: Partial<Pick<DidStep, "say" | "help" | "point">>,
];
const ko = (text: string) => ({ ko: text, en: null });
/** 글의 문장을 영어와 뜻으로 들려준 줄. */
const read = (which: Which, id: string) => {
  const own = PACKS[which].lesson.story.sentences.find((s) => s.id === id);
  if (!own) throw new Error(id);
  return { en: own.en, ko: own.ko };
};
/** 수업 하나를 세어, 마지막 활동의 끝 종이 줄과 그 답보다 앞선 까닭을 준다. */
const countIn = (which: Which, ...rows: Row[]) => {
  const source = PACKS[which];
  return inPack(source.lesson, () => {
    const deskOf = (id: string) =>
      openTable1(shelfNow(), id, source.lesson.story).desk;
    const steps = rows.map(([on, act, after, more], i): DidStep => {
      const desk = deskOf(on);
      const { stage } = desk;
      const right =
        stage.kind === "write"
          ? ""
          : (stage.choose?.answer ?? stage.find?.answerId ?? "");
      const did =
        act === "right"
          ? { kind: "answer", answer: right, text: right, seconds: 1 }
          : act === "seen"
            ? { kind: "seen", words: [], seconds: 1 }
            : act === "stuck"
              ? { kind: "stuck" }
              : { kind: "talk", text: act.ask };
      const input = {
        ...did,
        lessonId: "live-1",
        deskId: on,
        turn: i + 1,
        clickedAt: 0,
      } as LiveAct;
      const { event, mark } = eventOfLive(desk, input);
      return {
        turn: i + 1,
        desk,
        input,
        event: did.kind === "talk" ? readTalkAs(event, "question") : event,
        mark,
        noReply: null,
        say: [],
        help: "none",
        point: null,
        deskAfter: deskOf(after),
        ...more,
      };
    });
    const now = steps.at(-1);
    const { lexicon } = source;
    return {
      item: recapOf(steps, deskOf("m1"), "person", source).items.at(-1),
      causes: now
        ? causesBefore(steps.slice(0, -1), now, lexicon, rulesNow())
        : [],
    };
  });
};
const lastIn = (which: Which, ...rows: Row[]) => countIn(which, ...rows).item;

/** 앞 활동을 하고 다음 활동으로 간다. 쪽지는 보기만 한다. */
const between = (on: string, next: string): Row => [
  on,
  on.startsWith("g") ? "seen" : "right",
  next,
];

describe("앞 차례에 말한 것", () => {
  it.each<[string, Which, string, Row]>([
    [
      "다른 문장과 낱말 풀이에 밀가루가 나옴",
      "story",
      "p1",
      [
        "m1",
        "seen",
        "p2",
        {
          help: "word_meaning",
          say: [read("story", "s2"), ko("flour 는 '밀가루'라는 뜻이에요.")],
        },
      ],
    ],
    [
      "다른 문장에 즙과 꿀이 나옴",
      "fact",
      "c2",
      ["m1", "seen", "c4", { say: [read("fact", "s10"), read("fact", "s14")] }],
    ],
    [
      "다른 문장에 꽃과 즙이 나옴",
      "fact",
      "c1",
      ["m1", "seen", "c4", { say: [read("fact", "s2"), read("fact", "s9")] }],
    ],
    [
      "답의 말이 다른 문장에 나옴",
      "fact",
      "p2",
      [
        "m1",
        "seen",
        "c1",
        { say: [read("fact", "s9"), ko("At home 은 '집에서'예요.")] },
      ],
    ],
    [
      "앞서 본 쪽지에 같은 낱말이 나옴",
      "fact",
      "c2",
      ["m1", { ask: "because 는 언제 써요?" }, "g1", {}],
    ],
  ])(
    "%s: 혼자 맞힌 것은 '스스로'이고 까닭도 남지 않는다",
    (_, which, id, row) => {
      const item = lastIn(which, row, between(row[2], id), [id, "right", id]);
      expect(item).toMatchObject({ deskId: id, outcome: "unaided", helps: [] });
    },
  );

  it.each<[string, Which, string, Row]>([
    [
      "답 문장과 그 뜻을 들려줌",
      "story",
      "p1",
      ["m1", "seen", "p2", { say: [read("story", "s13")] }],
    ],
    [
      "답 문장의 뜻만 우리말로 말함",
      "fact",
      "c1",
      ["m1", "seen", "c4", { say: [ko(`${read("fact", "s3").ko} 많지요?`)] }],
    ],
    [
      "답이 되는 일을 풀어 말함",
      "story",
      "c3",
      [
        "m1",
        "seen",
        "p2",
        { say: [ko("기름이 하나도 없어서 가게에 간 거예요.")] },
      ],
    ],
    [
      "고를 답을 영어로 말함",
      "story",
      "c4",
      ["m1", "seen", "p2", { say: [ko("Their cat wasn't white. 맞지요?")] }],
    ],
  ])("%s: '도움 뒤'이고 답이 드러난 것으로 적는다", (_, which, id, row) => {
    const item = lastIn(which, row, between(row[2], id), [id, "right", id]);
    expect(item?.outcome).toBe("aided");
    expect(item?.helps).toEqual([
      { turn: 1, deskId: "m1", kind: "told", answerShown: true },
    ]);
  });
});

describe("새 글을 읽는 동안 답을 말해 줌", () => {
  // 새 글은 선생님이 읽어 주지 않으므로, 답을 어떤 말로 알려 줘도 '스스로'로 적지 않는다
  it.each<[Which, string, string, string, string]>([
    ["fact", "n1", "n1a", "n1b", "그 작은 오리예요."],
    ["fact", "n1", "n1a", "n1b", "선장은 바로 작은 오리예요."],
    ["fact", "n1", "n1a", "n1c", "모자를 밀어 준 건 바람이에요."],
    ["fact", "n2", "n2a", "n2c", "소리가 아주 높아서 우리는 못 들어요."],
    ["story", "n2", "n2c", "n2a", "아기 코끼리라 처음에는 서툴러요."],
    ["story", "n2", "n2a", "n2b", "피부가 햇볕에 약해서 그래요."],
  ])(
    "%s %s: 묻고 들은 답은 %s 다음의 %s 에서 '도움 뒤'다(%s)",
    (which, text, first, id, said) => {
      const item = lastIn(
        which,
        ["m1", "seen", text],
        [text, { ask: "이거 왜 그래요?" }, text, { say: [ko(said)] }],
        [text, "seen", first],
        [first, "right", id],
        [id, "right", id],
      );
      expect(item?.outcome).toBe("aided");
      expect(item?.helps?.map((h) => h.kind)).toContain("told");
    },
  );
  it.each<[Which, string, string, string]>([
    ["fact", "n1", "n1a", "n1b"],
    ["story", "n1", "n1b", "n1a"],
  ])(
    "%s %s: 답과 상관없는 말만 들었으면 %s 다음의 %s 는 '스스로'다",
    (which, text, first, id) => {
      const item = lastIn(
        which,
        ["m1", "seen", text, { say: [ko("이번엔 혼자 읽어 봐요.")] }],
        [text, "seen", first],
        [first, "right", id, { say: [ko("맞아요. 잘 찾았어요.")] }],
        [id, "right", id],
      );
      expect(item?.outcome).toBe("unaided");
      expect(item?.helps).toEqual([]);
    },
  );
});

describe("지금 그대로 세는 것", () => {
  const read7 = { say: [read("story", "s7")] };
  it("문항이 놓인 뒤에는 답의 낱말 하나를 우리말로 말해도 도움이다", () => {
    const onDesk = lastIn(
      "story",
      ["m1", "seen", "p1", read7],
      ["p1", { ask: "이거 뭐예요?" }, "p1", { say: [ko("밀가루예요.")] }],
      ["p1", "right", "p1"],
    );
    expect(onDesk?.outcome).toBe("aided");
    // 놓는 차례의 말도 그 문항을 두고 한 말이다
    const put = lastIn(
      "story",
      ["m1", "seen", "p1", { say: [ko("밀가루를 떠올려 봐요.")] }],
      ["p1", "right", "p1"],
    );
    expect(put?.outcome).toBe("aided");
    // 문항이 잠깐 덮인 동안의 말도 같다
    const covered = countIn(
      "story",
      ["m1", "seen", "p1", read7],
      ["p1", { ask: "글 다시 볼래요" }, "m1"],
      ["m1", "seen", "p1", { say: [ko("밀가루예요.")] }],
      ["p1", "right", "p1"],
    );
    expect(covered.item?.outcome).toBe("aided");
    expect(covered.causes).toEqual([
      { turn: 3, sentence: "s13", kind: "told" },
    ]);
  });

  it("그 문항에서 모르겠다고 한 것, 그 문항을 두고 준 도움, 답 문장을 물은 것과 짚은 것은 남는다", () => {
    const stuck = lastIn(
      "story",
      ["m1", "seen", "p1", read7],
      ["p1", "stuck", "p1", { help: "narrow", say: [ko("끝을 봐요.")] }],
      ["p1", "right", "p1"],
    );
    expect(stuck?.outcome).toBe("aided");
    expect(stuck?.helps?.map((h) => h.kind)).toEqual(["stuck", "helped"]);
    const asked = lastIn(
      "fact",
      ["m1", { ask: "wings 가 뭐예요?" }, "c1"],
      ["c1", "right", "c2"],
      ["c2", "right", "c2"],
    );
    expect(asked?.helps?.map((h) => h.kind)).toEqual(["asked"]);
    const pointed = lastIn(
      "story",
      ["m1", "seen", "m1", { point: { sentenceId: "s13", word: null } }],
      ["m1", "seen", "p1"],
      ["p1", "right", "p1"],
    );
    expect(pointed?.helps?.map((h) => h.kind)).toEqual(["pointed"]);
  });

  it("34단어 수업의 규칙에는 이 칸이 없다", () => {
    expect(COUNT_RULES).not.toHaveProperty("revealedBy");
  });
});

describe("꾸러미의 단서 말", () => {
  it("답 문장이 아닌 문장의 뜻을 들려준 것만으로는 걸리지 않는다", () => {
    const found = Object.values(PACKS).flatMap(({ lesson: pack }) => {
      const { json, revealedBy = {} } = pack;
      if (!json) return [];
      const main = { story: json.story, items: [...json.checks, ...json.more] };
      return [main, ...json.newStories].flatMap(({ story, items }) =>
        items.flatMap(({ id, answerLines }) =>
          story.sentences
            .filter(
              (s) =>
                !answerLines.includes(s.id) && revealedBy[id]?.cue.test(s.ko),
            )
            .map((s) => `${pack.id} ${id}: ${s.id}`),
        ),
      );
    });
    // 고양이 코에 밀가루가 묻었다는 문장은 몸에 묻은 것이 밀가루임을 정말 알려 준다.
    // 새 글은 선생님이 읽어 주지 않는 글이라, 답의 낱말이 나온 다른 문장의 뜻까지 도움으로 센다
    expect(found).toEqual([
      "six-story c6: s14",
      "six-fact n1b: s7",
      "six-fact n1c: s2",
    ]);
  });

  it("차례를 묻는 물음에서는 답을 알려 준 말에만 걸리고, 앞 문제의 까닭을 설명한 말에는 걸리지 않는다", () => {
    const cue = PACKS.story.lesson.revealedBy?.c7?.cue;
    // 둘 다 실제 수업에서 선생님이 한 말이다
    expect("아빠가 기름을 사러 가게로 간 게 맨 처음이었어요.").toMatch(
      cue ?? /(?!)/,
    );
    expect("가게에 간 까닭이 보이죠?").not.toMatch(cue ?? /^/);
  });
});

describe("글을 읽어 주며 하는 설명(13절 C352)", () => {
  const plain = (text: string) => text.replace(/\s+/g, "");
  it.each(["story", "fact"] as const)(
    "문제마다, 설명이 그 문장의 뜻보다 더 나아가 답을 말하지 않는다: %s",
    (which) => {
      const { json } = PACKS[which].lesson;
      if (!json) throw new Error("꾸러미가 없다");
      const told = [
        { story: json.story, items: [...json.checks, ...json.more] },
        ...json.newStories,
      ].flatMap(({ story, items }) =>
        items.flatMap(({ id, cuesKo, revealsKo = cuesKo }) => {
          const says = (text: string) =>
            revealsKo.some((cue) => plain(text).includes(plain(cue)));
          return story.sentences.flatMap(
            ({ id: line, ko: meaning, teachKo }) =>
              says(meaning)
                ? []
                : teachKo
                    .filter(says)
                    .map((text) => `${id} ← ${line}: ${text}`),
          );
        }),
      );
      expect(told).toEqual([]);
    },
  );
});
