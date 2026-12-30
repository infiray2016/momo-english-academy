// 앱 안 브라우저(카카오톡 · 네이버 등)에서 기기의 브라우저로 넘기는 주소(13절 C364, 순수 함수). 앱 안 브라우저는 음성 인식이 없거나 마이크를
// 내주지 않아 말하기 · 회화를 할 수 없다. 그래서 막지 않고 Safari · Chrome 으로 옮겨 준다.
// 넘기는 주소의 근거(2026-12-30 확인):
// - 카카오톡 kakaotalk://web/openExternal: 카카오 개발자 포럼(devtalk 140411 · 153714)의 쓰임. 공식 문서는 찾지 못했다.
// - LINE openExternalBrowser=1: LINE 개발 문서의 주소 덧붙임.
// - Android intent: Chrome 의 Android Intents 문서. Chrome 이 없으면 browser_fallback_url 로 간다.
// - iOS x-safari-https: 공식 문서를 찾지 못했다(추측). 안 열리는 앱을 위해 화면에 '주소 복사'를 함께 둔다.
import { browserOf, platformOf } from "./device";

export type InAppBrowser = {
  app: "kakaotalk" | "line" | "other";
  os: "ios" | "android" | "other";
};

/** 기기의 브라우저로 여는 단추의 글(안내 띠와 막힘 판이 같이 쓴다). */
export const OPEN_OUTSIDE_TEXT: Record<InAppBrowser["os"], string> = {
  ios: "Safari 로 열기",
  android: "Chrome 으로 열기",
  other: "브라우저로 열기",
};

/** 이 기기의 갈래. */
export function osOf(
  userAgent: string,
  maxTouchPoints: number,
): InAppBrowser["os"] {
  const platform = platformOf(userAgent, maxTouchPoints);
  if (platform === "iPad" || platform === "iPhone") return "ios";
  return platform === "Android" ? "android" : "other";
}

const APPS = new Map<string, InAppBrowser["app"]>([
  ["KakaoTalk", "kakaotalk"],
  ["LINE", "line"],
]);

/** 앱 안 브라우저면 어느 앱 · 어느 기기인지, 보통 브라우저면 null. */
export function inAppBrowserOf(
  userAgent: string,
  maxTouchPoints: number,
): InAppBrowser | null {
  const browser = browserOf(userAgent);
  if (browser.kind !== "in-app") return null;
  return {
    app: APPS.get(browser.name) ?? "other",
    os: osOf(userAgent, maxTouchPoints),
  };
}

/** 지금 주소를 기기의 브라우저에서 여는 주소. 넘길 길이 없으면 null(주소 복사만). */
export function outsideUrlOf(
  { app, os }: InAppBrowser,
  href: string,
): string | null {
  if (app === "kakaotalk") {
    return `kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`;
  }
  const url = new URL(href);
  if (app === "line") {
    url.searchParams.set("openExternalBrowser", "1");
    return url.href;
  }
  // 아래 두 길은 https 주소만 넘긴다
  if (url.protocol !== "https:") return null;
  const rest = `${url.host}${url.pathname}${url.search}`;
  if (os === "android") {
    return `intent://${rest}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`;
  }
  return os === "ios" ? `x-safari-https://${rest}` : null;
}
