import type { ComponentType } from "react";
import { StoryPaper } from "../../story";
import { WritePaper } from "../../write";
import type { Paper } from "../player";
import type { SceneStage } from "../scene-types";
import { builtOf } from "../text";
import { BuildPaper } from "./build";
import { ChoosePaper } from "./choose";
import { ComparePaper } from "./compare";
import { MicHelpPaper } from "./mic-help";
import { NotePaper } from "./note";
import type { StageProps } from "./paper-props";
import { RecapPaper } from "./recap";
import { SortPaper } from "./sort";
import { SpeakPaper } from "./speak";
import { TalkPaper } from "./talk";

type Entry = {
  /** 종이 머리와 지나온 종이 목록에 보일 이름. */
  label: string;
  Body: ComponentType<StageProps>;
  /** 답을 내는 단추의 글. */
  done?: string;
  /** 지금 넣은 것으로 낼 수 있는 답. 덜 했으면 null. */
  answer?: (paper: Paper) => string | null;
};

const picked = ({ draft }: Paper) => draft.picked;

/** 활동을 더할 때는 부품 하나와 이 표의 한 줄을 더한다. */
export const STAGES: Record<SceneStage["kind"], Entry> = {
  story: {
    label: "이야기 읽기",
    Body: StoryPaper,
  },
  find: {
    label: "문장 찾기",
    Body: StoryPaper,
    done: "이 문장이에요",
    answer: picked,
  },
  choose: {
    label: "알맞은 말 고르기",
    Body: ChoosePaper,
    done: "이걸로 할래요",
    answer: picked,
  },
  build: {
    label: "문장 만들기",
    Body: BuildPaper,
    done: "다 만들었어요",
    answer: ({ stage, draft }) =>
      stage.kind !== "build" || !stage.build || draft.slots.includes(null)
        ? null
        : builtOf(stage.build, draft.slots),
  },
  compare: {
    label: "두 문장 비교하기",
    Body: ComparePaper,
    done: "이 낱말이에요",
    answer: picked,
  },
  speak: {
    label: "소리 내어 말하기",
    Body: SpeakPaper,
  },
  note: {
    label: "선생님 쪽지",
    Body: NotePaper,
  },
  write: {
    label: "문장 쓰기",
    Body: WritePaper,
    done: "선생님께 보여 줄래요",
  },
  sort: {
    label: "카드 나누기",
    Body: SortPaper,
    done: "다 나눴어요",
    answer: ({ draft }) =>
      draft.piles.includes(null) ? null : draft.piles.join("|"),
  },
  talk: { label: "이야기 나누기", Body: TalkPaper },
  micHelp: { label: "마이크 살펴보기", Body: MicHelpPaper },
  recap: { label: "여러 장면에서 해 본 것", Body: RecapPaper },
};

/** 종이의 이름. 같은 활동이라도 하는 일이 다르면 다른 이름으로 부른다. */
export function labelOf(stage: SceneStage): string {
  if ("labelKo" in stage) return String(stage.labelKo);
  if (stage.kind === "recap" && stage.of) return "혼자 낸 답 돌아보기";
  if (stage.kind === "write" && stage.isOwn) return "내 말로 설명하기";
  if (stage.kind === "choose" && stage.choose?.isNew) return "새 문장 읽기";
  if (stage.kind === "choose" && stage.story) return "읽고 답하기";
  if (stage.kind === "find" && stage.find?.ofKo) return "문장 찾기";
  return STAGES[stage.kind].label;
}
