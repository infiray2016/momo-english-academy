// 단계에 맞는 동음이의어 묶음(core/speech/homophones — 13절 C285): later 의 묶음은 1~3단계의 말하기 판정 · 회화 판단에 닿지 않는다.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { touchesScene } from "@/core/conversation/child-kind";
import { nearHeardOf } from "@/core/conversation/near-heard";
import { HomophonesFileSchema } from "@/core/seed/schema/reference";
import {
  allHomophoneGroups,
  homophoneGroupsFor,
} from "@/core/speech/homophones";
import { seedHomophones } from "@/server/seed-lists";

const file = HomophonesFileSchema.parse(
  JSON.parse(
    readFileSync(
      resolve(__dirname, "../../seed/lists/homophones.json"),
      "utf8",
    ),
  ),
);
const LATER = [
  ["writer", "rider"],
  ["writers", "riders"],
  ["tail", "tale"],
  ["tails", "tales"],
  ["night", "knight"],
  ["nights", "knights"],
];

describe("단계에 맞는 동음이의어 묶음", () => {
  it("1~3단계는 groups 만, 4단계부터 later 의 묶음 여섯을 더 쓴다", () => {
    for (const level of [1, 2, 3])
      expect(homophoneGroupsFor(file, level)).toEqual(file.groups);
    for (const level of [4, 7, 12])
      expect(homophoneGroupsFor(file, level)).toEqual([
        ...file.groups,
        ...LATER,
      ]);
    expect(allHomophoneGroups(file)).toEqual([...file.groups, ...LATER]);
    expect(seedHomophones(3)).toEqual(homophoneGroupsFor(file, 3));
    expect(seedHomophones(4)).toEqual(homophoneGroupsFor(file, 4));
  });

  it("적힌 구간보다 아래 단계는 그 묶음을 쓰지 않고, later 가 없는 목록도 읽는다", () => {
    const list = {
      groups: [["see", "sea"]],
      later: [{ fromBand: "7-9" as const, words: ["tail", "tale"] }],
    };
    expect(homophoneGroupsFor(list, 6)).toEqual([["see", "sea"]]);
    expect(homophoneGroupsFor(list, 7)).toHaveLength(2);
    expect(homophoneGroupsFor({ groups: [["see", "sea"]] }, 12)).toHaveLength(
      1,
    );
  });

  it("규격: later 는 없어도 되고, 구간 이름이 아니거나 낱말이 하나뿐인 묶음은 거부한다", () => {
    const parse = (later: unknown) =>
      HomophonesFileSchema.safeParse({ groups: [], later }).success;
    expect(HomophonesFileSchema.safeParse({ groups: [] }).success).toBe(true);
    expect(parse([{ fromBand: "4-6", words: ["tail", "tale"] }])).toBe(true);
    expect(parse([{ fromBand: "4", words: ["tail", "tale"] }])).toBe(false);
    expect(parse([{ fromBand: "4-6", words: ["tail"] }])).toBe(false);
    expect(parse([["tail", "tale"]])).toBe(false);
  });

  it("회화의 두 판단: 3단계는 묶음 여섯이 없던 때와 같고, 4단계는 같은 소리로 본다", () => {
    const near = (level: number) =>
      nearHeardOf({
        heard: "Knight",
        prevTeacherSay: "Do you read at night?",
        earlierTexts: [],
        maxWords: 3,
        homophones: seedHomophones(level),
      });
    expect(near(3)).not.toBeNull();
    expect(near(3)).toEqual(
      nearHeardOf({
        heard: "Knight",
        prevTeacherSay: "Do you read at night?",
        earlierTexts: [],
        maxWords: 3,
        homophones: file.groups,
      }),
    );
    expect(near(4)).toBeNull();
    const scene = (level: number) =>
      touchesScene("Tale", new Set(["tail"]), seedHomophones(level));
    expect(scene(3)).toBe(false);
    expect(scene(4)).toBe(true);
  });
});
