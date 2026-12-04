// 보내기 전 이름 확인(읽어 주기 AI 음성 plan 묶음 나 · AC-28s 의 단위 몫, spec 설계 6 · 13절 C237 · C238 · 고침 4). spec:669 의 표본 문장을
// 그대로 쓴다. 아는 낱말은 시드(vocab 의 낱말과 활용형 · 회화 허용 낱말)에서 읽는다. 아이 이름 · 친구 이름은 지어낸 것이다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  NAME_GUARD_MEMO_START,
  type NameGuardMemo,
  nameGuardHit,
  nameGuardLexiconOf,
  noteChildText,
  noteTeacherText,
  petNamesOf,
} from "@/core/tts/name-guard";

const seed = (...path: string[]) =>
  JSON.parse(readFileSync(join(process.cwd(), "seed", ...path), "utf8"));
const vocab = seed("vocab.json") as {
  vocab: { word: string; forms?: string[] }[];
};
const allowed = seed("lists", "talk-allowed-words.json") as Record<
  string,
  string[]
>;
const LEXICON = nameGuardLexiconOf([
  ...vocab.vocab.flatMap((v) => [v.word, ...(v.forms ?? [])]),
  ...Object.values(allowed).flat(),
]);
const PEOPLE = {
  callName: "Sky",
  englishName: "Daniel",
  names: ["Mina", "Leo"],
};

const child = (memo: NameGuardMemo, text: string) =>
  noteChildText(memo, text, LEXICON);
const hit = (memo: NameGuardMemo, text: string, koHelp = false) =>
  nameGuardHit(text, { memo, lexicon: LEXICON, people: PEOPLE, koHelp });

describe("이름 확인 표본(spec:669)", () => {
  const afterJimin = child(NAME_GUARD_MEMO_START, "I play with jimin");

  it.each(["You play with Jimin!", "Jimin is fun!"])(
    "아이가 'I play with jimin' 이라고 말한 뒤 '%s' 는 걸린다",
    (text) => {
      expect(hit(afterJimin, text)).toBe(true);
    },
  );

  it.each(["You go to Hana School!", "You and Rose play!"])(
    "'%s' 는 걸린다",
    (text) => {
      expect(hit(NAME_GUARD_MEMO_START, text)).toBe(true);
    },
  );

  it("한국어로 묻기의 알려 준 표현 'Jimin is my friend.' 는 아이가 말한 적이 없어도 걸린다", () => {
    expect(hit(NAME_GUARD_MEMO_START, "Jimin is my friend.", true)).toBe(true);
    expect(hit(NAME_GUARD_MEMO_START, "Jimin is my friend.", false)).toBe(
      false,
    );
  });

  it.each([
    "You like ramen.",
    "Hi Sky!",
    "Today is Monday.",
    "Mom and Dad are home.",
    "Ha ha, funny!",
  ])("'%s' 는 걸리지 않는다", (text) => {
    expect(hit(afterJimin, text)).toBe(false);
  });

  it("아이가 ramen 을 말했어도 문장 가운데의 소문자 ramen 은 걸리지 않는다", () => {
    expect(hit(child(afterJimin, "I like ramen"), "You like ramen.")).toBe(
      false,
    );
  });
});

describe("반려동물 소개 꼴 면제(고침 4)", () => {
  it.each(["Coco is my dog", "I have my dog Coco", "Coco's my dog"])(
    "아이가 '%s' 라고 말한 뒤 'Coco is so cute!' 는 걸리지 않는다",
    (said) => {
      expect(hit(child(NAME_GUARD_MEMO_START, said), "Coco is so cute!")).toBe(
        false,
      );
      expect(
        hit(child(NAME_GUARD_MEMO_START, said), "I want to meet Coco!"),
      ).toBe(false);
    },
  );

  it("'I like Coco' 만 말한 수업의 'Coco is so cute!' 는 걸린다", () => {
    expect(
      hit(child(NAME_GUARD_MEMO_START, "I like Coco"), "Coco is so cute!"),
    ).toBe(true);
  });

  it("'Jimin is my friend' 라고 말한 뒤의 'Jimin is fun!' 은 걸린다(사람은 면제하지 않는다)", () => {
    expect(
      hit(child(NAME_GUARD_MEMO_START, "Jimin is my friend"), "Jimin is fun!"),
    ).toBe(true);
  });

  it("다음 수업은 빈 재료로 시작해 앞 수업의 면제가 남지 않는다", () => {
    const first = child(NAME_GUARD_MEMO_START, "Coco is my dog");
    expect(hit(first, "Coco is so cute!")).toBe(false);
    expect(NAME_GUARD_MEMO_START.pets.size).toBe(0);
    const second = child(NAME_GUARD_MEMO_START, "I like Coco");
    expect(hit(second, "Coco is so cute!")).toBe(true);
  });

  it.each([
    ["my dog Coco", ["coco"]],
    ["my cat, Nabi", ["nabi"]],
    ["coco is my puppy", ["coco"]],
    ["Coco’s my kitten", ["coco"]],
    ["Coco my dog", []],
    ["Coco is my dock", []],
    ["Kongi.", []],
    ["Jimin is my friend", []],
    ["This is my dog", []],
    ["my dog is cute", []],
  ] as const)("소개 꼴 '%s' 의 이름은 %j 다", (said, names) => {
    expect(petNamesOf(said, LEXICON)).toEqual(names);
  });
});

describe("면제와 첫머리", () => {
  it("호칭 · 영어 이름 · 선생님 이름 · I · 모두 대문자 줄임말은 걸지 않는다", () => {
    const memo = child(NAME_GUARD_MEMO_START, "daniel and mina and leo");
    for (const text of [
      "Nice to meet you, Daniel!",
      "Mina likes it too.",
      "You and Leo can play.",
      "I think so.",
      "We watch TV at home.",
    ]) {
      expect(hit(memo, text)).toBe(false);
    }
  });

  it("호칭이 여러 조각이면 조각마다 면제한다", () => {
    const people = { ...PEOPLE, callName: "Ha-eun Sky" };
    expect(
      nameGuardHit("Good job, Ha-eun!", {
        memo: NAME_GUARD_MEMO_START,
        lexicon: LEXICON,
        people,
      }),
    ).toBe(false);
  });

  it("쌍점 · 따옴표 뒤는 첫머리라 아는 낱말의 대문자는 걸지 않는다", () => {
    expect(hit(NAME_GUARD_MEMO_START, 'You can say: "Great job!"')).toBe(false);
    expect(hit(NAME_GUARD_MEMO_START, "Try this: Happy birthday!")).toBe(false);
  });

  it("앞서 첫머리가 아닌 자리에 대문자로 쓰인 모르는 낱말은 첫머리에 와도 걸린다", () => {
    const memo = noteTeacherText(
      NAME_GUARD_MEMO_START,
      "Do you like Pororo?",
      LEXICON,
    );
    expect(hit(memo, "Pororo is cute.")).toBe(true);
    expect(hit(NAME_GUARD_MEMO_START, "Pororo is cute.")).toBe(false);
  });

  it("소유꼴로 쓴 이름도 바탕 낱말로 본다", () => {
    const memo = child(NAME_GUARD_MEMO_START, "jimin");
    expect(hit(memo, "Jimin's hat is red!")).toBe(true);
  });

  it("이름 자리 표시는 낱말로 보지 않는다", () => {
    expect(
      hit(NAME_GUARD_MEMO_START, "{NAME}, what is your favorite food?"),
    ).toBe(false);
  });

  it("재료를 더해도 앞 재료는 바뀌지 않는다", () => {
    const before = NAME_GUARD_MEMO_START;
    child(before, "my dog Coco and jimin");
    expect(before.child.size + before.pets.size + before.proper.size).toBe(0);
  });
});

describe("아는 낱말 사전", () => {
  it("vocab 의 대문자 낱말은 대문자 면제로, 여러 낱말 항목은 낱말마다, 마침표는 떼고 넣는다", () => {
    const lexicon = nameGuardLexiconOf(["Monday", "ice cream", "Mr.", "rose"]);
    expect([...lexicon.known].sort()).toEqual(
      ["cream", "ice", "monday", "mr", "rose"].sort(),
    );
    expect([...lexicon.capital].sort()).toEqual(["monday", "mr"]);
  });
});
