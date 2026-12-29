import { useSpeech } from "../../voice/speech";
import { Bulb, Sound, Stop } from "../icons";
import { ListenLine } from "./english";
import type { StageProps } from "./paper-props";

/** 들려줄 문장 카드와 짧게 나눈 조각, 그 아래 마이크. */
export function SpeakPaper({ paper, point, patch, pad }: StageProps) {
  const { playing, read } = useSpeech();
  const { stage, draft } = paper;
  const speak = stage.kind === "speak" ? stage.speak : null;
  if (!speak) return null;
  const isAnswer = speak.mode === "answer";
  const showsChunks =
    speak.chunks.length > 0 && (!isAnswer || draft.isHintOpen);
  return (
    <div className="speak">
      <div className="speak-card">
        {isAnswer && speak.questionEn ? (
          <ListenLine
            id="speak:q"
            en={speak.questionEn}
            ko={speak.questionKo ?? undefined}
            point={point}
          />
        ) : null}
        {!isAnswer && speak.modelEn ? (
          <ListenLine id="speak:m" en={speak.modelEn} point={point} />
        ) : null}
        {isAnswer && speak.modelEn ? (
          draft.isHintOpen ? (
            <div className="hint-open">
              <ListenLine id="speak:h" en={speak.modelEn} />
            </div>
          ) : pad === null ? null : (
            <button
              type="button"
              className="plain-button hint-button"
              onClick={() => patch({ isHintOpen: true })}
            >
              <Bulb />
              힌트
            </button>
          )
        ) : null}
        {showsChunks ? (
          <div className="chunks">
            <span className="ko">조각으로 나눠 들어 봐요</span>
            <span className="chunk-row">
              {speak.chunks.map((chunk) => {
                const id = `chunk:${chunk}`;
                return (
                  <button
                    key={chunk}
                    type="button"
                    className={`chunk ${playing === id ? "is-reading" : ""}`}
                    onClick={() => read(id, chunk, "en")}
                  >
                    {playing === id ? <Stop /> : <Sound />}
                    <span lang="en">{chunk}</span>
                  </button>
                );
              })}
            </span>
          </div>
        ) : null}
      </div>
      {pad}
      {pad === null && paper.heard ? (
        <p className={`my-heard ${paper.isPraised ? "is-praised" : ""}`}>
          <small>
            {paper.heard.isTyped ? "글로 답한 말" : "마이크가 받아 적은 말"}
          </small>
          <span className="band" lang="en">
            {paper.heard.text}
          </span>
        </p>
      ) : null}
    </div>
  );
}
