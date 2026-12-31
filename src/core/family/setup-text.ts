// 초대받은 집이 처음 보는 화면의 글과, 부모 화면의 '우리 가족' 칸 · PIN 다시 정하기 링크의 글(다른 가족 spec 설계 2 · 5, 13절 C367 ~ C371).
// 처음 보는 화면은 해요체, 부모 화면은 이름표와 짧은 안내로 쓴다. 규격과 그림에 글이 정해져 있지 않아 모두 제안이다.
import { FAMILY_CODE_MIN_LENGTH } from "@/core/family/code";

/** 자기 코드의 꼴. 막지 않고 알리기만 하는 말은 따로 둔다(C371). */
const CODE_SHAPE = `영문이나 숫자 ${FAMILY_CODE_MIN_LENGTH}자 이상`;

export const SETUP_TEXT = {
  // 복구 코드를 보임
  recoveryTitle: "복구 코드를 적어 두세요",
  recoveryBody:
    "PIN 을 잊었을 때 이 코드로 다시 정해요. 지금 한 번만 볼 수 있어요",
  recoveryPlace: "아이가 보지 않는 곳에 두세요",
  copy: "복사하기",
  copied: "복사했어요",
  copyFailed: "복사하지 못했어요. 코드를 길게 눌러 복사해 주세요",
  noted: "적어 두었어요",
  // 적기 전에 닫았다가 다시 연 때
  checkTitle: "복구 코드를 적어 두셨나요?",
  checkBody:
    "복구 코드는 다시 볼 수 없어요. 적어 두지 않았으면 PIN 을 넣고 새로 만들어 주세요",
  /** PIN 을 만든 기기가 아니면 여기서 새로 만들 수 없다. */
  checkElsewhere:
    "복구 코드는 다시 볼 수 없어요. 적어 두지 않았으면 다 마친 뒤 부모 화면의 설정에서 새로 만들어 주세요",
  remake: "새로 만들기",
  pinWrong: "PIN 이 맞지 않아요. 다시 넣어 주세요",
  pinLocked: (until: string) =>
    `여러 번 틀려서 ${until}까지 만들 수 없어요. 그 뒤에 다시 해 주세요`,
  failed: "지금은 할 수 없어요. 잠시 뒤에 다시 해 주세요",
  // 자기 코드
  codeTitle: "가족 코드를 정해 주세요",
  /** 방금 복구 코드를 본 기기에만 codeBody 앞에 붙인다. 새 링크로 다시 들어온 집은 복구 코드를 보지 않았다. */
  codeNotRecovery: "방금 적은 복구 코드와는 다른 코드예요.",
  codeBody:
    "다른 기기에서 처음 열 때, 그리고 이 기기에서 코드를 다시 물을 때 넣어요",
  codeLabel: "가족 코드",
  codeShape: CODE_SHAPE,
  codeHint: "다른 사람이 맞히기 어려운 코드가 좋아요",
  codeLink: "정한 뒤에는 받은 링크 대신 이 코드로 들어와요",
  codeSave: "이 코드로 정하기",
  /** 답이 오지 않은 때. 서버에서는 이미 정해졌을 수 있다. */
  codeNoAnswer:
    "답을 받지 못했어요. 코드를 넣는 화면이 나오면 방금 정한 코드를 넣어 주세요",
} as const;

export const SELF_TEXT = {
  // 가족 코드
  codeField: `새 코드(${CODE_SHAPE})`,
  codeHint: "다른 사람이 맞히기 어려운 코드 권함",
  codeWarn: "바꾸면 다른 기기는 모두 나가고 새 코드를 넣어야 열림",
  codeSave: "새 코드로 바꾸기",
  codeChanged: "변경됨 · 다른 기기에서는 새 코드 입력",
  codeFailed: {
    invalid: `${CODE_SHAPE} 입력`,
    taken: "쓸 수 없는 코드 · 다른 코드 입력",
    locked: "여러 번 거절되어 잠김 · 잠시 뒤 다시 시도",
    closed: "변경하지 못함 · 잠시 뒤 다시 시도",
    unavailable: "변경하지 못함 · 잠시 뒤 다시 시도",
  },
  codeNoAnswer: "응답을 받지 못함 · 코드 화면이 나오면 새 코드 입력",
  // 복구 코드
  recovery: "복구 코드",
  recoveryNote: "PIN 을 잊었을 때 새 PIN 을 정하는 코드",
  recoveryMade: "만들어 둠",
  recoveryNone: "아직 만들지 않음",
  recoveryMake: "만들기",
  recoveryRemake: "새로 만들기",
  recoveryWarn: "새로 만들면 전에 만든 복구 코드는 못 씀",
  recoveryShown: "지금 한 번만 보임 · 아이가 보지 않는 곳에 보관",
  pinField: "부모 PIN",
  recoveryNoAnswer: "응답을 받지 못함 · 새로 만들기를 다시 누름",
  copy: "복사",
  copied: "복사함",
  copyFailed: "복사하지 못함 · 코드를 길게 눌러 복사",
  noted: "적어 둠",
  /** PIN 을 다시 정한 뒤 새 복구 코드를 보일 때의 제목. */
  newRecovery: "새 복구 코드",
  // 학습 현황 맨 위의 한 줄
  noRecoveryLine: "PIN 을 잊었을 때 쓸 복구 코드가 아직 없음",
  noticeLine: "아이의 기록을 다루는 안내가 바뀜 · 다시 동의 필요",
  // PIN 다시 정하기
  /** 초대받은 집에만 보인다. */
  noRecoveryCode: "복구 코드도 없으면 초대한 분에게 PIN 링크 부탁",
  linkFailed: "쓸 수 없는 링크 · 복구 코드를 넣거나 새 링크를 부탁",
  resetNoAnswer:
    "응답을 받지 못함 · 새 PIN 으로 열리면 설정에서 복구 코드 새로 만들기",
} as const;
