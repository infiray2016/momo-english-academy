// 선생님이 짚은 곳이 지금 종이에 있는지 가린다. 없으면 까닭을 돌려주고, 화면은 그리지 않는다.
import type { Paper } from "./paper";
import { isFormOf, plain, same } from "./text";
import type { Point } from "./types";

/** 짚는 표시를 그릴 수 있는 글. 화면에 보이는 것만 센다. */
function textsOn({ stage, draft, isDone }: Paper): string[] {
  switch (stage.kind) {
    case "choose":
      return stage.choose?.stemEn ? [stage.choose.stemEn] : [];
    case "compare":
      return stage.compare ? [stage.compare.leftEn, stage.compare.rightEn] : [];
    case "note":
      return stage.note?.examples.map((e) => e.en) ?? [];
    case "speak": {
      const shown =
        stage.speak?.mode === "answer"
          ? stage.speak.questionEn
          : stage.speak?.modelEn;
      return shown ? [shown] : [];
    }
    case "write":
      return isDone ? [draft.text] : [];
    default:
      return [];
  }
}

/** 짚은 곳이 종이에 없으면 그 까닭. 있으면 null. */
export function missingOn(
  paper: Paper | undefined,
  { sentenceId, word }: Point,
): string | null {
  if (!paper) return "책상에 종이가 없음";
  const { stage, story } = paper;
  if (stage.kind === "build")
    return !sentenceId && word && stage.build?.tiles.some((t) => same(t, word))
      ? null
      : "그 카드가 종이에 없음";
  if (sentenceId && !story?.sentences.some((s) => s.id === sentenceId))
    return "그 문장이 종이에 없음";
  if (!word) return null;
  const texts = story
    ? story.sentences
        .filter((s) => !sentenceId || s.id === sentenceId)
        .map((s) => s.en)
    : textsOn(paper);
  const marks = plain(word).split(" ").filter(Boolean);
  const isHere = texts.some((text) => {
    const words = plain(text).split(" ");
    return marks.every((m) => words.some((w) => isFormOf(w, m)));
  });
  return isHere ? null : "그 낱말이 종이에 없음";
}
