import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InAppNotice } from "@/components/in-app-notice";
import { inAppBrowserOf, outsideUrlOf } from "@/core/speech/in-app";
import { MIC_HELP_LINE, micHelpLineOf } from "@/core/speech/mic-help";

const IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const HREF = "https://momo.example/talk/lessons?day=1&x=a b";

describe("앱 안 브라우저에서 기기의 브라우저로(C364)", () => {
  it("AC-5c 앱 안 브라우저만 가르고, 보통 브라우저는 null 이다", () => {
    expect(inAppBrowserOf(`${IOS} Mobile/15E148 KAKAOTALK 10.4.5`, 5)).toEqual({
      app: "kakaotalk",
      os: "ios",
    });
    expect(inAppBrowserOf(`${ANDROID} KAKAOTALK 10.4.5`, 5)).toEqual({
      app: "kakaotalk",
      os: "android",
    });
    expect(
      inAppBrowserOf(`${IOS} Mobile/15E148 Safari Line/14.1.0`, 5),
    ).toEqual({ app: "line", os: "ios" });
    expect(
      inAppBrowserOf(
        `${IOS} Mobile/15E148 NAVER(inapp; search; 2000; 12.0.0)`,
        5,
      ),
    ).toEqual({ app: "other", os: "ios" });
    for (const ua of [
      ANDROID,
      `${IOS} Version/26.0 Mobile/15E148 Safari/604.1`,
      `${IOS} CriOS/143.0 Mobile/15E148 Safari/604.1`,
      `${ANDROID} SamsungBrowser/24.0`,
    ])
      expect(inAppBrowserOf(ua, 5)).toBeNull();
  });

  it("AC-5c 넘기는 주소는 지금 쪽을 그대로 싣고, https 가 아니면 카카오톡 · LINE 밖에서는 없다", () => {
    const kakao = outsideUrlOf({ app: "kakaotalk", os: "ios" }, HREF);
    expect(kakao).toBe(
      `kakaotalk://web/openExternal?url=${encodeURIComponent(HREF)}`,
    );
    expect(
      new URL(
        outsideUrlOf({ app: "line", os: "ios" }, HREF) ?? "",
      ).searchParams.get("openExternalBrowser"),
    ).toBe("1");
    expect(outsideUrlOf({ app: "other", os: "android" }, HREF)).toBe(
      `intent://momo.example/talk/lessons?day=1&x=a%20b#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(HREF)};end`,
    );
    expect(outsideUrlOf({ app: "other", os: "ios" }, HREF)).toBe(
      "x-safari-https://momo.example/talk/lessons?day=1&x=a%20b",
    );
    expect(outsideUrlOf({ app: "other", os: "other" }, HREF)).toBeNull();
    expect(
      outsideUrlOf({ app: "other", os: "ios" }, "http://localhost:3100/"),
    ).toBeNull();
  });

  it("서버 그림에는 띠가 없다", () => {
    expect(renderToStaticMarkup(createElement(InAppNotice))).toBe("");
  });
});

describe("마이크를 켜는 길 한 줄(C364)", () => {
  const ok = (name: string) => ({ name, verdict: "ok" as const });
  it("AC-5c 기기와 까닭에 맞는 길을 하나만 보인다", () => {
    const line = (name: string, code?: string, inApp = false) =>
      micHelpLineOf(ok(name), code, inApp);
    expect(line("iPad Safari 27.0", "not-allowed")).toBe(MIC_HELP_LINE.safari);
    expect(line("iPad Chrome 143", "not-allowed")).toBe(
      MIC_HELP_LINE.iosApp("Chrome"),
    );
    expect(line("iPad Safari 27.0", "service-not-allowed")).toBe(
      MIC_HELP_LINE.dictation,
    );
    expect(line("Android Chrome 143", "not-allowed")).toBe(
      MIC_HELP_LINE.address,
    );
    expect(line("Windows Edge 143", "service-not-allowed")).toBe(
      MIC_HELP_LINE.address,
    );
    expect(line("Windows Chrome 143", "audio-capture")).toBe(
      MIC_HELP_LINE.connect,
    );
    // 까닭을 모르면 줄을 두지 않는다
    expect(line("iPad Safari 27.0")).toBeUndefined();
    expect(line("iPad Safari 27.0", "stalled")).toBeUndefined();
  });

  it("AC-5c 인식 API 가 없거나 앱 안 화면이면 되는 브라우저를 알린다", () => {
    expect(
      micHelpLineOf(
        { name: "Windows Firefox 150", verdict: "no-api" },
        undefined,
        false,
      ),
    ).toBe(MIC_HELP_LINE.openChrome);
    expect(micHelpLineOf(ok("iPhone KakaoTalk 10"), undefined, true)).toBe(
      MIC_HELP_LINE.openSafari,
    );
    expect(
      micHelpLineOf(ok("iPhone 기타 브라우저"), "service-not-allowed", false),
    ).toBe(MIC_HELP_LINE.openSafari);
  });
});
