// 지금 공부하는 아이를 정하는 규칙과 기기 쿠키 값의 꼴(13절 C356 · 여러 자녀 spec 설계 1 · 2). 순수 함수다 — 쿠키 · DB · 설정은 서버
// (server/profile)가 읽어 넘긴다. 아이가 한 명이면 늘 그 아이이고, 둘 이상이면 쿠키의 아이다. 고르지 않았으면 첫 아이로 넘어가지 않는다.

/** 쿠키 값: 아이 id 와 고른 학습일. 이름은 넣지 않는다. */
export type ChildCookie = { childId: string; learningDay: string };

const SEPARATOR = ".";
const COOKIE_TEXT =
  /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(\d{4}-\d{2}-\d{2})$/;

export function childCookieText({ childId, learningDay }: ChildCookie): string {
  return `${childId}${SEPARATOR}${learningDay}`;
}

/** 꼴이 틀리면 없는 것으로 본다. */
export function parseChildCookie(
  text: string | undefined,
): ChildCookie | undefined {
  const [, childId, learningDay] = COOKIE_TEXT.exec(text ?? "") ?? [];
  return childId && learningDay ? { childId, learningDay } : undefined;
}

type Child = { id: string };

/** 화면이 그려진 아이. several 은 집에 아이가 둘 이상인가. */
export type ScreenChild = { id: string; several: boolean };

/** 화면이 그려진 아이와 지금 아이가 달라 아무것도 하지 않았다는 답. 화면은 홈을 새로 연다. */
export type OtherChildRefusal = { ok: false; reason: "other_child" };
export const OTHER_CHILD: OtherChildRefusal = {
  ok: false,
  reason: "other_child",
};

/** 지금 아이. 둘 이상인데 쿠키가 없거나 목록에 없는 id 면 없다. 고른 학습일은 보지 않는다(수업 도중에 날이 바뀌어도 그 아이다). */
export function currentChildOf<C extends Child>(
  children: readonly C[],
  cookie?: ChildCookie,
): C | undefined {
  return children.length === 1
    ? children[0]
    : children.find(({ id }) => id === cookie?.childId);
}

/**
 * 부모 화면이 보는 아이: 부모가 고른 아이(seenId) → 이 기기의 지금 아이 → 첫 아이. 아이 화면과 달리 고르지 않은 기기에서도 첫 아이로 연다. 목록에 없는
 * id 는 없는 것으로 본다.
 */
export function parentChildOf<C extends Child>(
  children: readonly C[],
  { seenId, cookie }: { seenId?: string; cookie?: ChildCookie } = {},
): C | undefined {
  return (
    children.find(({ id }) => id === seenId) ??
    currentChildOf(children, cookie) ??
    children[0]
  );
}

/** none 집에 아이가 없다(첫 실행) · pick 누가 공부하는지 묻는다 · child 이 아이다(several 은 집에 아이가 둘 이상인가). */
export type ChildChoice<C extends Child> =
  | { kind: "none" }
  | { kind: "pick" }
  | { kind: "child"; child: C; several: boolean };

/** 홈을 열 때의 갈래. 둘 이상이면 그날(학습일) 처음 열 때 한 번 묻는다. askDaily 가 거짓이면 한 번 고른 아이를 계속 기억한다. */
export function childChoiceOf<C extends Child>(
  children: readonly C[],
  chosen?: { cookie?: ChildCookie; today: string; askDaily: boolean },
): ChildChoice<C> {
  if (children.length === 0) return { kind: "none" };
  const several = children.length > 1;
  const child = currentChildOf(children, chosen?.cookie);
  const askAgain =
    several && chosen?.askDaily && chosen.cookie?.learningDay !== chosen.today;
  return child && !askAgain
    ? { kind: "child", child, several }
    : { kind: "pick" };
}

/** 카드의 차례(profile.order). 값이 같으면 id 로 정해 열 때마다 바뀌지 않는다. */
export function orderedChildren<C extends Child>(
  rows: readonly { child: C; order: number }[],
): C[] {
  return [...rows]
    .sort((a, b) => a.order - b.order || (a.child.id < b.child.id ? -1 : 1))
    .map(({ child }) => child);
}
