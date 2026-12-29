// 첫 실행과 아이 더하기가 함께 쓰는 글(4절 첫 실행 행 · 3.1 · 정본 밖 문구 C72). 이름 화면의 칸 이름과 칸 아래 줄은 TEACHER_TEXT 에 있다(C237).
export const CHILD_STEP_TEXT = {
  next: "다음",
  back: "이전",
  /** (제안) 이름 화면 제목 — 표에는 이름표 둘만 있다. */
  nameTitle: "아이 이름을 알려 주세요",
  displayNameLabel: "홈에 보일 이름(한글)",
  avatarTitle: "아이 그림을 골라 주세요",
  alphabetTitle: "아이가 알파벳 26자의 이름과 소리를 알아요?",
  alphabetKnown: "알아요",
  alphabetUnknown: "알파벳을 아직 몰라요",
  topicTitle: "아이가 좋아하는 주제 묶음을 골라 주세요",
  levelTitle: "영역마다 시작 단계를 고를 수 있어요",
  levelGuide: "고르지 않은 영역은 단계 찾기로 정해요",
  levelNone: "고르지 않음",
  levelTalkNote: "고르지 않으면 말하기 단계를 따라가요",
  levelAlphabet: "알파벳 · 소리 단원에서 시작해요",
  /** 끊김은 7절 네트워크 행 문구. */
  offline: "인터넷이 끊겼어요. 연결되면 다시 해요",
  /** (제안) 저장이 안 될 때 — C57 '지금은 들어갈 수 없어요 …' 꼴. */
  saveFailed: "지금은 저장할 수 없어요. 잠시 뒤에 다시 해 주세요",
} as const;
