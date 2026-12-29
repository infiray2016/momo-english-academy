import type { ReactNode } from "react";
import type { Draft, Paper, Play } from "../player";
import type { Point, SayLine } from "../types";

export type StageProps = {
  paper: Paper;
  play: Play;
  point: Point | null;
  /** 지나온 종이를 다시 보거나 선생님이 보는 중이면 넣을 수 없다. */
  isLocked: boolean;
  patch: (change: Partial<Draft>) => void;
  /** 글의 문장을 눌러 듣거나(line) 낱말의 뜻을 보았다(word)고 적는다. */
  onStudy: (what: { line?: string; word?: string }) => void;
  /** 글의 낱말을 골라 바로 묻는다. */
  onAskWord: (word: string) => void;
  /** 회화에서 말풍선에서 물러난 선생님의 앞 말. 종이에 먼저 적힌다. */
  early: SayLine[];
  /** 마이크와 그 상태(말하기 · 회화). */
  pad: ReactNode;
  /** 이 차례의 답 카드(마이크 안내 종이에서만 종이 안에 놓인다). */
  choices: ReactNode;
  /** 쓰던 글을 선생님께 보인다. */
  onSubmit: () => void;
  /** 쓰는 칸 바로 아래에 둘 내는 단추(세로 · 휴대폰). 화면 자판이 올라와도 칸과 함께 보인다. */
  submit: ReactNode;
  /** 종이가 커서 접어 둔 줄을 펴서 보여도 되는가(세로). */
  isRoomy: boolean;
};
