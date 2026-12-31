// 부모 화면 문과 탭 틀의 글(부모 화면 1차 묶음 0, 13절 C280). 설명 문장을 두지 않고 이름표와 숫자, 짧은 안내만 쓴다.
// 화면 파일에는 글을 박지 않고 이 폴더의 글만 쓴다(tests/unit/parent-text.test.ts 가 훑는다).
import type { DoorFailure } from "@/core/parent/door";
import { PIN_LENGTH } from "@/core/profile/start";

export const DOOR_TEXT = {
  screen: "부모 화면",
  title: "부모 화면 PIN",
  pin: `PIN ${PIN_LENGTH}자리`,
  open: "확인",
  toChild: "아이 화면으로",
  forgot: "PIN 을 잊었을 때",
  recoveryTitle: "PIN 다시 정하기",
  recoveryCode: "복구 코드",
  newPin: `새 PIN ${PIN_LENGTH}자리`,
  newPinAgain: "새 PIN 한 번 더",
  changePin: "PIN 변경",
  back: "뒤로",
  changed: "PIN 변경됨",
  mismatch: "새 PIN 두 칸이 서로 다름",
  // 설정 탭의 '부모 PIN' 칸
  parentPin: "부모 PIN",
  pinSet: "설정됨",
  change: "변경",
  cancel: "취소",
  nowPin: `지금 PIN ${PIN_LENGTH}자리`,
  /** 지금 PIN 이 틀렸을 때 부르는 이름. */
  nowPinName: "지금 PIN",
  /** 바꾸기의 응답이 오지 않은 때. 서버에서는 이미 바뀌었을 수 있다. */
  noAnswer: "응답을 받지 못함 · PIN 화면이 다시 나오면 새 PIN 입력",
} as const;

export const TAB_TEXT = {
  nav: "부모 화면 탭",
  groups: { study: "학습", manage: "관리" },
  tabs: {
    home: "학습 현황",
    analysis: "분석",
    progress: "진도·단계",
    usage: "사용량",
    records: "기록",
    settings: "설정",
    family: "가족",
  },
} as const;

export const TROUBLE_TEXT = {
  screen: "화면을 열지 못함",
  panel: "불러오지 못함",
  retry: "다시 열기",
} as const;

/** 세션 시간이 지나 닫힌 뒤 PIN 화면의 안내. */
export function expiredMessage(sessionMinutes: number): string {
  return `${sessionMinutes}분이 지나 닫힘 · PIN 다시 입력`;
}

export function lockedMessage(until: string): string {
  return `${until}까지 잠김`;
}

/** 열리지 않은 까닭의 안내. wrongLabel 은 틀린 칸의 이름이다. */
export function doorMessage(
  failure: DoorFailure,
  wrongLabel: "PIN" | "지금 PIN" | "복구 코드",
): string {
  switch (failure.reason) {
    case "wrong":
      return `${wrongLabel} 불일치 · ${failure.remaining}번 더 틀리면 ${failure.lockMinutes}분 잠김`;
    case "locked":
      return lockedMessage(failure.until);
    case "invalid":
      return `PIN 은 숫자 ${PIN_LENGTH}자리`;
    case "unavailable":
      return "지금 확인할 수 없음 · 잠시 뒤 다시 시도";
  }
}
