// 점검 틀용 대역: next/navigation 의 useRouter(쪽을 옮기지 않고 부른 것만 window.__chat.router 에 남긴다).
import { useSyncExternalStore } from "react";

type RouterLog = { refresh: number; push: string[] };

function log(): RouterLog {
  const w = window as unknown as { __chat?: { router: RouterLog } };
  return w.__chat?.router ?? { refresh: 0, push: [] };
}

/** 쪽 길을 따라 화면을 바꾸는 쪽(session-mic 의 flow)이 듣는 알림. 그 밖의 쪽에서는 아무 일도 없다. */
const MOVED = "stub:moved";
const pathNow = () =>
  (window as unknown as { __path?: string }).__path ?? "/session/stub";

export function usePathname() {
  return useSyncExternalStore((changed) => {
    window.addEventListener(MOVED, changed);
    return () => window.removeEventListener(MOVED, changed);
  }, pathNow);
}

const router = {
  push: (href: string) => {
    log().push.push(href);
    (window as unknown as { __path?: string }).__path = href;
    window.dispatchEvent(new Event(MOVED));
  },
  replace: (href: string) => {
    log().push.push(href);
  },
  refresh: () => {
    log().refresh += 1;
  },
  back: () => {},
  forward: () => {},
  prefetch: () => {},
};

export function useRouter() {
  return router;
}
