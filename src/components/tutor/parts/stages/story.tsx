import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useRef,
} from "react";
import { useSpeech } from "../../voice/speech";
import { Sound } from "../icons";
import { piecesOf } from "../text";
import type { Gloss } from "../types";
import { English, pictureOf, WordSlip } from "./english";
import { Mark, Stamp, verdictOf } from "./mark";
import type { StageProps } from "./paper-props";

/** 이만큼 누르고 있으면 낱말을 고른 것으로 본다(ms). */
const LONG_PRESS_MS = 450;
/** 종이 아래의 '아래에 더 있어요'가 덮는 높이(px). */
const MORE_HEIGHT = 64;
const NO_GLOSS: Gloss[] = [];

const toggled = (list: string[], item: string) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

/** 펴 놓은 낱말 쪽지. 목록에 없는 낱말은 뜻 없이 물어보기만 있다. */
export function WordSlips({
  paper,
  onAskWord,
  isLocked,
}: Pick<StageProps, "paper" | "onAskWord" | "isLocked">) {
  const glossary = paper.solo ? NO_GLOSS : (paper.story?.glossary ?? NO_GLOSS);
  return paper.draft.words.map((word) => (
    <WordSlip
      key={word}
      word={word}
      ko={glossary.find((g) => g.en === word)?.ko ?? null}
      onAsk={isLocked ? undefined : () => onAskWord(word)}
    />
  ));
}

/** 이야기 종이(story)와, 그 위에 물음 쪽지가 붙은 답 찾기(find). */
export function StoryPaper(props: StageProps) {
  const { paper, point, isLocked, patch, onStudy } = props;
  const { playing, read } = useSpeech();
  const { story, stage, draft } = paper;
  const verdict = verdictOf(paper);
  const isFind = stage.kind === "find";
  // 물음에 답하는 동안에는 문장을 들려주기만 하고 뜻은 펴지 않는다(답이 그대로 나온다)
  const isAsking = stage.kind === "choose";
  // 새 문장 하나만 읽는 종이는 종이의 머리에 이름이 있어 제목을 다시 적지 않는다
  const isOne = isAsking && Boolean(stage.choose?.isNew);
  const list = useRef<HTMLOListElement>(null);
  const press = useRef<{ timer: number; isLong: boolean } | null>(null);
  const seen = point?.sentenceId ?? (isFind ? draft.picked : null);
  // 고른 문장이나 선생님이 짚은 문장이 가려 있으면 종이 안에서만 보이는 데로 올린다. 도장이 붙어 길어진 때에도 다시 본다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 판정이 붙으면 줄의 높이가 달라진다
  useEffect(() => {
    const line = list.current?.querySelector<HTMLElement>(
      `[data-sentence="${seen}"]`,
    );
    const body = line?.closest<HTMLElement>(".paper-body");
    if (!line || !body) return;
    const reveal = () => {
      const at = line.getBoundingClientRect();
      const view = body.getBoundingClientRect();
      const left = body.scrollHeight - body.scrollTop - body.clientHeight;
      const bottom = view.bottom - (left <= 1 ? 0 : MORE_HEIGHT);
      if (at.top >= view.top && at.bottom <= bottom) return;
      body.scrollTo({
        top: body.scrollTop + at.top - view.top - view.height / 3,
        behavior: "smooth",
      });
    };
    // 선생님의 말이 길어지며 종이가 낮아진 때에도 다시 본다(처음 지켜볼 때 한 번 불린다)
    const watch = new ResizeObserver(reveal);
    watch.observe(body);
    return () => watch.disconnect();
  }, [seen, verdict]);
  if (!story) return <p className="empty">여기에 쓸 이야기가 없어요.</p>;

  const glossary = paper.solo ? NO_GLOSS : story.glossary;
  const pinned = (story.pictures ?? []).filter(pictureOf);
  const openWord = (word: string) => {
    read(`word:${word}`, word, "en");
    const isKnown = glossary.some((g) => g.en === word);
    if (isKnown && !draft.words.includes(word)) onStudy({ word });
    patch({ words: toggled(draft.words, word) });
  };
  // 낱말을 길게 누르면 그 낱말의 쪽지가 펴진다
  const onDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || isLocked) return;
    const { clientX: x, clientY: y, currentTarget } = event;
    const word = [
      ...currentTarget.querySelectorAll<HTMLElement>("[data-word]"),
    ].find((node) => {
      const box = node.getBoundingClientRect();
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    })?.dataset.word;
    if (!word) return;
    const state = {
      isLong: false,
      timer: window.setTimeout(() => {
        state.isLong = true;
        const known = glossary.find((g) =>
          piecesOf(word, [g]).some((p) => p.gloss),
        );
        openWord(known?.en ?? word);
      }, LONG_PRESS_MS),
    };
    press.current = state;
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

  return (
    <div className={`story ${isOne ? "is-one" : ""}`}>
      {isOne ? null : (
        <div className="story-title">
          <h3 lang="en">{story.title}</h3>
          {pinned.map((word) => (
            <img key={word} src={pictureOf(word)} alt="" />
          ))}
        </div>
      )}
      <ol
        className="sentences"
        ref={list}
        style={{ "--n": story.sentences.length } as CSSProperties}
      >
        {story.sentences.map((s) => {
          const isPicked = isFind && draft.picked === s.id;
          const isOpen = !isFind && !isAsking && draft.opened.includes(s.id);
          const isPointed = point?.sentenceId === s.id && !point.word;
          return (
            <li
              key={s.id}
              data-sentence={s.id}
              onPointerDown={onDown}
              onPointerUp={cancel}
              onPointerLeave={cancel}
              onPointerCancel={cancel}
              onContextMenu={(event) => event.preventDefault()}
              className={[
                "sentence",
                isPicked && "is-picked",
                isPicked && verdict && `is-${verdict}`,
                isPointed && "is-pointed",
                playing === s.id && "is-reading",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <button
                type="button"
                className="hit"
                aria-label={`${s.en} ${isFind ? "고르기" : isAsking ? "듣기" : "듣고 뜻 보기"}`}
                aria-pressed={isFind ? isPicked : undefined}
                aria-expanded={isFind || isAsking ? undefined : isOpen}
                onClick={() => {
                  if (wasLong()) return;
                  read(s.id, s.en, "en");
                  // 답을 고르느라 누른 것은 들어 본 것으로 세지 않는다
                  if (!isFind) onStudy({ line: s.id });
                  if (isAsking) return;
                  if (!isFind) patch({ opened: toggled(draft.opened, s.id) });
                  else if (!isLocked) patch({ picked: s.id });
                }}
              />
              <span className="en">
                <span className="band">
                  <English
                    text={s.en}
                    glossary={glossary}
                    onWord={(gloss) => {
                      if (!wasLong()) openWord(gloss.en);
                    }}
                    opened={draft.words}
                    point={point}
                    sentenceId={s.id}
                  />
                </span>
                {isPicked ? (
                  verdict ? (
                    <Stamp paper={paper} />
                  ) : (
                    <Mark label="고른 문장" />
                  )
                ) : null}
              </span>
              {isFind ? null : (
                <span className="hear" aria-hidden="true">
                  <Sound />
                </span>
              )}
              {isOpen ? <span className="ko">{s.ko}</span> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
