// 합성 소리의 열쇠와 글의 갈래(읽어 주기 AI 음성 plan 묶음 나, spec 설계 1 '캐시 열쇠' · 설계 8 '열쇠' · AC-28f 둘째 판 몫의 열쇠 · AC-28k).
// 열쇠는 칸 하나만 달라도 달라지고, 리전은 들지 않으며, 고정 글만 기록에 열쇠를 남긴다. 해시는 시험이 node:crypto 로 넘긴다.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  normalizeTtsText,
  TTS_KEY_VERSION,
  type TtsKeyParts,
  ttsCacheKey,
  ttsCacheKeyMaterial,
  ttsRecordKeyOf,
  ttsTextKindOf,
} from "@/core/tts/key";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const PARTS: TtsKeyParts = {
  family: "fam_a",
  voice: "en-US-FamA-Alto",
  lang: "en-US",
  rate: 0.9,
  encoding: "mp3",
  text: "Let's start!",
};

describe("열쇠", () => {
  it("SHA-256 16진 글이고 같은 재료면 같다", () => {
    const key = ttsCacheKey(PARTS, sha256);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(ttsCacheKey({ ...PARTS }, sha256)).toBe(key);
  });

  it.each([
    ["family", "fam_b"],
    ["voice", "en-US-FamA-Bass"],
    ["lang", "en-GB"],
    ["rate", 0.91],
    ["encoding", "wav"],
    ["text", "Let's go!"],
  ] as const)("칸 %s 하나만 달라도 열쇠가 달라진다", (field, value) => {
    expect(ttsCacheKey({ ...PARTS, [field]: value }, sha256)).not.toBe(
      ttsCacheKey(PARTS, sha256),
    );
  });

  it("열쇠 판이 재료의 첫 칸이다(판을 올리면 모든 열쇠가 바뀐다)", () => {
    expect(JSON.parse(ttsCacheKeyMaterial(PARTS))[0]).toBe(TTS_KEY_VERSION);
  });

  it("글은 NFC 와 앞뒤 빈칸 정리를 거치고, 빠르기는 소수 둘째 자리 글자다", () => {
    const decomposed = `Cafe${String.fromCharCode(0x301)} time`;
    expect(normalizeTtsText(`  ${decomposed}\n`)).toBe("Café time");
    expect(ttsCacheKey({ ...PARTS, text: `  ${PARTS.text} ` }, sha256)).toBe(
      ttsCacheKey(PARTS, sha256),
    );
    expect(ttsCacheKey({ ...PARTS, rate: 0.9 + 1e-12 }, sha256)).toBe(
      ttsCacheKey(PARTS, sha256),
    );
    expect(JSON.parse(ttsCacheKeyMaterial(PARTS))).toContain("0.90");
  });

  it("칸 사이 경계가 글에 섞이지 않는다", () => {
    const a = ttsCacheKey({ ...PARTS, voice: "a|b", text: "c" }, sha256);
    const b = ttsCacheKey({ ...PARTS, voice: "a", text: "b|c" }, sha256);
    expect(a).not.toBe(b);
  });
});

describe("글의 갈래와 기록 열쇠", () => {
  it("고정 글 · 호칭 든 고정 글 · 그때 만든 글을 가른다", () => {
    expect(ttsTextKindOf({ kind: "fixed", named: false })).toBe("fixed");
    expect(ttsTextKindOf({ kind: "fixed", named: true })).toBe("named");
    expect(ttsTextKindOf({ kind: "made", named: false })).toBe("made");
    expect(ttsTextKindOf({ kind: "made", named: true })).toBe("made");
  });

  it("고정 글만 기록에 열쇠를 남기고 호칭 든 글과 그때 만든 글은 비운다", () => {
    expect(ttsRecordKeyOf("fixed", PARTS, sha256)).toBe(
      ttsCacheKey(PARTS, sha256),
    );
    expect(ttsRecordKeyOf("named", PARTS, sha256)).toBeNull();
    expect(ttsRecordKeyOf("made", PARTS, sha256)).toBeNull();
  });
});
