// 가족 코드 · PIN 복구 코드의 순수 함수(다른 가족 spec 설계 2 · 6, 13절 C366 ~ C371).
// 견본 코드와 열쇠 재료는 실행 때 만든다.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ACCESS_CODE_MAX_LENGTH,
  ACCESS_CODE_MIN_LENGTH,
  hashIp,
} from "@/core/access-token";
import {
  FAMILY_CODE_ALPHABET,
  FAMILY_CODE_LENGTH,
  FAMILY_CODE_MIN_LENGTH,
  FAMILY_CODE_RANDOM_BYTES,
  familyCodeLookup,
  formatFamilyCode,
  makeFamilyCode,
  parseFamilyCode,
  recoveryCodeLookup,
} from "@/core/family/code";

const BYTE_VALUES = 256;
const randomKeyMaterial = () => randomBytes(32).toString("base64url");
const randomCode = () =>
  makeFamilyCode(new Uint8Array(randomBytes(FAMILY_CODE_RANDOM_BYTES)));

describe("가족 코드 만들기", () => {
  it("헷갈리는 글자(0 · O · 1 · I · L)를 뺀 서로 다른 글자 31개에서 고른다", () => {
    expect(FAMILY_CODE_ALPHABET).toHaveLength(31);
    expect(new Set(FAMILY_CODE_ALPHABET).size).toBe(31);
    expect(FAMILY_CODE_ALPHABET).toMatch(/^[2-9A-Z]+$/);
    expect(FAMILY_CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it("난수 바이트로 12자를 만들고, 같은 바이트는 같은 코드다", () => {
    const bytes = new Uint8Array(randomBytes(FAMILY_CODE_RANDOM_BYTES));
    const code = makeFamilyCode(bytes);
    expect(code).toHaveLength(FAMILY_CODE_LENGTH);
    expect([...code].every((c) => FAMILY_CODE_ALPHABET.includes(c))).toBe(true);
    expect(makeFamilyCode(bytes)).toBe(code);
    expect(randomCode()).not.toBe(code);
  });

  it("바이트 값 256개를 모두 넣으면 글자마다 똑같은 수로 나온다(치우침 없음)", () => {
    const counts = new Map<string, number>();
    for (let value = 0; value < BYTE_VALUES; value += 1) {
      // 첫 글자를 정하는 바이트만 바꾼다. 버려지는 값이면 다음 바이트(0)가 첫 글자가 되므로 뒤를 1로 채워 가른다
      const bytes = new Uint8Array(FAMILY_CODE_RANDOM_BYTES).fill(1);
      bytes[0] = value;
      bytes[1] = 2;
      const code = makeFamilyCode(bytes);
      const skipped =
        code[0] === FAMILY_CODE_ALPHABET[2] &&
        code[1] === FAMILY_CODE_ALPHABET[1];
      if (!skipped) counts.set(code[0], (counts.get(code[0]) ?? 0) + 1);
    }
    expect(counts.size).toBe(FAMILY_CODE_ALPHABET.length);
    expect(new Set(counts.values()).size).toBe(1);
  });

  it("쓸 수 있는 바이트가 모자라면 짧거나 치우친 코드를 만들지 않고 던진다", () => {
    expect(() =>
      makeFamilyCode(new Uint8Array(FAMILY_CODE_LENGTH - 1)),
    ).toThrow(RangeError);
    expect(() =>
      makeFamilyCode(new Uint8Array(FAMILY_CODE_RANDOM_BYTES).fill(255)),
    ).toThrow(RangeError);
  });
});

describe("넣은 코드 다듬기와 보이는 꼴", () => {
  it("네 자씩 줄표로 끊어 보이고, 보이는 꼴을 다시 넣으면 같은 코드다", () => {
    const code = randomCode();
    const shown = formatFamilyCode(code);
    expect(shown).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(parseFamilyCode(shown)).toBe(code);
  });

  it("작은 글자 · 빈칸 · 여러 줄표 · 전각 글자를 맞춰 준다", () => {
    const code = randomCode();
    const [a, b, c] = formatFamilyCode(code).split("-");
    const fullWidth = [...code]
      .map((ch) => String.fromCharCode(ch.charCodeAt(0) + 0xfee0))
      .join("");
    for (const typed of [
      code,
      code.toLowerCase(),
      ` ${a} ${b}  ${c}\n`,
      `${a}\u2013${b}\u2014${c}`,
      `${a}\u2212${b}\u2011${c}`,
      `${a}\u00a0${b}\u200b${c}`,
      fullWidth,
    ]) {
      expect(parseFamilyCode(typed), JSON.stringify(typed)).toBe(code);
    }
  });

  it("직접 정한 코드는 영문이나 숫자 6자 이상이면 모두 받는다. 숫자만도, 쉬운 것도, 헷갈리는 글자도 받는다", () => {
    expect(FAMILY_CODE_MIN_LENGTH).toBe(6);
    for (const [typed, code] of [
      ["123456", "123456"],
      ["000000", "000000"],
      ["abcdef", "ABCDEF"],
      ["gureum1", "GUREUM1"],
      ["Gureum-IL0", "GUREUMIL0"],
      ["a".repeat(ACCESS_CODE_MAX_LENGTH), "A".repeat(ACCESS_CODE_MAX_LENGTH)],
    ] as const) {
      expect(parseFamilyCode(typed), typed).toBe(code);
      expect(parseFamilyCode(typed.toUpperCase()), typed).toBe(code);
    }
  });

  it("6자보다 짧거나 영문 · 숫자가 아닌 글자가 들면 null", () => {
    for (const typed of [
      "",
      "12345",
      "1-2-3-4-5",
      "     1",
      // 큰 글자로 바꾸면 영문이 되는 글자도 받지 않는다
      ...["가", "_", ".", "é", "ß", "ı"].map((ch) => `gureum${ch}`),
      "a".repeat(ACCESS_CODE_MAX_LENGTH + 1),
    ]) {
      expect(parseFamilyCode(typed), JSON.stringify(typed)).toBeNull();
    }
  });

  it("우리 집이 쓰던 코드의 길이 규칙은 그대로다", () => {
    expect(ACCESS_CODE_MIN_LENGTH).toBe(10);
  });
});

describe("찾기값", () => {
  it("같은 코드와 열쇠는 같은 값, 코드나 열쇠가 다르면 다른 값이고 코드가 드러나지 않는다", async () => {
    const [keyA, keyB] = [randomKeyMaterial(), randomKeyMaterial()];
    const code = randomCode();
    const value = await familyCodeLookup(code, keyA);
    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await familyCodeLookup(code, keyA)).toBe(value);
    expect(await familyCodeLookup(randomCode(), keyA)).not.toBe(value);
    expect(await familyCodeLookup(code, keyB)).not.toBe(value);
    expect(value).not.toContain(code);
  });

  it("같은 글이라도 가족 코드와 복구 코드의 찾기값이 다르고, IP 해시와도 다르다", async () => {
    const key = randomKeyMaterial();
    const code = randomCode();
    const values = [
      await familyCodeLookup(code, key),
      await recoveryCodeLookup(code, key),
      await hashIp(code, key),
    ];
    expect(new Set(values).size).toBe(values.length);
    expect(await recoveryCodeLookup(code, key)).toBe(values[1]);
  });
});
