import { useSpeech } from "../../voice/speech";
import { Dot, Pencil, Sound, Stop } from "../icons";
import { piecesOf, same, splitTail, tonedAt } from "../text";
import { English } from "./english";
import { Mark, Stamp, verdictOf } from "./mark";
import type { StageProps } from "./paper-props";

/** 두 문장 띠를 나란히 놓는다. 서로 다른 낱말에만 색이 있다. */
export function ComparePaper({ paper, point, isLocked, patch }: StageProps) {
  const { playing, read } = useSpeech();
  const { stage, draft } = paper;
  const compare = stage.kind === "compare" ? stage.compare : null;
  if (!compare) return null;
  const { focus, answerWord, who } = compare;
  const verdict = verdictOf(paper);
  // 답 낱말을 찾는 견주기에서는 첫 시도 전에 칠하지 않는다(색만 보고 맞히게 된다).
  // 한 번 낸 뒤나 선생님이 짚을 때 칠한다.
  const isToneShown =
    !answerWord || paper.tries.length > 0 || paper.isDone || Boolean(point);
  const tone = isToneShown ? focus : [];
  const strips = [
    { side: "left", en: compare.leftEn, ko: compare.leftKo },
    { side: "right", en: compare.rightEn, ko: compare.rightKo },
  ];
  const isIn = (en: string) =>
    draft.picked !== null &&
    piecesOf(en, []).some((p) => same(p.text, draft.picked ?? ""));
  return (
    <div className={`strips ${who ? "has-who" : ""}`}>
      {strips.map(({ side, en, ko }, i) => (
        <div
          key={side}
          className={`strip strip-${side} ${playing === side ? "is-reading" : ""}`}
        >
          {who ? <p className="who-tag">{who[i].labelKo}</p> : null}
          <p className="en">
            {answerWord ? (
              <span lang="en" className="pick-words">
                {piecesOf(en, []).map((piece) => {
                  const [word] = splitTail(piece.text);
                  const isPicked =
                    draft.picked !== null && same(draft.picked, word);
                  return (
                    <button
                      key={piece.at}
                      type="button"
                      className={[
                        "pick",
                        tonedAt(en, tone).has(piece.at) && "toned",
                        // 선생님이 짚은 낱말. 틀리게 고른 뒤에도 어느 쪽인지 보인다
                        point?.word && same(point.word, word) && "marked",
                        isPicked && verdict && `is-${verdict}`,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      aria-pressed={isPicked}
                      aria-disabled={isLocked}
                      onClick={() => {
                        read(`pick:${word}`, word, "en");
                        if (!isLocked) patch({ picked: word });
                      }}
                    >
                      {isPicked && verdict !== "right" ? (
                        verdict ? (
                          <Pencil />
                        ) : (
                          <Dot />
                        )
                      ) : null}
                      {piece.text}
                    </button>
                  );
                })}
              </span>
            ) : (
              <English text={en} tone={tone} who={who?.[i].en} point={point} />
            )}
          </p>
          <div className="strip-foot">
            <span className="ko">{ko}</span>
            {isIn(en) ? (
              verdict ? (
                <Stamp paper={paper} />
              ) : (
                <Mark label={`고른 답 ${draft.picked}`} />
              )
            ) : null}
            <button
              type="button"
              className="round"
              aria-label={`${en} ${playing === side ? "멈춤" : "듣기"}`}
              onClick={() => read(side, en, "en")}
            >
              {playing === side ? <Stop /> : <Sound />}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
