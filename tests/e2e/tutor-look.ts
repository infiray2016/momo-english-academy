// 읽기 수업의 화면 시험이 쪽 안에서 도는 함수들. 시제품의 걷기 도구(walk-six.mjs · walk-kit.mjs)가 화면을 살피던 것을 옮겼다.
// page.evaluate 로 넘기므로 밖의 것을 쓰지 않는다.

/** 읽는 표시가 한 문장에 머문 동안의 기록. */
export type ReadLine = {
  id: string | null;
  at: number;
  isSeen: boolean;
  slips: string[];
  said: string[];
  shapes: string[];
};
export type ReadTrace = {
  lines: ReadLine[];
  mains: { ko: string | null; at: number }[];
};
declare global {
  interface Window {
    __trace?: { now(): ReadTrace; stop(): void };
  }
}

/** 글의 문장마다 글자가 놓인 줄로 잰다. whole: 지금 다 보이는 문장의 수, hidden: 그렇지 않은 문장, unseen: 밀어도 다 볼 수 없는 문장. */
export function measureLines() {
  const lines = [
    ...document.querySelectorAll<HTMLElement>(".paper .passage-line"),
  ];
  const rowsOf = (line: HTMLElement) => {
    const texts = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    const rows: DOMRect[] = [];
    while (texts.nextNode()) {
      if (!texts.currentNode.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      rows.push(...range.getClientRects());
    }
    return rows.filter((r) => r.width > 0);
  };
  // 글자의 위와 아래가 모두 글에 닿아야 보이는 것이다. 다른 것이 덮었거나 종이 밖이면 글이 아닌 것이 닿는다
  const isSeen = ({ left, right, top, bottom }: DOMRect) =>
    [top + 4, bottom - 4].every((y) =>
      document.elementFromPoint((left + right) / 2, y)?.closest(".passage"),
    );
  const hidden = lines.filter((l) => !rowsOf(l).every(isSeen));
  const roll = [".paper-body", ".paper-main"]
    .map((at) => document.querySelector(`.paper ${at}`))
    .find(
      (n) =>
        n &&
        /auto|scroll/.test(getComputedStyle(n).overflowY) &&
        n.scrollHeight > n.clientHeight + 1,
    );
  const was = roll?.scrollTop ?? 0;
  const unseen = hidden.filter((line) => {
    if (!roll) return true;
    return !rowsOf(line).every((_, i) => {
      const view = roll.getBoundingClientRect();
      const row = rowsOf(line)[i] as DOMRect;
      // 보이는 자리의 위쪽 셋째 줄쯤에 놓는다. 아래에는 '아래에 더 있어요'와 편 뜻이 있다
      roll.scrollTop += row.top - view.top - Math.min(40, view.height / 4);
      return isSeen(rowsOf(line)[i] as DOMRect);
    });
  });
  if (roll) roll.scrollTop = was;
  const idOf = (line: HTMLElement) => line.dataset.sentence ?? "";
  return {
    all: lines.length,
    whole: lines.length - hidden.length,
    hidden: hidden.map(idOf),
    unseen: unseen.map(idOf),
    paragraphs: document.querySelectorAll(".paper .paragraph").length,
    sentences: lines.map((l) =>
      (l.querySelector(".band")?.textContent ?? "").replace(/\s+/g, " ").trim(),
    ),
  };
}

/**
 * 글 전체를 읽는 동안을 지켜본다. lines: 읽는 표시(is-reading)가 옮겨 간 차례와 때, 표시가 없어지면 id 가 null.
 * isSeen: 그 문장을 읽는 동안 글자가 놓인 줄이 모두 보인 적이 있는가. slips: 그동안 띠에 보인 글. said: 그동안 말풍선에 보인 글. shapes: 그동안의 글자 크기 · 글의 자리 높이 · 문장마다의 줄 수. mains: 큰 단추의 글이 바뀐 차례.
 */
export function traceRead() {
  window.__trace?.stop();
  const lines: ReadTrace["lines"] = [];
  const mains: ReadTrace["mains"] = [];
  const isSeen = (line: Element) =>
    [...(line.querySelector(".band")?.getClientRects() ?? [])].every(
      ({ left, right, top, bottom }) =>
        document
          .elementFromPoint((left + right) / 2, (top + bottom) / 2)
          ?.closest(".passage-line") === line,
    );
  /** 띠에 보이는 글. 높이를 지키려고 겹쳐 둔, 보이지 않는 다른 문장의 뜻은 뺀다. */
  const slipKo = () =>
    [...document.querySelectorAll(".paper .passage-slip, .passage-slip *")]
      .filter((n) => getComputedStyle(n).visibility !== "hidden")
      .flatMap((n) => [...n.childNodes])
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  const shapeOf = () => {
    const bands = [...document.querySelectorAll(".paper .passage-line .band")];
    const body = document.querySelector(".paper .paper-body");
    const top = Math.round(body?.getBoundingClientRect().top ?? 0);
    const rows = bands.map((n) => n.getClientRects().length).join("");
    return `${getComputedStyle(bands[0] as Element).fontSize} ${top} ${body?.clientHeight} ${rows}`;
  };
  const saidNow = () =>
    [...document.querySelectorAll(".bubble-text")]
      .map((n) => n.textContent)
      .join("")
      .replace(/\s+/g, "");
  const mark = () => {
    const at = performance.now();
    const line = document.querySelector<HTMLElement>(
      ".paper .passage-line.is-reading",
    );
    const id = line?.dataset.sentence ?? null;
    if (id !== (lines.at(-1)?.id ?? null))
      lines.push({ id, at, isSeen: false, slips: [], said: [], shapes: [] });
    const now = lines.at(-1);
    if (line && now) {
      now.isSeen ||= isSeen(line);
      for (const [key, value] of [
        ["slips", slipKo()],
        ["said", saidNow()],
        ["shapes", shapeOf()],
      ] as const)
        if (!now[key].includes(value)) now[key].push(value);
    }
    const ko =
      document.querySelector<HTMLElement>("[data-main]")?.innerText.trim() ??
      null;
    if (ko !== mains.at(-1)?.ko) mains.push({ ko, at });
  };
  const watch = new MutationObserver(mark);
  watch.observe(document.querySelector(".live-stage") as Element, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class"],
  });
  const timer = window.setInterval(mark, 50);
  window.__trace = {
    now: () => ({ lines, mains }),
    stop: () => {
      watch.disconnect();
      window.clearInterval(timer);
    },
  };
}

/** 이 문장이, 고르지도 펴지도 짚지도 않은 다른 문장과 다르게 그려진 것의 이름. */
export function paintOn(id: string) {
  const lines = [
    ...document.querySelectorAll<HTMLElement>(".paper .passage-line"),
  ];
  const line = lines.find((l) => l.dataset.sentence === id) as HTMLElement;
  const MARKS = ".is-picked, .is-pointed, .is-reading, :hover";
  const plain = lines.find(
    (l) =>
      l !== line &&
      !l.matches(MARKS) &&
      !l.querySelector("[aria-expanded=true]"),
  ) as HTMLElement;
  const KEYS = [
    "backgroundColor",
    "backgroundImage",
    "backgroundSize",
    "borderBottomWidth",
    "boxShadow",
    "textDecorationLine",
  ] as const;
  const looksOf = (root: HTMLElement) =>
    Object.fromEntries(
      [
        ["문장", root] as const,
        ["글", root.querySelector(".band") as Element] as const,
      ].flatMap(([name, node]) =>
        [null, "::before", "::after"].flatMap((at) =>
          KEYS.map((key) => [
            `${name}${at ?? ""} ${key}`,
            getComputedStyle(node, at)[key],
          ]),
        ),
      ),
    );
  const wanted = looksOf(plain);
  const odd = Object.entries(looksOf(line)).flatMap(([key, value]) =>
    value === wanted[key] ? [] : [`${key} ${value}`],
  );
  const words = [...line.querySelectorAll(".word, .word-in, .marked")].filter(
    (n) =>
      n.matches(".marked, [aria-expanded=true]") ||
      getComputedStyle(n).backgroundColor !== "rgba(0, 0, 0, 0)",
  );
  return [...odd, ...words.map((n) => `낱말 ${n.textContent?.trim()}`)];
}

/** 글이 놓인 자리: 글자의 크기 · 민 길이 · 첫 문장과 끝 문장의 위. */
export function textSpot() {
  const lines = [...document.querySelectorAll(".paper .passage-line .band")];
  return {
    size: getComputedStyle(lines[0] as Element).fontSize,
    tops: [lines[0], lines.at(-1)].map((n) =>
      Math.round(n?.getClientRects()[0]?.top ?? 0),
    ),
  };
}

/** 종이에서 글자와 누르는 것에서 가장 먼 빈 곳. 14px 보다 가까운 데만 있으면 null. */
export function blankSpot() {
  const paper = document.querySelector(".paper") as Element;
  const NOT =
    "button, a, input, textarea, label, [data-sentence], .question-slip, .passage-slip, .answers, .paper-foot";
  const boxes = [
    ...[...paper.querySelectorAll(".band")].flatMap((n) => [
      ...n.getClientRects(),
    ]),
    ...[...paper.querySelectorAll(NOT)]
      .filter((n) => !n.closest(".passage"))
      .map((n) => n.getBoundingClientRect()),
  ];
  const { left, right, top, bottom } = paper.getBoundingClientRect();
  let best: { x: number; y: number; far: number } | null = null;
  for (let y = top + 4; y < bottom - 4; y += 6)
    for (let x = left + 4; x < right - 4; x += 6) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || hit.closest(".paper") !== paper || hit.closest(NOT)) continue;
      const far = Math.min(
        ...boxes.map((b) =>
          Math.hypot(
            Math.max(b.left - x, 0, x - b.right),
            Math.max(b.top - y, 0, y - b.bottom),
          ),
        ),
      );
      if (far >= 14 && far > (best?.far ?? 0)) best = { x, y, far };
    }
  return best;
}

/** 문장에서 누를 자리. gap: 낱말이 아닌 자리 가운데 가장 넓은 것의 한가운데와 그 너비, middle: 글자가 놓인 가장 긴 줄의 한가운데, share: 문장의 넓이에서 낱말이 아닌 자리의 몫. */
export function spotsIn(id: string) {
  const line = document.querySelector(
    `.paper .passage-line[data-sentence="${id}"]`,
  ) as Element;
  line.scrollIntoView({ block: "center" });
  const band = line.querySelector(".band") as Element;
  const rows = [...band.getClientRects()].sort((a, b) => b.width - a.width);
  let [all, free] = [0, 0];
  let gap: { x: number; y: number; wide: number } | null = null;
  for (const { left, right, top, bottom } of rows)
    for (let y = top + 4; y < bottom - 3; y += 4) {
      let from: number | null = null;
      for (let x = left + 1; x < right + 1; x += 1) {
        const hit = document.elementFromPoint(x, y);
        const isOn = x < right && hit?.closest(".passage-line") === line;
        const isFree = isOn && !hit?.closest(".word");
        if (isOn) all += 1;
        if (isFree) {
          free += 1;
          from ??= x;
        } else if (from !== null) {
          const wide = x - from;
          if (wide > (gap?.wide ?? 0)) gap = { x: from + wide / 2, y, wide };
          from = null;
        }
      }
    }
  const { left, right, top, bottom } = rows[0] as DOMRect;
  return {
    gap,
    middle: { x: (left + right) / 2, y: (top + bottom) / 2 },
    share: all === 0 ? 0 : free / all,
  };
}

/** 겹침 · 넘침 · 잘림 · 놓인 차례와, 앱이 쓴 글 가운데 '이야기'가 든 것. 검증 띠와 옆으로 미는 줄은 빼고 본다. */
export function inspectSix(storyTitles: readonly string[]) {
  type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
  const faults: string[] = [];
  const add = (text: string) => faults.includes(text) || faults.push(text);
  const stage = document.querySelector(".live-stage") as Element;
  const styleOf = (node: Element) => getComputedStyle(node);
  const short = (text: string) =>
    `"${text.replace(/\s+/g, " ").trim().slice(0, 24)}"`;
  const isIn = (at: string, node: Element) => node.closest(at) !== null;
  /** 이 자리가 놓인 요소를 가두는 것들로 자른, 실제로 보이는 네모. 옆으로 미는 줄은 밀어서 보므로 자른 것으로 세지 않는다. */
  const seenOf = (node: Element, box: Box): Box => {
    const seen = {
      left: Math.max(box.left, 0),
      right: Math.min(box.right, window.innerWidth),
      top: Math.max(box.top, 0),
      bottom: Math.min(box.bottom, window.innerHeight),
    };
    for (
      let up: Element | null = node;
      up && up !== document.body;
      up = up.parentElement
    ) {
      const { overflowX, overflowY, display } = styleOf(up);
      if (display === "inline") continue;
      const at = up.getBoundingClientRect();
      if (overflowX !== "visible") {
        seen.left = Math.max(seen.left, at.left);
        seen.right = Math.min(seen.right, at.right);
      }
      if (overflowY !== "visible") {
        // '아래에 더 있어요'가 덮은 자리는 밀어서 보는 자리다
        const more = up.parentElement?.querySelector(":scope > .more");
        seen.top = Math.max(seen.top, at.top);
        seen.bottom = Math.min(
          seen.bottom,
          more?.getBoundingClientRect().top ?? at.bottom,
        );
      }
    }
    return seen;
  };
  const sizeOf = (b: Box): [number, number] => [
    b.right - b.left,
    b.bottom - b.top,
  ];
  const isHidden = (node: Element) => {
    const { visibility, opacity, clipPath } = styleOf(node);
    return visibility === "hidden" || opacity === "0" || clipPath !== "none";
  };

  // 윗줄의 처음(홈)과 끝(그만할래요)은 한 줄에 있다
  const [first, last] = [".home-button", ".close-button"].map((at) =>
    stage.querySelector(`.top > ${at}`)?.getBoundingClientRect(),
  );
  if (first && last && Math.abs(first.bottom - last.bottom) > 12)
    add("'그만할래요'가 윗줄에서 밀려났다");

  // 글자가 놓인 줄마다의 네모
  const rows: { node: Element; text: string; own: Box; seen: Box }[] = [];
  const walker = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    const node = text.parentElement;
    if (!text.textContent?.trim() || !node || isHidden(node)) continue;
    if (isIn(".more", node)) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    for (const box of range.getClientRects()) {
      const [w, h] = sizeOf(box);
      if (w < 2 || h < 2) continue;
      // 글자의 네모는 위아래로 글자보다 크다. 줄이 가까운 것을 겹친 것으로 세지 않게 줄인다
      const own = {
        left: box.left,
        right: box.right,
        top: box.top + h * 0.2,
        bottom: box.bottom - h * 0.2,
      };
      rows.push({ node, text: text.textContent, own, seen: seenOf(node, own) });
    }
  }
  const width = window.innerWidth;
  if (document.documentElement.scrollWidth > width)
    add(`화면이 옆으로 넘침 ${document.documentElement.scrollWidth}`);
  const SIDE_ROWS = ".word-row, .past-row";
  for (const { node, text, own, seen } of rows) {
    if (isIn(SIDE_ROWS, node)) continue;
    // 위아래로 가려진 것은 밀어서 볼 수 있을 때만 괜찮다
    const [w, h] = sizeOf(seen);
    if (h <= 0) continue;
    if (own.left < seen.left - 2 || own.right > seen.right + 2)
      add(`옆이 잘린 글 ${short(text)}`);
    let up: Element | null = node;
    while (up && !/auto|scroll/.test(styleOf(up).overflowY))
      up = up.parentElement;
    if (
      !up &&
      w > 0 &&
      (own.top < seen.top - 2 || own.bottom > seen.bottom + 2)
    )
      add(`위아래가 잘린 글 ${short(text)}`);
  }
  for (const node of stage.querySelectorAll<HTMLElement>("*")) {
    const { textOverflow, overflowX, webkitLineClamp } = styleOf(node);
    if (isIn(SIDE_ROWS, node) || isHidden(node)) continue;
    const isCutX =
      textOverflow === "ellipsis" &&
      overflowX !== "visible" &&
      node.scrollWidth > node.clientWidth + 1;
    const isCutY =
      webkitLineClamp &&
      webkitLineClamp !== "none" &&
      node.scrollHeight > node.clientHeight + 2;
    if (isCutX || isCutY) add(`줄임표로 잘린 글 ${short(node.innerText)}`);
  }

  // 겹침. 완전히 덮인 것(위에 펴진 칸의 아래에 있는 것)은 보이지 않으므로 세지 않는다
  const isTop = ({
    node,
    seen: { left, right, top, bottom },
  }: {
    node: Element;
    seen: Box;
  }) => {
    if (right - left < 4 || bottom - top < 4) return false;
    const y = (top + bottom) / 2;
    return [left + 2, (left + right) / 2, right - 2].some((x) => {
      const hit = document.elementFromPoint(x, y);
      return hit && (hit.contains(node) || node.contains(hit));
    });
  };
  const isOver = (a: Box, b: Box) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
  const shown = rows.filter(isTop);
  for (const [i, a] of shown.entries())
    for (const b of shown.slice(i + 1))
      if (a.node !== b.node && isOver(a.seen, b.seen))
        add(`겹친 글자 ${short(a.text)} 와 ${short(b.text)}`);
  const presses = [
    ...stage.querySelectorAll<HTMLElement>("button, textarea, input, label"),
  ].flatMap((node) => {
    // 글 속의 낱말은 글자 그 자체라 뺀다
    if (isIn(".passage", node) || isHidden(node)) return [];
    const box = node.getBoundingClientRect();
    if (box.width < 4 || box.height < 4) return [];
    const at = { node, seen: seenOf(node, box) };
    return isTop(at) ? [at] : [];
  });
  const isKin = (a: Element, b: Element) => a.contains(b) || b.contains(a);
  const nameOf = (node: HTMLElement) =>
    short(node.innerText || node.getAttribute("aria-label") || node.className);
  for (const [i, { node, seen }] of presses.entries()) {
    for (const row of shown)
      if (!isKin(node, row.node) && isOver(seen, row.seen))
        add(`단추 ${nameOf(node)} 와 겹친 글 ${short(row.text)}`);
    for (const other of presses.slice(i + 1))
      if (!isKin(node, other.node) && isOver(seen, other.seen))
        add(`겹친 단추 ${nameOf(node)} 와 ${nameOf(other.node)}`);
  }

  // 글이 놓인 종이에서는 물음 · 안내 · 뜻 · 보기 · 단추가 모두 글의 아래에 있다. 고르는 쪽지가 펴진 동안에는 푸는 화면이 아니다
  const paper = document.querySelector(".paper:has(.passage)");
  if (paper && !document.querySelector(".close-slip")) {
    const boxOf = (at: string) =>
      (paper.querySelector(at) as Element).getBoundingClientRect();
    const body = boxOf(".paper-body");
    const roll = boxOf(".paper-main");
    const isStory = paper.matches(".kind-story");
    const parts = {
      "물음과 안내": paper.querySelector(".question-slip"),
      // 문제의 종이에서는 뜻을 글의 아래쪽에 겹쳐 편다(passage.css)
      "편 뜻": isStory ? paper.querySelector(".passage-slip") : null,
      보기: paper.querySelector(".answers"),
      "내는 단추": document.querySelector("[data-main]"),
      모르겠어요: paper.querySelector(".skip"),
    };
    for (const [name, node] of Object.entries(parts)) {
      const at = node?.getBoundingClientRect();
      if (!at?.width) continue;
      const end = paper.contains(node)
        ? body.bottom
        : Math.min(body.bottom, roll.bottom);
      if (at.top < end - 1)
        add(
          `${name}(${Math.round(at.top)})이 글(${Math.round(end)}까지)의 아래에 있지 않음`,
        );
    }
    if (!isStory && !parts["물음과 안내"]?.getBoundingClientRect().width)
      add("물음이 보이지 않음");
  }

  // 앱이 쓴 글. 선생님의 말풍선과 수업을 고르는 카드는 뺀다
  const OUT = ".bubble, .lesson-ways";
  const own = [
    ...rows.filter((r) => !isIn(OUT, r.node)).map((r) => r.text),
    ...[
      ...stage.querySelectorAll<HTMLInputElement>(
        "[aria-label], [placeholder], [title]",
      ),
    ]
      .filter((n) => !isIn(OUT, n))
      .flatMap((n) => [n.ariaLabel, n.placeholder, n.title]),
  ];
  const stories = own
    .filter((t): t is string => t?.includes("이야기") ?? false)
    .filter((t) => !storyTitles.some((title) => t.includes(title)))
    .map(short);
  const lines = shown.filter(({ node }) => isIn(".passage", node));
  const isProblem = paper?.matches(".kind-choose, .kind-find") ?? false;
  const isRead = !document.querySelector(".close-slip, .talk-panel");
  return {
    faults,
    stories: [...new Set(stories)],
    rows:
      isProblem && isRead && !paper?.querySelector(".passage-slip")
        ? new Set(
            lines
              .filter(({ own: a, seen: b }) => b.bottom >= a.bottom - 1)
              .map(({ own: a }) => Math.round(a.top / 8)),
          ).size
        : null,
  };
}

/** 화면에 나오면 안 되는 글(코드의 이름 · 빈 값 · 채우지 않은 칸 · 소리 내어 하라는 말 · 점수)과, 넘치거나 가려지거나 작은 것. */
export function inspect() {
  const KEYS =
    /\b(undefined|null|NaN|deskId|taskKo|stemKo|stemEn|askKo|promptKo|talkKo|meaningKo|bodyJson|unaided|aided|dontKnow|comprehension|halted|stalled|cancelled|restarted|noReply|whyKo|letGo|askCards|isCheck|baseDoneAt|blockedKo|checkBase|allowMore)\b|\[object|[{}]/g;
  /** 이 수업에는 마이크가 없다. */
  const ALOUD = /말하기|말해|내가 한 말|들려[주줘줄]|소리 내|따라 (말|읽)/g;
  const PRAISE =
    /잘했|잘 했|훌륭|완벽|최고|다 알아|정답률|점수|맞힌 (비율|수)|\d+\s*%|\d+점/g;
  const found: string[] = [];
  const width = window.innerWidth;
  const areaOf = (node: Element) => node.getBoundingClientRect();
  const all = (at: string) => [...document.querySelectorAll<HTMLElement>(at)];
  const textOf = (at: string) =>
    all(at)
      .map((n) => n.innerText)
      .join("\n");
  const words = (name: string, text: string, pattern: RegExp) => {
    const hits = [...new Set(text.match(pattern) ?? [])];
    if (hits.length > 0) found.push(`${name} ${hits.join(", ")}`);
  };
  words("보이면 안 되는 글", document.body.innerText, KEYS);
  words(
    "소리 내어 하라는 글",
    textOf(".paper, .bar, .top, .talk-panel, .said, .kept-slip"),
    ALOUD,
  );
  words("끝 종이에 넣지 않는 말", textOf(".kind-recap"), PRAISE);

  const NAMES =
    ".live-stage, .room, .room-in, .top > *, .seat > *, .bubble, .desk, .paper, .paper-body, .paper-foot > *, .bar > *, .ask-panel, .type-row > *, .part, .strip, .stalled, .waiting, .stalled-ways > *, .close-button, .tag, .kept-slip, .kept-slip > *, .talk-guide, .how-ended, .read-all, .tally, .offers, .offers > *, .question-slip, .answers > *, .after-ways > *, .after-go-on, .more-side, .more-side > *, .ask-example, .after-back, .more-set, .recap > .column";
  for (const node of all(NAMES)) {
    const box = areaOf(node);
    if (box.width === 0) continue;
    if (box.right > width + 1 || box.left < -1)
      found.push(
        `넘침 ${node.className} ${Math.round(box.left)}~${Math.round(box.right)}`,
      );
    // 끝 종이의 한 단에 든 것이 단보다 넓으면 옆 단을 덮는다
    if (
      node.matches(".paper-body, .recap > .column") &&
      node.scrollWidth > node.clientWidth + 1
    )
      found.push(`넘침 ${node.className} 안쪽 ${node.scrollWidth}`);
  }
  // 위 줄(홈 · 목표 · 지금 하는 것)과 내어 준 말이 화면 안에 있고 다른 것에 덮이지 않았는가
  for (const node of all(".home-button, .goal, .now, .offers > *")) {
    const box = areaOf(node);
    if (box.width === 0) continue;
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    if (!node.contains(hit))
      found.push(`가려진 ${node.className} ${node.innerText}`);
  }
  const isOn = (a: DOMRect, b: DOMRect) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const hint = document.querySelector(".tag:has(> .sound-hint)");
  if (hint)
    for (const node of all(".goal, .now, button"))
      if (areaOf(node).width > 0 && isOn(areaOf(hint), areaOf(node)))
        found.push(`소리 알림이 가린 것 ${node.innerText || node.className}`);
  for (const node of all(
    ".home-button, .stalled button, .waiting button, .close-button, .bar > button, .paper-foot button, .send button, .read-all, .offer, .after-ways button, .after-go-on, .more-side, .ask-example, .after-paper button",
  )) {
    const box = areaOf(node);
    if (box.width > 0 && (box.width < 44 || box.height < 44))
      found.push(`작은 단추 ${node.innerText}`);
    // 화면을 밀 수 있으면 밀어서 본다
    const stage = document.querySelector(".live-stage");
    const canRoll = stage && stage.scrollHeight > stage.clientHeight + 1;
    if (
      node.matches(".stalled *, .waiting *") &&
      !canRoll &&
      box.bottom > window.innerHeight
    )
      found.push(`화면 밖의 단추 ${node.innerText}`);
  }
  return found;
}
