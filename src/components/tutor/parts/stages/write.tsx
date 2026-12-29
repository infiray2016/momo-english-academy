import { useEffect, useRef } from "react";
import { Pencil } from "../icons";
import { isFormOf, splitTail } from "../text";
import { English } from "./english";
import { Stamp } from "./mark";
import type { StageProps } from "./paper-props";

const MAX_TEXT = 160;
/** 영어 문장을 쓰는 종이와, 읽은 것을 자기 말로 적는 종이의 이름표. */
const LABELS = {
  english: {
    before: "처음 쓴 문장",
    first: "문장 쓰기",
    again: "고쳐 쓰기",
    hint: "여기에 적어요",
  },
  own: {
    before: "아까 적은 말",
    first: "여기에 적어요",
    again: "다시 적기",
    hint: "우리말로 적어도 돼요",
  },
};

/** 쓰는 칸의 높이를 글의 줄 수에 맞춘다. */
const fitHeight = (node: HTMLTextAreaElement) => {
  node.style.height = "auto";
  node.style.height = `${node.scrollHeight}px`;
};

/** 자판으로 쓰는 종이. 처음 쓰기 · 고쳐 쓰기 · 이어 쓰기가 눈으로 갈린다. */
export function WritePaper({
  paper,
  point,
  isLocked,
  patch,
  onSubmit,
  submit,
}: StageProps) {
  const { stage, draft, before } = paper;
  const field = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // 글이 길어지면 칸이 함께 자란다
  // biome-ignore lint/correctness/useExhaustiveDependencies: 글이 바뀔 때마다 높이를 다시 잰다
  useEffect(() => {
    if (field.current) fitHeight(field.current);
  }, [draft.text]);
  // 종이의 크기가 바뀌면 줄 수를 다시 재고, 화면 자판이 올라온 때에는 쓰는 칸과 내는 단추를 보이는 데로 데려온다
  useEffect(() => {
    const node = field.current;
    const body = node?.closest<HTMLElement>(".paper-body");
    if (!node || !body) return;
    const watch = new ResizeObserver(() => {
      fitHeight(node);
      if (document.activeElement === node)
        box.current?.scrollIntoView({ block: "nearest" });
    });
    watch.observe(body);
    return () => watch.disconnect();
  }, []);
  if (stage.kind !== "write") return null;
  const { first, bank, extendKo } = stage;
  const earlier = first ? (first.text ?? before) : null;
  const phase = extendKo ? "more" : earlier ? "again" : "first";
  const mark = first?.mark ?? null;
  const names = LABELS[stage.isOwn ? "own" : "english"];
  // 우리말로 적을 수 있는 칸은 영어로 읽어 주지 않는다
  const lang = stage.isOwn ? undefined : "en";

  const addWord = (word: string) => {
    const text = draft.text.trimEnd();
    patch({ text: text ? `${text} ${word}` : word });
    field.current?.focus({ preventScroll: true });
  };

  return (
    <div className="write" data-phase={phase}>
      {earlier ? (
        <div className="first-row">
          <div className="first-line">
            <small>
              {phase === "more" ? "지금까지 쓴 문장" : names.before}
            </small>
            <p className="en" lang={lang}>
              {mark ? <Marked text={earlier} word={mark.word} /> : earlier}
            </p>
          </div>
          {mark ? (
            <p className="teacher-note">
              <Pencil />
              <span>{mark.noteKo}</span>
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="field" ref={box}>
        <div className={`editor ${paper.isPraised ? "is-praised" : ""}`}>
          <label htmlFor={paper.key}>
            {phase === "more"
              ? (extendKo ?? "이어 쓰기")
              : phase === "again"
                ? names.again
                : names.first}
          </label>
          {paper.isDone ? (
            <p className="written en" lang={lang}>
              <span className="band">
                {stage.isOwn ? (
                  draft.text
                ) : (
                  <English text={draft.text} point={point} />
                )}
              </span>
              <Stamp paper={paper} />
            </p>
          ) : (
            <textarea
              id={paper.key}
              ref={field}
              lang={lang}
              rows={1}
              maxLength={MAX_TEXT}
              autoCapitalize="sentences"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              readOnly={isLocked}
              value={draft.text}
              placeholder={bank ? "낱말을 누르거나 적어요" : names.hint}
              onChange={(event) =>
                patch({ text: event.target.value.replace(/\n/g, " ") })
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                if (!isLocked) onSubmit();
              }}
            />
          )}
        </div>
        {submit ? <div className="send">{submit}</div> : null}
      </div>
      {bank ? (
        <div className="bank">
          {bank.map((word) => (
            <button
              key={word}
              type="button"
              className="card"
              lang="en"
              aria-disabled={isLocked || paper.isDone}
              onClick={() => {
                if (!isLocked && !paper.isDone) addWord(word);
              }}
            >
              {word}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** 짚는 곳 한 군데에만 연필 표시를 한다(처음 나온 것 하나). */
function Marked({ text, word }: { text: string; word: string }) {
  const words = [...text.matchAll(/\S+/g)];
  const at = words.findIndex((m) => isFormOf(splitTail(m[0])[0], word));
  return words.map((m, i) => (
    <span key={m.index}>
      {i > 0 ? " " : null}
      {i === at ? <em className="penciled">{m[0]}</em> : m[0]}
    </span>
  ));
}
