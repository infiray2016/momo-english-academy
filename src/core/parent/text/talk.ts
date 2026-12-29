// '대화 기록' · '회화 선생님' 칸과 대화 하나의 전문의 글(부모 화면 1차 묶음 마, 13절 C280 · C287 — 목업 판 3 의 꼴). 이름표와 짧은 안내만 둔다.
// 선생님 목소리 안내문(C228)과 거부한 이름의 글(C237)은 첫 실행과 같은 글이라 여기 두지 않고 core/teacher/name 의 것을 그대로 쓴다.
import type { Activity } from "@/core/parent/activity";
import { dateText, titleText } from "@/core/parent/text/home";

/** 지울 수 없는 까닭: 진행 중 · 끝맺음(요약)을 만드는 중. */
export type TalkEraseBlock = "open" | "closing";

export const TALK_TEXT = {
  // 대화 기록
  talks: "대화 기록",
  date: "날짜",
  lesson: "수업",
  teacher: "선생님",
  memory: "선생님이 기억한 것",
  open: "대화 보기",
  noRecord: "기록 없음",
  // 대화 하나
  back: "기록으로",
  /** 전문의 아이 쪽 화자. */
  child: "아이",
  dontKnow: "'잘 모르겠어요' 단추를 누름",
  notHeard: "말소리 없음",
  /** 아이가 한국어로 물은 말과 선생님의 한국어 답(수업 안 한국어로 묻기). */
  koAsk: "한국어 질문",
  koAnswer: "한국어 답",
  erased: "삭제된 기록",
  // 지우기
  erase: "이 대화 지우기",
  eraseGone:
    "지워지는 것: 이 대화의 전문, 한국어로 묻고 답한 글, 따라 말한 글, 수업 끝의 잘한 말, 선생님이 기억한 것",
  eraseKept: "남는 것: 학습 시간, 말한 문장 수, 단원 단어 기록",
  eraseWarn: "지우면 되돌릴 수 없습니다.",
  eraseSubmit: "지우기",
  cancel: "취소",
  eraseFailed: "지우지 못함 · 잠시 뒤 다시 시도",
  // 회화 선생님
  teachers: "회화 선생님",
  using: "사용 중",
  selectable: "선택 가능",
  selected: "선택함",
  change: "변경",
  teacherNote:
    "진행 중인 회화는 지금 선생님으로 끝나고 다음에 여는 회화부터 바뀝니다. 선생님과 친해진 정도와 지난 이야기는 그대로 이어집니다.",
  notChosen: "선생님은 아이가 첫 수업에서 고릅니다.",
  failed: "저장하지 못함 · 잠시 뒤 다시 시도",
  // 부르는 이름
  callName: "선생님이 부르는 이름",
  edit: "수정",
  save: "저장",
  callNameSaved: "저장됨 · 다음에 여는 수업부터 적용",
} as const;

const ERASE_BLOCK: Record<TalkEraseBlock, string> = {
  open: "진행 중인 대화는 지울 수 없습니다. 아이가 대화를 끝내면 지울 수 있습니다.",
  closing: "대화를 정리하는 중입니다. 잠시 뒤 지울 수 있습니다.",
};
export const eraseBlockText = (block: TalkEraseBlock) => ERASE_BLOCK[block];

export const earlierText = (n: number) => `이전 대화 ${n}개`;
/** 줄마다 다른 접근 이름(보이는 글이 끝에 그대로 든다). */
export const openTalkName = (talk: Pick<Activity, "title" | "kind" | "day">) =>
  `${dateText(talk.day)} ${titleText(talk)} ${TALK_TEXT.open}`;
export const teacherChangedText = (nameKo: string) => `변경됨 · ${nameKo}`;
export const emptyCallNameText = (englishName: string) =>
  `비우면 영어 이름(${englishName})으로 부릅니다.`;
