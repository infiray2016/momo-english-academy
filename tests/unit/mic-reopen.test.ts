// '이 탭을 닫고 새로 열기' 안내(13절 C292 (3)): 문구 두 줄 그대로, 행동은 '홈' 하나(다시 해 보기 없음).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MicReopenGuide } from "@/components/speech/mic-reopen";
import { MIC_REOPEN_TEXT } from "@/core/speech/mic-reopen-text";

vi.mock("client-only", () => ({}));

describe("MicReopenGuide", () => {
  it("제목과 본문을 보이고 행동은 하나뿐이다(단추 · 링크 두 꼴)", () => {
    expect(MIC_REOPEN_TEXT).toEqual({
      title: "마이크가 소리를 못 듣고 있어요",
      body: "이 탭을 닫고 모모를 새로 열어 주세요.",
      resume: "하던 수업은 이어서 할 수 있어요.",
    });
    for (const home of [{ onClick: () => {} }, { href: "/" }]) {
      const html = renderToStaticMarkup(
        createElement(MicReopenGuide, { home }),
      );
      expect(html).toContain(MIC_REOPEN_TEXT.title);
      expect(html).toContain(
        "이 탭을 닫고 모모를 새로 열어 주세요. 하던 수업은 이어서 할 수 있어요.",
      );
      expect(html.match(/<(button|a)\b/g)).toHaveLength(1);
      expect(html).toContain("홈");
      expect(html).not.toContain("다시 해 볼래요");
    }
  });

  it("이어서 할 수 없는 수업(resumable 거짓)이면 둘째 문장만 빠지고 나머지는 같다", () => {
    const home = { onClick: () => {} };
    const html = renderToStaticMarkup(
      createElement(MicReopenGuide, { home, resumable: false }),
    );
    expect(html).toContain(MIC_REOPEN_TEXT.title);
    expect(html).toContain(`>${MIC_REOPEN_TEXT.body}<`);
    expect(html).not.toContain(MIC_REOPEN_TEXT.resume);
    expect(html.match(/<(button|a)\b/g)).toHaveLength(1);
  });

  it("fill 이면 막힘 판과 같은 표지로 큰 판을 채운다", () => {
    const home = { onClick: () => {} };
    const html = renderToStaticMarkup(
      createElement(MicReopenGuide, { home, fill: true }),
    );
    expect(html).toContain("data-stuck-fill");
  });
});
