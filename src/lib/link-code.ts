// 링크의 # 뒤에 든 코드를 읽고 주소에서 지운다(다른 가족 spec 설계 2, 13절 C367). 브라우저에서만 부른다.
// 지운 뒤에도 다른 브라우저로 옮기는 띠(components/in-app-notice)가 온전한 링크를 만들 수 있게, 쪽이 열려 있는 동안 메모리에만 둔다.
let held = "";

/** 그 쪽(path)으로 온 링크의 코드. 읽은 즉시 주소에서 지운다. 없으면 빈 글. 두 번 불러도 같은 값이다. */
export function takeLinkCode(path: string): string {
  const { hash, pathname, search } = window.location;
  if (pathname === path && hash.length > 1) {
    held = hash.slice(1);
    const clean = `${pathname}${search}`;
    // Next 의 기록 값을 그대로 넘겨 바로 지운다
    window.history.replaceState(window.history.state, "", clean);
    // Next 라우터는 처음 연 주소를 # 까지 기억했다가 쪽을 다시 그릴 때(refresh · 서버 액션) 주소에 되돌려 쓴다. 기록 값 없이 한 번 더 바꿔 라우터에도
    // 지운 주소를 알린다. 라우터가 이 함수를 지켜보기 시작한 뒤라야 하므로 다음 차례에 한다
    setTimeout(() => {
      const now = window.location;
      if (now.pathname === pathname && (now.hash === "" || now.hash === hash))
        window.history.replaceState(null, "", clean);
    });
  }
  return held;
}

/** 이 링크를 쓰지 않기로 했다. */
export function dropLinkCode(): void {
  held = "";
}

/** 다른 브라우저로 넘길 지금 주소. 주소에서 지운 코드를 다시 붙인다. */
export function hrefWithLinkCode(): string {
  const url = new URL(window.location.href);
  if (held !== "" && url.hash === "") url.hash = held;
  return url.href;
}
