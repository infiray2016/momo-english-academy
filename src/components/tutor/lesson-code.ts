/** 코드를 다시 받은 결과. 새로 부르는 중(reloading)이면 문서가 곧 바뀌므로 화면을 그대로 둔다. */
export type Reopened<T> =
  | { kind: "open"; code: T }
  | { kind: "failed" }
  | { kind: "reloading" };

/**
 * '다시 해 볼래요'를 누른 때에 수업 화면의 코드를 다시 받는다.
 * 1. 같은 문서에서 다시 청한다. 되면 목록의 누름이 깨운 소리가 이어져 선생님의 첫말이 들린다.
 * 2. 또 안 되면 문서를 새로 부른다. 새 판이 배포되어 옛 조각이 없어졌거나, 묶는 도구나 브라우저가 실패한 조각을 기억하면 1 은 끝내 되지 않는다.
 *    다만 서버에 닿을 때만 부른다. 망이 끊긴 채 부르면 '홈'도 없는 브라우저의 오류 화면이 된다.
 */
export async function reopenCode<T>({
  load,
  isReachable,
  reload,
}: {
  load: () => Promise<T>;
  /** 서버가 무엇으로든 답하는가. */
  isReachable: () => Promise<boolean>;
  reload: () => void;
}): Promise<Reopened<T>> {
  try {
    return { kind: "open", code: await load() };
  } catch {
    if (!(await isReachable())) return { kind: "failed" };
    reload();
    return { kind: "reloading" };
  }
}
