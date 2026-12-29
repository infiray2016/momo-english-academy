import { useEffect, useRef } from "react";
import { Bulb } from "../icons";
import type { TalkLine } from "../player";
import { ListenLine } from "./english";
import type { StageProps } from "./paper-props";

/** 회화 종이. 선생님은 말풍선으로 말하고, 오간 말은 공책에 받아 적듯 쌓인다. */
export function TalkPaper({ paper, play, early, patch, pad }: StageProps) {
  const { stage, draft } = paper;
  const end = useRef<HTMLDivElement>(null);
  const log: TalkLine[] = [
    ...play.log,
    ...early.map((line, i) => ({
      id: play.log.length + i,
      who: "teacher" as const,
      text: line.en ?? line.ko,
      ko: line.en ? line.ko : "",
    })),
  ];
  // biome-ignore lint/correctness/useExhaustiveDependencies: 새 줄이 적힐 때마다 맨 아래 줄을 보인다
  useEffect(() => {
    const node = end.current;
    node?.scrollTo({ top: node.scrollHeight });
  }, [log.length]);
  if (stage.kind !== "talk") return null;
  const { hint } = stage;
  const isOver = play.beat.next.on !== "voice";
  return (
    <div className="talk-paper">
      <div className="talk-log" ref={end}>
        {log.length === 0 ? (
          <p className="talk-empty">나눈 이야기가 여기에 적혀요.</p>
        ) : (
          <ol>
            {log.map((line) => (
              <li key={line.id} className={`by-${line.who}`}>
                <span className="by">
                  {line.who === "me" ? "나" : "선생님"}
                  {line.isTyped ? <small>글로</small> : null}
                </span>
                <span>
                  <span lang={/[가-힣]/.test(line.text) ? undefined : "en"}>
                    {line.text}
                  </span>
                  {line.ko ? <span className="ko">{line.ko}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {hint && !isOver ? (
        draft.isHintOpen ? (
          <div className="hint-open">
            <ListenLine id="talk:hint" en={hint.en} ko={hint.ko} />
          </div>
        ) : (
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
      {pad}
    </div>
  );
}
