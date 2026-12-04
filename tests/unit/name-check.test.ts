// 영어 이름 · 닉네임 거부 검사(AI 음성 spec 설계 6 '거부하는 값' · 13절 C237, plan 접점 자 · 묶음 바-1). 금지어는 시드 목록
// (seed/lists/forbidden.json 의 영어 낱말)을 그대로 읽는다. 이름은 지어낸 값과 수업 낱말이면서 이름으로 쓰는 말(Rose · Sunny · Sky)이다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nameRejectionOf } from "@/core/profile/name-check";
import { NAME_MAX_LENGTH } from "@/core/profile/start";
import { ForbiddenFileSchema } from "@/core/seed/schema/reference";

const FORBIDDEN = ForbiddenFileSchema.parse(
  JSON.parse(
    readFileSync(join(process.cwd(), "seed/lists/forbidden.json"), "utf8"),
  ),
).words.en;
const check = { forbidden: FORBIDDEN };

describe("이름 거부 검사(nameRejectionOf)", () => {
  it("AC-28q 거부 검사: 수업 낱말과 같은 이름(Rose · Sunny · Sky)과 지어낸 이름은 받는다(앞뒤 빈칸은 뺀다)", () => {
    for (const name of [
      "Rose",
      "Sunny",
      "Sky",
      " Sky ",
      "Momo",
      "Mo-Tori",
      "Mo Tori",
      "O'Momo",
      "a".repeat(NAME_MAX_LENGTH),
    ]) {
      expect(nameRejectionOf(name, check), name).toBeUndefined();
    }
  });

  it("AC-28q 거부 검사: 꼴(로마자 낱말, 사이에 빈칸 · 붙임표 · 작은따옴표, 1~NAME_MAX_LENGTH 자)에 맞지 않으면 shape 다", () => {
    for (const name of [
      "",
      "   ",
      "모모",
      "Momo2",
      "Mo_mo",
      "Mo  Tori",
      "-Momo",
      "Momo!",
      "a".repeat(NAME_MAX_LENGTH + 1),
    ]) {
      expect(nameRejectionOf(name, check), name).toBe("shape");
    }
  });

  it("AC-28q 거부 검사: 이름 전체나 빈칸 · 붙임표로 나눈 조각 하나가 금지어 목록의 영어 낱말이면 forbidden 이다(대소문자 없이)", () => {
    const [word] = FORBIDDEN.filter((w) => /^[a-z]+$/.test(w));
    if (!word) throw new Error("금지어 목록에 한 낱말 영어 낱말이 없다");
    const cap = word.charAt(0).toUpperCase() + word.slice(1);
    for (const name of [
      word,
      cap,
      word.toUpperCase(),
      `Momo ${cap}`,
      `${cap}-Tori`,
    ]) {
      expect(nameRejectionOf(name, check), name).toBe("forbidden");
    }
    // 두 낱말 금지어는 이름 전체로 본다
    const [phrase] = FORBIDDEN.filter((w) => /^[a-z]+ [a-z]+$/.test(w));
    if (phrase)
      expect(
        nameRejectionOf(
          phrase.replace(/\b[a-z]/g, (c) => c.toUpperCase()),
          check,
        ),
      ).toBe("forbidden");
    // 금지어를 품은 다른 낱말은 조각이 아니므로 받는다
    expect(nameRejectionOf(`${cap}o`, check)).toBeUndefined();
  });

  it("AC-28q 거부 검사: 고른 선생님의 이름과 같은 닉네임(전체나 조각, 대소문자 없이)은 teacher 이고, 선생님 이름을 주지 않으면 보지 않는다", () => {
    const withTeacher = { forbidden: FORBIDDEN, teacherNames: ["Mina"] };
    expect(nameRejectionOf("Mina", withTeacher)).toBe("teacher");
    expect(nameRejectionOf("mina", withTeacher)).toBe("teacher");
    expect(nameRejectionOf("Mina Rose", withTeacher)).toBe("teacher");
    expect(nameRejectionOf("Minari", withTeacher)).toBeUndefined();
    expect(nameRejectionOf("Leo", withTeacher)).toBeUndefined();
    expect(nameRejectionOf("Mina", check)).toBeUndefined();
  });

  it("AC-28q 거부 검사: 꼴이 먼저다(꼴이 틀리면 금지어 · 선생님 이름을 보지 않고 shape)", () => {
    expect(
      nameRejectionOf("Mina2", {
        forbidden: FORBIDDEN,
        teacherNames: ["Mina"],
      }),
    ).toBe("shape");
  });
});
