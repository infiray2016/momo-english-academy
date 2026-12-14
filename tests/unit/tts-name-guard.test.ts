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
    // (Pororo 는 아는 낱말 names 에 들어 면제다 — iPad Google 음성 plan '아는 낱말 목록', 목록에 없는 이름으로 본다)
    const memo = noteTeacherText(
      NAME_GUARD_MEMO_START,
      "Do you like Pengsoo?",
      LEXICON,
    );
    expect(hit(memo, "Pengsoo is cute.")).toBe(true);
    expect(hit(NAME_GUARD_MEMO_START, "Pengsoo is cute.")).toBe(false);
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

describe("AC-28s 놓치는 쪽의 경계(13절 C255 보완 2)", () => {
  const people = (text: string, koHelp = false) =>
    hit(NAME_GUARD_MEMO_START, text, koHelp);

  describe("(1) 호칭 줄임말 뒤의 성", () => {
    const afterPark = child(NAME_GUARD_MEMO_START, "my teacher is mr park");

    it.each([
      "I think Mr. Park is nice.",
      "Mr. Park sounds nice!",
      "Say hi to Mr. Song!",
    ])(
      "아이가 'my teacher is mr park' 이라고 말한 뒤 '%s' 는 걸린다",
      (text) => {
        expect(hit(afterPark, text)).toBe(true);
      },
    );

    it("호칭 줄임말 뒤에서 문장을 끊지 않아 뒤 낱말이 첫머리가 되지 않는다(Mrs. · Ms. · Dr.)", () => {
      expect(people("We met Mrs. Moon today.")).toBe(true);
      expect(people("Ms. Rose is kind.")).toBe(true);
      expect(people("Dr. Bill can help.")).toBe(true);
    });

    it.each([
      "Hello, Ms. Mina!",
      "Dr. Leo is here.",
      "Mr. and Mrs. Daniel are here.",
    ])("호칭 줄임말 자체는 걸리지 않는다: '%s'", (text) => {
      expect(people(text)).toBe(false);
      expect(people(text, true)).toBe(false);
    });
  });

  describe("(2) 작은따옴표로 감싼 이름", () => {
    const afterJimin = child(NAME_GUARD_MEMO_START, "my friend is jimin");

    it.each([
      "'Jimin' is a nice name.",
      "‘Jimin’ is a nice name.",
      "Did you say 'Jimin'?",
      "You can say ‘Jimin’ like that.",
      "Wow, 'Jimin' is fun.",
    ])("아이가 'my friend is jimin' 이라고 말한 뒤 '%s' 는 걸린다", (text) => {
      expect(hit(afterJimin, text)).toBe(true);
    });

    it("소유꼴 작은따옴표(Chris')도 바탕 낱말로 본다", () => {
      const afterChris = child(NAME_GUARD_MEMO_START, "my friend is chris");
      expect(hit(afterChris, "Chris' dog is cute.")).toBe(true);
      expect(hit(afterChris, "I like Chris’ dog.")).toBe(true);
    });

    it("소유꼴 작은따옴표 뒤의 낱말은 첫머리가 아니다", () => {
      expect(people("I like my friends' Rose.")).toBe(true);
    });
  });

  describe("(3) 대문자 꼴로 쓰인 적이 있는 vocab 낱말", () => {
    it("아이 글 'I play with Rose' 뒤의 'Rose sounds fun!' 은 걸린다", () => {
      const memo = child(NAME_GUARD_MEMO_START, "I play with Rose");
      expect(hit(memo, "Rose sounds fun!")).toBe(true);
    });

    it("선생님 문장 'Do you play with Sunny?' 뒤의 'Sunny is fun.' 은 걸린다", () => {
      const memo = noteTeacherText(
        NAME_GUARD_MEMO_START,
        "Do you play with Sunny?",
        LEXICON,
      );
      expect(hit(memo, "Sunny is fun.")).toBe(true);
    });

    it("남는 한계: 아이 글이 'i play with rose'(소문자뿐)이면 'Rose sounds fun!' 은 걸리지 않는다", () => {
      const memo = child(NAME_GUARD_MEMO_START, "i play with rose");
      expect(hit(memo, "Rose sounds fun!")).toBe(false);
    });

    it("모두 대문자로 쓴 것(강조)은 증거가 아니다: 'I LOVE pizza!' 뒤의 'Love is nice.' 는 걸리지 않는다", () => {
      const memo = child(NAME_GUARD_MEMO_START, "I LOVE pizza!");
      expect(hit(memo, "Love is nice.")).toBe(false);
    });

    it("vocab 대문자 낱말 · 가족을 부르는 말은 뺀다: 'Monday is fun.' · 'Mom is nice.' 는 걸리지 않는다", () => {
      const monday = child(NAME_GUARD_MEMO_START, "Today is Monday.");
      expect(hit(monday, "Monday is fun.")).toBe(false);
      const mom = child(NAME_GUARD_MEMO_START, "I love Mom");
      expect(hit(mom, "Mom is nice.")).toBe(false);
    });

    it("가운데 자리의 소문자 vocab 낱말은 그대로 걸리지 않는다(rose 꽃)", () => {
      const memo = child(NAME_GUARD_MEMO_START, "I play with Rose");
      expect(hit(memo, "I like the rose in the garden.")).toBe(false);
    });
  });

  describe("(4) 모두 대문자인 낱말", () => {
    it("아이가 jimin 을 말한 뒤의 'Wow, JIMIN is fun!' · 'JIMIN is fun!' 은 걸린다", () => {
      const memo = child(NAME_GUARD_MEMO_START, "jimin");
      expect(hit(memo, "Wow, JIMIN is fun!")).toBe(true);
      expect(hit(memo, "JIMIN is fun!")).toBe(true);
    });

    it.each(["I LOVE pizza!", "I watch TV.", "Wow, a BIG hug!", "We like AI."])(
      "아는 낱말이거나 세 글자 이하면 면제한다: '%s' 는 걸리지 않는다",
      (text) => {
        expect(people(text)).toBe(false);
      },
    );
  });

  it("(5) 쌍반점 뒤는 첫머리가 아니다: 'I like it; Rose is nice.' 는 걸린다", () => {
    expect(people("I like it; Rose is nice.")).toBe(true);
  });

  describe("(6) 반려동물 소개 꼴", () => {
    it("'Happy is my puppy' 뒤의 'I love Happy so much!' 는 걸리지 않는다(대문자로 시작하면 이름 자리)", () => {
      expect(petNamesOf("Happy is my puppy", LEXICON)).toEqual(["happy"]);
      const memo = child(NAME_GUARD_MEMO_START, "Happy is my puppy");
      expect(hit(memo, "I love Happy so much!")).toBe(false);
    });

    it("동물 낱말에 소유꼴이 붙으면 꼴이 아니다: 'jimin is my dog's friend' 뒤의 Jimin 은 걸린다", () => {
      expect(petNamesOf("jimin is my dog's friend", LEXICON)).toEqual([]);
      expect(petNamesOf("jimin is my dog’s friend", LEXICON)).toEqual([]);
      const memo = child(NAME_GUARD_MEMO_START, "jimin is my dog's friend");
      expect(hit(memo, "Jimin is fun!")).toBe(true);
    });

    it("남는 한계: 동물 낱말 뒤에 다른 이름씨가 이어지는 'Mr. Kim is my dog walker' 의 Kim 은 면제된다", () => {
      const memo = child(NAME_GUARD_MEMO_START, "Mr. Kim is my dog walker");
      expect(hit(memo, "Kim is nice.")).toBe(false);
    });
  });

  describe("남는 한계와 지금 동작", () => {
    it("남는 한계: 문장 가운데의 소문자 이름 'You play with jimin.' 은 걸리지 않는다", () => {
      const memo = child(NAME_GUARD_MEMO_START, "I play with jimin");
      expect(hit(memo, "You play with jimin.")).toBe(false);
    });

    it("지금 동작: 한국어 글 가운데의 영어 대문자 낱말은 첫머리가 아니라 (ㄷ)으로 걸린다", () => {
      expect(people("이건 Apple 이라고 해요.")).toBe(true);
    });

    it("남는 한계: 한글로 쓴 이름은 낱말로 보지 않는다", () => {
      expect(people("지민이랑 놀았구나!")).toBe(false);
    });
  });
});

describe("AC-28s 지나치게 거는 쪽 줄임(13절 C255 보완 3)", () => {
  const teacher = (text: string) =>
    noteTeacherText(NAME_GUARD_MEMO_START, text, LEXICON);

  describe("(1) 기능 낱말은 넓힘 규칙 (3)의 증거가 아니다", () => {
    it.each([
      [
        "선생님",
        "We swim in the sea. Or We swim in the pool.",
        "We swim in the sea.",
      ],
      ["선생님", "Nice 😊 What do you like?", "What is your favorite color?"],
      ["선생님", "Great job — Now tell me more.", "Now, what did you eat?"],
      ["아이", "I like pizza What about you", "What do you like?"],
    ] as const)(
      "%s 글 '%s' 뒤의 '%s' 는 걸리지 않는다",
      (who, before, text) => {
        const memo =
          who === "아이"
            ? child(NAME_GUARD_MEMO_START, before)
            : teacher(before);
        expect(hit(memo, text)).toBe(false);
      },
    );

    it("(ㄷ)의 판정은 그대로다: 'We swim in the sea. Or We swim in the pool.' 그 글은 걸린다", () => {
      expect(
        hit(
          NAME_GUARD_MEMO_START,
          "We swim in the sea. Or We swim in the pool.",
        ),
      ).toBe(true);
    });

    it.each([
      ["I play with Rose", "Rose sounds fun!"],
      ["I went to Sunny School", "Sunny School is big!"],
      ["I play with Will", "Will is fun!"],
      ["I play with May", "May is fun!"],
    ] as const)(
      "이름이 될 수 있는 낱말은 증거로 남는다(will · may 는 목록에 없다): 아이 글 '%s' 뒤의 '%s' 는 걸린다",
      (said, text) => {
        expect(hit(child(NAME_GUARD_MEMO_START, said), text)).toBe(true);
      },
    );
  });

  describe("(2) 세 글자 이하 모두 대문자 면제는 아이가 말한 낱말이 아닐 때만", () => {
    it.each(["Wow, LEE is fun!", "LEE is fun!"])(
      "아이가 'my friend is lee' 라고 말한 뒤의 '%s' 는 걸린다",
      (text) => {
        expect(
          hit(child(NAME_GUARD_MEMO_START, "my friend is lee"), text),
        ).toBe(true);
      },
    );

    it("아이가 'my friend is kim' 이라고 말한 뒤의 'Say hi to KIM!' 은 걸린다", () => {
      expect(
        hit(child(NAME_GUARD_MEMO_START, "my friend is kim"), "Say hi to KIM!"),
      ).toBe(true);
    });

    it.each(["I watch TV.", "AI is fun."])(
      "아이가 말하지 않은 '%s' 는 걸리지 않는다",
      (text) => {
        expect(hit(NAME_GUARD_MEMO_START, text)).toBe(false);
      },
    );

    it("아이가 'i watch tv' 라고 말한 뒤의 'You watch TV!' 는 걸리지 않는다(TV 는 아는 낱말이다)", () => {
      expect(
        hit(child(NAME_GUARD_MEMO_START, "i watch tv"), "You watch TV!"),
      ).toBe(false);
    });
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
