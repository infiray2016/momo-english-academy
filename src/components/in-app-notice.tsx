"use client";

// 메신저(카카오톡 · LINE) 안에서 연 때의 안내 띠(13절 C364). 말하기 · 회화는 마이크가 있어야 하므로 기기의 브라우저로 옮긴다. 카카오톡은
// 들어오자마자 한 번 저절로 옮기고, LINE 은 단추로 옮긴다. 화면을 막지 않는다(닫을 수 있음). 네이버 같은 다른 앱에는 띠를 두지 않는다 —
// 마이크가 되는지 먼저 써 보고, 안 될 때 막힘 판이 다른 브라우저를 권한다.
// 초대 링크로 연 때는 # 뒤의 코드까지 넘긴다. 코드 넣기 화면이 먼저 주소에서 지우므로 lib/link-code 가 다시 붙인다(13절 C367).
// 모든 쪽에 실리므로 기기 판정과 React 만 가져온다. 접근 코드를 넣기 전 화면에서도 돈다.
import { useEffect, useState } from "react";
import {
  type InAppBrowser,
  inAppBrowserOf,
  outsideUrlOf,
} from "@/core/speech/in-app";
import { hrefWithLinkCode } from "@/lib/link-code";

export const IN_APP_TEXT = {
  title: "말하기와 회화는 여기에서 마이크를 쓸 수 없어요",
  /** 카카오톡 · LINE 은 그 기기에 정해 둔 브라우저로 연다. */
  openDefault: "브라우저로 열기",
  copy: "주소 복사",
  copied: "복사했어요. Safari 나 Chrome 에 붙여 넣어 주세요",
  /** 복사가 안 되는 앱에서는 주소를 글로 보인다(옮기는 단추도 안 될 때의 마지막 길). */
  copyFailed: (href: string) =>
    `Safari 나 Chrome 에 이 주소를 넣어 주세요: ${href}`,
  close: "닫기",
} as const;

/** 이 창에서 이미 옮겨 보았거나 닫은 표시(창마다 — sessionStorage). */
export const IN_APP_KEY = "momo.in-app.v1";
type Mark = "opened" | "closed";

function readMark(): string | null {
  try {
    return window.sessionStorage.getItem(IN_APP_KEY);
  } catch {
    return null;
  }
}
function writeMark(mark: Mark): boolean {
  try {
    window.sessionStorage.setItem(IN_APP_KEY, mark);
    return true;
  } catch {
    return false;
  }
}

const BUTTON =
  "min-h-14 rounded-2xl px-5 text-xl font-bold focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function InAppNotice() {
  const [found, setFound] = useState<
    { browser: InAppBrowser; url: string | null } | undefined
  >();
  const [status, setStatus] = useState("");

  useEffect(() => {
    const browser = inAppBrowserOf(
      navigator.userAgent,
      navigator.maxTouchPoints,
    );
    if (browser === null || browser.app === "other" || readMark() === "closed")
      return;
    const url = outsideUrlOf(browser, hrefWithLinkCode());
    setFound({ browser, url });
    // 표시를 남길 수 없으면 쪽마다 되풀이해 옮기게 되므로 단추로만 옮긴다
    if (browser.app !== "kakaotalk" || url === null || readMark() !== null)
      return;
    if (writeMark("opened")) window.location.assign(url);
  }, []);

  if (found === undefined) return null;
  const { browser, url } = found;

  /** 옮기는 주소는 누를 때의 쪽으로 다시 만든다(이 띠는 쪽을 옮겨도 남는다). */
  const fresh = () => outsideUrlOf(browser, hrefWithLinkCode());
  return (
    <>
      {/* 띠가 덮는 만큼 쪽 끝을 늘려, 맨 아래 단추도 넘겨서 누를 수 있게 한다 */}
      <div aria-hidden className="h-48 max-sm:h-72" />
      <aside
        data-in-app-notice={browser.app}
        className="fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-3 border-t-2 border-ink-soft bg-paper px-6 py-4 text-ink"
      >
        <p className="text-center text-xl break-keep">{IN_APP_TEXT.title}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {url === null ? null : (
            <a
              href={url}
              onClick={(event) => {
                event.currentTarget.href = fresh() ?? url;
              }}
              className={`${BUTTON} flex items-center bg-ink text-paper`}
            >
              {IN_APP_TEXT.openDefault}
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              const copying = navigator.clipboard?.writeText(
                hrefWithLinkCode(),
              );
              if (copying === undefined) {
                setStatus(IN_APP_TEXT.copyFailed(hrefWithLinkCode()));
                return;
              }
              copying.then(
                () => setStatus(IN_APP_TEXT.copied),
                () => setStatus(IN_APP_TEXT.copyFailed(hrefWithLinkCode())),
              );
            }}
            className={`${BUTTON} border-2 border-ink-soft bg-paper`}
          >
            {IN_APP_TEXT.copy}
          </button>
          <button
            type="button"
            onClick={() => {
              writeMark("closed");
              setFound(undefined);
            }}
            className={`${BUTTON} border-2 border-ink-soft bg-paper`}
          >
            {IN_APP_TEXT.close}
          </button>
        </div>
        <p
          role="status"
          className="max-w-full break-all text-center text-lg empty:hidden"
        >
          {status}
        </p>
      </aside>
    </>
  );
}
