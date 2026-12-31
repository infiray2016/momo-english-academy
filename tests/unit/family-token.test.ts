// 접근 쿠키 v2 와 v1 읽기(다른 가족 spec 설계 3, 13절 C366).
// 열쇠 재료 · 난수 · 가족 id 는 실행 때 만든다. 시각은 인자로 넘긴다.
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  issueAccessToken,
  PARENT_SESSION_KEY_INFO,
  toBase64Url,
  verifyAccessToken,
} from "@/core/access-token";
import { FIRST_CODE_GENERATION, HOME_FAMILY_ID } from "@/core/family/home";
import {
  FAMILY_KEY_INFO,
  familyHmac,
  issueFamilyToken,
  readFamilyToken,
} from "@/core/family/token";
import { TEST_SETTINGS } from "../fixtures/settings";

const NOW = new Date("2026-12-31T03:00:00Z");
const MS_PER_SECOND = 1000;
const TTL_SECONDS = TEST_SETTINGS["access.cookie_days"].value * 86_400;
const EXPIRES_AT = NOW.getTime() / MS_PER_SECOND + TTL_SECONDS;
const GENERATION = 3;

const nonce = () => new Uint8Array(randomBytes(16));
const randomKeyMaterial = () => randomBytes(32).toString("base64url");
/** 첫 글자를 바꾼다(끝 글자의 낮은 비트는 채움 비트라 바뀌어도 같은 바이트가 될 수 있다). */
const flip = (text: string) =>
  `${text.startsWith("A") ? "B" : "A"}${text.slice(1)}`;

async function v2(over: Partial<Parameters<typeof issueFamilyToken>[0]> = {}) {
  const input = {
    keyMaterial: randomKeyMaterial(),
    familyId: randomUUID() as string,
    generation: GENERATION,
    now: NOW,
    ttlSeconds: TTL_SECONDS,
    nonce: nonce(),
    ...over,
  };
  return { ...input, token: await issueFamilyToken(input) };
}
const v1 = (keyMaterial: string, info?: string) =>
  issueAccessToken({
    keyMaterial,
    now: NOW,
    ttlSeconds: TTL_SECONDS,
    nonce: nonce(),
    ...(info ? { info } : {}),
  });

describe("접근 쿠키 v2", () => {
  it("v2.<만료 초>.<가족 id>.<세대>.<난수>.<서명> 꼴이고, 읽으면 가족과 세대가 나온다", async () => {
    const { token, familyId, keyMaterial } = await v2();
    const parts = token.split(".");
    expect(parts.slice(0, 4)).toEqual([
      "v2",
      String(EXPIRES_AT),
      familyId,
      String(GENERATION),
    ]);
    expect(parts).toHaveLength(6);
    expect(token).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(await readFamilyToken(token, { keyMaterial, now: NOW })).toEqual({
      familyId,
      generation: GENERATION,
    });
  });

  it("만료 초가 되면 무효다", async () => {
    const { token, keyMaterial } = await v2();
    const at = (seconds: number) =>
      readFamilyToken(token, {
        keyMaterial,
        now: new Date(seconds * MS_PER_SECOND),
      });
    expect(await at(EXPIRES_AT - 1)).not.toBeNull();
    expect(await at(EXPIRES_AT)).toBeNull();
    expect(await at(EXPIRES_AT + 1)).toBeNull();
  });

  it("만료 · 가족 id · 세대 · 난수 · 서명 가운데 하나만 바꿔도 무효다", async () => {
    const { token, keyMaterial } = await v2();
    const other = await v2({ keyMaterial });
    const parts = token.split(".");
    const swap = (index: number, value: string) =>
      parts.map((part, i) => (i === index ? value : part)).join(".");
    const forged = {
      만료: swap(1, String(EXPIRES_AT + 1)),
      "다른 가족": swap(2, other.familyId),
      "우리 집": swap(2, HOME_FAMILY_ID),
      "다음 세대": swap(3, String(GENERATION + 1)),
      "앞 세대": swap(3, String(GENERATION - 1)),
      난수: swap(4, flip(parts[4])),
      서명: swap(5, flip(parts[5])),
      "다른 쿠키의 서명": swap(5, other.token.split(".")[5]),
    };
    for (const [name, value] of Object.entries(forged)) {
      expect(
        await readFamilyToken(value, { keyMaterial, now: NOW }),
        name,
      ).toBeNull();
    }
  });

  it("다른 열쇠로 서명한 쿠키와 빈 값 · 열쇠 없음은 무효다", async () => {
    const { token, keyMaterial } = await v2();
    const read = (value: string | null | undefined, key: string | null) =>
      readFamilyToken(value, { keyMaterial: key, now: NOW });
    expect(await read(token, randomKeyMaterial())).toBeNull();
    expect(await read(token, null)).toBeNull();
    expect(await read(token, "")).toBeNull();
    for (const empty of [undefined, null, ""])
      expect(await read(empty, keyMaterial)).toBeNull();
  });

  it("서명이 맞아도 꼴이 어긋난 값은 무효다", async () => {
    const keyMaterial = randomKeyMaterial();
    const id = randomUUID();
    const n = toBase64Url(nonce());
    const signed = async (body: string) =>
      `${body}.${await familyHmac(body, keyMaterial, FAMILY_KEY_INFO.cookie)}`;
    const read = async (body: string) =>
      readFamilyToken(await signed(body), { keyMaterial, now: NOW });
    expect(await read(`v2.${EXPIRES_AT}.${id}.1.${n}`)).not.toBeNull();
    for (const body of [
      `v2.${EXPIRES_AT}.${id}.0.${n}`,
      `v2.${EXPIRES_AT}.${id}.01.${n}`,
      `v2.${EXPIRES_AT}.${id}.-1.${n}`,
      `v2.${EXPIRES_AT}.${id}.1e3.${n}`,
      `v2.${EXPIRES_AT}.${id}.99999999999999999999.${n}`,
      `v2.${EXPIRES_AT}.${id.toUpperCase()}x.1.${n}`,
      `v2.${EXPIRES_AT}.home.1.${n}`,
      `v2..${id}.1.${n}`,
      `v2.x${EXPIRES_AT}.${id}.1.${n}`,
      `v2.${EXPIRES_AT}.${id}.1.${n}.x`,
      `v2.${EXPIRES_AT}.${id}.1`,
      `v3.${EXPIRES_AT}.${id}.1.${n}`,
      `V2.${EXPIRES_AT}.${id}.1.${n}`,
    ]) {
      expect(await read(body), body).toBeNull();
    }
  });

  it("가족 id 나 세대의 꼴이 틀리면 만들지 않는다(쿠키에 이름이 들지 않게)", async () => {
    for (const over of [
      { familyId: "구름네" },
      { familyId: "" },
      { familyId: `${randomUUID()}.1` },
      { generation: 0 },
      { generation: 1.5 },
      { generation: Number.NaN },
      { generation: Number.MAX_SAFE_INTEGER + 1 },
      { keyMaterial: "" },
    ]) {
      await expect(v2(over), JSON.stringify(over)).rejects.toBeInstanceOf(
        RangeError,
      );
    }
  });
});

describe("접근 쿠키 v1", () => {
  it("v1 쿠키는 우리 집의 세대 1 로 읽는다", async () => {
    const keyMaterial = randomKeyMaterial();
    expect(
      await readFamilyToken(await v1(keyMaterial), { keyMaterial, now: NOW }),
    ).toEqual({
      familyId: HOME_FAMILY_ID,
      generation: FIRST_CODE_GENERATION,
    });
  });

  it("만료됐거나 고쳤거나 다른 열쇠의 v1 쿠키는 무효다", async () => {
    const keyMaterial = randomKeyMaterial();
    const token = await v1(keyMaterial);
    const [version, expires, n, signature] = token.split(".");
    const read = (value: string, now = NOW, key = keyMaterial) =>
      readFamilyToken(value, { keyMaterial: key, now });
    expect(await read(token, new Date(EXPIRES_AT * MS_PER_SECOND))).toBeNull();
    expect(await read(token, NOW, randomKeyMaterial())).toBeNull();
    for (const parts of [
      [version, String(Number(expires) + 1), n, signature],
      [version, expires, flip(n), signature],
      [version, expires, n, flip(signature)],
      [version, expires, n],
    ]) {
      expect(await read(parts.join("."))).toBeNull();
    }
  });

  it("부모 세션 토큰은 접근 쿠키로 쓸 수 없다", async () => {
    const keyMaterial = randomKeyMaterial();
    const parent = await v1(keyMaterial, PARENT_SESSION_KEY_INFO);
    expect(await readFamilyToken(parent, { keyMaterial, now: NOW })).toBeNull();
  });
});

describe("v1 과 v2 를 섞은 값", () => {
  it("판만 바꾸거나 칸 · 서명을 서로 옮겨 붙이면 무효다", async () => {
    const { token, familyId, keyMaterial } = await v2();
    const old = await v1(keyMaterial);
    const [, exp2, , gen, n2, sig2] = token.split(".");
    const [, exp1, n1, sig1] = old.split(".");
    const mixed = [
      // v2 를 v1 으로 부르기: 칸을 그대로, 칸을 넷으로 줄여서
      ["v1", exp2, familyId, gen, n2, sig2],
      ["v1", exp2, n2, sig2],
      // v1 에 가족과 세대를 끼워 v2 로 부르기
      ["v2", exp1, n1, sig1],
      ["v2", exp1, familyId, gen, n1, sig1],
      ["v1", exp1, familyId, gen, n1, sig1],
      // 서명만 맞바꾸기
      ["v2", exp2, familyId, gen, n2, sig1],
      ["v1", exp1, n1, sig2],
      // 판이 없거나 이어 붙인 값
      [exp2, familyId, gen, n2, sig2],
      [old, token],
      [token, old],
    ].map((parts) => parts.join("."));
    for (const value of mixed) {
      expect(
        await readFamilyToken(value, { keyMaterial, now: NOW }),
        value,
      ).toBeNull();
    }
  });

  it("v1 만 아는 앱은 v2 쿠키를 받지 않고, v1 의 용도로 서명한 v2 꼴도 무효다", async () => {
    const { token, keyMaterial } = await v2();
    expect(await verifyAccessToken(token, { keyMaterial, now: NOW })).toBe(
      false,
    );
    // v1 용도의 열쇠로 v2 몸통에 서명한 값(열쇠의 용도가 서로 다르다)
    const wrongPurpose = await Promise.all(
      Object.values(FAMILY_KEY_INFO)
        .filter((info) => info !== FAMILY_KEY_INFO.cookie)
        .map(async (info) => {
          const body = token.split(".").slice(0, 5).join(".");
          return `${body}.${await familyHmac(body, keyMaterial, info)}`;
        }),
    );
    expect(wrongPurpose.length).toBeGreaterThan(0);
    for (const value of wrongPurpose) {
      expect(
        await readFamilyToken(value, { keyMaterial, now: NOW }),
      ).toBeNull();
    }
  });
});

describe("proxy 에서 쓰는 모듈", () => {
  it("token.ts 와 home.ts 는 server-only 와 Node 내장 모듈을 가져오지 않는다", () => {
    for (const name of ["token.ts", "home.ts"]) {
      const source = readFileSync(
        join(import.meta.dirname, "../../src/core/family", name),
        "utf8",
      );
      const imports = [
        ...source.matchAll(/from\s+"([^"]+)"|import\s+"([^"]+)"/g),
      ]
        .map((m) => m[1] ?? m[2])
        .filter((path) => !path.startsWith("@/core/"));
      expect(imports, name).toEqual([]);
    }
  });
});
