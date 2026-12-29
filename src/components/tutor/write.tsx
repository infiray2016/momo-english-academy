// 이음 부품: 묶을 때 시안의 stages/write.tsx 자리에 들어간다(build.mjs).
// 읽던 글이 함께 놓인 쓰기 종이는 고르기 종이와 같은 모양이다(13절 C335). 밀리는 자리에는 글만 있고(WritePaper),
// 쓰는 칸은 그 밖에서 물음 띠 아래, 보기가 놓일 자리에 있다(WriteBox · question.tsx · live.css). 글과 쓰는 칸은 시안의 부품 그대로다.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { readingOf } from "./papers";
import type { Paper } from "./parts/player";
import type { StageProps } from "./parts/stages/paper-props";
import { WritePaper as DemoWritePaper } from "./parts/stages/write";
import { StoryPaper } from "./story";
import { useCanHear } from "./voice/speech";

/** 글의 끝에 뜨는 '아래에 더 있어요'가 덮는 높이(px). live.css 의 값과 같다. */
const MORE_HEIGHT = 28;
/** 이만큼(px) 넘게 남아 있으면 그 안내가 보인다(시안의 desk.tsx 와 같다). */
const MORE_FROM = 20;
/** 쓰는 줄 하나와 글의 문장 하나의 높이(px). */
const LINE = 56;
const SENTENCE = 58;
/** 부드럽게 미는 움직임이 끝날 때까지의 시간(ms). */
const MOVE_MS = 800;
/** 안내가 내려오는 움직임(live.css)이 끝날 때까지의 시간(ms). */
const DROP_MS = 600;

type Span = { top: number; bottom: number };
/** 글의 자리(view)와, 아래로 더 밀 수 있는 길이(left). */
type Place = { view: Span; left: number };

/** 문장이 다 보이게 하려면 종이를 얼마나 밀어야 하는가. */
export function shiftOf(line: Span, view: Span, left: number): number {
  const top = line.top - view.top;
  if (top < 0) return top;
  const bottom = view.bottom - (left > MORE_FROM ? MORE_HEIGHT : 0);
  return Math.max(0, Math.min(top, line.bottom - bottom));
}

/** 글의 자리가 was 에서 now 로 바뀌었을 때 종이를 밀 길이. 바로 앞에도 보이지 않던 문장은 아이가 다른 데를 보려고 밀어 둔 것이라 null 이다. */
export function raiseOf(
  line: Span,
  now: Place,
  was: Place | null,
): number | null {
  if (was && shiftOf(line, was.view, was.left) !== 0) return null;
  return shiftOf(line, now.view, now.left);
}

/** 쓰는 칸의 글 자리가 자랄 수 있는 높이. both 는 글이 보이는 자리와 글 자리를 더한 높이, head 는 첫 문장 위의 높이, keep 은 남길 문장의 수다. */
export function textMaxOf(both: number, head: number, keep: number): number {
  const room = both - MORE_HEIGHT - head - keep * SENTENCE;
  return Math.max(1, Math.floor((room - 2) / LINE)) * LINE + 2;
}

/** 글 위의 안내. 앱의 글이고, 지금 누르면 실제로 되는 것만 적는다. 소리가 꺼져 있거나 낼 수 없는 서버이면 문장을 눌러도 들리지 않고, 뜻은 점선이 있는 낱말에만 있다. */
export const guideOf = (canPeek: boolean, canHear: boolean) =>
  canPeek
    ? "이제 문장을 누르면 뜻도 볼 수 있어요."
    : `${canHear ? "문장을 누르면 들려요. " : ""}점선 낱말을 누르면 뜻이 나와요.`;

/** 자기 말로 답하는 칸의 안내. 시안의 "우리말로 적어도 돼요"는 영어로 쓰는 것이 기본이라는 말로 읽혀 바꾼다. */
const OWN_HINT_KO = "우리말로 편하게 적어요";
/** 쓰는 칸의 안내를 바꿔 적을 글. 영어 문장을 쓰는 종이와 낱말 상자가 있는 종이는 시안의 안내를 그대로 두므로 null 이다. */
export const hintOf = ({ stage }: Pick<Paper, "stage">): string | null =>
  stage.kind === "write" && stage.isOwn && !stage.bank ? OWN_HINT_KO : null;

/** 뜻을 볼 수 있게 막 바뀐 동안만 참이다. 이름을 남겨 두면 접었던 안내가 다시 보일 때마다 움직임이 되풀이된다. */
function useIsNewlyAided(isAided: boolean): boolean {
  const was = useRef(isAided);
  const [isNew, setIsNew] = useState(false);
  useLayoutEffect(() => {
    if (was.current === isAided) return;
    was.current = isAided;
    setIsNew(isAided);
    const timer = window.setTimeout(() => setIsNew(false), DROP_MS);
    return () => window.clearTimeout(timer);
  }, [isAided]);
  return isNew;
}

/** 쓰는 칸과, 앞에 적은 말. */
export function WriteBox(props: StageProps) {
  const { paper } = props;
  const mark = useRef<HTMLSpanElement>(null);
  const textOf = () =>
    mark.current?.parentElement?.querySelector<HTMLTextAreaElement>(
      ".field textarea",
    );
  // 시안의 쓰는 칸은 안내를 받지 않는다. 화면에 그려지기 전에 바꿔 적어 옛 글이 보이지 않게 한다
  useLayoutEffect(() => {
    const hint = hintOf(paper);
    const text = textOf();
    if (hint && text) text.placeholder = hint;
  });
  // 칸 안에서 글이 밀리는 때에는 적던 끝줄을 보인다. 사파리는 새로 생긴 줄을 스스로 보여 주지 않는다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 글이 바뀔 때마다 다시 맞춘다
  useEffect(() => {
    const text = textOf();
    if (text) showEnd(text);
  }, [paper.draft.text]);
  return (
    <>
      <DemoWritePaper {...props} />
      <span ref={mark} hidden />
    </>
  );
}
/** 글의 끝에서 적는 중이면 칸 안의 끝줄을 보인다. */
function showEnd(text: HTMLTextAreaElement) {
  if (
    document.activeElement === text &&
    text.selectionEnd === text.value.length
  )
    text.scrollTop = text.scrollHeight;
}

/** 밀리는 자리에 놓이는 것. 읽던 글이 있으면 그 글이고, 글이 없던 지난 기록의 종이이면 쓰는 칸이다. */
export function WritePaper(props: StageProps) {
  return props.paper.story ? (
    <WriteStory {...props} />
  ) : (
    <WriteBox {...props} />
  );
}

function WriteStory(props: StageProps) {
  const { paper, point, onStudy } = props;
  const mark = useRef<HTMLSpanElement>(null);
  const canHear = useCanHear();
  const isNew = useIsNewlyAided(paper.isAided);
  /** 보여야 하는 문장: 선생님이 짚은 문장과 아이가 누른 문장 가운데 나중 것. */
  const [seen, setSeen] = useState<{ id: string } | null>(null);
  const pointedId = point?.sentenceId ?? null;
  useEffect(() => {
    setSeen(pointedId === null ? null : { id: pointedId });
  }, [pointedId]);

  // 쓰는 칸은 줄이 늘 때마다 자라며 글의 자리를 줄인다. 글이 몇 문장은 보이는 데까지만 자라게 하고, 보이던 문장을 가리면 올린다
  useEffect(() => {
    const body = mark.current?.closest<HTMLElement>(".paper-body");
    const main = body?.closest<HTMLElement>(".paper-main");
    const text = main?.querySelector<HTMLTextAreaElement>(".field textarea");
    if (!body || !main || !text) return;
    let line = seen ? body.querySelector(`[data-sentence="${seen.id}"]`) : null;
    const leftOf = () => body.scrollHeight - body.scrollTop - body.clientHeight;
    /** 글의 자리가 room 만큼 높고 아래로 left 만큼 더 밀 수 있을 때의 자리. */
    const placeOf = (room: number, left: number): Place => {
      const { top } = body.getBoundingClientRect();
      // 안내는 글을 밀어도 종이 위에 남아 그만큼을 덮는다
      const guide = body.querySelector<HTMLElement>(".read-guide");
      const head = guide?.offsetHeight ?? 0;
      return { view: { top: top + head, bottom: top + room }, left };
    };
    let last: number | null = null;
    let movedAt = Number.NEGATIVE_INFINITY;
    const measure = () => {
      const list = body.querySelector(".sentences") ?? body;
      const head =
        list.getBoundingClientRect().top -
        body.getBoundingClientRect().top +
        body.scrollTop;
      const isPhone = body.closest('[data-layout="phone"]') !== null;
      const both = body.clientHeight + text.offsetHeight;
      const max = textMaxOf(both, head, isPhone ? 1 : 2);
      main.style.setProperty("--text-max", `${max}px`);
      // 시안의 쓰는 칸은 밀리는 자리 안에 있을 때에만 줄 수를 다시 재고, 자판이 올라온 때에 보이는 데로 온다
      text.style.height = "auto";
      text.style.height = `${text.scrollHeight}px`;
      if (document.activeElement === text)
        text.closest(".field")?.scrollIntoView({ block: "nearest" });
      // 칸이 낮아져 글이 칸 안에서 밀리게 되면, 적던 끝줄이 보이게 한다
      showEnd(text);
    };
    const watch = new ResizeObserver(() => {
      measure();
      const room = body.clientHeight;
      const lost = last === null ? 0 : last - room;
      const left = leftOf();
      // 올리는 움직임이 아직 끝나지 않았으면 가려 보여도 아이가 민 것이 아니다
      const isMoving = performance.now() - movedAt < MOVE_MS;
      const was = last === null || isMoving ? null : placeOf(last, left - lost);
      const wasAtEnd = body.scrollTop > 0 && left - lost <= 1;
      const shift =
        line && raiseOf(line.getBoundingClientRect(), placeOf(room, left), was);
      // 아이가 밀어 둔 뒤에는, 새로 짚거나 누를 때까지 그 문장을 따라가지 않는다
      if (shift === null) line = null;
      last = room;
      if (shift) {
        // 글자를 적는 동안에는 브라우저가 부드러운 움직임을 멈추므로 바로 민다
        const isTyping = document.activeElement === text;
        if (!isTyping) movedAt = performance.now();
        body.scrollTo({
          top: body.scrollTop + shift,
          behavior: isTyping ? "instant" : "smooth",
        });
      } else if (lost > 0 && wasAtEnd) body.scrollTop = body.scrollHeight;
      // 시안의 글 부품은 종이의 크기가 바뀔 때마다 짚은 문장으로 종이를 민다. 아이가 밀어 둔 자리에서 그 움직임을 멈춘다
      else if (pointedId !== null)
        body.scrollTo({ top: body.scrollTop, behavior: "instant" });
      // '아래에 더 있어요'를 다시 재게 한다
      body.dispatchEvent(new Event("scroll"));
    });
    watch.observe(body);
    // 브라우저는 안내와 '아래에 더 있어요'가 덮은 것을 모르고, Tab 으로 초점이 간 문장을 그 뒤에 둔다
    const onFocus = ({ target }: FocusEvent) => {
      if (!(target instanceof Element) || !target.matches(":focus-visible"))
        return;
      const at = target.closest("[data-sentence]")?.getBoundingClientRect();
      if (!at) return;
      const { view, left } = placeOf(body.clientHeight, leftOf());
      body.scrollTop += shiftOf(at, view, left);
    };
    body.addEventListener("focusin", onFocus);
    return () => {
      watch.disconnect();
      body.removeEventListener("focusin", onFocus);
    };
  }, [seen, pointedId]);

  return (
    <>
      <p
        className={`read-guide ${paper.isAided ? "can-peek" : ""} ${isNew ? "is-new" : ""}`}
        role="status"
      >
        <span>{guideOf(paper.isAided, canHear)}</span>
      </p>
      <StoryPaper
        {...props}
        paper={readingOf(paper)}
        onStudy={(what) => {
          if (what.line) setSeen({ id: what.line });
          onStudy(what);
        }}
      />
      <span ref={mark} hidden />
    </>
  );
}
