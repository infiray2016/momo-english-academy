// 기기 표지 momo.child.v1(여러 자녀 spec 설계 2, 13절 C356). 지금 아이를 정하는 쿠키는 화면에서 읽을 수 없으므로, 아이 id 만 담은 표지를 이 브라우저의
// localStorage 에 함께 둔다. 두 창으로 열어 둔 때와 '뒤로'로 앞 화면이 되살아난 때, 화면이 그려진 아이와 표지가 다르면 홈을 새로 연다.
// 정본은 쿠키다. 표지가 틀리거나 저장소를 쓸 수 없어도 서버가 다른 아이의 요청을 거부한다.
import type { ScreenChild } from "@/core/profile/current-child";

export const CHILD_MARK_KEY = "momo.child.v1";
const HOME_PATH = "/";

function withStorage<T>(work: (storage: Storage) => T): T | undefined {
  try {
    return work(window.localStorage);
  } catch {
    return undefined;
  }
}

function readChildMark(): string | undefined {
  return withStorage((s) => s.getItem(CHILD_MARK_KEY)) ?? undefined;
}

/** 이 기기에서 고른 아이를 적는다(쿠키를 바꾼 바로 뒤). */
export function writeChildMark(childId: string): void {
  withStorage((s) => s.setItem(CHILD_MARK_KEY, childId));
}

/** 홈을 문서째 새로 연다. 표지를 먼저 지워, 표지만 낡았던 때에도 새 홈이 제 아이로 다시 적고 되풀이하지 않는다. */
export function openHomeAfresh(): void {
  withStorage((s) => s.removeItem(CHILD_MARK_KEY));
  window.location.replace(HOME_PATH);
}

/**
 * 화면이 그려진 아이와 표지를 견준다: 처음 한 번, 다른 창이 표지를 바꿀 때, 화면이 다시 보일 때. 표지가 없으면 견주지 않고, 아이가 둘 이상이면
 * 적어 둔다. 돌려주는 함수가 듣기를 멈춘다.
 */
export function watchChildMark({ id, several }: ScreenChild): () => void {
  const check = () => {
    const mark = readChildMark();
    if (mark !== undefined && mark !== id) openHomeAfresh();
  };
  if (several && readChildMark() === undefined) writeChildMark(id);
  check();
  const listening: [EventTarget, string][] = [
    [window, "storage"],
    [window, "pageshow"],
    [window, "focus"],
    [document, "visibilitychange"],
  ];
  for (const [target, type] of listening) target.addEventListener(type, check);
  return () => {
    for (const [target, type] of listening)
      target.removeEventListener(type, check);
  };
}
