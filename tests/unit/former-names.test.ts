// 고치기 전의 이름(13절 C361): 앞의 값을 더하는 순수 함수와, 앞 이름을 지금 이름과 같은 규칙으로 가리는 가림 함수. 이름은 지어낸 값이다.
import { describe, expect, it } from "vitest";
import {
  createMasker,
  type NameSource,
  nameContextWordsOf,
  nameVariantsOf,
} from "@/core/ai/mask";
import { formerNamesAfter } from "@/core/profile/former-names";

const before = {
  displayName: "나두리",
  englishName: "Duri",
  toriNickname: "Star",
};

describe("formerNamesAfter", () => {
  it.each([
    ["한글 이름만", { displayName: "나새별" }, ["나두리"]],
    ["영어 이름만", { englishName: "Saebyeol" }, ["Duri"]],
    ["닉네임을 지움", { toriNickname: null }, ["Star"]],
    [
      "두 칸을 함께",
      { displayName: "나새별", englishName: "Saebyeol" },
      ["나두리", "Duri"],
    ],
    ["그대로 보낸 칸", { displayName: "나두리", englishName: "Duri" }, []],
    ["아무것도 바꾸지 않음", {}, []],
  ])("AC-K9 %s: 바뀐 칸의 앞 값만 더한다", (_, next, expected) => {
    expect(formerNamesAfter([], before, next)).toEqual(expected);
  });

  it("AC-K9 빈 값과 이미 있는 값(대소문자만 다른 것 포함)은 더하지 않고, 있던 값은 남긴다", () => {
    const next = { englishName: "Bomi", toriNickname: "Moon" };
    expect(
      formerNamesAfter(["Hana"], { ...before, toriNickname: null }, next),
    ).toEqual(["Hana", "Duri"]);
    expect(
      formerNamesAfter([], { ...before, toriNickname: "  " }, next),
    ).toEqual(["Duri"]);
    expect(formerNamesAfter(["duri", "Star"], before, next)).toEqual([
      "duri",
      "Star",
    ]);
    // 두 칸의 앞 값이 같으면 한 번만
    expect(
      formerNamesAfter([], { ...before, toriNickname: "Duri" }, next),
    ).toEqual(["Duri"]);
  });

  it("AC-K9 앞 이름으로 되돌렸다가 다시 고쳐도 겹치지 않는다", () => {
    const [a, b, c] = ["Duri", "Bomi", "Sora"].map((englishName) => ({
      ...before,
      englishName,
    })) as [typeof before, typeof before, typeof before];
    let former = formerNamesAfter([], a, b);
    former = formerNamesAfter(former, b, a);
    expect(former).toEqual(["Duri", "Bomi"]);
    expect(formerNamesAfter(former, a, c)).toEqual(["Duri", "Bomi"]);
  });
});

describe("앞 이름의 가림", () => {
  const vocab = new Set(["star", "sunny"]);
  const isVocabWord = (word: string) => vocab.has(word.toLowerCase());
  const names: NameSource = {
    displayName: "나새별",
    englishName: "Saebyeol",
    nickname: null,
    former: ["나두리", "Du-ri Han", "Star"],
  };
  const mask = createMasker({ names, isVocabWord, contactPatterns: [] });

  it("AC-N4 앞 이름도 성을 뺀 이름 · 대소문자와 띄어쓰기 변형 · 조각까지 지금 이름과 함께 가린다", () => {
    for (const text of [
      "나두리",
      "두리",
      "Du-ri Han",
      "durihan",
      "DU RI HAN",
      "Han",
      "나새별",
      "saebyeol",
    ])
      expect(mask(`I am ${text}.`).text, text).toBe("I am {NAME}.");
    expect(mask("나는 두리야").text).toBe("나는 {NAME}야");
  });

  it("AC-28t 단어장 낱말과 같은 앞 이름은 이름을 대는 꼴에서만 가린다", () => {
    expect(mask("My name is Star. I see a star.").text).toBe(
      "My name is {NAME}. I see a star.",
    );
    expect(nameVariantsOf(names, isVocabWord)).not.toContain("Star");
    expect(nameContextWordsOf(names, isVocabWord)).toEqual(["Star"]);
  });

  it("AC-N4 앞 이름이 지금 이름과 같으면 한 번만 가리고, 앞 이름이 없으면 전과 같다", () => {
    const now = { displayName: "나두리", englishName: "Duri" };
    expect(
      nameVariantsOf({ ...now, former: ["나두리", "duri"] }, () => false),
    ).toEqual(nameVariantsOf(now, () => false));
    expect(nameVariantsOf({ ...now, former: [] }, () => false)).toEqual(
      nameVariantsOf(now, () => false),
    );
  });
});
