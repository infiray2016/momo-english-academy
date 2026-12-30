import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InAppNotice } from "@/components/in-app-notice";
import { inAppBrowserOf, outsideUrlOf } from "@/core/speech/in-app";
import { MIC_HELP_LINE, micHelpOf } from "@/core/speech/mic-help";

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

describe("마이크가 막혔을 때 할 일 한 줄(C364)", () => {
  const help = (
    name: string,
    code?: string,
    over: Partial<{
      kind: "needsMic" | "stalled" | "silent";
      inApp: boolean;
      verdict: "ok" | "no-api";
    }> = {},
  ) => {
    const { kind = "needsMic", inApp = false, verdict = "ok" } = over;
    return micHelpOf({ name, verdict }, { kind, code, inApp });
  };
  const here = (line: string) => ({ line, elsewhere: false });
  const safari = { line: MIC_HELP_LINE.openSafari, elsewhere: true };
  const chrome = { line: MIC_HELP_LINE.openChrome, elsewhere: true };

  it("AC-5c 켜면 되는 기기에는 까닭에 맞는 길을 하나만 보인다", () => {
    expect(help("iPad Safari 27.0", "not-allowed")).toEqual(
      here(MIC_HELP_LINE.safari),
    );
    expect(help("iPad Chrome 143", "not-allowed")).toEqual(
      here(MIC_HELP_LINE.iosApp("Chrome")),
    );
    for (const code of ["service-not-allowed", "dictation-disabled"])
      expect(help("iPhone Safari 27.0", code)).toEqual(
        here(MIC_HELP_LINE.dictation),
      );
    for (const name of [
      "Android Chrome 143",
      "Android Samsung Internet 24",
      "Windows Edge 143",
    ])
      expect(help(name, "not-allowed")).toEqual(here(MIC_HELP_LINE.address));
    expect(help("Windows Chrome 143", "audio-capture")).toEqual(
      here(MIC_HELP_LINE.connect),
    );
  });

  it("AC-5c 그 브라우저로는 되지 않으면 되는 브라우저를 알린다", () => {
    expect(
      help("Windows Firefox 150", undefined, { verdict: "no-api" }),
    ).toEqual(chrome);
    expect(help("iPhone KakaoTalk 10", undefined, { inApp: true })).toEqual(
      safari,
    );
    // 마이크는 허용했는데 음성 인식을 내주지 않는 브라우저
    for (const code of ["service-not-allowed", "language-not-supported"])
      expect(help("Android Samsung Internet 24", code)).toEqual(chrome);
    expect(
      help("Android Samsung Internet 24", undefined, { kind: "stalled" }),
    ).toEqual(chrome);
    expect(help("iPhone 기타 브라우저", "service-not-allowed")).toEqual(safari);
  });

  it("AC-5c 할 일을 모르거나 이미 되는 브라우저면 줄을 두지 않는다", () => {
    expect(help("iPad Safari 27.0")).toBeUndefined();
    expect(
      help("Android Chrome 143", "language-not-supported"),
    ).toBeUndefined();
    for (const name of ["iPad Safari 27.0", "Android Chrome 143"])
      expect(help(name, undefined, { kind: "stalled" })).toBeUndefined();
    expect(
      help("Android Samsung Internet 24", "x", { kind: "silent" }),
    ).toBeUndefined();
  });
});
