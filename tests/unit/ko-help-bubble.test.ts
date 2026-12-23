// 한국어 도움 곁 말풍선 · 이어받은 차례의 도움(13절 C266): 한국어 답 아래에 영어 문장(24px, 굵게)과 바로 아래 한국어 뜻을 모든 단계에서 함께 둔다.
// 1~3단계의 '알려 준 말 듣기' 단추와 소리가 안 났을 때의 안내는 그대로다. 그린 글만 본다(서버 렌더 — 기기 · DB 없음).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("client-only", () => ({}));

import {
  KO_HELP_TEXT,
  KoCarryHelp,
  KoHelpBubble,
  type KoHelpExchange,
} from "@/components/conversation/ko-help-bubble";

const SAY = "이렇게 말하면 돼. 잘 듣고 따라 말해 봐!";
const EN = "I am {NAME}. I like clams.";
const KO = "나는 {NAME}이야. 나는 조개를 좋아해.";
const count = (html: string, part: string) => html.split(part).length - 1;

const bubble = (over: Partial<KoHelpExchange> = {}) =>
  renderToStaticMarkup(
    createElement(KoHelpBubble, {
      exchange: {
        key: "4:1",
        question: "조개 좋아한다고 어떻게 말해?",
        sayKo: SAY,
        shownEn: EN,
        shownKo: KO,
        listenButton: true,
        retry: "none",
        ...over,
      },
      englishName: "Momo",
      canReplay: true,
      onReplay: () => {},
      onNext: () => {},
    }),
  );

describe("C266 한국어 도움 곁 말풍선", () => {
  it("C272(화면 검토 M-3) 아이 질문이 바로 위 말풍선에 맞닿지 않게 문답 한 짝의 위에 12px 를 비운다", () => {
    expect(bubble()).toMatch(/^<div data-ko-exchange="" class="mt-3 /);
  });

  it("모든 단계: 한국어 답 → 영어 문장(24px 굵게) → 한국어 뜻 차례이고 이름 자리는 채운다", () => {
    for (const listenButton of [true, false]) {
      const html = bubble({ listenButton });
      const at = [SAY, "I am Momo. I like clams.", "나는 Momo이야."].map((t) =>
        html.indexOf(t),
      );
      expect(at.every((i) => i >= 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(html).not.toContain("{NAME}");
      const taught = /<span[^>]*data-ko-taught=""[^>]*>/.exec(html);
      expect(taught?.[0]).toContain('lang="en"');
      expect(taught?.[0]).toContain("text-2xl");
      expect(taught?.[0]).toContain("font-bold");
      expect(html).toMatch(/<span lang="ko" data-ko-taught-ko=""/);
    }
  });

  it("1~3단계는 영어 글이 누르는 것이 아니고 '알려 준 말 듣기' 단추 하나를 두며, 4단계부터는 영어 글이 단추다", () => {
    const low = bubble();
    expect(low).not.toContain("data-ko-taught-replay");
    expect(low).not.toContain(KO_HELP_TEXT.replayAgain);
    expect(count(low, 'data-ko-replay=""')).toBe(1);
    expect(low.indexOf("조개를 좋아해.")).toBeLessThan(
      low.indexOf(KO_HELP_TEXT.replayTaught),
    );
    const high = bubble({ listenButton: false });
    expect(high).not.toContain("data-ko-replay");
    // 고침 1 M-1 · M-2: 영어 글과 뜻이 한 단추에 묶이고(누르는 곳 56px 이상) 스피커 그림과 '다시 듣기' 이름이 붙는다
    const button =
      /<button[^>]*data-ko-taught-replay=""[\s\S]*?<\/button>/.exec(high)?.[0];
    expect(button).toContain("min-h-14");
    expect(button).toContain("I am Momo. I like clams.");
    expect(button).toContain("조개를 좋아해.");
    expect(button).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(button).toContain(
      `<span class="sr-only">${KO_HELP_TEXT.replayAgain}</span>`,
    );
  });

  it("고침 1 I-1: 1~3단계의 '알려 준 말 듣기'는 영어 글 · 뜻과 한 줄에 놓이고(좁으면 아래로), 이어받은 차례도 같은 꼴이다", () => {
    const row =
      /data-ko-row="" class="[^"]*flex-wrap[^"]*">[\s\S]*data-ko-taught=""[\s\S]*data-ko-taught-ko=""[\s\S]*data-ko-replay=""/;
    expect(bubble()).toMatch(row);
    expect(
      renderToStaticMarkup(
        createElement(KoCarryHelp, {
          sound: { shownEn: EN, shownKo: KO },
          englishName: "Momo",
          disabled: false,
          onReplay: () => {},
        }),
      ),
    ).toMatch(row);
  });

  it("뜻이 비면 영어 글만, 옛 1~3단계 행(글 없음)은 듣기 단추만, 표현이 없는 답은 한국어 답만 둔다", () => {
    const noMeaning = bubble({ shownKo: undefined });
    expect(noMeaning).toContain("I am Momo.");
    expect(noMeaning).not.toContain("data-ko-taught-ko");
    const old = bubble({ shownEn: undefined, shownKo: undefined });
    expect(old).not.toContain("data-ko-taught");
    expect(count(old, 'data-ko-replay=""')).toBe(1);
    const meaning = bubble({
      shownEn: undefined,
      shownKo: undefined,
      listenButton: false,
    });
    expect(meaning).toContain(SAY);
    expect(meaning).not.toContain("data-ko-taught");
    expect(meaning).not.toContain("data-ko-replay");
  });

  it("1~3단계에서 소리가 안 났을 때도 영어 글과 뜻은 남고 안내와 큰 단추 하나를 둔다", () => {
    const html = bubble({ retry: "retry" });
    expect(html).toContain("I am Momo.");
    expect(html).toContain("data-ko-taught-ko");
    expect(html).toContain('data-ko-retry="retry"');
    expect(html).toContain('data-retry-size="big"');
    expect(count(html, 'data-ko-replay=""')).toBe(1);
  });

  it("이어받은 차례: 영어 글 · 한국어 뜻 · 듣기 단추를 함께 두고, 옛 행은 단추만 둔다", () => {
    const carry = (sound: { shownEn?: string; shownKo?: string }) =>
      renderToStaticMarkup(
        createElement(KoCarryHelp, {
          sound,
          englishName: "Momo",
          disabled: false,
          onReplay: () => {},
        }),
      );
    const html = carry({ shownEn: EN, shownKo: KO });
    expect(html).toContain("I am Momo.");
    expect(html).toContain("조개를 좋아해.");
    expect(count(html, 'data-ko-replay=""')).toBe(1);
    const old = carry({});
    expect(old).not.toContain("data-ko-taught");
    expect(count(old, 'data-ko-replay=""')).toBe(1);
  });
});
