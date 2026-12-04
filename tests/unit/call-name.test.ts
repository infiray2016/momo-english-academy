// 호칭 함수(AI 음성 spec 설계 6 '호칭을 정하는 규칙' · 미결 5 · AC-28q 의 호칭 몫, plan 정한 것 13 · 묶음 바-2). 이름은 지어낸 것만 쓴다.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { callNameOf } from "@/core/profile/call-name";

const REPO_ROOT = join(import.meta.dirname, "../..");

/** 이름 자리를 채우는 서버 다섯(회화 화면 자료 · 말하기 · 쓰기 두 곳 · 세션, plan '바뀌는 파일' 바-2 행). */
const FILL_SERVERS = [
  "src/server/conversation/index.ts",
  "src/server/speaking/index.ts",
  "src/server/writing/index.ts",
  "src/server/writing/composition.ts",
  "src/server/session/index.ts",
] as const;

describe("AC-28q 호칭 함수", () => {
  it("AC-28q 닉네임이 있으면 닉네임을, 없으면 영어 이름을 낸다", () => {
    expect(callNameOf({ englishName: "Momo", nickname: "Sky" })).toBe("Sky");
    expect(callNameOf({ englishName: "Momo", nickname: null })).toBe("Momo");
    expect(callNameOf({ englishName: "Momo", nickname: undefined })).toBe(
      "Momo",
    );
  });

  it("AC-28q 빈 닉네임 · 빈칸뿐인 닉네임은 없는 것으로 보고, 닉네임 앞뒤 빈칸은 뺀다", () => {
    expect(callNameOf({ englishName: "Momo", nickname: "" })).toBe("Momo");
    expect(callNameOf({ englishName: "Momo", nickname: "   " })).toBe("Momo");
    expect(callNameOf({ englishName: "Momo", nickname: " Sunny " })).toBe(
      "Sunny",
    );
  });

  it("AC-28q 수업 낱말과 같은 닉네임(Rose · Sunny · Sky)도 그대로 호칭이다", () => {
    for (const nickname of ["Rose", "Sunny", "Sky"])
      expect(callNameOf({ englishName: "Momo", nickname })).toBe(nickname);
  });

  it("AC-28q 회화 화면 자료와 쓰기 · 말하기 · 세션 서버가 같은 호칭 함수로 이름 자리를 채운다(프로필 영어 이름을 따로 쓰는 자리가 없다)", () => {
    for (const path of FILL_SERVERS) {
      const source = readFileSync(join(REPO_ROOT, path), "utf8");
      expect(source, path).toContain('from "@/core/profile/call-name"');
      // 프로필 영어 이름을 읽는 자리는 모두 호칭 함수의 인자다
      const reads = source.match(/profile\.englishName/g)?.length ?? 0;
      const viaCallName =
        source.match(/callNameOf\(\{\s*englishName: profile\.englishName,/g)
          ?.length ?? 0;
      expect(reads, path).toBeGreaterThan(0);
      expect(viaCallName, path).toBe(reads);
      // 닉네임을 따로 고르는 옛 꼴이 남지 않는다
      expect(source, path).not.toMatch(/toriNickname\s*\?\?/);
    }
  });
});
