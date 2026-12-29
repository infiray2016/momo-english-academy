// 이음 부품: 묶을 때 시안의 stages/story.tsx 자리에 들어간다(build.mjs).
// 문단이 정해진 긴 글(passage.ts)은 책처럼 이어 보이고, 그 밖의 글은 시안의 부품이 한 줄에 한 문장으로 그린다.

import {
  Fragment,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Check, Close, Dot, Pencil, Sound, Stop } from "./parts/icons";
import type { Draft } from "./parts/player";
import { English } from "./parts/stages/english";
import { verdictOf } from "./parts/stages/mark";
import type { StageProps } from "./parts/stages/paper-props";
import {
  StoryPaper as DemoStoryPaper,
  WordSlips as DemoWordSlips,
} from "./parts/stages/story";
import { piecesOf } from "./parts/text";
import type { Gloss, Sentence } from "./parts/types";
import {
  isDense,
  isPassage,
  isPointOn,
  type PassageDraft,
  type PassageStory,
  paragraphsOf,
  SIZES,
  sizeFor,
  slipOn,
  tapOf,
  withForms,
} from "./passage";
import { isTapSound, isTwice, useFold, usePaint, wordKeyOf } from "./unpick";
import { useCanHear, useSpeech } from "./voice/speech";

/** 이만큼 누르고 있으면 낱말을 고른 것으로 본다(ms, 시안과 같다). */
const LONG_PRESS_MS = 450;
/** 종이 아래의 '아래에 더 있어요'가 덮는 높이(px, passage.css 와 같다). */
const MORE_HEIGHT = 40;
/** 문제의 종이에서 뜻의 띠가 펴진 동안, 그 위로 올라간 알림이 덮는 높이(px, passage.css 의 --more). */
const MORE_ON_SLIP = 40;

export const StoryPaper = (props: StageProps) =>
  isPassage(props.paper.story) ? (
    <PassagePaper {...props} />
  ) : (
    <DemoStoryPaper {...props} />
  );
export const WordSlips = (
  props: Pick<StageProps, "paper" | "onAskWord" | "isLocked">,
) =>
  isPassage(props.paper.story) ? (
    <PassageSlip {...props} />
  ) : (
    <PlainSlips {...props} />
  );

/** 펴 놓은 뜻이 옆으로 나란히 서는 줄. 넘치면 옆으로 밀어 보고, 방금 누른 것이 맨 앞에 보인다. 오른쪽에 더 있는 동안 data-more 를 붙인다. */
function WordRow({ words, children }: { words: number; children: ReactNode }) {
  const row = useRef<HTMLSpanElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 뜻을 더 펴거나 접을 때마다 맨 앞으로 돌린다
  useLayoutEffect(() => {
    const node = row.current;
    if (!node) return;
    node.scrollLeft = 0;
    const mark = () =>
      node.toggleAttribute(
        "data-more",
        node.scrollWidth - node.clientWidth - node.scrollLeft > 1,
      );
    mark();
    // 글꼴이 늦게 와 뜻의 너비가 달라져도 다시 잰다
    const watch = new ResizeObserver(mark);
    for (const one of [node, ...node.children]) watch.observe(one);
    node.addEventListener("scroll", mark, { passive: true });
    return () => {
      watch.disconnect();
      node.removeEventListener("scroll", mark);
    };
  }, [words]);
  return (
    <span className="word-row" ref={row}>
      {children}
    </span>
  );
}
/** 한 줄에 한 문장인 종이의 뜻. 이야기 종이에서는 여럿을 펴도 띠가 자라지 않게 한 줄에 둔다. */
function PlainSlips(
  props: Pick<StageProps, "paper" | "onAskWord" | "isLocked">,
) {
  const { paper } = props;
  const { words } = paper.draft;
  if (paper.stage.kind !== "story" || words.length === 0)
    return <DemoWordSlips {...props} />;
  const draft = { ...paper.draft, words: words.toReversed() };
  return (
    <WordRow words={words.length}>
      <DemoWordSlips {...props} paper={{ ...paper, draft }} />
    </WordRow>
  );
}

/**
 * '글 전체 듣기'로 듣는 동안의 띠: 읽는 문장의 뜻. 설명하며 읽을 때에는 뜻도 말풍선에 있어 띠를 두지 않는다. 아이가 편 것이 아니라 듣거나 닫는 단추가 없다.
 * 뜻이 한 줄과 두 줄을 오가도 글이 들썩이지 않게, 모든 문장의 뜻을 한자리에 겹쳐 두고 지금 것만 보여 띠의 높이를 가장 긴 뜻에 맞춘다.
 */
const ReadingSlip = ({
  sentences,
  readingId,
}: {
  sentences: readonly Sentence[];
  readingId: string;
}) => (
  <span className="slip passage-slip is-line is-listening">
    <span className="slip-word">
      {sentences.map(({ id, ko }) => (
        <span key={id} className={id === readingId ? "is-now" : undefined}>
          {ko}
        </span>
      ))}
    </span>
  </span>
);
/** 글 아래의 띠에 펴지는 것: 누른 낱말이나 문장의 뜻과, 그것을 듣는 단추, 펴 둔 것을 모두 접는 단추. */
function PassageSlip({
  paper,
  onAskWord,
  isLocked,
}: Pick<StageProps, "paper" | "onAskWord" | "isLocked">) {
  const { playing, read } = useSpeech();
  const canHear = useCanHear();
  const fold = useFold();
  const { readingId, isCaptioned } = usePaint();
  const slip = slipOn(paper);
  if (isCaptioned && readingId !== null && paper.story)
    return (
      <ReadingSlip sentences={paper.story.sentences} readingId={readingId} />
    );
  if (!slip) return null;
  const { line } = slip;
  const isPlaying = line !== null && playing === line.id;
  const isStory = paper.stage.kind === "story";
  const wordKey = slip.kind === "word" ? wordKeyOf(slip.word) : null;
  return (
    <span className={`slip passage-slip is-${slip.kind}`} role="status">
      {/* 글의 낱말을 다시 누르면 접히므로, 낱말을 다시 듣는 길을 여기에 둔다 */}
      {slip.kind === "word" && wordKey && canHear ? (
        <button
          type="button"
          className="slip-word-hear"
          aria-label={
            playing === wordKey ? "그만 듣기" : `${slip.word} 다시 듣기`
          }
          onClick={() => read(wordKey, slip.word, "en")}
        >
          {playing === wordKey ? <Stop /> : <Sound />}
        </button>
      ) : null}
      {slip.kind === "word" ? (
        <WordRow words={slip.words.length}>
          {slip.words.map(({ en, ko }) => (
            <span className="slip-word" key={en}>
              <b lang="en">{en}</b>
              {ko ? <span>{ko}</span> : null}
            </span>
          ))}
        </WordRow>
      ) : (
        <span className="slip-word">{slip.ko}</span>
      )}
      <span className="slip-ways">
        {line && canHear ? (
          <button
            type="button"
            className="slip-hear"
            onClick={({ currentTarget }) => {
              const paper = currentTarget.closest(".paper");
              const hit = paper?.querySelector<HTMLElement>(
                `${lineAt(line.id)} .passage-hit`,
              );
              // 낱말이 촘촘한 글에는 문장을 누를 빈 자리가 없다. 이야기 종이에서는 문장을 누른 것과 같게 해, 들으면서 뜻도 본다
              if (isStory && slip.kind === "word" && !isPlaying && hit)
                hit.click();
              else read(line.id, line.en, "en");
            }}
          >
            {isPlaying ? <Stop /> : <Sound />}
            {isPlaying ? "그만 듣기" : "이 문장 듣기"}
          </button>
        ) : null}
        {slip.kind === "word" && !isLocked ? (
          <button
            type="button"
            className="slip-ask"
            onClick={() => onAskWord(slip.word)}
          >
            {slip.words.length > 1 ? (
              <>
                <span lang="en">{slip.word}</span> 물어보기
              </>
            ) : (
              "이 낱말 물어보기"
            )}
          </button>
        ) : null}
      </span>
      <button
        type="button"
        className="slip-close"
        aria-label="뜻 닫기"
        onClick={fold}
      >
        <Close />
      </button>
    </span>
  );
}

/**
 * 글이 다 보이는 가장 큰 글자를 고른다. 읽는 도중에 글이 다시 흐르지 않게, 방의 높이나 종이의 너비가 바뀔 때에만 처음부터 고르고
 * 그 밖에는 다 보이지 않게 된 때에 줄이기만 한다. 뜻이나 고르는 쪽지가 잠깐 펴진 동안에는 누른 낱말이 움직이지 않게 그대로 둔다.
 */
function usePassageSize(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = root.current;
    const body = node?.closest<HTMLElement>(".paper-body");
    const main = node?.closest<HTMLElement>(".paper-main");
    const room = node?.closest<HTMLElement>(".room");
    if (!node || !body || !main || !room) return;
    let was = "";
    let size = 0;
    const fits = () => body.scrollHeight <= body.clientHeight + 1;
    const resize = () => {
      const now = `${body.clientWidth}x${room.clientHeight}`;
      const isNew = now !== was;
      was = now;
      const isHeld =
        room.querySelector(
          ".passage-slip, .close-slip, .stalled, .talk-panel",
        ) !== null;
      if (!isNew && (isHeld || fits())) {
        // 고르는 쪽지 때문에 종이가 낮아졌으면 글자는 그대로 두고 끝에 빈 자리만 둔다. 그래야 끝줄까지 밀어 볼 수 있다
        if (!fits() && !room.querySelector(".passage-slip"))
          node.toggleAttribute("data-long", true);
        return;
      }
      // 조금만 넘치면 '아래에 더 있어요'가 나오지 않은 채 끝줄이 잘린다. 다 보이지 않는 글의 끝에는 빈 자리를 둔다(passage.css)
      const top = body.scrollTop;
      node.removeAttribute("data-long");
      const range =
        SIZES[node.closest('[data-layout="phone"]') ? "phone" : "wide"];
      size = sizeFor(
        (px) => {
          node.style.setProperty("--passage", `${px}px`);
          return fits();
        },
        isNew ? range : { max: size, min: range.min, base: size },
      );
      node.style.setProperty("--passage", `${size}px`);
      node.toggleAttribute("data-long", !fits());
      body.scrollTop = top;
    };
    resize();
    const watch = new ResizeObserver(resize);
    watch.observe(body);
    // 글꼴이 늦게 오면 글의 너비가 달라진다
    let isGone = false;
    document.fonts.ready.then(() => {
      if (isGone) return;
      was = "";
      resize();
    });
    return () => {
      isGone = true;
      watch.disconnect();
    };
  }, [root]);
}

/** 이것(문장이나 뜻을 편 낱말)이 가려져 있으면 종이 안에서만 보이는 데로 민다. 아이가 스스로 민 뒤에는 따라가지 않는다. isHeld 인 동안에는 밀지 않는다. */
function useReveal(
  root: RefObject<HTMLElement | null>,
  selector: string | null,
  isHeld = false,
) {
  const held = useRef(isHeld);
  useLayoutEffect(() => {
    held.current = isHeld;
  });
  useEffect(() => {
    const line =
      selector === null
        ? null
        : root.current?.querySelector<HTMLElement>(selector);
    const body = line?.closest<HTMLElement>(".paper-body");
    if (!line || !body) return;
    const reveal = () => {
      if (held.current) return;
      const at = line.getBoundingClientRect();
      const view = body.getBoundingClientRect();
      const left = body.scrollHeight - body.scrollTop - body.clientHeight;
      // 문제의 종이에서는 뜻이 글의 아래쪽을 덮으며 펴진다
      const slip = body
        .closest(".paper-main")
        ?.querySelector(".passage-slip")
        ?.getBoundingClientRect();
      const isEnd = left <= 1;
      const bottom = slip
        ? Math.min(view.bottom, slip.top - (isEnd ? 0 : MORE_ON_SLIP))
        : view.bottom - (isEnd ? 0 : MORE_HEIGHT);
      if (at.top >= view.top && at.bottom <= bottom) return;
      const room = Math.max(0, bottom - view.top - at.height);
      body.scrollTo({
        top: body.scrollTop + at.top - view.top - room / 2,
        behavior: "smooth",
      });
    };
    const watch = new ResizeObserver(reveal);
    watch.observe(body);
    // 낮은 종이에서 제목이 접히거나 펴지면 종이의 높이는 그대로인데 글이 움직인다
    if (root.current) watch.observe(root.current);
    const leave = () => watch.disconnect();
    body.addEventListener("wheel", leave, { passive: true });
    body.addEventListener("touchmove", leave, { passive: true });
    return () => {
      leave();
      body.removeEventListener("wheel", leave);
      body.removeEventListener("touchmove", leave);
    };
  }, [root, selector]);
}

/** 띠가 사라질 때 민 자리를 지킨다. 띠가 있던 자리가 잠깐 비는 사이에 사파리가 글을 위로 당겨, 접거나 다 읽은 뒤에 읽던 줄이 밀려난다. */
function useKeepPlace(root: RefObject<HTMLElement | null>, hasSlip: boolean) {
  const top = useRef(0);
  const bodyOf = () => root.current?.closest<HTMLElement>(".paper-body");
  // biome-ignore lint/correctness/useExhaustiveDependencies: 글이 그려진 때에 한 번만 듣는다
  useEffect(() => {
    const body = bodyOf();
    if (!body) return;
    const mark = () => {
      top.current = body.scrollTop;
    };
    body.addEventListener("scroll", mark, { passive: true });
    return () => body.removeEventListener("scroll", mark);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 띠가 사라지는 때에만 한다
  useLayoutEffect(() => {
    if (hasSlip) return;
    // 당겨진 것을 알리는 scroll 은 이 뒤에 온다
    const was = top.current;
    const keep = () => {
      const body = bodyOf();
      if (body && body.scrollTop < was) body.scrollTop = was;
    };
    keep();
    // 말풍선이 함께 바뀌면 종이의 높이는 그 뒤에 한 번 더 정해진다
    const frame = requestAnimationFrame(keep);
    return () => cancelAnimationFrame(frame);
  }, [hasSlip]);
}

const lineAt = (id: string) => `[data-sentence="${id}"]`;
/** 누른 자리에 있는 낱말. */
const wordAtOf = (target: EventTarget) =>
  target instanceof Element
    ? target.closest<HTMLElement>("[data-word]")?.dataset.word
    : undefined;

/** 문단으로 이은 글. 문장을 누르면 들리고(이야기 종이에서는 뜻도 띠에 펴진다), 답 찾기에서는 낱말 위를 눌러도 그 문장을 고른다. 편 것과 고른 것은 다시 누르면 접히고 풀린다. */
function PassagePaper({ paper, point, isLocked, patch, onStudy }: StageProps) {
  const { playing, read, stop } = useSpeech();
  const story = paper.story as PassageStory;
  const { stage } = paper;
  const draft = paper.draft as PassageDraft;
  const isFind = stage.kind === "find";
  // 물음에 답하는 동안에는 문장을 들려주기만 하고 뜻은 펴지 않는다(답이 그대로 나온다)
  const isMeant = stage.kind === "story";
  const verdict = verdictOf(paper);
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<{ timer: number; isLong: boolean } | null>(null);
  usePassageSize(root);
  const slip = slipOn(paper);
  const glossary = withForms(story.glossary);
  const opened = slip?.line ? lineAt(slip.line.id) : null;
  // 한 문장에서 여럿을 펴도 방금 누른 낱말을 본다
  const forms =
    slip?.kind === "word" ? glossary.filter((g) => g.of === slip.word) : [];
  useReveal(
    root,
    opened && forms.length > 0
      ? forms.map((g) => `${opened} [data-word="${g.en}" i] .word`).join()
      : opened,
  );
  const { readingId, touched } = usePaint();
  useKeepPlace(root, slip !== null || readingId !== null);
  const seenId = readingId ?? (isFind ? draft.picked : null);
  const pointedId = point?.sentenceId ?? null;
  const isPointed = pointedId !== null && isPointOn(paper, pointedId, touched);
  // 틀린 문장이 골라진 채로 선생님이 다른 문장을 짚었으면, 짚은 문장이 앞선다
  useReveal(
    root,
    seenId && lineAt(seenId),
    readingId === null && isPointed && pointedId !== seenId,
  );
  // 아이가 누른 것에 한 번 비켜난 짚기는 돌아와도 글을 밀지 않는다. 접거나 취소한 누름에 글이 움직이지 않게 한다
  const [yielded, setYielded] = useState<string | null>(null);
  if (
    pointedId === null ? yielded !== null : !isPointed && yielded !== pointedId
  )
    setYielded(pointedId);
  const isPointHeld =
    readingId !== null ||
    (pointedId !== null && (!isPointed || yielded === pointedId));
  useReveal(root, pointedId && lineAt(pointedId), isPointHeld);

  /** 접거나 풀 때에는 새로 읽지 않고, 그 소리가 나고 있을 때에만 멈춘다. */
  const hush = (key: string) => {
    if (playing === key) stop();
  };
  const openWord = (word: string, wordAt: string) => {
    const isOpen = draft.words.includes(word);
    if (isOpen) hush(wordKeyOf(word));
    else read(wordKeyOf(word), word, "en");
    if (!isOpen && story.glossary.some((g) => g.en === word)) onStudy({ word });
    const words = isOpen
      ? draft.words.filter((w) => w !== word)
      : [...draft.words, word];
    const next = { words, opened: [], ...(isOpen ? {} : { wordAt }) };
    patch(next as Partial<Draft>);
  };
  const tapOn = (lineId: string, isOnWord: boolean) =>
    tapOf(paper, { lineId, isOnWord, isLocked });
  const tapLine = ({ id, en }: Sentence) => {
    const how = tapOn(id, false);
    if (how === "drop") {
      if (isTapSound(playing, story)) stop();
      patch({ picked: null, opened: [], words: [] });
      return;
    }
    if (isMeant && draft.opened.includes(id)) {
      hush(id);
      patch({ opened: [], words: [] });
      return;
    }
    read(id, en, "en");
    // 답을 고르느라 누른 것은 들어 본 것으로 세지 않는다
    // 앞 문장에서 펴 둔 낱말의 뜻은 함께 접는다
    if (how === "pick") patch({ picked: id, opened: [], words: [] });
    if (isFind) return;
    onStudy({ line: id });
    if (isMeant) patch({ opened: [id], words: [] });
  };
  const cancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
  };
  /** 길게 누른 뒤에 따라오는 누르기인가. */
  const wasLong = () => {
    const isLong = press.current?.isLong ?? false;
    press.current = null;
    return isLong;
  };
  // 낱말을 길게 누르면 목록에 없는 낱말도 띠가 펴져 물어볼 수 있다
  const onDown = (event: PointerEvent<HTMLElement>, line: Sentence) => {
    const { target, button } = event;
    if (button !== 0 || isLocked || !(target instanceof Element)) return;
    cancel();
    press.current = null;
    const word = wordAtOf(target);
    if (!word) return;
    const state = {
      isLong: false,
      timer: window.setTimeout(() => {
        state.isLong = true;
        const known = piecesOf(word, glossary)[0]?.gloss as Known | null;
        openWord(known?.of ?? word, line.id);
      }, LONG_PRESS_MS),
    };
    press.current = state;
  };

  const lineOf = (s: Sentence) => {
    const isPicked = isFind && draft.picked === s.id;
    const isOpen = slip?.kind === "line" && slip.line.id === s.id;
    const mark =
      readingId === null && isPointOn(paper, s.id, touched) ? point : null;
    const isPointed = mark?.sentenceId === s.id && !mark.word;
    const doKo = isFind ? "고르기" : isMeant ? "듣고 뜻 보기" : "듣기";
    return (
      // 자판과 화면을 읽어 주는 기능은 안의 단추를 누르고, 그 누름이 여기로 올라온다
      // biome-ignore lint/a11y/noStaticElementInteractions: 위와 같다
      // biome-ignore lint/a11y/useKeyWithClickEvents: 위와 같다
      <span
        key={s.id}
        data-sentence={s.id}
        className={[
          "passage-line",
          isPicked && "is-picked",
          isPicked && verdict && `is-${verdict}`,
          isPointed && "is-pointed",
          isOpen && "is-open",
          // 띠의 맨 앞에 뜻이 나온 낱말이 든 문장
          slip?.kind === "word" && slip.line?.id === s.id && "is-asked",
          (playing === s.id || readingId === s.id) && "is-reading",
        ]
          .filter(Boolean)
          .join(" ")}
        onPointerDown={(event) => onDown(event, s)}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onContextMenu={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          // 문장을 고를 때에는 둘째 누름이 옆 낱말로 조금 비껴도 같은 문장을 누른 것이다
          const word = isFind ? null : wordAtOf(event.target);
          if (isTwice(`${s.id}:${word ?? ""}`, event.timeStamp))
            event.stopPropagation();
        }}
        onClick={({ target }: MouseEvent) => {
          if (wasLong()) return;
          const isOnWord =
            target instanceof Element && target.closest(".word") !== null;
          // 뜻을 펴는 누름은 낱말의 단추가 맡는다
          if (tapOn(s.id, isOnWord) !== "word") tapLine(s);
        }}
      >
        <button
          type="button"
          className="passage-hit"
          aria-label={`${s.en} ${doKo}`}
          aria-pressed={isFind ? isPicked : undefined}
          aria-expanded={isMeant ? isOpen : undefined}
        />
        {isPicked ? (
          <span className="passage-pick" aria-hidden="true">
            {verdict === "right" ? (
              <Check />
            ) : verdict === "wrong" ? (
              <Pencil />
            ) : (
              <Dot />
            )}
          </span>
        ) : null}
        <span className="band">
          <English
            text={s.en}
            glossary={glossary}
            onWord={(gloss) => {
              if (!press.current?.isLong && tapOn(s.id, true) === "word")
                openWord((gloss as Known).of, s.id);
            }}
            opened={
              slip?.kind === "word"
                ? glossary
                    .filter((g) => draft.words.includes(g.of))
                    .map((g) => g.en)
                : []
            }
            point={mark}
            sentenceId={s.id}
          />
        </span>
      </span>
    );
  };
  return (
    <div
      className={`story is-passage ${isDense(story) ? "is-dense" : ""}`}
      ref={root}
    >
      <div className="story-title">
        <h3 lang="en">{story.title}</h3>
      </div>
      <div className="passage">
        {paragraphsOf(story).map((lines) => (
          <p key={lines[0]?.id} className="paragraph">
            {lines.map((s, i) => (
              <Fragment key={s.id}>
                {i > 0 ? " " : null}
                {lineOf(s)}
              </Fragment>
            ))}
          </p>
        ))}
      </div>
    </div>
  );
}
type Known = Gloss & { of: string };
