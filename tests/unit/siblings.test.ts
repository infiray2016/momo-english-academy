// 형제와 겹치는지 보는 규칙(여러 자녀 spec 설계 5, 13절 C356). 이름은 지어낸 값이다.
import { describe, expect, it } from "vitest";
import { clashOf, hasSameName } from "@/core/profile/siblings";

const SIBLINGS = [
  { name: "하나", avatar: "yellow" },
  { name: "Duri", avatar: "sky" },
] as const;

describe("AC-K7 같은 한글 이름", () => {
  it.each([
    ["그대로", "하나"],
    ["앞뒤 빈칸", "  하나 "],
    ["가운데 빈칸", "하 나"],
    ["풀어 쓴 한글", "하나".normalize("NFD")],
    ["로마자의 대소문자", "duri"],
  ])("%s 은 같은 이름이다", (_, name) => {
    expect(hasSameName(name, SIBLINGS)).toBe(true);
  });

  it.each(["하난", "하나나", "두리", "", "  "])("'%s' 은 다르다", (name) => {
    expect(hasSameName(name, SIBLINGS)).toBe(false);
  });
});

describe("AC-K7 겹치는 까닭", () => {
  it("이름을 먼저 보고 그다음 아바타를 본다. 겹치지 않으면 없다", () => {
    const of = (name: string, avatar: "yellow" | "pink") =>
      clashOf({ name, avatar }, SIBLINGS);
    expect(of("하나", "yellow")).toBe("same_name");
    expect(of("세리", "yellow")).toBe("avatar_taken");
    expect(of("세리", "pink")).toBeUndefined();
    expect(clashOf({ name: "하나", avatar: "yellow" }, [])).toBeUndefined();
  });
});
