// 아이 더하기의 글(여러 자녀 spec 설계 5 · 그림 2). 다섯 화면의 글은 첫 실행과 같은 CHILD_STEP_TEXT 다. '(제안)' 은 정본과 그림에 없어 보고에 올린 문구다.
export const ADD_CHILD_TEXT = {
  title: "아이 더하기",
  cancel: "취소",
  /** (제안) */
  sameName: "같은 이름이 있어요. 다르게 적어 주세요",
  /** (제안) */
  avatarTaken: "흐린 색은 다른 아이가 쓰고 있어요",
  /** (제안) */
  done: "아이를 더했어요",
  toSettings: "설정으로 돌아가기",
  startHere: "이 기기에서 바로 시작",
  /** (제안) */
  startFailed: "지금은 시작할 수 없어요. 잠시 뒤에 다시 해 주세요",
  /** (제안) */
  full: (max: number) => `아이는 ${max}명까지 쓸 수 있어요`,
} as const;
