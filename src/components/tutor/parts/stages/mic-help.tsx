import { MicOff } from "../icons";
import type { StageProps } from "./paper-props";

const HELP = {
  denied: {
    title: "이 기기에서 마이크가 꺼져 있어요",
    lines: [
      "기기의 설정에서 마이크를 허용하면 다시 말할 수 있어요.",
      "지금은 글로 답해도 수업은 똑같이 이어져요.",
    ],
  },
  silent: {
    title: "소리가 들어오지 않았어요",
    lines: [
      "마이크 가까이에서 한 번 더 말해 보세요.",
      "이어폰을 꽂았다면 빼고 해 보는 것도 좋아요.",
    ],
  },
} as const;

/** 마이크를 쓸 수 없을 때. 까닭과 할 수 있는 길을 함께 보인다. */
export function MicHelpPaper({ paper, choices, pad }: StageProps) {
  const { stage } = paper;
  if (stage.kind !== "micHelp") return null;
  const help = HELP[stage.reason];
  return (
    <div className="mic-help">
      <span className="mic-off">
        <MicOff />
      </span>
      <h3>{help.title}</h3>
      <ul>
        {help.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {choices}
      {pad}
    </div>
  );
}
