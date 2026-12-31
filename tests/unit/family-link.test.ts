// 초대 링크와 PIN 다시 정하기 링크의 꼴, # 뒤의 코드를 읽고 지우기, 메신저 밖의 브라우저로 넘기기(다른 가족 spec 설계 2, 13절 C367 · C370).
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FAMILY_CODE_RANDOM_BYTES,
  makeFamilyCode,
  parseFamilyCode,
} from "@/core/family/code";
import { inviteLink, JOIN_PATH, pinResetLink } from "@/core/family/link";
import { outsideUrlOf } from "@/core/speech/in-app";

const ADDRESS = "https://app.example";
const code = makeFamilyCode(
  new Uint8Array(randomBytes(FAMILY_CODE_RANDOM_BYTES)),
);

describe("링크의 꼴", () => {
  it("코드는 # 뒤에만 있어 서버로 가는 부분에는 없다", () => {
    for (const [link, path] of [
      [inviteLink(ADDRESS, code), JOIN_PATH],
      [inviteLink(`${ADDRESS}/`, code), JOIN_PATH],
      [pinResetLink(ADDRESS, code), "/parent"],
    ] as const) {
      const url = new URL(link);
      expect(url.origin).toBe(ADDRESS);
      expect(`${url.pathname}${url.search}`).toBe(path);
      expect(parseFamilyCode(url.hash.slice(1))).toBe(code);
    }
  });
});

describe("링크의 코드 읽기", () => {
  const replaced: { state: unknown; url: string }[] = [];
  let lib: typeof import("@/lib/link-code");

  const visit = (href: string) => {
    const location = new URL(href);
    vi.stubGlobal("window", {
      location,
      history: {
        state: { __NA: true },
        replaceState: (state: unknown, _title: string, url: string) => {
          replaced.push({ state, url });
          location.href = new URL(url, location).href;
        },
      },
    });
  };
  beforeEach(async () => {
    vi.useFakeTimers();
    replaced.length = 0;
    vi.resetModules();
    lib = await import("@/lib/link-code");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("읽은 즉시 주소에서 지우고, 두 번 불러도 같은 값이다", () => {
    visit(inviteLink(ADDRESS, code));
    expect(lib.takeLinkCode(JOIN_PATH)).toBe(code);
    expect(window.location.href).toBe(`${ADDRESS}/join`);
    expect(replaced).toEqual([{ state: { __NA: true }, url: "/join" }]);
    expect(lib.takeLinkCode(JOIN_PATH)).toBe(code);
    expect(replaced).toHaveLength(1);
  });

  it("Next 라우터가 기억하는 주소도 지운다(쪽을 다시 그릴 때 코드가 주소에 되살아나지 않게)", () => {
    visit(inviteLink(ADDRESS, code));
    lib.takeLinkCode(JOIN_PATH);
    vi.runAllTimers();
    // 기록 값 없이 부른 것만 라우터가 받아 간다
    expect(replaced.slice(1)).toEqual([{ state: null, url: "/join" }]);
  });

  it("그사이 다른 쪽으로 갔으면 주소를 건드리지 않는다", () => {
    visit(inviteLink(ADDRESS, code));
    lib.takeLinkCode(JOIN_PATH);
    visit(`${ADDRESS}/parent`);
    vi.runAllTimers();
    expect(replaced).toHaveLength(1);
  });

  it("다른 쪽의 # 과 빈 # 은 읽지 않는다", () => {
    for (const href of [
      `${ADDRESS}/parent/settings#devices`,
      `${ADDRESS}/join#`,
      `${ADDRESS}/join`,
    ]) {
      visit(href);
      expect(lib.takeLinkCode(JOIN_PATH), href).toBe("");
    }
    expect(replaced).toEqual([]);
  });

  it("카카오톡과 LINE 에서 다른 브라우저로 옮길 때, 주소에서 지운 뒤에도 코드가 함께 간다", () => {
    const link = inviteLink(ADDRESS, code);
    for (const readFirst of [false, true]) {
      visit(link);
      if (readFirst) lib.takeLinkCode(JOIN_PATH);
      const href = lib.hrefWithLinkCode();
      expect(href).toBe(link);
      const kakao = outsideUrlOf({ app: "kakaotalk", os: "ios" }, href);
      expect(new URL(kakao ?? "").searchParams.get("url")).toBe(link);
      const line = new URL(
        outsideUrlOf({ app: "line", os: "ios" }, href) ?? "",
      );
      expect(line.hash).toBe(`#${code}`);
      expect(line.searchParams.get("openExternalBrowser")).toBe("1");
    }
  });

  it("쓰지 않기로 한 링크의 코드는 넘기지 않는다", () => {
    visit(inviteLink(ADDRESS, code));
    lib.takeLinkCode(JOIN_PATH);
    lib.dropLinkCode();
    expect(lib.takeLinkCode(JOIN_PATH)).toBe("");
    expect(lib.hrefWithLinkCode()).toBe(`${ADDRESS}/join`);
  });
});
