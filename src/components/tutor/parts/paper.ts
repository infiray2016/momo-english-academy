// 종이의 꼴. player.ts 에 있던 것을 글자 그대로 옮겼다. 파일끼리 서로 가져오는 고리(player → slip → passage, player → point)를 끊는다.
import type { Beat, SceneStage, TaskRole } from "./scene-types";
import type { SayLine, Story, Verdict } from "./types";

/** 학습자가 종이에 넣은 것. 종이마다 따로 남아 있어 물음을 다녀와도 사라지지 않는다. */
export type Draft = {
  opened: string[];
  words: string[];
  picked: string | null;
  slots: (number | null)[];
  slotAt: number | null;
  text: string;
  /** 카드 나누기: 카드마다 놓인 무더기. */
  piles: (string | null)[];
  isHintOpen: boolean;
};
export type Paper = {
  key: string;
  id: string;
  stage: SceneStage;
  story: Story | null;
  tagKo: string | null;
  draft: Draft;
  verdict: Verdict | null;
  /** 지금까지의 판정. */
  tries: Verdict[];
  isDone: boolean;
  /** 선생님이 이 종이에서 잘한 곳을 짚었는가(형광펜과 도장). */
  isPraised: boolean;
  /** 이 종이를 받기 바로 앞에 낸 글(고쳐 쓰기 · 이어 쓰기의 첫 줄). */
  before: string | null;
  solo: Beat["solo"];
  /** 이 종이를 하는 동안 선생님께 물어 설명을 들었는가. 그 뒤에 한 것은 '스스로'가 아니다. */
  isAided: boolean;
  /** 맞게 하지 못해 선생님이 보여 준 바른 문장. 학습자가 낸 답과 따로 적는다. */
  together: SayLine | null;
  /** 말하기 종이에서 학습자가 답한 것. 말한 것은 인식된 글이고, 글로 답했으면 isTyped. */
  heard: { text: string; isTyped: boolean } | null;
  /** 읽던 글에 물음만 붙은 종이. 새로 들어오는 움직임 없이 쪽지만 붙는다. */
  isSameText: boolean;
  /** 물음에 답하면서 잠깐 올린 종이. */
  isAside: boolean;
  /** 설명을 들은 뒤 스스로 답해 보는 새 문항. */
  isTry: boolean;
  /** 이 종이에서 푸는 문제의 구실. */
  role: TaskRole | null;
  /** 놓인 카드가 있는 채로 받은 종이. */
  isStarted: boolean;
  /** 지금까지 낸 답(차례대로). */
  picks: string[];
};
