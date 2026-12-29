import { StoryPaper } from "../../story";
import { useSpeech } from "../../voice/speech";
import { HOW_LABEL } from "../did";
import { howOf } from "../player";
import { framePartsOf } from "../text";
import { English } from "./english";
import { Mark, Stamp, verdictOf } from "./mark";
import type { StageProps } from "./paper-props";

const HANGUL = /[가-힣]/;
/** 이보다 긴 보기가 있으면 두 줄로 나란히 놓는다(글자 수). */
const LONG_OPTION = 16;

/** 보기 카드를 누르면 빈칸에 들어간다. */
export function ChoosePaper(props: StageProps) {
  const { paper, point, isLocked, patch } = props;
  const { read } = useSpeech();
  const { stage, draft } = paper;
  const choose = stage.kind === "choose" ? stage.choose : null;
  if (!choose) return null;
  // 글을 보면서 답하는 물음은 글이 종이를 쓰고, 보기는 아래 칸에 놓인다
  if (paper.story) return <StoryPaper {...props} />;
  const verdict = verdictOf(paper);
  const { stemEn, stemKo, options } = choose;
  const parts = stemEn?.includes("__")
    ? framePartsOf({ frameEn: stemEn, tiles: [], answerEn: "", alsoOk: [] })
    : stemEn
      ? [stemEn]
      : [];
  return (
    <div className="choose">
      {stemEn ? (
        <div className="stem-box">
          <p className="stem en" lang="en">
            {parts.map((part, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 틀의 조각은 차례가 바뀌지 않는다
              <span key={i}>
                {i > 0 ? (
                  <span
                    className={[
                      "gap",
                      draft.picked && "is-filled",
                      verdict && `is-${verdict}`,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {draft.picked ?? " "}
                  </span>
                ) : null}
                <English text={part} point={point} />
              </span>
            ))}
          </p>
          <p className="ko">{stemKo}</p>
          <Stamp paper={paper} />
        </div>
      ) : (
        <Stamp paper={paper} />
      )}
      <div
        className={`options ${options.some((o) => o.length > LONG_OPTION) ? "is-long" : ""}`}
      >
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className="card"
            lang={HANGUL.test(option) ? undefined : "en"}
            aria-pressed={draft.picked === option}
            aria-disabled={isLocked}
            onClick={() => {
              if (isLocked) return;
              patch({ picked: option });
              if (!HANGUL.test(option)) read(`option:${option}`, option, "en");
            }}
          >
            {option}
            {draft.picked === option ? <Mark /> : null}
          </button>
        ))}
      </div>
      {paper.isTry && paper.picks.length > 0 ? (
        <p className="tried" role="status">
          <span>
            내가 고른 것 <b lang="en">{paper.picks.join(" → ")}</b>
          </span>
          {howOf(paper) === "open" ? null : <em>{HOW_LABEL[howOf(paper)]}</em>}
        </p>
      ) : null}
    </div>
  );
}
