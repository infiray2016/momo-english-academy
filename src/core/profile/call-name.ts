// 호칭 함수(AI 음성 spec 설계 6 '호칭을 정하는 규칙' · 미결 5 · AC-28q, 13절 C228 · C229 (9) · C237, plan 정한 것 13).
// 닉네임(profiles.tori_nickname)이 있으면 닉네임, 없으면 영어 이름이다. 이름 자리({NAME})를 채우는 모든 서버 자리(회화 화면 자료 ·
// 말하기 · 쓰기 · 세션)가 이 함수 하나를 부른다. 순수 모듈이다.

export type CallNameSource = {
  englishName: string;
  /** 선생님이 부를 닉네임(비었거나 빈칸뿐이면 없는 것으로 본다). */
  nickname?: string | null;
};

/** 호칭: 닉네임이 있으면 닉네임(앞뒤 빈칸 뺌), 없으면 영어 이름. */
export function callNameOf({ englishName, nickname }: CallNameSource): string {
  const nick = nickname?.trim() ?? "";
  return nick === "" ? englishName : nick;
}
