// 이음 부품: 묶을 때 시안의 stages/question.tsx 자리에 들어간다(build.mjs).
// 글이 함께 놓인 종이는 모두 같은 모양이다(13절 C335 · C342): 글이 위, 물음이나 안내의 띠가 그 아래, 답하는 자리와 단추가 맨 아래. 쪽지를 글 옆에 두지 않는다.
// 근거 찾기 종이에는 재료의 답이 적힌다(재료 m4). 아이가 그 답을 냈는지와 상관없이 적히므로 이름표를 '내 답'이 아니라 '답'으로 한다.

import type { Sheet } from "./papers";
import type { Paper } from "./parts/player";
import { Mark, Stamp, verdictOf } from "./parts/stages/mark";
import type { StageProps } from "./parts/stages/paper-props";
import {
  QuestionBox as DemoQuestionBox,
  hasQuestion as demoHasQuestion,
} from "./parts/stages/question";
import { isEnglish, isPassage } from "./passage";
import { isTwice } from "./unpick";
import { WriteBox } from "./write";

/** 물음이나 안내를 글 아래의 띠로 두는 종이인가. 시안은 이야기 · 쓰기와, 답이 함께 놓이지 않은 찾기의 쪽지를 글 옆에 둔다. */
export const hasQuestion = (paper: Paper) =>
  demoHasQuestion(paper) ||
  (paper.story !== null &&
    ["story", "find", "write"].includes(paper.stage.kind));

export function QuestionBox(props: StageProps) {
  const { stage } = props.paper;
  if (stage.kind === "write") return <WriteBox {...props} />;
  if (isPassage(props.paper.story)) {
    if (stage.kind === "choose") return <PassageAnswers {...props} />;
    // 도장을 글 사이에 넣으면 뒤의 글이 밀린다. 물음 띠의 모서리에 붙인다
    if (stage.kind === "find" && !stage.find?.ofKo)
      return (
        <p className="passage-stamp">
          <Stamp paper={props.paper} />
        </p>
      );
  }
  if (stage.kind !== "find") return <DemoQuestionBox {...props} />;
  if (!stage.find?.ofKo) return null;
  return (
    <p className="my-answer">
      <span>{stage.find.ofKo}</span>
      <b>
        <small>답</small>
        {stage.find.answerKo}
      </b>
    </p>
  );
}

/** 긴 글의 보기: 넓으면 두 줄 두 칸, 좁으면 한 줄에 하나(passage.css). 고른 보기를 다시 누르면 풀린다. 맞은 답은 풀지 않는다(문장 찾기와 같다). */
function PassageAnswers({ paper, isLocked, patch }: StageProps) {
  const { stage, draft } = paper;
  if (stage.kind !== "choose" || !stage.choose) return null;
  const verdict = verdictOf(paper);
  const { missed } = paper as Sheet;
  return (
    <div className="answers is-grid">
      {stage.choose.options.map((option) => {
        const isPicked = draft.picked === option;
        const mark = isPicked && verdict;
        // 방금 틀린 보기에는 도장이 있다
        const isMissed = !mark && missed.includes(option);
        return (
          <button
            key={option}
            type="button"
            className={`card ${mark ? `is-${mark}` : ""} ${isMissed ? "is-missed" : ""}`}
            lang={isEnglish(option) ? "en" : undefined}
            aria-pressed={isPicked}
            aria-disabled={isLocked}
            onClick={({ timeStamp }) => {
              if (isTwice(`answer:${option}`, timeStamp) || isLocked) return;
              if (isPicked && verdict === "right") return;
              patch({ picked: isPicked ? null : option });
            }}
          >
            <span>{option}</span>
            {isMissed ? (
              <span className="was-missed" lang="ko">
                앞에서 골랐던 답
              </span>
            ) : null}
            {isPicked ? <Mark verdict={verdict} /> : null}
          </button>
        );
      })}
    </div>
  );
}
