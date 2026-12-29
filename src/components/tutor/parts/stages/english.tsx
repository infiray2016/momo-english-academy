import type { ReactNode } from "react";
import { useSpeech } from "../../voice/speech";
import { Ask, Sound, Stop } from "../icons";
import { words as pictures } from "../images";
import { isFormOf, piecesOf, splitTail, tonedAt } from "../text";
import type { Gloss, Point } from "../types";

const NO_GLOSS: Gloss[] = [];
const wordsOf = (text: string) => text.split(" ").filter(Boolean);

/** 영어 문장. 낱말 목록의 말은 누를 수 있고, 선생님이 짚은 낱말에는 형광펜이 그어진다. */
export function English({
  text,
  glossary = NO_GLOSS,
  onWord,
  opened,
  point,
  sentenceId,
  tone,
  who,
}: {
  text: string;
  glossary?: Gloss[];
  onWord?: (gloss: Gloss) => void;
  opened?: string[];
  point?: Point | null;
  sentenceId?: string;
  /** 색으로 가를 말들. */
  tone?: string[];
  /** 누구 이야기인지를 가리키는 말. 색이 아니라 밑줄로 가른다. */
  who?: string;
}) {
  const marks = wordsOf(point?.word ?? "");
  const isHere =
    marks.length > 0 &&
    (!point?.sentenceId || point.sentenceId === sentenceId || !sentenceId);
  const toned = tonedAt(text, tone ?? []);
  const whoAt = tonedAt(text, who ? [who] : []);
  return (
    <span lang="en">
      {piecesOf(text, glossary).map((piece, i) => {
        const [body, tail] = splitTail(piece.text);
        const { gloss } = piece;
        const isMarked =
          isHere &&
          wordsOf(body).some((w) => marks.some((m) => isFormOf(w, m)));
        const isToned = toned.has(piece.at);
        const className =
          [
            isMarked && "marked",
            isToned && "toned",
            whoAt.has(piece.at) && "who-word",
          ]
            .filter(Boolean)
            .join(" ") || undefined;
        return (
          <span key={piece.at}>
            {i > 0 && piece.at > 0 ? " " : null}
            <span className="piece" data-word={body}>
              {gloss && onWord ? (
                <button
                  type="button"
                  className="word"
                  aria-label={body}
                  aria-expanded={opened?.includes(gloss.en) ?? false}
                  onClick={() => onWord(gloss)}
                >
                  {/* 낱말의 누름 자리는 56px 이고, 점선과 마침표는 글자 바로 옆에 붙는다 */}
                  <span className={className}>
                    <span className="word-in">{body}</span>
                    {tail}
                  </span>
                </button>
              ) : (
                <>
                  <span className={className}>{body}</span>
                  {tail}
                </>
              )}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** 문장 하나를 듣는 줄. 줄 어디를 눌러도 읽어 주고, 읽는 중에 누르면 멈춘다. */
export function ListenLine({
  id,
  en,
  ko,
  point,
  tags,
}: {
  id: string;
  en: string;
  ko?: string;
  point?: Point | null;
  /** 영어 끝에 붙는 작은 이름표. */
  tags?: ReactNode;
}) {
  const { playing, read } = useSpeech();
  const isPlaying = playing === id;
  return (
    <div className={`listen ${isPlaying ? "is-reading" : ""}`}>
      <button
        type="button"
        className="hit"
        aria-label={`${en} ${isPlaying ? "멈춤" : "듣기"}`}
        onClick={() => read(id, en, "en")}
      />
      <span className="ear">{isPlaying ? <Stop /> : <Sound />}</span>
      <span className="listen-text">
        <span className="en">
          <English text={en} point={point} />
        </span>{" "}
        {tags}
        {ko ? <span className="ko">{ko}</span> : null}
      </span>
    </div>
  );
}

/** 낱말 뜻 쪽지. 더 궁금하면 선생님께 바로 물을 수 있다. */
export function WordSlip({
  word,
  ko,
  onAsk,
}: {
  word: string;
  ko: string | null;
  onAsk?: () => void;
}) {
  return (
    <span className="slip">
      <span className="slip-word">
        <b lang="en">{word}</b>
        {ko ? <span>{ko}</span> : null}
      </span>
      {onAsk ? (
        <button type="button" className="slip-ask" onClick={onAsk}>
          <Ask />이 낱말 물어보기
        </button>
      ) : null}
    </span>
  );
}

export const pictureOf = (word: string): string | undefined =>
  pictures[word.toLowerCase()];
