// 할 일의 원본. 종이의 물음 쪽지와 선생님 말풍선의 마지막 줄이 모두 여기서 글을 가져온다.
import type { SceneStage } from "./scene-types";

export type Slip = { text: string; labelKo?: string };

const task = (stage: SceneStage, other: string): Slip => ({
  text: stage.taskKo ?? other,
});

/** 이 활동에서 할 일. 따로 시키는 것이 없는 종이는 null. */
export function slipOf(stage: SceneStage): Slip | null {
  switch (stage.kind) {
    case "story":
      return task(stage, "이야기를 읽어요. 모르는 낱말은 눌러 봐요.");
    case "find":
      // 물음만으로는 무엇을 눌러야 하는지 알 수 없어 할 일을 이어 적는다
      return stage.find
        ? {
            text: [stage.find.questionKo, stage.taskKo]
              .filter(Boolean)
              .join(" "),
          }
        : task(stage, "답이 있는 문장을 눌러요.");
    case "choose":
      return stage.choose && !stage.choose.stemEn
        ? { labelKo: "지금 물음", text: stage.choose.stemKo }
        : task(stage, "빈칸에 들어갈 말을 골라요.");
    case "build":
      return stage.build?.meaningKo
        ? { labelKo: "만들 문장", text: stage.build.meaningKo }
        : task(stage, "카드를 놓아 문장을 만들어요.");
    case "compare":
      return stage.compare?.askKo
        ? { text: stage.compare.askKo }
        : task(stage, "두 문장에서 다른 곳을 봐요.");
    case "speak":
      // 물음에 답하기는 물음이 듣는 줄로 보이므로 쪽지를 두지 않는다
      return stage.speak?.mode === "answer"
        ? null
        : task(stage, "듣고 소리 내어 말해요.");
    case "write":
      return { text: stage.promptKo };
    case "sort":
      return { text: stage.askKo };
    default:
      return null;
  }
}
