import { ListenLine } from "./english";
import type { StageProps } from "./paper-props";

export function NotePaper({ paper, point }: StageProps) {
  const { stage } = paper;
  const note = stage.kind === "note" ? stage.note : null;
  if (!note) return null;
  return (
    <div className="note">
      <div className="note-lines">
        {note.linesKo.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <div className="note-examples">
        {note.examples.map((e) => (
          <ListenLine
            key={e.en}
            id={`ex:${e.en}`}
            en={e.en}
            ko={e.ko}
            point={point}
          />
        ))}
      </div>
    </div>
  );
}
