import type { Paper } from "../player";
import { Mark, verdictOf } from "./mark";
import type { StageProps } from "./paper-props";

/** 글을 넓게 두고 물음을 종이 아래에 하나만 두는 종이인가. */
export const hasQuestion = ({ stage, story }: Paper) =>
  story !== null &&
  ((stage.kind === "choose" && !stage.choose?.stemEn) ||
    (stage.kind === "find" && Boolean(stage.find?.ofKo)));

/** 종이 아래의 물음 칸: 답하기에서는 보기 카드, 근거 찾기에서는 방금 한 답. */
export function QuestionBox({ paper, isLocked, patch }: StageProps) {
  const { stage, draft } = paper;
  if (stage.kind === "find")
    return (
      <p className="my-answer">
        <span>{stage.find?.ofKo}</span>
        <b>
          <small>내 답</small>
          {stage.find?.answerKo}
        </b>
      </p>
    );
  if (stage.kind !== "choose" || !stage.choose) return null;
  const verdict = verdictOf(paper);
  const { options } = stage.choose;
  return (
    <div className="answers">
      {options.map((option) => {
        const isPicked = draft.picked === option;
        return (
          <button
            key={option}
            type="button"
            className={`card ${isPicked && verdict ? `is-${verdict}` : ""}`}
            aria-pressed={isPicked}
            aria-disabled={isLocked}
            onClick={() => {
              if (!isLocked) patch({ picked: option });
            }}
          >
            {option}
            {isPicked ? <Mark verdict={verdict} /> : null}
          </button>
        );
      })}
    </div>
  );
}
